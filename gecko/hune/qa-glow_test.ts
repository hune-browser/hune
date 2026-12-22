// SPDX-License-Identifier: MPL-2.0
import { assertEquals } from "@std/assert";
import {
  edgePoints,
  glowEdgeFault,
  glowMissingFault,
  glowOnly,
} from "./qa-glow.ts";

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
  assertEquals(p.corner, [4, 595]);
});

Deno.test("edgePoints: mirrored for a sidebar on the right", () => {
  const p = edgePoints({
    ...x,
    sidebar: { l: 856, t: 40, r: 900, b: 600 },
  });
  assertEquals(p.inside, [859, 595]);
  assertEquals(p.outside, [853, 595]);
  assertEquals(p.corner, [896, 595]);
});

Deno.test("glowEdgeFault: a glow that fades out is fine, a hard edge is found", () => {
  assertEquals(glowEdgeFault([22, 22, 27], [22, 23, 27]), null);
  assertEquals(glowEdgeFault([41, 48, 45], [22, 22, 27]) !== null, true);
});

Deno.test("glowMissingFault: a glow in the corner is fine, a column without one is found", () => {
  // Measured headless, a green space: day and night, with and without the glow.
  assertEquals(glowMissingFault([177, 234, 195], [221, 243, 225]), null);
  assertEquals(glowMissingFault([22, 56, 40], [21, 28, 29]), null);
  assertEquals(
    glowMissingFault([223, 245, 227], [221, 243, 225]) !== null,
    true,
  );
  assertEquals(glowMissingFault([22, 29, 30], [21, 28, 29]) !== null, true);
});

Deno.test("glowOnly: what the shadow adds on both sides cancels out, the glow stays", () => {
  // integration/104, run 51158838498: the card's shadow darkens the strip
  // past the column's edge (219,241,222) more than inside (221,243,225).
  const shadowed = glowEdgeFault([221, 243, 225], [219, 241, 222]);
  assertEquals(shadowed !== null, true);
  assertEquals(glowOnly([221, 243, 225], [219, 240, 222]), [2, 3, 3]);
  // The same shadow under both shots: the glow alone is level.
  assertEquals(
    glowEdgeFault(
      glowOnly([221, 243, 225], [220, 241, 224]),
      glowOnly([219, 241, 222], [218, 239, 221]),
    ),
    null,
  );
  // A glow cut at the column's edge is still found.
  assertEquals(
    glowEdgeFault(
      glowOnly([200, 240, 210], [222, 236, 224]),
      glowOnly([219, 241, 222], [219, 241, 222]),
    ) !== null,
    true,
  );
});
