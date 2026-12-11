// SPDX-License-Identifier: MPL-2.0
//
// RC16 (Thomas's hand test of RC15, shot 74): the pure helpers of
// hune/qa-rc16.ts and the stylesheet promises that need no window. The
// painted folder is proved on CI by the folder-whole check.
//
//   deno test -A --unstable-sloppy-imports hune/rc16_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  looseSpan,
  runAround,
  wholeFaults,
  type WholeRead,
} from "./qa-rc16.ts";

const bg = [30, 24, 28], plate = [64, 45, 41], pill = [75, 57, 56];
const ref = { l: 28, r: 270, pill };

/** A row line from x0 = 20: `bg` outside [a, b), `c` inside. */
function line(a: number, b: number, c = plate): number[][] {
  return Array.from({ length: 258 }, (_, i) => {
    const x = 20 + i;
    return x >= a && x < b ? c : bg;
  });
}

function folder(over: Partial<WholeRead> = {}): WholeRead {
  return {
    collapsed: true,
    x0: 20,
    rows: [
      { what: "the folder's row", t: 200, b: 234, selected: false },
      { what: "tab Nouvel onglet", t: 234, b: 268, selected: true },
    ],
    side: line(0, 0),
    plate,
    lines: [
      { row: 0, y: 8, px: line(28, 270) },
      { row: 0, y: 32, px: line(28, 270) },
      { row: 1, y: 36, px: line(28, 270, pill) },
      { row: 1, y: 60, px: line(28, 270) },
    ],
    pills: [{
      what: "tab Nouvel onglet",
      line: line(28, 270, pill),
      mid: pill,
    }],
    start: { x: 30, px: Array(52).fill(plate) },
    end: { x: 267, px: Array(52).fill(plate) },
    outStart: { x: 25, px: Array(68).fill(bg) },
    outEnd: { x: 272, px: Array(68).fill(bg) },
    under: [{ x: 30, px: [bg] }],
    ...over,
  };
}

Deno.test("RC16: a folder drawn as one plate passes", () => {
  assertEquals(wholeFaults(folder(), ref), []);
  const lit = [44, 38, 44];
  const glow = folder({
    side: line(0, 0).map((p, i) => i > 250 ? lit : p),
    outEnd: { x: 272, px: Array(68).fill(lit) },
    lines: [{
      row: 0,
      y: 8,
      px: line(28, 270).map((p, i) => i > 250 ? lit : p),
    }],
  });
  assertEquals(wholeFaults(glow, ref), []);
});

Deno.test("RC16: shot 74, the folded row's tint cut after its name", () => {
  const cut = folder({
    lines: [
      { row: 0, y: 8, px: line(28, 147) },
      { row: 1, y: 36, px: line(40, 270, pill) },
    ],
    pills: [{
      what: "tab Nouvel onglet",
      line: line(40, 270, pill),
      mid: pill,
    }],
    start: { x: 30, px: [...Array(26).fill(plate), ...Array(26).fill(bg)] },
  });
  const faults = wholeFaults(cut, ref);
  assert(
    faults.some((s) => s.includes("the plate spans 28-147")),
    faults.join("\n"),
  );
  assert(faults.some((s) => s.includes("the selected pill spans 40-270")));
  assert(faults.some((s) => s.includes("breaks down its left side")));
});

Deno.test("RC16: a hole in a row, a tint past the edge, a tinted pill", () => {
  const holed = line(28, 270);
  holed[100] = holed[101] = holed[102] = bg;
  assert(
    wholeFaults(folder({ lines: [{ row: 0, y: 8, px: holed }] }), ref)
      .some((s) => s.includes("cut at x 120")),
  );
  // A rounded pill's edge blending over a pixel or two is not a hole.
  const blend = line(28, 270);
  blend[30] = blend[31] = bg;
  assertEquals(
    wholeFaults(folder({ lines: [{ row: 1, y: 36, px: blend }] }), ref),
    [],
  );
  // The pill's run stops at its own edge, not at a lookalike further on.
  const far = line(28, 270, pill);
  far[255] = pill;
  assertEquals(runAround(far, (p) => p === pill), [8, 250]);
  assert(
    wholeFaults(folder({ outStart: { x: 25, px: [bg, plate] } }), ref)
      .some((s) => s.includes("sticks out")),
  );
  assert(
    wholeFaults(folder({ under: [{ x: 30, px: [plate] }] }), ref)
      .some((s) => s.includes("under its last row")),
  );
  assert(
    wholeFaults(
      folder({
        pills: [{ what: "t", line: line(28, 270, plate), mid: plate }],
      }),
      ref,
    ).some((s) => s.includes("not a loose selected pill")),
  );
  assertEquals(wholeFaults(folder({ plate: bg }), ref).length, 1);
});

Deno.test("RC16: looseSpan rounds a loose pill's edges", () => {
  assertEquals(
    looseSpan({ mid: pill, box: { l: 27.8, t: 0, r: 270.2, b: 32 } }),
    {
      l: 28,
      r: 270,
      pill,
    },
  );
});

Deno.test("RC16: folded or open, the plate is the whole row and its tabs", () => {
  const css = Deno.readTextFileSync(
    new URL("./chrome/theme/folders.css", import.meta.url),
  );
  // The tint is never the name's box, which Firefox sizes to the name.
  assert(
    !/tab-group\[hune-folder\] \.tab-group-label \{[^}]*--hune-folder-plate/
      .test(css),
  );
  // The row's plate and the tabs' pieces hold folded too.
  assert(
    /tab-group\[hune-folder\]:not\(\[hune-folder-away\]\) > \.tab-group-label-container \{\s*background-image/
      .test(css),
  );
  assert(
    /\[expanded\] tab-group\[hune-folder\] > \.tabbrowser-tab \{\s*margin-inline-start: 0 !important;\s*padding-inline-start: var\(--hune-folder-step\)/
      .test(css),
  );
  assert(
    /tab-group\[hune-folder\]\[collapsed\] > \.tabbrowser-tab:is\(\[selected\], \[multiselected\]\) \.tab-background/
      .test(css),
  );
});
