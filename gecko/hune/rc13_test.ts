// SPDX-License-Identifier: MPL-2.0
//
// RC13, sections A and B (docs/prd-rc13.md): the logic and the stylesheet
// promises that need no running window. The behaviour is proved on CI by
// hune/qa-rc13.ts and hune/qa-rules.ts.
//
//   deno test -A --unstable-sloppy-imports hune/rc13_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  COMPACT_SIDEBAR_PREF,
  parseCompactSidebar,
} from "../browser-features/chrome/common/hune-theme/types.ts";
import {
  NARROW_WINDOW_PX,
  tooNarrow,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
import { iconsOnlyMotion } from "../browser-features/chrome/common/hune-theme/icons-motion.ts";
import { narrowFaults, ringOnSide } from "./qa-rc13.ts";
import {
  badgeFaults,
  FIELD_GAP_PX,
  MOTION_ATTRS,
  neighbours,
} from "./qa-rules.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));

Deno.test("A1: design-rules.md states each rule the RC12 test broke", () => {
  const md = read("docs/design-rules.md");
  for (
    const rule of [
      "8 px",
      "status icon",
      "row of its list",
      "after its animation",
      "one border",
      "first item",
      "on click",
    ]
  ) {
    assert(md.includes(rule), `design-rules.md: ${rule}`);
  }
  for (
    const check of [
      "rule-field-gap",
      "rule-hover-status",
      "rule-motion-settles",
    ]
  ) {
    assert(md.includes(check), `design-rules.md names ${check}`);
  }
});

Deno.test("A2 rule 1: the room between a field and its neighbours", () => {
  const field = { name: "input", l: 100, r: 300, t: 0, b: 32 };
  const pairs = neighbours(field, [
    { name: "tile", l: 60, r: 96, t: 0, b: 32 },
    { name: "far", l: 0, r: 40, t: 0, b: 32 },
    { name: "inside", l: 270, r: 296, t: 4, b: 28 },
    { name: "below", l: 310, r: 340, t: 60, b: 92 },
    { name: "go", l: 312, r: 340, t: 2, b: 30 },
  ]);
  assertEquals(pairs, [
    { field: "input", control: "tile", gap: 4 },
    { field: "input", control: "go", gap: 12 },
  ]);
  assertEquals(pairs.filter((p) => p.gap < FIELD_GAP_PX).length, 1);
});

Deno.test("A2 rule 2 (B7): a badge under the close button is a fault", () => {
  const box = { l: 20, t: 4, r: 30, b: 14 };
  const rest = { n: 60, box, close: null };
  assertEquals(
    badgeFaults(
      rest,
      { n: 58, box, close: { l: 200, t: 4, r: 224, b: 28 } },
      true,
    ),
    [],
  );
  // RC12: hovered, the moon went (none of its pixels drawn).
  assertEquals(
    badgeFaults(rest, {
      n: 0,
      box: null,
      close: { l: 200, t: 4, r: 224, b: 28 },
    }, true)
      .length,
    1,
  );
  // In the full list the badge may not sit under the close button.
  assertEquals(
    badgeFaults(
      rest,
      { n: 60, box, close: { l: 18, t: 2, r: 40, b: 24 } },
      true,
    )
      .length,
    1,
  );
  // Icons only: a close box over the favicon area is not a fault here (the
  // chip's corner is measured by tab-close-delay).
  assertEquals(
    badgeFaults(
      rest,
      { n: 60, box, close: { l: 18, t: 2, r: 40, b: 24 } },
      false,
    ),
    [],
  );
});

Deno.test("A2 rule 4: the motion attributes the check watches", () => {
  assert(MOTION_ATTRS.includes("hune-icons-motion"));
  assert(MOTION_ATTRS.includes("hune-layout-motion"));
});

Deno.test("B1: the icons-only motion always ends, frame or not, and on a mode change", () => {
  const ts = read("browser-features/chrome/common/hune-theme/icons-motion.ts");
  assert(
    /timer = win\.setTimeout\(finish, duration \+ MOTION_SLACK_MS\);\s*frame = win\.requestAnimationFrame/
      .test(ts),
    "a timeout set before the frame",
  );
  assert(
    /attributeFilter: \["hune-compact", "hune-compact-mode"\]/.test(ts),
    "compact mode changes end it",
  );
});

Deno.test("B4: under 720 px the full sidebar folds; its width is capped", () => {
  assertEquals(NARROW_WINDOW_PX, 720);
  assert(tooNarrow(700));
  assert(!tooNarrow(720));
  assert(!tooNarrow(0));
  const css = read("hune/chrome/theme/sidebar.css");
  assert(
    css.includes(
      "--hune-sb-cap: max(var(--hune-io-pitch), min(40vw, calc(100vw - 480px - 3 * var(--hune-gap))));",
    ),
  );
  const span = (l: number, r: number) => ({ l, r, w: r - l });
  const good = {
    win: 900,
    expanded: true,
    sidebar: span(0, 300),
    card: span(304, 892),
    rows: [{ row: span(8, 296), close: span(266, 290) }],
    newtab: span(8, 296),
  };
  assertEquals(narrowFaults(good), []);
  assertEquals(
    // 700 px: still full (icons only under 720) and over 40 %.
    narrowFaults({ ...good, win: 700 }).length,
    2,
  );
  assertEquals(
    // RC12: a 480 px sidebar at 900 px, over 40 %, the card under 480 px.
    narrowFaults({ ...good, sidebar: span(0, 480), card: span(484, 892) })
      .length,
    2,
  );
  assertEquals(
    narrowFaults({
      ...good,
      rows: [{ row: span(8, 320), close: span(296, 320) }],
    })
      .length,
    1,
  );
});

Deno.test("B5 and B6: no slide, and the arrow takes the mark's slot", () => {
  const css = read("hune/chrome/theme/sidebar.css");
  assert(!css.includes("hune-spaces-next"), "no second arrow button");
  assert(
    /\.hune-spaces-name:is\(:hover, :focus-visible\) \.hune-spaces-mark \{\s*display: none;/
      .test(css),
  );
  assert(
    /\.hune-spaces-name:is\(:hover, :focus-visible\) \.hune-spaces-arrow \{\s*display: block;/
      .test(css),
  );
  const ts = read("browser-features/chrome/common/hune-spaces/index.ts");
  assert(!ts.includes("hune-spaces-next"));
  assert(
    /if \(e\.shiftKey\) ctx\(\)\?\.changeWorkspaceToPrevious\(\);\s*else ctx\(\)\?\.changeWorkspaceToNext\(\);/
      .test(ts),
  );
});

Deno.test("B7: the moon is a badge on the favicon, in the full list too (#231), and stays over the close button", () => {
  const css = read("hune/chrome/theme/folders.css");
  assert(
    !css.includes(".tab-content::after"),
    "no moon at the end of the row: the close button's end holds only the close button",
  );
  assert(
    /\.tab-icon-stack::after \{\s*visibility: visible;\s*z-index: 4;/.test(css),
  );
  assert(/\.tab-icon-overlay \{\s*z-index: 4 !important;/.test(css));
});

Deno.test("B8: one ring, red under test, on each side", () => {
  const r = [255, 0, 0];
  const frame = [240, 232, 220];
  const page = [255, 255, 255];
  assertEquals(ringOnSide([frame, frame, frame, r, page, page, page]), {
    ring: true,
    lines: 1,
  });
  assertEquals(ringOnSide([frame, frame, r, r, page, page, page]).lines, 2);
  assertEquals(
    ringOnSide([frame, frame, frame, page, page, page, page]).ring,
    false,
  );
  const css = read("hune/chrome/theme/compact.css");
  assert(
    /#tabbrowser-tabbox::before \{[^}]*box-shadow: inset 0 0 0 1px var\(--hune-card-ring\);/
      .test(css),
  );
});

Deno.test("B9: the compact sidebar pushes by default, floats on request", () => {
  assertEquals(COMPACT_SIDEBAR_PREF, "hune.compact.sidebarMode");
  assertEquals(parseCompactSidebar("float"), "float");
  assertEquals(parseCompactSidebar("push"), "push");
  assertEquals(parseCompactSidebar("weird"), "push");
  const prefs = read("hune/prefs/sidebar.js");
  assert(prefs.includes('pref("hune.compact.sidebarMode", "push");'));
  const css = read("hune/chrome/theme/compact.css");
  // Every RC12 push rule stands aside when the sidebar floats.
  const peek = [
    ...css.matchAll(
      /^:root[^{]*\[hune-sidebar-peek\] #(tabbrowser-tabbox|sidebar-container) \{/gm,
    ),
  ]
    .map((m) => m[0]);
  const push = peek.filter((s) =>
    s.includes("#tabbrowser-tabbox") || s.includes("hune-compact-sidebar")
  );
  assert(push.length >= 3);
  for (const s of peek.filter((x) => x.includes("#tabbrowser-tabbox"))) {
    assert(s.includes('[hune-compact-sidebar="float"]'), s);
  }
});

// #216: a compact switch in the middle of the icons-only slide settles the
// sidebar's width on the one it was heading to, whatever compact mode hides
// (the window's side is the QA check compact-quick-switch).
function fakeWindow(width: { v: number }) {
  type Cb = () => void;
  const observers: { kind: string; cb: Cb }[] = [];
  const attrs = new Map<string, string>();
  const props = new Map<string, string>();
  const timers = new Map<number, Cb>();
  let next = 1;
  const make = (kind: string) =>
    class {
      cb: Cb;
      constructor(cb: Cb) {
        this.cb = cb;
        observers.push({ kind, cb });
      }
      observe() {}
      disconnect() {}
    };
  const root = {
    style: {
      setProperty: (k: string, v: string) => props.set(k, v),
      removeProperty: (k: string) => props.delete(k),
      getPropertyValue: (k: string) => props.get(k) ?? "",
    },
    hasAttribute: (k: string) => attrs.has(k),
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    removeAttribute: (k: string) => attrs.delete(k),
  };
  const win = {
    setTimeout: (cb: Cb) => {
      timers.set(next, cb);
      return next++;
    },
    clearTimeout: (id: number) => timers.delete(id),
    requestAnimationFrame: (cb: Cb) => {
      timers.set(next, cb);
      return next++;
    },
    cancelAnimationFrame: (id: number) => timers.delete(id),
    matchMedia: () => ({ matches: false }),
    ResizeObserver: make("resize"),
    MutationObserver: make("mutation"),
  };
  const box = { getBoundingClientRect: () => ({ width: width.v }) };
  const doc = {
    defaultView: win,
    documentElement: root,
    getElementById: (id: string) =>
      id === "sidebar-container" ? box : id === "tabbrowser-tabs" ? {} : null,
  };
  // The mutation observers are made in this order: switched, modes.
  const mutations = () => observers.filter((o) => o.kind === "mutation");
  // A ResizeObserver reports what it watches once the first layout is done.
  const laidOut = () =>
    observers.filter((o) => o.kind === "resize").forEach((o) => o.cb());
  return { doc, attrs, props, mutations, laidOut };
}

for (const mode of ["left", "full"]) {
  Deno.test(`#216: compact mode cutting the icons-only slide settles the width (hides ${mode})`, () => {
    // Nothing is laid out yet when the motion starts.
    const width = { v: 0 };
    const w = fakeWindow(width);
    w.attrs.set("hune-fades", "");
    const settled: number[] = [];
    iconsOnlyMotion(
      w.doc as unknown as Document,
      () => 320,
      () => w.attrs.get("hune-compact") === "true",
      (px) => settled.push(px),
    );
    width.v = 48;
    w.laidOut();
    const [switched, modes] = w.mutations();
    // Icons only to full: the box is already 240 px wide when the slide
    // begins, with --hune-sb-w still at the 48 px it had; compact mode comes
    // within the slide.
    width.v = 240;
    switched.cb();
    assert(w.attrs.has("hune-icons-motion"), "the slide has begun");
    w.attrs.set("hune-compact", "true");
    w.attrs.set("hune-compact-mode", mode);
    width.v = 0; // the sidebar is out of the layout
    modes.cb();
    assert(!w.attrs.has("hune-icons-motion"), "the slide has ended");
    assertEquals(settled, [240], "the width the slide was heading to");
  });
}
