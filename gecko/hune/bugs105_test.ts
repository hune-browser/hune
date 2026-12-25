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
import { HuneLauncherLinks } from "./chrome/modules/HuneLauncherLinks.sys.mjs";
import { HuneWidgets } from "./chrome/modules/HuneWidgets.sys.mjs";

const read = (p) => Deno.readTextFileSync(new URL(`../${p}`, import.meta.url));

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

Deno.test("#425: Firefox's functions go back with the last window, whatever the order", async () => {
  const getTopSites = () => ["firefox"];
  const asked = [];
  const startQuery = (context) => asked.push(context);
  const AboutNewTab = { getTopSites };
  class UrlbarProviderTopSites {}
  UrlbarProviderTopSites.prototype.startQuery = startQuery;
  const provider = UrlbarProviderTopSites.prototype;
  const listeners = new Set();
  const watch = {
    addObserver: (_fn, topic) => listeners.add(topic),
    removeObserver: (_fn, topic) => listeners.delete(topic),
  };
  Object.assign(globalThis, {
    ChromeUtils: {
      importESModule: () => ({ AboutNewTab, UrlbarProviderTopSites }),
    },
    Services: { obs: watch },
    PlacesObservers: {
      addListener: ([type]) => listeners.add(type),
      removeListener: ([type]) => listeners.delete(type),
    },
  });
  try {
    HuneLauncherLinks.addWindow();
    const shared = AboutNewTab.getTopSites;
    assert(shared !== getTopSites);
    assertEquals(listeners.size, 3);
    HuneLauncherLinks.addWindow();
    HuneLauncherLinks.removeWindow();
    assertEquals(AboutNewTab.getTopSites, shared);
    await provider.startQuery({ isPrivate: true });
    await provider.startQuery({ isPrivate: false });
    assertEquals(asked, [{ isPrivate: false }]);
    HuneLauncherLinks.removeWindow();
    assertEquals(AboutNewTab.getTopSites, getTopSites);
    assertEquals(provider.startQuery, startQuery);
    assertEquals(listeners.size, 0);
  } finally {
    for (const k of ["ChromeUtils", "Services", "PlacesObservers"]) {
      delete globalThis[k];
    }
  }
});

Deno.test("#425: a window puts nothing of its own on Firefox's shared modules", () => {
  const links = read("browser-features/chrome/common/hune-launcher/links.ts");
  assert(!/AboutNewTab|UrlbarProvider|prototype/.test(links));
});

Deno.test("#425: the Downloads page takes its view out of the list when it closes", () => {
  const js = read("hune/chrome/pages/downloads.js");
  assert(
    js.includes('addEventListener("unload", () => list.removeView(view));'),
  );
  assertEquals(js.match(/\.addView\(/g).length, 1);
});

Deno.test("#425: a button shared by the windows calls the window it is in", () => {
  let widget;
  const CustomizableUI = { createWidget: (w) => widget = w };
  globalThis.ChromeUtils = { importESModule: () => ({ CustomizableUI }) };
  try {
    const calls = [];
    const functions = (name) => ({
      onCreated: () => calls.push(`${name} created`),
      onViewShowing: () => calls.push(`${name} showing`),
    });
    const [a, b, c] = [{}, {}, {}];
    HuneWidgets.bind(a, "button", functions("a"));
    HuneWidgets.createView("button", "panel", "nav-bar");
    HuneWidgets.bind(b, "button", functions("b"));
    widget.onCreated({ ownerGlobal: a });
    widget.onViewShowing({ target: { ownerGlobal: b } });
    // A window whose functions are not there yet.
    widget.onCreated({ ownerGlobal: c });
    assertEquals(calls, ["a created", "b showing"]);
  } finally {
    delete globalThis.ChromeUtils;
  }
});

Deno.test("#425: every language's fallback is the one line the window reads", () => {
  const config = read("i18n/config.ts");
  assert(!config.includes("@std/toml"));
  const line = /JSON\s*\.parse\(\/(.+)\/m\.exec/.exec(config)[1];
  const folder = new URL("../i18n/", import.meta.url);
  let languages = 0;
  for (const e of Deno.readDirSync(folder)) {
    if (!e.isDirectory) continue;
    const text = Deno.readTextFileSync(new URL(`${e.name}/_meta.toml`, folder));
    const list = JSON.parse(new RegExp(line, "m").exec(text)[1]);
    assert(list.length > 0 && list.every((l) => typeof l === "string"), e.name);
    languages++;
  }
  assert(languages >= 12);
});
