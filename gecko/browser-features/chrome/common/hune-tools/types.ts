/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** The one button at the right end of the address field (#108). */
export const BUTTON_ID = "hune-site-tools-button";
/** The panel it opens. */
export const PANEL_ID = "hune-site-tools-panel";
/** The panel's ⋯ menu. */
export const MORE_ID = "hune-site-tools-more";
/** The right-click menu of an extension in the grid. */
export const EXT_MENU_ID = "hune-site-tools-ext-menu";
/** Asks hune-copy to copy the page's address and show its note. */
export const COPY_EVENT = "HuneCopyAddress";
/** Extensions per row of the grid. */
export const GRID_COLUMNS = 4;
/** Cells of the grid at most: two rows (13-3). */
export const GRID_MAX = 8;

/**
 * How many extensions the grid shows, and how many the last cell sums up
 * ("+5"): all of them up to two rows, else one cell less than two rows.
 */
export function gridSplit(
  count: number,
  max = GRID_MAX,
): { shown: number; more: number } {
  if (count <= max) return { shown: count, more: 0 };
  return { shown: max - 1, more: count - (max - 1) };
}

/** The four quick actions, in their order. */
export const TILES = ["link", "screenshot", "eyedropper", "bookmark"] as const;
export type Tile = typeof TILES[number];

/** One origin of Gecko's content blocking log: [state, blocked, count]. */
export type LogEntry = [number, boolean, ...unknown[]];

/**
 * The trackers blocked on the page: the origins of the content blocking log
 * (`browser.getContentBlockingLog()`) with at least one blocked entry of a
 * tracker kind (`mask`, nsIWebProgressListener's STATE_BLOCKED_* and
 * STATE_COOKIES_BLOCKED_* tracker flags). Read at the source, not from
 * Firefox's site panel, which only counts when it is open.
 */
export function blockedTrackers(
  log: Record<string, LogEntry[]> | null | undefined,
  mask: number,
): number {
  let n = 0;
  for (const entries of Object.values(log ?? {})) {
    if (
      Array.isArray(entries) &&
      entries.some((e) => Array.isArray(e) && e[1] === true && (e[0] & mask))
    ) n++;
  }
  return n;
}

/** How a permission row is set. */
export type Control = "toggle" | "choice" | "state";

/**
 * A permission that can be allowed or blocked gets a switch; one with more
 * than two states besides "ask" (autoplay: allow, block audio, block all)
 * gets a menu; one that can only be one way (screen sharing, audio output,
 * protocols) shows its state alone, with its × to forget it.
 */
export function controlFor(
  available: number[],
  allow: number,
  block: number,
  ask: number[],
): Control {
  const set = available.filter((s) => !ask.includes(s));
  if (set.length > 2) return "choice";
  if (set.includes(allow) && set.includes(block)) return "toggle";
  return "state";
}

/** The state a switch writes: allowed when it is turned on. */
export function switched(on: boolean, allow: number, block: number): number {
  return on ? allow : block;
}

/**
 * Cookies are a permission too (`cookie`), but always listed: allowed
 * unless the site is blocked, or everything is (cookieBehavior 2) and the
 * site has no exception.
 */
export function cookiesAllowed(
  state: number,
  allStateValues: { allow: number; session: number; block: number },
  blockAll: boolean,
): boolean {
  if (state === allStateValues.block) return false;
  if (state === allStateValues.allow || state === allStateValues.session) {
    return true;
  }
  return !blockAll;
}

/** The next index in a grid of `count` cells for an arrow key, or null. */
export function moveIndex(
  key: string,
  index: number,
  count: number,
  columns: number,
  rtl = false,
): number | null {
  if (count <= 0) return null;
  const right = rtl ? -1 : 1;
  let next = index;
  if (key === "ArrowRight") next += right;
  else if (key === "ArrowLeft") next -= right;
  else if (key === "ArrowDown") next += columns;
  else if (key === "ArrowUp") next -= columns;
  else if (key === "Home") next = 0;
  else if (key === "End") next = count - 1;
  else return null;
  if (next < 0 || next >= count) return index;
  return next;
}

/** A short, readable host for the panel's foot: "www." dropped. */
export function footHost(host: string): string {
  return host.replace(/^www\./, "");
}

/** Pages the panel's site part speaks about: web pages only. */
export function isWebPage(scheme: string): boolean {
  return scheme === "http" || scheme === "https";
}
