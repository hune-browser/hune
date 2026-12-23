// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  blockedTrackers,
  controlFor,
  cookiesAllowed,
  footHost,
  gridSplit,
  isWebPage,
  moveIndex,
  switched,
  TILES,
} from "../types.ts";
import {
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

const TRACKING = 0x1000;
const COOKIES_TRACKER = 0x20000000;
const LOADED = 0x2000;
const MASK = TRACKING | COOKIES_TRACKER;

function testTrackers(): void {
  assertEquals(blockedTrackers(null, MASK), 0, "no log");
  assertEquals(
    blockedTrackers(
      {
        "https://a.tracker": [[TRACKING, true, 2]],
        "https://b.tracker": [[COOKIES_TRACKER, true, 1], [LOADED, false]],
        "https://loaded.tracker": [[TRACKING, false, 1]],
        "https://cdn.example": [[LOADED, true, 1]],
      },
      MASK,
    ),
    2,
    "one per origin with a blocked tracker entry",
  );
}

const UNKNOWN = 0, ALLOW = 1, BLOCK = 2, PROMPT = 3, ALL = 5;

function testControls(): void {
  const ask = [UNKNOWN, PROMPT];
  assertEquals(
    controlFor([UNKNOWN, ALLOW, BLOCK], ALLOW, BLOCK, ask),
    "toggle",
    "case 1",
  );
  assertEquals(
    controlFor([PROMPT, ALLOW, BLOCK], ALLOW, BLOCK, ask),
    "toggle",
    "case 2",
  );
  assertEquals(
    controlFor([ALLOW, BLOCK], ALLOW, BLOCK, ask),
    "toggle",
    "pop-ups",
  );
  assertEquals(
    controlFor([ALLOW, BLOCK, ALL], ALLOW, BLOCK, ask),
    "choice",
    "autoplay",
  );
  assertEquals(
    controlFor([UNKNOWN, BLOCK], ALLOW, BLOCK, ask),
    "state",
    "screen",
  );
  assertEquals(switched(true, ALLOW, BLOCK), ALLOW, "case 3");
  assertEquals(switched(false, ALLOW, BLOCK), BLOCK, "case 4");
}

function testCookies(): void {
  const s = { allow: 1, session: 8, block: 2 };
  assertEquals(cookiesAllowed(0, s, false), true, "default");
  assertEquals(cookiesAllowed(0, s, true), false, "everything blocked");
  assertEquals(cookiesAllowed(1, s, true), true, "site allowed");
  assertEquals(cookiesAllowed(8, s, false), true, "for the session");
  assertEquals(cookiesAllowed(2, s, false), false, "site blocked");
}

function testMoves(): void {
  assertEquals(moveIndex("ArrowRight", 0, 4, 4), 1, "case 5");
  assertEquals(moveIndex("ArrowRight", 0, 4, 4, true), 0, "rtl, at the edge");
  assertEquals(moveIndex("ArrowLeft", 1, 4, 4, true), 2, "rtl");
  assertEquals(moveIndex("ArrowDown", 1, 7, 4), 5, "case 6");
  assertEquals(moveIndex("ArrowDown", 3, 7, 4), 3, "no cell below");
  assertEquals(moveIndex("End", 0, 7, 4), 6, "case 7");
  assertEquals(moveIndex("Tab", 0, 7, 4), null, "Tab is not an arrow");
  assertEquals(TILES.join(), "link,screenshot,eyedropper,bookmark", "case 8");
}

function testGrid(): void {
  const at = (n: number) => {
    const g = gridSplit(n);
    return `${g.shown}+${g.more}`;
  };
  assertEquals(at(0), "0+0", "none");
  assertEquals(at(8), "8+0", "two full rows");
  assertEquals(at(12), "7+5", "seven and +5");
}

function testSite(): void {
  assertEquals(footHost("www.example.com"), "example.com", "case 9");
  assertEquals(isWebPage("https"), true, "case 10");
  assertEquals(isWebPage("about"), false, "case 11");
  assertEquals(isWebPage("chrome"), false, "case 12");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "trackers blocked", fn: testTrackers },
    { name: "permission controls", fn: testControls },
    { name: "cookies", fn: testCookies },
    { name: "arrow keys", fn: testMoves },
    { name: "grid", fn: testGrid },
    { name: "site", fn: testSite },
  ];
  await runTests("huneTools.test.ts", tests);
}
