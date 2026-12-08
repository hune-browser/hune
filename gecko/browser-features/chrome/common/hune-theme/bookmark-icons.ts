/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// One rule for favicons on a dark surface (RC10, E4), as other browsers do:
// no plate by default, a light plate only under an icon too dark to read at
// night. The tabs have it (hune-tabs/icons.ts); this gives the bookmarks
// bar's items the same mark, read with the same lightness and threshold,
// and topbar.css lays the same plate. The new tab's shortcuts use it too
// (hune/chrome/pages/newtab.js, icon_plate_test.ts keeps them equal).
//
// The icon read is the one Places stores for the page, not the item's
// page-icon: image: a page with no icon yet shows Firefox's globe (drawn in
// the text colour, never too dark), and an icon that arrives later changes
// the stored one, not the item's address.

import { DARK_ICON, iconLightness } from "../hune-tabs/icons.ts";

export const DARK_ICON_ATTR = "hune-dark-icon";

type Favicon = { dataURI: { spec: string } } | null;

type Places = {
  favicons: {
    getFaviconForPage(page: nsIURI, size?: number): Promise<Favicon>;
  };
};

type Observers = {
  addListener(types: string[], fn: (events: { url?: string }[]) => void): void;
  removeListener(
    types: string[],
    fn: (events: { url?: string }[]) => void,
  ): void;
};

/** Starts marking dark bookmark icons; returns the function that stops it. */
export function darkBookmarkIcons(doc: Document): () => void {
  const win = doc.defaultView as unknown as typeof globalThis & {
    PlacesObservers?: Observers;
  };
  const { PlacesUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  ) as { PlacesUtils: Places };
  const seen = new Map<string, boolean>();
  const lightness = (src: string) =>
    new Promise<number | null>((resolve) => {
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
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, 16, 16);
          resolve(iconLightness(ctx.getImageData(0, 0, 16, 16).data));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  const check = async (item: Element) => {
    const url = (item as Element & { _placesNode?: { uri?: string } })
      ._placesNode?.uri ?? "";
    if (!/^https?:/.test(url)) return item.removeAttribute(DARK_ICON_ATTR);
    let dark = seen.get(url);
    if (dark === undefined) {
      try {
        const icon = await PlacesUtils.favicons.getFaviconForPage(
          Services.io.newURI(url),
          16,
        );
        const l = icon ? await lightness(icon.dataURI.spec) : null;
        dark = l !== null && l < DARK_ICON;
        seen.set(url, dark);
      } catch {
        return;
      }
    }
    item.toggleAttribute(DARK_ICON_ATTR, dark);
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
  if (bar) observer.observe(bar, { childList: true, subtree: true });
  // A page's icon came or changed: read it again.
  const onIcon = (events: { url?: string }[]) => {
    for (const e of events) if (e.url) seen.delete(e.url);
    scan();
  };
  win.PlacesObservers?.addListener(["favicon-changed"], onIcon);
  scan();
  return () => {
    observer.disconnect();
    win.PlacesObservers?.removeListener(["favicon-changed"], onIcon);
    for (const item of doc.querySelectorAll(`[${DARK_ICON_ATTR}]`)) {
      if (item.closest("#PersonalToolbar")) {
        item.removeAttribute(DARK_ICON_ATTR);
      }
    }
  };
}
