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
