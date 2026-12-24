// SPDX-License-Identifier: MPL-2.0
//
// What a tab left awake gives back (#374, hune-modules/HuneTabTrim.sys.mjs):
// the build without it ("before") and the build with it ("after"), in turn,
// on throwaway profiles with uBlock Origin and ten real pages.
//
//   deno run -A hune/tab-trim-bench.ts --exe before=<hune.exe>,after=<hune.exe>
//       [--xpi <ublock.xpi>] [--rounds 2] [--headed] [--out <folder>]
//       [--after-sec 300] [--rest 480] [--use 480] [--pages 10]
//   deno run -A hune/tab-trim-bench.ts report <results.json> [...]
//
// One session: the pages are opened and shown once, then
//   rest: the last one stays on screen, nobody touches anything;
//   back: every tab is shown again (time to show it, the page's first frame
//         and longest freeze in the next 2 s, its process' CPU over 3 s);
//   use:  three tabs are used without a stop, 7 s of wheel and 4 s of
//         reading at a time, one of them going to another page now and then,
//         the seven others are left;
//   back again.
// Memory is Gecko's own figure per process (private bytes on Windows), every
// 30 s; what is reported of a phase is the median from the time every trim is
// over (`settled`). CPU is every process', over the phase. Frames are the
// window's, over the use. Sleeping and the idle reclaim are off: they come
// later and would hide it. Method and results: docs/light.md, "Tabs left
// awake". Run it on CI (hune-bench.yml, mode = trim), or headless on a PC.

import * as path from "@std/path";
import { endGuard, launchHune, startGuard } from "./qa-sandbox.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { median } from "./perfmon_core.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

function arg(name: string, fallback: string): string {
  const i = Deno.args.indexOf(name);
  return i >= 0 && Deno.args[i + 1] ? Deno.args[i + 1] : fallback;
}

const PAGES = [
  "https://en.wikipedia.org/wiki/Desert",
  "https://www.youtube.com/",
  "https://github.com/explore",
  "https://www.lemonde.fr/",
  "https://www.bbc.com/news",
  "https://developer.mozilla.org/en-US/docs/Web/CSS",
  "https://news.ycombinator.com/",
  "https://stackoverflow.com/questions",
  "https://www.theverge.com/",
  "https://www.openstreetmap.org/",
];
/** Where the first tab goes during the use. */
const NEXT = [
  "https://en.wikipedia.org/wiki/Dune",
  "https://en.wikipedia.org/wiki/Wind",
  "https://en.wikipedia.org/wiki/Desert",
];
const EVERY = 30;

interface Memory {
  /** Seconds into the phase. */
  at: number;
  total: number;
  web: number;
  main: number;
}

interface Back {
  host: string;
  shownMs: number;
  firstFrameMs: number;
  freezeMs: number;
  cpuMs: number;
}

interface Phase {
  memory: Memory[];
  cpuMs: number;
  /** Seconds into the phase and wall time of each process' trim. */
  trims: { at: number; ms: number }[];
}

interface Frames {
  n: number;
  p99: number;
  worst: number;
  over33: number;
  over50: number;
  /** Longest frame that ends while a process gives memory back. */
  worstInTrim: number | null;
}

interface SessionResult {
  build: string;
  round: number;
  rest: Phase;
  back: Back[];
  use: Phase & { frames: Frames };
  backAgain: Back[];
}

interface Results {
  afterSec: number;
  settled: number;
  sessions: SessionResult[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Installed once in the browser window; every phase calls into it. */
const INSTALL = `
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const idle = Cc["@mozilla.org/widget/useridleservice;1"].getService(Ci.nsIUserIdleServiceInternal);
const trims = [];
Services.obs.addObserver((_s, _t, data) =>
  trims.push({ t: performance.now(), ms: JSON.parse(data).ms }), "hune-tab-trim");
const procs = async () => {
  const i = await ChromeUtils.requestProcInfo();
  return [{ type: "main", pid: i.pid, memory: i.memory, cpuTime: i.cpuTime }, ...i.children];
};
const read = async () => {
  const all = await procs();
  const mb = (f) => Math.round(all.filter(f).reduce((a, p) => a + p.memory, 0) / 1e5) / 10;
  return {
    total: mb(() => true),
    web: mb((p) => p.type.startsWith("web") && p.type !== "webServiceWorker"),
    main: mb((p) => p.type === "main"),
    cpu: Object.fromEntries(all.map((p) => [p.pid, p.cpuTime / 1e6])),
  };
};
// From a click on the tab: shown, then what the page itself sees for 2 s.
const back = async (tab) => {
  const b = tab.linkedBrowser;
  const pid = b.browsingContext.currentWindowGlobal?.osPid;
  const cpu = async () => (await procs()).find((p) => p.pid === pid)?.cpuTime / 1e6;
  const before = await cpu();
  const mm = b.messageManager;
  const page = new Promise((done) => {
    const on = (msg) => { mm.removeMessageListener("hune-trim-bench", on); done(msg.data); };
    mm.addMessageListener("hune-trim-bench", on);
    setTimeout(() => done({ first: null, worst: null }), 8000);
  });
  const t0 = performance.now();
  const shown = new Promise((done) => {
    gBrowser.addEventListener("TabSwitched", () => done(performance.now() - t0), { once: true });
    setTimeout(() => done(5000), 5000);
  });
  gBrowser.selectedTab = tab;
  mm.loadFrameScript("data:,(" + encodeURIComponent(() => {
    const w = content, from = w.performance.now();
    let last = from, first = 0, worst = 0;
    const step = () => {
      const now = w.performance.now();
      first ||= now - from;
      worst = Math.max(worst, now - last);
      last = now;
      if (now - from < 2000) w.requestAnimationFrame(step);
      else sendAsyncMessage("hune-trim-bench", { first, worst });
    };
    w.requestAnimationFrame(step);
  }) + ")()", false);
  const shownMs = await shown;
  const got = await page;
  await wait(Math.max(0, 3000 - (performance.now() - t0)));
  return { host: b.currentURI.host, shownMs, firstFrameMs: got.first,
    freezeMs: got.worst, cpuMs: await cpu() - before };
};
const frames = { on: false, list: [] };
const tick = (last) => requestAnimationFrame(() => {
  const now = performance.now();
  if (!frames.on) return;
  frames.list.push([now, now - last]);
  tick(now);
});
const use = { on: false, n: 0 };
const useTabs = async (tabs, next) => {
  use.on = true;
  while (use.on) {
    const tab = tabs[use.n % tabs.length];
    gBrowser.selectedTab = tab;
    idle.resetIdleTimeOut(0);
    if (use.n % 6 === 3) {
      tabs[0].linkedBrowser.fixupAndLoadURIString(next[(use.n / 3 | 0) % next.length],
        { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    }
    const r = tab.linkedBrowser.getBoundingClientRect();
    const until = performance.now() + 7000;
    for (let i = 0; performance.now() < until && use.on; i++) {
      idle.resetIdleTimeOut(0);
      window.windowUtils.sendWheelEvent(r.left + r.width / 2, r.top + r.height / 2,
        0, i % 40 < 20 ? 3 : -3, 0, WheelEvent.DOM_DELTA_LINE, 0, 0, 0, 0);
      await wait(100);
    }
    use.n++;
    await wait(4000);
  }
};
window.__trimBench = { trims, read, back, frames, tick, use, useTabs };
`;

async function start(exe: string, profile: string, port: number) {
  const headed = Deno.args.includes("--headed");
  const { child } = launchHune(exe, {
    args: [
      ...(headed ? [] : ["--headless"]),
      "--marionette",
      "--no-remote",
      "-profile",
      profile,
    ],
    env: {
      MOZ_CRASHREPORTER_DISABLE: "1",
      MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
      ...(headed ? {} : { MOZ_HEADLESS: "1" }),
    },
  });
  for (let i = 0; i < 300; i++) {
    try {
      (await Deno.connect({ hostname: "127.0.0.1", port })).close();
      const m = await MarionetteClient.connect(port);
      await m.setContext("chrome");
      return { child, m };
    } catch {
      await sleep(200);
    }
  }
  throw new Error(`Marionette did not open port ${port}`);
}

type Reading = Memory & { cpu: Record<string, number> };

async function session(
  build: string,
  exe: string,
  round: number,
): Promise<SessionResult> {
  const restS = Number(arg("--rest", "480"));
  const useS = Number(arg("--use", "480"));
  const xpi = arg("--xpi", "");
  const port = 2900 + Math.floor(Math.random() * 90);
  const profile = Deno.makeTempDirSync({ prefix: "hune-trim-bench-" });
  const prefs = {
    ...NEUTRAL_PREFS,
    "hune.onboarding.done": true,
    "hune.onboarding.shown": true,
    "hune.memory.idleReclaim": '{"enabled":false}',
    "hune.tabs.autoUnload": '{"enabled":false}',
    "hune.memory.tabTrimAfterSec": Number(arg("--after-sec", "300")),
    "marionette.port": port,
    "browser.startup.page": 1,
    "remote.prefs.recommended": false,
    "widget.windows.window_occlusion_tracking.enabled": false,
  };
  Deno.writeTextFileSync(
    path.join(profile, "user.js"),
    Object.entries(prefs)
      .map(([k, v]) => `user_pref("${k}", ${JSON.stringify(v)});\n`).join(""),
  );
  const { child, m } = await start(exe, profile, port);
  const run = async <T>(script: string, args: unknown[] = []) =>
    await m.executeScript(script, args) as T;
  const B = "window.__trimBench";
  const read = async (at: number): Promise<Reading> => ({
    ...await run<Reading>(`return ${B}.read();`),
    at,
  });
  /** Memory every 30 s for `seconds`; CPU and trims from start to end. */
  const phase = async (seconds: number): Promise<Phase> => {
    const from = await run<number>("return performance.now();");
    const t0 = Date.now();
    const first = await read(0);
    const got = [first];
    for (let at = EVERY; at <= seconds; at += EVERY) {
      await sleep(t0 + at * 1000 - Date.now());
      got.push(await read(at));
    }
    const last = got.at(-1)!;
    const cpuMs = Object.entries(last.cpu)
      .reduce((sum, [pid, ms]) => sum + ms - (first.cpu[pid] ?? 0), 0);
    const trims = await run<{ t: number; ms: number }[]>(
      `return ${B}.trims.filter((x) => x.t > arguments[0]);`,
      [from],
    );
    return {
      memory: got.map(({ at, total, web, main }) => ({ at, total, web, main })),
      cpuMs: Math.round(cpuMs),
      trims: trims.map((x) => ({
        at: Math.round((x.t - from) / 1000),
        ms: Math.round(x.ms),
      })),
    };
  };
  const visit = async (count: number): Promise<Back[]> => {
    const out: Back[] = [];
    // Tab 0 is the browser's own page; the last tab is the one on screen.
    for (let i = 1; i <= count; i++) {
      out.push(
        await run<Back>(`return ${B}.back(gBrowser.tabs[arguments[0]]);`, [i]),
      );
    }
    return out;
  };
  try {
    if (xpi) {
      await m.send("Addon:Install", {
        path: path.resolve(xpi),
        temporary: false,
      });
    }
    await sleep(xpi ? 45_000 : 8_000);
    await run(INSTALL);
    const pages = PAGES.slice(0, Number(arg("--pages", "10")));
    await run("for (const u of arguments[0]) gBrowser.addTrustedTab(u);", [
      pages,
    ]);
    for (let i = 0; i < 120; i++) {
      const busy = await run<number>(
        "return gBrowser.tabs.filter((t) => t.hasAttribute('busy')).length;",
      );
      if (!busy) break;
      await sleep(500);
    }
    await sleep(15_000);
    await visit(pages.length);

    const rest = await phase(restS);
    const back = await visit(pages.length);
    await run(
      `const { frames, tick, useTabs } = ${B};
       frames.on = true;
       tick(performance.now());
       useTabs([1, 2, 3].map((i) => gBrowser.tabs[i]).filter(Boolean), arguments[0]);`,
      [NEXT],
    );
    const used = await phase(useS);
    const list = await run<[number, number][]>(
      `const { frames, use } = ${B}; use.on = frames.on = false;
       gBrowser.selectedTab = gBrowser.tabs[0];
       return frames.list;`,
    );
    const spans = await run<{ t: number; ms: number }[]>(
      `return ${B}.trims;`,
    );
    const ms = list.map(([, d]) => d).sort((a, b) => a - b);
    const during = list.filter(([t]) =>
      spans.some((x) => t >= x.t - x.ms && t <= x.t + 50)
    ).map(([, d]) => d);
    await sleep(8000);
    return {
      build,
      round,
      rest,
      back,
      use: {
        ...used,
        frames: {
          n: ms.length,
          p99: ms[Math.floor(ms.length * 0.99)] ?? 0,
          worst: ms.at(-1) ?? 0,
          over33: ms.filter((d) => d > 33.4).length,
          over50: ms.filter((d) => d > 50).length,
          worstInTrim: during.length ? Math.max(...during) : null,
        },
      },
      backAgain: await visit(pages.length),
    };
  } finally {
    try {
      await m.send("Marionette:Quit", { flags: ["eForceQuit"] });
    } catch {
      // The connection closes as the browser quits.
    }
    await Promise.race([child.status, sleep(30_000)]);
    await sleep(2000);
    await Deno.remove(profile, { recursive: true }).catch(() => {});
  }
}

const f0 = (n: number) => n.toFixed(0);
const f1 = (n: number) => n.toFixed(1);
const spread = (xs: number[], f = f0) =>
  xs.length
    ? `${f(median(xs)!)} (${f(Math.min(...xs))} to ${f(Math.max(...xs))})`
    : "-";

/** Every line measured, whichever way it goes. */
export function report(all: Results[]): string {
  const sessions = all.flatMap((r) => r.sessions);
  const settled = Math.max(...all.map((r) => r.settled));
  const builds = [...new Set(sessions.map((s) => s.build))];
  const of = (b: string) => sessions.filter((s) => s.build === b);
  const line = (name: string, get: (s: SessionResult) => number[], f = f0) =>
    `| ${name} | ${
      builds.map((b) => spread(of(b).flatMap(get), f)).join(" | ")
    } |`;
  const mem = (p: Phase, key: "total" | "web" | "main") => [
    median(p.memory.filter((m) => m.at >= settled).map((m) => m[key]))!,
  ];
  const good = (xs: (number | null)[]) =>
    xs.filter((x): x is number => typeof x === "number");
  const rows = [
    line("Rest: all processes, MB", (s) => mem(s.rest, "total")),
    line("Rest: page processes, MB", (s) => mem(s.rest, "web")),
    line("Rest: main process, MB", (s) => mem(s.rest, "main")),
    line("Rest: CPU over the phase, ms", (s) => [s.rest.cpuMs]),
    line("Rest: processes trimmed", (s) => [s.rest.trims.length]),
    line("Rest: one process' trim, ms", (s) => s.rest.trims.map((t) => t.ms)),
    line("Use: all processes, MB", (s) => mem(s.use, "total")),
    line("Use: page processes, MB", (s) => mem(s.use, "web")),
    line("Use: main process, MB", (s) => mem(s.use, "main")),
    line("Use: CPU over the phase, ms", (s) => [s.use.cpuMs]),
    line("Use: processes trimmed", (s) => [s.use.trims.length]),
    line("Use: window frames, 99th centile, ms", (s) => [s.use.frames.p99], f1),
    line("Use: window frames over 33 ms", (s) => [s.use.frames.over33]),
    line("Use: window frames over 50 ms", (s) => [s.use.frames.over50]),
    line("Use: longest window frame, ms", (s) => [s.use.frames.worst]),
    line(
      "Use: longest window frame during a trim, ms",
      (s) => good([s.use.frames.worstInTrim]),
    ),
    ...(["back", "backAgain"] as const).flatMap((k) => {
      const at = k === "back" ? "After rest" : "After use";
      const each = (key: keyof Back) => (s: SessionResult) =>
        good(s[k].map((x) => x[key] as number | null));
      return [
        line(`${at}: tab shown, ms`, each("shownMs")),
        line(`${at}: the page's first frame, ms`, each("firstFrameMs")),
        line(`${at}: the page's longest freeze in 2 s, ms`, each("freezeMs")),
        line(
          `${at}: CPU of the ten pages, 3 s each, ms`,
          (s) => [good(s[k].map((x) => x.cpuMs)).reduce((a, b) => a + b, 0)],
        ),
      ];
    }),
  ];
  return [
    `Delay ${all[0].afterSec} s; memory from ${settled} s into each phase; ` +
    `median (lowest to highest) of ${
      builds.map((b) => `${of(b).length} ${b}`).join(", ")
    } sessions.`,
    "",
    `| | ${builds.join(" | ")} |`,
    `| --- |${" --- |".repeat(builds.length)}`,
    ...rows,
    "",
    "Page processes, MB, by time into the phase (median of the sessions):",
    "",
    `| Seconds | ${
      builds.flatMap((b) => [`${b}, rest`, `${b}, use`]).join(" | ")
    } |`,
    `| --- |${" --- |".repeat(builds.length * 2)}`,
    ...(sessions[0]?.rest.memory ?? []).map(({ at }) =>
      `| ${at} | ${
        builds.flatMap((b) =>
          (["rest", "use"] as const).map((k) => {
            const xs = of(b).flatMap((s) =>
              s[k].memory.filter((m) => m.at === at).map((m) => m.web)
            );
            return xs.length ? f0(median(xs)!) : "-";
          })
        ).join(" | ")
      } |`
    ),
    "",
  ].join("\n");
}

async function main(): Promise<number> {
  if (Deno.args[0] === "report") {
    console.log(
      report(
        Deno.args.slice(1).map((p) => JSON.parse(Deno.readTextFileSync(p))),
      ),
    );
    return 0;
  }
  const exes = arg("--exe", "").split(",").filter(Boolean).map((p) => {
    const at = p.indexOf("=");
    return [p.slice(0, at), path.resolve(p.slice(at + 1))] as const;
  });
  if (!exes.length) throw new Error("--exe before=<exe>,after=<exe>");
  const out = path.resolve(arg("--out", path.join("_dist", "tab-trim")));
  Deno.mkdirSync(out, { recursive: true });
  const afterSec = Number(arg("--after-sec", "300"));
  // The check runs every 30 s, then one process every 2 s and a little.
  const results: Results = { afterSec, settled: afterSec + 90, sessions: [] };
  const guard = await startGuard();
  for (let round = 0; round < Number(arg("--rounds", "2")); round++) {
    for (const [build, exe] of round % 2 ? [...exes].reverse() : exes) {
      results.sessions.push(await session(build, exe, round));
      console.log(`[trim] round ${round + 1}: ${build} done`);
      Deno.writeTextFileSync(
        path.join(out, "results.json"),
        JSON.stringify(results, null, 1),
      );
      Deno.writeTextFileSync(path.join(out, "results.md"), report([results]));
    }
  }
  console.log(report([results]));
  return await endGuard(guard);
}

if (import.meta.main) Deno.exit(await main());
