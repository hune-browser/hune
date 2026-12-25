// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: the module is plain JavaScript for Gecko; the tabs here are partial states
import { assert, assertEquals } from "@std/assert";
import {
  hasDocument,
  isEmptyTab,
  linkUrls,
  neverLoaded,
  normalWindows,
  replaceable,
  startPlan,
} from "./chrome/modules/HuneLinkStart.sys.mjs";
import {
  type CtrlTab,
  installShiftTab,
} from "../browser-features/chrome/common/hune-tabs/ctrltab.ts";

const tab = (url, more = {}) => ({ url, entries: [{ url }], ...more });
const empty = (more = {}) => tab("about:newtab", more);
const LINK = "https://link.test/";
const loading = {
  url: "about:blank",
  entries: [],
  userTypedValue: LINK,
  selected: true,
};
const drops = (windows, urls = [LINK]) => startPlan(windows, urls).drop;

Deno.test("#405: the addresses of a command line", () => {
  assertEquals(linkUrls(["-osint", "-url", LINK]), [LINK]);
  assertEquals(linkUrls([LINK, "-url", "b.test"]), [LINK, "b.test"]);
  assertEquals(linkUrls(["-profile", "C:\\p", "-url"]), []);
});

Deno.test("#405: empty tabs go when nothing else was open", () => {
  assertEquals(startPlan([[loading, empty()]], [LINK]), {
    link: [[0, 0]],
    drop: [[0, 1]],
  });
  const pinned = tab("https://p.test/", { pinned: true });
  assertEquals(drops([[pinned, loading, empty()]]), [[0, 2]]);
  assertEquals(drops([[loading, empty()], [empty({ selected: true })]]), [
    [0, 1],
    [1, 0],
  ]);
  assertEquals(drops([[loading, empty(), tab("https://a.test/")]]), []);
});

Deno.test("#405: a page in any window keeps every New Tab", () => {
  const second = [tab("https://a.test/", { selected: true }), empty()];
  assertEquals(drops([[loading, empty()], second]), []);
});

Deno.test("#405: a tab in a folder is not empty", () => {
  assert(!isEmptyTab(empty({ inFolder: true })));
  assertEquals(drops([[loading, empty(), empty({ inFolder: true })]]), []);
});

Deno.test("#405: several links are all link tabs", () => {
  const other = "https://other.test/";
  const second = tab(other);
  assertEquals(startPlan([[loading, second, empty()]], [LINK, other]), {
    link: [[0, 0], [0, 1]],
    drop: [[0, 2]],
  });
  // A restored tab of the same address, not loaded, is a real page.
  assertEquals(drops([[loading, tab(LINK, { pending: true }), empty()]]), []);
});

Deno.test("#405: what a download by link left keeps no New Tab", () => {
  const left = {
    url: "about:blank",
    entries: [{ url: "about:blank" }],
    userTypedValue: "https://d.test/a.zip",
    pending: true,
  };
  assert(neverLoaded(left));
  assert(!neverLoaded({ ...left, pending: false }), "still loading");
  assertEquals(drops([[loading, left, empty()]]), [[0, 2]]);
});

Deno.test("#405: the link's page is there once its document is", () => {
  assert(!hasDocument(loading));
  assert(!hasDocument(empty()), "a download's tab is closed: nothing loaded");
  assert(hasDocument(tab(LINK)));
});

Deno.test("#405: private windows and popups do not count", () => {
  const win = (name, more = {}) => ({
    name,
    toolbar: { visible: true },
    ...more,
  });
  const all = [
    win("private", { private: true }),
    win("popup", { toolbar: { visible: false } }),
    win("normal"),
  ];
  assertEquals(
    normalWindows(all, (w) => !!w.private).map((w) => w.name),
    ["normal"],
  );
});

Deno.test("#405: running, only the single empty tab is replaced", () => {
  assert(replaceable([[empty()]], 0));
  assert(replaceable([[empty()], [empty()]], 0));
  assert(!replaceable([[empty()], [tab("https://a.test/")]], 0));
  assert(!replaceable([[empty(), empty()]], 0));
  assert(!replaceable([[empty({ inFolder: true })]], 0));
  assert(!replaceable([[empty()]], -1));
});

// ---------------------------------------------------------------------------
// #424: Ctrl+Shift+Tab with the switcher closed, and the command palette in
// the languages it was left in English.

function switcher(tabs: string[], canOpen = false) {
  const log: string[] = [];
  const button = { hidden: true };
  const ctrlTab: CtrlTab = {
    previews: [...tabs.map(() => ({ hidden: false })), button],
    showAllButton: button,
    _selectedIndex: -1,
    open() {
      log.push("open");
      this._selectedIndex = 1;
    },
    showAllTabs: (e) => void log.push(`menu ${e}`),
  };
  const gBrowser = {
    visibleTabs: tabs,
    selectedTab: tabs[0],
    warmupTab: () => {},
  };
  const stop = installShiftTab({
    ctrlTab,
    gTabsPanel: { canOpen },
    gBrowser,
    document: { addEventListener: (t: string) => void log.push(`listen ${t}`) },
  });
  return { ctrlTab, gBrowser, log, stop };
}

Deno.test("Ctrl+Shift+Tab opens the switcher on the previous tab (#424)", () => {
  const { ctrlTab, log } = switcher(["a", "b", "c", "d"]);
  ctrlTab.showAllTabs("shift-tab");
  assertEquals(log, ["listen keyup", "open"]);
  assertEquals(ctrlTab._selectedIndex, 3);
});

Deno.test("Ctrl+Shift+Tab with two tabs changes tab; the other ways in keep Firefox's menu (#424)", () => {
  const two = switcher(["a", "b"]);
  two.ctrlTab.showAllTabs("shift-tab");
  assertEquals(two.gBrowser.selectedTab, "b");
  two.ctrlTab.showAllTabs("ctrltab-key-find");
  assertEquals(two.log.at(-1), "menu ctrltab-key-find");
  two.stop();
  two.ctrlTab.showAllTabs("shift-tab");
  assertEquals(two.log.at(-1), "menu shift-tab");
});

/** The strings of one language's browser-chrome.json, by dotted key. */
function chromeStrings(locale: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (node: object, prefix: string) => {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === "string") out.set(prefix + k, v);
      else walk(v as object, `${prefix}${k}.`);
    }
  };
  const file = new URL(
    `../i18n/${locale}/browser-chrome.json`,
    import.meta.url,
  );
  walk(JSON.parse(Deno.readTextFileSync(file)), "");
  return out;
}

/** Palette strings that read the same as English in some language. */
const SAME_AS_ENGLISH =
  /\.(navigation|page|tabs|zoom|downloads|floorp|openUrlStepPlaceholder|shortcutLabel|shortcutWithArgsLabel)$/;

Deno.test("the command palette is in the interface's language (#424)", () => {
  const english = chromeStrings("en-US");
  const palette = [...english.keys()].filter((k) =>
    /^commandPalette\.|^mouseGesture\.(actions|descriptions)\./.test(k)
  );
  // Floorp's earlier English, which en-US has since reworded ("Workspace").
  const old =
    /Workspace Default|Uses the workspace|to (Next|Previous) Workspace|Workspaces Preferences|^Scroll (Up|Down)$|^Workspaces$/;
  const left: string[] = [];
  for (
    const locale of [
      "fr-FR",
      "de-DE",
      "es-ES",
      "it-IT",
      "pt-BR",
      "ru-RU",
      "zh-CN",
      "ja-JP",
      "ko-KR",
      "hi-IN",
      "ar-SA",
    ]
  ) {
    const own = chromeStrings(locale);
    for (const key of palette) {
      const value = own.get(key);
      if (
        value === undefined || old.test(value) ||
        (value === english.get(key) && !SAME_AS_ENGLISH.test(key))
      ) {
        left.push(`${locale} ${key}`);
      }
    }
  }
  assertEquals(left, []);
});

Deno.test("every built-in language has Floorp's strings under the code it is asked for (#424)", () => {
  const read = (path: string) =>
    Deno.readTextFileSync(new URL(path, import.meta.url));
  const map = read(
    "../browser-features/modules/modules/i18n/I18n-Utils.sys.mts",
  ).match(/localeMap: Record<string, string> = \{([\s\S]*?)\n {2}\};/)![1];
  const regions = new Map(
    [...map.matchAll(/^\s*(\w+): "([\w-]+)"/gm)].map((m) => [m[1], m[2]]),
  );
  const packs: { locale: string }[] = JSON.parse(read("./langpacks.lock.json"))
    .locales;
  assertEquals(
    packs.map((p) => regions.get(p.locale) ?? p.locale).filter((l) => {
      try {
        chromeStrings(l);
        return false;
      } catch {
        return true;
      }
    }),
    [],
  );
});
