/* -*- indent-tabs-mode: nil; js-indent-level: 2 -*-
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { onCleanup } from "solid-js";
import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import {
  BYTES_PER_MB,
  CHECK_INTERVAL_MS,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  hasSleepCandidate,
  isNeverSleep,
  LEGACY_TAB_SLEEP_EXCLUSION_PREF,
  MAX_INACTIVE_MINUTES,
  MIN_CHECK_INTERVAL_MS,
  MIN_INACTIVE_MINUTES,
  MIN_MEMORY_THRESHOLD_MB,
  NEVER_SLEEP_EVENT,
  PRESSURE_MIN_INACTIVE_MS,
  TAB_AUTO_UNLOAD_PREF,
  TAB_AUTO_UNLOAD_STATS_PREF,
  type TabAutoUnloadSettings,
  type TabAutoUnloadStats,
} from "./types.ts";

type BrowserTab = XULElement & {
  undiscardable?: boolean;
  selected?: boolean;
  pinned?: boolean;
  group?: { getAttribute(name: string): string | null } | null;
  getAttribute(name: string): string | null;
  pictureinpicture?: boolean;
  soundPlaying?: boolean;
  lastAccessed?: number;
  linkedBrowser?: {
    isConnected?: boolean;
    currentURI?: { spec: string };
    browsingContext?: {
      currentWindowGlobal?: { hasActivePeerConnections?: () => boolean };
    };
  };
};

type ExtendedGBrowser = typeof globalThis.gBrowser & {
  addTabsProgressListener: (listener: object) => void;
  removeTabsProgressListener: (listener: object) => void;
  prepareDiscardBrowser: (tab: BrowserTab) => Promise<void>;
  discardBrowser: (tab: BrowserTab) => boolean;
  getTabForBrowser: (browser: nsIBrowser) => BrowserTab | null;
};

/** One entry returned by TabUnloader.getSortedTabs(). */
interface TabUnloaderInfo {
  tab: BrowserTab;
  gBrowser: ExtendedGBrowser;
}

/** The subset of Firefox's TabUnloader this feature uses. */
interface TabUnloaderApi {
  getSortedTabs(minInactiveMs?: number): Promise<TabUnloaderInfo[]>;
  isDiscardable(tabInfo: TabUnloaderInfo): boolean;
}

const TAB_UNLOADER_URLS = [
  "resource:///modules/TabUnloader.sys.mjs",
  "moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs",
];

/** Returns the value when it is a boolean, otherwise the fallback. */
function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/**
 * Returns a finite number clamped to `min` and `max`, otherwise the fallback.
 */
function readNumber(
  value: unknown,
  fallback: number,
  min: number,
  max = Infinity,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Trims, drops empty entries, and removes duplicates while keeping the order
 * the user entered.
 */
export function normalizeExcludePatterns(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<string>();
  const patterns: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string") {
      continue;
    }
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    patterns.push(trimmed);
  }
  return patterns;
}

/** Normalizes untrusted pref JSON into safe settings. */
export function sanitizeSettings(raw: unknown): TabAutoUnloadSettings {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_SETTINGS, excludePatterns: [] };
  }

  const source = raw as Record<string, unknown>;
  return {
    enabled: readBoolean(source.enabled, DEFAULT_SETTINGS.enabled),
    memoryThresholdMB: readNumber(
      source.memoryThresholdMB,
      DEFAULT_SETTINGS.memoryThresholdMB,
      MIN_MEMORY_THRESHOLD_MB,
    ),
    minInactiveMinutes: readNumber(
      source.minInactiveMinutes,
      DEFAULT_SETTINGS.minInactiveMinutes,
      MIN_INACTIVE_MINUTES,
      MAX_INACTIVE_MINUTES,
    ),
    excludePatterns: normalizeExcludePatterns(source.excludePatterns),
  };
}

/** Normalizes untrusted pref JSON into safe stats. */
export function sanitizeStats(raw: unknown): TabAutoUnloadStats {
  if (typeof raw !== "object" || raw === null) {
    return { ...DEFAULT_STATS };
  }

  const source = raw as Record<string, unknown>;
  return {
    lastRunAt: readNumber(source.lastRunAt, DEFAULT_STATS.lastRunAt, 0),
    lastUnloadAt: readNumber(
      source.lastUnloadAt,
      DEFAULT_STATS.lastUnloadAt,
      0,
    ),
    unloadCount: readNumber(
      source.unloadCount,
      DEFAULT_STATS.unloadCount,
      0,
    ),
  };
}

/**
 * Whether a sleep pass should run now: the feature is on and no other
 * window ran one in the last interval.
 *
 * Pure so the throttle can be tested without a browser window.
 */
export function shouldRunCheck(
  settings: TabAutoUnloadSettings,
  stats: TabAutoUnloadStats,
  now: number,
): boolean {
  if (!settings.enabled) {
    return false;
  }
  const elapsed = now - stats.lastRunAt;
  return !(elapsed >= 0 && elapsed < MIN_CHECK_INTERVAL_MS);
}

/**
 * Whether the browser's memory is over the threshold. An unreadable memory
 * figure (negative) is never pressure: the delay rule still applies.
 */
export function isUnderPressure(
  settings: TabAutoUnloadSettings,
  residentBytes: number,
): boolean {
  return residentBytes >= 0 &&
    residentBytes >= settings.memoryThresholdMB * BYTES_PER_MB;
}

/** The delay after which an unused tab sleeps, in milliseconds. */
export function sleepDelayMs(settings: TabAutoUnloadSettings): number {
  return Math.round(settings.minInactiveMinutes * 60_000);
}

/**
 * How long a tab must have been unused to be a candidate. The delay alone
 * decides; under memory pressure the floor drops to a minute, never lower, so
 * a tab just left is not put to sleep.
 */
export function inactivityFloorMs(
  settings: TabAutoUnloadSettings,
  underPressure: boolean,
): number {
  const delay = sleepDelayMs(settings);
  return underPressure ? Math.min(delay, PRESSURE_MIN_INACTIVE_MS) : delay;
}

/**
 * Whether one unused tab should go to sleep in this pass: always once its
 * delay has passed; under memory pressure also one tab per pass that has
 * been unused for the pressure floor (`pressureSlotFree`).
 */
export function shouldSleepTab(
  settings: TabAutoUnloadSettings,
  inactiveMs: number,
  underPressure: boolean,
  pressureSlotFree: boolean,
): boolean {
  if (inactiveMs >= sleepDelayMs(settings)) {
    return true;
  }
  return underPressure && pressureSlotFree &&
    inactiveMs >= inactivityFloorMs(settings, true);
}

/** Returns the lowercased hostname of a URL, or null for non-URLs. */
function getHostname(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Builds a case-insensitive regexp from a pattern with `*` wildcards. */
function wildcardToRegExp(pattern: string, prefix = ""): RegExp {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*+/g, ".*");
  return new RegExp(`^${prefix}${escaped}$`, "i");
}

/**
 * The matching rules of the retired tab-sleep exclusion feature: an
 * unanchored glob over the whole URL. Migrated patterns keep this meaning so
 * they do not silently stop protecting.
 */
function legacyGlobMatch(url: string, lowerPattern: string): boolean {
  try {
    const escaped = lowerPattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*+/g, ".*");
    return new RegExp(escaped, "i").test(url);
  } catch {
    return url.toLowerCase().includes(lowerPattern);
  }
}

const DOMAIN_PATTERN = /^\*\.[a-z0-9][a-z0-9.-]*$|^[a-z0-9][a-z0-9.-]*$/i;

/**
 * Matches a URL against one exclusion pattern.
 *
 * Supported forms:
 * - `example.com` matches the domain and its subdomains
 * - `*.example.com` matches the domain and its subdomains
 * - `https://example.com/path/*` matches a full URL with `*` wildcards
 *
 * A full URL without `*` is treated as a prefix, so
 * `https://mail.example.com` also matches paths below it. Anything that is
 * not one of these forms (bare `*`, infix wildcards, path fragments) falls
 * back to the legacy tab-sleep matching so migrated exclusions keep
 * protecting the tabs they used to.
 */
export function matchPattern(url: string, pattern: string): boolean {
  const trimmed = pattern.trim();
  if (!trimmed) {
    return false;
  }

  const lowerPattern = trimmed.toLowerCase();
  const hasScheme = lowerPattern.includes("://");
  const hasPath = lowerPattern.includes("/");

  if (hasScheme || hasPath) {
    // Patterns without a scheme still describe a host and path, so match them
    // against the full URL with an optional scheme.
    const prefix = hasScheme ? "" : "(?:[a-z][a-z0-9+.-]*:)?//";
    const regex = wildcardToRegExp(
      lowerPattern.includes("*") ? lowerPattern : `${lowerPattern}*`,
      prefix,
    );
    if (regex.test(url)) {
      return true;
    }
    return legacyGlobMatch(url, lowerPattern);
  }

  if (DOMAIN_PATTERN.test(lowerPattern)) {
    const domain = lowerPattern.startsWith("*.")
      ? lowerPattern.slice(2)
      : lowerPattern;
    const hostname = getHostname(url);
    if (hostname) {
      return hostname === domain || hostname.endsWith(`.${domain}`);
    }

    // Non-URL strings (about:, chrome:, etc.) fall back to a substring match.
    return url.toLowerCase().includes(lowerPattern);
  }

  return legacyGlobMatch(url, lowerPattern);
}

/** Whether any exclusion pattern matches the URL. */
export function shouldExcludeUrl(url: string, patterns: string[]): boolean {
  return patterns.some((pattern) => matchPattern(url, pattern));
}

/**
 * Whether a tab must stay awake: a pinned tab, a tab or folder marked "Never
 * sleep" (#223), or a site on the never-sleep list. Marked undiscardable, so
 * Firefox's own low-memory unloader skips it.
 */
export function shouldKeepAwake(
  url: string | null,
  patterns: string[],
  pinned: boolean,
  marked = false,
): boolean {
  return pinned || marked || (url ? shouldExcludeUrl(url, patterns) : false);
}

export interface LegacyTabSleepExclusionSettings {
  enabled: boolean;
  patterns: string[];
}

/** Reads the old tab sleep exclusion pref JSON, including its enabled flag. */
export function legacySettings(raw: string): LegacyTabSleepExclusionSettings {
  if (!raw) {
    return { enabled: false, patterns: [] };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { enabled: false, patterns: [] };
    }
    const source = parsed as Record<string, unknown>;
    return {
      // The old feature defaulted to enabled, so a missing flag keeps that
      // behavior.
      enabled: readBoolean(source.enabled, true),
      patterns: normalizeExcludePatterns(source.patterns),
    };
  } catch {
    return { enabled: false, patterns: [] };
  }
}

/** Reads the patterns from the old tab sleep exclusion pref JSON. */
export function legacyPatterns(raw: string): string[] {
  return legacySettings(raw).patterns;
}

/**
 * Wraps a migrated legacy rule so matchPattern keeps its original meaning:
 * the old feature matched an unanchored glob over the whole URL, which the
 * bare string no longer expresses once it looks like a domain.
 */
export function migrateLegacyPattern(pattern: string): string {
  return `*${pattern}*`;
}

/** Loads Firefox's TabUnloader from the first URL that resolves. */
function loadTabUnloader(): TabUnloaderApi | null {
  for (const url of TAB_UNLOADER_URLS) {
    try {
      const module = ChromeUtils.importESModule(url) as {
        TabUnloader?: TabUnloaderApi;
      };
      if (module.TabUnloader?.getSortedTabs) {
        return module.TabUnloader;
      }
    } catch {
      // Try the next URL.
    }
  }
  return null;
}

interface EligibilityHelpers {
  webrtcUI?: { browserHasStreams(browser: unknown): boolean };
  privateBrowsing?: { isBrowserPrivate(browser: unknown): boolean };
}

/** Lazily imports the helpers Gecko uses to weigh discard eligibility. */
function loadEligibilityHelpers(): EligibilityHelpers {
  const helpers: EligibilityHelpers = {};
  try {
    helpers.webrtcUI = (
      ChromeUtils.importESModule("resource:///modules/webrtcUI.sys.mjs") as {
        webrtcUI?: EligibilityHelpers["webrtcUI"];
      }
    ).webrtcUI;
  } catch {
    // WebRTC stream detection is best-effort.
  }
  try {
    helpers.privateBrowsing = (
      ChromeUtils.importESModule(
        "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
      ) as { PrivateBrowsingUtils?: EligibilityHelpers["privateBrowsing"] }
    ).PrivateBrowsingUtils;
  } catch {
    // Private-browsing detection is best-effort.
  }
  return helpers;
}

/**
 * Re-checks the conditions Gecko's TabUnloader weighs as NEVER_DISCARD,
 * read live off the tab.
 *
 * getSortedTabs captures each tab's weight when it runs, and it yields
 * again while collecting process memory, so by the time discardBrowser
 * runs the snapshot may no longer describe the tab. This reads the same
 * conditions directly at discard time.
 */
function isTabStillDiscardable(
  tab: BrowserTab,
  minInactiveMs: number,
  helpers: EligibilityHelpers,
): boolean {
  const browser = tab.linkedBrowser;
  if (!browser?.isConnected) {
    return false;
  }
  if (
    tab.undiscardable || tab.selected || tab.pinned || isNeverSleep(tab)
  ) {
    return false;
  }
  if (tab.pictureinpicture || tab.soundPlaying) {
    return false;
  }
  if (
    typeof tab.lastAccessed === "number" &&
    Date.now() - tab.lastAccessed < minInactiveMs
  ) {
    return false;
  }
  try {
    if (helpers.webrtcUI?.browserHasStreams(browser)) {
      return false;
    }
    if (
      browser.browsingContext?.currentWindowGlobal
        ?.hasActivePeerConnections?.()
    ) {
      return false;
    }
    if (helpers.privateBrowsing?.isBrowserPrivate(browser)) {
      return false;
    }
  } catch {
    return false;
  }
  return true;
}

/** The minimum a tab needs for Hune's mark (a fake in the tests). */
export interface MarkableTab {
  pinned?: boolean;
  group?: { getAttribute(name: string): string | null } | null;
  undiscardable?: boolean;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
}

/**
 * Marks or unmarks one tab as undiscardable for the exclusions in effect.
 * Exclusions and pinned tabs protect tabs even while automatic unloading is
 * off, because they also apply to Firefox's own low-memory unloader.
 */
export function markTab(
  tab: MarkableTab,
  url: string | null,
  excludePatterns: string[],
): void {
  const pinned = tab.pinned === true;
  const marked = isNeverSleep(tab);
  if (!url && !pinned && !marked) return;
  if (shouldKeepAwake(url, excludePatterns, pinned, marked)) {
    tab.undiscardable = true;
    tab.setAttribute("floorp-auto-unload-excluded", "true");
  } else if (tab.getAttribute("floorp-auto-unload-excluded") === "true") {
    // Only remove our own exclusion; another feature may have set it.
    tab.undiscardable = false;
    tab.removeAttribute("floorp-auto-unload-excluded");
  }
}

/** Marks every tab of a window that has just loaded. */
export function markTabs(
  tabs: Iterable<MarkableTab>,
  urlOf: (tab: MarkableTab) => string | null,
  excludePatterns: string[],
): void {
  for (const tab of tabs) markTab(tab, urlOf(tab), excludePatterns);
}

/**
 * Calls `onTab` with the tab when it is pinned or unpinned (the events
 * bubble from the tab to the container). Returns the function that stops it.
 */
export function watchPinning(
  container:
    | {
      addEventListener(type: string, fn: (e: Event) => void): void;
      removeEventListener(type: string, fn: (e: Event) => void): void;
    }
    | null
    | undefined,
  onTab: (e: Event) => void,
): () => void {
  const types = ["TabPinned", "TabUnpinned"];
  for (const type of types) container?.addEventListener(type, onTab);
  return () => {
    for (const type of types) container?.removeEventListener(type, onTab);
  };
}

@noraComponent(import.meta.hot)
export default class TabAutoUnload extends NoraComponentBase {
  // These are assigned in init(), not with field initializers. The base class
  // constructor calls init() before derived field initializers run, so any
  // emitted field here would overwrite everything init() just set up. `declare`
  // keeps the type without emitting a runtime field.
  declare private settings: TabAutoUnloadSettings;
  declare private prefObserver: nsIObserver | null;
  declare private progressListener: object | null;
  declare private tabOpenListener: ((event: Event) => void) | null;
  declare private tabPinnedListener: ((event: Event) => void) | null;
  declare private neverSleepListener: ((event: Event) => void) | null;
  declare private neverSleepEvents: string[];
  declare private stopWatchingPins: (() => void) | null;
  declare private checkTimerId: ReturnType<typeof setInterval> | null;
  declare private checking: boolean;
  declare private disposed: boolean;

  /** Wires up prefs, tab listeners, and the memory check timer. */
  init(): void {
    this.settings = { ...DEFAULT_SETTINGS, excludePatterns: [] };
    this.prefObserver = null;
    this.progressListener = null;
    this.tabOpenListener = null;
    this.tabPinnedListener = null;
    this.neverSleepListener = null;
    this.neverSleepEvents = [];
    this.stopWatchingPins = null;
    this.checkTimerId = null;
    this.checking = false;
    this.disposed = false;

    this.migrateLegacyPref();
    this.clearStatsUserPref();
    this.settings = this.loadSettings();
    this.setupPrefObserver();
    this.setupTabListeners();
    this.applyToAllTabs();
    this.setupCheckTimer();
    onCleanup(() => this.teardown());
  }

  /**
   * Moves the old Design page patterns into the new pref once.
   *
   * Only an enabled legacy setting is migrated. When it is disabled, the pref
   * is left untouched so the saved patterns are not silently turned into
   * active exclusions.
   *
   * The old pref is cleared after a successful migration so a user who later
   * empties the new exclusion list does not get the old patterns back.
   */
  private migrateLegacyPref(): void {
    try {
      const current = Services.prefs.getStringPref(TAB_AUTO_UNLOAD_PREF, "");
      if (current) {
        return;
      }

      const legacy = Services.prefs.getStringPref(
        LEGACY_TAB_SLEEP_EXCLUSION_PREF,
        "",
      );
      if (!legacy) {
        return;
      }

      const legacySettingsValue = legacySettings(legacy);
      if (!legacySettingsValue.enabled) {
        return;
      }

      Services.prefs.setStringPref(
        TAB_AUTO_UNLOAD_PREF,
        JSON.stringify({
          ...DEFAULT_SETTINGS,
          excludePatterns: legacySettingsValue.patterns.map(
            migrateLegacyPattern,
          ),
        }),
      );
      Services.prefs.clearUserPref(LEGACY_TAB_SLEEP_EXCLUSION_PREF);
    } catch (error) {
      console.error("[TabAutoUnload] Failed to migrate legacy pref:", error);
    }
  }

  /** Reads and sanitizes the settings pref. */
  private loadSettings(): TabAutoUnloadSettings {
    try {
      const raw = Services.prefs.getStringPref(TAB_AUTO_UNLOAD_PREF, "");
      if (!raw) {
        return { ...DEFAULT_SETTINGS, excludePatterns: [] };
      }
      return sanitizeSettings(JSON.parse(raw));
    } catch (error) {
      console.error("[TabAutoUnload] Failed to load settings:", error);
      return { ...DEFAULT_SETTINGS, excludePatterns: [] };
    }
  }

  /** Reads and sanitizes the shared throttle state. */
  private loadStats(): TabAutoUnloadStats {
    try {
      const raw = Services.prefs.getStringPref(
        TAB_AUTO_UNLOAD_STATS_PREF,
        "",
      );
      if (!raw) {
        return { ...DEFAULT_STATS };
      }
      return sanitizeStats(JSON.parse(raw));
    } catch (error) {
      console.error("[TabAutoUnload] Failed to load stats:", error);
      return { ...DEFAULT_STATS };
    }
  }

  /**
   * Drops stats left in user prefs by earlier builds.
   *
   * The value is shared throttling state, not a setting, so it must not stay
   * in the user's prefs or prefs.js.
   */
  private clearStatsUserPref(): void {
    try {
      if (Services.prefs.prefHasUserValue(TAB_AUTO_UNLOAD_STATS_PREF)) {
        Services.prefs.clearUserPref(TAB_AUTO_UNLOAD_STATS_PREF);
      }
    } catch (error) {
      console.error("[TabAutoUnload] Failed to clear stats user pref:", error);
    }
  }

  /**
   * Publishes the throttle state that every window shares.
   *
   * Writing to the default branch keeps the value in memory: the pref service
   * backs all chrome windows in this process, so they all see the same
   * `lastRunAt`, but nothing is persisted to prefs.js and `about:config` does
   * not list the value as a user-set pref.
   */
  private saveStats(stats: TabAutoUnloadStats): void {
    try {
      Services.prefs
        .getDefaultBranch("")
        .setStringPref(TAB_AUTO_UNLOAD_STATS_PREF, JSON.stringify(stats));
    } catch (error) {
      console.error("[TabAutoUnload] Failed to save stats:", error);
    }
  }

  /** Re-applies exclusions and the timer when the settings pref changes. */
  private setupPrefObserver(): void {
    this.prefObserver = {
      observe: (_subject: nsISupports, topic: string, data: string) => {
        if (topic !== "nsPref:changed" || data !== TAB_AUTO_UNLOAD_PREF) {
          return;
        }
        this.settings = this.loadSettings();
        this.applyToAllTabs();
        this.setupCheckTimer();
      },
    };

    Services.prefs.addObserver(TAB_AUTO_UNLOAD_PREF, this.prefObserver);
  }

  /** Re-checks single tabs on open and after a navigation. */
  private setupTabListeners(): void {
    const gBrowser = globalThis.gBrowser as ExtendedGBrowser;

    this.tabOpenListener = (event: Event) => {
      const tab = (event as CustomEvent).target as BrowserTab;
      // Give the tab a moment to get its initial URI.
      setTimeout(() => {
        if (!this.disposed) {
          this.updateTabDiscardability(tab);
        }
      }, 100);
    };
    globalThis.addEventListener("TabOpen", this.tabOpenListener);

    // Pinned tabs never sleep: mark them again when pinned or unpinned (#135).
    this.tabPinnedListener = (event: Event) => {
      if (this.disposed) return;
      const tab = (event as CustomEvent).target as BrowserTab;
      if (tab) this.updateTabDiscardability(tab);
    };
    this.stopWatchingPins = watchPinning(
      gBrowser.tabContainer,
      this.tabPinnedListener,
    );

    // "Never sleep" (#223): a tab marked, a folder marked or a tab moved into
    // or out of one, and a tab the session restores with its mark.
    this.neverSleepEvents = [
      NEVER_SLEEP_EVENT,
      "TabGrouped",
      "TabUngrouped",
      "TabMove",
      "SSTabRestoring",
    ];
    this.neverSleepListener = (event: Event) => {
      if (this.disposed) return;
      if (event.type === NEVER_SLEEP_EVENT) {
        this.applyToAllTabs();
        return;
      }
      const tab = (event as CustomEvent).target as BrowserTab;
      if (!tab) return;
      // A tab leaving a folder still reports it while the event runs.
      setTimeout(() => {
        if (!this.disposed) this.updateTabDiscardability(tab);
      }, 0);
    };
    for (const type of this.neverSleepEvents) {
      (type === NEVER_SLEEP_EVENT ? globalThis : gBrowser.tabContainer)
        .addEventListener(type, this.neverSleepListener);
    }

    this.progressListener = {
      onLocationChange: (browser: nsIBrowser) => {
        if (this.disposed) {
          return;
        }
        // TabsProgressListener passes the browser whose location changed, so
        // only that tab needs re-checking here.
        const tab = (globalThis.gBrowser as ExtendedGBrowser).getTabForBrowser(
          browser,
        );
        if (tab) {
          this.updateTabDiscardability(tab);
        }
      },
    };
    gBrowser.addTabsProgressListener(this.progressListener);
  }

  /** Starts the per-window check timer while the feature is enabled. */
  private setupCheckTimer(): void {
    this.clearCheckTimer();
    if (!this.settings.enabled) {
      return;
    }

    this.checkTimerId = setInterval(() => {
      void this.checkMemory();
    }, CHECK_INTERVAL_MS);
  }

  /** Stops the check timer if it is running. */
  private clearCheckTimer(): void {
    if (this.checkTimerId !== null) {
      clearInterval(this.checkTimerId);
      this.checkTimerId = null;
    }
  }

  /** Re-applies the exclusion state to every open tab. */
  private applyToAllTabs(): void {
    markTabs(
      globalThis.gBrowser.tabs as BrowserTab[],
      (tab) => this.getTabUrl(tab),
      this.settings.excludePatterns,
    );
  }

  /**
   * Marks or unmarks one tab as undiscardable for the exclusions in effect.
   */
  private updateTabDiscardability(tab: BrowserTab): void {
    markTab(tab, this.getTabUrl(tab), this.settings.excludePatterns);
  }

  /** Current URL of a tab, or null while it has no usable URI. */
  private getTabUrl(tab: BrowserTab): string | null {
    try {
      return tab.linkedBrowser?.currentURI?.spec ?? null;
    } catch {
      return null;
    }
  }

  /** The tabs of every browser window, as Firefox's TabUnloader walks them. */
  private *allWindowTabs(): Generator<BrowserTab> {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      const gb = (win as unknown as { gBrowser?: { tabs: BrowserTab[] } })
        .gBrowser;
      if (gb) yield* gb.tabs;
    }
  }

  /** Reads resident memory for the parent and every content process. */
  private async readTotalResident(): Promise<number> {
    try {
      const info = await ChromeUtils.requestProcInfo();
      const children = info.children ?? [];
      return children.reduce(
        (total, child) => total + (child.memory ?? 0),
        info.memory ?? 0,
      );
    } catch (error) {
      console.error(
        "[TabAutoUnload] requestProcInfo failed; skipping this check:",
        error,
      );
      return -1;
    }
  }

  /**
   * One sleep pass. The delay rule: every tab unused for the delay goes to
   * sleep. The memory rule, on top: while the browser is over the threshold,
   * one more tab per pass sleeps as soon as it has been unused for a minute.
   * One memory-driven tab per interval is deliberate: process memory does not
   * drop immediately, so several from one reading would discard far more
   * than the threshold calls for.
   */
  private async checkMemory(): Promise<void> {
    if (this.checking || this.disposed || !this.settings.enabled) {
      return;
    }
    this.checking = true;

    try {
      const now = Date.now();
      const stats = this.loadStats();
      if (!shouldRunCheck(this.settings, stats, now)) {
        return;
      }
      // Nothing could sleep (one tab, or only tabs just used): no pass, and
      // no reading of every process's memory every 30 s at idle.
      if (
        !hasSleepCandidate(
          this.allWindowTabs(),
          now,
          inactivityFloorMs(this.settings, true),
        )
      ) {
        return;
      }

      // Claim the slot before the asynchronous work so other windows skip it.
      this.saveStats({ ...stats, lastRunAt: now });

      const residentBytes = await this.readTotalResident();
      if (this.disposed) {
        return;
      }

      await this.sleepTabs(
        stats,
        now,
        isUnderPressure(this.settings, residentBytes),
      );
    } finally {
      this.checking = false;
    }
  }

  /** Puts to sleep the unused tabs that Firefox allows to be discarded. */
  private async sleepTabs(
    stats: TabAutoUnloadStats,
    now: number,
    underPressure: boolean,
  ): Promise<void> {
    const tabUnloader = loadTabUnloader();
    if (!tabUnloader) {
      console.error("[TabAutoUnload] TabUnloader is unavailable");
      return;
    }

    const floorMs = inactivityFloorMs(this.settings, underPressure);
    let tabs: TabUnloaderInfo[];
    try {
      tabs = await tabUnloader.getSortedTabs(floorMs);
    } catch (error) {
      console.error("[TabAutoUnload] getSortedTabs failed:", error);
      return;
    }

    const eligibilityHelpers = loadEligibilityHelpers();
    let pressureSlotFree = underPressure;
    let unloaded = 0;

    for (const tabInfo of tabs) {
      if (this.disposed || !this.settings.enabled) {
        break;
      }
      if (!tabUnloader.isDiscardable(tabInfo)) {
        continue;
      }
      const tab = tabInfo.tab;
      // A pinned tab stays loaded until the user closes it (#135); so does a
      // tab or folder marked "Never sleep" (#223).
      if (tab.pinned || isNeverSleep(tab)) continue;
      const inactiveMs = typeof tab.lastAccessed === "number"
        ? Date.now() - tab.lastAccessed
        : 0;
      if (
        !shouldSleepTab(
          this.settings,
          inactiveMs,
          underPressure,
          pressureSlotFree,
        )
      ) {
        continue;
      }

      const url = this.getTabUrl(tab);
      if (url && shouldExcludeUrl(url, this.settings.excludePatterns)) {
        continue;
      }

      const delayExpired = inactiveMs >= sleepDelayMs(this.settings);
      try {
        await tabInfo.gBrowser.prepareDiscardBrowser(tab);
        // prepareDiscardBrowser yields; the feature may have been disabled or
        // torn down and the tab's eligibility may have changed meanwhile.
        if (this.disposed || !this.settings.enabled) {
          break;
        }
        const currentUrl = this.getTabUrl(tab);
        if (
          currentUrl &&
          shouldExcludeUrl(currentUrl, this.settings.excludePatterns)
        ) {
          continue;
        }
        // The weight TabUnloader captured at sort time is stale by now, so
        // re-check the discardability conditions live.
        if (!isTabStillDiscardable(tab, floorMs, eligibilityHelpers)) {
          continue;
        }
        if (!tabInfo.gBrowser.discardBrowser(tab)) {
          continue;
        }
      } catch (error) {
        console.error("[TabAutoUnload] Failed to unload tab:", error);
        continue;
      }

      unloaded++;
      if (!delayExpired) {
        pressureSlotFree = false;
      }
    }

    if (unloaded > 0) {
      this.saveStats({
        lastRunAt: now,
        lastUnloadAt: now,
        unloadCount: stats.unloadCount + unloaded,
      });
      console.log(`[TabAutoUnload] Unloaded ${unloaded} inactive tab(s)`);
    }
  }

  /** Removes the timer, observers, and listeners when the window closes. */
  private teardown(): void {
    this.disposed = true;
    this.clearCheckTimer();

    if (this.prefObserver) {
      try {
        Services.prefs.removeObserver(
          TAB_AUTO_UNLOAD_PREF,
          this.prefObserver,
        );
      } catch (error) {
        console.error("[TabAutoUnload] Failed to remove pref observer:", error);
      }
      this.prefObserver = null;
    }

    if (this.tabOpenListener) {
      globalThis.removeEventListener("TabOpen", this.tabOpenListener);
      this.tabOpenListener = null;
    }

    if (this.tabPinnedListener) {
      this.stopWatchingPins?.();
      this.stopWatchingPins = null;
      this.tabPinnedListener = null;
    }

    if (this.neverSleepListener) {
      for (const type of this.neverSleepEvents) {
        try {
          (type === NEVER_SLEEP_EVENT
            ? globalThis
            : (globalThis.gBrowser as ExtendedGBrowser).tabContainer)
            .removeEventListener(type, this.neverSleepListener);
        } catch {
          // The window is closing.
        }
      }
      this.neverSleepListener = null;
    }

    if (this.progressListener) {
      try {
        (globalThis.gBrowser as ExtendedGBrowser).removeTabsProgressListener(
          this.progressListener,
        );
      } catch (error) {
        console.error(
          "[TabAutoUnload] Failed to remove progress listener:",
          error,
        );
      }
      this.progressListener = null;
    }
  }
}
