// SPDX-License-Identifier: MPL-2.0
//
// The idle and start pass of v1 (docs/light.md, "Idle and start pass (v1)"):
// work Hune does while nothing happens.
//   deno test -A hune/idle_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  cpuBetween,
  parsePrefs,
  parseWindows,
  type Snapshot,
} from "./idle-probe.ts";
import {
  hasSleepCandidate,
  PRESSURE_MIN_INACTIVE_MS,
  type SleepCandidateTab,
} from "../browser-features/chrome/common/tab-auto-unload/types.ts";

const NOW = 10_000_000;
const loaded = { isConnected: true };
const tab = (t: Partial<SleepCandidateTab>): SleepCandidateTab => ({
  selected: false,
  undiscardable: false,
  lastAccessed: NOW - 10 * 60_000,
  linkedBrowser: loaded,
  ...t,
});

Deno.test("tab sleep: one tab in front leaves nothing to put to sleep", () => {
  assertEquals(
    hasSleepCandidate([tab({ selected: true })], NOW, PRESSURE_MIN_INACTIVE_MS),
    false,
  );
});

Deno.test("tab sleep: kept awake, not loaded or just used is no candidate", () => {
  const none = [
    tab({ selected: true }),
    tab({ undiscardable: true }),
    tab({ pinned: true }),
    tab({ linkedBrowser: { isConnected: false } }),
    tab({ linkedBrowser: null }),
    tab({ lastAccessed: NOW - PRESSURE_MIN_INACTIVE_MS + 1 }),
  ];
  assertEquals(hasSleepCandidate(none, NOW, PRESSURE_MIN_INACTIVE_MS), false);
});

Deno.test("tab sleep: a loaded background tab unused for the floor is one", () => {
  assert(
    hasSleepCandidate(
      [
        tab({ selected: true }),
        tab({ lastAccessed: NOW - PRESSURE_MIN_INACTIVE_MS }),
      ],
      NOW,
      PRESSURE_MIN_INACTIVE_MS,
    ),
  );
  // No known last use counts as unused, as in Firefox's TabUnloader.
  assert(
    hasSleepCandidate(
      [tab({ lastAccessed: undefined })],
      NOW,
      PRESSURE_MIN_INACTIVE_MS,
    ),
  );
});

Deno.test("tab sleep: the settings page and the feature read the same defaults", async () => {
  const { DEFAULT_SETTINGS, firefoxUnloadFloorMs } = await import(
    "../browser-features/chrome/common/tab-auto-unload/types.ts"
  );
  const prefs = await Deno.readTextFile(
    new URL("./prefs/hune.js", import.meta.url),
  );
  const m = /pref\("hune\.tabs\.autoUnload", '([^']+)'\)/.exec(prefs);
  assert(m, "the shipped hune.tabs.autoUnload pref");
  assertEquals(JSON.parse(m[1]), DEFAULT_SETTINGS);
  const floor =
    /pref\("browser\.tabs\.min_inactive_duration_before_unload", (\d+)\)/
      .exec(prefs);
  assert(floor, "the shipped low-memory unload floor");
  assertEquals(Number(floor[1]), firefoxUnloadFloorMs(DEFAULT_SETTINGS));
});

Deno.test("tab sleep: Firefox's low-memory floor follows the delay, on the default branch", async () => {
  const {
    DEFAULT_SETTINGS,
    FIREFOX_UNLOAD_OFF_MS,
    FIREFOX_UNLOAD_PREF,
    MAX_INACTIVE_MINUTES,
    firefoxUnloadFloorMs,
    writeFirefoxUnloadFloor,
  } = await import(
    "../browser-features/chrome/common/tab-auto-unload/types.ts"
  );
  const on = { ...DEFAULT_SETTINGS, enabled: true, minInactiveMinutes: 45 };
  const off = { ...DEFAULT_SETTINGS, enabled: false, minInactiveMinutes: 5 };
  assertEquals(firefoxUnloadFloorMs(on), 45 * 60_000);
  assertEquals(firefoxUnloadFloorMs(off), FIREFOX_UNLOAD_OFF_MS);
  assertEquals(
    firefoxUnloadFloorMs({ ...on, minInactiveMinutes: 40_000 }),
    FIREFOX_UNLOAD_OFF_MS,
    "a huge delay never overflows the int pref",
  );
  assertEquals(MAX_INACTIVE_MINUTES, 35_791);

  const def = new Map<string, number>();
  const sets: string[] = [];
  const prefs = {
    getDefaultBranch: () => ({
      getIntPref: (n: string, d: number) => def.get(n) ?? d,
      setIntPref: (n: string, v: number) => {
        sets.push(n);
        def.set(n, v);
      },
    }),
  };
  writeFirefoxUnloadFloor(prefs, on);
  assertEquals(def.get(FIREFOX_UNLOAD_PREF), 45 * 60_000);
  writeFirefoxUnloadFloor(prefs, on);
  assertEquals(sets.length, 1, "an unchanged floor is not written again");
  writeFirefoxUnloadFloor(prefs, off);
  assertEquals(def.get(FIREFOX_UNLOAD_PREF), FIREFOX_UNLOAD_OFF_MS);
});

Deno.test("tab sleep: pinned tabs are marked undiscardable and re-checked on pin and unpin", async () => {
  const src = await Deno.readTextFile(
    new URL(
      "../browser-features/chrome/common/tab-auto-unload/index.ts",
      import.meta.url,
    ),
  );
  assert(src.includes('"TabPinned"') && src.includes('"TabUnpinned"'));
  assert(src.includes("undiscardable"));
  assert(src.includes("floorp-auto-unload-excluded"));
});

Deno.test("tab sleep: the pass reads memory only after the candidate check", async () => {
  const src = await Deno.readTextFile(
    new URL(
      "../browser-features/chrome/common/tab-auto-unload/index.ts",
      import.meta.url,
    ),
  );
  const check = src.slice(src.indexOf("private async checkMemory"));
  const candidate = check.indexOf("hasSleepCandidate(");
  const read = check.indexOf("this.readTotalResident()");
  assert(candidate > 0 && read > candidate, "candidate check before the read");
  // The floor is the memory rule's, the shortest wait: never skips a pass
  // that would have put a tab to sleep.
  assert(check.includes("inactivityFloorMs(this.settings, true)"));
});

Deno.test("idle probe: windows are seconds after the start page, in order", () => {
  assertEquals(parseWindows("15-45,45-75"), [[15, 45], [45, 75]]);
  assertEquals(parseWindows(" 0.5 - 2 "), [[0.5, 2]]);
  assertThrows(() => parseWindows("45-15"));
  assertThrows(() => parseWindows("15-45,40-60"));
  assertThrows(() => parseWindows("abc"));
});

Deno.test("idle probe: --prefs is a flat object of pref values", () => {
  assertEquals(parsePrefs(""), {});
  assertEquals(parsePrefs('{"gfx.font_loader.delay":120000,"a":"b"}'), {
    "gfx.font_loader.delay": 120000,
    a: "b",
  });
  assertThrows(() => parsePrefs("[1]"));
  assertThrows(() => parsePrefs('{"a":{"b":1}}'));
  assertThrows(() => parsePrefs("not json"));
});

Deno.test("idle probe: CPU between two snapshots, per process and thread", () => {
  const ms = 1e6; // requestProcInfo's cpuTime is in nanoseconds
  const a: Snapshot = {
    t: 0,
    procs: [
      {
        pid: 1,
        type: "parent",
        cpu: 100 * ms,
        threads: [{ name: "MainThread", tid: 10, cpu: 80 * ms }],
      },
      { pid: 2, type: "web", cpu: 5 * ms, threads: [] },
    ],
  };
  const b: Snapshot = {
    t: 30_000,
    procs: [
      {
        pid: 1,
        type: "parent",
        cpu: 400 * ms,
        threads: [
          { name: "MainThread", tid: 10, cpu: 280 * ms },
          { name: "DOM Worker", tid: 11, cpu: 50 * ms },
        ],
      },
      { pid: 3, type: "preallocated", cpu: 6 * ms, threads: [] },
    ],
  };
  const r = cpuBetween(a, b);
  assertEquals(r.ms, 306);
  assertEquals(r.percentOfOneCore, 1);
  assertEquals(r.processes.map((p) => [p.type, p.ms]), [
    ["parent", 300],
    ["preallocated", 6],
  ]);
  assertEquals(r.threads, [
    { name: "parent/MainThread", ms: 200 },
    { name: "parent/DOM Worker", ms: 50 },
  ]);
});

/** The body of `name = (...) => { ... }` in a page script, braces balanced. */
function arrowBody(src: string, name: string): string {
  const at = src.indexOf(`const ${name} = `);
  assert(at >= 0, `${name} not found`);
  const open = src.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`${name}: unbalanced`);
}

const page = (name: string) =>
  Deno.readTextFile(new URL(`./chrome/pages/${name}`, import.meta.url));

Deno.test("memory page: its timers run only while it is shown", async () => {
  const src = await page("memory.js");
  const start = arrowBody(src, "startTimers");
  assertEquals(src.split("setInterval(").length - 1, 2);
  assertEquals(start.split("setInterval(").length - 1, 2);
  const onVisibility = arrowBody(src, "onVisibility");
  assert(onVisibility.includes("stopTimers()"));
  assert(src.includes('addEventListener("visibilitychange", onVisibility)'));
  assert(
    src.includes('if (document.visibilityState === "visible") startTimers();'),
  );
});

Deno.test("settings page: the update state wakes nothing while nothing changes", async () => {
  const src = await page("settings.js");
  const updates = src.slice(src.indexOf("function renderUpdates"));
  const body = updates.slice(0, updates.indexOf("\n  function "));
  // No timer: the updater says when its state changes (HuneUpdate.sys.mjs,
  // "hune-update-state"), and the page stops listening when it goes.
  assert(!/set(Interval|Timeout)\(/.test(body), "no timer in the update row");
  assert(
    body.includes('Services.obs.addObserver(observer, "hune-update-state")'),
  );
  assert(
    body.includes('Services.obs.removeObserver(observer, "hune-update-state")'),
  );
});
