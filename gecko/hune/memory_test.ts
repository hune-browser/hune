// SPDX-License-Identifier: MPL-2.0
//
// Tests of the memory page's logic (hune/chrome/modules/HuneMemoryCore.mjs):
// spaces read from the prefs, a process's memory shared between its tabs,
// and the report grouped by space. Fixtures are hand-made.
//
//   deno test -A hune/memory_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  awakeReason,
  buildReport,
  extensionAttributor,
  readSpaces,
  shareMemory,
  SPACES_LOOKS_PREF,
  SPACES_STORE_PREF,
  splitProcesses,
} from "./chrome/modules/HuneMemoryCore.mjs";

const prefs = (values: Record<string, string>) => ({
  getStringPref: (name: string, fallback: string) => values[name] ?? fallback,
});

const STORE = JSON.stringify({
  defaultID: "b",
  order: ["b", "a", "gone"],
  data: [["a", { name: "Work" }], ["b", { name: "Personal" }]],
});

Deno.test("CA-01 : spaces are read in order, with their colour, from the prefs", () => {
  const { spaces, defaultId } = readSpaces(prefs({
    [SPACES_STORE_PREF]: STORE,
    [SPACES_LOOKS_PREF]: JSON.stringify({ a: { color: "sage" } }),
  }));
  assertEquals(defaultId, "b");
  assertEquals(spaces, [
    { id: "b", name: "Personal", color: null },
    { id: "a", name: "Work", color: "#6F9A6B" },
  ]);
});

Deno.test("CA-01 : a missing or broken space pref gives no space", () => {
  assertEquals(readSpaces(prefs({})).spaces, []);
  assertEquals(readSpaces(prefs({ [SPACES_STORE_PREF]: "{nope" })).spaces, []);
  assertEquals(
    readSpaces(prefs({ [SPACES_STORE_PREF]: '{"order":["x"],"data":3}' }))
      .spaces,
    [],
  );
});

Deno.test("CA-01 : a process's memory is shared by the tabs it holds", () => {
  const procs = new Map([[10, 300], [20, 50]]);
  const got = shareMemory(
    [{ pid: 10 }, { pid: 10 }, { pid: 20 }, { pid: null }, { pid: 99 }],
    procs,
  );
  assertEquals(got, [150, 150, 50, 0, 0]);
});

Deno.test("CA-01 : the report groups tabs by space, awake and heaviest first", () => {
  const tab = (spaceId: string, memory: number, asleep = false) => ({
    spaceId,
    memory,
    asleep,
  });
  const r = buildReport({
    total: 1000,
    defaultId: "b",
    spaces: [
      { id: "b", name: "Personal", color: null },
      { id: "a", name: "Work", color: null },
    ],
    tabs: [
      tab("a", 100),
      tab("b", 5, true),
      tab("b", 200),
      tab("", 50), // no space: the default one
      tab("zzz", 10), // unknown space: the default one
    ],
  });
  assertEquals(r.groups.map((g: { name: string }) => g.name), [
    "Personal",
    "Work",
  ]);
  assertEquals(r.groups[0].tabs.map((t: { memory: number }) => t.memory), [
    200,
    50,
    10,
    5,
  ]);
  assertEquals(r.groups[0].memory, 265);
  assertEquals(r.groups[0].awake, 3);
  assertEquals(r.groups[1].memory, 100);
  assertEquals(r.tabCount, 5);
  assertEquals(r.other, 635);
});

Deno.test("CA-01 : with no space there is one nameless group; other is never negative", () => {
  const r = buildReport({
    total: 10,
    defaultId: "",
    spaces: [],
    tabs: [{ spaceId: "x", memory: 40, asleep: false }],
  });
  assertEquals(r.groups.length, 1);
  assertEquals(r.groups[0].name, "");
  assertEquals(r.groups[0].tabs.length, 1);
  assert(r.other === 0);
});

Deno.test("#135 : a pinned tab is kept awake whatever its site, and is not offered the list", () => {
  assertEquals(
    awakeReason({ pinned: true, host: "a.example", list: [], marked: true }),
    "pinned",
  );
  assertEquals(
    awakeReason({
      pinned: false,
      host: "m.example.com",
      list: ["example.com"],
      marked: false,
    }),
    "listed",
  );
  assertEquals(
    awakeReason({
      pinned: false,
      host: "a.example",
      list: ["example.com"],
      marked: false,
    }),
    null,
  );
  assertEquals(
    awakeReason({ pinned: false, host: "", list: [], marked: true }),
    "listed",
    "the mark of a pattern the host test does not read",
  );
});

Deno.test("#223 : a tab marked Never sleep is kept by its mark, not offered the site list", () => {
  assertEquals(
    awakeReason({
      pinned: false,
      host: "a.example",
      list: [],
      marked: true,
      never: true,
    }),
    "marked",
  );
  assertEquals(
    awakeReason({
      pinned: true,
      host: "a.example",
      list: [],
      marked: true,
      never: true,
    }),
    "pinned",
  );
});

Deno.test("#375 : interface, graphics, extensions, tabs and the rest add up to the total", () => {
  const { parts, tabProcs } = splitProcesses([
    { pid: 1, type: "browser", memory: 400 },
    { pid: 2, type: "gpu", memory: 100 },
    { pid: 3, type: "extension", memory: 200 },
    { pid: 4, type: "webIsolated", memory: 250 },
    { pid: 5, type: "utility", memory: 30 },
  ]);
  assertEquals(parts, { interface: 400, graphics: 100, extensions: 200 });
  assertEquals([...tabProcs.keys()], [4, 5]);
  const r = buildReport({
    total: 980,
    tabs: [{ spaceId: "", asleep: false, memory: 250 }],
    spaces: [],
    defaultId: "",
    parts,
  });
  assertEquals(r.other, 30);
  assertEquals(
    r.groups[0].memory + r.interface + r.graphics + r.extensions + r.other,
    r.total,
  );
});

Deno.test("#375 : a report counts for the extension its path names, own or in pages", () => {
  const a = extensionAttributor([
    { id: "x@y", host: "1111" },
    { id: "z@y", host: "2222" },
  ]);
  const url = "moz-extension:\\\\1111\\background.html";
  const dom = "explicit/window-objects/top(" + url + ", id=2)/dom";
  a.add("extension (pid 3)", dom, 0, 50);
  a.add(
    "webIsolated=https://a.test (pid 4)",
    "explicit/js/realm(" + url + ")",
    0,
    20,
  );
  // Not counted: the parent process, another unit, another tree, no extension.
  a.add("Main Process (pid 1)", dom, 0, 9);
  a.add("extension (pid 3)", dom, 1, 9);
  a.add("extension (pid 3)", "js-main-runtime/x(" + url + ")", 0, 9);
  a.add("extension (pid 3)", "explicit/heap-unclassified", 0, 9);
  assertEquals(a.result().get("x@y"), { own: 50, pages: 20 });
  assertEquals(a.result().get("z@y"), { own: 0, pages: 0 });
});
