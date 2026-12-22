// SPDX-License-Identifier: MPL-2.0
//
// The overlap rule of the nav-overlap QA check (hune/qa-navoverlap.ts), on
// boxes built by hand.

import { assertEquals } from "@std/assert";
import {
  AFTER_RESTART,
  type Drawn,
  LAYOUTS,
  overlaps,
  type Rect,
} from "./qa-navoverlap.ts";

const box = (l: number, t: number, r: number, b: number): Rect => ({
  l,
  t,
  r,
  b,
});
const shown = (name: string, b: Rect, holds: string[] = []): Drawn => ({
  name,
  box: b,
  seen: b,
  holds,
});

Deno.test("buttons side by side do not overlap", () => {
  assertEquals(
    overlaps([
      shown("back", box(8, 4, 36, 32)),
      shown("reload", box(36, 4, 64, 32)),
      shown("address", box(70, 4, 600, 32)),
    ]),
    [],
  );
});

Deno.test("the address field over back and reload is found (#122)", () => {
  assertEquals(
    overlaps([
      shown("back", box(8, 4, 36, 32)),
      shown("reload", box(36, 4, 64, 32)),
      shown("address", box(20, 4, 600, 32)),
    ]),
    [
      "back and address cover each other (16 x 28 px)",
      "reload and address cover each other (28 x 28 px)",
    ],
  );
});

Deno.test("a button inside the field is not a pair", () => {
  assertEquals(
    overlaps([
      shown("address", box(70, 4, 600, 32), ["tools"]),
      shown("tools", box(570, 6, 596, 30)),
    ]),
    [],
  );
});

Deno.test("a one pixel touch is not an overlap", () => {
  assertEquals(
    overlaps([
      shown("back", box(8, 4, 37, 32)),
      shown("reload", box(36, 4, 64, 32)),
    ]),
    [],
  );
});

Deno.test("a field cut by its column is found (#121), a scrolled list is not", () => {
  assertEquals(
    overlaps([
      {
        name: "address",
        box: box(8, 40, 300, 72),
        seen: box(8, 40, 56, 72),
        holds: [],
      },
      {
        name: "tabs",
        box: box(8, 80, 56, 2000),
        seen: box(8, 80, 56, 800),
        holds: [],
      },
    ]),
    ["address is cut by 244 px"],
  );
});

Deno.test("what cannot be seen is left out", () => {
  assertEquals(
    overlaps([
      { name: "back", box: box(8, -40, 36, -12), seen: null, holds: [] },
      shown("address", box(0, -40, 600, -12)),
    ]),
    [],
  );
});

Deno.test("every layout started again is a known layout", () => {
  const names = new Set(LAYOUTS.map((l) => l.name));
  for (const n of AFTER_RESTART) assertEquals(names.has(n), true, n);
});
