// SPDX-License-Identifier: MPL-2.0
//
// A/B variant of bench-browsers.ts for Gecko builds only: the same pages and
// measures, but the runs come from a JSON file, so one session can compare
// Hune with the bare runtime it is packaged on, or one Hune build with
// several pref sets. Rounds alternate (roundOrder), warm by default (each run
// starts the browser once for `warmMs` on its throwaway profile, quits, then
// measures on it).
//
//   deno run -A hune/bench-ab.ts <config.json> --out <dir> [--rounds 5]
//
// config: { "warmMs": 90000, "runs": [ { "id": "hune", "label": "Hune",
//   "exe": "...\\hune.exe", "hune": true, "prefs": {} } ] }

import * as path from "@std/path";
import { cleanupSandboxes, endGuard, startGuard } from "./qa-sandbox.ts";
import { start as qaStart } from "./qa-core.ts";
import { BASE_PREFS, chrome, close, sleep } from "./autotest-browser.ts";
import {
  imageName,
  NEUTRAL_PREFS,
  parseSnapshot,
  PathRegistry,
  roundOrder,
  type Snapshot,
  snapshotScript,
  timings,
  treeCpuPercent,
  treeMemory,
  treePids,
} from "./bench-browsers-core.ts";
import { benchServer } from "./bench-browsers.ts";
import { median } from "./perfmon_core.ts";

interface RunSpec {
  id: string;
  label: string;
  exe: string;
  hune?: boolean;
  prefs?: Record<string, string | number | boolean>;
}

const arg = (n: string) => {
  const i = Deno.args.indexOf(n);
  return i < 0 ? undefined : Deno.args[i + 1];
};
const config = JSON.parse(Deno.readTextFileSync(Deno.args[0]));
const specs: RunSpec[] = config.runs;
const warmMs: number = config.warmMs ?? 90_000;
const rounds = Number(arg("--rounds") ?? 5);
const out = path.resolve(arg("--out") ?? "_dist/bench-ab");
const NAMES = [...new Set(specs.map((s) => imageName(s.exe) + ".exe"))];

async function powershell(script: string): Promise<string> {
  const bytes = new Uint8Array(script.length * 2);
  for (let i = 0; i < script.length; i++) {
    bytes[2 * i] = script.charCodeAt(i) & 255;
    bytes[2 * i + 1] = script.charCodeAt(i) >> 8;
  }
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const o = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-EncodedCommand", btoa(bin)],
    stdout: "piped",
    stderr: "null",
  }).output();
  return new TextDecoder().decode(o.stdout);
}

async function snap(): Promise<Snapshot> {
  for (let i = 0; i < 3; i++) {
    const s = parseSnapshot(await powershell(snapshotScript(NAMES)));
    if (s && s.procs.length) return s;
    await sleep(1000);
  }
  throw new Error("the process list could not be read");
}

async function stopTree(pid: number, profile: string, exe: string) {
  try {
    const left = treePids(await snap(), pid, profile, imageName(exe));
    for (const p of left) {
      await new Deno.Command("taskkill", {
        args: ["/PID", String(p), "/F"],
        stdout: "null",
        stderr: "null",
      }).output();
    }
  } catch { /* gone */ }
}

function prefsOf(s: RunSpec) {
  return {
    ...(s.hune ? BASE_PREFS : {}),
    ...NEUTRAL_PREFS,
    ...(s.prefs ?? {}),
  };
}

/** Process kind from a Gecko child's command line ("tab", "gpu"...). */
function kinds(sn: Snapshot, pids: number[], root: number) {
  const out: Record<string, number> = {};
  for (const p of sn.procs) {
    if (!pids.includes(p.pid)) continue;
    const cmd = sn.cmds.get(p.pid) ?? "";
    const k = p.pid === root || !/-contentproc/.test(cmd)
      ? (/-contentproc/.test(cmd) ? "?" : "parent")
      : (/\s(\w+)\s*$/.exec(cmd)?.[1] ?? "?") +
        (/prealloc/.test(cmd) ? "-prealloc" : "");
    out[k] = Math.round(((out[k] ?? 0) + p.ws / 1048576) * 10) / 10;
  }
  return out;
}

async function measure(
  s: RunSpec,
  round: number,
  site: ReturnType<typeof benchServer>,
  reg: PathRegistry,
) {
  const t = timings(false);
  const token = `${s.id}-r${round}-${Date.now().toString(36)}`;
  const url = (p: string, q = "") => `${site.base}${p}?r=${token}${q}`;
  const profile = reg.add(
    Deno.makeTempDirSync({ prefix: "hune-bench-profile-" }),
  );
  const values: Record<string, number> = {};
  const extra: Record<string, unknown> = {};
  if (warmMs > 0) {
    const w = await qaStart("", {
      profile,
      prefs: prefsOf(s),
      headed: true,
      args: ["about:blank"],
      exe: s.exe,
    });
    await sleep(warmMs);
    await close(w);
    await stopTree(w.child.pid, profile, s.exe);
    await sleep(3_000);
  }
  const ss = await qaStart("", {
    profile,
    prefs: prefsOf(s),
    headed: true,
    args: [url("/start")],
    exe: s.exe,
  });
  const pid = ss.child.pid;
  const tree = async () => {
    const sn = await snap();
    return { sn, pids: treePids(sn, pid, profile, imageName(s.exe)) };
  };
  const tab = (u: string, fg: boolean) =>
    chrome(
      ss.m,
      `const t = gBrowser.addTrustedTab(arguments[0], { inBackground: !arguments[1] }); if (arguments[1]) gBrowser.selectedTab = t; return true;`,
      [u, fg],
    );
  const closeMeasured = () =>
    chrome(
      ss.m,
      `for (const t of [...gBrowser.tabs]) { const u = t.linkedBrowser.currentURI.spec; if (u.startsWith(arguments[0] + "/") && !u.startsWith(arguments[0] + "/start")) gBrowser.removeTab(t); } return true;`,
      [site.base],
    );
  try {
    const [first] = await site.wait(token, "start", 1, 90_000);
    values.startMs = first.t - ss.started;
    if (config.jsOnly) {
      await sleep(3_000);
      await tab(url("/js"), true);
      const [js] = await site.wait(token, "js", 1, 180_000);
      values.jsMs = Math.round(Number(js.body.total));
      extra.js = js.body.parts;
      return { values, extra };
    }
    await sleep(Math.max(0, t.idleMs - (Date.now() - first.t)));
    const a = await tree();
    const idle = treeMemory(a.sn, a.pids);
    values.idleProcesses = idle.processes;
    values.idleMB = idle.mb;
    extra.idleKinds = kinds(a.sn, a.pids, pid);
    await sleep(t.cpuMs);
    const b = await tree();
    const cpu = treeCpuPercent(a.sn, b.sn, a.pids, b.pids);
    if (cpu !== null) values.idleCpuPct = cpu;
    for (let i = 0; i < 10; i++) await tab(url("/tab", `&n=${i}`), false);
    try {
      await site.wait(token, "tab", 10, 60_000);
    } catch { /* counted */ }
    await sleep(t.tabsSettleMs);
    const c = await tree();
    const ten = treeMemory(c.sn, c.pids);
    values.tenTabsProcesses = ten.processes;
    values.tenTabsMB = ten.mb;
    extra.tenKinds = kinds(c.sn, c.pids, pid);
    await closeMeasured();
    await sleep(2_000);
    const loads: number[] = [];
    for (let k = 0; k < t.heavyLoads; k++) {
      await tab(url("/heavy", `&k=${k}`), true);
      const got = await site.wait(token, "heavy", k + 1, 90_000);
      loads.push(Number(got[k].body.load));
      await closeMeasured();
      await sleep(1_000);
    }
    values.loadMs = Math.round(median(loads));
    await tab(url("/js"), true);
    const [js] = await site.wait(token, "js", 1, 180_000);
    values.jsMs = Math.round(Number(js.body.total));
    extra.js = js.body.parts;
  } finally {
    try {
      await close(ss);
    } catch { /* stopped below */ }
    await stopTree(pid, profile, s.exe);
    cleanupSandboxes();
    reg.cleanup((p) => Deno.removeSync(p, { recursive: true }));
  }
  return { values, extra };
}

function table(
  res: Record<string, { round: number; values: Record<string, number> }[]>,
) {
  const keys = [
    "startMs",
    "idleMB",
    "tenTabsMB",
    "idleCpuPct",
    "jsMs",
    "loadMs",
    "idleProcesses",
    "tenTabsProcesses",
  ];
  const lines = [
    `| run | n | ${keys.join(" | ")} |`,
    `|---|---|${keys.map(() => "---").join("|")}|`,
  ];
  for (const [id, runs] of Object.entries(res)) {
    const cells = keys.map((k) => {
      const v = runs.map((r) => r.values[k]).filter((x) =>
        typeof x === "number"
      );
      if (!v.length) return "-";
      const m = median(v);
      return `${Math.round(m * 10) / 10} (${Math.min(...v)}-${Math.max(...v)})`;
    });
    lines.push(`| ${id} | ${runs.length} | ${cells.join(" | ")} |`);
  }
  return lines.join("\n");
}

if (import.meta.main) {
  Deno.mkdirSync(out, { recursive: true });
  const file = path.join(out, "results.json");
  // deno-lint-ignore no-explicit-any
  const res: Record<string, any[]> = (() => {
    try {
      return JSON.parse(Deno.readTextFileSync(file));
    } catch {
      return {};
    }
  })();
  for (const s of specs) res[s.id] ??= [];
  const guard = await startGuard();
  const probe = Deno.makeTempDirSync({ prefix: "hune-bench-probe-" });
  const reg = new PathRegistry(path.dirname(probe));
  Deno.removeSync(probe);
  const site = benchServer();
  try {
    let first = true;
    for (let round = 1; round <= rounds; round++) {
      for (const id of roundOrder(specs.map((s) => s.id), round)) {
        if (res[id].some((r) => r.round === round)) continue;
        if (!first) await sleep(config.pauseMs ?? 15_000);
        first = false;
        const s = specs.find((x) => x.id === id)!;
        console.log(`[round ${round}/${rounds}] ${s.label}`);
        try {
          const r = await measure(s, round, site, reg);
          res[id].push({ round, ...r });
          console.log("  " + JSON.stringify(r.values));
        } catch (e) {
          console.error(`  failed: ${e instanceof Error ? e.message : e}`);
        }
        Deno.writeTextFileSync(file, JSON.stringify(res, null, 2));
        Deno.writeTextFileSync(path.join(out, "results.md"), table(res) + "\n");
      }
    }
  } finally {
    await site.close();
    reg.cleanup((p) => Deno.removeSync(p, { recursive: true }));
    await endGuard(guard);
  }
  console.log(table(res));
  Deno.exit(0);
}
