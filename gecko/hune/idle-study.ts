// SPDX-License-Identifier: MPL-2.0
//
// Study for #374, never merged: Hune's idle reclaim (about:memory's "Minimize
// memory usage") sooner than after 5 minutes away. Three ways, in turn, on
// throwaway profiles with uBlock Origin and ten real pages, awake:
//   never, after 300 s (today), after 120 s.
//
//   deno run -A hune/idle-study.ts --exe <hune.exe> --xpi <ublock.xpi>
//       [--rounds 1] [--headed] [--out <folder>]
//
// One session: the pages are opened and shown once, then nobody touches
// anything for 480 s; every tab is shown again; nobody for 150 s (30 s after
// the soonest reclaim); every tab is shown again.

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
  trims: { at: number; ms: number; worst: number }[];
}

interface SessionResult {
  build: string;
  round: number;
  rest: Phase;
  back: Back[];
  short: Phase;
  backAgain: Back[];
}

interface Results {
  sessions: SessionResult[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Installed once in the browser window; every phase calls into it. */
const INSTALL = `
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const trims = [];
const minimise = () => new Promise((done) => {
  const t = performance.now();
  let last = t, worst = 0, on = true;
  const step = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; if (on) setTimeout(step, 0); };
  step();
  Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager)
    .minimizeMemoryUsage(() => { on = false; step(); trims.push({ t: performance.now(), ms: performance.now() - t, worst }); done(); });
});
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
window.__trimBench = { trims, read, back, minimise };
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
  reclaimAt: number,
): Promise<SessionResult> {
  const xpi = arg("--xpi", "");
  const port = 2900 + Math.floor(Math.random() * 90);
  const profile = Deno.makeTempDirSync({ prefix: "hune-trim-bench-" });
  const prefs = {
    ...NEUTRAL_PREFS,
    "hune.onboarding.done": true,
    "hune.onboarding.shown": true,
    "hune.memory.idleReclaim": '{"enabled":false}',
    "hune.tabs.autoUnload": '{"enabled":false}',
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
      if (at === reclaimAt) {
        await run(`return ${B}.minimise().then(() => true);`);
      }
    }
    const last = got.at(-1)!;
    const cpuMs = Object.entries(last.cpu)
      .reduce((sum, [pid, ms]) => sum + ms - (first.cpu[pid] ?? 0), 0);
    const trims = await run<{ t: number; ms: number; worst: number }[]>(
      `return ${B}.trims.filter((x) => x.t > arguments[0]);`,
      [from],
    );
    return {
      memory: got.map(({ at, total, web, main }) => ({ at, total, web, main })),
      cpuMs: Math.round(cpuMs),
      trims: trims.map((x) => ({
        at: Math.round((x.t - from) / 1000),
        ms: Math.round(x.ms),
        worst: Math.round(x.worst),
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

    if (Deno.args.includes("--hitch")) {
      // What someone who reads or watches sees while it runs: the longest gap
      // between two frames of the page on screen, 5 s without, 5 s with.
      const gaps = (reclaim: boolean) =>
        run<number>(
          `return new Promise((done) => {
            const mm = gBrowser.selectedBrowser.messageManager;
            const on = (msg) => { mm.removeMessageListener("hune-hitch", on); done(msg.data); };
            mm.addMessageListener("hune-hitch", on);
            mm.loadFrameScript("data:,(" + encodeURIComponent(() => {
              const w = content, from = w.performance.now();
              let last = from, worst = 0;
              const step = () => {
                const now = w.performance.now();
                worst = Math.max(worst, now - last);
                last = now;
                if (now - from < 5000) w.requestAnimationFrame(step);
                else sendAsyncMessage("hune-hitch", worst);
              };
              w.requestAnimationFrame(step);
            }) + ")()", false);
            if (arguments[0]) setTimeout(() => ${B}.minimise(), 1500);
          });`,
          [reclaim],
        );
      for (let i = 0; i < 4; i++) {
        await sleep(30_000);
        const without = Math.round(await gaps(false));
        const during = Math.round(await gaps(true));
        console.log(
          `[hitch] longest gap of the page on screen: ${without} ms, during a reclaim ${during} ms`,
        );
      }
      Deno.exit(0);
    }
    const rest = await phase(480);
    const back = await visit(pages.length);
    const short = await phase(150);
    return {
      build,
      round,
      rest,
      back,
      short,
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
const spread = (xs: number[], f = f0) =>
  xs.length
    ? `${f(median(xs)!)} (${f(Math.min(...xs))} to ${f(Math.max(...xs))})`
    : "-";

/** Every line measured, whichever way it goes. */
export function report(all: Results[]): string {
  const sessions = all.flatMap((r) => r.sessions);
  const builds = [...new Set(sessions.map((s) => s.build))];
  const of = (b: string) => sessions.filter((s) => s.build === b);
  const line = (name: string, get: (s: SessionResult) => number[], f = f0) =>
    `| ${name} | ${
      builds.map((b) => spread(of(b).flatMap(get), f)).join(" | ")
    } |`;
  const mem = (
    p: Phase,
    key: "total" | "web" | "main",
    from: number,
    to: number,
  ) => [
    median(
      p.memory.filter((m) => m.at >= from && m.at <= to).map((m) => m[key]),
    )!,
  ];
  const good = (xs: (number | null)[]) =>
    xs.filter((x): x is number => typeof x === "number");
  const rows = [
    ...(["total", "web", "main"] as const).flatMap((k) => [
      line(`${k}, MB, 150 to 300 s`, (s) => mem(s.rest, k, 150, 300)),
      line(`${k}, MB, 330 to 480 s`, (s) => mem(s.rest, k, 330, 480)),
      line(`${k}, MB, second rest, 150 s`, (s) => mem(s.short, k, 150, 150)),
    ]),
    line("CPU over the 480 s, ms", (s) => [s.rest.cpuMs]),
    line(
      "One reclaim, ms",
      (s) => [...s.rest.trims, ...s.short.trims].map((x) => x.ms),
    ),
    line(
      "Longest freeze of the window during it, ms",
      (s) => [...s.rest.trims, ...s.short.trims].map((x) => x.worst),
    ),
    ...(["back", "backAgain"] as const).flatMap((k) => {
      const at = k === "back" ? "After 480 s" : "After 150 s";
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
    `Median (lowest to highest) of ${
      builds.map((b) => `${of(b).length} ${b}`).join(", ")
    } sessions.`,
    "",
    `| | ${builds.join(" | ")} |`,
    `| --- |${" --- |".repeat(builds.length)}`,
    ...rows,
    "",
    "All processes, MB, by time into the 480 s (median of the sessions):",
    "",
    `| Seconds | ${builds.join(" | ")} |`,
    `| --- |${" --- |".repeat(builds.length)}`,
    ...(sessions[0]?.rest.memory ?? []).map(({ at }) =>
      `| ${at} | ${
        builds.map((b) => {
          const xs = of(b).flatMap((s) =>
            s.rest.memory.filter((m) => m.at === at).map((m) => m.total)
          );
          return xs.length ? f0(median(xs)!) : "-";
        }).join(" | ")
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
  const exe = path.resolve(arg("--exe", ""));
  const ways: [string, number][] = [["never", 0], ["300 s (today)", 300], [
    "120 s",
    120,
  ]];
  const out = path.resolve(arg("--out", path.join("_dist", "idle-study")));
  Deno.mkdirSync(out, { recursive: true });
  const results: Results = { sessions: [] };
  const guard = await startGuard();
  for (let round = 0; round < Number(arg("--rounds", "1")); round++) {
    const from = Number(arg("--turn", "0")) + round;
    for (let i = 0; i < ways.length; i++) {
      const [build, at] = ways[(from + i) % ways.length];
      results.sessions.push(await session(build, exe, round, at));
      console.log(`[idle] round ${round + 1}: ${build} done`);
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
