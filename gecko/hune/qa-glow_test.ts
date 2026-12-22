// SPDX-License-Identifier: MPL-2.0
import { assertEquals } from "@std/assert";
import { edgePoints, glowEdgeFault } from "./qa-glow.ts";

const x = {
  win: { w: 900, h: 600 },
  dpr: 1,
  sidebar: { l: 0, t: 40, r: 44, b: 600 },
  card: { l: 52, t: 40, r: 896, b: 590 },
  expanded: false,
};

Deno.test("edgePoints: both sides of the left column's edge, in the strip", () => {
  const p = edgePoints(x);
  assertEquals(p.inside, [41, 595]);
  assertEquals(p.outside, [47, 595]);
});

Deno.test("edgePoints: mirrored for a sidebar on the right", () => {
  const p = edgePoints({
    ...x,
    sidebar: { l: 856, t: 40, r: 900, b: 600 },
  });
  assertEquals(p.inside, [859, 595]);
  assertEquals(p.outside, [853, 595]);
});

Deno.test("glowEdgeFault: a glow that fades out is fine, a hard edge is found", () => {
  assertEquals(glowEdgeFault([22, 22, 27], [22, 23, 27]), null);
  assertEquals(glowEdgeFault([41, 48, 45], [22, 22, 27]) !== null, true);
});
