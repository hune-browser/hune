// SPDX-License-Identifier: MPL-2.0

import { assertEquals } from "@std/assert";
import { orderOf, startTable } from "./perf-start.ts";

Deno.test("perf-start: no build is always started first, or always after the same one", () => {
  assertEquals([0, 1, 2, 3].map((r) => orderOf(["a", "b"], r).join("")), [
    "ab",
    "ba",
    "ba",
    "ab",
  ]);
  const firsts = [0, 1, 2, 3, 4, 5].map((r) => orderOf(["a", "b", "c"], r)[0]);
  assertEquals(firsts.toSorted().join(""), "aabbcc");
});

Deno.test("perf-start: a gain is the median of the differences of each round", () => {
  const run = (build: string, round: number, ms: number) => ({
    build,
    kase: "later",
    round,
    sample: { shown: ms },
  });
  // The second round ran on a busier machine: both builds took longer.
  const table = startTable(["a", "b"], [
    run("a", 0, 700),
    run("b", 0, 650),
    run("a", 1, 1200),
    run("b", 1, 1140),
    run("a", 2, 710),
    run("b", 2, 720),
  ]);
  assertEquals(
    table.split("\n").at(-1),
    "| later: shown | 710 (700-1200) | 720 (650-1140) | -50 (sooner in 2 of 3) |",
  );
});
