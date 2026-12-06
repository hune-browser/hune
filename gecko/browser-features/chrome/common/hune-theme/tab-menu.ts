/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The tab menu shows only what applies (#57, v0.9 P2, CA-23): no space
// entries with a single space, nothing that needs two tabs with a single
// tab, no "reopen" or "close duplicates" with nothing to reopen or close
// (controller.ts tabMenuHidden). Firefox fills the menu first (its own
// popupshowing handler is on the element); the items it does not apply to
// get hune-hide, which sidebar.css hides, so Firefox's own hidden states
// stay its own.

import { tabMenuHidden } from "./controller.ts";

/** The attribute that hides a tab menu item that does not apply. */
export const HIDE_ATTR = "hune-hide";

/** Starts following the tab menu; returns the function that stops it. */
export function tabMenuByContext(
  doc: Document,
  spaceCount: () => number,
): () => void {
  const menu = doc.getElementById("tabContextMenu");
  if (!menu) return () => {};
  const gb = (doc.defaultView as unknown as {
    gBrowser: { visibleTabs: Element[] };
  }).gBrowser;
  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    const disabled = new Set(
      [...menu.querySelectorAll(":scope > [disabled='true']")].map((el) =>
        el.id
      ),
    );
    const hide = new Set(tabMenuHidden({
      spaces: spaceCount(),
      tabs: gb.visibleTabs.length,
      disabled,
    }));
    for (const el of menu.querySelectorAll(`:scope > [${HIDE_ATTR}]`)) {
      if (!hide.has(el.id)) el.removeAttribute(HIDE_ATTR);
    }
    for (const id of hide) {
      menu.querySelector(`:scope > #${id}`)?.setAttribute(HIDE_ATTR, "true");
    }
    // No separator first, last or next to another once items are gone.
    const win = doc.defaultView!;
    const shown = (el: Element) =>
      !(el as XULElement).hidden && !el.hasAttribute(HIDE_ATTR) &&
      win.getComputedStyle(el)?.display !== "none";
    let previous: Element | null = null;
    for (const el of menu.children) {
      if (el.localName !== "menuseparator" || !shown(el)) {
        if (shown(el)) previous = el;
        continue;
      }
      if (!previous || previous.localName === "menuseparator") {
        el.setAttribute(HIDE_ATTR, "separator");
      } else previous = el;
    }
    if (previous?.localName === "menuseparator") {
      previous.setAttribute(HIDE_ATTR, "separator");
    }
  };
  menu.addEventListener("popupshowing", onShowing);
  return () => {
    menu.removeEventListener("popupshowing", onShowing);
    for (const el of menu.querySelectorAll(`[${HIDE_ATTR}]`)) {
      el.removeAttribute(HIDE_ATTR);
    }
  };
}
