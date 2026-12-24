// SPDX-License-Identifier: MPL-2.0
//
// Which processes give memory back once their tabs are left
// (hune/chrome/modules/HuneTabTrimCore.mjs). In the browser: QA `tab-trim`.
//   deno test -A hune/tab_trim_test.ts

import { assertEquals } from "@std/assert";
import {
  keptBecause,
  processesToTrim,
} from "./chrome/modules/HuneTabTrimCore.mjs";

const NOW = 10_000_000;
const AFTER = 300_000;
const LEFT = NOW - AFTER;
const tab = (processes: number[], more: Record<string, unknown> = {}) => ({
  processes: new Set(processes),
  lastUsed: LEFT,
  ...more,
});
type Tab = ReturnType<typeof tab>;
const ids = (
  tabs: Tab[],
  others: number[] = [],
  done: [number, number][] = [],
) =>
  processesToTrim(tabs, new Set(others), new Map(done), NOW, AFTER)
    .map((p: { id: number }) => p.id);

Deno.test("tab trim: a tab left long enough, and no sooner", () => {
  assertEquals(ids([tab([1])]), [1]);
  assertEquals(ids([tab([1], { lastUsed: LEFT + 1 })]), []);
});

Deno.test("tab trim: each reason to leave a tab alone", () => {
  for (
    const reason of [
      "visible",
      "awake",
      "loading",
      "sound",
      "pictureInPicture",
      "call",
    ]
  ) {
    assertEquals(ids([tab([1], { [reason]: true })]), [], reason);
  }
  assertEquals(keptBecause(tab([1]), NOW, AFTER), null);
});

Deno.test("tab trim: one tab to leave alone keeps every process it uses", () => {
  // Process 2 also draws a frame of the tab on screen.
  assertEquals(ids([tab([1, 2]), tab([2, 3], { visible: true })]), [1]);
  // A peek or a panel is not a tab.
  assertEquals(ids([tab([1, 2])], [2]), [1]);
});

Deno.test("tab trim: once, until one of its tabs is used again", () => {
  assertEquals(ids([tab([1])], [], [[1, LEFT]]), []);
  assertEquals(ids([tab([1])], [], [[1, LEFT - 1]]), [1]);
  // The tab used last was closed: nobody came back to the process.
  assertEquals(ids([tab([1], { lastUsed: LEFT - 5 })], [], [[1, LEFT]]), []);
});

Deno.test("tab trim: the longest unused first", () => {
  assertEquals(
    ids([tab([1]), tab([2], { lastUsed: LEFT - 9 })]),
    [2, 1],
  );
});
