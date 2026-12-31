// SPDX-License-Identifier: MPL-2.0
//
// #333: the LevelDB reader of the Chromium local storage import
// (hune/chrome/modules/HuneLevelDB.mjs), on stores written by hand
// (hune/leveldb-fixture.ts).

import { assertEquals, assertRejects } from "@std/assert";
import {
  chromiumLocalStorage,
  logRecords,
  readLevelDB,
  tableWrites,
} from "./chrome/modules/HuneLevelDB.mjs";
import { item, levelDbFiles, logFile, tableFile } from "./leveldb-fixture.ts";

const A = "https://a.example";
const B = "http://b.example:8080";

const read = async (files: Record<string, Uint8Array>) => {
  const store = await readLevelDB(
    Object.keys(files),
    (n: string) => Promise.resolve(files[n] ?? null),
  );
  const out: Record<string, Record<string, string>> = {};
  for (const [origin, items] of chromiumLocalStorage(store)) {
    out[origin] = Object.fromEntries(items);
  }
  return out;
};

Deno.test("#333: the latest write of each key, from the table and the log", async () => {
  const long = "x".repeat(70000);
  const files = levelDbFiles(
    [
      item(A, "token", "old"),
      item(A, "kept", "table"),
      item(A, "gone", "table"),
      item(B, "run", "zzzzzzzzzzzzzzzz"),
    ],
    [
      item(A, "token", "new"),
      item(A, "gone", null),
      item(A, "é→", "ü→"),
      item(A, "long", long),
      item(A, "after", "long"),
    ],
    // In files a compaction left behind: not read, whatever their numbers.
    [item(A, "token", "stale"), item(A, "stale", "stale")],
  );
  assertEquals(await read(files), {
    [A]: { token: "new", kept: "table", "é→": "ü→", long, after: "long" },
    [B]: { run: "zzzzzzzzzzzzzzzz" },
  });
});

Deno.test("#333: only web origins' own storage; an embedded site's and Chromium's records stay out", () => {
  const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const store = new Map([
    ["VERSION", latin("1")],
    ["META:https://a.example", latin("m")],
    ["_https://a.example\0\x01k", latin("\x01v")],
    ["_https://a.example/^0https://top.example\0\x01k", latin("\x01embed")],
    ["_chrome-extension://abc\0\x01k", latin("\x01ext")],
  ]);
  assertEquals([...chromiumLocalStorage(store)], [[A, [["k", "v"]]]]);
});

Deno.test("#333: a log cut by a crash keeps what was written before; a damaged table throws", async () => {
  const whole = logFile([new Uint8Array([1, 2]), new Uint8Array(100)]);
  assertEquals([...logRecords(whole)].length, 2);
  assertEquals([...logRecords(whole.subarray(0, whole.length - 1))].length, 1);

  const table = tableFile([item(A, "k", "v")], 1, false);
  assertEquals([...tableWrites(table)].length, 1);
  const files = levelDbFiles([item(A, "k", "v")], [], [
    item(A, "k", "stale"),
  ]);
  files["000005.ldb"] = files["000005.ldb"].subarray(0, 60);
  await assertRejects(() => read(files), Error, "leveldb");
  delete files["000005.ldb"];
  await assertRejects(() => read(files), Error, "missing table");
});

Deno.test("#333: no store, nothing", async () => {
  assertEquals(await read({}), {});
});
