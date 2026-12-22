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
  DUPLICATES_ITEM,
  EDGE_DWELL_MS,
  EDGE_ZONE_PX,
  hiddenBars,
  MULTI_TAB_ITEMS,
  REOPEN_ITEM,
  SPACE_ITEMS,
  tabMenuHidden,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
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
    translate < showing.indexOf("menu.addEventListener"),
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
