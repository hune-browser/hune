// SPDX-License-Identifier: MPL-2.0

import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  closedTabsIn,
  CSV_COLUMNS,
  growers,
  pageHtml,
  parsePrefList,
  parsePrefsJs,
  reclaimSummary,
  type Sample,
  slope,
  toCsv,
  trends,
} from "./perf-endurance.ts";

const base: Sample = {
  browser: "Hune",
  minute: 0,
  cycles: 0,
  tabs: 10,
  sleeping: 5,
  processes: 8,
  parentMB: 300,
  contentMB: 400,
  totalMB: 700,
  floorParentMB: 250,
  floorTotalMB: 500,
  slept: 5,
  ghostWindows: 0,
  chromeNodes: 2500,
  threads: 300,
  handles: 4000,
  idleCpuPct: 0.5,
  switchMs: 30,
  wakeMs: 120,
  navMs: 60,
  ctrlTMs: 12,
  newTabMs: 130,
  captureMs: 2,
  syncStateKB: 10,
  syncClosedTabs: 0,
  otherMinimizes: 0,
};

const at = (minute: number, over: Partial<Sample> = {}): Sample => ({
  ...base,
  minute,
  ...over,
});

const trendOf = (samples: Sample[], metric: keyof Sample, from = 0) =>
  trends(samples, from).find((t) => t.metric === metric)!;

Deno.test("endurance: slope per minute, none under three points", () => {
  assertEquals(slope([[0, 0], [1, 2], [2, 4]]), 2);
  assertEquals(slope([[0, 5], [1, 5]]), null);
});

Deno.test("endurance: steady memory with noise does not grow", () => {
  const s = [0, 3, 6, 9, 12, 15].map((m, i) =>
    at(m, { floorTotalMB: 500 + (i % 2 ? 8 : -8) })
  );
  assertEquals(trendOf(s, "floorTotalMB").grows, false);
});

Deno.test("endurance: memory that climbs past both bounds grows", () => {
  const s = [0, 3, 6, 9, 12, 15].map((m) =>
    at(m, { floorTotalMB: 500 + m * 10 })
  );
  const t = trendOf(s, "floorTotalMB");
  assert(t.grows, JSON.stringify(t));
  assertEquals(t.perHour, 600);
});

Deno.test("endurance: the warm-up's ramp is not uptime", () => {
  const s = [
    at(0, { floorTotalMB: 300, tabs: 1 }),
    ...[3, 6, 9, 12].map((m) => at(m, { floorTotalMB: 700 })),
  ];
  assert(trendOf(s, "floorTotalMB").grows, "counted from minute 0");
  assertEquals(trendOf(s, "floorTotalMB", 3).grows, false);
});

Deno.test("endurance: one ghost window is a leak", () => {
  const s = [0, 3, 6, 9, 12, 15].map((m) =>
    at(m, { ghostWindows: m > 6 ? 2 : 0 })
  );
  assert(trendOf(s, "ghostWindows").grows);
});

Deno.test("endurance: the CSV has one line per sample, blanks for missing", () => {
  const csv = toCsv([at(0, { handles: null })]).trim().split("\n");
  assertEquals(csv[0], CSV_COLUMNS.join(","));
  assertEquals(csv.length, 2);
  assertEquals(csv[1].split(",")[CSV_COLUMNS.indexOf("handles")], "");
});

Deno.test("endurance: the parts that grew most come first, shrinking ones not at all", () => {
  const g = growers(
    { "explicit/js": 50, "explicit/dom": 20, "explicit/gone": 5 },
    { "explicit/js": 90, "explicit/dom": 15, "explicit/new": 10 },
  );
  assertEquals(g.map((x) => [x.part, x.gain]), [
    ["explicit/js", 40],
    ["explicit/new", 10],
  ]);
});

Deno.test("endurance: closed tabs in the spaces' sync state are counted", () => {
  assertEquals(closedTabsIn(null), 0);
  assertEquals(
    closedTabsIn({
      records: {
        a: { tabs: [{ deleted: true }, { deleted: false }, { deleted: true }] },
        b: { tabs: [{ deleted: true }] },
      },
      deleted: { x: 1, y: 2 },
    }),
    5,
  );
});

Deno.test("endurance: moves before and after a minimisation, as medians", () => {
  const r = reclaimSummary({
    before: [{ switch: [10, 30], nav: [50], ctrlT: 8 }, {
      switch: [20, null],
      nav: [70],
      ctrlT: null,
    }],
    after: [{ switch: [40, 60], nav: [90, 110], ctrlT: 12 }],
  });
  assertEquals(r.switchMs, [20, 50]);
  assertEquals(r.navMs, [60, 100]);
  assertEquals(r.ctrlTMs, [8, 12]);
});

Deno.test("endurance: a prefs file gives its pref() lines, comments left out", () => {
  assertEquals(
    parsePrefsJs(`// pref("commented", 1);
pref("a.b", true);
pref("c", -3);
  pref("d", "x \\"y\\"");
pref('e', 1);
pref("f", '{"k":1}');`),
    { "a.b": true, c: -3, d: 'x "y"', f: '{"k":1}' },
  );
});

Deno.test("endurance: pages are local and the same every run", () => {
  assertEquals(pageHtml(3), pageHtml(3));
  assert(!/https?:\/\//.test(pageHtml(3)), "no absolute URL");
});

Deno.test("parsePrefList: booleans, numbers and text without quotes", () => {
  assertEquals(parsePrefList("a.b=false+c=2+d.e=x"), {
    "a.b": false,
    c: 2,
    "d.e": "x",
  });
  assertThrows(() => parsePrefList("a.b"));
});
