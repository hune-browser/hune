/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The address list's icons (top bar, sidebar, Ctrl+T): the rule of the tabs
// and the bookmarks (hune-tabs/icons.ts). An icon too dark for the night
// list, or too light for the day one, is marked, and menus.css lays a plate
// under that icon only (#408).

import { darkIcon, lightIcon } from "../hune-tabs/icons.ts";

const DARK = "hune-dark-icon";
const LIGHT = "hune-light-icon";

type Marks = { dark: boolean; light: boolean };

/** Starts marking the list's icons; returns the function that stops it. */
export function urlbarIcons(doc: Document): () => void {
  const win = doc.defaultView as unknown as typeof globalThis;
  const bar = doc.getElementById("urlbar");
  if (!bar) return () => {};
  const { PlacesUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  ) as {
    PlacesUtils: {
      favicons: {
        getFaviconForPage(
          page: nsIURI,
          size?: number,
        ): Promise<{ dataURI: { spec: string } } | null>;
      };
    };
  };
  const { siteForms } = ChromeUtils.importESModule(
    "resource://hune-modules/HuneTopSiteIcons.sys.mjs",
  ) as { siteForms(url: string): string[] };
  const stored = async (url: string) => {
    const icon = await PlacesUtils.favicons.getFaviconForPage(
      Services.io.newURI(url),
      32,
    ).catch(() => null);
    return icon?.dataURI.spec ?? "";
  };
  const seen = new Map<string, Marks>();
  const read = (src: string) =>
    new Promise<Marks>((resolve) => {
      const none = { dark: false, light: false };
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
          if (!ctx) return resolve(none);
          ctx.drawImage(img, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          resolve({ dark: darkIcon(data), light: lightIcon(data) });
        } catch {
          resolve(none);
        }
      };
      img.onerror = () => resolve(none);
      img.src = src;
    });
  const mark = async (icon: Element) => {
    const src = icon.getAttribute("src") ?? "";
    let marks = seen.get(src);
    if (!marks) {
      let pixels = src;
      if (src.startsWith("page-icon:")) {
        // The stored icon: a page without one shows the globe, drawn in the
        // text colour, never marked.
        const url = src.slice("page-icon:".length);
        pixels = await stored(url);
        // page-icon: does not look under the site's other addresses (#408).
        for (const form of pixels ? [] : siteForms(url)) {
          pixels = await stored(form);
          if (pixels) {
            if (icon.getAttribute("src") === src) {
              icon.setAttribute("src", pixels);
            }
            return;
          }
        }
      }
      // Firefox's own drawings (svg) follow the text colour already.
      marks = !pixels || /^chrome:.*\.svg$/.test(pixels)
        ? { dark: false, light: false }
        : await read(pixels);
      // A page-icon: address may get its icon later: not remembered.
      if (!src.startsWith("page-icon:")) seen.set(src, marks);
    }
    // Rows are reused: the icon may have changed meanwhile.
    if ((icon.getAttribute("src") ?? "") !== src) return;
    icon.toggleAttribute(DARK, marks.dark);
    icon.toggleAttribute(LIGHT, marks.light);
  };
  const scan = () => {
    for (const icon of bar.querySelectorAll(".urlbarView-favicon")) mark(icon);
  };
  const observer = new win.MutationObserver(scan);
  observer.observe(bar, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"],
  });
  scan();
  return () => {
    observer.disconnect();
    for (const icon of bar.querySelectorAll(".urlbarView-favicon")) {
      icon.removeAttribute(DARK);
      icon.removeAttribute(LIGHT);
    }
  };
}
