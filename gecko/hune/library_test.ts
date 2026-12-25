// SPDX-License-Identifier: MPL-2.0
//
// The logic of the history, bookmarks, downloads and passwords pages
// (hune/chrome/pages/library-core.js, design/refonte/PLAN.md T5): day
// headings, history periods, selecting a range, the plain wording of a
// download, bookmark counts, reused passwords. The file the pages load is the
// file tested.
//
//   deno test -A hune/library_test.ts

import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import * as path from "@std/path";

interface Core {
  dayHeading(
    d: Date,
    now: Date,
    lang: string,
    t: (s: string) => string,
  ): string[];
  periodRange(period: string, now: Date): (number | null)[];
  selectRange(ids: string[], anchor: string | null, target: string): string[];
  formatBytes(n: number, lang: string, t: (s: string) => string): string;
  describeDownload(
    d: Record<string, unknown>,
    lang: string,
    t: (s: string) => string,
  ): {
    state: string;
    detail: string;
    bad: boolean;
    percent?: number | null;
    name: string;
  };
  countBookmarks(n: unknown): number;
  flattenBookmarks(n: unknown): { uri: string }[];
  reusedLogins(l: { guid: string; password: string }[]): Set<string>;
  siteOf(origin: string): string;
  restorableBookmark(
    node: unknown,
    B: { TYPE_BOOKMARK: number; TYPE_FOLDER: number; TYPE_SEPARATOR: number },
  ): Record<string, unknown>;
  restorablePage(info: unknown): {
    url: string;
    title: string;
    visits: { date: Date; transition: number }[];
  };
}

const file = path.join(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "chrome",
  "pages",
  "library-core.js",
);
new Function(Deno.readTextFileSync(file))();
const core =
  (globalThis as unknown as { HuneLibraryCore: Core }).HuneLibraryCore;

const t = (s: string) => s;
const NOW = new Date(2026, 11, 5, 18, 0);

Deno.test("CA-01 : history day headings say Today, Yesterday, then the date", () => {
  assertEquals(core.dayHeading(NOW, NOW, "en", t)[0], "Today");
  assertEquals(
    core.dayHeading(new Date(2026, 11, 4, 22), NOW, "en", t)[0],
    "Yesterday",
  );
  const older = core.dayHeading(new Date(2026, 10, 20), NOW, "en", t);
  assertEquals(older[1], "");
  assertStringIncludes(older[0], "November");
  const past = core.dayHeading(new Date(2025, 10, 20), NOW, "en", t);
  assertStringIncludes(past[0], "2025");
});

Deno.test("CA-01 : a history period starts at midnight of its first day", () => {
  const midnight = new Date(2026, 11, 5).getTime();
  const day = 86400000;
  assertEquals(core.periodRange("all", NOW), [null, null]);
  assertEquals(core.periodRange("today", NOW), [midnight, null]);
  assertEquals(core.periodRange("yesterday", NOW), [midnight - day, midnight]);
  assertEquals(
    core.periodRange("week", NOW)[0],
    new Date(2026, 11, 5 - 6).getTime(),
  );
  assertEquals(
    core.periodRange("month", NOW)[0],
    new Date(2026, 11, 5 - 29).getTime(),
  );
});

Deno.test("CA-01 : Shift+click selects every line between two clicks", () => {
  const ids = ["a", "b", "c", "d", "e"];
  assertEquals(core.selectRange(ids, "b", "d"), ["b", "c", "d"]);
  assertEquals(core.selectRange(ids, "d", "b"), ["b", "c", "d"], "backwards");
  assertEquals(core.selectRange(ids, null, "c"), ["c"], "no anchor yet");
  assertEquals(core.selectRange(ids, "b", "zzz"), [], "a line that is gone");
});

Deno.test("CA-01 : a download size is written with the page's units", () => {
  const fr = (s: string) => ({ B: "o", KB: "Ko", MB: "Mo", GB: "Go" }[s] ?? s);
  assertEquals(core.formatBytes(640_000, "en", fr), "640 Ko");
  assertEquals(core.formatBytes(2_400_000, "en", fr), "2.4 Mo");
  assertEquals(core.formatBytes(184_000_000, "en", fr), "184 Mo");
  assertEquals(core.formatBytes(900, "en", fr), "900 o");
});

Deno.test("CA-01 : a running download shows its progress and time left", () => {
  const d = core.describeDownload(
    {
      target: { path: "C:\\Users\\me\\Downloads\\map.pdf" },
      source: { url: "https://trails.example/map.pdf" },
      hasProgress: true,
      totalBytes: 96_000_000,
      currentBytes: 38_000_000,
      speed: 4_000_000,
    },
    "en",
    t,
  );
  assertEquals(d.state, "running");
  assertEquals(d.name, "map.pdf");
  assertEquals(Math.round(d.percent ?? 0), 40);
  assertStringIncludes(d.detail, "{n} s left".replace("{n}", "15"));
  assertStringIncludes(d.detail, "trails.example");
});

Deno.test("CA-01 : a failed download says plainly what happened", () => {
  const lost = core.describeDownload(
    {
      target: { path: "/d/song.flac" },
      source: { url: "https://music.example/song.flac" },
      hasProgress: true,
      totalBytes: 100,
      currentBytes: 61,
      error: { becauseSourceFailed: true },
    },
    "en",
    t,
  );
  assertEquals(lost.state, "failed");
  assertEquals(lost.bad, true);
  assertEquals(
    lost.detail,
    "Failed: the connection was lost at 61 %".replace("{n}", "61"),
  );
  const disk = core.describeDownload(
    {
      target: { path: "/d/a.zip" },
      source: { url: "https://x.example/a.zip" },
      error: { becauseTargetFailed: true },
    },
    "en",
    t,
  );
  assertEquals(
    disk.detail,
    "Failed: the file could not be saved to your computer",
  );
});

Deno.test("CA-01 : a blocked download names the reason and is not a plain failure", () => {
  const bad = core.describeDownload(
    {
      target: { path: "/d/tool.exe" },
      source: { url: "https://x.example/tool.exe" },
      error: {
        becauseBlockedByReputationCheck: true,
        reputationCheckVerdict: "Malware",
      },
    },
    "en",
    t,
  );
  assertEquals(bad.state, "blocked");
  assertStringIncludes(bad.detail, "known to be dangerous");
  const rare = core.describeDownload(
    {
      target: { path: "/d/tool.exe" },
      source: { url: "https://x.example/tool.exe" },
      error: {
        becauseBlockedByReputationCheck: true,
        reputationCheckVerdict: "Uncommon",
      },
    },
    "en",
    t,
  );
  assertStringIncludes(rare.detail, "rarely downloaded");
});

Deno.test("CA-01 : finished and canceled downloads", () => {
  const done = core.describeDownload(
    {
      target: { path: "/d/r.pdf" },
      source: { url: "https://bakery.example/r.pdf" },
      succeeded: true,
      hasProgress: true,
      totalBytes: 640_000,
      currentBytes: 640_000,
    },
    "en",
    t,
  );
  assertEquals(done.state, "done");
  assertEquals(done.detail, "640 KB · bakery.example");
  const stop = core.describeDownload(
    {
      target: { path: "/d/r.pdf" },
      source: { url: "https://bakery.example/r.pdf" },
      canceled: true,
      stopped: true,
    },
    "en",
    t,
  );
  assertEquals(stop.state, "canceled");
});

Deno.test("CA-01 : bookmark counts leave folders out, and folders can be found", () => {
  const tree = {
    guid: "root",
    children: [
      { guid: "a", uri: "https://a.example" },
      {
        guid: "f",
        children: [
          { guid: "b", uri: "https://b.example" },
          { guid: "g", children: [{ guid: "c", uri: "https://c.example" }] },
          { guid: "empty", children: [] },
        ],
      },
    ],
  };
  assertEquals(core.countBookmarks(tree), 3);
  assertEquals(core.flattenBookmarks(tree).map((n) => n.uri), [
    "https://a.example",
    "https://b.example",
    "https://c.example",
  ]);
});

Deno.test("CA-01 : a password used on two sites is marked reused, a unique one is not", () => {
  const reused = core.reusedLogins([
    { guid: "1", password: "same" },
    { guid: "2", password: "other" },
    { guid: "3", password: "same" },
    { guid: "4", password: "" },
    { guid: "5", password: "" },
  ]);
  assertEquals([...reused].sort(), ["1", "3"], "empty passwords do not count");
  assertEquals(core.siteOf("https://www.example.org"), "example.org");
});

Deno.test("UX 06-1 : a deleted bookmark or folder comes back whole, as insertTree takes it", () => {
  const B = { TYPE_BOOKMARK: 1, TYPE_FOLDER: 2, TYPE_SEPARATOR: 3 };
  const folder = {
    guid: "f1",
    title: "Trip",
    type: "text/x-moz-place-container",
    dateAdded: 1_700_000_000_000_000,
    children: [
      {
        guid: "b1",
        title: "Map",
        type: "text/x-moz-place",
        uri: "https://map.example/",
      },
      { guid: "s1", title: "", type: "text/x-moz-place-separator" },
      {
        guid: "f2",
        title: "Hotels",
        type: "text/x-moz-place-container",
        children: [
          {
            guid: "b2",
            title: "Inn",
            type: "text/x-moz-place",
            uri: "https://inn.example/",
          },
        ],
      },
    ],
  };
  const out = core.restorableBookmark(folder, B) as {
    type: number;
    dateAdded: Date;
    children: {
      type: number;
      url?: string;
      guid: string;
      children?: unknown[];
    }[];
  };
  assertEquals(out.type, B.TYPE_FOLDER);
  assertEquals(out.dateAdded.getTime(), 1_700_000_000_000);
  assertEquals(out.children.map((c) => [c.guid, c.type]), [
    ["b1", B.TYPE_BOOKMARK],
    ["s1", B.TYPE_SEPARATOR],
    ["f2", B.TYPE_FOLDER],
  ]);
  assertEquals(out.children[0].url, "https://map.example/");
  assertEquals(
    out.children[2].children?.length,
    1,
    "an empty folder stays one too",
  );
  const empty = core.restorableBookmark(
    { guid: "f3", title: "Empty", type: "text/x-moz-place-container" },
    B,
  );
  assertEquals(empty.type, B.TYPE_FOLDER, "a folder with no children key");
  assertEquals(empty.children, []);
  const nested = core.restorableBookmark(
    {
      guid: "f4",
      title: "Outer",
      type: "text/x-moz-place-container",
      children: [{
        guid: "f5",
        title: "Inner",
        type: "text/x-moz-place-container",
      }],
    },
    B,
  ) as { children: { type: number; url?: string }[] };
  assertEquals(nested.children[0].type, B.TYPE_FOLDER, "an empty sub-folder");
  assertEquals(nested.children[0].url, undefined);
});

Deno.test("UX 06-1 : a removed history row comes back with every visit", () => {
  const d1 = new Date(2026, 11, 1);
  const d2 = new Date(2026, 11, 2);
  const page = core.restorablePage({
    url: new URL("https://a.example/x"),
    title: "A",
    visits: [
      { date: d1, transition: 1, referrer: null },
      { date: d2, transition: 5 },
    ],
  });
  assertEquals(page.url, "https://a.example/x");
  assertEquals(page.title, "A");
  assertEquals(page.visits, [
    { date: d1, transition: 1 },
    { date: d2, transition: 5 },
  ]);
});

// Thomas does not like the small wave over an empty list: the sentence alone.
// The gust line is for loading only.
Deno.test("empty lists and pages draw no wave over their words", () => {
  const read = (f: string) =>
    Deno.readTextFileSync(new URL(f, import.meta.url));
  for (
    const page of [
      "bookmarks",
      "downloads",
      "history",
      "passwords",
      "hune-test",
    ]
  ) {
    const html = read(`./chrome/pages/${page}.html`);
    assert(!html.includes('class="gust"'), `${page}.html`);
  }
  for (const css of ["pages/library", "pages/hune-test", "pages/base"]) {
    assert(!read(`./chrome/${css}.css`).includes(".gust"), `${css}.css`);
  }
  const box = read("./chrome/theme/topbar.css").split(
    "/* ------------------------------------------------------------ extensions panel */",
  )[1].split(
    "/* ------------------------------------------------------------",
  )[0];
  assert(
    !box.includes("::before") && !box.includes("url("),
    "extensions panel",
  );
});
