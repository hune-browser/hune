// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  FIREFOX_UNLOAD_OFF_MS,
  FIREFOX_UNLOAD_PREF,
  firefoxUnloadFloorMs,
  LEGACY_TAB_SLEEP_EXCLUSION_PREF,
  MAX_INACTIVE_MINUTES,
  MIN_CHECK_INTERVAL_MS,
  MIN_INACTIVE_MINUTES,
  PRESSURE_MIN_INACTIVE_MS,
  TAB_AUTO_UNLOAD_PREF,
  TAB_AUTO_UNLOAD_STATS_PREF,
  type TabAutoUnloadSettings,
  writeFirefoxUnloadFloor,
} from "../types.ts";
import {
  inactivityFloorMs,
  isUnderPressure,
  legacyPatterns,
  legacySettings,
  markTab,
  markTabs,
  matchPattern,
  migrateLegacyPattern,
  normalizeExcludePatterns,
  sanitizeSettings,
  sanitizeStats,
  shouldExcludeUrl,
  shouldKeepAwake,
  shouldRunCheck,
  shouldSleepTab,
  sleepDelayMs,
  watchPinning,
} from "../index.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

/** Builds settings for a test with the given overrides. */
function makeSettings(
  overrides: Partial<TabAutoUnloadSettings> = {},
): TabAutoUnloadSettings {
  return { ...DEFAULT_SETTINGS, ...overrides, excludePatterns: [] };
}

/** Defaults match the shipped pref (prefs/hune.js) and the pref names stay stable. */
function testDefaultSettingsContract(): void {
  assertEquals(DEFAULT_SETTINGS.enabled, true, "default is on, as the pref");
  assertEquals(
    DEFAULT_SETTINGS.memoryThresholdMB,
    1536,
    "default memory threshold",
  );
  assertEquals(
    DEFAULT_SETTINGS.minInactiveMinutes,
    30,
    "default inactive time",
  );
  assertEquals(
    DEFAULT_SETTINGS.excludePatterns.length,
    0,
    "default exclusions",
  );
  assertEquals(
    TAB_AUTO_UNLOAD_PREF,
    "hune.tabs.autoUnload",
    "pref name should stay stable",
  );
  assertEquals(
    TAB_AUTO_UNLOAD_STATS_PREF,
    "hune.tabs.autoUnload.stats",
    "stats pref name should stay stable",
  );
  assertEquals(
    LEGACY_TAB_SLEEP_EXCLUSION_PREF,
    "hune.tabs.sleep.exclusion",
    "legacy pref name should stay stable",
  );
}

/** Non-object pref JSON falls back to the defaults. */
function testSanitizeFallsBackForNonObjects(): void {
  const result = sanitizeSettings("nope");
  assertEquals(result.enabled, DEFAULT_SETTINGS.enabled, "enabled fallback");
  assertEquals(
    result.memoryThresholdMB,
    DEFAULT_SETTINGS.memoryThresholdMB,
    "threshold fallback",
  );
  assertEquals(
    result.minInactiveMinutes,
    DEFAULT_SETTINGS.minInactiveMinutes,
    "inactive fallback",
  );
  assertEquals(result.excludePatterns.length, 0, "patterns fallback");
}

/** Wrong types fall back and numeric floors are clamped. */
function testSanitizeRejectsWrongTypesAndClamps(): void {
  const result = sanitizeSettings({
    enabled: "yes",
    memoryThresholdMB: "1024",
    minInactiveMinutes: 0,
    excludePatterns: ["  example.com  ", "", "example.com", 42, "*.test"],
  });

  assertEquals(result.enabled, DEFAULT_SETTINGS.enabled, "wrong bool type");
  assertEquals(
    result.memoryThresholdMB,
    DEFAULT_SETTINGS.memoryThresholdMB,
    "wrong number type",
  );
  assertEquals(
    result.minInactiveMinutes,
    MIN_INACTIVE_MINUTES,
    "inactive time must be clamped to the floor",
  );
  assertEquals(
    result.excludePatterns.join(","),
    "example.com,*.test",
    "patterns must be trimmed, deduplicated, and type-checked",
  );
}

/** Valid pref JSON round-trips unchanged. */
function testSanitizeAcceptsValidValues(): void {
  const result = sanitizeSettings({
    enabled: true,
    memoryThresholdMB: 512,
    minInactiveMinutes: 30,
    excludePatterns: ["mail.example.com"],
  });
  assertEquals(result.enabled, true, "enabled should round-trip");
  assertEquals(result.memoryThresholdMB, 512, "threshold should round-trip");
  assertEquals(result.minInactiveMinutes, 30, "inactive should round-trip");
  assertEquals(
    result.excludePatterns[0],
    "mail.example.com",
    "patterns should round-trip",
  );
}

/** Stats keep valid numbers and fall back otherwise. */
function testSanitizeStats(): void {
  const result = sanitizeStats({
    lastRunAt: 100,
    lastUnloadAt: 50,
    unloadCount: 3,
  });
  assertEquals(result.lastRunAt, 100, "lastRunAt");
  assertEquals(result.lastUnloadAt, 50, "lastUnloadAt");
  assertEquals(result.unloadCount, 3, "unloadCount");

  const fallback = sanitizeStats({ lastRunAt: -1, unloadCount: "x" });
  assertEquals(fallback.lastRunAt, 0, "negative timestamps are clamped");
  assertEquals(fallback.unloadCount, 0, "wrong types fall back");
}

/** Patterns are trimmed, deduplicated, and type-checked. */
function testNormalizeExcludePatterns(): void {
  assertEquals(
    normalizeExcludePatterns([" a ", "a", "", "b"]).join(","),
    "a,b",
    "patterns should be trimmed and deduplicated",
  );
  assertEquals(
    normalizeExcludePatterns("nope").length,
    0,
    "non-arrays should be empty",
  );
}

/** Bare and wildcard domains match the domain and its subdomains. */
function testMatchDomainAndSubdomain(): void {
  assert(
    matchPattern("https://example.com/path", "example.com"),
    "bare domain should match",
  );
  assert(
    matchPattern("https://sub.example.com/path", "example.com"),
    "bare domain should match subdomains",
  );
  assert(
    matchPattern("https://sub.example.com/path", "*.example.com"),
    "wildcard should match subdomains",
  );
  assert(
    matchPattern("https://example.com/path", "*.example.com"),
    "wildcard should match the apex domain too",
  );
  assert(
    !matchPattern("https://notexample.com/", "example.com"),
    "domain matching must not match a suffix of another host",
  );
  assert(
    !matchPattern("https://mozilla.org/", "example.com"),
    "unrelated domains should not match",
  );
  assert(
    matchPattern("https://EXAMPLE.com/", "example.com"),
    "matching should be case-insensitive",
  );
}

/** Full URL patterns support prefixes, wildcards, and literal symbols. */
function testMatchFullUrl(): void {
  assert(
    matchPattern("https://mail.example.com/inbox", "https://mail.example.com"),
    "a full URL without a wildcard should act as a prefix",
  );
  assert(
    matchPattern(
      "https://mail.example.com/inbox?q=1",
      "https://mail.example.com/*",
    ),
    "a full URL wildcard should match a path",
  );
  assert(
    !matchPattern("https://example.com/", "https://mail.example.com/*"),
    "a different host should not match",
  );
  assert(
    matchPattern("https://example.com/a+b", "https://example.com/a+b"),
    "regex special characters must be treated literally",
  );
}

function testMatchSchemeLessPathPattern(): void {
  assert(
    matchPattern("https://example.com/path/deep", "example.com/path/*"),
    "a scheme-less path pattern should match the full URL",
  );
  assert(
    matchPattern("https://sub.example.com/path/deep", "*.example.com/path/*"),
    "a wildcard domain path pattern should match subdomains",
  );
  assert(
    !matchPattern("https://example.com/other", "example.com/path/*"),
    "a path pattern should not match a different path",
  );
  assert(
    matchPattern("https://example.com/path/deep", "example.com/path"),
    "a scheme-less path without a wildcard should act as a prefix",
  );
}

/**
 * Patterns that are not domain or URL forms keep the retired tab-sleep
 * feature's unanchored glob matching so migrated exclusions still protect.
 */
function testMatchLegacyGlobPatterns(): void {
  assert(
    matchPattern("https://example.com/", "*"),
    "a bare wildcard should match every tab",
  );
  assert(
    matchPattern("about:blank", "*"),
    "a bare wildcard should match non-URL tabs",
  );
  assert(
    matchPattern("https://m.youtube.com/", "*youtube*"),
    "an infix wildcard should match anywhere in the URL",
  );
  assert(
    !matchPattern("https://example.com/", "*youtube*"),
    "an infix wildcard should not match an unrelated URL",
  );
  assert(
    matchPattern("https://example.com/admin/panel", "/admin"),
    "a path fragment should match anywhere in the URL",
  );
  assert(
    !matchPattern("https://example.com/home", "/admin"),
    "a missing fragment should not match",
  );
  assert(
    matchPattern("https://m.youtube.com/", "**youtube**"),
    "adjacent wildcards collapse without changing what matches",
  );
  assert(
    !matchPattern("https://example.com/", "**youtube**"),
    "collapsed adjacent wildcards still reject non-matches",
  );
  assertEquals(
    migrateLegacyPattern("intranet"),
    "*intranet*",
    "domain-shaped legacy rules are wrapped for unanchored matching",
  );
  assert(
    matchPattern(
      "https://portal.example/tools/intranet",
      migrateLegacyPattern("intranet"),
    ),
    "a migrated domain-shaped rule still matches inside the URL",
  );
}

/** An empty pattern matches nothing. */
function testMatchEmptyPattern(): void {
  assert(
    !matchPattern("https://example.com/", "   "),
    "an empty pattern must not match everything",
  );
}

/** A URL is excluded when any pattern matches; an empty list excludes none. */
function testShouldExcludeUrl(): void {
  assert(
    shouldExcludeUrl("https://docs.example.com/a", ["*.example.com"]),
    "any matching pattern should exclude",
  );
  assert(
    !shouldExcludeUrl("https://mozilla.org/", ["*.example.com"]),
    "non-matching URL should not be excluded",
  );
  assert(
    !shouldExcludeUrl("https://example.com/", []),
    "an empty list excludes nothing",
  );
}

/** Legacy exclusion prefs are parsed defensively. */
function testLegacyPatterns(): void {
  assertEquals(
    legacyPatterns('{"enabled":true,"patterns":["a.com"," a.com ","b.com"]}')
      .join(","),
    "a.com,b.com",
    "legacy patterns should be normalized",
  );
  assertEquals(legacyPatterns("").length, 0, "empty legacy pref");
  assertEquals(legacyPatterns("{bad json").length, 0, "broken legacy pref");
  assertEquals(
    legacyPatterns('{"patterns":"nope"}').length,
    0,
    "non-array legacy patterns",
  );
}

function testLegacySettingsPreserveEnabled(): void {
  const enabled = legacySettings(
    '{"enabled":true,"patterns":["a.com","b.com"]}',
  );
  assert(enabled.enabled, "enabled legacy settings should stay enabled");
  assertEquals(enabled.patterns.join(","), "a.com,b.com", "enabled patterns");

  const disabled = legacySettings(
    '{"enabled":false,"patterns":["a.com","b.com"]}',
  );
  assert(!disabled.enabled, "disabled legacy settings should stay disabled");
  assertEquals(
    disabled.patterns.join(","),
    "a.com,b.com",
    "disabled patterns should remain readable",
  );

  const missing = legacySettings('{"patterns":["a.com"]}');
  assert(missing.enabled, "missing enabled should keep the old default");
}

/** The cross-window throttle and the on switch gate a pass. */
function testShouldRunCheck(): void {
  const settings = makeSettings({ enabled: true });
  const stats = { ...DEFAULT_STATS, lastRunAt: 0 };
  const now = 10_000_000;

  assert(
    !shouldRunCheck({ ...settings, enabled: false }, stats, now),
    "disabled settings must not run",
  );
  assert(shouldRunCheck(settings, stats, now), "an enabled pass should run");
  assert(
    !shouldRunCheck(settings, { ...stats, lastRunAt: now - 1000 }, now),
    "the cross-window throttle must suppress a second check",
  );
  assert(
    shouldRunCheck(
      settings,
      { ...stats, lastRunAt: now - MIN_CHECK_INTERVAL_MS },
      now,
    ),
    "a check after the interval should run",
  );
}

/** The memory threshold is an extra trigger, never a condition. */
function testDelayRuleStandsAlone(): void {
  const settings = makeSettings({
    enabled: true,
    memoryThresholdMB: 1_000_000,
    minInactiveMinutes: 1,
  });
  const MB = 1024 * 1024;
  assert(
    !isUnderPressure(settings, 1380 * MB),
    "1.4 GB is far below this threshold",
  );
  assert(
    !isUnderPressure(settings, -1),
    "an unreadable memory figure is not pressure",
  );
  assert(
    shouldSleepTab(settings, sleepDelayMs(settings), false, false),
    "a tab unused for the delay sleeps with no memory pressure",
  );
  assert(
    !shouldSleepTab(settings, sleepDelayMs(settings) - 1, false, true),
    "a tab inside the delay stays awake",
  );
  assertEquals(
    inactivityFloorMs(settings, false),
    60_000,
    "without pressure the floor is the delay",
  );
}

/** Under pressure one more tab sleeps sooner, from a floor of a minute. */
function testPressureRuleIsAggressive(): void {
  const settings = makeSettings({
    enabled: true,
    memoryThresholdMB: 1024,
    minInactiveMinutes: 30,
  });
  const MB = 1024 * 1024;
  assert(isUnderPressure(settings, 1024 * MB), "at the threshold is pressure");
  assert(!isUnderPressure(settings, 1023 * MB), "below it is not");
  assertEquals(
    inactivityFloorMs(settings, true),
    PRESSURE_MIN_INACTIVE_MS,
    "the pressure floor is a minute",
  );
  assert(
    shouldSleepTab(settings, PRESSURE_MIN_INACTIVE_MS, true, true),
    "under pressure a tab unused for a minute can sleep",
  );
  assert(
    !shouldSleepTab(settings, PRESSURE_MIN_INACTIVE_MS - 1, true, true),
    "a tab just left stays awake even under pressure",
  );
  assert(
    !shouldSleepTab(settings, PRESSURE_MIN_INACTIVE_MS, true, false),
    "only one memory-driven tab per pass",
  );
  assert(
    shouldSleepTab(settings, sleepDelayMs(settings), true, false),
    "delay-expired tabs still sleep after the pressure slot is used",
  );
  assert(
    !shouldSleepTab(settings, PRESSURE_MIN_INACTIVE_MS, false, true),
    "without pressure the short floor does not apply",
  );
}

function testFirefoxUnloadFloor(): void {
  // #135: Firefox's low-memory unloader waits Hune's delay, not its own 10
  // minutes; off, it is out of reach.
  const on = makeSettings({ enabled: true, minInactiveMinutes: 45 });
  assertEquals(firefoxUnloadFloorMs(on), 45 * 60_000, "the setting's delay");
  assertEquals(
    firefoxUnloadFloorMs(
      makeSettings({ enabled: false, minInactiveMinutes: 5 }),
    ),
    FIREFOX_UNLOAD_OFF_MS,
    "off: out of reach",
  );
  assertEquals(firefoxUnloadFloorMs(DEFAULT_SETTINGS), 30 * 60_000, "30 min");
  assertEquals(
    firefoxUnloadFloorMs(
      makeSettings({ enabled: true, minInactiveMinutes: 40_000 }),
    ),
    FIREFOX_UNLOAD_OFF_MS,
    "a huge delay never overflows the int pref",
  );
  assertEquals(
    sanitizeSettings({ minInactiveMinutes: 999_999 }).minInactiveMinutes,
    MAX_INACTIVE_MINUTES,
    "sanitized to the cap",
  );
}

function testFloorOnDefaultBranch(): void {
  // #135: the floor goes on the default branch; the user branch stays unset.
  const def = new Map<string, number>();
  const user = new Map<string, number>();
  const prefs = {
    getDefaultBranch: () => ({
      getIntPref: (n: string, d: number) => def.get(n) ?? d,
      setIntPref: (n: string, v: number) => void def.set(n, v),
    }),
    setIntPref: (n: string, v: number) => void user.set(n, v),
  };
  writeFirefoxUnloadFloor(
    prefs,
    makeSettings({ enabled: true, minInactiveMinutes: 45 }),
  );
  assertEquals(def.get(FIREFOX_UNLOAD_PREF), 45 * 60_000, "default branch");
  assertEquals(user.size, 0, "user branch untouched");
  writeFirefoxUnloadFloor(prefs, makeSettings({ enabled: false }));
  assertEquals(def.get(FIREFOX_UNLOAD_PREF), FIREFOX_UNLOAD_OFF_MS, "off");
  assertEquals(user.size, 0, "still untouched");
}

function testPinnedAndExcludedStayAwake(): void {
  // #135: pinned tabs never sleep, nor the sites on the never-sleep list.
  assertEquals(shouldKeepAwake("https://a.example/", [], true), true, "pinned");
  assertEquals(
    shouldKeepAwake("https://mail.example.com/", ["example.com"], false),
    true,
    "listed site",
  );
  assertEquals(
    shouldKeepAwake("https://a.example/", ["example.com"], false),
    false,
  );
  assertEquals(shouldKeepAwake(null, [], true), true, "pinned without URL");
  assertEquals(shouldKeepAwake(null, [], false), false, "no URL, not pinned");
}

function fakeTab(pinned = false) {
  const attrs = new Map<string, string>();
  return {
    pinned,
    undiscardable: undefined as boolean | undefined,
    setAttribute: (n: string, v: string) => void attrs.set(n, v),
    getAttribute: (n: string) => attrs.get(n) ?? null,
    removeAttribute: (n: string) => void attrs.delete(n),
  };
}

function testPinWiring(): void {
  // #135: a window that has loaded marks its existing tabs; pinning marks a
  // tab, unpinning takes the mark off (events bubble from the tab).
  const pinnedAtLoad = fakeTab(true);
  const plain = fakeTab();
  markTabs([pinnedAtLoad, plain], () => "https://a.example/", []);
  assertEquals(pinnedAtLoad.undiscardable, true, "pinned at load");
  assertEquals(plain.undiscardable, undefined, "plain tab untouched");

  const listeners = new Map<string, Set<(e: Event) => void>>();
  const container = {
    addEventListener: (t: string, f: (e: Event) => void) =>
      void (listeners.get(t) ?? listeners.set(t, new Set()).get(t)!).add(f),
    removeEventListener: (t: string, f: (e: Event) => void) =>
      void listeners.get(t)?.delete(f),
  };
  const fire = (type: string, tab: unknown) =>
    listeners.get(type)?.forEach((f) => f({ target: tab } as unknown as Event));
  const stop = watchPinning(container, (e) => {
    const tab = (e as unknown as { target: typeof plain }).target;
    markTab(tab, "https://a.example/", []);
  });
  plain.pinned = true;
  fire("TabPinned", plain);
  assertEquals(plain.undiscardable, true, "pinned: undiscardable");
  plain.pinned = false;
  fire("TabUnpinned", plain);
  assertEquals(plain.undiscardable, false, "unpinned: mark removed");
  assertEquals(plain.getAttribute("floorp-auto-unload-excluded"), null);
  stop();
  plain.pinned = true;
  fire("TabPinned", plain);
  assertEquals(plain.undiscardable, false, "stopped: no more marking");
}

/** Runs every tab auto unload test. */
export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "tab auto unload pinning wiring", fn: testPinWiring },
    {
      name: "tab auto unload floor goes on the default branch",
      fn: testFloorOnDefaultBranch,
    },
    {
      name: "tab auto unload default settings contract",
      fn: testDefaultSettingsContract,
    },
    {
      name: "settings fall back for non-objects",
      fn: testSanitizeFallsBackForNonObjects,
    },
    {
      name: "Firefox's low-memory unload floor follows the sleep delay",
      fn: testFirefoxUnloadFloor,
    },
    {
      name: "pinned and excluded tabs stay awake",
      fn: testPinnedAndExcludedStayAwake,
    },
    {
      name: "settings reject wrong types and clamp floors",
      fn: testSanitizeRejectsWrongTypesAndClamps,
    },
    {
      name: "settings accept valid values",
      fn: testSanitizeAcceptsValidValues,
    },
    {
      name: "stats are sanitized",
      fn: testSanitizeStats,
    },
    {
      name: "exclude patterns are normalized",
      fn: testNormalizeExcludePatterns,
    },
    {
      name: "domain patterns match domains and subdomains",
      fn: testMatchDomainAndSubdomain,
    },
    {
      name: "full URL patterns match",
      fn: testMatchFullUrl,
    },
    {
      name: "scheme-less path patterns match full URLs",
      fn: testMatchSchemeLessPathPattern,
    },
    {
      name: "migrated glob patterns keep legacy matching",
      fn: testMatchLegacyGlobPatterns,
    },
    {
      name: "empty patterns match nothing",
      fn: testMatchEmptyPattern,
    },
    {
      name: "shouldExcludeUrl handles lists",
      fn: testShouldExcludeUrl,
    },
    {
      name: "legacy patterns are read safely",
      fn: testLegacyPatterns,
    },
    {
      name: "legacy settings preserve the enabled flag",
      fn: testLegacySettingsPreserveEnabled,
    },
    { name: "sleep pass honors the throttle", fn: testShouldRunCheck },
    {
      name: "the delay sleeps tabs without memory pressure",
      fn: testDelayRuleStandsAlone,
    },
    {
      name: "memory pressure sleeps one more tab sooner",
      fn: testPressureRuleIsAggressive,
    },
  ];

  await runTests("tabAutoUnload.test.ts", tests);
}
