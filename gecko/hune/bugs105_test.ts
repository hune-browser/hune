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

Deno.test("#425: the launcher's links go back with the last window, whatever the order", () => {
  const firefox = () => ["firefox"];
  const AboutNewTab = { getTopSites: firefox };
  globalThis.ChromeUtils = { importESModule: () => ({ AboutNewTab }) };
  try {
    HuneLauncherLinks.addWindow();
    const shared = AboutNewTab.getTopSites;
    assert(shared !== firefox);
    HuneLauncherLinks.addWindow();
    HuneLauncherLinks.removeWindow();
    assertEquals(AboutNewTab.getTopSites, shared);
    HuneLauncherLinks.removeWindow();
    assertEquals(AboutNewTab.getTopSites, firefox);
  } finally {
    delete globalThis.ChromeUtils;
  }
});

Deno.test("#425: nothing of a window is put on Firefox's shared new tab module", () => {
  const links = read("browser-features/chrome/common/hune-launcher/links.ts");
  assert(!/AboutNewTab/.test(links));
});

Deno.test("#425: the Downloads page takes its view out of the list when it closes", () => {
  const js = read("hune/chrome/pages/downloads.js");
  assert(
    js.includes('addEventListener("unload", () => list.removeView(view));'),
  );
  assertEquals(js.match(/\.addView\(/g).length, 1);
});
