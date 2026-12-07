/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export const ACTOR_NAME = "HuneZoom";
export const ACTOR_PARENT = "resource://hune-actors/HuneZoomParent.sys.mjs";
export const ACTOR_CHILD = "resource://hune-actors/HuneZoomChild.sys.mjs";
/** Sent by the actor parent to the window: { scale, browser }. */
export const SCALE_EVENT = "HuneZoomScale";
/** The level in the address field, shown only while the page is zoomed. */
export const INDICATOR_ID = "hune-zoom-indicator";
/** The page context menu entry. */
export const MENU_ITEM_ID = "hune-context-zoom";

/** The label of a zoom factor: 1.1 is "110 %". */
export function zoomLabel(zoom: number): string {
  return `${Math.round(zoom * 100)} %`;
}

/**
 * What the address field shows for a page: its pinch zoom (Ctrl+wheel, a
 * touchpad pinch) times its text zoom (Ctrl +/-), or nothing at 100 %.
 */
export function indicatorLabel(visual: number, full: number): string | null {
  const v = Number.isFinite(visual) && visual > 0 ? visual : 1;
  const f = Number.isFinite(full) && full > 0 ? full : 1;
  const total = v * f;
  return Math.abs(total - 1) < 0.005 ? null : zoomLabel(total);
}
