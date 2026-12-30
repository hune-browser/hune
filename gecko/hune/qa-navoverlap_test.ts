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
  page15,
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

Deno.test("page 15: navigation in the sidebar, bookmarks off the row, no search", () => {
  const column = box(0, 0, 48, 800);
  assertEquals(
    page15([
      { ...shown("back", box(8, 40, 40, 72)), column },
      shown("reload", box(60, 2, 92, 34)),
      shown("bookmark", box(100, 40, 180, 66)),
      { ...shown("tabs", box(8, 80, 40, 800)), column },
    ], { urlbar: "sidebar", fieldAway: true, iconsOnly: true }),
    [
      "back is in the sidebar, not in the top bar",
      "the bookmarks are not on the top bar's row",
      "the field is away and no search button stands for it",
      "the field is away and trust is not in the top bar",
      "the field is away and tools is not in the top bar",
    ],
  );
});

Deno.test("page 15: one row, search on the column's axis", () => {
  const column = box(0, 0, 48, 800);
  const row = [
    shown("back", box(8, 2, 40, 34)),
    shown("reload", box(40, 2, 72, 34)),
    shown("bookmark", box(80, 5, 160, 31)),
    shown("trust", box(900, 4, 928, 32)),
    shown("tools", box(930, 4, 958, 32)),
    shown("menu", box(966, 2, 998, 34)),
    { ...shown("tabs", box(8, 80, 40, 800)), column },
  ];
  assertEquals(
    page15([...row, { ...shown("search", box(8, 40, 40, 72)), column }], {
      urlbar: "sidebar",
      fieldAway: true,
      iconsOnly: true,
    }),
    [],
  );
  assertEquals(
    page15([...row, { ...shown("search", box(12, 40, 44, 72)), column }], {
      urlbar: "sidebar",
      fieldAway: true,
      iconsOnly: true,
    }),
    ["search is 4 px off the icons column's axis"],
  );
  const search = { ...shown("search", box(8, 40, 40, 72)), column };
  assertEquals(
    page15(
      [
        ...row.filter((x) => x.name !== "tools"),
        shown("tools", box(1000, 4, 1028, 32)),
        search,
      ],
      { urlbar: "sidebar", fieldAway: true, iconsOnly: true },
    ),
    ["shield, site tools and menu are not in that order"],
  );
  assertEquals(
    page15([...row, search], {
      urlbar: "sidebar",
      fieldAway: true,
      iconsOnly: true,
      width: 2000,
    }),
    ["shield and site tools are not at the end of the row"],
  );
  assertEquals(
    page15(row.filter((x) => x.name !== "trust").concat(search), {
      urlbar: "sidebar",
      fieldAway: true,
      peek: true,
    }),
    [],
  );
  assertEquals(
    page15([shown("back", box(8, 40, 40, 72))], { urlbar: "top" }),
    [],
  );
});
