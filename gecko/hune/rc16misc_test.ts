// SPDX-License-Identifier: MPL-2.0
//
// RC16 (Thomas's hand test of RC15): the sidebar's edge folds to icons only
// with the button still down, and a held press on an enlarged page pans
// without selecting or dragging. The pure helpers, the QA's fault readers
// and the source promises; the behaviour is proved on CI by hune/qa-rc16.ts.
//
//   deno test -A --unstable-sloppy-imports hune/rc16misc_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  ICONS_PULL_PX,
  liveDragSwitch,
  SIDEBAR_MIN_PX,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
import {
  flipFaults,
  type LiveRead,
  liveStepFaults,
  panSelectFaults,
  type PanSelectRead,
} from "./qa-rc16misc.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));

Deno.test("sidebar edge: folds under 140 px, opens 32 px past it, nothing between", () => {
  assertEquals(liveDragSwitch(false, SIDEBAR_MIN_PX - 1), "icons");
  assertEquals(liveDragSwitch(false, SIDEBAR_MIN_PX), null);
  assertEquals(liveDragSwitch(false, 260), null);
  // Folded, the band up to the pull distance keeps icons only: no flicker.
  for (const w of [40, 120, 139, 140, 150, 171]) {
    assertEquals(liveDragSwitch(true, w), null, `folded at ${w}`);
  }
  assertEquals(liveDragSwitch(true, SIDEBAR_MIN_PX + ICONS_PULL_PX), "full");
  assertEquals(liveDragSwitch(true, 260), "full");
});

Deno.test("sidebar edge: Hune drags the full sidebar, Firefox's splitter never starts", () => {
  const ts = read("browser-features/chrome/common/hune-theme/sidebar-drag.ts");
  assert(/liveDragSwitch\(folded, width\)/.test(ts), "switches while held");
  // The full sidebar's press is taken before the splitter sees it.
  const fullBranch = ts.slice(ts.indexOf("const state = sidebar._state;"));
  assert(/e\.preventDefault\(\);\s*e\.stopPropagation\(\);/.test(fullBranch));
  assert(
    /state\.expandedLauncherWidth = width;\s*state\.launcherExpanded = true;/
      .test(ts),
    "opened again at the pointer's width",
  );
  assert(/!\(e\.buttons & 1\)\) end\(\)/.test(ts), "a lost release ends it");
  const css = read("hune/chrome/theme/sidebar.css");
  assert(
    /\[hune-sidebar-edge-drag\] #tabbrowser-tabbox \{\s*pointer-events: none !important;/
      .test(css),
  );
});

const box = (l: number, r: number) => ({ l, t: 0, r, b: 30 });
const live = (over: Partial<LiveRead> = {}): LiveRead => ({
  iconsOnly: true,
  width: 48,
  box: box(0, 48),
  splitter: box(42, 48),
  splitterState: null,
  dragActive: false,
  expandedWidth: 220,
  words: [],
  folders: [],
  edgeDrag: true,
  flips: [true],
  ...over,
});

Deno.test("sidebar-drag-live QA: held faults", () => {
  assertEquals(liveStepFaults({ to: 120, icons: true, read: live() }), []);
  // RC15's look: held at 120 px the full sidebar sat at 140 px.
  assertEquals(
    liveStepFaults({
      to: 120,
      icons: true,
      read: live({ iconsOnly: false, width: 140, box: box(0, 140) }),
    }).length,
    1,
  );
  assert(
    liveStepFaults({ to: 120, icons: true, read: live({ edgeDrag: false }) })[0]
      .includes("already ended"),
  );
  assert(
    liveStepFaults({
      to: 120,
      icons: true,
      read: live({ splitterState: "dragging" }),
    })[0].includes("Firefox"),
  );
  // Words cut by the column's edge.
  assertEquals(
    liveStepFaults({
      to: 120,
      icons: true,
      read: live({
        words: [{
          what: "tab",
          row: box(8, 40),
          words: box(30, 90),
          fades: true,
        }],
      }),
    }).length,
    1,
  );
  // Full at the pointer's width.
  const full = live({ iconsOnly: false, width: 230, box: box(0, 230) });
  assertEquals(liveStepFaults({ to: 230, icons: false, read: full }), []);
  assertEquals(
    liveStepFaults({ to: 200, icons: false, read: full }).length,
    1,
  );
  assertEquals(flipFaults([true, false, true], [true, false, true]), []);
  assertEquals(flipFaults([true, false, true, false, true], [true]).length, 1);
  assertEquals(flipFaults([], [true]).length, 1);
});

const good: PanSelectRead = {
  plainSelects: 40,
  plainLinkFollows: true,
  scale: 1.5625,
  pans: [{
    what: "on text",
    moved: 140,
    selection: 0,
    clicks: 0,
    linkClicks: 0,
    dragLive: 0,
    dragstart: 0,
    hash: "",
  }],
  enlargedLinkFollows: true,
  wheelMoved: 60,
};

Deno.test("zoom-pan-select QA: faults", () => {
  assertEquals(panSelectFaults(good), []);
  const pan = (over: Partial<PanSelectRead["pans"][0]>) => ({
    ...good,
    pans: [{ ...good.pans[0], ...over }],
  });
  // Thomas's RC15: a second press selected the words under the hand.
  assertEquals(panSelectFaults(pan({ selection: 31 })).length, 1);
  assertEquals(panSelectFaults(pan({ clicks: 1 })).length, 1);
  assertEquals(panSelectFaults(pan({ hash: "#done" })).length, 1);
  assertEquals(panSelectFaults(pan({ dragLive: 1, dragstart: 1 })).length, 2);
  assertEquals(panSelectFaults(pan({ moved: 0 })).length, 1);
  assertEquals(panSelectFaults({ ...good, plainSelects: 0 }).length, 1);
  assertEquals(panSelectFaults({ ...good, wheelMoved: 0 }).length, 1);
  assertEquals(
    panSelectFaults({ ...good, enlargedLinkFollows: false }).length,
    1,
  );
});

Deno.test("zoom pan: every plain press pans; held, no selection or drag starts", () => {
  const js = read("hune/chrome/actors/HuneZoomChild.sys.mjs");
  assert(
    !/e\.detail > 1 \|\|/.test(js),
    "a second press pans too, not left to the page",
  );
  // A double or triple press selected its word or paragraph despite the
  // press being taken (CI run 48749628604): nothing is selectable then.
  assert(/noSelect: e\.detail > 1,/.test(js));
  // The word is already selected when the press reaches the actor (CI run
  // 48761129593): a double press keeps no selection at all.
  assert(/selection: e\.detail > 1 \? "" : selectionKey\(win\),/.test(js));
  assert(/user-select: none !important/.test(js));
  assert(
    /if \(this\.press\?\.noSelect\) this\.sheet\(NO_SELECT_SHEET, false\);/
      .test(js),
  );
  // ...and dropped once the page has handled each event, before the next
  // paint (CI run 48753286508: a double press kept its word as it moved).
  assert(/this\.keepSelection\(p\);/.test(js), "on every held move");
  assert(/this\.keepSelection\(this\.press\);/.test(js), "after the press");
  assert(
    /requestAnimationFrame\(\(\) => \{\s*p\.frame = 0;\s*drop\(\);/.test(js),
  );
  // ...and after a double or triple release (CI run 48756647245).
  assert(
    /if \(p\.noSelect\) \{[^]*?requestAnimationFrame\(\(\) => \{\s*if \(!this\.press && selectionKey\(win\) !== p\.selection\)/
      .test(js),
  );
  const targets = js.match(/const PRESS_TARGETS = ([^;]+);/)![1];
  for (const kept of ["a[href]", "label", "summary"]) {
    assert(!targets.includes(kept), `${kept} pans`);
  }
  for (const own of ["input", "textarea", "select", "[draggable='true']"]) {
    assert(targets.includes(own), `${own} keeps its press`);
  }
  assert(/"selectstart",\s*"dragstart",/.test(js));
  assert(
    /case "selectstart":\s*case "dragstart":[^]*?if \(this\.press\) e\.preventDefault\(\);/
      .test(js),
  );
  assert(/sel\.removeAllRanges\(\)/.test(js));
});

Deno.test("zoom-pan-select QA: the RC16 run's double and triple presses fail it", () => {
  const pan = (what: string, selection: number) => ({
    ...good.pans[0],
    what,
    selection,
  });
  const faults = panSelectFaults({
    ...good,
    pans: [pan("on text", 0), pan("second", 295), pan("third", 25200)],
  });
  assertEquals(faults.length, 2);
});
