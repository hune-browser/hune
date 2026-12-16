/* -*- indent-tabs-mode: nil; js-indent-level: 2 -*-
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* -*- indent-tabs-mode: nil; js-indent-level: 2 -*-
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Settings for automatic tab unloading.
 *
 * Firefox already knows which tabs are safe to discard (pinned tabs, tabs
 * playing audio, tabs in a call, private tabs, and so on). This feature only
 * decides *when* to ask Firefox to discard one. Two rules: a tab unused for
 * `minInactiveMinutes` goes to sleep on its own; and when the browser's total
 * memory passes `memoryThresholdMB`, one more tab per check sleeps sooner.
 */
export interface TabAutoUnloadSettings {
  /** Whether automatic unloading is enabled. */
  enabled: boolean;
  /**
   * Above this many megabytes of total browser memory, tabs sleep sooner
   * (an extra rule, not a condition of the delay).
   */
  memoryThresholdMB: number;
  /** A tab unused for this many minutes goes to sleep. */
  minInactiveMinutes: number;
  /**
   * URL patterns whose tabs must never be unloaded. Matching tabs are marked
   * `undiscardable`, so Firefox's own low-memory unloader skips them too.
   */
  excludePatterns: string[];
}

/**
 * Shared state for the per-window feature instances.
 *
 * Every browser window instantiates the chrome component, so this lives in a
 * string pref on the default branch: shared by all windows in the process, but
 * never saved to the user's prefs. `lastRunAt` doubles as the cross-window
 * lock: a window claims it before doing any asynchronous work, and the other
 * windows bail at their own throttle check.
 */
export interface TabAutoUnloadStats {
  /** When the last memory check started, in epoch milliseconds. */
  lastRunAt: number;
  /** When a tab was last unloaded, in epoch milliseconds. */
  lastUnloadAt: number;
  /** How many tabs this feature has unloaded. */
  unloadCount: number;
}

export const TAB_AUTO_UNLOAD_PREF = "hune.tabs.autoUnload";
export const TAB_AUTO_UNLOAD_STATS_PREF = "hune.tabs.autoUnload.stats";

/** Pref written by the old Design page feature. */
export const LEGACY_TAB_SLEEP_EXCLUSION_PREF = "hune.tabs.sleep.exclusion";

export const DEFAULT_SETTINGS: TabAutoUnloadSettings = {
  // The shipped pref (prefs/hune.js "hune.tabs.autoUnload"): the settings
  // page reads the same values as its fallbacks, so an absent or corrupt
  // pref shows what the feature does (#135).
  enabled: true,
  memoryThresholdMB: 1536,
  minInactiveMinutes: 30,
  excludePatterns: [],
};

export const DEFAULT_STATS: TabAutoUnloadStats = {
  lastRunAt: 0,
  lastUnloadAt: 0,
  unloadCount: 0,
};

/** Floors shared with the settings page. */
export const MIN_MEMORY_THRESHOLD_MB = 0;
export const MIN_INACTIVE_MINUTES = 1;

/**
 * The longest delay Settings accepts: its milliseconds must fit the int pref
 * Firefox's unloader reads (a larger value wraps to a negative number there).
 */
export const MAX_INACTIVE_MINUTES = 35_791;

/**
 * Under memory pressure a tab only has to have been unused this long to be a
 * candidate for the memory rule (the delay still sleeps tabs on its own).
 */
export const PRESSURE_MIN_INACTIVE_MS = 60_000;

/** How often each window checks memory. */
export const CHECK_INTERVAL_MS = 30_000;

/** Minimum time between checks across all windows. */
export const MIN_CHECK_INTERVAL_MS = 30_000;

export const BYTES_PER_MB = 1024 * 1024;

/** Firefox's `browser.tabs.min_inactive_duration_before_unload` takes an int. */
export const FIREFOX_UNLOAD_PREF =
  "browser.tabs.min_inactive_duration_before_unload";
export const FIREFOX_UNLOAD_OFF_MS = 2_147_483_647;

/**
 * What Firefox's own low-memory unloader waits before discarding a tab: the
 * same delay as Hune's rule while sleeping is on, and out of reach while it
 * is off. Without this it used its fixed 10 minutes whatever Settings said
 * (#135).
 */
export function firefoxUnloadFloorMs(settings: TabAutoUnloadSettings): number {
  return settings.enabled
    ? Math.min(
      Math.round(settings.minInactiveMinutes * 60_000),
      FIREFOX_UNLOAD_OFF_MS,
    )
    : FIREFOX_UNLOAD_OFF_MS;
}

/** What a sleep pass reads of a tab to know whether it could sleep. */
export interface SleepCandidateTab {
  selected?: boolean;
  undiscardable?: boolean;
  pinned?: boolean;
  lastAccessed?: number;
  linkedBrowser?: { isConnected?: boolean } | null;
}

/**
 * Whether a pass could put any tab to sleep now: a tab that is not the one in
 * front, not pinned, not kept awake, loaded, and unused for at least
 * `floorMs` (pass the memory rule's floor, the shortest wait). A superset of
 * what Firefox's TabUnloader lets a pass discard, so skipping the pass when
 * this is false never leaves a tab awake that would have slept; it skips the
 * memory reading of every process the pass starts with (idle and start pass,
 * docs/light.md).
 */
export function hasSleepCandidate(
  tabs: Iterable<SleepCandidateTab>,
  now: number,
  floorMs: number,
): boolean {
  for (const tab of tabs) {
    if (tab.selected || tab.undiscardable || tab.pinned) continue;
    if (!tab.linkedBrowser?.isConnected) continue;
    const last = tab.lastAccessed;
    if (typeof last === "number" && now - last < floorMs) continue;
    return true;
  }
  return false;
}

/** The part of nsIPrefService the floor needs (a fake in the tests). */
export interface FloorPrefs {
  getDefaultBranch(root: string): {
    getIntPref(name: string, fallback: number): number;
    setIntPref(name: string, value: number): void;
  };
}

/**
 * Puts the floor on the default branch, like the stats: nothing lands in
 * prefs.js and a reset of the pref falls back to the value in effect.
 */
export function writeFirefoxUnloadFloor(
  prefs: FloorPrefs,
  settings: TabAutoUnloadSettings,
): void {
  const branch = prefs.getDefaultBranch("");
  const floor = firefoxUnloadFloorMs(settings);
  if (branch.getIntPref(FIREFOX_UNLOAD_PREF, -1) !== floor) {
    branch.setIntPref(FIREFOX_UNLOAD_PREF, floor);
  }
}
