// SPDX-License-Identifier: MPL-2.0
//
// The sidebar, spaces and compact mode of v0.9 P2 (docs/plans/v0.9.md):
// the sidebar's head hook other features use, and the pure rules behind
// the compact options and the tab menu. What needs a window is checked by
// hune/qa-sidebar.ts in CI.
//
//   deno test -A --unstable-sloppy-imports hune/sidebar_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { DOMParser } from "linkedom";
import {
  addSidebarAction,
  SIDEBAR_ACTIONS_ID,
} from "../browser-features/chrome/common/hune-spaces/actions.ts";
import {
  CONTENT_MENU_KEYS,
  CONTENT_MORE_ITEMS,
  contentMoreLabel,
  contentMoreVisible,
  DUPLICATES_ITEM,
  EDGE_DWELL_MS,
  EDGE_ZONE_PX,
  hiddenBars,
  LINK_COPY_ORDER,
  MULTI_TAB_ITEMS,
  REOPEN_ITEM,
  SPACE_ITEMS,
  TAB_MENU_GROUPS,
  tabMenuHidden,
  tabMenuOrder,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
import {
  TAB_ITEM_AWAKE,
  TAB_ITEM_COPY,
  TAB_ITEM_DELETE,
  TAB_ITEM_MOVE,
  TAB_ITEM_NEW,
  TAB_ITEM_OUT,
  TAB_ITEM_SLEEP,
} from "../browser-features/chrome/common/hune-tabs/menus.ts";
import { contrast, over } from "./qa-sidebar.ts";

function assertEq<T>(a: T, b: T, what: string) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${what}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  }
}

function sidebarDoc(): Document {
  return new DOMParser().parseFromString(
    `<html><body><div id="tabbrowser-tabs"><div id="vertical-tabs-newtab-button"></div></div></body></html>`,
    "text/html",
  ) as unknown as Document;
}

/** An event of the document's own DOM (Deno's Event does not fit it). */
function ev(doc: Document, type: string): Event {
  const Ev = (doc.defaultView as unknown as { Event: typeof Event }).Event;
  return new Ev(type, { bubbles: true });
}

function icon(doc: Document): Element {
  return doc.createElementNS("http://www.w3.org/2000/svg", "svg");
}

Deno.test("sidebar head: actions sit first in the tab strip, in call order", () => {
  const doc = sidebarDoc();
  const runs: string[] = [];
  const offA = addSidebarAction(doc, {
    id: "a",
    label: () => "First",
    icon: icon(doc),
    run: () => runs.push("a"),
  });
  addSidebarAction(doc, {
    id: "b",
    label: () => "Second",
    icon: icon(doc),
    run: () => runs.push("b"),
  });
  const strip = doc.getElementById("tabbrowser-tabs")!;
  const box = doc.getElementById(SIDEBAR_ACTIONS_ID)!;
  assertEq(strip.firstElementChild?.id, SIDEBAR_ACTIONS_ID, "box first");
  assertEq([...box.children].map((b) => b.id), ["a", "b"], "order");
  assertEq(box.querySelector("#a")?.getAttribute("title"), "First", "tooltip");
  assertEq(
    box.querySelector("#b")?.getAttribute("aria-label"),
    "Second",
    "accessible name",
  );
  (box.querySelector("#b") as HTMLElement).click();
  assertEq(runs, ["b"], "a click runs its action only");
  offA();
  assertEq([...box.children].map((b) => b.id), ["b"], "removed");
});

Deno.test("sidebar head: clicks do not reach the tab strip", () => {
  const doc = sidebarDoc();
  addSidebarAction(doc, {
    id: "a",
    label: () => "A",
    icon: icon(doc),
    run: () => {},
  });
  const strip = doc.getElementById("tabbrowser-tabs")!;
  const reached: string[] = [];
  for (const type of ["mousedown", "click", "dblclick"]) {
    strip.addEventListener(type, () => reached.push(type));
  }
  const button = doc.getElementById("a")!;
  for (const type of ["mousedown", "click", "dblclick"]) {
    button.dispatchEvent(ev(doc, type));
  }
  assertEq(reached, [], "no event bubbles past the box");
});

Deno.test("sidebar head: the last removed action takes the box away", () => {
  const doc = sidebarDoc();
  const off = addSidebarAction(doc, {
    id: "a",
    label: () => "A",
    icon: icon(doc),
    run: () => {},
  });
  off();
  assertEq(doc.getElementById(SIDEBAR_ACTIONS_ID), null, "no empty box");
  const again = addSidebarAction(doc, {
    id: "a",
    label: () => "A",
    icon: icon(doc),
    run: () => {},
  });
  assertEq(!!doc.getElementById(SIDEBAR_ACTIONS_ID), true, "box comes back");
  again();
});

Deno.test("sidebar head: the label is read again on hover", () => {
  const doc = sidebarDoc();
  let words = "New folder";
  addSidebarAction(doc, {
    id: "a",
    label: () => words,
    icon: icon(doc),
    run: () => {},
  });
  words = "Nouveau dossier";
  doc.getElementById("a")!.dispatchEvent(ev(doc, "mouseenter"));
  assertEq(doc.getElementById("a")?.getAttribute("title"), words, "relabelled");
});

Deno.test("tab menu: items that do not apply are hidden (CA-23)", () => {
  const busy = { closedTabs: 1, duplicates: 1 };
  const one = tabMenuHidden({ spaces: 1, tabs: 1, ...busy });
  for (const id of [...SPACE_ITEMS, ...MULTI_TAB_ITEMS]) {
    assertEq(one.includes(id), true, `${id} hidden with one space, one tab`);
  }
  const two = tabMenuHidden({ spaces: 2, tabs: 2, ...busy });
  assertEq(two, [], "two spaces, two tabs: everything applies");
  assertEq(
    tabMenuHidden({ spaces: 2, tabs: 3, closedTabs: 0, duplicates: 2 }),
    [REOPEN_ITEM],
    "nothing to reopen",
  );
  assertEq(
    tabMenuHidden({ spaces: 2, tabs: 3, closedTabs: 4, duplicates: 0 }),
    [DUPLICATES_ITEM],
    "no duplicate",
  );
  assertEq(
    tabMenuHidden({ spaces: 0, tabs: 2, ...busy }),
    SPACE_ITEMS,
    "spaces off: no space entry",
  );
});

Deno.test("tab menu: its strings load however it opens, not only from the tab strip", () => {
  // Firefox inserts browser/tabContextMenu.ftl on the first contextmenu,
  // mouseover or focus in the tab strip only; a menu opened otherwise
  // showed the entries it relabels blank (autotest, RC6).
  const src = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/tab-menu.ts",
      import.meta.url,
    ),
  );
  const showing = src.slice(src.indexOf("const onShowing"));
  const translate = showing.indexOf("gBrowser.translateTabContextMenu?.()");
  assertEq(translate > 0, true, "the popupshowing handler loads the strings");
  assertEq(
    translate < showing.indexOf("doc.addEventListener"),
    true,
    "inside the handler",
  );
});

Deno.test("compact mode: which bars hide, and the edge zone (CA-20)", () => {
  assertEq(hiddenBars(false, "full"), { sidebar: false, topbar: false }, "off");
  assertEq(hiddenBars(true, "left"), { sidebar: true, topbar: false }, "left");
  assertEq(hiddenBars(true, "full"), { sidebar: true, topbar: true }, "full");
  assertEq(hiddenBars(true, "top"), { sidebar: false, topbar: true }, "top");
  assertEq(EDGE_ZONE_PX >= 24, true, "a zone of 24 px or more");
  assertEq(EDGE_DWELL_MS <= 80, true, "the bar comes within 80 ms");
  assertEq(
    EDGE_DWELL_MS >= 60,
    true,
    "a pointer passing by does not open it (UX 04-3)",
  );
});

Deno.test("menu hover: contrast helpers (CA-26)", () => {
  assertEq(
    contrast([0, 0, 0], [255, 255, 255]).toFixed(1),
    "21.0",
    "black on white",
  );
  assertEq(
    over([0, 0, 0, 0], [10, 20, 30]).map(Math.round),
    [10, 20, 30],
    "transparent shows the surface",
  );
  // The fill menus.css draws: 10 % of the ink over the menu's surface.
  const mix = (ink: number[], surface: number[], p: number) =>
    surface.map((c, i) => ink[i] * p + c * (1 - p));
  const day = [0xFF, 0xFA, 0xF3], dayInk = [0x2B, 0x21, 0x18];
  const night = [0x1A, 0x17, 0x20], nightInk = [0xF3, 0xEA, 0xDF];
  assertEq(contrast(mix(dayInk, day, 0.1), day) >= 1.15, true, "day");
  assertEq(contrast(mix(nightInk, night, 0.1), night) >= 1.15, true, "night");
});

Deno.test("tab menu: what the four groups do not name is hidden by default, and can be turned back on (#104)", () => {
  const prefs = Deno.readTextFileSync(
    new URL("./prefs/hune.js", import.meta.url),
  );
  const hidden = new Set(
    prefs.match(/pref\("hune\.menus\.hidden", "([^"]*)"\)/)![1].split(","),
  );
  const settings = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.js", import.meta.url),
  );
  const listed = new Set(
    [
      ...settings.slice(settings.indexOf("const TAB_MENU")).matchAll(
        /\["(context_\w+)"/g,
      ),
    ]
      .map((m) => m[1]),
  );
  for (const id of TAB_MENU_GROUPS.flat()) {
    assertEq(hidden.has(id), false, `${id} is in a group, not hidden`);
  }
  for (
    const id of [
      "context_openANewTab",
      "context_bookmarkSelectedTabs",
      "context_addNote",
      "context_moveTabOptions",
      "context_sendTabToDevice",
      "context_shareSelectedTabs",
      "context_closeDuplicateTabs",
      "context_toggleToPrivateContainer",
      "context_openInExternalBrowser",
      "context_selectAllTabs",
      "context_bookmarkTab",
    ]
  ) {
    assertEq(hidden.has(id), true, `${id} is hidden by default`);
    assertEq(listed.has(id), true, `${id} can be turned back on in Settings`);
  }
});

Deno.test("tab menu: the groups name Hune's entries by their real ids (#104)", () => {
  const grouped = TAB_MENU_GROUPS.flat();
  for (
    const id of [
      TAB_ITEM_COPY,
      TAB_ITEM_NEW,
      TAB_ITEM_MOVE,
      TAB_ITEM_OUT,
      TAB_ITEM_DELETE,
      TAB_ITEM_SLEEP,
      TAB_ITEM_AWAKE,
    ]
  ) assertEq(grouped.includes(id), true, `${id} is in a group`);
});

Deno.test("tab menu: the four groups in the approved order (#104)", () => {
  assertEq(
    tabMenuOrder(TAB_MENU_GROUPS.flat()).length,
    TAB_MENU_GROUPS.flat().length + 3,
    "three lines",
  );
  assertEq(TAB_MENU_GROUPS[0][0], "context_reloadTab", "Reload first");
  assertEq(
    TAB_MENU_GROUPS[3].includes("context_undoCloseTab"),
    true,
    "Reopen last group",
  );
});

Deno.test("tab menu: the fold entry is in a group, Copy link hides credentials, the keys Hune set go away (#104 review)", () => {
  assertEq(
    TAB_MENU_GROUPS.flat().includes("hune-earlier-fold-item"),
    true,
    "the fold entry is named by a group",
  );
  const theme = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/index.ts",
      import.meta.url,
    ),
  );
  assertEq(
    theme.includes('foldItem.id = "hune-earlier-fold-item"'),
    true,
    "the id the group names is the one the entry has",
  );
  const tabs = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-tabs/index.ts",
      import.meta.url,
    ),
  );
  // Where the address is made; what lands on the clipboard (no credentials,
  // a blank tab's address kept) is read in the browser by the QA check
  // tab-menu-context.
  assertEq(
    /copyLinkTabMenu[\s\S]{0,700}createExposableURI/.test(tabs),
    true,
    "Copy link goes through the exposable address",
  );
  const menu = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/tab-menu.ts",
      import.meta.url,
    ),
  );
  assertEq(
    /for \(const id of keyed\)[\s\S]{0,200}removeAttribute\("key"\)/.test(menu),
    true,
    "the keys Hune set are removed when it stops",
  );
});

Deno.test("page menu: copy, save, bookmark in that order, the rare actions under More (#104)", () => {
  assertEq(
    LINK_COPY_ORDER.indexOf("context-copylink") <
      LINK_COPY_ORDER.indexOf("context-savelink"),
    true,
    "copy before save",
  );
  assertEq(
    LINK_COPY_ORDER.indexOf("context-savelink") <
      LINK_COPY_ORDER.indexOf("context-bookmarklink"),
    true,
    "save before bookmark",
  );
  assertEq(
    new Set([...LINK_COPY_ORDER, ...CONTENT_MORE_ITEMS]).size,
    LINK_COPY_ORDER.length + CONTENT_MORE_ITEMS.length,
    "an entry is in one place only",
  );
  for (const id of ["context-viewsource", "context-inspect"]) {
    assertEq(CONTENT_MORE_ITEMS.includes(id), true, `${id} is under More`);
  }
  assertEq(
    CONTENT_MORE_ITEMS.includes("context-take-screenshot"),
    false,
    "Screenshot stays at the first level",
  );
  assertEq(contentMoreLabel(true), "More", "More on a link");
  assertEq(contentMoreLabel(false), "More tools", "More tools on the page");
});

Deno.test("page menu: More shows only when it holds an entry Firefox shows and the user did not hide (#104)", () => {
  const entries = [
    { id: "context-viewsource", hidden: true },
    { id: "context-inspect", hidden: false },
  ];
  assertEq(contentMoreVisible(entries, new Set()), true, "one shown");
  assertEq(
    contentMoreVisible(entries, new Set(["context-inspect"])),
    false,
    "the shown one is hidden by the user",
  );
  assertEq(contentMoreVisible([], new Set()), false, "nothing in it");
});

Deno.test("page menu: Save, Select all, Screenshot and Page source show their shortcut (#104)", () => {
  assertEq(CONTENT_MENU_KEYS["context-savepage"], "key_savePage", "Save");
  assertEq(
    CONTENT_MENU_KEYS["context-selectall"],
    "key_selectAll",
    "Select all",
  );
  assertEq(
    CONTENT_MENU_KEYS["context-take-screenshot"],
    "key_screenshot",
    "Screenshot",
  );
  assertEq(CONTENT_MENU_KEYS["context-viewsource"], "key_viewSource", "Source");
});

Deno.test("page menu: the window runs it, and hides the lines left with nothing to separate (#104)", () => {
  const index = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/index.ts",
      import.meta.url,
    ),
  );
  assertEq(
    /contentMenuBack = contentMenuByContext\(document\)/.test(index) &&
      /contentMenuBack\(\);/.test(index),
    true,
    "started and stopped with the theme",
  );
  const css = Deno.readTextFileSync(
    new URL("./chrome/theme/sidebar.css", import.meta.url),
  );
  assertEq(
    /#contentAreaContextMenu > \[hune-hide\] \{\s*display: none !important;/
      .test(css),
    true,
    "a line with nothing to separate is hidden",
  );
});

Deno.test("space menu: the Snapshots line is a title, not a greyed-out button (#104)", () => {
  const src = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-spaces/index.ts",
      import.meta.url,
    ),
  );
  assertEq(
    src.includes("Open a snapshot again"),
    false,
    "the old line is gone",
  );
  assertEq(
    /tr\("Snapshots"\)[\s\S]{0,120}header\.className = "hune-layout-head"/.test(
      src,
    ),
    true,
    "drawn as the other menus' titles",
  );
  const css = Deno.readTextFileSync(
    new URL("./chrome/theme/sidebar.css", import.meta.url),
  );
  assertEq(
    /#hune-spaces-menu\) \.hune-layout-head \{[^}]*font-size: var\(--t-xs, 11px\)/
      .test(css),
    true,
    "11 px, no hover, the layout menu's title style",
  );
});
