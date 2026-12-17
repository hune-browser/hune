// SPDX-License-Identifier: MPL-2.0
import { assert, assertEquals } from "@std/assert";
import { MATRIX, scaleFaults, type Sizes } from "./qa-scale.ts";

const BASE: Sizes = {
  dpr: 1,
  innerW: 1920,
  innerH: 1080,
  sidebar: 260,
  urlbar: 36,
  radius: 12,
  gapRight: 8,
  gapBottom: 8,
  minType: 12,
  edgeOff: 0,
};

Deno.test("scale: the same CSS sizes at 175 % pass", () => {
  const cfg = MATRIX.find((c) => c.name === "16x10-175")!;
  const got = { ...BASE, dpr: 1.75, innerW: 2880 / 1.75 };
  assertEquals(scaleFaults(cfg, BASE, got), []);
});

Deno.test("scale: a size that does not follow the scale, a ratio off and an edge off the grid fail", () => {
  const cfg = MATRIX.find((c) => c.name === "4k-200")!;
  const got = { ...BASE, dpr: 1, innerW: 3840, sidebar: 130, edgeOff: 0.5 };
  const faults = scaleFaults(cfg, BASE, got).join("|");
  assert(faults.includes("device pixel ratio"));
  assert(faults.includes("sidebar"));
  assert(faults.includes("off the grid"));
});
