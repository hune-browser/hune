// SPDX-License-Identifier: MPL-2.0
//
// The pure parts of Thomas's RC13 hand test fixes, pages (RC14): the QA
// helpers of hune/qa-rc14pages.ts and the rules the sheets must keep.

import { assert, assertEquals } from "@std/assert";
import {
  type ImportRow,
  markAway,
  notFlush,
  sameColumn,
} from "./qa-rc14pages.ts";

const sheet = (name: string) =>
  Deno.readTextFileSync(new URL(name, import.meta.url));

const row = (over: Partial<ImportRow>): ImportRow => ({
  kind: "bookmarks",
  state: "done",
  gap: 0,
  markShown: true,
  markX: 22,
  slotX: 22,
  label: 50,
  edges: [600],
  ...over,
});

Deno.test("RC14 P1: a row's controls are flush with its end, its mark on the box", () => {
  assertEquals(notFlush([row({}), row({ gap: 0.6 }), row({ gap: null })]), []);
  assertEquals(notFlush([row({ gap: 30 })]).length, 1, "a kept mark slot");
  assertEquals(markAway([row({}), row({ markShown: false, markX: 600 })]), []);
  assertEquals(markAway([row({ markX: 610 })]).length, 1, "mark at the end");
  assertEquals(markAway([row({ slotX: null })]).length, 1, "no slot");
});

Deno.test("RC14 P1: the mark is out of the row's flow, the box hidden under it", () => {
  const css = sheet("./chrome/pages/import.css");
  const rule = css.slice(css.indexOf(".ob-import .what .imp-bar {"));
  assert(rule.includes("position: absolute;"), "the mark takes no room");
  assert(rule.includes("inset-inline-start: 13px;"), "on the box, both ways");
  assert(
    /data-state="done"\][^{]*\) input\.check \{\s*visibility: hidden;/.test(
      css,
    ),
    "the box hidden while a mark shows",
  );
});

Deno.test("RC14 P2: the gradient's colours are dots on a round wheel", () => {
  const css = sheet("./chrome/theme/space-theme.css");
  const wheel = css.slice(css.indexOf("#hune-space-card .hsc-wheel {"));
  assert(wheel.includes("border-radius: 50%;"), "round");
  assert(wheel.includes("conic-gradient("), "every hue around");
  assert(wheel.includes("radial-gradient(closest-side"), "white to the centre");
  const dot = css.slice(css.indexOf("#hune-space-card .hsc-stop {"));
  assert(dot.includes("left: calc(50% + var(--x, 0) * 50%)"), "placed by x");
  assert(dot.includes("top: calc(50% + var(--y, 0) * 50%)"), "placed by y");
});

Deno.test("RC14 P3: settings results fill the section's column", () => {
  const box = (l: number, r: number) => ({ l, r, t: 0, w: r - l });
  assert(sameColumn(box(300, 940), box(300.4, 940)));
  assert(!sameColumn(box(300, 940), box(327, 913)), "a centred, shrunk list");
  assert(!sameColumn(null, box(0, 1)));
  const css = sheet("./chrome/pages/settings.css");
  assert(
    /\.set-body \{[^}]*align-items: stretch;/.test(css),
    "<main>'s centring is undone",
  );
  assert(css.includes("scrollbar-gutter: stable"), "no sideways jump");
});
