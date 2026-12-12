// SPDX-License-Identifier: MPL-2.0
//
// RC15 (Thomas's hand test of the RC14b installer, F1 to F3): the pure
// helpers of the narrow-window rule, of the sidebar's edge and of
// hune/qa-rc15.ts, and the stylesheet promises that need no running window.
// The behaviour is proved on CI by hune/qa-rc15.ts.
//
//   deno test -A --unstable-sloppy-imports hune/rc15_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  dragWidth,
  ICONS_PULL_PX,
  iconsPullOpens,
  liveDragSwitch,
  NARROW_RELEASE_PX,
  NARROW_START,
  narrowOnResize,
  narrowOnSwitch,
  type NarrowState,
  SIDEBAR_MIN_PX,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
import {
  dragFaults,
  foldFaults,
  foldFrameFaults,
  type FoldRead,
  panelFaults,
  type PanelRead,
  pillFaults,
  redStarts,
  type SidebarRead,
} from "./qa-rc15.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));

// ------------------------------------------------------------ F3 narrow

Deno.test("F3: the narrow rule folds once and lets the user leave it", () => {
  let s: NarrowState = NARROW_START;
  // Wide: nothing.
  let r = narrowOnResize(s, 1280, false, false);
  assertEquals(r.act, null);
  // Narrow: folds once.
  r = narrowOnResize(r.state, 640, false, false);
  assertEquals(r.act, "collapse");
  s = r.state;
  assertEquals(s.expandAt, NARROW_RELEASE_PX);
  // More resize events while narrow and folded: nothing more.
  assertEquals(narrowOnResize(s, 630, true, false).act, null);
  // The user brings the full sidebar back while narrow: it stays.
  s = narrowOnSwitch(s, false, 630, false);
  assertEquals(s, { expandAt: null, keepFull: true });
  r = narrowOnResize(s, 600, false, false);
  assertEquals(r.act, null, "a resize while narrow does not fold it again");
  r = narrowOnResize(r.state, 740, false, false);
  assertEquals(r.act, null);
  assert(r.state.keepFull, "past 720 but under the release: still kept");
  // Wide again, then narrow again: the rule folds again.
  r = narrowOnResize(r.state, 1000, false, false);
  assertEquals(r.state, NARROW_START);
  r = narrowOnResize(r.state, 650, false, false);
  assertEquals(r.act, "collapse");
  // Wide: the rule's icons only goes.
  r = narrowOnResize(r.state, 759, true, false);
  assertEquals(r.act, null);
  r = narrowOnResize(r.state, 760, true, false);
  assertEquals(r.act, "expand");
  assertEquals(r.state, NARROW_START);
});

Deno.test("F3: the user's own icons only is never undone by the window", () => {
  let s = narrowOnSwitch(NARROW_START, true, 1280, false);
  assertEquals(s, NARROW_START);
  let r = narrowOnResize(s, 640, true, false);
  assertEquals(r.act, null);
  r = narrowOnResize(r.state, 1280, true, false);
  assertEquals(r.act, null, "wide again: still the user's icons only");
  // Folded by the rule, then the user folds it himself (button): his.
  s = narrowOnResize(NARROW_START, 640, false, false).state;
  s = narrowOnSwitch(s, false, 640, false);
  s = narrowOnSwitch(s, true, 640, false);
  assertEquals(s, NARROW_START);
  assertEquals(narrowOnResize(s, 1280, true, false).act, null);
});

Deno.test("F3: compact mode is left alone; a resize collapse comes back (B15)", () => {
  assertEquals(narrowOnResize(NARROW_START, 640, false, true).act, null);
  const s = narrowOnSwitch(NARROW_START, true, 900, true);
  assertEquals(s.expandAt, 940);
  assertEquals(narrowOnResize(s, 939, true, false).act, null);
  assertEquals(narrowOnResize(s, 940, true, false).act, "expand");
});

Deno.test("F3: the narrow rule never writes the user's state", () => {
  const ts = read("browser-features/chrome/common/hune-theme/narrow.ts");
  assert(
    /sidebar\.getUIState = function \(\) \{[\s\S]*state\.expandAt !== null && s\.launcherExpanded === false[\s\S]*launcherExpanded: true/
      .test(ts),
    "getUIState reports the user's full sidebar while the rule holds",
  );
  assert(!/addEventListener\("resize", narrow\)/.test(ts));
  const layout = read("browser-features/chrome/common/hune-theme/layout.ts");
  assert(
    /if \(isIconsOnly\(win\.document\) === on\) return;/.test(layout),
    "setIconsOnly reads the tab list, not the reported state",
  );
});

// ------------------------------------------------------------ F3 drag

Deno.test("F3: a drag under 140 px folds; a pull of 32 px opens", () => {
  assertEquals(SIDEBAR_MIN_PX, 140);
  assertEquals(ICONS_PULL_PX, 32);
  const box = { left: 0, right: 300 };
  assertEquals(dragWidth(box, 120, false), 120);
  assertEquals(dragWidth({ left: 980, right: 1280 }, 1160, true), 120);
  assertEquals(liveDragSwitch(false, 139), "icons");
  assertEquals(liveDragSwitch(false, 140), null);
  assertEquals(liveDragSwitch(false, 300), null);
  assert(!iconsPullOpens(79, 48));
  assert(iconsPullOpens(80, 48));
});

Deno.test("F3: the full sidebar is never narrower than 140 px; the icons-only edge stays", () => {
  const css = read("hune/chrome/theme/sidebar.css");
  assert(
    /:root\[hune-theme\]:has\(#tabbrowser-tabs\[orient="vertical"\]\[expanded\]\) #sidebar-container \{\s*min-width: 140px !important;/
      .test(css),
  );
  assert(
    !/:not\(\[expanded\]\)\)\) #sidebar-launcher-splitter \{\s*display: none/
      .test(css),
    "the splitter is not hidden in icons only",
  );
  const ts = read("browser-features/chrome/common/hune-theme/sidebar-drag.ts");
  assert(
    /state\.launcherExpanded = false;\s*state\.expandedLauncherWidth = before;/
      .test(ts),
    "folded, the full sidebar keeps its width from before the drag",
  );
  assert(
    /st\.launcherDragActive = false/.test(ts),
    "a drag never ended is ended",
  );
  const index = read("browser-features/chrome/common/hune-theme/index.ts");
  assert(/sidebarEdgeDrag\(/.test(index) && /edgeBack\(\);/.test(index));
});

Deno.test("F3: dragFaults", () => {
  const b = (l: number, r: number) => ({ l, t: 0, r, b: 34 });
  const base: SidebarRead = {
    iconsOnly: false,
    width: 150,
    box: b(0, 150),
    splitter: b(146, 150),
    splitterState: null,
    dragActive: false,
    expandedWidth: 150,
    words: [{ what: "tab", row: b(8, 142), words: b(40, 120), fades: true }],
    folders: [{
      label: b(8, 142),
      text: b(42, 80),
      ellipsis: "ellipsis",
      count: b(100, 108),
      collapsed: true,
    }],
  };
  assertEquals(dragFaults(base, 150), []);
  assertEquals(dragFaults(base, 120).length, 1);
  assertEquals(dragFaults({ ...base, iconsOnly: true }, 120), []);
  assertEquals(dragFaults({ ...base, dragActive: true }, 150).length, 1);
  assertEquals(
    dragFaults({
      ...base,
      words: [{ what: "tab", row: b(8, 160), words: b(40, 170), fades: false }],
    }, 150).length,
    1,
  );
  assertEquals(
    dragFaults({
      ...base,
      folders: [{ ...base.folders[0], text: b(42, 104) }],
    }, 150).length,
    1,
  );
});

// ------------------------------------------------------------ F2 folders

Deno.test("F2a: the pill in an open folder is a loose tab's pill", () => {
  const b = (l: number, t: number, r: number, bt: number) => ({
    l,
    t,
    r,
    b: bt,
  });
  const good = {
    inFolder: {
      head: b(8, 100, 250, 134),
      tab: b(8, 134, 250, 168),
      pill: b(8, 135, 250, 167),
      radius: "8px 8px",
    },
    loose: {
      tab: b(8, 200, 250, 234),
      pill: b(8, 201, 250, 233),
      radius: "8px 8px",
    },
    rtl: false,
  };
  assertEquals(pillFaults(good), []);
  // RC14b: the pill started at the step and ran to the plate's end.
  const old = {
    ...good,
    inFolder: { ...good.inFolder, pill: b(20, 135, 250, 167) },
  };
  assertEquals(pillFaults(old).length, 2);
  const folders = read("hune/chrome/theme/folders.css");
  assert(
    /tab-group\[hune-folder\] > \.tabbrowser-tab \.tab-background \{\s*margin-inline-start: calc\(-1 \* var\(--hune-folder-step\)\) !important;/
      .test(folders),
  );
});

Deno.test("F2b: a folded folder with the selected tab is one plate with it (RC16)", () => {
  const bg = [26, 23, 35], tint = [59, 44, 47];
  const b = (l: number, t: number, r: number, bt: number) => ({
    l,
    t,
    r,
    b: bt,
  });
  const ref: FoldRead = {
    head: b(8, 100, 250, 134),
    label: b(8, 100, 150, 132),
    sel: null,
    pill: null,
    collapsed: true,
    counter: null,
    tint,
    bg,
    corners: [bg, bg],
    gap: [],
    step: null,
    under: null,
    outside: [],
  };
  const pill = [75, 57, 56];
  const good: FoldRead = {
    ...ref,
    corners: [bg, tint],
    sel: b(8, 134, 250, 168),
    pill: b(8, 135, 250, 167),
    gap: [tint],
    step: pill,
    under: [bg, bg],
    outside: [bg, bg, bg],
  };
  assertEquals(foldFaults(good, ref), []);
  // RC15 drew the tab beside the sidebar (shot 74).
  assertEquals(foldFaults({ ...good, step: bg }, ref).length, 1);
  assertEquals(foldFaults({ ...good, gap: [bg] }, ref).length, 1);
  assertEquals(
    foldFaults({ ...good, counter: b(20, 168, 60, 190) }, ref).length,
    1,
  );
  assertEquals(
    foldFaults({ ...good, head: b(8, 100, 250, 138) }, ref).length,
    1,
  );
  assertEquals(
    foldFrameFaults({
      bg,
      frames: [{
        t: 16,
        head: 34,
        rows: 1,
        outside: [bg, tint],
        under: bg,
        collapsed: true,
      }],
    }, 34).length,
    1,
  );
  const folders = read("hune/chrome/theme/folders.css");
  assert(
    /tab-group\[hune-folder\] > \.tab-group-overflow-count-container \{\s*display: none !important;/
      .test(folders),
  );
});

// ------------------------------------------------------------ F1 panel

Deno.test("F1: panelFaults", () => {
  const red = [255, 0, 0], dark = [30, 30, 40];
  assertEquals(redStarts([dark, red, red, dark, red]), [1, 4]);
  const b = (l: number, t: number, r: number, bt: number) => ({
    l,
    t,
    r,
    b: bt,
  });
  const x: PanelRead = {
    open: true,
    launcher: true,
    bg: b(100, 100, 600, 148),
    vbg: b(100, 148, 600, 500),
    view: b(100, 148, 600, 500),
    field: b(100, 100, 600, 148),
    sel: b(104, 160, 596, 196),
    inner: b(108, 160, 592, 196),
    innerStyle: { radius: "8px" },
    rows: [{
      type: "url",
      box: b(104, 160, 596, 196),
      inner: b(108, 160, 592, 196),
      title: b(140, 165, 300, 185),
      url: b(310, 165, 400, 185),
      overflow: false,
      selected: true,
    }],
  };
  const straight = [dark, dark, dark, dark, dark, dark, red, dark];
  const lines = [dark, red, dark, dark, red, dark];
  assertEquals(panelFaults(x, lines, [straight, straight]), []);
  assertEquals(
    panelFaults(x, [dark, red, dark, red, dark, red, dark], [straight]).length,
    1,
  );
  assertEquals(panelFaults(x, [dark, red, dark], [straight]).length, 1);
  assertEquals(panelFaults(x, lines, [straight], [dark, dark, red]).length, 1);
  assertEquals(panelFaults(x, lines, [straight], [dark, dark, dark]), []);
  const notch = [dark, dark, dark, dark, dark, dark, dark, dark, dark, red];
  assertEquals(panelFaults(x, lines, [straight, notch]).length, 1);
  assertEquals(
    panelFaults({ ...x, innerStyle: { radius: "0px" } }, lines, [straight])
      .length,
    1,
  );
  assertEquals(
    panelFaults({ ...x, inner: b(104, 160, 592, 196) }, lines, [straight])
      .length,
    1,
  );
});

Deno.test("F1: with the field in the sidebar, #browser is not its containing block", () => {
  const css = read("hune/chrome/theme/misc.css");
  assert(
    /\[hune-launcher\]\[hune-urlbar-position="sidebar"\] #browser \{\s*filter: none;/
      .test(css),
  );
  assert(
    /\[hune-launcher\]\[hune-urlbar-position="sidebar"\] #browser > :not\(#sidebar-container\) \{\s*filter: blur\(7px\);/
      .test(css),
  );
  assert(
    /\[hune-compact="true"\]:not\(\[hune-compact-mode="top"\]\) #sidebar-container \{\s*transform: none !important;/
      .test(css),
    "compact mode's transform does not hold the field either",
  );
  assert(
    /\[hune-launcher\]\[hune-urlbar-position="sidebar"\] #hune-sidebar-urlbar #urlbar:not\(\[breakout-extend\]\) \{\s*height: var\(--urlbar-height\) !important;/
      .test(css),
    "the field keeps the launcher's height in the sidebar",
  );
  const menus = read("hune/chrome/theme/menus.css");
  assert(
    /\.urlbarView-row\[selected\] > \.urlbarView-row-inner \{[^}]*border-radius: var\(--r-sm\) !important;/
      .test(menus),
  );
});

Deno.test("F3: a folder's row is never wider than the sidebar", () => {
  const css = read("hune/chrome/theme/folders.css");
  assert(
    /\[expanded\] tab-group\[hune-folder\] \.tab-group-label \{[^}]*max-width: 100% !important;/
      .test(css),
  );
});

Deno.test("F3: the icons-only edge takes no room beside the column", () => {
  const css = read("hune/chrome/theme/sidebar.css");
  assert(
    /:not\(\[expanded\]\)\) #sidebar-launcher-splitter \{\s*margin-inline: -6px 0 !important;/
      .test(css),
  );
  assert(
    /#sidebar-container\[sidebar-positionend\] \+ #sidebar-launcher-splitter \{\s*margin-inline: 0 -6px !important;/
      .test(css),
  );
});
