// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  anchoredOffset,
  clampScale,
  MAX_SCALE,
  pageOwnsGesture,
  wheelScale,
} from "../../../../../hune/chrome/actors/HuneZoomMath.sys.mjs";
import { announcesZoom } from "../types.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

function testScale(): void {
  assertEquals(clampScale(99), MAX_SCALE, "capped");
  assertEquals(clampScale(0.3), 1, "never below 100 %");
  assert(wheelScale(1, -100) > 1.2, "a notch up zooms in");
  assert(wheelScale(2, 100) < 2, "a notch down zooms out");
  assertEquals(wheelScale(1.05, 30), 1, "snaps back to 100 %");
  assert(wheelScale(1, -3, 1) > 1.2, "line deltas count like pixels");
}

function testAnchor(): void {
  // The page point (500, 300) is at (200, 100) in the box; at 2x the
  // visual viewport starts 100, 50 before it.
  const at = anchoredOffset(500, 300, 200, 100, 2);
  assertEquals([at.x, at.y].join(), "400,250", "point stays under pointer");
}

function testPageOwnsGesture(): void {
  // #172: a site that handled the gesture before Hune and called
  // preventDefault keeps it; anything else is Hune's.
  assertEquals(pageOwnsGesture({ defaultPrevented: true }), true, "taken");
  assertEquals(pageOwnsGesture({ defaultPrevented: false }), false, "free");
  assertEquals(pageOwnsGesture({}), false, "nothing said");
  assertEquals(pageOwnsGesture(null), false, "no event");
  assertEquals(pageOwnsGesture(undefined), false, "no event");
}

async function testContextMenuSeenFirst(): Promise<void> {
  // #172: "Zoom here" zooms at the last right click. A bubble listener never
  // sees a click whose page handler calls stopPropagation(), so the point
  // would be the one of an older click: the actor reads it in the capture
  // phase, the wheel, key and press listeners stay after the page.
  const src = await Deno.readTextFile(
    new URL("../index.ts", import.meta.url),
  );
  const events = src.slice(
    src.indexOf("events: {"),
    src.indexOf("safeForUntrustedWebProcess"),
  );
  const squeezed = events.replace(/\s+/g, "");
  assert(squeezed.includes("contextmenu:{capture:true}"), "capture");
  for (const type of ["wheel", "keydown"]) {
    assert(squeezed.includes(`${type}:{}`), `${type} stays after the page`);
  }
}

function testAnnouncesZoom(): void {
  assert(announcesZoom(null, "125 %", true), "a new level by the user");
  assert(!announcesZoom("125 %", "125 %", true), "same level, no repeat");
  assert(announcesZoom("125 %", "150 %", true), "next step");
  assert(!announcesZoom(null, "125 %", false), "a page's own zoom is silent");
  assert(!announcesZoom("125 %", null, true), "back to normal says nothing");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "zoom levels", fn: testScale },
    {
      name: "a zoom message only for the user's change",
      fn: testAnnouncesZoom,
    },
    { name: "anchored offset", fn: testAnchor },
    { name: "a page that takes the gesture keeps it", fn: testPageOwnsGesture },
    {
      name: "the right click point is read first",
      fn: testContextMenuSeenFirst,
    },
  ];
  await runTests("huneZoom.test.ts", tests);
}
