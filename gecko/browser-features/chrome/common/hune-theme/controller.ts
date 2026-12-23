/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import type { HuneTheme, HuneThemeMode } from "./types.ts";

/** Reads a pref value as a theme mode; anything unknown means "system". */
export function parseMode(value: unknown): HuneThemeMode {
  return value === "day" || value === "night" ? value : "system";
}

/** The theme to draw for a mode and the system's colour scheme. */
export function resolveTheme(
  mode: HuneThemeMode,
  systemDark: boolean,
): HuneTheme {
  if (mode === "system") return systemDark ? "night" : "day";
  return mode;
}

/** Web pages follow Hune's day and night (Settings > Appearance, RC6 G1). */
export const SITES_FOLLOW_PREF = "hune.theme.sitesFollow";

/**
 * The colour scheme web pages get (browser.theme.content-theme: 0 dark,
 * 1 light, 2 the system's): Hune's manual day or night when sites follow
 * it, the system's otherwise and on "system" (which is the same thing).
 */
export function sitesScheme(mode: unknown, follow: boolean): 0 | 1 | 2 {
  if (!follow) return 2;
  const m = parseMode(mode);
  return m === "night" ? 0 : m === "day" ? 1 : 2;
}

/** Next mode for the manual switch: system → day → night → system. */
export function nextMode(mode: HuneThemeMode): HuneThemeMode {
  return mode === "system" ? "day" : mode === "day" ? "night" : "system";
}

/** Whether a key event is the compact mode shortcut (Ctrl+B). */
export function isCompactShortcut(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey &&
    e.key.toLowerCase() === "b";
}

/** Start of the local day containing `time`. */
function dayStart(time: number): number {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Group headings for a list of tab access times, in list order: "Today" on
 * the first tab used today, "Earlier" on the first older tab that follows a
 * today group (or starts the list), empty string elsewhere.
 */
export function dayGroups(times: number[], now: number): string[] {
  const today = dayStart(now);
  let previous = "";
  return times.map((time) => {
    const group = time >= today ? "Today" : "Earlier";
    const heading = group === previous ? "" : group;
    previous = group;
    return heading;
  });
}

/**
 * Which tabs fold under "Earlier": tabs last used before today that are
 * asleep, not in a folder and not the tab in use. A folder keeps its own
 * tabs; a tab that wakes up comes back to the list.
 */
export function earlierSleepers(
  tabs: {
    time: number;
    asleep: boolean;
    inFolder: boolean;
    selected: boolean;
  }[],
  now: number,
): boolean[] {
  const today = dayStart(now);
  return tabs.map((t) =>
    t.time < today && t.asleep && !t.inFolder && !t.selected
  );
}

/** Whether a key event is the command palette shortcut (Ctrl+K). */
export function isPaletteShortcut(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey &&
    e.key.toLowerCase() === "k";
}

/** The compact mode's kind; anything unknown is the full one. */
export function parseCompactMode(value: unknown): "full" | "top" | "left" {
  return value === "top" || value === "left" ? value : "full";
}

/** Default length, in ms, of the layout motion (hune.ui.animationMs). */
export const ANIMATION_DEFAULT_MS = 240;

/** The lengths offered: instant, fast, default, soft. */
export const ANIMATION_STEPS = [0, 160, 240, 320];

/**
 * The motion's length in ms, one of ANIMATION_STEPS (the nearest one, the
 * shorter on a tie); anything that is not a number is the default.
 */
export function parseAnimationMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return ANIMATION_DEFAULT_MS;
  }
  return ANIMATION_STEPS.reduce((best, step) =>
    Math.abs(step - value) < Math.abs(best - value) ? step : best
  );
}

/**
 * The compact choices of the layout menu: the full sidebar, the sidebar
 * with icons only (Firefox's collapsed launcher, also the top-left
 * button), the sidebar hidden, the sidebar and the top bar hidden.
 */
export type CompactChoice = "off" | "icons" | "sidebar" | "all";

/** The layout menu's choice for the compact prefs and the sidebar's width. */
export function compactChoice(
  enabled: boolean,
  mode: unknown,
  iconsOnly = false,
): CompactChoice {
  if (!enabled) return iconsOnly ? "icons" : "off";
  return parseCompactMode(mode) === "left" ? "sidebar" : "all";
}

/**
 * The compact prefs for a layout menu choice, and whether the sidebar
 * shows icons only (null: left as it is). "off" and "icons" keep the
 * mode; Ctrl+B walks its own cycle (nextCompactStep).
 */
export function compactPrefs(
  choice: CompactChoice,
  mode: unknown,
): {
  enabled: boolean;
  mode: "full" | "top" | "left";
  iconsOnly: boolean | null;
} {
  if (choice === "off" || choice === "icons") {
    return {
      enabled: false,
      mode: parseCompactMode(mode),
      iconsOnly: choice === "icons",
    };
  }
  return {
    enabled: true,
    mode: choice === "sidebar" ? "left" : "full",
    iconsOnly: null,
  };
}

/**
 * Ctrl+B walks one cycle (RC6, B14): everything shown, then the sidebar
 * hidden, then the sidebar and the top bar hidden, then everything shown
 * again. A compact mode set from the menu that hides only the top bar goes
 * back to everything shown. Off keeps the full mode, so the menu reads
 * "off" and the next press starts the cycle again.
 */
export function nextCompactStep(
  enabled: boolean,
  mode: unknown,
): { enabled: boolean; mode: "full" | "top" | "left" } {
  if (!enabled) return { enabled: true, mode: "left" };
  if (parseCompactMode(mode) === "left") return { enabled: true, mode: "full" };
  return { enabled: false, mode: "full" };
}

/** The sidebar's widths in the layout, icons only and full, as measured. */
export type SidebarWidths = { icons?: number; full?: number };

/**
 * The width the sidebar hidden by compact mode peeks at: the one it last had
 * in the layout in its present state, icons only or full. Opening or closing
 * the icons-only list while the sidebar is hidden must not leave it the other
 * state's width (a 48 px card holding the full list, autotest monkey, RC6).
 * Null when that state was never measured: the stylesheet's default applies.
 */
export function peekWidth(
  widths: SidebarWidths,
  iconsOnly: boolean,
): number | null {
  return (iconsOnly ? widths.icons : widths.full) || null;
}

/** Width in px of the zone at the window's edge that reveals a hidden bar. */
export const EDGE_ZONE_PX = 24;

/** Height in px of the zone along the top edge that reveals the top bar. */
export const EDGE_TOP_PX = 16;

/**
 * How long the pointer rests in that zone before the bar comes, in ms. UX
 * 04-3: long enough that a pointer passing to another screen or the task bar
 * does not open it (30 did); CA-20 measures 80 at most with the timer's
 * own delay, so 60.
 */
export const EDGE_DWELL_MS = 60;

/** How long a revealed bar stays after the pointer leaves it, in ms. */
export const PEEK_LINGER_MS = 450;

/** Which bars compact mode hides: the sidebar, the top bar, or both. */
export function hiddenBars(
  enabled: boolean,
  mode: unknown,
): { sidebar: boolean; topbar: boolean } {
  if (!enabled) return { sidebar: false, topbar: false };
  const m = parseCompactMode(mode);
  return { sidebar: m !== "top", topbar: m !== "left" };
}

/** What the tab menu knows when it opens (tab-menu.ts reads it). */
export interface TabMenuState {
  /** Spaces of the window (0 when spaces are off). */
  spaces: number;
  /** Tabs shown in the list (the current space's). */
  tabs: number;
  /** Closed tabs "Reopen" can bring back. */
  closedTabs: number;
  /** Other tabs on the same address as the one the menu is for. */
  duplicates: number;
}

/** Tab menu items that need another space to mean anything. */
export const SPACE_ITEMS = ["context_MoveTabToOtherWorkspace"];

/** Tab menu items that need a second tab in the list. */
export const MULTI_TAB_ITEMS = [
  "context_closeTabOptions",
  "context_moveTabOptions",
  "context_moveTabToSplitView",
  "context_selectAllTabs",
];

/** "Reopen closed tab" and "Close duplicate tabs". */
export const REOPEN_ITEM = "context_undoCloseTab";
export const DUPLICATES_ITEM = "context_closeDuplicateTabs";

/**
 * The tab menu items that do not apply (#57, CA-23): space entries with a
 * single space, what needs two tabs with a single tab, and "reopen" or
 * "close duplicates" when there is nothing to reopen or close.
 */
export function tabMenuHidden(state: TabMenuState): string[] {
  return [
    ...(state.spaces < 2 ? SPACE_ITEMS : []),
    ...(state.tabs < 2 ? MULTI_TAB_ITEMS : []),
    ...(state.closedTabs < 1 ? [REOPEN_ITEM] : []),
    ...(state.duplicates < 1 ? [DUPLICATES_ITEM] : []),
  ];
}

// Hune's own entries (hune-tabs/menus.ts, same ids: sidebar_test.ts checks).
const TAB_ITEM_COPY = "hune-tab-copy-link";
const TAB_ITEM_NEW = "hune-folder-tab-new";
const TAB_ITEM_MOVE = "hune-folder-tab-move";
const TAB_ITEM_OUT = "hune-folder-tab-out";
const TAB_ITEM_DELETE = "hune-folder-tab-delete";
const TAB_ITEM_SLEEP = "hune-tab-sleep";
const TAB_ITEM_AWAKE = "hune-tab-never-sleep";

/**
 * The tab menu in four groups (#104): the everyday actions, where the tab
 * goes, sleep, then close. Several ids at one place are the same entry for
 * one tab and for several, or only for the tabs it fits (Firefox shows one).
 * Whatever the groups do not name stays after them, hidden by default
 * (hune.menus.hidden, Settings > Menus).
 */
export const TAB_MENU_GROUPS: readonly (readonly string[])[] = [
  [
    "context_reloadTab",
    "context_reloadSelectedTabs",
    "context_toggleMuteTab",
    "context_toggleMuteSelectedTabs",
    "context_playTab",
    "context_playSelectedTabs",
    "context_duplicateTab",
    "context_duplicateTabs",
    TAB_ITEM_COPY,
  ],
  [
    "context_pinTab",
    "context_unpinTab",
    "context_pinSelectedTabs",
    "context_unpinSelectedTabs",
    TAB_ITEM_NEW,
    TAB_ITEM_MOVE,
    TAB_ITEM_OUT,
    "context_MoveTabToOtherWorkspace",
    "context_moveTabToSplitView",
    "context_separateSplitView",
    "context_reverseSplitView",
  ],
  [TAB_ITEM_SLEEP, TAB_ITEM_AWAKE, "hune-earlier-fold-item"],
  [
    "context_closeTab",
    TAB_ITEM_DELETE,
    "context_closeTabOptions",
    "context_undoCloseTab",
  ],
];

/** The id of the line between group `n` and the one before it. */
export const TAB_SEPARATOR_PREFIX = "hune-tab-sep-";

/** The keys the menu shows next to an entry (Firefox's own key elements). */
export const TAB_MENU_KEYS: Readonly<Record<string, string>> = {
  context_reloadTab: "key_reload",
  context_reloadSelectedTabs: "key_reload",
  context_toggleMuteTab: "key_toggleMute",
  context_toggleMuteSelectedTabs: "key_toggleMute",
  context_closeTab: "key_close",
  context_undoCloseTab: "key_undoCloseTab",
};

/**
 * The ids the tab menu starts with, top to bottom, out of those it holds:
 * each group's entries in order, a separator id between two groups that
 * have any.
 */
export function tabMenuOrder(present: Iterable<string>): string[] {
  const have = new Set(present);
  const out: string[] = [];
  TAB_MENU_GROUPS.forEach((group, i) => {
    const ids = group.filter((id) => have.has(id));
    if (!ids.length) return;
    if (out.length) out.push(`${TAB_SEPARATOR_PREFIX}${i}`);
    out.push(...ids);
  });
  return out;
}

/** The page menu's "More" entry (content-menu.ts, #104). */
export const CONTENT_MORE_ID = "hune-content-more";

/**
 * What the page and link menus keep one level down, under "More" on a link
 * and "More tools" elsewhere: the rare actions (split view, preview, the
 * page source, the inspector).
 */
export const CONTENT_MORE_ITEMS: readonly string[] = [
  "context-openlinkinsplitview",
  "context-previewlink",
  "context-viewpartialsource-selection",
  "context-viewsource",
  "context-inspect",
];

/**
 * A link's copy and save entries in the approved order: copy, save, then
 * bookmark. Firefox puts bookmark and save before the copy ones, with the
 * open entries above all of them.
 */
export const LINK_COPY_ORDER: readonly string[] = [
  "context-copyemail",
  "context-copyphone",
  "context-copylink",
  "context-stripOnShareLink",
  "context-savelink",
  "context-bookmarklink",
];

/** The keys the page menu shows next to an entry (Firefox's own key elements). */
export const CONTENT_MENU_KEYS: Readonly<Record<string, string>> = {
  "context-savepage": "key_savePage",
  "context-selectall": "key_selectAll",
  "context-take-screenshot": "key_screenshot",
  "context-viewsource": "key_viewSource",
};

/** "More" under a link, "More tools" under the page. */
export function contentMoreLabel(onLink: boolean): "More" | "More tools" {
  return onLink ? "More" : "More tools";
}

/** Whether "More" has anything to open: one entry Firefox shows and the user did not hide. */
export function contentMoreVisible(
  entries: readonly { id: string; hidden: boolean }[],
  userHidden: ReadonlySet<string>,
): boolean {
  return entries.some((e) => !e.hidden && !userHidden.has(e.id));
}

/** Where the address field sits: on top (default) or at the sidebar's head. */
export function parseUrlbarPosition(value: unknown): "top" | "sidebar" {
  return value === "sidebar" ? "sidebar" : "top";
}

/** The top bar's mode, used only while the address is in the sidebar. */
export function parseTopbarMode(
  value: unknown,
): "normal" | "reduced" | "hidden" {
  return value === "reduced" || value === "hidden" ? value : "normal";
}

/** The search button that stands for the address field when it is away. */
export const SEARCH_BUTTON_ID = "hune-sidebar-search";

/** How the sidebar shows: full, icons only, or hidden by compact mode. */
export type SidebarShape = "full" | "icons" | "hidden";

/**
 * Where things go with the address in the sidebar (UX page 15, Thomas,
 * 2026-12-22). Back, forward and reload never leave the top bar. The field
 * is the sidebar's first row; the bookmarks rise into the top bar's row, so
 * there is one row on top. With the sidebar icons only or hidden the field
 * is away: a search button stands for it, first in the icons column, or in
 * the top bar after the navigation; it opens the centred field (Ctrl+L
 * too). With the address on top nothing moves.
 */
export function sidebarHead(
  position: unknown,
  shape: SidebarShape = "full",
): {
  buttons: string[];
  urlbar: boolean;
  search: "column" | "bar" | null;
  marks: boolean;
} {
  if (parseUrlbarPosition(position) !== "sidebar") {
    return { buttons: [], urlbar: false, search: null, marks: false };
  }
  const search = shape === "icons"
    ? "column"
    : shape === "hidden"
    ? "bar"
    : null;
  return {
    buttons: search === "column" ? [SEARCH_BUTTON_ID] : [],
    urlbar: true,
    search,
    marks: true,
  };
}

/**
 * Firefox's Ctrl+1 to Ctrl+8 and Ctrl+9 keys, which go to spaces in Hune:
 * the space number each one stands for.
 */
export const SPACE_NUMBER_KEYS: Record<string, number> = {
  key_selectTab1: 1,
  key_selectTab2: 2,
  key_selectTab3: 3,
  key_selectTab4: 4,
  key_selectTab5: 5,
  key_selectTab6: 6,
  key_selectTab7: 7,
  key_selectTab8: 8,
  key_selectLastTab: 9,
};

/**
 * The space a Ctrl+digit key goes to, as an index in the space list, or -1
 * when there is no such space or only one space: the key then keeps
 * Firefox's meaning (that tab).
 */
export function spaceIndexForKey(keyId: string, count: number): number {
  const n = SPACE_NUMBER_KEYS[keyId];
  return n && count > 1 && n <= count ? n - 1 : -1;
}

/** Length of the layout motion in ms: 0, 160, 240 (default) or 320. */
export const ANIMATION_MS_PREF = "hune.ui.animationMs";

/** "auto" (follow Windows), "on" or "off": Settings > Appearance. */
export const REDUCE_TRANSPARENCY_PREF = "hune.ui.reduceTransparency";
/** Set on the root while blur, the see-through frame and wide shadows are off. */
export const REDUCE_TRANSPARENCY_ATTR = "hune-reduce-transparency";

/**
 * Whether the window drops its costly see-through effects: "on" and "off"
 * are the user's choice; "auto" (and anything unknown) follows the system,
 * which says so when Windows' "Transparency effects" is off.
 */
export function reducesTransparency(
  setting: unknown,
  systemReduces: boolean,
): boolean {
  if (setting === "on") return true;
  if (setting === "off") return false;
  return systemReduces;
}

/** The shortcut shown for the space at `index` (Ctrl+1 to Ctrl+9). */
export function spaceShortcut(index: number, mac = false): string {
  return index >= 0 && index < 9 ? `${mac ? "⌘" : "Ctrl+"}${index + 1}` : "";
}

// Icons only that a window resize caused (narrow.ts, RC6 B15).

/** A collapse this long after the last resize event is the resize's doing. */
export const RESIZE_WINDOW_MS = 800;
/** How much wider than at the collapse the window must be to expand again. */
export const EXPAND_MARGIN_PX = 40;

/**
 * Whether an automatic collapse is undone at `width`: only one that came
 * from a resize, and once the window is clearly wider than it was then.
 */
export function shouldExpandAgain(
  collapsedAt: number | null,
  width: number,
): boolean {
  return collapsedAt !== null && width >= collapsedAt + EXPAND_MARGIN_PX;
}

/**
 * Under this window width the full sidebar folds to icons only by itself
 * (RC13, B4; narrow.ts).
 */
export const NARROW_WINDOW_PX = 720;

/** Whether the window is too narrow for the full sidebar. */
export function tooNarrow(width: number): boolean {
  return width > 0 && width < NARROW_WINDOW_PX;
}

/** Whether a collapse at `now` follows a resize that ended at `lastResize`. */
export function collapseFromResize(lastResize: number, now: number): boolean {
  return lastResize > 0 && now - lastResize <= RESIZE_WINDOW_MS;
}

/**
 * The narrow-window rule's memory, for one window (RC15, narrow.ts).
 * `expandAt`: icons only was put on by the window (the rule, or a collapse
 * that came with a resize), not by the user; the full sidebar comes back
 * once the window is that wide. `keepFull`: the user brought the full
 * sidebar back while the window was narrow; the rule leaves it until the
 * window has been wide again.
 */
export interface NarrowState {
  expandAt: number | null;
  keepFull: boolean;
}

export const NARROW_START: NarrowState = { expandAt: null, keepFull: false };

/** The width at which the narrow rule lets go: past it plus a margin. */
export const NARROW_RELEASE_PX = NARROW_WINDOW_PX + EXPAND_MARGIN_PX;

/** What the window does after a resize to `width`. */
export function narrowOnResize(
  s: NarrowState,
  width: number,
  iconsOnly: boolean,
  compactHides: boolean,
): { state: NarrowState; act: "collapse" | "expand" | null } {
  if (s.expandAt !== null && width >= s.expandAt) {
    return { state: NARROW_START, act: iconsOnly ? "expand" : null };
  }
  const keepFull = s.keepFull && width < NARROW_RELEASE_PX;
  if (
    tooNarrow(width) && !iconsOnly && !compactHides && !keepFull &&
    s.expandAt === null
  ) {
    return {
      state: {
        expandAt: Math.max(NARROW_WINDOW_PX, width) + EXPAND_MARGIN_PX,
        keepFull: false,
      },
      act: "collapse",
    };
  }
  return { state: { ...s, keepFull }, act: null };
}

/**
 * The state after the sidebar switched by something else than the rule:
 * the user (button, Ctrl+B, the layout menu, a drag) or Firefox collapsing
 * it as the window is resized (`fromResize`, RC6 B15).
 */
export function narrowOnSwitch(
  s: NarrowState,
  iconsOnly: boolean,
  width: number,
  fromResize: boolean,
): NarrowState {
  if (iconsOnly) {
    if (!fromResize) return NARROW_START;
    return s.expandAt === null
      ? { expandAt: width + EXPAND_MARGIN_PX, keepFull: false }
      : s;
  }
  return { expandAt: null, keepFull: tooNarrow(width) };
}

// Dragging the sidebar's edge (RC15, sidebar-drag.ts).

/**
 * The full sidebar's least width: under it the rows' words would be cut.
 * A drag narrower folds the sidebar to icons only (Firefox's own threshold,
 * 100 px, let rows clip).
 */
export const SIDEBAR_MIN_PX = 140;

/** How far the icons-only edge is pulled before the full sidebar comes. */
export const ICONS_PULL_PX = 32;

/**
 * The sidebar's width the pointer asks for, from the sidebar's start edge
 * (its left, or its right when it stands on the window's right).
 */
export function dragWidth(
  box: { left: number; right: number },
  x: number,
  onRight: boolean,
): number {
  return Math.round(onRight ? box.right - x : x - box.left);
}

/**
 * What a drag of the full sidebar's edge does while the button is still
 * down (RC16, Thomas: icons only came only on release, so nothing showed it
 * was coming). Under SIDEBAR_MIN_PX the sidebar folds at once; folded, it
 * opens again only ICONS_PULL_PX past that width, so it never flickers at
 * the boundary.
 */
export function liveDragSwitch(
  iconsOnly: boolean,
  width: number,
): "icons" | "full" | null {
  if (!iconsOnly) return width < SIDEBAR_MIN_PX ? "icons" : null;
  return width >= SIDEBAR_MIN_PX + ICONS_PULL_PX ? "full" : null;
}

/** Whether a pull on the icons-only edge brings the full sidebar. */
export function iconsPullOpens(width: number, iconsWidth: number): boolean {
  return width >= iconsWidth + ICONS_PULL_PX;
}
