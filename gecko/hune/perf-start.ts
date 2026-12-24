// SPDX-License-Identifier: MPL-2.0
//
// Start-up of several builds of Hune, alternated: every round starts each
// build once per case, in an order that turns, so what the machine does
// meanwhile falls on all of them (docs/perf/start.md).
//
//   first   a profile never started
//   later   the same profile, started twice before; then new windows of it
//   bar     a later launch with the bookmarks bar always on
//
//   deno run -A hune/perf-start.ts --builds before=<Hune folder>,after=<Hune folder>
//       [--rounds 10] [--cases first,later,bar] [--windows 3] [--out <dir>]
//
// "Shown" is the first animation frame with the bars, read from the start-up
// recorder (hune-theme/startup-frames.ts), from the process start or from the
// call that opens the window. Headless, in the QA sandbox: no window opens
// and no real profile is touched.

import * as path from "@std/path";
import { copy, ensureDir } from "@std/fs";
import { arg, poll, quit, type Session, sleep, start } from "./qa-core.ts";
import { cleanupSandboxes } from "./qa-sandbox.ts";
import { median } from "./perfmon_core.ts";

const PREFS = {
  "browser.startup.page": 3,
  "browser.aboutwelcome.enabled": false,
  "app.update.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.favicons.auto": false,
  "hune.theme.mode": "day",
  "hune.qa.startupFrames": true,
};

export type Sample = Record<string, number>;

/** The builds of round `r`, in an order that turns: none is always first. */
export function orderOf<T>(builds: T[], r: number): T[] {
  const from = r % builds.length;
  const turned = [...builds.slice(from), ...builds.slice(0, from)];
  return Math.floor(r / builds.length) % 2 ? turned.reverse() : turned;
}

/**
 * One line per case and metric: each build's median and range, then the
 * median of the differences with the first build, round by round.
 */
export function startTable(
  builds: string[],
  runs: { build: string; kase: string; round: number; sample: Sample }[],
): string {
  const lines = [
    `| | ${builds.join(" | ")} |${
      builds.slice(1).map((b) => ` ${b}, difference per round |`).join("")
    }`,
    `|${" --- |".repeat(2 * builds.length)}`,
  ];
  const rows = new Map<string, [string, string]>();
  for (const r of runs) {
    for (const m of Object.keys(r.sample)) {
      rows.set(`${r.kase} ${m}`, [r.kase, m]);
    }
  }
  for (const [kase, metric] of rows.values()) {
    const of = (build: string) =>
      new Map(
        runs.filter((r) => r.build === build && r.kase === kase)
          .map((r) => [r.round, r.sample[metric]]),
      );
    const all = builds.map(of);
    const cells = all.map((m) => {
      const v = [...m.values()].filter(Number.isFinite);
      return v.length
        ? `${Math.round(median(v))} (${Math.round(Math.min(...v))}-${
          Math.round(Math.max(...v))
        })`
        : "-";
    });
    const gaps = all.slice(1).map((m) => {
      const d = [...m].map(([round, v]) => v - (all[0].get(round) ?? NaN))
        .filter(Number.isFinite);
      if (!d.length) return "-";
      const gain = d.filter((x) => x < 0).length;
      return `${Math.round(median(d))} (sooner in ${gain} of ${d.length})`;
    });
    lines.push(`| ${kase}: ${metric} | ${[...cells, ...gaps].join(" | ")} |`);
  }
  return lines.join("\n");
}

const READ =
  `const f = (window.huneStartupFrames ?? []).find((x) => x.opacity > 0);
  if (!f) return null;
  const i = Services.startup.getStartupInfo(), p = i.process.getTime();
  return {
    "interface shown": performance.timing.domContentLoadedEventStart + f.t - p,
    "session restored": i.sessionRestored ? i.sessionRestored.getTime() - p : NaN,
    "document loaded": performance.timing.domContentLoadedEventStart - p,
    "from the theme's start to the interface": f.t - (window.huneStartupFrames.find((x) => /hune-theme=/.test(x.attrs))?.t ?? NaN),
  };`;

/**
 * When the last of the bars' texts and icons arrived, and the first visible
 * frame. Null for a build whose recorder does not note them: it never counts
 * as complete.
 */
const COMPLETE = `const all = window.huneStartupFrames;
  const seen = all.filter((x) => x.opacity > 0), last = all.at(-1).content;
  if (last === undefined) return null;
  const bare = seen.filter((x) => x.content !== last).at(-1);
  const f = bare ? seen[seen.indexOf(bare) + 1] : seen[0];
  return { t: performance.timing.domContentLoadedEventStart + f.t - Services.startup.getStartupInfo().process.getTime(),
    first: bare ? seen[0].content + " -> " + last : "" };`;

const NEW_WINDOW = `return (async () => {
  const t0 = Date.now();
  const w = OpenBrowserWindow();
  let f;
  while (!(f = (w.huneStartupFrames ?? []).find((x) => x.opacity > 0)) && Date.now() - t0 < 15000) {
    await new Promise((r) => setTimeout(r, 20));
  }
  const from = f && w.performance.timing.domContentLoadedEventStart - t0;
  await new Promise((r) => setTimeout(r, 1500));
  const seen = (w.huneStartupFrames ?? []).filter((x) => x.opacity > 0);
  // The frame from which nothing of the layout moves any more.
  const layout = (x) => [x.bookmarks, x.sidebar, x.urlLeft].join();
  const moved = seen.findLastIndex((x) => layout(x) !== layout(seen.at(-1)));
  w.close();
  await new Promise((r) => setTimeout(r, 500));
  return f ? { shown: from + f.t, still: from + seen[moved + 1].t } : null;
})();`;

const BAR = `return PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/", title: "bookmark" })
  .then(() => { setToolbarVisibility(document.getElementById("PersonalToolbar"), "always", true); return true; });`;

async function open(bin: string, profile: string): Promise<Session> {
  const s = await start(bin, { profile, prefs: PREFS, coldStart: false });
  await s.m.setContext("chrome");
  return s;
}

async function measure(
  bin: string,
  profile: string,
  windows: number,
): Promise<Sample> {
  const s = await open(bin, profile);
  try {
    const got = await poll<Sample | null>(
      () => s.m.executeScript(READ),
      (v) => !!v,
    );
    if (!got) throw new Error("the interface never showed");
    const sample = Object.fromEntries(
      Object.entries(got).filter(([, v]) => Number.isFinite(v)),
    );
    await sleep(1500);
    const whole = await s.m.executeScript(COMPLETE);
    if (whole) {
      sample["texts and icons in"] = whole.t;
      sample["first frame incomplete (1 = yes)"] = whole.first ? 1 : 0;
      if (whole.first) {
        console.log(`[start] first visible frame: ${whole.first}`);
      }
    }
    const opened: { shown: number; still: number }[] = [];
    for (let i = 0; i < windows; i++) {
      const w = await s.m.executeScript(NEW_WINDOW);
      if (w) opened.push(w);
    }
    if (opened.length) {
      sample["new window shown"] = median(opened.map((w) => w.shown));
      sample["new window in place"] = median(opened.map((w) => w.still));
    }
    return sample;
  } finally {
    await quit(s);
  }
}

async function main(): Promise<void> {
  const builds = arg("--builds", "").split(",").filter(Boolean).map((b) => {
    const [name, ...dir] = b.split("=");
    return { name, bin: path.resolve(dir.join("=")) };
  });
  if (!builds.length) throw new Error("--builds name=<Hune folder>,... needed");
  const rounds = Number(arg("--rounds", "10"));
  const windows = Number(arg("--windows", "3"));
  // Each round's figure is the median of that many launches, builds in turn.
  const launches = Number(arg("--launches", "1"));
  const cases = arg("--cases", "first,later,bar").split(",");
  const out = path.resolve(arg("--out", path.join("_dist", "perf-start")));
  await ensureDir(out);
  const work = Deno.makeTempDirSync({ prefix: "hune-start-" });
  const runs: {
    build: string;
    kase: string;
    round: number;
    sample: Sample;
  }[] = [];
  try {
    const master = (build: string, kase: string) =>
      path.join(work, `${build}-${kase}`);
    for (const { name, bin } of builds) {
      for (const kase of cases) {
        const dir = master(name, kase);
        await ensureDir(dir);
        if (kase === "first") continue;
        // Twice: Gecko writes its startup cache during the first start and
        // reads it from the second on.
        for (let i = 0; i < 2; i++) {
          const s = await open(bin, dir);
          await sleep(4000);
          if (kase === "bar" && !i) await s.m.executeScript(BAR);
          await sleep(4000);
          await quit(s);
        }
      }
    }
    for (let round = 0; round < rounds; round++) {
      for (const kase of cases) {
        const got = new Map<string, Sample[]>(builds.map((b) => [b.name, []]));
        for (let l = 0; l < launches; l++) {
          for (
            const { name, bin } of orderOf(builds, round * launches + l)
          ) {
            const profile = path.join(work, "run");
            await copy(master(name, kase), profile);
            const sample = await measure(
              bin,
              profile,
              kase === "later" ? windows : 0,
            );
            got.get(name)!.push(sample);
            console.log(
              `[start] round ${round + 1} ${kase} ${name}: ${
                JSON.stringify(sample)
              }`,
            );
            await Deno.remove(profile, { recursive: true });
          }
        }
        for (const { name } of builds) {
          const all = got.get(name)!;
          runs.push({
            build: name,
            kase,
            round,
            sample: Object.fromEntries(
              Object.keys(all[0]).map((k) => [
                k,
                median(all.map((s) => s[k]).filter(Number.isFinite)),
              ]),
            ),
          });
        }
      }
    }
  } finally {
    await Deno.remove(work, { recursive: true }).catch(() => {});
    cleanupSandboxes();
  }
  const table = startTable(builds.map((b) => b.name), runs);
  await Deno.writeTextFile(
    path.join(out, "results.json"),
    JSON.stringify({ rounds, windows, runs }, null, 2),
  );
  await Deno.writeTextFile(
    path.join(out, "results.md"),
    `${table}\n\nMedians and ranges of ${rounds} rounds, ms.\n`,
  );
  console.log(table);
}

if (import.meta.main) {
  await main();
  Deno.exit(0);
}
