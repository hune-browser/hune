/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The right-click menu of a page and of a link (#104): a link's copy, save
// and bookmark entries in the approved order, the shortcuts Firefox knows
// next to Save, Select all, Screenshot and Page source, and the rare actions
// (split view, preview, page source, inspector) one level down, under "More"
// on a link and "More tools" elsewhere. Firefox decides what shows (by its
// own ids, from the target); this only places the entries, after it has.

import { hiddenIds } from "../hune-menus/rules.ts";
import { HIDDEN_PREF } from "../hune-menus/types.ts";
import {
  CONTENT_MENU_KEYS,
  CONTENT_MORE_ID,
  CONTENT_MORE_ITEMS,
  contentMoreLabel,
  contentMoreVisible,
  LINK_COPY_ORDER,
} from "./controller.ts";
import { tr } from "./locale.ts";
import { HIDE_ATTR } from "./tab-menu.ts";

/** Starts following the page menu; returns the function that stops it. */
export function contentMenuByContext(doc: Document): () => void {
  const menu = doc.getElementById("contentAreaContextMenu");
  if (!menu) return () => {};
  const win = doc.defaultView as unknown as Window & {
    gContextMenu?: { onLink?: boolean };
  };

  const more = doc.createXULElement("menu");
  more.id = CONTENT_MORE_ID;
  const popup = doc.createXULElement("menupopup");
  popup.id = `${CONTENT_MORE_ID}-popup`;
  more.append(popup);
  // After the page's own entries, where Firefox's view-source group starts.
  const anchor = doc.getElementById("inspect-separator");
  if (anchor) anchor.after(more);
  else menu.append(more);
  for (const id of CONTENT_MORE_ITEMS) {
    const el = doc.getElementById(id);
    if (el) popup.append(el);
  }

  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    // Copy, save, bookmark, right before the line that closes the group.
    const end = doc.getElementById("context-sep-copylink");
    if (end) {
      for (const id of LINK_COPY_ORDER) {
        const el = doc.getElementById(id);
        if (el && el.parentElement === menu) end.before(el);
      }
    }
    for (const [id, key] of Object.entries(CONTENT_MENU_KEYS)) {
      const el = doc.getElementById(id);
      if (el && el.getAttribute("key") !== key) el.setAttribute("key", key);
    }
    more.setAttribute(
      "label",
      tr(contentMoreLabel(!!win.gContextMenu?.onLink)),
    );
    const userHidden = new Set(
      hiddenIds(Services.prefs.getStringPref(HIDDEN_PREF, "")),
    );
    (more as XULElement).hidden = !contentMoreVisible(
      Array.from(popup.children, (el) => ({
        id: el.id,
        hidden: (el as XULElement).hidden,
      })),
      userHidden,
    );
    // No line first, last or next to another once entries moved away.
    const shown = (el: Element) =>
      !(el as XULElement).hidden &&
      win.getComputedStyle(el)?.display !== "none";
    for (const el of menu.querySelectorAll(`:scope > [${HIDE_ATTR}]`)) {
      el.removeAttribute(HIDE_ATTR);
    }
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
  // On the document, so it runs after Firefox's own listeners on the menu.
  doc.addEventListener("popupshowing", onShowing);
  return () => {
    doc.removeEventListener("popupshowing", onShowing);
    for (const id of CONTENT_MORE_ITEMS) {
      const el = doc.getElementById(id);
      if (el && el.parentElement === popup) menu.append(el);
    }
    more.remove();
    for (const el of menu.querySelectorAll(`:scope > [${HIDE_ATTR}]`)) {
      el.removeAttribute(HIDE_ATTR);
    }
  };
}
