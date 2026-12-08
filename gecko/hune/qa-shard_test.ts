import { assertEquals } from "@std/assert";
import { shardChecks } from "./qa-shard.ts";

const names = ["a", "b", "c", "d", "e", "f"];
const weights = { a: 100, b: 60, c: 50, d: 40, e: 10 };

Deno.test("every check lands in exactly one shard", () => {
  const all = [0, 1, 2].flatMap((i) => shardChecks(names, weights, i, 3));
  assertEquals([...all].sort(), [...names].sort());
});

Deno.test("shards stay balanced and keep the original order", () => {
  assertEquals(shardChecks(names, weights, 0, 3), ["a"]);
  assertEquals(shardChecks(names, weights, 1, 3), ["b", "e", "f"]);
  assertEquals(shardChecks(names, weights, 2, 3), ["c", "d"]);
});

Deno.test("one shard keeps everything", () => {
  assertEquals(shardChecks(names, weights, 0, 1), names);
});

import { isBlankFlake } from "./qa-core.ts";

const f = (what: string, error = "") => ({
  check: "x",
  what,
  error,
  severity: "visible bug" as const,
});

Deno.test("only the blank first page signature counts as the #49 flake", () => {
  assertEquals(isBlankFlake([]), false);
  assertEquals(isBlankFlake([f("1 first web page(s) stayed blank")]), true);
  assertEquals(
    isBlankFlake([f("day: the private page did not open", '"about:blank"')]),
    true,
  );
  assertEquals(
    isBlankFlake([f("stayed blank"), f("the compact bar is misplaced")]),
    false,
  );
});
