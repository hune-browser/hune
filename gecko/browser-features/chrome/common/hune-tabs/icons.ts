/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Favicons that are dark on a dark sidebar (GitHub's black cat at night):
// the tab gets hune-dark-icon, and folders.css lays the same light plate
// under its icon as the new tab's shortcuts (--icon-plate). The icon is
// read once per address, on a 16 px canvas. #159: a dark disc with a light
// glyph (vercel.com) is dark on average but readable on its own, so it gets
// no plate: only an icon with next to no light pixels does.

/** Mean lightness (0 to 1) of the visible pixels of RGBA data; null if none. */
export function iconLightness(data: ArrayLike<number>): number | null {
  let sum = 0;
  let weight = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.2) continue;
    const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) /
      255;
    sum += l * a;
    weight += a;
  }
  return weight ? sum / weight : null;
}

/** Below this, an icon is too dark for the night sidebar. */
export const DARK_ICON = 0.22;

/** A pixel at least this light counts as a light glyph. */
export const LIGHT_PIXEL = 0.5;

/** An icon with a larger share of light pixels reads on its own. */
export const LIGHT_SHARE = 0.06;

/** Share (0 to 1) of the visible pixels of RGBA data that are light. */
export function iconLightShare(data: ArrayLike<number>): number {
  let light = 0;
  let weight = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.2) continue;
    const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) /
      255;
    if (l >= LIGHT_PIXEL) light += a;
    weight += a;
  }
  return weight ? light / weight : 0;
}

/** True when RGBA data is too dark for the night sidebar and has no light glyph. */
export function darkIcon(data: ArrayLike<number>): boolean {
  const l = iconLightness(data);
  return l !== null && l < DARK_ICON && iconLightShare(data) < LIGHT_SHARE;
}

/** Above this, an icon is too light for the day lists. */
export const LIGHT_ICON = 0.8;

/**
 * True when RGBA data is too light for a day surface and has next to no
 * darker pixels to read it by.
 */
export function lightIcon(data: ArrayLike<number>): boolean {
  const l = iconLightness(data);
  return l !== null && l > LIGHT_ICON &&
    iconLightShare(data) > 1 - LIGHT_SHARE;
}

const ATTR = "hune-dark-icon";

type Tab = XULElement & { image?: string };

/** Starts marking dark favicons; returns the function that stops it. */
export function darkIcons(doc: Document, strip: EventTarget): () => void {
  const seen = new Map<string, boolean>();
  const check = (tab: Tab) => {
    const src = tab.image || tab.getAttribute("image") || "";
    if (!src) return tab.removeAttribute(ATTR);
    const known = seen.get(src);
    if (known !== undefined) return tab.toggleAttribute(ATTR, known);
    const img = new (doc.defaultView as unknown as typeof globalThis).Image(
      16,
      16,
    );
    img.onload = () => {
      try {
        const canvas = doc.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "canvas",
        ) as HTMLCanvasElement;
        canvas.width = canvas.height = 16;
        const ctx = canvas.getContext("2d", {
          willReadFrequently: true,
        }) as unknown as CanvasRenderingContext2D | null;
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const dark = darkIcon(ctx.getImageData(0, 0, 16, 16).data);
        seen.set(src, dark);
        if ((tab.image || tab.getAttribute("image")) === src) {
          tab.toggleAttribute(ATTR, dark);
        }
      } catch {
        // A cross-origin or broken icon: left as it is.
      }
    };
    img.src = src;
  };
  const onChange = (e: Event) => check(e.target as Tab);
  strip.addEventListener("TabAttrModified", onChange);
  for (const tab of doc.querySelectorAll(".tabbrowser-tab")) check(tab as Tab);
  return () => {
    strip.removeEventListener("TabAttrModified", onChange);
    for (const tab of doc.querySelectorAll(`[${ATTR}]`)) {
      tab.removeAttribute(ATTR);
    }
  };
}
