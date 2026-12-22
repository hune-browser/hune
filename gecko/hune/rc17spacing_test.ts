// SPDX-License-Identifier: MPL-2.0
//
// RC17 (Thomas's hand test of RC16): a hair more room between the full
// sidebar's rows. The QA's fault readers and the source promises; the
// geometry is measured on CI by hune/qa-rc17spacing.ts.
//
//   deno test -A --unstable-sloppy-imports hune/rc17spacing_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  iconsFaults,
  PILL,
  spacingFaults,
  type SpacingRead,
} from "./qa-rc17spacing.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));

/** A sidebar laid out with `space` between loose rows (RC16: 2, RC17: 4, UX 03-6: 6). */
function layout(space: number): SpacingRead {
  let y = 100;
  const box = (h: number) => {
    const b = { t: y, b: y + h, h };
    y += h;
    return b;
  };
  const loose = () => {
    y += space / 2;
    const p = box(PILL);
    y += space / 2;
    return p;
  };
  const plate = (tabs: number) => {
    y += space / 2; // the plate's own margin: half the row space
    const t = y;
    const head = box(PILL + 2);
    const out = [];
    for (let i = 0; i < tabs; i++) {
      const top = y;
      y += 1;
      const pill = box(PILL);
      y += 1;
      out.push({ box: { t: top, b: y, h: y - top }, pill });
    }
    const p = { t, b: y, head, tabs: out };
    y += space / 2;
    return p;
  };
  const l1 = loose(), l2 = loose(), l3 = loose();
  const open = plate(2);
  const l4 = loose();
  const folded = plate(0);
  const l5 = loose(), l6 = loose();
  return {
    expanded: true,
    newtab: { t: 50, b: 82, h: 32 },
    pinned: { t: 88, b: 129, h: 41 },
    loose: [l1, l2, l3, l4, l5, l6],
    open,
    folded,
  };
}

Deno.test("rc17-spacing: the 6 px layout passes, RC17's 4 px does not", () => {
  assertEquals(spacingFaults(layout(6)), []);
  const old = spacingFaults(layout(4));
  assert(
    old.some((x) => x.startsWith("loose 1 to loose 2: 4 px apart")),
    old.join("\n"),
  );
});

Deno.test("rc17-spacing: a gap inside the open plate is caught", () => {
  const x = layout(6);
  x.open.tabs[1].pill = {
    t: x.open.tabs[1].pill.t + 2,
    b: x.open.tabs[1].pill.b + 2,
    h: PILL,
  };
  assert(spacingFaults(x).some((s) => s.includes("open folder's two pills")));
});

Deno.test("rc17-spacing: icons only keeps 8 px between pills", () => {
  const p = (t: number) => ({ t, b: t + PILL, h: PILL });
  const x = {
    ...layout(4),
    loose: [p(0), p(40), p(80), p(120), p(160), p(200)],
  };
  assertEquals(iconsFaults(x), []);
  x.loose[1] = p(42);
  assertEquals(iconsFaults(x).length, 2);
});

Deno.test("rc17-spacing: one token drives the gap, plates and icons only keep theirs", () => {
  const tokens = read("hune/chrome/theme/tokens.css");
  const sidebar = read("hune/chrome/theme/sidebar.css");
  const folders = read("hune/chrome/theme/folders.css");
  assert(tokens.includes("--hune-row-space: 6px;"));
  assert(
    sidebar.includes(
      "padding-block: calc(var(--hune-row-space) / 2) !important;",
    ),
  );
  assert(
    /:where\(tab-group\[hune-folder\] > \.tabbrowser-tab, tab-split-view-wrapper \.tabbrowser-tab\) \{\s*padding-block: 1px !important;/
      .test(sidebar),
  );
  assert(
    folders.includes(
      "padding-block: calc((var(--hune-io-pitch) - var(--h-md)) / 2) !important;",
    ),
  );
  assert(
    folders.includes(
      "margin-block-end: calc(var(--hune-row-space) / 2) !important;",
    ),
  );
});
