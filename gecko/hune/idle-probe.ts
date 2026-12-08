// SPDX-License-Identifier: MPL-2.0
//
// Where Hune's idle processor time goes: one headless Hune, the browser
// bench's prefs and start page (bench-browsers.ts), the CPU time of every
// process and thread read with ChromeUtils.requestProcInfo at the edges of
// time windows after the start page loaded. docs/light.md, "Idle and start
// pass (v1)".
//
//   deno run -A hune/idle-probe.ts --bin <Hune folder>
//       [--windows 15-45,45-75]  seconds after the start page loaded
//       [--warm 90]              start the same profile once before, for
//                                that many seconds, so first-run work is done
//       [--gecko-profile <file>] Gecko profiler from process start, the raw
//                                profile written there at the end (open it
//                                at profiler.firefox.com)
//       [--prefs <json>]         more prefs, e.g. '{"gfx.font_loader.delay":120000}'
//       [--out <file.json>]
//
// Headless: no window is drawn, so nothing of the GPU process or the
// compositor is counted. Run it at low priority while the PC is in use:
//   cmd /c start /belownormal /b /wait deno run -A hune/idle-probe.ts ...

import { arg, sleep, start } from "./qa-core.ts";
import { BASE_PREFS, chrome, close } from "./autotest-browser.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { endGuard, startGuard } from "./qa-sandbox.ts";

export interface ThreadCpu {
  name: string;
  tid: number;
  cpu: number;
}
export interface ProcCpu {
  pid: number;
  type: string;
  cpu: number;
  threads: ThreadCpu[];
}
export interface Snapshot {
  t: number;
  procs: ProcCpu[];
}

/** `--prefs`: a JSON object of pref names and string, number or boolean values. */
export function parsePrefs(
  text: string,
): Record<string, string | number | boolean> {
  if (!text) return {};
  const v = JSON.parse(text);
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    throw new Error("--prefs: a JSON object of pref names and values");
  }
  for (const x of Object.values(v)) {
    if (!["string", "number", "boolean"].includes(typeof x)) {
      throw new Error("--prefs: each value is a string, a number or a boolean");
    }
  }
  return v;
}

/** "15-45,45-75" → [[15, 45], [45, 75]] (seconds, increasing, not empty). */
export function parseWindows(text: string): [number, number][] {
  const out = text.split(",").map((w) => {
    const m = /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$/.exec(w);
    if (!m || Number(m[1]) >= Number(m[2])) {
      throw new Error(`--windows: "${w}" is not <from>-<to> in seconds`);
    }
    return [Number(m[1]), Number(m[2])] as [number, number];
  });
  out.forEach(([a], i) => {
    if (i && a < out[i - 1][1]) throw new Error("--windows: overlapping");
  });
  return out;
}

export interface WindowReport {
  ms: number;
  percentOfOneCore: number;
  processes: { pid: number; type: string; ms: number }[];
  threads: { name: string; ms: number }[];
}

/**
 * CPU spent between two snapshots, per process and per thread (ms), and the
 * total in percent of one core. A process or thread born in between counts
 * from zero; one gone by the end is not counted (its last time is unknown).
 */
export function cpuBetween(a: Snapshot, b: Snapshot, top = 20): WindowReport {
  const before = new Map(a.procs.map((p) => [p.pid, p]));
  const processes: WindowReport["processes"] = [];
  const threads: WindowReport["threads"] = [];
  let total = 0;
  for (const p of b.procs) {
    const q = before.get(p.pid);
    const ms = Math.max(0, (p.cpu - (q?.cpu ?? 0)) / 1e6);
    total += ms;
    processes.push({ pid: p.pid, type: p.type, ms: Math.round(ms) });
    const tq = new Map((q?.threads ?? []).map((t) => [t.tid, t]));
    for (const t of p.threads) {
      const d = (t.cpu - (tq.get(t.tid)?.cpu ?? 0)) / 1e6;
      if (d > 0) {
        threads.push({
          name: `${p.type}/${t.name}`,
          ms: Math.round(d * 10) / 10,
        });
      }
    }
  }
  const span = b.t - a.t;
  processes.sort((x, y) => y.ms - x.ms);
  threads.sort((x, y) => y.ms - x.ms);
  return {
    ms: Math.round(total),
    percentOfOneCore: span > 0 ? Math.round(total / span * 1000) / 10 : 0,
    processes,
    threads: threads.slice(0, top),
  };
}

const SNAPSHOT = `
  const i = await ChromeUtils.requestProcInfo();
  const th = (t) => (t || []).map((x) => ({ name: x.name, tid: x.tid, cpu: x.cpuTime }));
  return {
    t: Date.now(),
    procs: [{ pid: i.pid, type: "parent", cpu: i.cpuTime, threads: th(i.threads) },
      ...i.children.map((c) => ({ pid: c.pid, type: c.type, cpu: c.cpuTime, threads: th(c.threads) }))],
  };`;

const PROFILER_ENV = {
  MOZ_PROFILER_STARTUP: "1",
  MOZ_PROFILER_STARTUP_INTERVAL: "2",
  MOZ_PROFILER_STARTUP_ENTRIES: "8388608",
  MOZ_PROFILER_STARTUP_FEATURES: "js,cpu,stackwalk",
  MOZ_PROFILER_STARTUP_FILTERS:
    "GeckoMain,DOM Worker,IPDL Background,BackgroundThreadPool,TaskController",
};

async function main() {
  if (!Deno.args.includes("--bin")) {
    throw new Error("--bin <Hune folder> (the one with hune.exe)");
  }
  const bin = arg("--bin", "");
  const windows = parseWindows(arg("--windows", "15-45,45-75"));
  const warm = Number(arg("--warm", "0"));
  const geckoProfile = arg("--gecko-profile", "");
  const out = arg("--out", "");
  const guard = await startGuard();
  let loadedAt = 0;
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      if (new URL(req.url).pathname === "/loaded") {
        loadedAt ||= Date.now();
        return new Response("ok");
      }
      return new Response(
        `<!doctype html><title>start</title><p>start</p><script>addEventListener("load", () => fetch("/loaded"))</script>`,
        { headers: { "content-type": "text/html" } },
      );
    },
  );
  const url = `http://127.0.0.1:${server.addr.port}/start`;
  const prefs = {
    ...BASE_PREFS,
    ...NEUTRAL_PREFS,
    ...parsePrefs(arg("--prefs", "")),
  };
  const profile = Deno.makeTempDirSync({ prefix: "hune-idle-probe-" });
  const report: Record<string, unknown> = { bin, warm, windows, prefs };
  try {
    if (warm > 0) {
      const s = await start(bin, {
        profile,
        prefs,
        headed: false,
        args: [url],
      });
      await sleep(warm * 1000);
      await close(s);
      loadedAt = 0;
    }
    const s = await start(bin, {
      profile,
      prefs,
      headed: false,
      args: [url],
      ...(geckoProfile ? { env: PROFILER_ENV } : {}),
    });
    try {
      for (let i = 0; i < 900 && !loadedAt; i++) await sleep(100);
      if (!loadedAt) throw new Error("the start page never loaded");
      report.startToLoadMs = loadedAt - s.started;
      const reports = [];
      for (const [from, to] of windows) {
        await sleep(Math.max(0, loadedAt + from * 1000 - Date.now()));
        const a = await chrome<Snapshot>(s.m, SNAPSHOT);
        await sleep(Math.max(0, loadedAt + to * 1000 - Date.now()));
        const b = await chrome<Snapshot>(s.m, SNAPSHOT);
        const r = cpuBetween(a, b);
        reports.push({ window: `${from}-${to} s`, ...r });
        console.log(
          `${from}-${to} s after the start page: ${r.ms} ms, ${r.percentOfOneCore} % of one core`,
        );
        for (const p of r.processes.filter((p) => p.ms > 0)) {
          console.log(`  ${p.type} (${p.pid}): ${p.ms} ms`);
        }
        for (const t of r.threads.slice(0, 10)) {
          console.log(`    ${String(t.ms).padStart(7)} ms  ${t.name}`);
        }
      }
      report.windows = reports;
      if (geckoProfile) {
        await chrome(
          s.m,
          `await Services.profiler.dumpProfileToFileAsync(arguments[0]); return true;`,
          [geckoProfile],
        );
        report.geckoProfile = geckoProfile;
      }
    } finally {
      await close(s);
    }
  } finally {
    await server.shutdown();
    try {
      Deno.removeSync(profile, { recursive: true });
    } catch { /* the browser still held a file: the temp folder keeps it */ }
    const status = await endGuard(guard);
    if (status) Deno.exitCode = status;
  }
  if (out) Deno.writeTextFileSync(out, JSON.stringify(report, null, 1));
}

if (import.meta.main) await main();
