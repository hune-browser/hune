/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** Set on the window's root while the launcher is open. */
export const LAUNCHER_ATTR = "hune-launcher";
/** Off: Ctrl+T opens a plain new tab, as the "+" button does. */
export const LAUNCHER_PREF = "hune.launcher.enabled";
export const BACKDROP_ID = "hune-launcher-backdrop";
export const HINT_ID = "hune-launcher-hint";
/** The launcher's value when Ctrl+L opened it: a pick loads in this tab. */
export const HERE = "here";
/** Set by hune-theme/layout.ts while the address field is away (UX page 15). */
export const FIELD_AWAY_ATTR = "hune-field-away";

/** The parts of a key event the shortcut looks at. */
export type KeyLike = {
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
};

/** How many recent links the empty launcher lists (the new tab's own is 5). */
export const MAX_LINKS = 8;

/** A row of Firefox's top sites, as the address bar reads it. */
export interface LauncherLink {
  url: string;
  title?: string;
  hostname?: string;
}
