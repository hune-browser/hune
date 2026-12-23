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

/** A window zoom put on its tenth when it is that tenth give or take rounding. */
function snapFull(zoom: number): number {
  const tenth = Math.round(zoom * 10) / 10;
  return Math.abs(zoom - tenth) < 0.025 ? tenth : zoom;
}

/** The default zoom of Settings (a factor), 1 when it is not a usable one. */
export function defaultZoom(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * What the address field shows for a page: its pinch zoom (Ctrl+wheel, a
 * touchpad pinch) times its text zoom (Ctrl +/-), or nothing while the page
 * sits at the default zoom of Settings (`base`, 100 % unless the user chose
 * another): that level is the page's normal state, not a zoom (#226).
 */
export function indicatorLabel(
  visual: number,
  full: number,
  base = 1,
): string | null {
  const v =
    Number.isFinite(visual) && visual > 0 && Math.abs(visual - 1) >= 0.005
      ? visual
      : 1;
  const raw = Number.isFinite(full) && full > 0 ? full : 1;
  // The window's zoom on its tenth, as the page steps it (normalFull in
  // hune/chrome/actors/HuneZoomMath.sys.mjs): 0.899 shows 90 %, not 89 %.
  const total = v * snapFull(raw);
  return Math.abs(total - snapFull(defaultZoom(base))) < 0.005
    ? null
    : zoomLabel(total);
}

/** How long after a zoom key or a navigation a change still counts, in ms. */
export const GESTURE_MS = 400;

/**
 * Whether a new level gets a message near the page (UX 09-5): only a level
 * that changed, and only when the user made the change (Ctrl +/-, a wheel
 * or a pinch), not when a page or a tab restores its own.
 */
export function announcesZoom(
  previous: string | null,
  next: string | null,
  byUser: boolean,
): boolean {
  return next !== null && next !== previous && byUser;
}
