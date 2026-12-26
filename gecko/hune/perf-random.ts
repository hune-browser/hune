// SPDX-License-Identifier: MPL-2.0
//
// What random use leaves behind, in Hune and in the Firefox of its runtime
// (#426, #374). The deep sweep's random bursts (qa-monkey.ts) end with more
// memory than they began with: the same seed, the same actions, on both
// browsers, tell whether it is Hune's layer or the engine's caches.
//
//   deno run -A hune/perf-random.ts --hune <Hune folder>
//       --exe firefox=<firefox.exe> [--rounds 3] [--actions 1500]
//       [--seed 100] [--skip hunePage,theme] [--only hune] [--out <dir>]
//
// Each round starts a new profile, and the browsers take turns going first.
// Memory is read with the tabs closed, idle, after about:memory's "Minimize
// memory usage": at the start, after the actions, and once more two minutes
// later. Hune keeps a sleeping tab for each folder and space left. What Firefox does not have (spaces, compact mode) does nothing
// there. Method and results: docs/light.md, "Random use".

import * as path from "@std/path";
import { ensureDir } from "@std/fs";
import { arg, exeOf } from "./qa-core.ts";
import {
  chrome,
  close,
  fixtureServer,
  minimizedMemory,
  type PhaseOptions,
  sleep,
  withTimeout,
} from "./autotest-browser.ts";
import { act, ONE_TAB, openMonkey, sequence } from "./qa-monkey.ts";
import { rng } from "./autotest-core.ts";
import { type Browser, parseExes } from "./perf-aged-profile.ts";
import { median } from "./perfmon_core.ts";

const FIREFOX_PAGES = [
  "about:preferences",
  "about:newtab",
  "about:addons",
  "about:logins",
  "about:about",
  "about:downloads",
];

interface Sample {
  mb: number;
  /** MB by kind of process. */
  types: Record<string, number>;
  processes: number;
  /** The main process's explicit memory by reporter, MB. */
  parent: Record<string, number>;
  state: Record<string, number>;
}

const DETAIL = `
  const info = await ChromeUtils.requestProcInfo();
  const types = { main: info.memory };
  for (const c of info.children) types[c.type] = (types[c.type] ?? 0) + c.memory;
  const mgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
  const parent = {};
  await new Promise((done) => {
    setTimeout(done, 60000);
    mgr.getReports((proc, path, kind, units, amount) => {
      if (proc || units !== Ci.nsIMemoryReporter.UNITS_BYTES || !path.startsWith("explicit/")) return;
      const key = path.split("/").slice(1, 5).join("/").replace(/, id=\\d+|0x[0-9a-f]+|\\(pid \\d+\\)/g, "");
      parent[key] = (parent[key] ?? 0) + amount;
    }, null, done, null, false);
  });
  const mb = (o, min) => Object.fromEntries(Object.entries(o)
    .filter(([, v]) => v > min).map(([k, v]) => [k, Math.round(v / 104857.6) / 10]));
  const count = (f) => { try { return f(); } catch { return -1; } };
  return {
    processes: 1 + info.children.length,
    types: mb(types, 0),
    parent: mb(parent, 524288),
    state: {
      tabs: gBrowser.tabs.length,
      // Hune keeps a tab in each.
      spaces: document.querySelectorAll("#hune-spaces .hune-spaces-dot").length,
      windows: [...Services.wm.getEnumerator(null)].length,
      ghostWindows: count(() => mgr.ghostWindows),
      nodes: document.getElementsByTagName("*").length,
      closedTabs: count(() => SessionStore.getClosedTabCount()),
      closedWindows: count(() => SessionStore.getClosedWindowCount()),
    },
  };`;

export interface Row {
  browser: string;
  round: number;
  seed: number;
  failed: string[];
  start: Sample;
  end: Sample;
  later: Sample;
}

async function pass(
  o: PhaseOptions,
  b: Browser,
  round: number,
  seed: number,
  actions: number,
  skip: string[],
): Promise<Row> {
  const site = fixtureServer();
  const s = await openMonkey(o, {}, b.exe);
  const sample = async (wait: number): Promise<Sample> => {
    await chrome(s.m, ONE_TAB);
    await sleep(wait);
    const { mb } = await minimizedMemory(s.m);
    return { mb, ...await chrome<Omit<Sample, "mb">>(s.m, DETAIL) };
  };
  try {
    const start = await sample(15_000);
    const random = rng(seed ^ 0x9e3779b9);
    const failed: string[] = [];
    for (const a of sequence(seed, actions)) {
      // Drawn even for a skipped one: the pace stays the same.
      const pause = 40 + Math.floor(random() * 100);
      if (!skip.includes(a)) {
        const pages = b.hune ? undefined : FIREFOX_PAGES;
        await withTimeout(act(s.m, a, random, site.base, pages), 20_000, a)
          .catch((e) => failed.push(`${a}: ${String(e).slice(0, 200)}`));
      }
      if (failed.length > 20) throw new Error(failed.join("\n"));
      await sleep(pause);
    }
    await chrome(
      s.m,
      "for (const w of Services.wm.getEnumerator('navigator:browser')) if (w !== window) w.close();",
    );
    return {
      browser: b.name,
      round,
      seed,
      failed,
      start,
      end: await sample(15_000),
      later: await sample(120_000),
    };
  } finally {
    await close(s);
    await site.close();
  }
}

/** Medians per browser, then what grew most in the main process. */
export function report(rows: Row[]): string {
  const cell = (xs: number[]) =>
    `${Math.round(median(xs)!)} (${Math.round(Math.min(...xs))} to ${
      Math.round(Math.max(...xs))
    })`;
  const names = [...new Set(rows.map((r) => r.browser))];
  const lines = [
    `| MB, tabs closed, minimised | ${names.join(" | ")} |`,
    `| --- |${" --- |".repeat(names.length)}`,
  ];
  const line = (what: string, of: (r: Row) => number) =>
    lines.push(
      `| ${what} | ${
        names.map((n) => cell(rows.filter((r) => r.browser === n).map(of)))
          .join(" | ")
      } |`,
    );
  line("All processes, start", (r) => r.start.mb);
  line("All processes, after the actions", (r) => r.end.mb);
  line("All processes, 2 minutes later", (r) => r.later.mb);
  line("Gained", (r) => r.later.mb - r.start.mb);
  const kinds = [
    ...new Set(
      rows.flatMap((r) => Object.keys({ ...r.start.types, ...r.later.types })),
    ),
  ];
  for (const k of kinds) {
    line(
      `Gained, ${k}`,
      (r) => (r.later.types[k] ?? 0) - (r.start.types[k] ?? 0),
    );
  }
  line("Processes, start", (r) => r.start.processes);
  line("Processes, 2 minutes later", (r) => r.later.processes);
  for (const n of names) {
    const mine = rows.filter((r) => r.browser === n);
    const keys = new Set(mine.flatMap((r) => Object.keys(r.later.parent)));
    const grown = [...keys].map((k) =>
      [
        k,
        median(
          mine.map((r) => (r.later.parent[k] ?? 0) - (r.start.parent[k] ?? 0)),
        )!,
      ] as const
    ).filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 25);
    lines.push("", `${n}, main process, gained by reporter (MB, median):`, "");
    for (const [k, v] of grown) lines.push(`- ${v.toFixed(1)} ${k}`);
    lines.push(
      "",
      `${n}, at the end: ${JSON.stringify(mine.map((r) => r.later.state))}`,
    );
    lines.push(
      `Actions that failed: ${mine.map((r) => r.failed.length).join(", ")}`,
    );
  }
  return lines.join("\n") + "\n";
}

async function main() {
  const bin = path.resolve(arg("--hune", ""));
  const out = path.resolve(arg("--out", "_dist/perf-random"));
  const rounds = Number(arg("--rounds", "3"));
  const actions = Number(arg("--actions", "1500"));
  const first = Number(arg("--seed", "100"));
  const skip = arg("--skip", "").split(",").filter(Boolean);
  const only = arg("--only", "").split(",").filter(Boolean);
  const browsers = [
    { name: "hune", exe: exeOf(bin), hune: true },
    ...parseExes(arg("--exe", "")),
  ].filter((b) => !only.length || only.includes(b.name));
  await ensureDir(out);
  const o: PhaseOptions = {
    bin,
    out,
    quiet: true,
    quick: false,
    resume: false,
    instance: 0,
  };
  const rows: Row[] = [];
  for (let r = 0; r < rounds; r++) {
    for (const b of r % 2 ? browsers.toReversed() : browsers) {
      const row = await pass(o, b, r, first + r, actions, skip);
      console.log(b.name, r, row.start.mb, row.end.mb, row.later.mb);
      rows.push(row);
      Deno.writeTextFileSync(
        path.join(out, "random.json"),
        JSON.stringify(rows, null, 1),
      );
      Deno.writeTextFileSync(path.join(out, "results.md"), report(rows));
    }
  }
  console.log(report(rows));
}

if (import.meta.main) {
  await main();
  Deno.exit(0);
}
