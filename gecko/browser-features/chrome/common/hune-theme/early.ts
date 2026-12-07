/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The colour scheme of the window's own chrome, set from hune.theme.mode
// before the first window opens (NoranekoStartup) and again whenever the
// mode changes (index.ts). Firefox paints the window's first frame, and
// saves the Windows start-up skeleton, from browser.theme.toolbar-theme: left
// on "system" it showed night on a dark system while Hune's own theme was day.

import { parseMode } from "./controller.ts";

export const TOOLBAR_THEME_PREF = "browser.theme.toolbar-theme";
export const CONTENT_THEME_PREF = "browser.theme.content-theme";

/** Firefox's value for a mode: 0 dark, 1 light, 2 follow the system. */
export function schemeValue(mode: unknown): 0 | 1 | 2 {
  const m = parseMode(mode);
  return m === "night" ? 0 : m === "day" ? 1 : 2;
}

/** Writes the two prefs when they differ from the mode. */
export function syncChromeScheme(prefs: {
  getStringPref(name: string, fallback: string): string;
  getIntPref(name: string, fallback: number): number;
  setIntPref(name: string, value: number): void;
}): void {
  const want = schemeValue(prefs.getStringPref("hune.theme.mode", "system"));
  for (const name of [TOOLBAR_THEME_PREF, CONTENT_THEME_PREF]) {
    if (prefs.getIntPref(name, 2) !== want) prefs.setIntPref(name, want);
  }
}

/** Hune's frame colours, as the first frame needs them (the same as `--hune-frame` in frame.css). */
export const FIRST_PAINT_DAY = "#F1E4D1";
export const FIRST_PAINT_NIGHT = "#121016";

/**
 * The only paint a browser window gets before the theme feature runs: the
 * frame's colour on the root until `hune-theme` is set. Without it the first
 * frame is Firefox's own (a dark system showed a dark window, then the day
 * theme). Day and night are fixed by the colour scheme prefs, which
 * `syncChromeScheme` has already set; on "system" the media query follows the
 * system.
 */
export function firstPaintCss(): string {
  const root = `:root[windowtype="navigator:browser"]:not([hune-theme])`;
  return `${root}{background-color:${FIRST_PAINT_DAY}!important}` +
    `@media (prefers-color-scheme:dark){${root}{background-color:${FIRST_PAINT_NIGHT}!important}}`;
}

/** Registers that sheet for every browser window, once, before the first one opens. */
export function registerFirstPaint(
  sss: {
    USER_SHEET: number;
    sheetRegistered(uri: unknown, type: number): boolean;
    loadAndRegisterSheet(uri: unknown, type: number): void;
  },
  newURI: (spec: string) => unknown,
): void {
  const uri = newURI(`data:text/css,${encodeURIComponent(firstPaintCss())}`);
  if (!sss.sheetRegistered(uri, sss.USER_SHEET)) {
    sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
  }
}
