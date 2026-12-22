/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The tab menu shows only what applies (#57, v0.9 P2, CA-23): no space
// entries with a single space, nothing that needs two tabs with a single
// tab, no "reopen" or "close duplicates" with nothing to reopen or close
// (controller.ts tabMenuHidden). Firefox leaves the last two shown, and
// enabled, whatever the state (CI run 47694124526), so the counts are read
// here. The items that do not apply get hune-hide, which sidebar.css
// hides, so Firefox's own hidden states stay its own. The menu is in four
// groups (#104, controller.ts TAB_MENU_GROUPS); what no group names is
// hidden by default (hune.menus.hidden).

import {
  TAB_MENU_KEYS,
  TAB_SEPARATOR_PREFIX,
  tabMenuHidden,
  tabMenuOrder,
} from "./controller.ts";

/** The attribute that hides a tab menu item that does not apply. */
export const HIDE_ATTR = "hune-hide";

/** Starts following the tab menu; returns the function that stops it. */
export function tabMenuByContext(
  doc: Document,
  spaceCount: () => number,
): () => void {
  const menu = doc.getElementById("tabContextMenu");
  if (!menu) return () => {};
  const win = doc.defaultView as unknown as Window & {
    gBrowser: {
      visibleTabs: Element[];
      getDuplicateTabsToClose(tab: Element): Element[];
      translateTabContextMenu?(): void;
    };
    TabContextMenu: { contextTab: Element | null };
    SessionStore: { getClosedTabCountForWindow(w: Window): number };
  };
  const separators = new Map<string, Element>();
  // The keys Hune set, to take away again; Firefox's own stay.
  const keyed = new Set<string>();
  const separator = (id: string) => {
    let el = separators.get(id);
    if (!el) {
      el = doc.createXULElement("menuseparator");
      el.id = id;
      separators.set(id, el);
    }
    return el;
  };
  // Hune's own entries are added by listeners on the menu itself: this one
  // listens on the document, after them, so they are placed on the first
  // opening too.
  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    const order = tabMenuOrder(Array.from(menu.children, (c) => c.id));
    menu.prepend(
      ...order.flatMap((id) => {
        const el = id.startsWith(TAB_SEPARATOR_PREFIX)
          ? separator(id)
          : menu.querySelector(`:scope > #${id}`);
        return el ? [el] : [];
      }),
    );
    for (const [id, key] of Object.entries(TAB_MENU_KEYS)) {
      const el = menu.querySelector(`:scope > #${id}`);
      if (el && el.getAttribute("key") !== key) {
        el.setAttribute("key", key);
        keyed.add(id);
      }
    }
    // Firefox loads the menu's strings (browser/tabContextMenu.ftl) on the
    // first pointer or focus event in the tab strip; a menu opened any other
    // way would show the entries Firefox relabels blank. Once is enough.
    win.gBrowser.translateTabContextMenu?.();
    const tab = win.TabContextMenu.contextTab;
    const hide = new Set(tabMenuHidden({
      spaces: spaceCount(),
      tabs: win.gBrowser.visibleTabs.length,
      closedTabs: win.SessionStore.getClosedTabCountForWindow(win),
      duplicates: tab ? win.gBrowser.getDuplicateTabsToClose(tab).length : 0,
    }));
    for (const el of menu.querySelectorAll(`:scope > [${HIDE_ATTR}]`)) {
      if (!hide.has(el.id)) el.removeAttribute(HIDE_ATTR);
    }
    for (const id of hide) {
      menu.querySelector(`:scope > #${id}`)?.setAttribute(HIDE_ATTR, "true");
    }
    // No separator first, last or next to another once items are gone.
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
  doc.addEventListener("popupshowing", onShowing);
  return () => {
    doc.removeEventListener("popupshowing", onShowing);
    for (const el of separators.values()) el.remove();
    for (const id of keyed) {
      if (keyed.has(id)) {
        menu.querySelector(`:scope > #${id}`)?.removeAttribute("key");
      }
    }
    for (const el of menu.querySelectorAll(`[${HIDE_ATTR}]`)) {
      el.removeAttribute(HIDE_ATTR);
    }
  };
}
