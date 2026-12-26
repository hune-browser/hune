// SPDX-License-Identifier: MPL-2.0
//
// Tests of the first launch window (design/refonte/PLAN.md, T8):
// hune/chrome/modules/HuneFirstRun.sys.mjs (the very file Hune loads, with
// fake Gecko services where it needs them), its wiring in
// NoranekoStartup.sys.mts, the welcome page's steps, and B8 (no private
// browsing shortcut made, the uninstaller removes any).
//
//   deno test -A hune/firstrun_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  addTabs,
  BLANK_WINDOW_PREF,
  closePlan,
  DONE_PREF,
  engineIconCandidates,
  FEATURES,
  fetchEngineIcon,
  HEIGHT,
  holdBlankWindow,
  iconLinkFromHtml,
  lastRun,
  LOOKS_PREF,
  looksFromStore,
  MAX_SPACES,
  MAX_TABS,
  mergeSpaceSpecs,
  missingSpaceSpecs,
  offScreen,
  openModal,
  openTabs,
  remoteAction,
  resolveJars,
  setupSpaces,
  shouldOpen,
  SHOWN_PREF,
  SPACE_COLORS,
  SPACE_ICONS,
  spaceColorValue,
  spaceNames,
  SPACES_EVENT,
  spacesFromSessions,
  spaceSpecs,
  tabsForRoom,
  tabsFromSession,
  tabsFromSessions,
  tabsInSpaces,
  urlsFromArgs,
  waitingSpaceTabs,
  WIDTH,
  WINDOW_URL,
  WORKSPACE_TAB_ATTRIBUTE,
  WORKSPACES_PREF,
} from "./chrome/modules/HuneFirstRun.sys.mjs";
import {
  COLORS,
  colorValue,
  ICONS,
  mergeLook,
  parseLooks,
} from "../browser-features/chrome/common/hune-spaces/looks.ts";
import {
  applySpacesPlan,
  parseSetupEvent,
  planSpaces,
} from "../browser-features/chrome/common/hune-spaces/setup.ts";

const HERE = path.dirname(path.fromFileUrl(import.meta.url));
const read = (rel: string) =>
  Deno.readTextFileSync(path.join(HERE, rel)).replace(/^﻿/, "");

const NEW_PROFILE = {
  done: false,
  shown: false,
  mode: "auto",
  initialLaunch: true,
  automation: false,
  headless: false,
};

Deno.test("CA-01 : the window opens on the first launch of a new profile only", () => {
  assert(shouldOpen(NEW_PROFILE));
  assert(!shouldOpen({ ...NEW_PROFILE, done: true }), "welcome finished");
  assert(!shouldOpen({ ...NEW_PROFILE, shown: true }), "welcome shown before");
  assert(
    !shouldOpen({ ...NEW_PROFILE, initialLaunch: false }),
    "a second command line (Hune already running)",
  );
});

Deno.test("CA-01 : not under automation or headless, unless asked", () => {
  assert(!shouldOpen({ ...NEW_PROFILE, automation: true }));
  assert(!shouldOpen({ ...NEW_PROFILE, headless: true }));
  assert(
    shouldOpen({
      ...NEW_PROFILE,
      automation: true,
      headless: true,
      mode: "always",
    }),
  );
  assert(!shouldOpen({ ...NEW_PROFILE, mode: "never" }));
  assert(
    !shouldOpen({ ...NEW_PROFILE, mode: "always", done: true }),
    "always still means once",
  );
});

Deno.test("CA-01 : a 1080 x 700 window with minimise and close, no maximise", () => {
  assertEquals([WIDTH, HEIGHT], [1080, 700]);
  const features = FEATURES.split(",");
  for (const f of ["chrome", "dialog", "titlebar", "minimizable", "close"]) {
    assert(features.includes(f), `${f} missing`);
  }
  // A dialog has no maximise button unless it is resizable.
  assert(!features.some((f) => /^(resizable|maximize)/.test(f)), FEATURES);
  assert(
    features.includes(`width=${WIDTH}`) &&
      features.includes(`height=${HEIGHT}`),
  );
  assertEquals(WINDOW_URL, "chrome://hune-pages/content/welcome.html");
});

Deno.test("guard, source text: the window comes before the browser window", () => {
  const module = read("chrome/modules/HuneFirstRun.sys.mjs");
  // A command-line handler that sorts before Firefox's "m-browser".
  const entry = /HANDLER_ENTRY = "([^"]+)"/.exec(module)?.[1] ?? "";
  assert(entry && entry < "m-browser", entry);
  // Modal: the handler returns only once the window has closed.
  assert(/`\$\{FEATURES\},modal`/.test(module));
  assert(/enterLastWindowClosingSurvivalArea/.test(module));
  // Shown once: the tour no longer opens in the first tab
  // (hune-theme/index.ts reads hune.onboarding.shown).
  assert(/setBoolPref\(SHOWN_PREF, true\)/.test(module));
  const startup = read(
    "../browser-features/modules/modules/NoranekoStartup.sys.mts",
  );
  assert(
    /HuneFirstRun\.sys\.mjs"[\s\S]{0,40}\)\.register\(\)/.test(startup),
    "NoranekoStartup registers the first launch window",
  );
});

// The fields these older checks are about.
const basic = (tabs: Array<{ url: string; title: string; pinned: boolean }>) =>
  tabs.map(({ url, title, pinned }) => ({ url, title, pinned }));

Deno.test("CA-01 : open tabs of a Firefox-family session, at most 300", () => {
  const state = {
    windows: [{
      tabs: [
        {
          index: 2,
          pinned: true,
          entries: [{ url: "https://a.example/" }, {
            url: "https://b.example/",
            title: "B",
          }],
        },
        { entries: [{ url: "about:newtab" }] },
        { entries: [{ url: "https://c.example/" }] },
        { entries: [] },
      ],
    }],
  };
  assertEquals(basic(tabsFromSession(state)), [
    { url: "https://b.example/", title: "B", pinned: true },
    { url: "https://c.example/", title: "https://c.example/", pinned: false },
  ]);
  const many = {
    windows: [{
      tabs: Array.from({ length: 400 }, (_, i) => ({
        entries: [{ url: `https://x.example/${i}` }],
      })),
    }],
  };
  assertEquals(tabsFromSession(many).length, MAX_TABS);
  assertEquals(tabsFromSession(null), []);
});

// Hand-made session states (never a real profile).
const tab = (url: string, more: Record<string, unknown> = {}) => ({
  entries: [{ url, title: url }],
  index: 1,
  ...more,
});
const firefoxState = (lastUpdate: number, ...urls: string[]) => ({
  session: { lastUpdate },
  windows: [{ tabs: urls.map((u) => tab(u)) }],
});

Deno.test("zen import: tabs of every window, no private window, essentials pinned, no glance", () => {
  const state = {
    windows: [
      { tabs: [tab("https://a.example/"), tab("about:newtab")] },
      { tabs: [tab("https://b.example/", { pinned: true })] },
      { isPrivate: true, tabs: [tab("https://private.example/")] },
    ],
  };
  assertEquals(tabsFromSession(state).map((t) => t.url), [
    "https://a.example/",
    "https://b.example/",
  ]);
  // zen-sessions.jsonlz4: the tabs at the top level.
  const zen = {
    lastCollected: 1,
    spaces: [{ uuid: "{s}" }],
    tabs: [
      tab("https://e.example/", { zenEssential: true, pinned: false }),
      tab("https://g.example/", { zenIsGlance: true }),
      tab("https://c.example/"),
    ],
  };
  assertEquals(basic(tabsFromSession(zen)), [
    { url: "https://e.example/", title: "https://e.example/", pinned: true },
    { url: "https://c.example/", title: "https://c.example/", pinned: false },
  ]);
});

Deno.test("zen import: the newest Firefox session, merged with Zen's, without repeats", () => {
  const recovery = firefoxState(
    300,
    "https://a.example/",
    "https://b.example/",
    "https://c.example/",
  );
  const sessionstore = firefoxState(200, "https://a.example/");
  const previous = firefoxState(100, "https://old.example/");
  const zen = {
    tabs: [
      tab("https://a.example/", { zenEssential: true }),
      tab("https://pinned.example/", { pinned: true }),
    ],
  };
  // A copy of the profile can change the files' dates: the state's own
  // lastUpdate decides, whatever the order.
  for (
    const firefox of [[recovery, sessionstore, previous], [
      sessionstore,
      previous,
      recovery,
    ]]
  ) {
    assertEquals(basic(tabsFromSessions({ firefox, zen })), [
      { url: "https://a.example/", title: "https://a.example/", pinned: true },
      { url: "https://b.example/", title: "https://b.example/", pinned: false },
      { url: "https://c.example/", title: "https://c.example/", pinned: false },
      {
        url: "https://pinned.example/",
        title: "https://pinned.example/",
        pinned: true,
      },
    ]);
  }
  // previous.jsonlz4 alone, Zen's file alone, nothing.
  assertEquals(tabsFromSessions({ firefox: [previous] }).map((t) => t.url), [
    "https://old.example/",
  ]);
  assertEquals(tabsFromSessions({ zen }).length, 2);
  assertEquals(tabsFromSessions({}), []);
  assertEquals(tabsFromSessions({ firefox: [null, { windows: null }] }), []);
  // At most MAX_TABS, Zen's included.
  const many = firefoxState(
    1,
    ...Array.from({ length: MAX_TABS - 1 }, (_, i) => `https://x.example/${i}`),
  );
  assertEquals(tabsFromSessions({ firefox: [many], zen }).length, MAX_TABS);
});

// zen-sessions.jsonlz4 as Zen writes it (ZenSessionManager.sys.mjs and
// ZenFolders.mjs of zen-browser/desktop, read 2026-12-16): top-level
// spaces { uuid, name, position }, folders { id, name, parentId,
// workspaceId }, groups { id, name, splitView, pinned }, and tabs with
// zenWorkspace, zenEssential, pinned and groupId. Hand-made values.
const zenSidebar = () => ({
  lastCollected: 1,
  spaces: [
    { uuid: "{w2}", name: "Work", position: 2000 },
    { uuid: "{w1}", name: "Home", position: 1000 },
  ],
  folders: [
    { id: "f1", name: "Dev", parentId: null, workspaceId: "{w2}" },
    { id: "f2", name: "Deep", parentId: "f1", workspaceId: "{w2}" },
    { id: "f3", name: "Orphan child", parentId: "gone", workspaceId: "{w1}" },
  ],
  groups: [
    { id: "f1", name: "Dev", pinned: true },
    { id: "f2", name: "Deep", pinned: true },
    { id: "sv", name: "", splitView: true },
  ],
  tabs: [
    tab("https://mail.example/", {
      zenEssential: true,
      pinned: true,
      zenWorkspace: "{w1}",
    }),
    tab("https://home.example/", { pinned: true, zenWorkspace: "{w1}" }),
    tab("https://repo.example/", {
      pinned: true,
      zenWorkspace: "{w2}",
      groupId: "f1",
    }),
    tab("https://docs.example/", {
      pinned: true,
      zenWorkspace: "{w2}",
      groupId: "f2",
    }),
    tab("https://split.example/", { zenWorkspace: "{w2}", groupId: "sv" }),
    tab("https://lost.example/", { zenWorkspace: "{w1}", groupId: "f3" }),
    tab("https://nospace.example/"),
    tab("about:blank", { zenIsEmpty: true, groupId: "f1" }),
  ],
});

Deno.test("zen import: folders (one level), split views and spaces of a session", () => {
  const tabs = tabsFromSession(zenSidebar());
  const by = (u: string) => tabs.find((t) => t.url === u)!;
  assertEquals(by("https://repo.example/").folder, "Dev");
  // A folder inside a folder goes into its top-level folder (#169: no nesting).
  assertEquals(by("https://docs.example/").folder, "Dev");
  assertEquals(
    by("https://docs.example/").pinned,
    false,
    "a tab in a folder is not pinned",
  );
  assertEquals(
    by("https://split.example/").folder,
    "",
    "a split view is not a folder",
  );
  assertEquals(
    by("https://lost.example/").folder,
    "Orphan child",
    "a broken parent keeps the folder",
  );
  assertEquals(by("https://mail.example/").space, "Home");
  assertEquals(by("https://mail.example/").pinned, true);
  assertEquals(by("https://nospace.example/").space, "");
  assertEquals(tabs.length, 7, "the empty folder tab is left out");
  // Firefox's own tab groups: windows[].groups and tabs' groupId.
  const firefox = {
    windows: [{
      groups: [{ id: "g1", name: "Trip", color: "blue", collapsed: false }],
      tabs: [
        tab("https://a.example/", { groupId: "g1" }),
        tab("https://b.example/", { pinned: true }),
      ],
    }],
  };
  assertEquals(
    tabsFromSession(firefox).map((t) => [t.url, t.folder, t.pinned]),
    [["https://a.example/", "Trip", false], ["https://b.example/", "", true]],
  );
});

Deno.test("zen import: spaces in Zen's order, essentials and spaceless tabs in the first, a seventh space as a folder", () => {
  const { spaces, tabs } = spacesFromSessions({ zen: zenSidebar() });
  assertEquals(spaces, [{ name: "Home" }, { name: "Work" }]);
  const by = (u: string) => tabs.find((t) => t.url === u)!;
  assertEquals(by("https://mail.example/"), {
    url: "https://mail.example/",
    title: "https://mail.example/",
    space: "Home",
    pinned: true,
    folder: "",
  });
  assertEquals(by("https://repo.example/").space, "Work");
  assertEquals(by("https://docs.example/").folder, "Dev");
  assertEquals(by("https://nospace.example/").space, "Home");
  // Eight spaces: Hune keeps six; the tabs of the others land in a folder
  // named after their space, in the first space.
  const many = {
    spaces: Array.from(
      { length: 8 },
      (_, i) => ({ uuid: `{s${i}}`, name: `S${i}` }),
    ),
    tabs: [
      tab("https://seven.example/", { zenWorkspace: "{s7}", pinned: true }),
    ],
  };
  const r = spacesFromSessions({ zen: many });
  assertEquals(r.spaces.length, MAX_SPACES);
  assertEquals(r.tabs, [{
    url: "https://seven.example/",
    title: "https://seven.example/",
    space: "S0",
    pinned: false,
    folder: "S7",
  }]);
  // Spaces in the newest session file when Zen's own file has none (older Zen).
  const old = {
    session: { lastUpdate: 5 },
    windows: [{
      spaces: [{ uuid: "{a}", name: "A" }],
      tabs: [tab("https://a.example/", { zenWorkspace: "{a}" })],
    }],
  };
  assertEquals(spacesFromSessions({ firefox: [old] }).spaces, [{ name: "A" }]);
  // A Zen older still (#171): no spaces in its session files, only in its
  // places.sqlite table zen_workspaces (uuid, name, position); its tabs name
  // their space by uuid.
  const before = {
    session: { lastUpdate: 5 },
    windows: [{
      tabs: [
        tab("https://work.example/", { zenWorkspace: "{w}" }),
        tab("https://home.example/", { zenWorkspace: "{h}", pinned: true }),
        tab("https://none.example/"),
      ],
    }],
  };
  const places = [
    { uuid: "{w}", name: "Work", position: 2000 },
    { uuid: "{h}", name: "Home", position: 1000 },
  ];
  assertEquals(spacesFromSessions({ firefox: [before], places }), {
    spaces: [{ name: "Home" }, { name: "Work" }],
    tabs: [
      {
        url: "https://work.example/",
        title: "https://work.example/",
        space: "Work",
        pinned: false,
        folder: "",
      },
      {
        url: "https://home.example/",
        title: "https://home.example/",
        space: "Home",
        pinned: true,
        folder: "",
      },
      {
        url: "https://none.example/",
        title: "https://none.example/",
        space: "Home",
        pinned: false,
        folder: "",
      },
    ],
  });
  // Without positions, the table's order; the session's own spaces win.
  assertEquals(
    spacesFromSessions({
      firefox: [before],
      places: places.map(({ uuid, name }) => ({ uuid, name, position: null })),
    }).spaces,
    [{ name: "Work" }, { name: "Home" }],
  );
  assertEquals(spacesFromSessions({ firefox: [old], places }).spaces, [{
    name: "A",
  }]);
  // No space: nothing here (the open tabs row still brings the tabs).
  assertEquals(
    spacesFromSessions({ zen: { tabs: [tab("https://x.example/")] } }),
    { spaces: [], tabs: [] },
  );
  assertEquals(spacesFromSessions({}), { spaces: [], tabs: [] });
  assertEquals(
    spacesFromSessions({ zen: { spaces: "nope", tabs: 3 } as unknown }),
    { spaces: [], tabs: [] },
  );
});

Deno.test("zen import: the importer reads every session file of a profile", () => {
  const page = read("chrome/pages/import.js");
  for (
    const f of [
      "recovery.jsonlz4",
      "sessionstore.jsonlz4",
      "previous.jsonlz4",
      "zen-sessions.jsonlz4",
    ]
  ) {
    assert(page.includes(`"${f}"`), f);
  }
  assert(/firstRun\.tabsFromSessions\(/.test(page));
});

Deno.test("CA-01 : first spaces: ticked names, trimmed, no repeats, six at most", () => {
  assertEquals(
    spaceNames([
      { name: " Personal ", on: true },
      { name: "Work", on: true },
      { name: "Studies", on: false },
      { name: "", on: true },
      { name: "Work", on: true },
      { name: "x".repeat(60), on: true },
      { name: "A", on: true },
      { name: "B", on: true },
      { name: "C", on: true },
      { name: "D", on: true },
    ]),
    ["Personal", "Work", "x".repeat(40), "A", "B", "C"],
  );
  assertEquals(spaceNames([{ name: "Personal", on: false }]), []);
});

type Listener = (subject: unknown) => void;

/** Fake Gecko services: one browser window, started or not. */
function fakeGecko(
  started: boolean,
  onSpacesEvent?: (detail: string, prefs: Map<string, string>) => void,
) {
  const added: string[] = [];
  const events: string[] = [];
  const observers = new Map<string, Listener>();
  const prefs = new Map<string, string>();
  const mk = (url: string) => {
    const attrs: Record<string, string> = {};
    return {
      url,
      attrs,
      pinned: false,
      setAttribute: (k: string, v: string) => attrs[k] = v,
    };
  };
  const win = {
    closed: false,
    gBrowserInit: { delayedStartupFinished: started },
    gBrowser: {
      addTab: (url: string) => {
        added.push(url);
        return mk(url);
      },
      pinTab: (t: { pinned: boolean }) => {
        if (t) t.pinned = true;
      },
      addTabGroup: (tabs: unknown[], o: { label: string }) => ({
        label: o.label,
        n: tabs.length,
        collapsed: false,
      }),
    },
    document: {
      getElementById: (id: string) => (id === "hune-spaces" ? {} : null),
    },
    setTimeout: (fn: () => void) => fn(),
    CustomEvent: class {
      constructor(public type: string, public init: { detail: string }) {}
    },
    dispatchEvent: (e: { type: string; init: { detail: string } }) => {
      events.push(`${e.type} ${e.init.detail}`);
      onSpacesEvent?.(e.init.detail, prefs);
    },
  };
  const g = globalThis as unknown as Record<string, unknown>;
  g.Services = {
    wm: { getEnumerator: () => [win] },
    obs: {
      addObserver: (fn: Listener, topic: string) => observers.set(topic, fn),
      removeObserver: (_fn: Listener, topic: string) => observers.delete(topic),
    },
    scriptSecurityManager: { getSystemPrincipal: () => ({}) },
    prefs: {
      getStringPref: (n: string, d: string) => prefs.get(n) ?? d,
      setStringPref: (n: string, v: string) => prefs.set(n, v),
    },
  };
  return { win, added, events, observers, prefs };
}

Deno.test("CA-01 : imported tabs and spaces wait for the browser window", () => {
  const f = fakeGecko(false);
  assertEquals(addTabs([{ url: "https://a.example/", title: "A" }]), 1);
  setupSpaces(["Personal", "Work"]);
  assertEquals(f.added, [], "nothing before the browser window has started");
  assert(f.observers.has("browser-delayed-startup-finished"));
  f.win.gBrowserInit.delayedStartupFinished = true;
  f.observers.get("browser-delayed-startup-finished")?.(f.win);
  assertEquals(f.added, ["https://a.example/"]);
  assertEquals(f.events, [`${SPACES_EVENT} ["Personal","Work"]`]);
  assert(!f.observers.has("browser-delayed-startup-finished"));
});

Deno.test("CA-01 : from a page, tabs go to the browser window at once", () => {
  const f = fakeGecko(true);
  addTabs([{ url: "https://b.example/", title: "B" }]);
  assertEquals(f.added, ["https://b.example/"]);
  assertEquals(f.observers.size, 0);
});

Deno.test("guard, source text: six steps in the mock-up's order, each can be skipped", () => {
  const html = read("chrome/pages/welcome.html");
  const steps = [...html.matchAll(/class="step" data-step="(\w+)"/g)].map((m) =>
    m[1]
  );
  assertEquals(steps, [
    "theme",
    "language",
    "import",
    "search",
    "adblock",
    "spaces",
  ]);
  const js = read("chrome/pages/welcome.js");
  // The Extensions mini step (RC6, A10) sits after Import, shown only when
  // the import found extensions.
  assert(/class="step" data-mini data-step="extensions"/.test(html));
  const order = [...steps];
  order.splice(order.indexOf("import") + 1, 0, "extensions");
  assert(
    js.includes(`["${order.join('", "')}"]`),
    "STEP_ORDER follows the page",
  );
  assert(
    /skip\.addEventListener\("click", \(\) => show\(nextIndex\(index, 1\)\)\)/
      .test(js),
  );
  assert(
    /steps\[i\]\?\.dataset\.step !== "extensions" \|\| extensionRows\.length > 0/
      .test(js),
  );
  // uBlock Origin ticked by default, can be unticked.
  assert(/id="adblock" checked/.test(html));
  // Then Hune opens on one tab: the window closes, the browser window opens
  // with its own first tab.
  assert(/if \(inWindow\) \{\s*window\.close\(\);/.test(js));
});

Deno.test("guard, source text: import: history 90 days by default, passwords only if ticked", () => {
  const js = read("chrome/pages/import.js");
  const welcome = js.slice(js.indexOf("async function mountWelcome"));
  assert(/input\.checked = kind !== "passwords";/.test(welcome));
  assert(
    /HISTORY_RANGES = \[\["90", "Last 90 days"\], \["all", "Everything"\]\]/
      .test(js),
  );
  assert(/HISTORY_RANGES\.map/.test(welcome));
  assert(/days === "all" \? null : core\.HISTORY_DAYS_DEFAULT/.test(welcome));
  // The file picker opens from the button only (createPasswordStep).
  assert(/core\.createPasswordStep\(/.test(welcome));
  // Each browser's icon read from its installed program.
  assert(/browserIcon\(source\.key\)/.test(welcome));
});

Deno.test("guard, source text: ads step: the switches Hune really has, on by default", () => {
  const js = read("chrome/pages/welcome.js");
  // Hune's own banner hiding (Firefox 161 has no cookie banner service).
  assert(/BANNERS_PREF = "hune\.cookies\.hideBanners"/.test(js));
  assert(/getBoolPref\(BANNERS_PREF, true\)/.test(js));
  assert(!/cookiebanners\.service/.test(js + read("prefs/firstrun.js")));
  // Strict shown on before hune-privacy has applied it, and a choice made
  // here is not overwritten by it.
  assert(
    /!Services\.prefs\.getBoolPref\("hune\.privacy\.strictApplied", false\)/
      .test(js),
  );
  assert(/setBoolPref\("hune\.privacy\.strictApplied", true\)/.test(js));
});

Deno.test("guard, source text: B8: no private browsing shortcut made by Hune's first start", () => {
  const prefs = read("prefs/firstrun.js");
  assert(
    /pref\("browser\.privacySegmentation\.createdShortcut", true\);/.test(
      prefs,
    ),
  );
  assert(/pref\("hune\.firstrun\.window", "auto"\);/.test(prefs));
});

Deno.test("guard, source text: B8: the uninstaller removes Hune's private browsing shortcuts", () => {
  const iss = read("installer/hune.iss");
  assert(/procedure RemovePrivateShortcuts\(App: String\);/.test(iss));
  const post = iss.slice(
    iss.indexOf("if CurUninstallStep = usPostUninstall then"),
  );
  assert(/RemovePrivateShortcuts\(App\);/.test(post), "called after uninstall");
  assert(/\{userprograms\}/.test(iss));
  assert(/'private_browsing\.exe'/.test(iss));
  const smoke = read("installer/smoke.ps1");
  assert(/private browsing shortcut removed/.test(smoke));
  assert(/another browser's private browsing shortcut kept/.test(smoke));
});

Deno.test("RC16: the close button does what Open Hune does, uBlock Origin by its box", () => {
  // A first launch closed at any step: the defaults (box ticked) and the
  // spaces of their step, as the last button would.
  assertEquals(
    closePlan({ importing: false, adblockTicked: true, firstRun: true }),
    { ask: false, adblock: true, spaces: true },
  );
  assertEquals(
    closePlan({ importing: false, adblockTicked: false, firstRun: true }),
    { ask: false, adblock: false, spaces: true },
  );
});

Deno.test("RC16: run again from Settings, Open Hune leaves the spaces alone too", () => {
  const js = read("chrome/pages/welcome.js");
  const finish = js.slice(
    js.indexOf("async function finish()"),
    js.indexOf("async function forward()"),
  );
  assert(
    /if \(planClose\(false\)\.spaces\) applySpaces\(\);/.test(finish),
    "finish asks closePlan, which makes the tour's spaces on a first launch only",
  );
  // The step is not shown either (the page loaded for real: "welcome: run
  // again from Settings..." below).
  assertEquals(
    closePlan({ importing: false, adblockTicked: true, firstRun: true }).spaces,
    true,
  );
  assertEquals(
    closePlan({ importing: false, adblockTicked: true, firstRun: false })
      .spaces,
    false,
  );
});

Deno.test("RC16: run again from Settings, a close leaves the spaces alone", () => {
  assertEquals(
    closePlan({ importing: false, adblockTicked: true, firstRun: false }),
    { ask: false, adblock: true, spaces: false },
  );
});

Deno.test("CA-01 : the close button during an import asks instead of closing", () => {
  assertEquals(
    closePlan({ importing: true, adblockTicked: true, firstRun: true }),
    { ask: true, adblock: false, spaces: false },
  );
});

Deno.test("CA-01 : a window that cannot open leaves the welcome to the first tab", () => {
  const prefs = new Map<string, boolean>();
  const calls: string[] = [];
  const g = globalThis as unknown as Record<string, unknown>;
  g.Services = {
    prefs: {
      setBoolPref: (n: string, v: boolean) => prefs.set(n, v),
    },
    wm: { getEnumerator: () => [] },
    ww: {
      registerNotification: () => calls.push("register"),
      unregisterNotification: () => calls.push("unregister"),
      openWindow: () => {
        throw new Error("no window");
      },
    },
    startup: {
      enterLastWindowClosingSurvivalArea: () => calls.push("enter"),
      exitLastWindowClosingSurvivalArea: () => calls.push("exit"),
    },
  };
  const error = console.error;
  console.error = () => {};
  try {
    assertEquals(openModal(), false);
  } finally {
    console.error = error;
  }
  // Not shown: hune-theme opens the welcome in the first tab.
  assertEquals(prefs.get(SHOWN_PREF), false);
  assertEquals(prefs.has(DONE_PREF), false);
  assertEquals(calls, ["register", "enter", "unregister", "exit"]);
});

Deno.test("CA-14 : the step's icons and colours are the ones hune-spaces keeps", () => {
  assertEquals(SPACE_ICONS, ICONS);
  assertEquals(SPACE_COLORS, COLORS);
});

Deno.test("CA-14 : first spaces from rows: names, looks, unknown looks dropped, six at most", () => {
  assertEquals(
    spaceSpecs([
      { name: " Home ", color: "teal", icon: "leaf" },
      { name: "Work", color: "no-such", icon: "no-such" },
      { name: "", color: "sky", icon: "code" },
      { name: "Home", color: "rose", icon: "star" },
      { name: "A", color: "ink", icon: "gust" },
      { name: "B", color: "ink", icon: "gust" },
      { name: "C", color: "ink", icon: "gust" },
      { name: "D", color: "ink", icon: "gust" },
      { name: "E", color: "ink", icon: "gust" },
    ]),
    [
      { name: "Home", color: "teal", icon: "leaf" },
      { name: "Work" },
      { name: "A", color: "ink", icon: "gust" },
      { name: "B", color: "ink", icon: "gust" },
      { name: "C", color: "ink", icon: "gust" },
      { name: "D", color: "ink", icon: "gust" },
    ],
  );
  assertEquals(MAX_SPACES, 6);
});

Deno.test("CA-14 : a colour or icon that is only an Object.prototype key is not a look", () => {
  assertEquals(
    spaceSpecs([
      { name: "A", color: "constructor", icon: "toString" },
      { name: "B", color: "__proto__", icon: "hasOwnProperty" },
    ]),
    [{ name: "A" }, { name: "B" }],
  );
});

Deno.test("CA-14 : looks are written for the spaces that exist, and wait for the others", () => {
  const store = JSON.stringify({
    order: ["a", "b"],
    data: [["a", { name: "Home" }], ["b", { name: "Work" }]],
  });
  const specs = [
    { name: "Home", color: "teal", icon: "leaf" },
    { name: "Work" },
    { name: "Reading", icon: "book" },
  ];
  const r = looksFromStore(store, specs, {
    b: { icon: "briefcase", color: "sky", purpose: "work" },
  });
  assertEquals(r.changed, 1);
  assertEquals(r.waiting, 1, "Reading is not in the store yet");
  assertEquals(r.looks, {
    a: { icon: "leaf", color: "teal", purpose: "other" },
    b: { icon: "briefcase", color: "sky", purpose: "work" },
  });
  // A partial choice keeps the rest of the look.
  const partial = looksFromStore(store, [{ name: "Work", icon: "code" }], {
    b: { icon: "briefcase", color: "sky", purpose: "work" },
  });
  assertEquals(partial.looks.b, {
    icon: "code",
    color: "sky",
    purpose: "work",
  });
  assertEquals(looksFromStore("not json", specs, {}).waiting, 2);
});

Deno.test("CA-14 : the browser window gets the names; the looks follow once the spaces exist", () => {
  const f = fakeGecko(true);
  const prefs = new Map<string, string>([
    [
      "hune.workspaces.v4.store",
      JSON.stringify({ data: [["w1", { name: "Home" }]], order: ["w1"] }),
    ],
  ]);
  const g = globalThis as unknown as {
    Services: { prefs: unknown };
  };
  g.Services.prefs = {
    getStringPref: (n: string, d: string) => prefs.get(n) ?? d,
    setStringPref: (n: string, v: string) => prefs.set(n, v),
  };
  setupSpaces([{ name: "Home", color: "teal", icon: "leaf" }]);
  assertEquals(f.events, [`${SPACES_EVENT} ["Home"]`]);
  assertEquals(
    JSON.parse(prefs.get("hune.spaces.looks") ?? "{}"),
    { w1: { icon: "leaf", color: "teal", purpose: "other" } },
  );
});

Deno.test("CA-13 : the icon a home page names is found, masks and scripts are not", () => {
  const base = "https://you.com/";
  assertEquals(
    iconLinkFromHtml(
      '<head><link rel="mask-icon" href="/m.svg"><link rel="stylesheet" href="/a.css"><link rel="shortcut icon" href="/static/f.png"></head>',
      base,
    ),
    "https://you.com/static/f.png",
  );
  assertEquals(
    iconLinkFromHtml('<link href="//cdn.example/i.ico" rel="icon">', base),
    "https://cdn.example/i.ico",
  );
  assertEquals(
    iconLinkFromHtml('<link rel="icon" href="javascript:1">', base),
    "",
  );
  assertEquals(iconLinkFromHtml("<p>no head</p>", base), "");
});

Deno.test("CA-13 : an engine without an icon is asked at its own site, web addresses only", () => {
  assertEquals(engineIconCandidates("https://search.brave.com"), [
    "https://search.brave.com/favicon.ico",
    "https://search.brave.com/apple-touch-icon.png",
  ]);
  assertEquals(engineIconCandidates("http://localhost:8080"), []);
  assertEquals(engineIconCandidates("http://192.168.1.1"), []);
  assertEquals(
    engineIconCandidates("http://localhost:8080", { allowLocal: true }).length,
    2,
  );
  // The test allowance is this machine only (verifier RC6 6), never the
  // local network.
  for (
    const p of [
      "http://192.168.1.1",
      "http://10.0.0.1:8080",
      "http://169.254.169.254",
      "http://printer.local",
      "http://[fe80::1]",
    ]
  ) {
    assertEquals(engineIconCandidates(p, { allowLocal: true }), [], p);
  }
  assertEquals(
    engineIconCandidates("http://127.0.0.1:9", { allowLocal: true }).length,
    2,
  );
  assertEquals(engineIconCandidates(""), []);
  assertEquals(engineIconCandidates(undefined), []);
  assertEquals(engineIconCandidates("chrome://browser/skin"), []);
  assertEquals(engineIconCandidates("https://x.example/path"), []);
});

const PNG_BYTES = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

function site(handler: (url: URL) => Response | null) {
  const hits: string[] = [];
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    (req) => {
      const url = new URL(req.url);
      hits.push(url.pathname);
      return handler(url) ?? new Response("", { status: 404 });
    },
  );
  return {
    origin: `http://127.0.0.1:${server.addr.port}`,
    hits,
    close: () => server.shutdown(),
  };
}

const png = () =>
  new Response(PNG_BYTES, { headers: { "content-type": "image/png" } });

Deno.test("CA-13 : an engine icon: the site's own files, then its page's link; never a redirect, never too big, never off the public web", async () => {
  const ok = site((u) => u.pathname === "/favicon.ico" ? png() : null);
  const linked = site((u) =>
    u.pathname === "/"
      ? new Response('<link rel="icon" href="/static/i.png">', {
        headers: { "content-type": "text/html" },
      })
      : u.pathname === "/static/i.png"
      ? png()
      : null
  );
  const elsewhere = site(() => png());
  const redirecting = site((u) =>
    u.pathname === "/favicon.ico"
      ? new Response(null, {
        status: 302,
        headers: { location: `${elsewhere.origin}/favicon.ico` },
      })
      : null
  );
  const big = site((u) =>
    u.pathname === "/favicon.ico"
      ? new Response(new Uint8Array(300 * 1024), {
        headers: { "content-type": "image/png" },
      })
      : null
  );
  const streamed = site((u) =>
    u.pathname === "/favicon.ico"
      ? new Response(
        new ReadableStream({
          start(c) {
            for (let i = 0; i < 40; i++) c.enqueue(new Uint8Array(10_000));
            c.close();
          },
        }),
        { headers: { "content-type": "image/png" } },
      )
      : null
  );
  try {
    const local = { allowLocal: true };
    assert(
      (await fetchEngineIcon(ok.origin, local))?.startsWith(
        "data:image/png;base64,",
      ),
    );
    assert(
      (await fetchEngineIcon(linked.origin, local))?.startsWith(
        "data:image/png;base64,",
      ),
      "the icon the page names",
    );
    assertEquals(await fetchEngineIcon(redirecting.origin, local), null);
    assertEquals(elsewhere.hits, [], "the redirect was not followed");
    assertEquals(await fetchEngineIcon(big.origin, local), null);
    assertEquals(
      await fetchEngineIcon(streamed.origin, local),
      null,
      "a stream with no length is cut at the limit",
    );
    // Off the public web (every server here is on this machine): nothing is
    // asked at all.
    const before = ok.hits.length;
    assertEquals(await fetchEngineIcon(ok.origin, { allowLocal: false }), null);
    assertEquals(ok.hits.length, before);
  } finally {
    for (
      const s of [ok, linked, elsewhere, redirecting, big, streamed]
    ) await s.close();
  }
});

const PAGES = path.join(HERE, "chrome", "pages");

Deno.test("CA-10 : no native <select> in Hune's pages", () => {
  const native: string[] = [];
  for (const e of Deno.readDirSync(PAGES)) {
    if (
      !/\.(js|html)$/.test(e.name) || e.name === "ui-select.js" ||
      e.name.startsWith("hune-test")
    ) continue;
    const text = Deno.readTextFileSync(path.join(PAGES, e.name));
    // A settings row says `kind: "select"`: it draws the themed select.
    const code = text.replace(/kind:\s*"select"/g, "").replace(
      /kind\s*===\s*"select"/g,
      "",
    );
    if (/<select|["']select["']\s*[,)]/.test(code)) native.push(e.name);
  }
  assertEquals(native, []);
});

// The themed select and the language change are proven in the browser, not
// by reading their source: QA `onboarding-fit` opens the menu, picks with the
// keyboard and checks it stays in the window; `onboarding-language` marks the
// document and reads it again after the click.

Deno.test("N2, N4 : the system language is read from the OS, and the import rows are translated", () => {
  const js = read("chrome/pages/welcome.js");
  assert(js.includes("mozIOSPreferences"));
  assert(!js.includes("Services.locale.systemLocales"));
  assert(
    /"Cookies, to stay signed in":\s*"Cookies, pour rester connecté"/.test(
      read("chrome/pages/locales/fr.js"),
    ),
  );
});

Deno.test("A7 : a free colour goes from the welcome tour to the space", () => {
  const [spec] = spaceSpecs([
    { name: "Mine", color: "#12AB9C", icon: "home" },
  ]) as Array<{ name: string; color?: string }>;
  assertEquals(spec.color, "#12ab9c");
  assertEquals(spaceColorValue("#12ab9c"), "#12ab9c");
  assertEquals(spaceColorValue("sky"), SPACE_COLORS.sky);
  assertEquals(spaceColorValue("nope"), SPACE_COLORS.dusk);
  assertEquals(
    (spaceSpecs([{ name: "X", color: "red" }])[0] as { color?: string }).color,
    undefined,
  );
  // The browser side keeps it as the space's colour.
  const { looks } = looksFromStore(
    JSON.stringify({ data: [["id1", { name: "Mine" }]] }),
    [spec],
    {},
  );
  const read = parseLooks(JSON.stringify(looks));
  assertEquals(read.id1.color, "#12AB9C");
  assertEquals(colorValue(read.id1.color), "#12AB9C");
  assertEquals(mergeLook(read.id1, { color: "#abcdef" }).color, "#abcdef");
});

Deno.test("A6, A7 : editing a space keeps its card still and outlined in its colour; a free colour swatch", () => {
  const css = read("chrome/pages/welcome.css");
  const rule = css.slice(css.indexOf(".sprow.editing .spname {"));
  const body = rule.slice(0, rule.indexOf("}"));
  assert(body.includes("var(--sp)"), "the ring is the space's colour");
  assert(!body.includes("margin"), "no margin change while editing");
  assert(css.includes(".sprow.editing .spedit { visibility: hidden; }"));
  const js = read("chrome/pages/welcome.js");
  assert(!js.includes("edit.hidden = on"), "the pencil is not removed");
  assert(js.includes('freeInput.type = "color"'), "a free colour input");
});

Deno.test("RC10 A1: a command line that arrives during the tour is held back", () => {
  assertEquals(remoteAction({ tourOpen: true, initialLaunch: false }), "defer");
  assertEquals(remoteAction({ tourOpen: true, initialLaunch: true }), "pass");
  assertEquals(remoteAction({ tourOpen: false, initialLaunch: false }), "pass");
  const module = read("chrome/modules/HuneFirstRun.sys.mjs");
  assert(
    module.includes("cmdLine.preventDefault = true"),
    "the browser's handler is stopped",
  );
  assert(
    module.includes("strayWindows"),
    "windows that open beside the tour are recorded",
  );
});

Deno.test("RC10 A1: a held command line keeps only web addresses", () => {
  assertEquals(
    urlsFromArgs([
      "-osint",
      "-url",
      "https://example.org/a",
      "file:///c:/x",
      "-new-tab",
      "http://b.test/",
    ]),
    ["https://example.org/a", "http://b.test/"],
  );
  assertEquals(urlsFromArgs(["--url", "javascript:alert(1)"]), []);
  assertEquals(urlsFromArgs([]), []);
});

Deno.test("RC11 A1: no early blank window behind the tour, only at a start that shows it", () => {
  const set: Array<[string, boolean]> = [];
  const defaults = {
    setBoolPref: (n: string, v: boolean) => set.push([n, v]),
  };
  assertEquals(holdBlankWindow(defaults, false), false);
  assertEquals(set, [], "a start without the tour keeps the blank window");
  assertEquals(holdBlankWindow(defaults, true), true);
  assertEquals(set, [[BLANK_WINDOW_PREF, false]]);
  assertEquals(BLANK_WINDOW_PREF, "browser.startup.blankWindow");
});

Deno.test("RC11 A1, source text: the blank window is held back before BrowserGlue's app-startup", () => {
  const module = read("chrome/modules/HuneFirstRun.sys.mjs");
  const register = module.slice(module.indexOf("export function register()"));
  // On the default branch (not saved: later starts keep the blank window),
  // for the start that will show the tour, before the handler is added.
  assert(
    /holdBlankWindow\(Services\.prefs\.getDefaultBranch\(""\), opensNow\(true\)\)/
      .test(register),
  );
  assert(
    register.indexOf("holdBlankWindow(") < register.indexOf("registerFactory("),
  );
  // BrowserGlue imports NoranekoStartup first thing, before its observer
  // gets "app-startup" (where the blank window opens)...
  const patch = Deno.readTextFileSync(
    path.join(HERE, "../tools/patches/browser-modules-BrowserGlue.sys.patch"),
  );
  assert(
    /\+\s+ChromeUtils\.importESModule\("resource:\/\/noraneko\/modules\/NoranekoStartup\.sys\.mjs"\)/
      .test(patch),
  );
  // ...and NoranekoStartup registers the first run before its first await,
  // after seeding the window size that makes the blank window open.
  const startup = read(
    "../browser-features/modules/modules/NoranekoStartup.sys.mts",
  );
  const iife = startup.slice(startup.indexOf("(async () => {"));
  const reg = iife.indexOf("HuneFirstRun.sys.mjs");
  assert(reg > 0 && (iife.indexOf("await") < 0 || reg < iife.indexOf("await")));
  assert(
    startup.indexOf("seedWindowSize(") < startup.indexOf("(async () => {"),
  );
  assert(
    !/^await\s/m.test(startup.slice(0, startup.indexOf("(async () => {"))),
  );
});

Deno.test("RC11 A1: the windows open when the tour opens are recorded for the QA", () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const blank = {
    document: {
      documentElement: {
        getAttribute: (
          a: string,
        ) => (a === "windowtype" ? "navigator:blank" : null),
      },
    },
    location: { href: "chrome://browser/content/browser.xhtml" },
  };
  g.Services = {
    prefs: { setBoolPref: () => {} },
    wm: {
      getEnumerator: (type: string | null) => type === null ? [blank] : [],
    },
    ww: {
      registerNotification: () => {},
      unregisterNotification: () => {},
      openWindow: () => {
        throw new Error("no window");
      },
    },
    startup: {
      enterLastWindowClosingSurvivalArea: () => {},
      exitLastWindowClosingSurvivalArea: () => {},
    },
  };
  const error = console.error;
  console.error = () => {};
  try {
    openModal();
  } finally {
    console.error = error;
  }
  assertEquals(lastRun.windowsAtOpen, ["navigator:blank"]);
  assertEquals(lastRun.browserWindowsAtOpen, 0);
  const qa = read("qa-newtab.ts");
  assert(
    qa.includes("run.windowsAtOpen"),
    "the QA fails on a window behind the tour",
  );
});

Deno.test("2026-12-09: a window off every screen (the graphics sanity test) is not one behind the tour", () => {
  const screen = { left: 0, top: 0, width: 1440, height: 900 };
  // SanityTestChecks moves its 160 x 234 window to 1e8, 1e9.
  assert(offScreen({ x: 1e8, y: 1e9, w: 160, h: 234 }, screen));
  assert(offScreen({ x: -400, y: 10, w: 160, h: 234 }, screen));
  // The early blank window, or any window on the screen, even partly.
  assert(!offScreen({ x: 0, y: 0, w: 1440, h: 900 }, screen));
  assert(!offScreen({ x: 1400, y: 880, w: 160, h: 234 }, screen));
  assert(!offScreen({ x: -100, y: -100, w: 160, h: 234 }, screen));
});

Deno.test("Arc: imported tabs find their space by name and wait for spaces not yet made", () => {
  const store = JSON.stringify({
    data: [["id-a", { name: "Alpha" }], ["id-b", { name: "Beta" }]],
  });
  const tabs = [
    { url: "https://a.example/", title: "A", space: "Alpha", pinned: true },
    { url: "https://b.example/", title: "B", space: "Beta", pinned: true },
    { url: "https://c.example/", title: "C", pinned: true },
    { url: "https://d.example/", title: "D", space: "Gamma", pinned: true },
  ];
  const r = tabsInSpaces(store, tabs);
  assertEquals(r.placed.map((t) => t.spaceId), ["id-a", "id-b", null]);
  assertEquals(r.waiting, 1);
  assertEquals(tabsInSpaces("not json", tabs).waiting, 3);
});

Deno.test("Arc: tabs of a folder become one collapsed tab group per space and folder, the others stay pinned", () => {
  const g = globalThis as { Services?: unknown };
  g.Services = { scriptSecurityManager: { getSystemPrincipal: () => ({}) } };
  const groups: { label: string; n: number; collapsed?: boolean }[] = [];
  const mk = () => {
    const attrs: Record<string, string> = {};
    return {
      attrs,
      pinned: false,
      setAttribute: (k: string, v: string) => attrs[k] = v,
    };
  };
  const win = {
    gBrowser: {
      addTab: mk,
      pinTab: (t: { pinned: boolean }) => t.pinned = true,
      addTabGroup: (tabs: unknown[], o: { label: string }) => {
        const grp = { label: o.label, n: tabs.length } as typeof groups[number];
        groups.push(grp);
        return grp;
      },
    },
  };
  try {
    const n = openTabs(win, [
      {
        url: "https://a.example/",
        title: "A",
        spaceId: "s1",
        pinned: true,
        folder: "",
      },
      {
        url: "https://b.example/",
        title: "B",
        spaceId: "s1",
        pinned: false,
        folder: "Work",
      },
      {
        url: "https://c.example/",
        title: "C",
        spaceId: "s1",
        pinned: false,
        folder: "Work",
      },
      {
        url: "https://d.example/",
        title: "D",
        spaceId: "s2",
        pinned: false,
        folder: "Work",
      },
    ]);
    assertEquals(n, 4);
    assertEquals(groups.map((x) => [x.label, x.n, x.collapsed]), [[
      "Work",
      2,
      true,
    ], ["Work", 1, true]]);
  } finally {
    delete g.Services;
  }
});

Deno.test("Arc: imported spaces and the tour's spaces merge, and the imported tabs still open", () => {
  const f = fakeGecko(false, (detail, prefs) => {
    const raw = JSON.parse(detail);
    const names: string[] = Array.isArray(raw) ? raw : raw.names;
    const data = names.map((name, i) => [`w${i}`, { name }]);
    prefs.set(
      WORKSPACES_PREF,
      JSON.stringify({ data, order: data.map(([id]) => id) }),
    );
  });
  const seenPref = "hune.test.arcSeen";
  f.prefs.set(seenPref, JSON.stringify(["k-old"]));
  setupSpaces(
    [{ name: "Home", color: "#123456" }],
    [{
      url: "https://arc.example/",
      title: "Arc",
      space: "Home",
      pinned: true,
      key: "k-home",
    }],
    { append: true, seenPref },
  );
  setupSpaces([{ name: "Personal", color: "dusk" }, {
    name: "Work",
    color: "sky",
  }]);
  assertEquals(f.added, [], "nothing before the browser window has started");
  f.win.gBrowserInit.delayedStartupFinished = true;
  f.observers.get("browser-delayed-startup-finished")?.(f.win);
  assertEquals(f.events, [
    `${SPACES_EVENT} ["Personal","Work","Home"]`,
  ]);
  assertEquals(f.added, ["https://arc.example/"]);
  assertEquals(JSON.parse(f.prefs.get(seenPref) ?? "[]"), ["k-old", "k-home"]);
  assertEquals(
    mergeSpaceSpecs([{ name: "Home" }], [
      { name: "Personal" },
      { name: "Home" },
      { name: "Work" },
    ]).map((s: { name: string }) => s.name),
    ["Home", "Personal", "Work"],
  );
  assertEquals(
    mergeSpaceSpecs(
      ["a", "b", "c", "d", "e", "f"],
      ["g"],
    ).length,
    MAX_SPACES,
  );
});

Deno.test("Arc: importing into existing spaces adds only the missing ones, never renames the first", () => {
  const store = {
    data: [["w1", { name: "Personal" }], ["w2", { name: "Work" }]],
    order: ["w1", "w2"],
  };
  const f = fakeGecko(true, (detail, prefs) => {
    const raw = JSON.parse(detail);
    const names: string[] = Array.isArray(raw) ? raw : raw.names;
    const s = JSON.parse(prefs.get(WORKSPACES_PREF) ?? "{}");
    for (const name of names) {
      if (
        s.data.some(([, ws]: [string, { name: string }]) => ws.name === name)
      ) {
        continue;
      }
      const id = `w${s.data.length + 1}`;
      s.data.push([id, { name }]);
      s.order.push(id);
    }
    prefs.set(WORKSPACES_PREF, JSON.stringify(s));
  });
  f.prefs.set(WORKSPACES_PREF, JSON.stringify(store));
  const seenPref = "hune.test.arcSeen";
  setupSpaces([
    { name: "Personal", color: "#ff0000" },
    { name: "ArcOnly", color: "#00ff00" },
    { name: "Work", color: "#0000ff" },
  ], [
    {
      url: "https://a.example/",
      title: "A",
      space: "Personal",
      pinned: true,
      key: "k-personal",
    },
    {
      url: "https://b.example/",
      title: "B",
      space: "ArcOnly",
      pinned: true,
      key: "k-arc",
    },
  ], { append: true, seenPref });
  assertEquals(f.events, [
    `${SPACES_EVENT} {"append":true,"names":["ArcOnly"]}`,
  ]);
  const looks = JSON.parse(f.prefs.get(LOOKS_PREF) ?? "{}");
  assertEquals(looks.w1, undefined, "the existing space keeps its look");
  assertEquals(looks.w3, { icon: "gust", color: "#00ff00", purpose: "other" });
  assertEquals(f.added, ["https://a.example/", "https://b.example/"]);
  assertEquals(
    JSON.parse(f.prefs.get(seenPref) ?? "[]"),
    ["k-personal", "k-arc"],
  );
  assertEquals(
    missingSpaceSpecs(
      JSON.stringify(store),
      [{ name: "Personal" }, { name: "ArcOnly" }],
    ).map((s: { name: string }) => s.name),
    ["ArcOnly"],
  );
  const full = JSON.stringify({
    data: ["1", "2", "3", "4", "5", "6"].map((id) => [id, { name: `S${id}` }]),
    order: ["1", "2", "3", "4", "5", "6"],
  });
  assertEquals(missingSpaceSpecs(full, [{ name: "New" }]), []);
});

Deno.test("#332: a space with imported cookies never takes over an existing one of its name", () => {
  const store = JSON.stringify({
    data: [["w1", { name: "Personal" }], ["w2", { name: "Work" }]],
    order: ["w1", "w2"],
  });
  const tab = { url: "https://a.example/", space: "Work", jar: 7 };
  const first = resolveJars(store, [{ name: "Work", jar: 7 }], [
    tab,
    { url: "https://b.example/", space: "Work" },
  ]);
  assertEquals(first.specs, [{ name: "Work 2", jar: 7 }]);
  assertEquals(first.tabs.map((t: { space: string }) => t.space), [
    "Work 2",
    "Work",
  ]);
  assertEquals([...first.found], []);

  // Imported again: the space in that cookie jar is the one meant, even
  // renamed; nothing is made.
  for (const name of ["Work 2", "Office"]) {
    const again = resolveJars(
      JSON.stringify({
        data: [["w2", { name: "Work" }], ["w3", { name, userContextId: 7 }]],
      }),
      [{ name: "Work", jar: 7 }],
      [tab],
    );
    assertEquals(again.specs, []);
    assertEquals(again.tabs[0].space, name);
    assertEquals([...again.found], [7]);
  }

  // The tour's own "Work" and an imported one: two spaces; the same import
  // twice: one.
  const work = { name: "Work", jar: 7 };
  const merged = mergeSpaceSpecs([{ name: "Work" }], [work, work]);
  assertEquals(merged, [{ name: "Work" }, {
    name: "Work 2",
    jar: 7,
    was: "Work",
  }]);
  assertEquals(resolveJars("{}", merged, [tab]).tabs[0].space, "Work 2");
});

Deno.test("#332: the window gets the cookie jar of each new space; one with no room is removed", () => {
  const removed: number[] = [];
  const g = globalThis as unknown as { ChromeUtils?: unknown };
  const before = g.ChromeUtils;
  g.ChromeUtils = {
    importESModule: () => ({
      ContextualIdentityService: { remove: (j: number) => removed.push(j) },
    }),
  };
  try {
    const f = fakeGecko(true, (detail, prefs) => {
      const s = JSON.parse(prefs.get(WORKSPACES_PREF) ?? "{}");
      for (const name of JSON.parse(detail).names) {
        s.data.push([`w${s.data.length + 1}`, { name }]);
        s.order.push(`w${s.data.length}`);
      }
      prefs.set(WORKSPACES_PREF, JSON.stringify(s));
    });
    const five = ["1", "2", "3", "4", "5"];
    f.prefs.set(
      WORKSPACES_PREF,
      JSON.stringify({
        data: five.map((n) => [`w${n}`, { name: `S${n}` }]),
        order: five,
      }),
    );
    setupSpaces(
      [{ name: "Work", jar: 7 }, { name: "Shop", jar: 8 }],
      [
        { url: "https://work.example/", title: "W", space: "Work", jar: 7 },
        { url: "https://shop.example/", title: "S", space: "Shop", jar: 8 },
      ],
      { append: true },
    );
    assertEquals(f.events, [
      `${SPACES_EVENT} {"append":true,"names":["Work"],"jars":{"Work":7}}`,
    ]);
    assertEquals(removed, [8]);
    assertEquals(f.added, ["https://work.example/", "https://shop.example/"]);
  } finally {
    g.ChromeUtils = before;
  }
});

Deno.test("Arc: a tab is only reported placed once it was really opened", () => {
  const g = globalThis as { Services?: unknown };
  g.Services = { scriptSecurityManager: { getSystemPrincipal: () => ({}) } };
  const seen: string[] = [];
  const win = {
    gBrowser: {
      addTab: (url: string) => {
        if (url.includes("bad")) throw new Error("cannot open");
        return { setAttribute: () => {}, pinned: false };
      },
      pinTab: () => {},
      addTabGroup: () => ({ collapsed: false }),
    },
  };
  try {
    const n = openTabs(win, [
      {
        url: "https://ok.example/",
        title: "ok",
        spaceId: "s",
        pinned: true,
        key: "k1",
      },
      {
        url: "https://bad.example/",
        title: "bad",
        spaceId: "s",
        pinned: true,
        key: "k2",
      },
    ], (tab: { key: string }) => seen.push(tab.key));
    assertEquals(n, 1);
  } finally {
    delete g.Services;
  }
  assertEquals(seen, ["k1"]);
});

Deno.test("Arc: with six spaces already made, a space that cannot be made brings its tabs into a folder of the space in front", () => {
  const f = fakeGecko(true);
  const data = ["1", "2", "3", "4", "5", "6"].map((id) => [
    `w${id}`,
    { name: `Space ${id}` },
  ]);
  f.prefs.set(
    WORKSPACES_PREF,
    JSON.stringify({ data, order: data.map(([id]) => id) }),
  );
  const seenPref = "hune.test.arcSeen";
  setupSpaces([{ name: "New space" }], [
    {
      url: "https://keep.example/",
      title: "Keep",
      space: "Space 1",
      pinned: true,
      key: "k1",
    },
    {
      url: "https://drop.example/",
      title: "Drop",
      space: "New space",
      pinned: true,
      key: "k2",
    },
  ], { append: true, seenPref });
  assertEquals(f.events, [], "no space left to add");
  assertEquals(
    f.added,
    ["https://keep.example/", "https://drop.example/"],
    "nothing dropped",
  );
  assertEquals(JSON.parse(f.prefs.get(seenPref) ?? "[]"), ["k1", "k2"]);
});

Deno.test("import: Arc then Zen then a second Zen profile, before the window opened: every tab comes, once, in order", () => {
  const f = fakeGecko(false, (detail, prefs) => {
    const raw = JSON.parse(detail);
    const names: string[] = Array.isArray(raw) ? raw : raw.names;
    const s = JSON.parse(prefs.get(WORKSPACES_PREF) ?? "{}");
    const data: [string, { name: string }][] = s.data ?? [];
    for (const name of names) {
      if (data.some(([, ws]) => ws.name === name)) continue;
      data.push([`w${data.length + 1}`, { name }]);
    }
    prefs.set(
      WORKSPACES_PREF,
      JSON.stringify({ data, order: data.map(([id]) => id) }),
    );
  });
  const arcPref = "hune.test.arcSeen";
  const tab = (url: string, space: string, extra = {}) => ({
    url,
    title: url,
    space,
    pinned: true,
    ...extra,
  });
  setupSpaces([{ name: "Alpha" }], [
    tab("https://arc.example/", "Alpha", { key: "a1" }),
  ], { append: true, seenPref: arcPref });
  setupSpaces([{ name: "Home" }, { name: "Alpha" }], [
    tab("https://zen.example/", "Home"),
    tab("https://shared.example/", "Alpha"),
  ], { append: true });
  // A second Zen profile: one tab already waiting, one new.
  setupSpaces([{ name: "Home" }], [
    tab("https://zen.example/", "Home"),
    tab("https://zen2.example/", "Home"),
  ], { append: true });
  assertEquals(f.added, [], "nothing before the browser window has started");
  f.win.gBrowserInit.delayedStartupFinished = true;
  f.observers.get("browser-delayed-startup-finished")?.(f.win);
  assertEquals(f.events, [
    `${SPACES_EVENT} {"append":true,"names":["Alpha","Home"]}`,
  ]);
  assertEquals(f.added, [
    "https://arc.example/",
    "https://zen.example/",
    "https://shared.example/",
    "https://zen2.example/",
  ]);
  // Arc's digest is kept in Arc's pref; Zen keeps none.
  assertEquals(JSON.parse(f.prefs.get(arcPref) ?? "[]"), ["a1"]);
});

Deno.test("import: the waiting list keeps keys per pref and never holds a tab twice", () => {
  const a = {
    url: "https://a.example/",
    title: "",
    space: "S",
    pinned: true,
    key: "k",
  };
  const list = waitingSpaceTabs(
    waitingSpaceTabs([], [a], "hune.test.one"),
    [a, { ...a, key: undefined }, { ...a, key: undefined }],
    "hune.test.two",
  );
  assertEquals(list.map((t) => [t.key ?? null, t.seenPref]), [
    ["k", "hune.test.one"],
    ["k", "hune.test.two"],
    [null, "hune.test.two"],
  ]);
  const many = Array.from(
    { length: MAX_TABS + 5 },
    (_, i) => ({ ...a, key: `k${i}` }),
  );
  assertEquals(waitingSpaceTabs([], many).length, MAX_TABS);
});

Deno.test("Arc: two imports before the window opened keep both lists of tabs, without repeats", () => {
  const f = fakeGecko(false, (detail, prefs) => {
    const raw = JSON.parse(detail);
    const names: string[] = Array.isArray(raw) ? raw : raw.names;
    const s = JSON.parse(prefs.get(WORKSPACES_PREF) ?? "{}");
    const data: [string, { name: string }][] = s.data ?? [];
    for (const name of names) {
      if (data.some(([, ws]) => ws.name === name)) continue;
      data.push([`w${data.length + 1}`, { name }]);
    }
    prefs.set(
      WORKSPACES_PREF,
      JSON.stringify({ data, order: data.map(([id]) => id) }),
    );
  });
  const seenPref = "hune.test.arcSeen";
  const tab = (url: string, space: string, key: string) => ({
    url,
    title: url,
    space,
    pinned: true,
    key,
  });
  setupSpaces([{ name: "Alpha" }], [
    tab("https://one.example/", "Alpha", "k1"),
  ], { append: true, seenPref });
  setupSpaces([{ name: "Beta" }], [
    tab("https://two.example/", "Beta", "k2"),
    tab("https://one.example/", "Alpha", "k1"),
  ], { append: true, seenPref });
  assertEquals(f.added, [], "nothing before the browser window has started");
  f.win.gBrowserInit.delayedStartupFinished = true;
  f.observers.get("browser-delayed-startup-finished")?.(f.win);
  assertEquals(f.events, [
    `${SPACES_EVENT} {"append":true,"names":["Alpha","Beta"]}`,
  ]);
  assertEquals(f.added, [
    "https://one.example/",
    "https://two.example/",
  ]);
  assertEquals(JSON.parse(f.prefs.get(seenPref) ?? "[]"), ["k1", "k2"]);
});

Deno.test("hune-spaces: the plan of the tour's spaces and of appended spaces", () => {
  const current = [
    { id: "w1", name: "Personal" },
    { id: "w2", name: "Work" },
  ];
  // The tour: the first space takes the first name, the others are created.
  assertEquals(planSpaces(["Home", "Work", "Studies"], current, false), {
    rename: { id: "w1", name: "Home" },
    create: ["Studies"],
    select: "w1",
  });
  // An import: nothing is renamed, only the missing names are created and
  // the space in front stays selected.
  assertEquals(
    planSpaces(["Personal", "ArcOnly", "Work"], current, true, "w2"),
    { rename: null, create: ["ArcOnly"], select: "w2" },
  );
  assertEquals(planSpaces(["Personal", "Work"], current, true, "w2"), {
    rename: null,
    create: [],
    select: null,
  });
  // Six spaces at most, whatever is asked.
  const six = ["1", "2", "3", "4", "5", "6"].map((id) => ({
    id: `w${id}`,
    name: `S${id}`,
  }));
  assertEquals(planSpaces(["New", "Other"], six, true, "w3"), {
    rename: null,
    create: [],
    select: null,
  });
  assertEquals(planSpaces(["New", "Other"], six, false).create, []);
  assertEquals(planSpaces(["New", "Other"], six.slice(0, 5), true, "w2"), {
    rename: null,
    create: ["New"],
    select: "w2",
  });
  assertEquals(planSpaces([], current, false), {
    rename: null,
    create: [],
    select: null,
  });
  // The event: a plain list, or { append: true, names }.
  assertEquals(parseSetupEvent('["Personal","Work",""]'), {
    names: ["Personal", "Work"],
    append: false,
  });
  assertEquals(parseSetupEvent('{"append":true,"names":["Arc"]}'), {
    names: ["Arc"],
    append: true,
  });
  assertEquals(
    parseSetupEvent('{"append":true,"names":["W"],"jars":{"W":7,"X":"8"}}'),
    { names: ["W"], append: true, jars: { W: 7 } },
  );
  assertEquals(parseSetupEvent('{"names":["Arc"]}')?.append, false);
  assertEquals(
    parseSetupEvent('["a","b","c","d","e","f","g"]')?.names.length,
    6,
  );
  assertEquals(parseSetupEvent("not json"), null);
  assertEquals(parseSetupEvent('{"append":true}'), null);
  assertEquals(parseSetupEvent("5"), null);
});

Deno.test("hune-spaces: the tour frees the first space's old name (Personal removed, then added back)", () => {
  // First launch: one space, already called "Personal". The tour's cards
  // end as Work, Personal: the first space becomes Work and Personal is
  // made again, not skipped.
  assertEquals(
    planSpaces(["Work", "Personal"], [{ id: "w1", name: "Personal" }], false),
    {
      rename: { id: "w1", name: "Work" },
      create: ["Personal"],
      select: "w1",
    },
  );
  // A name another space already has is still not made twice.
  assertEquals(
    planSpaces(["Work", "Personal", "Studies"], [
      { id: "w1", name: "Personal" },
      { id: "w2", name: "Studies" },
    ], false).create,
    ["Personal"],
  );
});

Deno.test("hune-spaces: applying a plan renames, creates with looks, then selects", () => {
  const store = new Map<string, string>([["w1", "Personal"]]);
  const looks: Array<[string, string]> = [];
  const log: string[] = [];
  let selected = "w1";
  let next = 2;
  const fake = {
    rename: (id: string, name: string) => {
      log.push(`rename ${id} ${name}`);
      store.set(id, name);
    },
    create: (name: string) => {
      const id = `w${next++}`;
      store.set(id, name);
      // Floorp switches to every space it makes.
      selected = id;
      log.push(`create ${name}`);
      return id;
    },
    select: (id: string) => {
      log.push(`select ${id}`);
      selected = id;
    },
    lookFor: (name: string) => (name === "Work" ? "briefcase" : null),
    saveLook: (id: string, look: string) => looks.push([id, look]),
  };
  const current = [...store].map(([id, name]) => ({ id, name }));
  applySpacesPlan(
    planSpaces(["Work", "Personal", "Studies"], current, false),
    fake,
  );
  assertEquals([...store.values()], ["Work", "Personal", "Studies"]);
  assertEquals(looks, [["w1", "briefcase"]]);
  assertEquals(selected, "w1", "the first space is in front at the end");
  assertEquals(log.at(-1), "select w1");

  // An import appends: nothing renamed, the space in front stays in front.
  log.length = 0;
  selected = "w2";
  const now = [...store].map(([id, name]) => ({ id, name }));
  applySpacesPlan(planSpaces(["Work", "Arc space"], now, true, selected), fake);
  assertEquals(log, ["create Arc space", "select w2"]);
  assertEquals(store.get("w1"), "Work");
  assertEquals(selected, "w2");

  // Nothing to make: nothing touched, the selection left alone.
  log.length = 0;
  applySpacesPlan(
    planSpaces(
      ["Work"],
      [...store].map(([id, name]) => ({ id, name })),
      true,
      "w3",
    ),
    fake,
  );
  assertEquals(log, []);
});

// The welcome page itself (welcome.html + welcome.js), loaded in a DOM with
// the real HuneFirstRun and HuneImportCore modules and fake Gecko services:
// a first launch, and the tour run again from Settings.
async function loadWelcome(onboardingDone: boolean) {
  const { parseHTML } = await import("linkedom");
  const pages = path.join(
    path.dirname(path.fromFileUrl(import.meta.url)),
    "chrome",
    "pages",
  );
  const html = Deno.readTextFileSync(path.join(pages, "welcome.html"))
    .replace(/<script[\s\S]*?<\/script>/g, "");
  // deno-lint-ignore no-explicit-any
  const { window, document } = parseHTML(html) as any;
  const firstRunModule = await import("./chrome/modules/HuneFirstRun.sys.mjs");
  const core = await import("./chrome/modules/HuneImportCore.mjs");
  const made: unknown[][] = [];
  const prefs = new Map<string, unknown>([[
    "hune.onboarding.done",
    onboardingDone,
  ]]);
  const errors: unknown[] = [];
  const g = globalThis as Record<string, unknown>;
  const keys = [
    "document",
    "window",
    "addEventListener",
    "location",
    "matchMedia",
    "Services",
    "Cc",
    "Ci",
    "ChromeUtils",
    "Image",
    "innerWidth",
    "innerHeight",
    "HuneImport",
    "HuneI18n",
    "HunePrimaryPassword",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, g[k]]));
  const firstRun = {
    ...firstRunModule,
    setupSpaces: (specs: unknown[]) => made.push(specs),
  };
  Object.assign(g, {
    document,
    window: Object.assign(window, {
      browsingContext: { isContent: true },
      close() {},
    }),
    addEventListener: () => {},
    location: { search: "?step=adblock", href: "about:welcome" },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    Image: class {},
    innerWidth: 1080,
    innerHeight: 700,
    HuneImport: undefined,
    HuneI18n: undefined,
    HunePrimaryPassword: { isSet: () => false, ask: () => {} },
    Ci: { mozIOSPreferences: {} },
    Cc: {
      "@mozilla.org/intl/ospreferences;1": {
        getService: () => ({ systemLocales: ["en-US"] }),
      },
    },
    Services: {
      prefs: {
        getBoolPref: (
          k: string,
          d: boolean,
        ) => (prefs.has(k) ? prefs.get(k) : d),
        getStringPref: (
          k: string,
          d: string,
        ) => (prefs.has(k) ? prefs.get(k) : d),
        setBoolPref: (k: string, v: boolean) => prefs.set(k, v),
        setStringPref: (k: string, v: string) => prefs.set(k, v),
        addObserver() {},
        removeObserver() {},
      },
    },
    ChromeUtils: {
      importESModule: (uri: string) => {
        if (uri.includes("HuneFirstRun")) return firstRun;
        if (uri.includes("HuneImportCore")) return core;
        if (uri.includes("HuneLanguages")) {
          return {
            localeOf: () => null,
            restartNeeded: () => false,
            requestLanguage() {},
          };
        }
        if (uri.includes("HuneBlocker")) {
          return { HuneBlocker: { toured() {} } };
        }
        if (uri.includes("HuneAdblock")) {
          return {
            CHOICE_PREF: "hune.adblock.choice",
            HuneAdblock: {
              state: () => Promise.resolve("missing"),
              failed: () => false,
              set: () => Promise.resolve(),
            },
          };
        }
        throw new Error(`not stubbed: ${uri}`);
      },
    },
  });
  try {
    new Function(Deno.readTextFileSync(path.join(pages, "welcome.js")))();
  } catch (e) {
    errors.push(e);
  }
  await new Promise((r) => setTimeout(r, 0));
  return {
    document,
    errors,
    made,
    prefs,
    restore: () => Object.assign(g, saved),
  };
}

Deno.test("welcome: run again from Settings, the page loads without the spaces step and Open Hune makes no space", async () => {
  const page = await loadWelcome(true);
  try {
    assertEquals(
      page.errors.map(String),
      [],
      "welcome.js loads without an error",
    );
    const steps = [...page.document.querySelectorAll(".step")] as Array<
      { dataset: { step: string }; hidden: boolean }
    >;
    const spaces = steps.find((s) => s.dataset.step === "spaces");
    assert(!spaces || spaces.hidden, "the spaces step is never shown");
    assertEquals(
      [...page.document.querySelectorAll(".steps li")].filter((li) =>
        (li as unknown as { dataset: { for: string } }).dataset.for === "spaces"
      ).length,
      0,
      "no Spaces marker",
    );
    // ?step=adblock: the last step shown; its button opens Hune.
    const shown = steps.filter((s) => !s.hidden).map((s) => s.dataset.step);
    assertEquals(shown, ["adblock"]);
    const next = page.document.getElementById("next") as unknown as {
      textContent: string;
      click(): void;
    };
    assertEquals(next.textContent, "Open Hune");
    next.click();
    await new Promise((r) => setTimeout(r, 0));
    assertEquals(page.made, [], "no space made or renamed");
    assertEquals(page.prefs.get("hune.onboarding.done"), true);
  } finally {
    page.restore();
  }
});

Deno.test("welcome: on a first launch the spaces step is there with its two cards", async () => {
  const page = await loadWelcome(false);
  try {
    assertEquals(page.errors.map(String), []);
    const spaces = page.document.querySelector('.step[data-step="spaces"]');
    assert(spaces, "the spaces step is in the page");
    assertEquals(page.document.querySelectorAll("#spaces .sprow").length, 2);
  } finally {
    page.restore();
  }
});

Deno.test("import: a tab whose space could not be made goes into a folder of the space in front", () => {
  const allowed = new Set(["Home"]);
  assertEquals(
    tabsForRoom([
      {
        url: "https://a.example/",
        title: "A",
        space: "Home",
        pinned: true,
        folder: "",
      },
      {
        url: "https://b.example/",
        title: "B",
        space: "Seventh",
        pinned: true,
        folder: "Dev",
      },
      {
        url: "https://c.example/",
        title: "C",
        space: "",
        pinned: false,
        folder: "",
      },
    ], allowed),
    [
      {
        url: "https://a.example/",
        title: "A",
        space: "Home",
        pinned: true,
        folder: "",
      },
      {
        url: "https://b.example/",
        title: "B",
        space: "",
        pinned: false,
        folder: "Seventh",
      },
      {
        url: "https://c.example/",
        title: "C",
        space: "",
        pinned: false,
        folder: "",
      },
    ],
  );
});

Deno.test("import: two imports over six spaces, then the tour's spaces: every tab opens, the tour's names win", () => {
  const f = fakeGecko(false, (detail, prefs) => {
    const raw = JSON.parse(detail);
    const names: string[] = Array.isArray(raw) ? raw : raw.names;
    const data = names.map((name, i) => [`w${i}`, { name }]);
    prefs.set(
      WORKSPACES_PREF,
      JSON.stringify({ data, order: data.map(([id]) => id) }),
    );
  });
  const tab = (space: string, n: number) => ({
    url: `https://${space.toLowerCase()}${n}.example/`,
    title: `${space}${n}`,
    space,
    pinned: true,
    key: `${space}${n}`,
  });
  setupSpaces(
    [{ name: "A1" }, { name: "A2" }, { name: "A3" }, { name: "A4" }],
    [tab("A1", 1), tab("A4", 1)],
    { append: true, seenPref: "hune.test.seenA" },
  );
  setupSpaces(
    [{ name: "B1" }, { name: "B2" }, { name: "B3" }],
    [tab("B1", 1), tab("B3", 1)],
    { append: true, seenPref: "hune.test.seenB" },
  );
  setupSpaces([{ name: "Mine" }, { name: "Work" }]);
  f.win.gBrowserInit.delayedStartupFinished = true;
  f.observers.get("browser-delayed-startup-finished")?.(f.win);
  assertEquals(f.events.length, 1);
  const names = JSON.parse(f.events[0].slice(f.events[0].indexOf(" ") + 1));
  assertEquals(names, ["Mine", "Work", "A1", "A2", "A3", "A4"]);
  assertEquals(
    f.added.sort(),
    [
      "https://a11.example/",
      "https://a41.example/",
      "https://b11.example/",
      "https://b31.example/",
    ].sort(),
    "tabs of spaces that were not made are opened too",
  );
});

Deno.test("import: tabs whose space never appears open in the current space after 10 s, in a folder of its name", () => {
  const groups: { label: string; n: number }[] = [];
  const f = fakeGecko(true);
  f.win.gBrowser.addTabGroup = (tabs: unknown[], o: { label: string }) => {
    groups.push({ label: o.label, n: tabs.length });
    return { label: o.label, n: tabs.length, collapsed: false };
  };
  setupSpaces([{ name: "Ghost" }], [
    {
      url: "https://g1.example/",
      title: "G1",
      space: "Ghost",
      pinned: true,
      key: "g1",
    },
    {
      url: "https://g2.example/",
      title: "G2",
      space: "Ghost",
      pinned: false,
      key: "g2",
    },
  ], { append: true, seenPref: "hune.test.seenGhost" });
  assertEquals(f.added.sort(), ["https://g1.example/", "https://g2.example/"]);
  assertEquals(groups, [{ label: "Ghost", n: 2 }]);
  assertEquals(
    JSON.parse(f.prefs.get("hune.test.seenGhost") ?? "[]").sort(),
    ["g1", "g2"],
  );
});

Deno.test("the space attribute of imported tabs is the one hune-media reads", () => {
  const types = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-media/types.ts",
      import.meta.url,
    ),
  );
  assert(types.includes(`SPACE_ATTR = "${WORKSPACE_TAB_ATTRIBUTE}"`));
});
