// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: the module is plain JavaScript for Gecko; the tabs here are partial states
import { assert, assertEquals } from "@std/assert";
import {
  emptyExtras,
  hasLink,
  isEmptyTab,
} from "./chrome/modules/HuneLinkStart.sys.mjs";

const tab = (url: string, more = {}) => ({
  pinned: false,
  selected: false,
  entries: [{ url }],
  ...more,
});
const link = { pinned: false, selected: true, entries: [] };

Deno.test("#405: a command line with an address", () => {
  assert(hasLink(["-osint", "-url", "https://a.test/"]));
  assert(hasLink(["https://a.test/"]));
  assert(!hasLink([]));
  assert(!hasLink(["-profile", "C:\\p", "-url"]));
});

Deno.test("#405: what counts as an empty tab", () => {
  assert(isEmptyTab(tab("about:newtab")));
  assert(!isEmptyTab(tab("about:newtab", { pinned: true })));
  assert(!isEmptyTab(tab("https://a.test/")));
  assert(!isEmptyTab({ entries: [], userTypedValue: "https://a.test/" }));
});

Deno.test("#405: empty tabs go only when nothing else was open", () => {
  assertEquals(emptyExtras([link, tab("about:newtab")]), [1]);
  assertEquals(
    emptyExtras([
      tab("https://p.test/", { pinned: true }),
      link,
      tab("about:newtab"),
    ]),
    [2],
  );
  assertEquals(
    emptyExtras([link, tab("about:newtab"), tab("https://a.test/")]),
    [],
  );
});

const read = (p: string) => Deno.readTextFileSync(new URL(p, import.meta.url));

Deno.test("#403: Settings reads the spaces store as pairs", () => {
  const js = read("./chrome/pages/settings.js");
  assert(!js.includes("store.data?.[id]"), "the store is not an object");
  assert(js.includes("new Map(Array.isArray(store.data) ? store.data : [])"));
});

Deno.test("#404: ads are named only with a blocker, in every language", () => {
  const theme = "../browser-features/chrome/common/hune-theme/";
  assert(read(theme + "layout.ts").includes("a?.isActive"));
  const locale = read(theme + "locale.ts");
  const count = (s: string) => locale.split(`"${s} Add more from`).length - 1;
  assertEquals(count("Hune blocks trackers."), 11);
});
