/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Unread counts in icons only (UX 08-3): mail, chat and ticket sites start
// their title with "(3) ". The full list shows the title; the icons-only
// column cannot, so the tab gets hune-unread="3" and folders.css draws a
// small badge on its favicon. Not on the tab in front (you see it).

/** "(3) Inbox" gives "3", "(120) Chat" gives "9+"; null when the title has none. */
export function unreadBadge(title: string): string | null {
  const m = /^\((\d{1,3})\)\s/.exec(title);
  if (!m) return null;
  const n = Number(m[1]);
  if (n < 1) return null;
  return n > 9 ? "9+" : String(n);
}

export const UNREAD_ATTR = "hune-unread";

type Tab = XULElement & { label?: string };

/** Starts marking unread counts; returns the function that stops it. */
export function unreadCounts(doc: Document, strip: EventTarget): () => void {
  const mark = (tab: Tab) => {
    const badge = unreadBadge(tab.label ?? tab.getAttribute("label") ?? "");
    if (badge === tab.getAttribute(UNREAD_ATTR)) return;
    if (badge) {
      tab.setAttribute(UNREAD_ATTR, badge);
      // The badge is the favicon box's pseudo-element: attr() would read
      // that box, so the text goes down as a property.
      tab.style.setProperty("--hune-unread", `"${badge}"`);
    } else {
      tab.removeAttribute(UNREAD_ATTR);
      tab.style.removeProperty("--hune-unread");
    }
  };
  const onChange = (e: Event) => mark(e.target as Tab);
  strip.addEventListener("TabAttrModified", onChange);
  for (const tab of doc.querySelectorAll(".tabbrowser-tab")) mark(tab as Tab);
  return () => {
    strip.removeEventListener("TabAttrModified", onChange);
    for (const tab of doc.querySelectorAll(`[${UNREAD_ATTR}]`)) {
      tab.removeAttribute(UNREAD_ATTR);
      (tab as XULElement).style.removeProperty("--hune-unread");
    }
  };
}
