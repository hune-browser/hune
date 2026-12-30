/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** The tab icon's size in css px ("16px is hardcoded for .tab-icon-image in tabs.css"). */
export const FAVICON_CSS_PX = 16;

/**
 * The tab icon's box at a device pixel ratio, in css px: Tabbrowser
 * rasterizes an SVG favicon at `floor(16 x dpr)` device px
 * (`#getMozRemoteImageURLForSvg`), so a box of exactly that size is drawn
 * 1:1, where 16 css px at a fractional scale was stretched and blurred.
 * Set as `--hune-favicon`; an unknown ratio is taken as 1.
 */
export function faviconBox(dpr: number): string {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return `${Math.floor(FAVICON_CSS_PX * ratio) / ratio}px`;
}
