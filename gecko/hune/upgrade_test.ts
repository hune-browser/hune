// SPDX-License-Identifier: MPL-2.0
//
// Tests of the comparison behind the QA checks `upgrade` and
// `upgrade-variants` (hune/qa-upgrade.ts): what counts as a loss.
//
//   deno test -A hune/upgrade_test.ts

import { assertEquals } from "@std/assert";
import { SETTINGS } from "./qa-upgrade-scripts.ts";
import {
  changedDefaults,
  losses,
  OWN_STATE,
  type Snapshot,
  surprises,
  type TabRead,
  type WindowRead,
} from "./qa-upgrade.ts";

const tab = (url: string, more: Partial<TabRead> = {}): TabRead => ({
  url: url.includes(":") ? url : `http://127.0.0.1/${url}`,
  title: url,
  space: "Work",
  uc: 6,
  pinned: false,
  hidden: false,
  asleep: false,
  front: false,
  neverSleep: false,
  folder: null,
  split: null,
  ...more,
});

const win = (tabs: TabRead[], more: Partial<WindowRead> = {}): WindowRead => ({
  space: "Work",
  tabs,
  folders: [{ label: "Trips", collapsed: true, tabs: ["a"], look: null }],
  layout: { iconsOnly: false, bookmarksBar: true },
  ...more,
});

function snapshot(windows: WindowRead[]): Snapshot {
  return {
    windows,
    profile: {
      logins: ["https://a.test |  | nadia | one", "https://b.test |  | x | y"],
      cookies: { "a.test sid jar0": "1", "a.test sid jar6": "2" },
      search: { engine: "Qwant" },
      zoom: 1.5,
      closedTabs: 2,
      userPrefs: { "hune.theme.mode": "night", "hune.loader.initialized": "1" },
      hunePrefs: { "hune.theme.mode": "night", "hune.spaces.icons": false },
    },
    stores: { "jar 0": "draft" },
    private: { runs: true, button: false },
    surprises: { pages: ["about:newtab"], cards: [], bars: [], dialogs: [] },
  };
}

const made = () =>
  snapshot([
    win([tab("a", { asleep: true }), tab("b", { front: true })]),
    win([tab("second", { front: true, space: "Home", uc: 0 })], {
      space: "Home",
    }),
  ]);

const items = (change: (s: Snapshot) => void) => {
  const after = made();
  change(after);
  return losses(made(), after).map((l) => l.item);
};

Deno.test("upgrade: the same state is no loss, nor windows in another order", () => {
  assertEquals(items(() => {}), []);
  assertEquals(items((s) => s.windows.reverse()), []);
});

Deno.test("upgrade: what a restart does by itself is no loss", () => {
  assertEquals(
    items((s) => {
      // A background tab comes back asleep; Hune's own pages come and go.
      s.windows[1].tabs[0].asleep = true;
      s.windows[0].tabs.push(tab("about:newtab"));
      (s.profile.userPrefs as Record<string, unknown>)[
        "hune.loader.initialized"
      ] = "2";
    }),
    [],
  );
});

Deno.test("upgrade: a lost window, tab, space, jar, pin or order is found", () => {
  assertEquals(items((s) => s.windows.pop()), ["windows"]);
  assertEquals(items((s) => s.windows[0].tabs.shift()), ["window 1: tab"]);
  for (
    const change of [
      { space: "Home" },
      { uc: 0 },
      { pinned: true },
      { neverSleep: true },
      { folder: "Trips" },
      { split: ["a", "b"] },
    ]
  ) {
    assertEquals(items((s) => Object.assign(s.windows[0].tabs[0], change)), [
      "window 1: tab",
      "window 1: tab, new",
    ], JSON.stringify(change));
  }
  assertEquals(items((s) => s.windows[0].tabs.reverse()), [
    "window 1: tab, order",
  ]);
  assertEquals(items((s) => s.windows[0].tabs[0].asleep = false), [
    "window 1: sleeping tab woke up",
  ]);
  assertEquals(items((s) => s.windows[0].folders = []), ["window 1: folder"]);
  assertEquals(items((s) => s.windows[0].layout.bookmarksBar = false), [
    "window 1: layout: bookmarksBar",
  ]);
});

Deno.test("upgrade: the tab in front stays, except under the What's new page", () => {
  const front = (url: string) => (s: Snapshot) => {
    s.windows[0].tabs[1].front = false;
    s.windows[0].tabs.push(tab(url, { front: true }));
  };
  assertEquals(items(front("about:whatsnew")), []);
  assertEquals(items(front("about:welcome")), ["window 1: tab in front"]);
});

Deno.test("upgrade: lost data and settings are found by name", () => {
  const p = (s: Snapshot) =>
    s.profile as Record<string, Record<string, unknown>>;
  assertEquals(items((s) => (s.profile.logins as string[]).pop()), ["logins"]);
  assertEquals(items((s) => delete p(s).cookies["a.test sid jar6"]), [
    "cookies: a.test sid jar6",
  ]);
  assertEquals(items((s) => p(s).search.engine = "Bing"), ["search: engine"]);
  assertEquals(items((s) => s.profile.zoom = null), ["zoom"]);
  assertEquals(items((s) => s.profile.closedTabs = 1), [
    "closed tabs to reopen",
  ]);
  assertEquals(items((s) => delete p(s).userPrefs["hune.theme.mode"]), [
    "setting: hune.theme.mode",
  ]);
  // Its value is now the default: no longer written, still in force.
  assertEquals(
    items((s) => {
      delete p(s).userPrefs["hune.theme.mode"];
      s.profile.inForce = { "hune.theme.mode": "night" };
    }),
    [],
  );
  assertEquals(
    items((s) => {
      delete p(s).userPrefs["hune.theme.mode"];
      s.profile.inForce = { "hune.theme.mode": "system" };
    }),
    ["setting: hune.theme.mode"],
  );
  assertEquals(items((s) => s.stores["jar 0"] = ""), ["site data: jar 0"]);
  assertEquals(items((s) => s.private.runs = false), [
    "extension in private: runs",
  ]);
  // Shown now, not before: no loss.
  assertEquals(items((s) => s.private.button = true), []);
});

Deno.test("upgrade: what opens by itself is named, the What's new page is expected", () => {
  const after = made();
  after.surprises = {
    pages: ["about:newtab", "about:whatsnew", "about:welcome"],
    cards: ["hune-default-reminder"],
    bars: [],
    dialogs: [],
  };
  assertEquals(surprises(made(), after).map((l) => l.changed?.to), [
    "about:welcome",
    "hune-default-reminder",
  ]);
});

Deno.test("upgrade: the same pages in another order did not open by themselves", () => {
  const [before, after] = [made(), made()];
  before.surprises.pages = ["about:newtab", "about:settings"];
  after.surprises.pages = ["about:settings", "about:newtab"];
  assertEquals(surprises(before, after), []);
});

Deno.test("upgrade: a default this build changes is listed only when the user never set it", () => {
  const after = made();
  after.profile.hunePrefs = {
    "hune.theme.mode": "day",
    "hune.spaces.icons": true,
  };
  assertEquals(changedDefaults(made(), after).map((l) => l.item), [
    "default: hune.spaces.icons",
  ]);
});

Deno.test("upgrade: a user's setting is compared, never taken for Hune's own state", () => {
  const names = [
    ...Object.keys(SETTINGS),
    "network.trr.mode",
    "browser.safebrowsing.phishing.enabled",
    "browser.newtabpage.pinned",
    "browser.sessionstore.max_tabs_undo",
  ];
  assertEquals(names.filter((n) => OWN_STATE.test(n)), []);
});
