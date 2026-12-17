// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import { tabsToSleep } from "../sleep.ts";
import { closedByUser, editorPlace, folderAway } from "../folders.ts";
import {
  FOLDER_COLORS,
  FOLDER_ICONS,
  folderLookOf,
  hexHue,
  hueHex,
  newFolderLook,
  NO_ICON,
  normalHex,
  parseFolderLooks,
  withLook,
  withoutLook,
} from "../looks.ts";
import { moveTargets, sleepable } from "../menus.ts";
import { closeClickTooEarly, cssMs } from "../closeguard.ts";
import { savedPage, undoLabel } from "../undo.ts";
import { DARK_ICON, iconLightness } from "../icons.ts";
import { closedKept, keepableUrl, parseKept, withoutKept } from "../kept.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

function tab(name: string, attrs: string[] = [], extra = {}) {
  return {
    name,
    ...extra,
    hasAttribute: (a: string) => attrs.includes(a),
  };
}

function testTabsToSleep(): void {
  const tabs = [
    tab("plain"),
    tab("selected", [], { selected: true }),
    tab("pinned", [], { pinned: true }),
    tab("asleep", ["pending"]),
    tab("music", ["soundplaying"]),
    tab("call", ["sharing"]),
    tab("other"),
  ];
  assertEquals(
    tabsToSleep(tabs).map((t) => t.name).join(","),
    "plain,other",
    "only loaded, idle, unpinned tabs",
  );
  assertEquals(tabsToSleep([]).length, 0, "empty folder");
}

function testColours(): void {
  assertEquals(FOLDER_COLORS.length, 9, "nine presets");
  assertEquals(new Set(FOLDER_COLORS).size, 9, "nine different presets");
  assertEquals(normalHex("#E0763A"), "#e0763a", "upper case");
  assertEquals(normalHex("e0763a"), "#e0763a", "no hash");
  assertEquals(normalHex(" #abc "), "#aabbcc", "short form");
  assertEquals(normalHex("#12345"), null, "five digits");
  assertEquals(normalHex("red"), null, "a name");
  for (const hue of [0, 45, 120, 200, 300]) {
    const hex = hueHex(hue);
    assert(normalHex(hex) === hex, `hue ${hue} gives a colour: ${hex}`);
    assert(Math.abs(hexHue(hex) - hue) <= 2, `hue ${hue} back: ${hexHue(hex)}`);
  }
  assertEquals(hueHex(360), hueHex(0), "the strip wraps");
  assertEquals(hexHue("#808080"), 0, "grey");
}

function testLooks(): void {
  const icon = FOLDER_ICONS[1];
  const looks = parseFolderLooks(JSON.stringify({
    a: { color: "#4C8CC4", icon },
    b: { color: "blue", icon },
    c: { color: "#4c8cc4", icon: "nope" },
    d: "x",
  }));
  assertEquals(Object.keys(looks).join(","), "a", "only well-formed looks");
  assertEquals(looks.a.color, "#4c8cc4", "colour kept, lower case");
  assertEquals(Object.keys(parseFolderLooks("{")).length, 0, "broken JSON");
  assertEquals(Object.keys(parseFolderLooks("[]")).length, 0, "an array");
  const more = withLook(looks, "b", { color: "#000000", icon });
  assertEquals(Object.keys(more).join(","), "a,b", "added at the end");
  const again = withLook(more, "a", { color: "#111111", icon });
  assertEquals(
    Object.keys(again).join(","),
    "b,a",
    "a changed look moves last",
  );
  const capped = withLook(again, "c", { color: "#222222", icon }, 2);
  assertEquals(
    Object.keys(capped).join(","),
    "a,c",
    "the oldest goes past max",
  );
  assertEquals(Object.keys(withoutLook(capped, "a")).join(","), "c", "removed");
  assertEquals(folderLookOf(capped, "zz").color, FOLDER_COLORS[0], "default");
  assertEquals(newFolderLook([]).color, FOLDER_COLORS[0], "first preset");
  assertEquals(
    newFolderLook([FOLDER_COLORS[0].toUpperCase()]).color,
    FOLDER_COLORS[1],
    "the next free preset",
  );
  assertEquals(
    newFolderLook(FOLDER_COLORS).color,
    FOLDER_COLORS[0],
    "all taken: the first again",
  );
  assert(FOLDER_ICONS.includes(newFolderLook([]).icon), "an icon of the set");
}

function testAway(): void {
  assertEquals(folderAway([true, true]), true, "every tab in another space");
  assertEquals(folderAway([true, false]), false, "one tab here");
  assertEquals(folderAway([]), false, "no tab yet: being made here");
}

function testEditorPlace(): void {
  const view = { width: 1000, height: 700 };
  const size = { width: 320, height: 400 };
  const row = { left: 8, right: 240, top: 100, width: 232 };
  assertEquals(
    JSON.stringify(editorPlace(row, size, view)),
    JSON.stringify({ left: 248, top: 100 }),
    "beside the row",
  );
  const low = { ...row, top: 600 };
  assertEquals(editorPlace(low, size, view).top, 292, "kept in the window");
  const right = { left: 760, right: 992, top: 100, width: 232 };
  assertEquals(
    editorPlace(right, size, view).left,
    432,
    "sidebar on the right",
  );
  const hidden = { left: 0, right: 0, top: 0, width: 0 };
  assertEquals(
    JSON.stringify(editorPlace(hidden, size, view)),
    JSON.stringify({ left: 340, top: 150 }),
    "no row on screen: centred",
  );
}

function testMoveTargets(): void {
  const f = (id: string) => ({ id, name: id, color: "#000000", icon: "star" });
  const all = [f("a"), f("b")];
  assertEquals(
    moveTargets(all, ["a", "a"]).map((x) => x.id).join(","),
    "b",
    "not the folder holding every tab",
  );
  assertEquals(
    moveTargets(all, ["a", null]).map((x) => x.id).join(","),
    "a,b",
    "tabs from two places",
  );
  assertEquals(
    moveTargets(all, [null]).map((x) => x.id).join(","),
    "a,b",
    "a loose tab",
  );
}

function testKept() {
  assertEquals(keepableUrl("about:newtab"), false, "a blank page");
  assertEquals(keepableUrl("https://example.com/"), true, "a site");
  const kept = parseKept(JSON.stringify({
    a: {
      name: "Docs",
      color: "#5E7387",
      icon: "none",
      space: null,
      tabs: [{ url: "https://example.com/", title: "x" }, {
        url: "about:blank",
      }],
    },
    b: { name: "Bad", color: "red", icon: "star", tabs: [] },
  }));
  assertEquals(
    Object.keys(kept).join(","),
    "a",
    "a malformed folder is dropped",
  );
  assertEquals(kept.a.tabs.length, 1, "a blank tab is not kept");
  assertEquals(kept.a.color, "#5e7387", "colour");
  assertEquals(closedKept(kept, new Set(["a"]), null).length, 0, "open");
  assertEquals(closedKept(kept, new Set(), null).length, 1, "closed");
  assertEquals(closedKept(kept, new Set(), "s").length, 1, "any space");
  assertEquals(Object.keys(withoutKept(kept, "a")).length, 0, "forgotten");
}

function testNoIcon() {
  assertEquals(newFolderLook([], false).icon, NO_ICON, "no icon");
  assertEquals(newFolderLook([]).icon, "star", "star");
  assertEquals(
    parseFolderLooks(JSON.stringify({ a: { color: "#fff", icon: NO_ICON } })).a
      .icon,
    NO_ICON,
    "kept",
  );
}

function testSleepable() {
  const tab = (attrs: string[], pinned = false) => ({
    pinned,
    hasAttribute: (a: string) => attrs.includes(a),
  });
  const tabs = [
    tab([]),
    tab(["pending"]),
    tab([], true),
    tab(["soundplaying"]),
  ];
  assertEquals(sleepable(tabs).length, 1, "only the awake, quiet tab");
}

function testUndoLabel() {
  assertEquals(undoLabel({ tabs: 1 }, "en"), "Tab closed", "one tab");
  assertEquals(undoLabel({ tabs: 3 }, "en"), "3 tabs closed", "several");
  assertEquals(
    undoLabel({ tabs: 0, folder: "Client" }, "en"),
    "Folder Client closed",
    "a folder by name",
  );
  assertEquals(
    undoLabel({ tabs: 1 }, "fr"),
    "Onglet fermé",
    "in the user's language",
  );
}

function testDarkIcon() {
  const black = [0, 0, 0, 255, 10, 10, 10, 255];
  const white = [255, 255, 255, 255];
  const clear = [255, 255, 255, 0];
  assert((iconLightness(black) ?? 1) < DARK_ICON, "a black icon is dark");
  assert((iconLightness(white) ?? 0) > DARK_ICON, "a white icon is not");
  assertEquals(iconLightness(clear), null, "nothing visible");
}

function testSavedPage() {
  const state = JSON.stringify({
    entries: [
      { url: "https://a.test/", title: "A" },
      { url: "https://b.test/moved", title: "Page moved" },
    ],
    index: 2,
    image: "https://b.test/favicon.ico",
  });
  assertEquals(
    JSON.stringify(savedPage(state)),
    JSON.stringify({
      url: "https://b.test/moved",
      title: "Page moved",
      image: "https://b.test/favicon.ico",
    }),
    "the active entry's address, title and the tab's icon",
  );
  assertEquals(
    savedPage(JSON.stringify({ entries: [{ url: "https://c.test/" }] }))
      ?.title,
    "https://c.test/",
    "no title: the address stands in",
  );
  assertEquals(savedPage(null), null, "no state");
  assertEquals(savedPage("{"), null, "a broken state");
  assertEquals(savedPage(JSON.stringify({ entries: [] })), null, "no entry");
}

function testClosedByUser() {
  const user = { isUserTriggered: true };
  assertEquals(closedByUser({ metricsContext: user }), true, "Ctrl+W, menu");
  assertEquals(closedByUser({ triggeringEvent: {} }), true, "a click");
  assertEquals(closedByUser({}), false, "in code");
  assertEquals(
    closedByUser({ metricsContext: { isUserTriggered: false } }),
    false,
    "Firefox's unknown context",
  );
  assertEquals(closedByUser(undefined), false, "no options");
}

function testCloseGuard(): void {
  assertEquals(cssMs("250ms"), 250, "ms");
  assertEquals(cssMs(" 0.25s "), 250, "seconds");
  assertEquals(cssMs(""), 0, "no token: no guard");
  assertEquals(closeClickTooEarly(1000, 1100, 250), true, "100 ms: selects");
  assertEquals(closeClickTooEarly(1000, 1350, 250), false, "350 ms: closes");
  assertEquals(closeClickTooEarly(undefined, 1100, 250), false, "unseen");
  assertEquals(closeClickTooEarly(1000, 1100, 0), false, "no guard");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "tabs to sleep", fn: testTabsToSleep },
    { name: "CA-30 : nine presets and any colour", fn: testColours },
    { name: "CA-30 : folder looks kept by group id", fn: testLooks },
    { name: "CA-31 : a folder shows in its own space", fn: testAway },
    { name: "CA-30 : the editor opens beside its row", fn: testEditorPlace },
    { name: "CA-30 : move to another folder", fn: testMoveTargets },
    { name: "RC5 : kept folders", fn: testKept },
    { name: "RC5 : a folder with no icon", fn: testNoIcon },
    { name: "RC6 B5 : the tabs that can sleep", fn: testSleepable },
    { name: "RC6 : the undo toast's words", fn: testUndoLabel },
    { name: "RC6 : dark favicons at night", fn: testDarkIcon },
    { name: "RC6 : an undone folder's tab keeps its page", fn: testSavedPage },
    { name: "RC10 D3 : a close the user asked for", fn: testClosedByUser },
    { name: "#138 : a click too soon on the close chip", fn: testCloseGuard },
  ];
  await runTests("huneTabs.test.ts", tests);
}
