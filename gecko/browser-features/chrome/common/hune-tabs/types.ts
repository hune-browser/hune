/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** Off: folding a tab folder leaves its tabs loaded, as in Firefox. */
export const FOLDER_SLEEP_PREF = "hune.tabs.folderSleep";

/** Seconds a folded folder waits before its tabs go to sleep (0: at once). */
export const FOLDER_SLEEP_DELAY_PREF = "hune.tabs.folderSleepDelay";

/** Off: a new folder starts with no icon. */
export const FOLDER_ICON_PREF = "hune.tabs.folderIcon";

/** RC5's kept folders (kept.ts), opened once by RC6 then emptied. */
export const KEPT_PREF = "hune.tabs.kept";

/** Each folder's colour and icon, JSON keyed by the tab group id (looks.ts). */
export const FOLDERS_PREF = "hune.tabs.folders";

/** The parts of a tab the folder rule looks at. */
export type TabLike = {
  selected?: boolean;
  pinned?: boolean;
  hasAttribute(name: string): boolean;
  linkedBrowser?: unknown;
  /** Its folder, which may be marked "Never sleep" (awake.ts). */
  group?: { hasAttribute(name: string): boolean } | null;
};
