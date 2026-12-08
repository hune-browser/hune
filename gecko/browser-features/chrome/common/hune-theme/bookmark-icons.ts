/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// One rule for favicons on a dark surface (RC10, E4), as other browsers do:
// no plate by default, a light plate only under an icon too dark to read at
// night. The tabs have it (hune-tabs/icons.ts); this gives the bookmarks
// bar's items the same mark, read with the same lightness and threshold,
// and topbar.css lays the same plate. The new tab's shortcuts use it too
// (hune/chrome/pages/newtab.js, icon_plate_test.ts keeps them equal).

import { DARK_ICON, iconLightness } from "../hune-tabs/icons.ts";

export const DARK_ICON_ATTR = "hune-dark-icon";

/** Starts marking dark bookmark icons; returns the function that stops it. */
export function darkBookmarkIcons(doc: Document): () => void {
  const win = doc.defaultView as unknown as typeof globalThis;
  const seen = new Map<string, boolean>();
  const check = (item: Element) => {
    const src = item.getAttribute("image") ?? "";
    if (!src) return item.removeAttribute(DARK_ICON_ATTR);
    const known = seen.get(src);
    if (known !== undefined) return item.toggleAttribute(DARK_ICON_ATTR, known);
    const img = new win.Image(16, 16);
    img.onload = () => {
      try {
        const canvas = doc.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "canvas",
        ) as HTMLCanvasElement;
        canvas.width = canvas.height = 16;
        const ctx = canvas.getContext("2d", {
          willReadFrequently: true,
        }) as CanvasRenderingContext2D | null;
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const l = iconLightness(ctx.getImageData(0, 0, 16, 16).data);
        const dark = l !== null && l < DARK_ICON;
        seen.set(src, dark);
        if (item.getAttribute("image") === src) {
          item.toggleAttribute(DARK_ICON_ATTR, dark);
        }
      } catch {
        // A broken icon: left as it is.
      }
    };
    img.src = src;
  };
  const scan = () => {
    for (
      const item of doc.querySelectorAll(
        "#PersonalToolbar toolbarbutton.bookmark-item",
      )
    ) check(item);
  };
  const bar = doc.getElementById("PersonalToolbar");
  const observer = new win.MutationObserver(scan);
  if (bar) {
    observer.observe(bar, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["image"],
    });
  }
  scan();
  return () => {
    observer.disconnect();
    for (const item of doc.querySelectorAll(`[${DARK_ICON_ATTR}]`)) {
      if (item.closest("#PersonalToolbar")) {
        item.removeAttribute(DARK_ICON_ATTR);
      }
    }
  };
}
