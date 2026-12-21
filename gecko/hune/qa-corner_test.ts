// SPDX-License-Identifier: MPL-2.0
import { assertEquals } from "@std/assert";
import { cornerFaults, DX, DY, parseRgb, WEDGE } from "./qa-corner.ts";

const N = DX.length * DY.length + WEDGE.length + 7;
const frame = parseRgb("rgb(18, 16, 22)");

Deno.test("cornerFaults: the frame, its shadow and a glow are fine", () => {
  const px = Array.from({ length: N }, () => [18, 16, 22]);
  px[3] = [14, 13, 18];
  px[5] = [50, 34, 31];
  assertEquals(cornerFaults(px, frame), []);
});

Deno.test("cornerFaults: a black wedge behind the corner is found", () => {
  const px = Array.from({ length: N }, () => [18, 16, 22]);
  px[DX.length * DY.length + 1] = [0, 0, 0];
  const out = cornerFaults(px, frame);
  assertEquals(out.length, 1);
  assertEquals(out[0].startsWith("wedge"), true);
});

Deno.test("cornerFaults: a black band under the page is found by day", () => {
  const day = parseRgb("rgb(241, 228, 209)");
  const px = Array.from({ length: N }, () => [241, 228, 209]);
  px[22] = [20, 20, 20];
  assertEquals(cornerFaults(px, day).length, 1);
});
