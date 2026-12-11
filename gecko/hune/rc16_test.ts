// SPDX-License-Identifier: MPL-2.0
//
// RC16 (Thomas's hand test of RC15, shot 74): the pure helpers of
// hune/qa-rc16.ts and the stylesheet promises that need no window. The
// painted folder is proved on CI by the folder-whole check.
//
//   deno test -A --unstable-sloppy-imports hune/rc16_test.ts

import { assert, assertEquals } from "@std/assert";
import { looseSpan, wholeFaults, type WholeRead } from "./qa-rc16.ts";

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
    bg,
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
    start: Array(52).fill(plate),
    end: Array(52).fill(plate),
    outStart: Array(68).fill(bg),
    outEnd: Array(68).fill(bg),
    under: [bg, bg, bg],
    ...over,
  };
}

Deno.test("RC16: a folder drawn as one plate passes", () => {
  assertEquals(wholeFaults(folder(), ref), []);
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
    start: [...Array(26).fill(plate), ...Array(26).fill(bg)],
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
  holed[100] = bg;
  assert(
    wholeFaults(folder({ lines: [{ row: 0, y: 8, px: holed }] }), ref)
      .some((s) => s.includes("cut at x 120")),
  );
  assert(
    wholeFaults(folder({ outStart: [bg, plate] }), ref)
      .some((s) => s.includes("sticks out")),
  );
  assert(
    wholeFaults(folder({ under: [plate, bg, bg] }), ref)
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

Deno.test("RC16: looseSpan reads a pill's painted edges", () => {
  const px = line(28, 270, pill);
  assertEquals(looseSpan({ x0: 20, line: px, mid: pill }), {
    l: 28,
    r: 270,
    pill,
  });
});
