// SPDX-License-Identifier: MPL-2.0
//
// The parts of hune/bench-browsers.ts that need no browser: options,
// discovery with injected paths, the local pages and the JS micro-benchmark
// (run in Deno), process-tree memory and CPU from hand-made readings,
// statistics, the report, the site data and the cleanup guard.

import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from "@std/assert";
import {
  chromiumArgs,
  discover,
  doneRounds,
  HEAVY_SCRIPT_NODES,
  HEAVY_STATIC_NODES,
  heavyPage,
  imageName,
  JS_BENCH,
  longPage,
  METRICS,
  PAGES,
  parseBrowsers,
  parseDevToolsPort,
  parseOptions,
  parseRegDefault,
  parseSnapshot,
  PathRegistry,
  renderMarkdown,
  resolveHune,
  type Results,
  roundOrder,
  siteData,
  type Snapshot,
  snapshotScript,
  summarize,
  summaryOf,
  timings,
  treeCpuPercent,
  treeMemory,
  treePids,
  withOptionalBrave,
} from "./bench-browsers-core.ts";
import type { Proc } from "./perfmon_core.ts";

// ---------------------------------------------------------------- options

Deno.test("options: defaults, quick, rounds", () => {
  const d = parseOptions([]);
  assertEquals(d.rounds, 5);
  assertEquals(d.browsers.map((b) => b.id), [
    "hune",
    "zen",
    "firefox",
    "chrome",
    "edge",
  ]);
  assertEquals(d.explicit, false);
  const q = parseOptions(["--quick"]);
  assertEquals(q.rounds, 2);
  assertEquals(q.quick, true);
  assertEquals(parseOptions(["--quick", "--rounds", "4"]).rounds, 4);
  assertThrows(() => parseOptions(["--rounds", "0"]));
  assertThrows(() => parseOptions(["--rounds", "abc"]));
  assertThrows(() => parseOptions(["--rounds"]));
  assertThrows(() => parseOptions(["--nope"]));
});

Deno.test("options: --browsers with paths, --hune, --yes, --dry-run", () => {
  const o = parseOptions([
    "--browsers",
    'hune=C:\\Apps\\Hune,chrome,edge="C:\\x y\\msedge.exe"',
    "--yes",
    "--dry-run",
    "--out",
    "D:\\r",
  ]);
  assertEquals(o.browsers, [
    { id: "hune", path: "C:\\Apps\\Hune" },
    { id: "chrome" },
    { id: "edge", path: "C:\\x y\\msedge.exe" },
  ]);
  assert(o.explicit && o.yes && o.dryRun);
  assertEquals(o.out, "D:\\r");
  const h = parseOptions(["--hune", "C:\\h"]);
  assertEquals(h.browsers[0], { id: "hune", path: "C:\\h" });
  assertEquals(
    parseOptions(["--browsers", "zen,hune", "--hune", "C:\\h"]).browsers[1],
    { id: "hune", path: "C:\\h" },
  );
  assertThrows(() => parseOptions(["--browsers", "zen", "--hune", "C:\\h"]));
  assertThrows(() => parseBrowsers("zen,zen"));
  assertThrows(() => parseBrowsers(" , "));
  assertThrows(() => parseBrowsers("a b"));
});

Deno.test("quick timings are shorter than the full ones", () => {
  const q = timings(true), f = timings(false);
  assert(q.idleMs < f.idleMs && q.cpuMs < f.cpuMs && q.pauseMs < f.pauseMs);
  assertEquals([f.idleMs, f.cpuMs, f.tabsSettleMs], [15_000, 30_000, 10_000]);
});

// ---------------------------------------------------------------- discovery

const env = (k: string) =>
  ({
    ProgramFiles: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)",
    LOCALAPPDATA: "C:\\Users\\t\\AppData\\Local",
  })[k];

Deno.test("discover: standard folders, registry, given paths, missing", () => {
  const present = new Set([
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "D:\\Apps\\Zen\\zen.exe",
    "E:\\mine\\firefox.exe",
  ]);
  const found = discover(
    [
      { id: "chrome" },
      { id: "edge" },
      { id: "zen" },
      {
        id: "firefox",
        path: "E:\\mine\\firefox.exe",
      },
      { id: "brave" },
      { id: "hune" },
      { id: "opera" },
      {
        id: "zen",
        path: "Z:\\nowhere\\zen.exe",
      },
    ],
    {
      env,
      exists: (f) => present.has(f),
      appPath: (exe) => exe === "zen.exe" ? "D:\\Apps\\Zen\\zen.exe" : null,
    },
  );
  assertEquals(found.map((f) => [f.id, f.source]), [
    ["chrome", "standard"],
    ["edge", "standard"],
    ["zen", "registry"],
    ["firefox", "given"],
    ["brave", "none"],
    ["hune", "none"],
    ["opera", "none"],
    ["zen", "none"],
  ]);
  assertEquals(found[1].exe, [...present][1]);
  assertStringIncludes(found[5].note!, "--hune");
  assertStringIncludes(found[6].note!, "unknown browser");
  assertStringIncludes(found[7].note!, "nothing at");
});

Deno.test("resolveHune: exe, folder, a folder one level down", () => {
  const present = new Set([
    "C:\\a\\hune.exe",
    "C:\\b\\Hune-portable\\hune.exe",
  ]);
  const ex = (f: string) => present.has(f);
  assertEquals(resolveHune("C:\\a\\hune.exe", ex), "C:\\a\\hune.exe");
  assertEquals(resolveHune("C:\\a\\", ex), "C:\\a\\hune.exe");
  assertEquals(resolveHune("C:\\b", ex), null);
  assertEquals(
    resolveHune("C:\\b", ex, () => ["x", "Hune-portable"]),
    "C:\\b\\Hune-portable\\hune.exe",
  );
  assertEquals(resolveHune("C:\\none.exe", ex), null);
});

Deno.test("Brave joins the default list only when installed", () => {
  const base = [{ id: "hune" }];
  assertEquals(withOptionalBrave(base, false, true).length, 2);
  assertEquals(withOptionalBrave(base, false, false).length, 1);
  assertEquals(withOptionalBrave(base, true, true).length, 1);
});

Deno.test("registry and exe names", () => {
  assertEquals(
    parseRegDefault(
      "\r\nHKEY_LOCAL_MACHINE\\...\\chrome.exe\r\n    (Default)    REG_SZ    C:\\P\\chrome.exe\r\n",
    ),
    "C:\\P\\chrome.exe",
  );
  assertEquals(parseRegDefault("ERROR: not found"), null);
  assertEquals(imageName("C:\\Program Files\\Zen Browser\\ZEN.exe"), "zen");
});

// ---------------------------------------------------------------- launch

Deno.test("Chromium command line: throwaway profile, no prompts, no real port", () => {
  const a = chromiumArgs("C:\\tmp\\p", "http://127.0.0.1:1/start");
  assert(a.includes("--user-data-dir=C:\\tmp\\p"));
  assert(a.includes("--remote-debugging-port=0"));
  for (
    const f of [
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
    ]
  ) assert(a.includes(f), f);
  assertEquals(a.at(-1), "http://127.0.0.1:1/start");
  assertEquals(
    parseDevToolsPort("9222\r\n/devtools/browser/abc-def\r\n"),
    { port: 9222, path: "/devtools/browser/abc-def" },
  );
  assertEquals(parseDevToolsPort("0\n/x"), null);
  assertEquals(parseDevToolsPort("9222"), null);
});

// ---------------------------------------------------------------- pages

Deno.test("pages: every measure reports to the loopback server, no outside URL", () => {
  assertEquals(Object.keys(PAGES).sort(), [
    "/heavy",
    "/js",
    "/long",
    "/start",
    "/tab",
  ]);
  const name = {
    "/start": "start",
    "/tab": "tab",
    "/heavy": "heavy",
    "/long": "scroll",
    "/js": "js",
  } as Record<string, string>;
  for (const [p, f] of Object.entries(PAGES)) {
    const html = f();
    assertStringIncludes(html, `report("${name[p]}"`);
    assert(!/https?:\/\//.test(html.replace(/xmlns="[^"]*"/g, "")), p);
  }
});

Deno.test("heavy page: a big DOM, as many nodes as announced", () => {
  const html = heavyPage();
  const divs = (html.match(/<div class="k/g) ?? []).length;
  assertEquals(divs, HEAVY_STATIC_NODES / 3);
  assert(html.length > 200_000);
  assertEquals(HEAVY_SCRIPT_NODES, 3000);
  assertStringIncludes(longPage(), "scrollBy(0, 40)");
});

Deno.test("JS micro-benchmark runs in Deno: numbers, deterministic checksum", () => {
  const run = (scale: number) =>
    new Function("SCALE", JS_BENCH)(scale) as {
      total: number;
      parts: Record<string, number>;
      sink: number;
      runs: number[];
    };
  const a = run(0.002), b = run(0.002);
  assertEquals(a.sink, b.sink);
  assertEquals(Object.keys(a.parts), [
    "ints",
    "floats",
    "arrays",
    "objects",
    "strings",
    "sort",
    "maps",
  ]);
  assert(Number.isFinite(a.total) && a.total >= 0);
  assertEquals(a.runs.length, 3);
  assert(a.runs[0] <= a.runs[1] && a.runs[1] <= a.runs[2]);
});

// ---------------------------------------------------------------- processes

const P = (
  pid: number,
  ppid: number,
  name: string,
  mb: number,
  cpu: number,
  ts: number,
): Proc => ({ pid, ppid, name, ws: mb * 1048576, commit: 0, cpu, ts });

const snap = (procs: Proc[], cmds: [number, string][] = []): Snapshot => ({
  procs,
  cmds: new Map(cmds),
  t: 0,
});

Deno.test("snapshot script lists the browsers; parse reads rows and command lines", () => {
  assertStringIncludes(
    snapshotScript(["Chrome.exe", "zen.exe"]),
    "'chrome.exe','zen.exe'",
  );
  const text = [
    'C {"100":"C:\\\\x\\\\chrome.exe --user-data-dir=C:\\\\tmp\\\\p"}',
    "P 1700000000000 100,4,chrome,52428800,1,500,1000;101,100,chrome,10485760,1,10,1000;bad",
  ].join("\r\n");
  const s = parseSnapshot(text)!;
  assertEquals(s.t, 1700000000000);
  assertEquals(s.procs.map((p) => p.pid), [100, 101]);
  assertEquals(s.cmds.get(100), "C:\\x\\chrome.exe --user-data-dir=C:\\tmp\\p");
  assertEquals(parseSnapshot("nothing"), null);
});

Deno.test("tree: root, descendants of any name, marker roots, never a stranger", () => {
  const s = snap(
    [
      P(10, 1, "chrome", 100, 0, 0), // the launched browser
      P(11, 10, "chrome", 50, 0, 0), // renderer
      P(12, 10, "chrome_crashpad_handler", 5, 0, 0),
      P(13, 11, "chrome", 20, 0, 0),
      P(20, 1, "chrome", 900, 0, 0), // the user's own Chrome
      P(21, 20, "chrome", 900, 0, 0),
      P(30, 1, "zen", 40, 0, 0), // handed-over main process
      P(31, 30, "plugin-container", 60, 0, 0),
    ],
    [[30, "C:\\z\\zen.exe -profile C:\\Temp\\hune-bench-profile-AB"], [
      20,
      "chrome.exe",
    ]],
  );
  assertEquals(treePids(s, 10, "C:\\Temp\\hune-bench-profile-XY"), [
    10,
    11,
    12,
    13,
  ]);
  assertEquals(
    treePids(s, 99, "c:/temp/hune-bench-profile-ab"),
    [30, 31],
  );
  // A reused pid with another name is not ours.
  assertEquals(treePids(s, 20, "C:\\none", "zen"), []);
  assertEquals(treePids(s, 20, "C:\\none", "chrome"), [20, 21]);
  assertEquals(treeMemory(s, [10, 11, 12, 13]), { processes: 4, mb: 175 });
});

Deno.test("tree CPU: delta of CPU time over the elapsed clock, new processes from zero", () => {
  const sec = 10_000_000; // 100 ns units
  const before = snap([
    P(1, 0, "x", 1, 5 * sec, 100 * sec),
    P(2, 1, "x", 1, 0, 100 * sec),
  ]);
  const after = snap([
    P(1, 0, "x", 1, 6 * sec, 130 * sec),
    P(2, 1, "x", 1, 3 * sec, 130 * sec),
    P(3, 1, "x", 1, 3 * sec, 130 * sec),
  ]);
  // (1 + 3 + 3) s of CPU in 30 s
  assertEquals(treeCpuPercent(before, after, [1, 2], [1, 2, 3]), 23.3);
  assertEquals(treeCpuPercent(before, after, [1, 2], [99]), null);
  const same = snap([P(1, 0, "x", 1, 5 * sec, 100 * sec)]);
  assertEquals(treeCpuPercent(before, same, [1], [1]), null);
});

// ---------------------------------------------------------------- results

Deno.test("statistics: median, min, max, ignores non numbers", () => {
  assertEquals(summarize([5, 1, 3]), { median: 3, min: 1, max: 5, n: 3 });
  assertEquals(summarize([1, 2, 3, 4]), { median: 2.5, min: 1, max: 4, n: 4 });
  assertEquals(summarize([2, NaN]), { median: 2, min: 2, max: 2, n: 1 });
  assertEquals(summarize([]), null);
});

function results(): Results {
  return {
    version: 1,
    startedAt: "2026-12-08T10-00-00",
    options: { rounds: 3, quick: false, timings: timings(false) },
    machine: { os: "Windows 11", cpu: "Test CPU", ramGB: 16 },
    browsers: {
      hune: { label: "Hune", engine: "gecko", exe: "h", version: "0.9.0" },
      chrome: {
        label: "Chrome",
        engine: "chromium",
        exe: "c",
        version: "150.0.1",
      },
    },
    runs: {
      hune: [
        { round: 1, ok: true, values: { idleMB: 400, scrollFps: 60 }, at: "" },
        { round: 2, ok: true, values: { idleMB: 420, scrollFps: 58 }, at: "" },
        { round: 3, ok: false, values: {}, error: "start: timeout", at: "" },
      ],
      chrome: [{ round: 1, ok: true, values: { idleMB: 600 }, at: "" }],
    },
    notes: ["Zen skipped"],
  };
}

Deno.test("rounds: resume skips done rounds, order rotates per round", () => {
  const r = results();
  assertEquals([...doneRounds(r, "hune")], [1, 2]);
  assertEquals([...doneRounds(r, "edge")], []);
  assertEquals(roundOrder(["a", "b", "c"], 1), ["a", "b", "c"]);
  assertEquals(roundOrder(["a", "b", "c"], 2), ["b", "c", "a"]);
  assertEquals(roundOrder(["a", "b", "c"], 4), ["a", "b", "c"]);
  assertEquals(roundOrder([], 3), []);
  assertEquals(summaryOf(r.runs.hune, "idleMB")?.median, 410);
});

Deno.test("site data: flat rows of browser, version, metric, median, unit", () => {
  const d = siteData(results());
  const row = d.rows.find((x) =>
    x.browser === "Hune" && x.metric === "idleMB"
  )!;
  assertEquals(row, {
    browser: "Hune",
    version: "0.9.0",
    metric: "idleMB",
    median: 410,
    unit: "MB",
    min: 400,
    max: 420,
    rounds: 2,
  });
  assertEquals(d.rows.filter((x) => x.browser === "Chrome").length, 1);
  assertEquals(d.metrics.length, METRICS.length);
  assertEquals(d.machine.cpu, "Test CPU");
});

Deno.test("markdown report: one row per metric, failed rounds and notes listed", () => {
  const md = renderMarkdown(results());
  assertStringIncludes(md, "| Metric | Hune 0.9.0 | Chrome 150.0.1 |");
  assertStringIncludes(md, "410 (400 to 420)");
  assertStringIncludes(md, "| 600 |");
  assertStringIncludes(md, "n/a");
  assertStringIncludes(md, "Hune, round 3: start: timeout");
  assertStringIncludes(md, "- Zen skipped");
  assertEquals(
    md.split("\n").filter((l) => l.startsWith("| ")).length,
    METRICS.length + 2,
  );
});

// ---------------------------------------------------------------- cleanup

Deno.test("PathRegistry deletes only registered folders inside the temp root", () => {
  const reg = new PathRegistry("C:\\Users\\t\\AppData\\Local\\Temp");
  const mine = reg.add(
    "C:\\Users\\t\\AppData\\Local\\Temp\\hune-bench-profile-1",
  );
  reg.add("C:\\Users\\t\\Documents\\oops");
  reg.add("C:\\Users\\t\\AppData\\Local\\Temp");
  const removed: string[] = [];
  const left = reg.cleanup((p) => void removed.push(p));
  assertEquals(removed, [mine]);
  assertEquals(left.sort(), [
    "C:\\Users\\t\\AppData\\Local\\Temp",
    "C:\\Users\\t\\Documents\\oops",
  ]);
  assertEquals(
    reg.mayDelete("C:\\Users\\t\\AppData\\Local\\Temp\\other"),
    false,
  );
  assertEquals(new PathRegistry("C:\\").mayDelete("C:\\x"), false);
});

Deno.test("PathRegistry keeps a folder it could not delete", () => {
  const reg = new PathRegistry("C:\\T");
  reg.add("C:\\T\\a");
  assertEquals(
    reg.cleanup(() => {
      throw new Error("locked");
    }),
    ["C:\\T\\a"],
  );
  assert(reg.has("C:\\T\\a"));
});

// ---------------------------------------------------------------- server

Deno.test("loopback server: serves the pages uncached, collects beacons by run", async () => {
  const { benchServer } = await import("./bench-browsers.ts");
  const site = benchServer();
  try {
    const r = await fetch(`${site.base}/start?r=a`);
    assertEquals(r.headers.get("cache-control"), "no-store");
    assertStringIncludes(await r.text(), "<title>Start</title>");
    assertEquals((await fetch(`${site.base}/nope`)).status, 404);
    for (const run of ["a", "b", "a"]) {
      const p = await fetch(`${site.base}/b/tab?r=${run}`, {
        method: "POST",
        body: JSON.stringify({ n: 1 }),
      });
      await p.body?.cancel();
    }
    assertEquals(site.count("a", "tab"), 2);
    assertEquals((await site.wait("a", "tab", 2, 500)).length, 2);
    assertEquals((await site.wait("b", "tab", 1, 500))[0].body, { n: 1 });
    await assertRejects(() => site.wait("b", "tab", 2, 100), Error, "1 of 2");
  } finally {
    await site.close();
  }
});
