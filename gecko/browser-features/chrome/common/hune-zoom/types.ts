/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export const ACTOR_NAME = "HuneZoom";
export const ACTOR_PARENT = "resource://hune-actors/HuneZoomParent.sys.mjs";
export const ACTOR_CHILD = "resource://hune-actors/HuneZoomChild.sys.mjs";
/** Sent by the actor parent to the window: { scale, browser }. */
export const SCALE_EVENT = "HuneZoomScale";
/** The level shown over the page while it is zoomed (click: back to 100 %). */
export const PILL_ID = "hune-zoom-pill";
/** The page context menu entry. */
export const MENU_ITEM_ID = "hune-context-zoom";
/** The page's zoom level, shown while it changes (Ctrl+wheel, Ctrl +/-). */
export const LEVEL_ID = "hune-zoom-level";
/** How long the level stays after the last change. */
export const LEVEL_MS = 1500;
/** A zoom change this soon after a navigation or tab switch is Firefox applying the site's level, not the user. */
export const NAV_QUIET_MS = 1200;

/** The label of a zoom factor: 1.1 is "110 %". */
export function zoomLabel(zoom: number): string {
  return `${Math.round(zoom * 100)} %`;
}
