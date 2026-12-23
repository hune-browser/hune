// SPDX-License-Identifier: MPL-2.0
// deno-lint-ignore-file require-await
//
// Tests of the settings taken over from Floorp's hub (issue #51): the
// backup of tabs and spaces and the JSON prefs behind the small rows
// (hune/chrome/modules/HuneSettingsCore.mjs). Fixtures are hand-made.
//
//   deno test -A hune/settings_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  BACKUP_CONFIG_PREF,
  backupApi,
  changePrimaryPassword,
  IDLE_RECLAIM_PREF,
  noteRestart,
  parseLanguages,
  PREFERENCE_ANCHORS,
  PREFERENCE_PANES,
  prefsToReset,
  readBackupConfig,
  readCompact,
  readExitOnLastTab,
  readIdleReclaim,
  readProxy,
  readSleepEnabled,
  readSleepMinutes,
  resetAndNoteRestart,
  resetRestart,
  restartCount,
  SECTION_IDS,
  sectionFor,
  setAutoBackup,
  setCompact,
  setExitOnLastTab,
  setIdleReclaim,
  setManualProxy,
  setSleepEnabled,
  setSleepMinutes,
  sortBackups,
  SPACES_CONFIG_PREF,
  UNLOAD_PREF,
  wrongPrimaryPassword,
} from "./chrome/modules/HuneSettingsCore.mjs";
import {
  PREFERENCE_ANCHORS as URL_ANCHORS,
  PREFERENCE_PANES as URL_PANES,
  SETTINGS_SECTIONS,
  settingsSection,
} from "../browser-features/chrome/common/hune-pages/url.ts";

/** The string prefs of Services.prefs, in memory. */
function fakePrefs(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getStringPref: (name: string, fallback = "") =>
      values.has(name) ? values.get(name)! : fallback,
    setStringPref: (name: string, v: string) => void values.set(name, v),
  };
}

const json = (p: ReturnType<typeof fakePrefs>, name: string) =>
  JSON.parse(p.values.get(name) ?? "{}");

/** What the NRWorkspaces actor exports to the page, over a list of copies. */
function fakeBridge(start: Array<Record<string, unknown>> = []) {
  const files = [...start];
  const calls: string[] = [];
  let n = 0;
  return {
    calls,
    files,
    NRWorkspacesBackupNow: async () => {
      calls.push("now");
      const b = {
        fileName: `manual-${++n}.json`,
        kind: "manual",
        capturedAt: 1_000 + n,
        tabCount: 3,
        workspaceCount: 2,
      };
      files.push(b);
      return { requestId: "1", success: true, data: b };
    },
    NRWorkspacesListBackups: async () => {
      calls.push("list");
      return { requestId: "2", success: true, data: [...files] };
    },
    NRWorkspacesRestoreBackup: async (fileName: string) => {
      calls.push(`restore ${fileName}`);
      return files.some((f) => f.fileName === fileName)
        ? {
          requestId: "3",
          success: true,
          data: { success: true, skippedCount: 1 },
        }
        : { requestId: "3", success: false, error: "backup-not-found" };
    },
    NRWorkspacesDeleteBackup: async (fileName: string) => {
      calls.push(`delete ${fileName}`);
      const i = files.findIndex((f) => f.fileName === fileName);
      if (i >= 0) files.splice(i, 1);
      return { requestId: "4", success: true, data: i >= 0 };
    },
  };
}

Deno.test("CA-01 : automatic backup on by default, written without losing the limits", () => {
  const p = fakePrefs();
  assertEquals(readBackupConfig(p).enabled, true);
  setAutoBackup(p, false);
  assertEquals(readBackupConfig(p).enabled, false);
  assertEquals(json(p, BACKUP_CONFIG_PREF).intervalMinutes, 15);

  const custom = fakePrefs({
    [BACKUP_CONFIG_PREF]: JSON.stringify({
      enabled: false,
      intervalMinutes: 30,
      retentionDays: 3,
    }),
  });
  setAutoBackup(custom, true);
  assertEquals(readBackupConfig(custom).enabled, true);
  const saved = json(custom, BACKUP_CONFIG_PREF);
  assertEquals(saved.intervalMinutes, 30);
  assertEquals(saved.retentionDays, 3);
});

Deno.test("CA-01 : a copy is made, listed newest first, restored and deleted", async () => {
  const bridge = fakeBridge([
    {
      fileName: "old.json",
      kind: "auto",
      capturedAt: 10,
      tabCount: 1,
      workspaceCount: 1,
    },
  ]);
  const api = backupApi(bridge);

  const made = await api.now();
  assert(made.ok);
  const listed = await api.list();
  assert(listed.ok);
  assertEquals(listed.data.map((b: { fileName: string }) => b.fileName), [
    "manual-1.json",
    "old.json",
  ]);

  const restored = await api.restore("manual-1.json");
  assert(restored.ok);
  assertEquals(restored.data.skipped, 1);
  assertEquals(
    (await api.restore("missing.json")).error,
    "backup-not-found",
  );

  assert((await api.remove("old.json")).ok);
  assertEquals(bridge.files.length, 1);
  // Deleting what is not there is reported, not swallowed.
  assertEquals((await api.remove("old.json")).error, "delete-failed");
});

Deno.test("CA-01 : a page without the bridge, or a failing call, never throws", async () => {
  assertEquals((await backupApi({}).list()).error, "unavailable");
  const failing = backupApi({
    NRWorkspacesBackupNow: () => Promise.reject(new Error("boom")),
    NRWorkspacesListBackups: async () => ({
      success: false,
      error: "private-window-unsupported",
    }),
  });
  assertEquals((await failing.now()).ok, false);
  assertEquals((await failing.list()).error, "private-window-unsupported");
});

Deno.test("CA-02 : a backup call that throws leaves its cause in the console", async () => {
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args);
  try {
    const failing = backupApi({
      NRWorkspacesBackupNow: () => Promise.reject(new Error("boom")),
    });
    assertEquals((await failing.now()).ok, false);
  } finally {
    console.error = original;
  }
  assertEquals(logged.length, 1);
  assertEquals(logged[0][1], "NRWorkspacesBackupNow");
  assertEquals(String(logged[0][2]), "Error: boom");
});

Deno.test("CA-01 : backups are sorted and cleaned for the list", () => {
  const list = sortBackups([
    { fileName: "a", kind: "weird", capturedAt: 5, tabCount: "x" },
    {
      fileName: "b",
      kind: "pre-restore",
      capturedAt: 9,
      tabCount: 4,
      workspaceCount: 2,
    },
    { kind: "auto" },
    null,
  ]);
  assertEquals(list.map((b: { fileName: string }) => b.fileName), ["b", "a"]);
  assertEquals(list[1].kind, "auto");
  assertEquals(list[1].tabCount, 0);
  assertEquals(sortBackups("nope"), []);
});

Deno.test("CA-01 : idle memory reclaim on unless turned off, other numbers kept", () => {
  const p = fakePrefs({
    [IDLE_RECLAIM_PREF]:
      '{"enabled":true,"idleThresholdSec":300,"minResidentMB":600}',
  });
  assertEquals(readIdleReclaim(p), true);
  setIdleReclaim(p, false);
  assertEquals(readIdleReclaim(p), false);
  assertEquals(json(p, IDLE_RECLAIM_PREF).idleThresholdSec, 300);
  setIdleReclaim(p, true);
  assertEquals(readIdleReclaim(p), true);
  assertEquals(
    readIdleReclaim(fakePrefs({ [IDLE_RECLAIM_PREF]: "not json" })),
    true,
  );
});

Deno.test("CA-01 : quit on the last tab of a space, off by default, other space settings kept", () => {
  const p = fakePrefs({
    [SPACES_CONFIG_PREF]: '{"manageOnBms":false,"closePopupAfterClick":true}',
  });
  assertEquals(readExitOnLastTab(p), false);
  setExitOnLastTab(p, true);
  assertEquals(readExitOnLastTab(p), true);
  assertEquals(json(p, SPACES_CONFIG_PREF).closePopupAfterClick, true);
  setExitOnLastTab(p, false);
  assertEquals(readExitOnLastTab(p), false);
});

Deno.test("CA-02 : the hub is not packaged and about:hub opens Hune's settings", async () => {
  const pkg = await Deno.readTextFile(new URL("./package.ts", import.meta.url));
  assert(!/\[\s*"pages-settings"/.test(pkg), "pages-settings is still mounted");
  assert(
    !pkg.includes("content noraneko-settings"),
    "the noraneko-settings manifest line is still written",
  );

  const startup = await Deno.readTextFile(
    new URL(
      "../browser-features/modules/modules/NoranekoStartup.sys.mts",
      import.meta.url,
    ),
  );
  assert(!startup.includes("chrome://noraneko-settings"));
  // Registered from the route table (redesign T0, hune/routes_test.ts).
  const routes = await Deno.readTextFile(
    new URL(
      "../browser-features/chrome/common/hune-pages/url.ts",
      import.meta.url,
    ),
  );
  assert(
    startup.includes("huneAboutPages()") &&
      /settings: \{[^}]*redirects: \["about:hub"/.test(routes),
    "about:hub no longer leads to Hune's settings",
  );

  const glue = await Deno.readTextFile(
    new URL(
      "../browser-features/modules/modules/BrowserGlue.sys.mts",
      import.meta.url,
    ),
  );
  for (
    const actor of [
      "NRSettings",
      "NRPwaManager",
      "NRExperimemmt",
      "NRPanelSidebar",
      "NRTabManager",
      "NRSyncManager",
      "NRAppConstants",
      "NRRestartBrowser",
      "NRProfileManager",
      "NROSAutomotor",
      "NRI18n",
    ]
  ) {
    assert(
      !new RegExp(`^ {2}${actor}: \\{`, "m").test(glue),
      `${actor} is still registered`,
    );
  }
  assert(
    /^ {2}NRWorkspaces: \{/m.test(glue),
    "NRWorkspaces must stay for the backup",
  );
  assert(
    glue.includes('"about:settings*"'),
    "NRWorkspaces must match about:settings",
  );

  const child = await Deno.readTextFile(
    new URL(
      "../browser-features/modules/actors/NRWorkspacesChild.sys.mts",
      import.meta.url,
    ),
  );
  assert(
    /about:\(settings\|hub\)/.test(child),
    "the backup bridge is not for about:settings",
  );
});

// --- redesign T4: ten sections ------------------------------------------------

/** Prefs of every type, in memory. */
function anyPrefs(initial: Record<string, string | number | boolean> = {}) {
  const v = new Map(Object.entries(initial));
  const get = (n: string, d: unknown) => (v.has(n) ? v.get(n) : d);
  return {
    v,
    getBoolPref: get,
    getIntPref: get,
    getStringPref: get,
    setBoolPref: (n: string, x: boolean) => void v.set(n, x),
    setIntPref: (n: string, x: number) => void v.set(n, x),
    setStringPref: (n: string, x: string) => void v.set(n, x),
  };
}

const pagesDir = new URL("./chrome/pages/", import.meta.url);
const settingsJs = Deno.readTextFileSync(new URL("settings.js", pagesDir))
  .replaceAll("\r\n", "\n");

Deno.test("CA-01 : the settings have the ten sections, in the order of the nav", () => {
  const ids = [...settingsJs.matchAll(/^ {6}id: "([a-z]+)",$/gm)].map((m) =>
    m[1]
  );
  assertEquals(ids, SECTION_IDS);
  assertEquals(SECTION_IDS, SETTINGS_SECTIONS);
  assertEquals(SECTION_IDS.length, 10);
  const html = Deno.readTextFileSync(new URL("settings.html", pagesDir));
  assert(
    html.includes('class="ui"'),
    "the page opts in to the shared components",
  );
});

Deno.test("CA-01 : a Firefox pane or anchor leads to the same section in the page and in the address bar", () => {
  assertEquals(PREFERENCE_PANES, URL_PANES);
  assertEquals(PREFERENCE_ANCHORS, URL_ANCHORS);
  for (
    const ref of [
      "",
      "general",
      "paneGeneral",
      "home",
      "paneHome",
      "privacy-permissions",
      "privacy-logins",
      "paneSearch",
      "containers",
      "experimental",
      "morefrommozilla",
      "downloads",
      "tabs",
      "advanced",
      "unknown",
    ]
  ) {
    assertEquals(sectionFor(ref), settingsSection(ref), `"${ref}"`);
  }
  assertEquals(sectionFor("#privacy"), "privacy");
  assertEquals(sectionFor("home"), "appearance");
  assertEquals(sectionFor("unknown"), "");
});

Deno.test("CA-01 : compact mode is one choice over its two prefs", () => {
  const p = anyPrefs();
  assertEquals(readCompact(p), "off");
  setCompact(p, "left");
  assertEquals(readCompact(p), "left");
  assertEquals(p.v.get("hune.compact.enabled"), true);
  setCompact(p, "top");
  assertEquals(readCompact(p), "top");
  setCompact(p, "full");
  assertEquals(readCompact(p), "full");
  setCompact(p, "off");
  assertEquals(readCompact(p), "off");
  // The mode survives the switch off, so the shortcut comes back to it.
  assertEquals(p.v.get("hune.compact.mode"), "full");
  assertEquals(
    readCompact(
      anyPrefs({ "hune.compact.enabled": true, "hune.compact.mode": "weird" }),
    ),
    "full",
  );
});

Deno.test("CA-01 : tab sleep on or off and its delay keep the other sleep settings", () => {
  const p = fakePrefs({
    [UNLOAD_PREF]:
      '{"enabled":true,"minInactiveMinutes":30,"excludePatterns":["a.com"]}',
  });
  assertEquals(readSleepEnabled(p), true);
  setSleepEnabled(p, false);
  assertEquals(readSleepEnabled(p), false);
  assert(setSleepMinutes(p, 60));
  assertEquals(readSleepMinutes(p), 60);
  assert(setSleepMinutes(p, 999999));
  assertEquals(readSleepMinutes(p), 35791, "capped for the int pref");
  assertEquals(
    readSleepMinutes(
      fakePrefs({ [UNLOAD_PREF]: '{"minInactiveMinutes":99999}' }),
    ),
    35791,
    "a value typed in about:config is capped too",
  );
  assertEquals(setSleepMinutes(p, 0), false);
  assertEquals(setSleepMinutes(p, "x"), false);
  const saved = json(p, UNLOAD_PREF);
  assertEquals(saved.excludePatterns, ["a.com"]);
  assertEquals(readSleepMinutes(fakePrefs()), 30);
  assertEquals(readSleepEnabled(fakePrefs()), true);
});

Deno.test("CA-01 : the languages websites are asked for are checked, in order, without repeats", () => {
  assertEquals(parseLanguages("fr, en-US en;fr"), ["fr", "en-US", "en"]);
  assertEquals(parseLanguages("FR-fr"), ["fr-FR"]);
  assertEquals(parseLanguages("fr, not a code!"), null);
  assertEquals(parseLanguages("  "), null);
  assertEquals(parseLanguages(undefined), null);
});

Deno.test("CA-01 : the proxy keeps Firefox's values and refuses a bad address or port", () => {
  const p = anyPrefs();
  assertEquals(readProxy(p), "system");
  p.v.set("network.proxy.type", 0);
  assertEquals(readProxy(p), "none");
  p.v.set("network.proxy.type", 1);
  assertEquals(readProxy(p), "manual");
  assert(setManualProxy(p, " proxy.local ", "8080"));
  assertEquals(p.v.get("network.proxy.http"), "proxy.local");
  assertEquals(p.v.get("network.proxy.ssl_port"), 8080);
  assertEquals(setManualProxy(p, "", 80), false);
  assertEquals(setManualProxy(p, "a b", 80), false);
  assertEquals(setManualProxy(p, "h", 0), false);
  assertEquals(setManualProxy(p, "h", 70000), false);
  assertEquals(setManualProxy(p, "h", "x"), false);
  assertEquals(p.v.get("network.proxy.http"), "proxy.local");
});

Deno.test("CA-01 : the reset leaves the spaces and their backup alone", () => {
  assertEquals(
    prefsToReset([
      "hune.theme.mode",
      SPACES_CONFIG_PREF,
      BACKUP_CONFIG_PREF,
      "hune.workspaces.v4.store",
      "hune.theme.mode",
      "",
      "a.b",
    ]),
    ["a.b", "hune.theme.mode"],
  );
});

Deno.test("CA-01 : every pref a row of the layout reads has Hune's default", () => {
  const dir = new URL("./prefs/", import.meta.url);
  const declared = ["hune.js", "topbar.js", "sidebar.js", "pages.js"].map((f) =>
    Deno.readTextFileSync(new URL(f, dir))
  ).join("\n");
  // Declared by T2 (sidebar.js); the settings read them with the same defaults.
  for (
    const name of [
      "hune.urlbar.position",
      "hune.ui.animationMs",
      "hune.spaces.icons",
      "hune.media.pauseVideosOnSpaceSwitch",
      "hune.update.enabled",
    ]
  ) {
    assert(declared.includes(`pref("${name}"`), `${name} has no default`);
    assert(settingsJs.includes(`"${name}"`), `${name} is not a setting`);
  }
  // Declared by T1b (address bar) and T1 (top bar mode): the controls only.
  for (
    const name of ["hune.urlbar.align", "hune.urlbar.width", "hune.topbar.mode"]
  ) {
    assert(settingsJs.includes(`"${name}"`), `${name} is not a setting`);
  }
  // The video settings of PLAN.md T4: off for the floating player.
  assert(
    /enable-when-switching-tabs\.enabled", false\)/.test(declared),
    "the floating player is off by default",
  );
});

Deno.test("CA-01 : a number pref is read as a number (the width slider showed its middle)", () => {
  // A row without `type` reads a bool pref: each int row must say so.
  const rows = settingsJs.split(/\n {12}\{\n/).filter((r) =>
    /kind: "(range|select|choice)"/.test(r) && /\bpref: "/.test(r)
  );
  assert(rows.length > 10);
  for (const r of rows) {
    const pref = /pref: "([^"]+)"/.exec(r)![1];
    const fallback = /fallback: (\S+),/.exec(r)?.[1] ?? "";
    const isNumber = /^\d+$/.test(fallback);
    assertEquals(
      /type: "int"/.test(r),
      isNumber,
      `${pref}: fallback ${fallback} and type disagree`,
    );
  }
});

Deno.test("CA-01 : each section's text is looked up, not hard-coded in the page", () => {
  // Every row title goes through t(): buildRow translates label and hint.
  assert(/make\("div", "t"[^;]*t\(row\.label\)\)/.test(settingsJs));
  assert(/make\("div", "d", t\(row\.hint\)\)/.test(settingsJs));
  // The search lists the matching settings and jumps to their section.
  assert(
    settingsJs.includes('row.querySelectorAll(".row[data-search]")') ||
      settingsJs.includes('section.querySelectorAll(".row[data-search]")'),
  );
});

Deno.test("RC6 : Appearance has the 'sites follow Hune's theme' switch, on by default", () => {
  const js = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.js", import.meta.url),
  );
  const at = js.indexOf('pref: "hune.theme.sitesFollow"');
  assert(at > js.indexOf('id: "appearance"'), "in Appearance");
  assert(at < js.indexOf('id: "tabs"'), "before Tabs");
  const row = js.slice(js.lastIndexOf("{", at), js.indexOf("}", at));
  assert(row.includes('kind: "toggle"') && row.includes("fallback: true"));
});

Deno.test("#261: a pair that makes the interface tiny or huge is flagged, a reasonable one is not", async () => {
  await import(new URL("scale-pair.js", pagesDir).href);
  // deno-lint-ignore no-explicit-any
  const { scalePair } = (globalThis as any).HuneScalePair;
  assertEquals(scalePair(0.9, 1.5, 2.0), "small"); // Thomas's laptop
  assertEquals(scalePair(2.0, 1.0, 1), "large");
  assertEquals(scalePair(1.0, 1.0, 0.5), "pagesSmall");
  assertEquals(scalePair(1.5, 1.0, 2.5), "pagesLarge");
  assertEquals(scalePair(0, 1.5, 3), null); // Like Windows: nothing to flag
  assertEquals(scalePair(1.25, 1.25, 1.2), null);
  assertEquals(scalePair(1.0, 1.25, 1), null);
  assertEquals(scalePair(0.9, 0, 2), null); // Windows scale unknown
});

Deno.test("#261: Interface size shows a percent sign and its warning, in the 12 languages", () => {
  assert(settingsJs.includes("format: (v) => `${v} %`"));
  assert(settingsJs.includes("warn: scaleWarning"));
  assert(!settingsJs.includes("Sets one fixed scale for the whole window"));
  const html = Deno.readTextFileSync(new URL("settings.html", pagesDir));
  assert(html.includes("scale-pair.js"));
  for (const f of Deno.readDirSync(new URL("locales/", pagesDir))) {
    const text = Deno.readTextFileSync(new URL(`locales/${f.name}`, pagesDir));
    assert(text.includes("{w} %"), `${f.name} has the warning`);
    assert(!text.includes("Sets one fixed scale"), `${f.name} has no old hint`);
  }
});

Deno.test("#225: a size or zoom set elsewhere is listed in its numeric place, Like Windows stays first", async () => {
  await import(new URL("scale-pair.js", pagesDir).href);
  // deno-lint-ignore no-explicit-any
  const { withOption } = (globalThis as any).HuneScalePair;
  const list = (...v: string[]) =>
    v.map((value) => ({
      value,
      label: value === "auto" ? "Like Windows" : `${value} %`,
    }));
  const values = (o: { value: string }[]) => o.map((x) => x.value);
  const zoom = list(
    "80",
    "90",
    "100",
    "110",
    "120",
    "133",
    "150",
    "170",
    "200",
    "240",
    "300",
  );
  assertEquals(
    values(
      withOption(zoom.filter((o) => o.value !== "90"), {
        value: "90",
        label: "90 %",
      }),
    ),
    values(zoom),
  );
  const sizes = list("auto", "100", "125", "150", "175", "200");
  assertEquals(
    values(withOption(sizes, { value: "70", label: "70 %" })),
    ["auto", "70", "100", "125", "150", "175", "200"],
  );
  assertEquals(
    values(withOption(sizes, { value: "140", label: "140 %" })),
    ["auto", "100", "125", "140", "150", "175", "200"],
  );
  assertEquals(
    values(withOption(sizes, { value: "250", label: "250 %" })).at(-1),
    "250",
  );
  assertEquals(values(withOption(list("a", "b"), { value: "c", label: "c" })), [
    "a",
    "b",
    "c",
  ]);
  assert(
    !settingsJs.includes("[...select.options, {"),
    "no value is appended at the end",
  );
});

Deno.test("UX 06-4 : settings that need a restart are counted, and put back they cancel", () => {
  resetRestart();
  assertEquals(restartCount(), 0);
  assertEquals(noteRestart("Hardware acceleration", true, false), 1);
  assertEquals(noteRestart("Another", "a", "b"), 2);
  assertEquals(restartCount(), 2);
  assertEquals(
    noteRestart("Hardware acceleration", false, true),
    1,
    "back to the value of this run: nothing to restart for",
  );
  assertEquals(noteRestart("Hardware acceleration", true, false), 2);
  resetRestart();
  assertEquals(restartCount(), 0);
  // Reset in a run that never touched the setting: it was off at the start
  // (changed in an earlier run), Reset puts it on, the browser still runs off.
  assertEquals(noteRestart("Hardware acceleration", false, true), 1);
  resetRestart();
});

Deno.test("UX 06-4 : Reset counts what it changes against the value read before it clears", () => {
  resetRestart();
  // Hand-made prefs: hardware acceleration was turned off in an earlier run,
  // the other restart setting is at its default.
  const values = new Map<string, boolean>([["Hardware acceleration", false], [
    "Another",
    true,
  ]]);
  const rows = [{ label: "Hardware acceleration" }, { label: "Another" }];
  const order: string[] = [];
  const read = (row: { label: string }) => {
    order.push("read");
    return values.get(row.label);
  };
  const count = resetAndNoteRestart(rows, read, () => {
    order.push("clear");
    values.set("Hardware acceleration", true);
  });
  assertEquals(
    count,
    1,
    "the setting Reset turned back on waits for a restart",
  );
  assertEquals(order, ["read", "read", "clear", "read", "read"]);
  // Reset again: nothing changes, the count stays.
  assertEquals(resetAndNoteRestart(rows, read, () => {}), 1);
  resetRestart();
});

/** Gecko's token and the lockstore's key, each with its own password. */
function primaryFixture(password: string, kekPassword: string | null) {
  const state = { token: password, kek: kekPassword };
  const bad = () => Promise.reject({ result: "bad" });
  return {
    state,
    token: {
      get hasPassword() {
        return state.token !== "";
      },
      changePassword(old: string, next: string) {
        if (old !== state.token) return bad();
        state.token = next;
        return Promise.resolve();
      },
    },
    kek: {
      exists: () => Promise.resolve(state.kek !== null),
      update(old: string, next: string) {
        if (state.kek !== null && old !== state.kek) return bad();
        state.kek = next === "" ? null : next;
        return Promise.resolve();
      },
    },
    isWrong: (e: { result: string }) => e.result === "bad",
  };
}

Deno.test("primary password: set, change and remove move the token and the key together", async () => {
  const f = primaryFixture("", null);
  assertEquals(await changePrimaryPassword(f, "", "one"), "ok");
  assertEquals(f.state, { token: "one", kek: "one" });
  assertEquals(await changePrimaryPassword(f, "nope", "two"), "wrong");
  assertEquals(f.state, { token: "one", kek: "one" });
  assertEquals(await changePrimaryPassword(f, "one", "two"), "ok");
  assertEquals(f.state, { token: "two", kek: "two" });
  assertEquals(await changePrimaryPassword(f, "two", ""), "ok");
  assertEquals(f.state, { token: "", kek: null });
});

Deno.test("primary password: the key goes back when the token refuses", async () => {
  const f = primaryFixture("one", "one");
  f.token.changePassword = () => Promise.reject({ result: "disk" });
  assertEquals(await changePrimaryPassword(f, "one", "two"), "failed");
  assertEquals(f.state, { token: "one", kek: "one" });
});

Deno.test("primary password: a key that could not go back is put back by the next try", async () => {
  const f = primaryFixture("one", "one");
  const { changePassword } = f.token;
  const { update } = f.kek;
  f.token.changePassword = () => {
    f.kek.update = () => Promise.reject({ name: "disk" });
    return Promise.reject({ result: "disk" });
  };
  const error = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => lines.push(args.join(" "));
  try {
    assertEquals(await changePrimaryPassword(f, "one", "two"), "failed");
    assertEquals(f.state, { token: "one", kek: "two" });
    assertEquals(await changePrimaryPassword(f, "one", "two"), "failed");
    f.token.changePassword = changePassword;
    f.kek.update = update;
    assertEquals(await changePrimaryPassword(f, "one", "two"), "ok");
  } finally {
    console.error = error;
  }
  assertEquals(f.state, { token: "two", kek: "two" });
  assert(!/one|two/.test(lines.join()), "no password logged");
});

Deno.test("primary password: which errors mean a wrong current password", () => {
  const wrong = wrongPrimaryPassword({ badPassword: 7, abort: 9 });
  assertEquals(
    [
      wrong({ result: 7 }, false),
      wrong({ result: 7 }, true),
      wrong({ result: 9 }, false),
      wrong({ result: 9 }, true),
      wrong({ result: 1 }, false),
      wrong(undefined, false),
    ],
    [true, true, true, false, false, false],
  );
});

Deno.test("Settings: no call Gecko refuses or no longer has", () => {
  // openDialog() from a page in a tab throws NS_ERROR_ILLEGAL_VALUE.
  assert(!/(globalThis|window)\.openDialog\(/.test(settingsJs));
  // Firefox 162's login manager only counts with countLoginsAsync.
  assert(!settingsJs.includes("logins.countLogins("));
});
