// SPDX-License-Identifier: MPL-2.0
//
// Tests of the importer (hune/chrome/modules/HuneImportCore.mjs, the very
// file Hune loads, and pages/import.js): history limited and chunked,
// passwords never asking for a file on their own, extensions of
// Firefox-family and Chromium profiles. Every fixture is made by hand: no
// real profile is read.
//
//   deno test -A hune/import_test.ts

import { assert, assertEquals, assertNotEquals } from "@std/assert";
import * as path from "@std/path";
import {
  addressesAllowed,
  amoApiUrl,
  amoEquivalent,
  amoPackageUrl,
  ARC_DEFAULT_PROFILE,
  ARC_PACKAGE_PREFIX,
  arcBookmarksSkipped,
  arcImportPlan,
  arcKeyDigest,
  arcSidebarBeside,
  arcSpacesOutcome,
  arcTabKey,
  arcUserDataCandidates,
  bestIcon,
  browserKeyOfProgId,
  chooseJars,
  chromiumAesKey,
  chromiumCipher,
  chromiumCookieValue,
  chromiumExtension,
  chromiumExtensionName,
  chromiumPasswordsViaCsv,
  chromiumSameSite,
  chromiumSchemeMap,
  chromiumSessionTabs,
  chromiumTabsOutcome,
  chromiumTimeMs,
  containerName,
  createIconTally,
  createPasswordStep,
  dataUrlOf,
  extensionOffer,
  extensionsToInstall,
  fetchIcons,
  filterExtensions,
  firefoxExtensionList,
  firefoxExtensions,
  geckoBookmarkTree,
  HISTORY_DAYS_DEFAULT,
  HISTORY_PAGE_ROWS,
  hostAllowed,
  ICON_CONCURRENCY,
  iconCandidates,
  iconOutcome,
  iconPassPhase,
  iconRequestAllowed,
  iconRowCount,
  iconRowPhase,
  iconRowState,
  iconTargets,
  IMPORT_CAPABILITIES,
  importCapabilities,
  importedNames,
  importHistory,
  importStepAction,
  inBackground,
  installOne,
  installQuietly,
  isAmoUrl,
  isLoopbackAddress,
  isLoopbackHost,
  isPublicAddress,
  isPublicHost,
  isSigninPermission,
  jarKept,
  linkSpacesRows,
  mapArcSidebar,
  MAX_VISITS_PER_PAGE,
  mergeArcSeen,
  newArcSalt,
  newestSessionFiles,
  normalizePasswordCsv,
  operaBookmarks,
  parseArcSidebar,
  parseIconLinks,
  rankSources,
  readBounded,
  readSnss,
  RECENT_USE_DAYS,
  rowState,
  rowToUntick,
  sameSiteRedirect,
  secondJars,
  skippedForSpaces,
  snappyUncompress,
  sniffImage,
  SNSS_MAX_BYTES,
  SNSS_MAX_COMMANDS,
  SNSS_MAX_FILES,
  snssTabs,
  storageOrigin,
  storageValue,
  storedJar,
  summarize,
  toMs,
  topFolder,
  uniqueNames,
  unseenArcTabs,
  vivaldiSpaces,
  vivaldiWorkspaces,
} from "./chrome/modules/HuneImportCore.mjs";
import { MAX_TABS } from "./chrome/modules/HuneFirstRun.sys.mjs";
import {
  chromiumSession,
  chromiumSessionTabs as expectedChromiumTabs,
  GROUP,
  OTHER_GROUP,
  Snss,
  vivaldiPreferences,
  vivaldiSession,
  vivaldiSpacesTabs,
} from "./snss_fixture.ts";

const NOW = Date.UTC(2026, 11, 5, 12);
const DAY = 864e5;
const TRANSITIONS = { all: { LINK: 1, TYPED: 2 }, link: 1 };

interface Row {
  id?: number;
  url: string;
  title: string;
  date: number;
  type: number;
}

/** `n` visits spread evenly over `spanDays`, newest first, hand-made. */
function visits(n: number, spanDays: number, pages = n): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < n; i++) {
    const ms = NOW - (i / n) * spanDays * DAY;
    rows.push({
      url: `https://site${i % pages}.example/page`,
      title: `Page ${i % pages}`,
      date: ms * 1000,
      type: i % 2 ? 1 : 2,
    });
  }
  return rows;
}

/** The history table as a source would answer it, paged on (date, id). */
function source(rows: Row[]) {
  const sorted = rows.map((r, i) => ({ ...r, id: r.id ?? i + 1 })).sort((
    a,
    b,
  ) => b.date - a.date || b.id - a.id);
  return (
    since: number,
    after: { date: number; id: number },
    limit: number,
  ) =>
    Promise.resolve(
      sorted.filter((r) =>
        r.date > since &&
        (r.date < after.date || (r.date === after.date && r.id < after.id))
      ).slice(0, limit),
    );
}

function sink() {
  const pages: Array<{ url: string; visits: unknown[] }> = [];
  return {
    pages,
    insertMany: (batch: typeof pages) => {
      pages.push(...batch);
      return Promise.resolve();
    },
    insert: (page: (typeof pages)[number]) => {
      pages.push(page);
      return Promise.resolve();
    },
  };
}

const noYield = () => Promise.resolve();

Deno.test("CA-01 : history is limited to 90 days by default", async () => {
  assertEquals(HISTORY_DAYS_DEFAULT, 90);
  // One visit a day for 400 days: 90 of them are recent enough.
  const rows = visits(400, 400);
  const out = sink();
  const added = await importHistory({
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  assertEquals(added, 90);
  const oldest = Math.min(
    ...out.pages.flatMap((p) =>
      (p.visits as Array<{ date: Date }>).map((v) => v.date.getTime())
    ),
  );
  assert(oldest > NOW - 90 * DAY - 1000);
});

Deno.test("CA-01 : choosing everything imports all of it", async () => {
  const rows = visits(400, 400);
  const out = sink();
  const added = await importHistory({
    days: null,
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  assertEquals(added, 400);
});

Deno.test("CA-01 : many visits of a page keep at most 20, across chunks", async () => {
  const rows = visits(HISTORY_PAGE_ROWS * 3, 80, 1);
  const out = sink();
  await importHistory({
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  const total = out.pages.reduce((n, p) => n + p.visits.length, 0);
  assertEquals(total, MAX_VISITS_PER_PAGE);
});

Deno.test("CA-01 : bad addresses and unknown visit types are handled", async () => {
  const rows: Row[] = [
    { url: "javascript:alert(1)", title: "x", date: NOW * 1000 - 5, type: 1 },
    { url: "https://ok.example/", title: "ok", date: NOW * 1000 - 4, type: 99 },
    { url: "not a url", title: "x", date: NOW * 1000 - 3, type: 1 },
  ];
  const out = sink();
  const added = await importHistory({
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  assertEquals(added, 1);
  assertEquals(
    (out.pages[0].visits[0] as { transition: number }).transition,
    1,
  );
});

Deno.test("CA-01 : a rejected batch falls back to one page at a time", async () => {
  const rows = visits(10, 10);
  const kept: string[] = [];
  const added = await importHistory({
    now: NOW,
    fetchRows: source(rows),
    transitions: TRANSITIONS,
    yieldNow: noYield,
    insertMany: () => Promise.reject(new Error("one bad page")),
    insert: (page: { url: string }) => {
      if (page.url.includes("site3.")) return Promise.reject(new Error("bad"));
      kept.push(page.url);
      return Promise.resolve();
    },
  });
  assertEquals(added, 9);
  assertEquals(kept.length, 9);
});

Deno.test("CA-01 : the import runs in chunks and gives the thread back", async () => {
  const rows = visits(100_000, 80, 20_000);
  const out = sink();
  let yields = 0;
  let longest = 0;
  let last = performance.now();
  const progress: number[] = [];
  await importHistory({
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: () => {
      const n = performance.now();
      longest = Math.max(longest, n - last);
      yields++;
      return new Promise((r) =>
        setTimeout(() => {
          last = performance.now();
          r(undefined);
        }, 0)
      );
    },
    onProgress: (n: number) => progress.push(n),
  });
  // A step is a batch of 500 pages or a page of 4,000 rows: never one block.
  assert(yields >= 40, `only ${yields} hand-backs`);
  assert(longest < 250, `a step blocked for ${longest.toFixed(0)} ms`);
  assertEquals(progress.at(-1), 20_000);
  assert(progress.every((n, i) => i === 0 || n >= progress[i - 1]));
  console.log(
    `[import] 100,000 entries: ${yields} hand-backs, longest step ${
      longest.toFixed(1)
    } ms (JS side only)`,
  );
});

/**
 * The importer before this change, as it was: 180 days, up to 200,000 rows
 * read at once, one single pass, every row of the source held in memory,
 * no hand-back.
 */
async function importHistoryBefore(rows: Row[]) {
  const since = (NOW - 180 * DAY) * 1000;
  const all = rows.filter((r) => r.date > since).slice(0, 200_000);
  const pages = new Map<string, { url: string; visits: unknown[] }>();
  for (const r of all) {
    let page = pages.get(r.url);
    if (!page) {
      page = { url: r.url, visits: [] };
      pages.set(r.url, page);
    }
    if (page.visits.length >= 20) continue;
    page.visits.push({
      date: new Date(Math.floor(r.date / 1000)),
      transition: 1,
    });
  }
  const list = [...pages.values()];
  const out = sink();
  for (let i = 0; i < list.length; i += 500) {
    await out.insertMany(list.slice(i, i + 500));
  }
  return out.pages.length;
}

Deno.test("CA-01 : measured, 100,000 hand-made entries, before and after", async () => {
  // 100,000 visits over 400 days, 30,000 different pages.
  const rows = visits(100_000, 400, 30_000);
  let t = performance.now();
  const before = await importHistoryBefore(rows);
  const beforeMs = performance.now() - t;
  t = performance.now();
  const out = sink();
  const after = await importHistory({
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  const afterMs = performance.now() - t;
  const everything = await importHistory({
    days: null,
    now: NOW,
    fetchRows: source(rows),
    ...sink(),
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  assertNotEquals(before, 0);
  assert(after < before, "90 days brings fewer pages than 180 days");
  assert(everything >= before);
  console.log(
    `[import] 100,000 hand-made entries (400 days), JS side with an instant fake store: before ${
      beforeMs.toFixed(0)
    } ms for ${before} pages (180 days, one block); after ${
      afterMs.toFixed(0)
    } ms for ${after} pages (90 days, chunks); everything ${everything} pages`,
  );
});

Deno.test("CA-02 : the passwords step opens no file picker on its own", async () => {
  let picked = 0;
  const events: Array<[string, unknown, unknown]> = [];
  const step = createPasswordStep({
    pick: () => {
      picked++;
      return Promise.resolve(null);
    },
    importCsv: () => Promise.resolve({ added: 0, updated: 0 }),
    report: (k: string, s: unknown, d: unknown) => events.push([k, s, d]),
    text: { skipped: "Skipped", unreadable: "Unreadable" },
  });
  assertEquals(picked, 0);
  assertEquals(events, [["passwords", "skipped", "Skipped"]]);
  // Nothing is chosen when the user clicks: still skipped, not an error.
  assertEquals(await step.choose(), null);
  assertEquals(picked, 1);
  assertEquals(events.at(-1), ["passwords", "skipped", "Skipped"]);
  assert(events.every(([, state]) => state !== false));
});

Deno.test("CA-02 : a chosen file is imported; an unreadable one is an error", async () => {
  const events: Array<[string, unknown, unknown]> = [];
  const ok = createPasswordStep({
    pick: () => Promise.resolve("C:\\fixture\\pw.csv"),
    importCsv: () => Promise.resolve({ added: 3, updated: 1 }),
    report: (k: string, s: unknown, d: unknown) => events.push([k, s, d]),
    text: { skipped: "Skipped", unreadable: "Unreadable" },
  });
  const r = await ok.choose();
  assertEquals(r, { path: "C:\\fixture\\pw.csv", added: 3, updated: 1 });
  assertEquals(events.at(-1), ["passwords", true, 4]);

  const bad = createPasswordStep({
    pick: () => Promise.resolve("C:\\fixture\\bad.csv"),
    importCsv: () => Promise.reject(new Error("no")),
    report: (k: string, s: unknown, d: unknown) => events.push([k, s, d]),
    text: { skipped: "Skipped", unreadable: "Unreadable" },
  });
  assertEquals(await bad.choose(), null);
  assertEquals(events.at(-1), ["passwords", false, "Unreadable"]);
});

Deno.test("CA-03 : lists the extensions of a hand-made Firefox-family profile", () => {
  const profile = JSON.stringify({
    schemaVersion: 36,
    addons: [
      {
        id: "uBlock0@raymondhill.net",
        type: "extension",
        location: "app-profile",
        defaultLocale: { name: "uBlock Origin" },
      },
      {
        id: "{446900e4-71c2-419f-a6a7-df9c091e268b}",
        type: "extension",
        location: "app-profile",
        defaultLocale: { name: "Bitwarden" },
      },
      {
        id: "dark@theme",
        type: "theme",
        location: "app-profile",
        defaultLocale: { name: "Dark" },
      },
      {
        id: "pip@mozilla.org",
        type: "extension",
        location: "app-builtin",
        defaultLocale: { name: "Picture" },
      },
      {
        id: "off@x",
        type: "extension",
        location: "app-profile",
        userDisabled: true,
        defaultLocale: { name: "Off" },
      },
      {
        id: "hidden@x",
        type: "extension",
        location: "app-profile",
        hidden: true,
        defaultLocale: { name: "Hidden" },
      },
      {
        id: "dup@x",
        type: "extension",
        location: "app-profile",
        defaultLocale: { name: "Dup" },
      },
      {
        id: "dup@x",
        type: "extension",
        location: "app-profile",
        defaultLocale: { name: "Dup" },
      },
    ],
  });
  assertEquals(firefoxExtensions(profile), [
    { id: "{446900e4-71c2-419f-a6a7-df9c091e268b}", name: "Bitwarden" },
    { id: "dup@x", name: "Dup" },
    { id: "uBlock0@raymondhill.net", name: "uBlock Origin" },
  ]);
  assertEquals(firefoxExtensions("not json"), []);
  assertEquals(firefoxExtensions("{}"), []);
});

Deno.test("CA-03 : an install comes only from addons.mozilla.org", () => {
  assertEquals(
    amoApiUrl("uBlock0@raymondhill.net"),
    "https://addons.mozilla.org/api/v5/addons/addon/uBlock0%40raymondhill.net/",
  );
  const good = {
    current_version: {
      file: {
        url: "https://addons.mozilla.org/firefox/downloads/file/1/x.xpi",
      },
    },
  };
  assertEquals(
    amoPackageUrl(good),
    "https://addons.mozilla.org/firefox/downloads/file/1/x.xpi",
  );
  for (
    const url of [
      "http://addons.mozilla.org/x.xpi",
      "https://evil.example/x.xpi",
      "https://addons.mozilla.org.evil.example/x.xpi",
      "file:///C:/x.xpi",
    ]
  ) {
    assertEquals(amoPackageUrl({ current_version: { file: { url } } }), null);
  }
  assertEquals(amoPackageUrl({}), null);
});

Deno.test("CA-03 : Chromium extensions are listed by name only", () => {
  assertEquals(
    chromiumExtensionName({ name: "Dark Reader" }, null),
    "Dark Reader",
  );
  assertEquals(
    chromiumExtensionName(
      { name: "__MSG_appName__" },
      { appname: { message: "Grammar helper" } },
    ),
    "Grammar helper",
  );
  assertEquals(chromiumExtensionName({ name: "__MSG_appName__" }, null), null);
  assertEquals(chromiumExtensionName({ name: "T", theme: {} }, null), null);
  assertEquals(chromiumExtensionName(null, null), null);
  assertEquals(uniqueNames(["b", "a", null, "b"]), ["a", "b"]);
});

Deno.test("CA-03 : the install offer, the history choice and the extension names have their styles", () => {
  const dir = path.join(
    path.dirname(path.fromFileUrl(import.meta.url)),
    "chrome",
    "pages",
  );
  const css = Deno.readTextFileSync(path.join(dir, "import.css"));
  const js = Deno.readTextFileSync(path.join(dir, "import.js"));
  for (
    const cls of [
      "imp-ext",
      "imp-ext-list",
      "imp-ext-item",
      "imp-ext-name",
      "imp-history",
      "imp-password",
    ]
  ) {
    assert(css.includes("." + cls), `${cls} has no style`);
    assert(js.includes(`"${cls}"`), `${cls} is not drawn`);
  }
  // No colour of its own: the importer uses the page's tokens.
  assert(js.includes("HuneImportExtensions"));
  // A system module has no setTimeout: the page gives the timer.
  assert(js.includes("yieldNow: () => new Promise((r) => setTimeout(r, 0))"));
});

Deno.test("CA-01 : visits sharing a date at the edge of a page are all kept", async () => {
  // Three pages' worth of visits, every one on the same microsecond: a
  // page boundary falls in the middle of the tie.
  const n = HISTORY_PAGE_ROWS * 2 + 7;
  const rows: Row[] = [];
  for (let i = 0; i < n; i++) {
    rows.push({
      id: i + 1,
      url: `https://tie${i}.example/`,
      title: "t",
      date: (NOW - 1000) * 1000,
      type: 1,
    });
  }
  const out = sink();
  const added = await importHistory({
    now: NOW,
    fetchRows: source(rows),
    ...out,
    transitions: TRANSITIONS,
    yieldNow: noYield,
  });
  assertEquals(added, n);
  assertEquals(new Set(out.pages.map((p) => p.url)).size, n);
});

// ---- installOne, with a fake AddonManager and fetch

const AMO_API = "https://addons.mozilla.org/api/v5/addons/addon/dark%40x/";
const XPI = "https://addons.mozilla.org/firefox/downloads/file/1/dark.xpi";
const CDN = "https://addons.cdn.mozilla.net/user-media/addons/1/dark.xpi";

type Listener = Record<string, (inst: unknown) => void>;

/** What happens after the install starts: the add-on id it carries, and
 * whether the user accepts the permissions panel. */
function fakeAddons(
  opts: { installed?: boolean; carries?: string; accept?: boolean } = {},
) {
  const log = {
    installed: false,
    cancelled: false,
    shown: 0,
    urls: [] as string[],
  };
  const accept = opts.accept ?? true;
  const AddonManager = {
    getAddonByID: () =>
      Promise.resolve(opts.installed ? { id: "dark@x" } : null),
    getInstallForURL: (url: string) => {
      log.urls.push(url);
      const listeners: Listener[] = [];
      const inst = {
        addon: { id: opts.carries ?? "dark@x" },
        addListener: (l: Listener) => listeners.push(l),
        cancel: () => {
          log.cancelled = true;
          listeners.forEach((l) => l.onInstallCancelled?.(inst));
        },
        run: () => {
          listeners.forEach((l) => l.onDownloadEnded?.(inst));
          if (log.cancelled) return;
          log.shown++;
          if (!accept) {
            listeners.forEach((l) => l.onInstallCancelled?.(inst));
            return;
          }
          log.installed = true;
          listeners.forEach((l) => l.onInstallEnded?.(inst));
        },
      };
      return Promise.resolve(inst);
    },
    installAddonFromWebpage: (
      _mime: string,
      _browser: unknown,
      _principal: unknown,
      inst: { run: () => void },
    ) => inst.run(),
  };
  return { AddonManager, log };
}

function fakeFetch(
  routes: Record<string, { ok?: boolean; url?: string; body?: unknown }>,
) {
  return (url: string) => {
    const r = routes[url];
    if (!r) {
      return Promise.resolve({
        ok: false,
        url,
        json: () => Promise.resolve({}),
      });
    }
    return Promise.resolve({
      ok: r.ok ?? true,
      url: r.url ?? url,
      json: () => Promise.resolve(r.body ?? {}),
    });
  };
}

const API_OK = { body: { current_version: { file: { url: XPI } } } };
const deps = (
  addons: ReturnType<typeof fakeAddons>,
  routes: Parameters<typeof fakeFetch>[0],
) => ({
  AddonManager: addons.AddonManager,
  fetch: fakeFetch(routes),
  browser: { tab: 1 },
  principal: {},
});

Deno.test("CA-03 : installOne installs through the panel when everything matches", async () => {
  const a = fakeAddons();
  const r = await installOne(
    "dark@x",
    deps(a, { [AMO_API]: API_OK, [XPI]: { url: CDN } }),
  );
  assertEquals(r, "installed");
  assertEquals(a.log.shown, 1, "the permissions panel was shown");
  assertEquals(a.log.urls, [CDN], "installed from the final Mozilla address");
});

Deno.test("CA-03 : installOne cancels a package that carries another id, never installing it", async () => {
  const a = fakeAddons({ carries: "evil@x" });
  const r = await installOne(
    "dark@x",
    deps(a, { [AMO_API]: API_OK, [XPI]: { url: CDN } }),
  );
  assertEquals(r, "mismatch");
  assertEquals(a.log.cancelled, true);
  assertEquals(a.log.installed, false);
  assertEquals(a.log.shown, 0, "no panel for an add-on that was not asked for");
});

Deno.test("CA-03 : installOne refuses a redirect to another host", async () => {
  // The API answer ends elsewhere.
  let a = fakeAddons();
  assertEquals(
    await installOne(
      "dark@x",
      deps(a, { [AMO_API]: { ...API_OK, url: "https://evil.example/api" } }),
    ),
    "refused",
  );
  assertEquals(a.log.urls, []);
  // The package redirects away from Mozilla.
  a = fakeAddons();
  assertEquals(
    await installOne(
      "dark@x",
      deps(a, {
        [AMO_API]: API_OK,
        [XPI]: { url: "https://evil.example/x.xpi" },
      }),
    ),
    "refused",
  );
  assertEquals(a.log.urls, [], "nothing was handed to the add-on manager");
  assertEquals(a.log.installed, false);
  assert(!isAmoUrl("https://evil.example/x.xpi"));
});

Deno.test("CA-03 : installOne says already when the add-on is there", async () => {
  const a = fakeAddons({ installed: true });
  assertEquals(await installOne("dark@x", deps(a, {})), "already");
  assertEquals(a.log.urls, []);
});

Deno.test("CA-03 : installOne says unavailable when AMO has no such add-on", async () => {
  let a = fakeAddons();
  assertEquals(
    await installOne("dark@x", deps(a, { [AMO_API]: { ok: false } })),
    "unavailable",
  );
  a = fakeAddons();
  assertEquals(
    await installOne("dark@x", deps(a, { [AMO_API]: { body: {} } })),
    "unavailable",
  );
  assertEquals(a.log.installed, false);
});

Deno.test("CA-03 : installOne reports a refusal in the permissions panel", async () => {
  const a = fakeAddons({ accept: false });
  const r = await installOne(
    "dark@x",
    deps(a, { [AMO_API]: API_OK, [XPI]: { url: CDN } }),
  );
  assertEquals(r, "cancelled");
  assertEquals(a.log.installed, false);
});

Deno.test("CA-12 : a step's report is a row state; the summary counts what came in", () => {
  assertEquals(rowState(null), "running");
  assertEquals(rowState("skipped"), "skipped");
  assertEquals(rowState(true), "done");
  assertEquals(rowState(false), "failed");
  assertEquals(
    summarize([
      { state: "done", count: 12 },
      { state: "done", count: NaN },
      { state: "done", count: 3000 },
      { state: "failed", count: NaN },
      { state: "running", count: NaN },
      { state: "waiting", count: NaN },
      { state: "skipped", count: NaN },
    ]),
    { items: 3012, failed: 1, done: 3, open: 2 },
  );
});

Deno.test("CA-16 : icons are asked once per site, web addresses only", () => {
  const targets = iconTargets([
    "https://a.example/one",
    "https://a.example/two",
    "http://b.example:8080/x",
    "ftp://c.example/file",
    "javascript:alert(1)",
    "not a url",
    "file:///C:/x.html",
  ]);
  assertEquals(targets, [
    {
      origin: "https://a.example",
      pages: ["https://a.example/one", "https://a.example/two"],
    },
    { origin: "http://b.example:8080", pages: ["http://b.example:8080/x"] },
  ]);
});

Deno.test("CA-16 : a bookmark cannot send the browser into the user's own network", () => {
  for (
    const host of [
      "localhost",
      "app.localhost",
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "printer.local",
      "nas.internal",
      "router.lan",
      "gateway.home.arpa",
      "intranet",
      "wiki",
      "[::1]",
      "::1",
      "fe80::1",
      "",
    ]
  ) assertEquals(isPublicHost(host), false, host);
  for (
    const host of [
      "example.com",
      "www.example.co.uk",
      "8.8.8.8",
      "172.32.0.1",
      "172.15.0.1",
      "100.63.0.1",
      "localhost.example.com",
      "EXAMPLE.org.",
    ]
  ) assertEquals(isPublicHost(host), true, host);
  assertEquals(
    iconTargets([
      "http://localhost:3000/x",
      "http://192.168.0.1/",
      "https://printer.local/",
      "http://[::1]:8080/",
      "https://example.com/a",
    ]).map((t: { origin: string }) => t.origin),
    ["https://example.com"],
  );
  assertEquals(
    iconTargets(["http://localhost:3000/x"], { allowLocal: true }).length,
    1,
    "tests may reach their own server",
  );
});

Deno.test("CA-16 : an icon request or redirect hop goes to a public web host only", () => {
  const ok = (s: string, h: string, local = false) =>
    iconRequestAllowed(s, h, local);
  assert(ok("https", "example.com"));
  assert(ok("http", "www.example.com"));
  for (
    const h of [
      "127.0.0.1",
      "localhost",
      "::1",
      "10.0.0.5",
      "192.168.1.1",
      "169.254.169.254",
    ]
  ) {
    assert(!ok("http", h), h);
  }
  for (const s of ["file", "ftp", "data", "javascript", "resource", "chrome"]) {
    assert(!ok(s, "example.com"), s);
  }
  // The test allowance adds this machine's own servers, not the local network.
  for (
    const h of [
      "127.0.0.1",
      "127.8.0.1",
      "localhost",
      "a.localhost",
      "::1",
      "[::1]",
    ]
  ) {
    assert(ok("http", h, true), h);
  }
  for (
    const h of [
      "10.0.0.5",
      "192.168.1.1",
      "172.16.0.1",
      "169.254.169.254",
      "printer.local",
      "fe80::1",
    ]
  ) {
    assert(!ok("http", h, true), h);
  }
  assert(!ok("file", "", true));
  assert(isLoopbackHost("LOCALHOST."));
  assert(!isLoopbackHost("localhost.example.com"));
});

Deno.test("verifier RC6 5 : resolved addresses are checked, IPv4 and IPv6", () => {
  for (
    const a of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::",
      "::1",
      "[::1]",
      "fe80::1%12",
      "fe80::1ff:fe23:4567:890a",
      "fc00::1",
      "fd12:3456:789a::1",
      "fec0::1",
      "ff02::1",
      "2001:db8::1",
      "::ffff:127.0.0.1",
      "::ffff:192.168.0.1",
      "::ffff:c0a8:1",
      "64:ff9b::10.0.0.1",
      "not an address",
      "",
      "1:2:3:4:5:6:7:8:9",
      "1::2::3",
    ]
  ) assertEquals(isPublicAddress(a), false, a);
  for (
    const a of [
      "8.8.8.8",
      "93.184.216.34",
      "2606:4700:4700::1111",
      "2a00:1450:4007:80e::200e",
      "::ffff:8.8.8.8",
      "64:ff9b::8.8.8.8",
    ]
  ) assertEquals(isPublicAddress(a), true, a);
  for (const a of ["127.0.0.1", "127.9.9.9", "::1", "::ffff:127.0.0.1"]) {
    assert(isLoopbackAddress(a), a);
  }
  for (const a of ["10.0.0.1", "192.168.1.1", "fe80::1", "::", "8.8.8.8"]) {
    assert(!isLoopbackAddress(a), a);
  }
  // Every address must pass: one private answer among public ones refuses.
  assert(addressesAllowed(["8.8.8.8", "2606:4700:4700::1111"]));
  assert(!addressesAllowed(["8.8.8.8", "192.168.1.1"]));
  assert(!addressesAllowed([]));
  assert(!addressesAllowed(null));
  // The test allowance adds this machine only, never the local network.
  assert(addressesAllowed(["127.0.0.1", "::1"], true));
  assert(!addressesAllowed(["127.0.0.1", "192.168.1.1"], true));
  assert(!addressesAllowed(["10.0.0.1"], true));
});

Deno.test("verifier RC6 5 : a public name that resolves into the user's network is refused before any request", async () => {
  const dns: Record<string, string[] | null> = {
    "example.com": ["93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"],
    "rebind.example": ["127.0.0.1"],
    "10-0-0-1.nip.io": ["10.0.0.1"],
    "mixed.example": ["93.184.216.34", "192.168.1.1"],
    "gone.example": null,
    "localhost": ["::1", "127.0.0.1"],
  };
  const asked: string[] = [];
  const resolve = (host: string) => {
    asked.push(host);
    return Promise.resolve(dns[host] ?? null);
  };
  const ok = (h: string, local = false) =>
    hostAllowed("https", h, local, resolve);
  assert(await ok("example.com"));
  assert(await ok("EXAMPLE.com."), "the name as the resolver wants it");
  assert(!(await ok("rebind.example")));
  assert(!(await ok("10-0-0-1.nip.io")));
  assert(!(await ok("mixed.example")));
  assert(!(await ok("gone.example")), "a name that does not resolve");
  // The test allowance: this machine's names and addresses only.
  assert(await ok("localhost", true));
  assert(await ok("rebind.example", true), "resolves to this machine");
  assert(!(await ok("10-0-0-1.nip.io", true)), "never the local network");
  // A refused name or scheme is not even looked up; nor is an address
  // literal, already judged by iconRequestAllowed.
  asked.length = 0;
  assert(!(await ok("printer.local")));
  assert(!(await hostAllowed("file", "example.com", false, resolve)));
  assert(await ok("8.8.8.8"));
  assert(!(await ok("192.168.1.1", true)));
  assert(await ok("127.0.0.1", true));
  assert(await ok("[::1]", true));
  assertEquals(asked, []);
  // Outside Gecko nothing resolves: a name is refused.
  assert(!(await hostAllowed("https", "example.com")));
});

Deno.test("verifier RC6 1 : why a site gave no icon; only an answered site has 'none'", async () => {
  assertEquals(iconOutcome({ answered: true }), "noIcon");
  assertEquals(iconOutcome({ answered: true, timedOut: true }), "timeout");
  assertEquals(iconOutcome({ timedOut: true }), "timeout");
  assertEquals(iconOutcome({}), "error");
  assertEquals(iconOutcome(), "error");
  // fetchIcons passes the finder's reason on; anything unsaid is an error.
  const tally = createIconTally();
  const targets = iconTargets(
    ["a", "b", "c", "d", "e", "f", "g"].map((s) => `https://${s}.example/p`),
  );
  tally.add(targets.map((t: { origin: string }) => t.origin));
  const answers: Record<string, unknown> = {
    "https://a.example": "found",
    "https://b.example": true,
    "https://c.example": "noIcon",
    "https://d.example": "timeout",
    "https://e.example": false,
    "https://f.example": "failed",
  };
  const seen: [string, boolean, string][] = [];
  const r = await fetchIcons({
    targets,
    concurrency: 2,
    gapMs: 0,
    onResult: (t: { origin: string }, ok: boolean, outcome: string) => {
      seen.push([t.origin, ok, outcome]);
      tally.set(t.origin, ok, outcome);
    },
    fetchOne: ({ origin }: { origin: string }) =>
      origin.includes("g.")
        ? Promise.reject(new Error("finder fault"))
        : Promise.resolve(answers[origin]),
  });
  assertEquals(r, { total: 7, found: 2, failed: 5, cancelled: false });
  assertEquals(tally.states(), {
    "https://a.example": "found",
    "https://b.example": "found",
    "https://c.example": "noIcon",
    "https://d.example": "timeout",
    "https://e.example": "error",
    "https://f.example": "error",
    "https://g.example": "error",
  });
  assertEquals(tally.counts(), {
    total: 7,
    found: 2,
    failed: 5,
    done: 7,
    pending: 0,
  });
  assertEquals(seen.find(([o]) => o.includes("c."))?.[2], "noIcon");
  // A retry asks every site without an icon, whatever the reason.
  assertEquals(tally.retry().length, 5);
});

Deno.test("verifier RC6 1 and 5 : the finder checks resolved addresses on every hop and says why a site gave none", () => {
  const read = (name: string) =>
    Deno.readTextFileSync(
      new URL(`./chrome/modules/${name}`, import.meta.url),
    );
  const finder = read("HuneIconFinder.sys.mjs");
  assert(/await hostAllowed\(uri\.scheme, host, allowLocal\)/.test(finder));
  assert(!/iconRequestAllowed/.test(finder), "no name-only check left");
  const redirect = finder.slice(finder.indexOf("asyncOnChannelRedirect"));
  assert(/allowed\(next\.URI, allowLocal\)\.then/.test(redirect));
  assert(/trace\.answered = true/.test(finder));
  assert(/trace\.timedOut = true/.test(finder));
  assert(/iconOutcome\(trace\)/.test(finder));
  // A fault that is not the budget is an error, never "no icon".
  assert(/outcome: "error"/.test(finder));
  const icons = read("HuneImportIcons.sys.mjs");
  assert(/lookUpIcon\(origin/.test(icons));
  assert(/pass\.tally\.set\(target\.origin, ok, outcome\)/.test(icons));
  const firstRun = read("HuneFirstRun.sys.mjs");
  assert(/await hostAllowed\(/.test(firstRun));
  assert(!/local \|\| isPublicHost/.test(firstRun), "test pref: loopback only");
});

Deno.test("CA-16 : an answer is read through a byte limit, from its length or from the stream", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const ok = await readBounded(
    new Response(png, { headers: { "content-type": "image/png" } }),
    100,
  );
  assertEquals([...(ok?.bytes ?? [])], [...png]);
  assertEquals(ok?.type, "image/png");
  // Declared too big: refused without reading.
  let read = 0;
  const declared = new Response(
    new ReadableStream({
      pull(c) {
        read++;
        c.enqueue(new Uint8Array(10));
      },
    }),
    { headers: { "content-length": "5000" } },
  );
  assertEquals(await readBounded(declared, 100), null);
  assertEquals(read <= 1, true, "the stream was not read");
  // No length: cut as soon as it goes past the limit.
  let chunks = 0;
  const streamed = new Response(
    new ReadableStream({
      pull(c) {
        chunks++;
        c.enqueue(new Uint8Array(40));
      },
    }),
  );
  assertEquals(await readBounded(streamed, 100), null);
  assert(chunks < 10, `stopped at the limit (${chunks} chunks)`);
  assertEquals(await readBounded(new Response(""), 100), null);
  assertEquals(
    dataUrlOf(new Uint8Array([104, 105]), "image/png; charset=x"),
    "data:image/png;base64,aGk=",
  );
});

Deno.test("CA-16 : the icon fetch counts found and failed, a few sites at a time", async () => {
  const urls = Array.from({ length: 10 }, (_, i) => `https://s${i}.example/`);
  let running = 0;
  let peak = 0;
  const progress: number[] = [];
  const r = await fetchIcons({
    urls,
    gapMs: 0,
    fetchOne: async ({ origin }: { origin: string }) => {
      running++;
      peak = Math.max(peak, running);
      await Promise.resolve();
      running--;
      if (origin.includes("s3")) throw new Error("refused");
      return !origin.includes("s7");
    },
    onProgress: ({ done }: { done: number }) => progress.push(done),
  });
  assertEquals(r, { total: 10, found: 8, failed: 2, cancelled: false });
  assert(
    peak <= ICON_CONCURRENCY,
    `at most ${ICON_CONCURRENCY} at a time, saw ${peak}`,
  );
  assertEquals(progress.at(-1), 10);
});

Deno.test("CA-16 : cancelling stops the fetch before the next site", async () => {
  const urls = Array.from({ length: 20 }, (_, i) => `https://s${i}.example/`);
  const abort = new AbortController();
  let asked = 0;
  const r = await fetchIcons({
    urls,
    signal: abort.signal,
    gapMs: 0,
    concurrency: 2,
    fetchOne: () => {
      asked++;
      if (asked === 3) abort.abort();
      return Promise.resolve(true);
    },
  });
  assert(r.cancelled);
  assert(asked < 20, `stopped early (asked ${asked})`);
  assertEquals(r.found, asked);
});

Deno.test("parseIconLinks reads the declared icons, best first, as absolute addresses", () => {
  const html = `<html><head>
    <link rel="stylesheet" href="/a.css">
    <link rel="apple-touch-icon" sizes="180x180" href="/touch.png">
    <link rel="shortcut icon" href="/old.ico">
    <link rel=icon sizes="32x32" type="image/png" href=//cdn.example/32.png>
    <link rel="icon" type="image/svg+xml" href="logo.svg?v=2&amp;x=1">
    <link rel="icon" href="data:image/png;base64,AAAA">
    <link rel="icon" href="javascript:alert(1)">
  </head></html>`;
  assertEquals(parseIconLinks(html, "https://site.example/dir/"), [
    "https://site.example/dir/logo.svg?v=2&x=1",
    "https://cdn.example/32.png",
    "https://site.example/old.ico",
    "https://site.example/touch.png",
  ]);
  assertEquals(parseIconLinks("<p>no tags</p>", "https://a.example/"), []);
});

Deno.test("sniffImage trusts the bytes, not the declared type", () => {
  const enc = (x: string) => new TextEncoder().encode(x);
  assertEquals(sniffImage(Uint8Array.of(0, 0, 1, 0, 1, 0)), "image/x-icon");
  assertEquals(
    sniffImage(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10)),
    "image/png",
  );
  assertEquals(
    sniffImage(enc('<?xml version="1.0"?><svg xmlns="x"></svg>')),
    "image/svg+xml",
  );
  assertEquals(sniffImage(enc("<!doctype html><html><body><svg></svg>")), null);
  assertEquals(sniffImage(enc("Not found")), null);
  assertEquals(sniffImage(new Uint8Array(2)), null);
});

Deno.test("sameSiteRedirect allows only the same host, with or without www, and the default port", () => {
  assertEquals(
    sameSiteRedirect("http://a.example/f.ico", "https://a.example/f.ico"),
    true,
  );
  assertEquals(
    sameSiteRedirect("https://a.example/", "https://www.a.example/"),
    true,
  );
  assertEquals(
    sameSiteRedirect("https://www.a.example/", "https://a.example/"),
    true,
  );
  assertEquals(
    sameSiteRedirect("https://a.example/", "https://cdn.other.example/"),
    false,
  );
  assertEquals(
    sameSiteRedirect("http://127.0.0.1:5000/", "http://127.0.0.1:6000/"),
    false,
  );
  assertEquals(
    sameSiteRedirect("https://a.example/", "ftp://a.example/"),
    false,
  );
});

Deno.test("iconCandidates puts what the page declares first, then the usual files, at most five", () => {
  assertEquals(
    iconCandidates("https://a.example", ["https://cdn.example/i.png"]),
    [
      "https://cdn.example/i.png",
      "https://a.example/favicon.ico",
      "https://a.example/apple-touch-icon.png",
    ],
  );
  const many = Array.from(
    { length: 9 },
    (_, i) => `https://a.example/${i}.png`,
  );
  assertEquals(iconCandidates("https://a.example", many).length, 5);
  // Many declared icons never push /favicon.ico out (autotest RC6).
  assertEquals(iconCandidates("https://a.example", many), [
    "https://a.example/0.png",
    "https://a.example/1.png",
    "https://a.example/2.png",
    "https://a.example/3.png",
    "https://a.example/favicon.ico",
  ]);
  assertEquals(
    iconCandidates("https://a.example", ["https://a.example/favicon.ico"]),
    [
      "https://a.example/favicon.ico",
      "https://a.example/apple-touch-icon.png",
    ],
  );
});

Deno.test("A2 : the icon count has one total and done never goes above it", () => {
  const tally = createIconTally();
  const origins = Array.from(
    { length: 128 },
    (_, i) => `https://s${i}.example`,
  );
  tally.add(origins);
  tally.add(origins.slice(0, 13)); // the same sites again: no new total
  for (const [i, o] of origins.entries()) tally.set(o, i < 114);
  assertEquals(tally.counts(), {
    total: 128,
    found: 114,
    failed: 14,
    done: 128,
    pending: 0,
  });
  // A site that is not in the pass changes nothing.
  tally.set("https://other.example", true);
  assertEquals(tally.counts().total, 128);
  // The retry asks every site that failed, not more, and puts them back.
  const again = tally.retry();
  assertEquals(again.length, 14);
  assertEquals(tally.counts(), {
    total: 128,
    found: 114,
    failed: 0,
    done: 114,
    pending: 14,
  });
  for (const [i, o] of again.entries()) tally.set(o, i < 10);
  const c = tally.counts();
  assertEquals(c, { total: 128, found: 124, failed: 4, done: 128, pending: 0 });
  assert(c.done <= c.total && c.found <= c.total);
  // Found sites are never asked again; a second retry asks the four left.
  assertEquals(tally.retry().length, 4);
  // Each site's state, for the autotest's count of why icons are missing.
  const states = tally.states();
  assertEquals(states[origins[0]], "found");
  assertEquals(Object.values(states).filter((s) => s === "pending").length, 4);
});

Deno.test("A2 : a stopped pass leaves the unreached sites to retry, with the failed ones", async () => {
  const tally = createIconTally();
  const urls = Array.from({ length: 30 }, (_, i) => `https://s${i}.example/p`);
  const targets = iconTargets(urls);
  tally.add(targets.map((t) => t.origin));
  const abort = new AbortController();
  let asked = 0;
  const r = await fetchIcons({
    targets,
    signal: abort.signal,
    concurrency: 2,
    gapMs: 0,
    onResult: (t: { origin: string }, ok: boolean) => tally.set(t.origin, ok),
    fetchOne: ({ origin }: { origin: string }) => {
      asked++;
      if (asked === 10) abort.abort();
      return Promise.resolve(!origin.includes("s3"));
    },
  });
  assert(r.cancelled);
  const c = tally.counts();
  assertEquals(c.total, 30);
  assert(c.done <= c.total);
  assertEquals(tally.retry().length, c.total - c.found);
});

Deno.test("A3 : the import's icon pass is fast: many sites at once, no pause, short timeouts", () => {
  assert(ICON_CONCURRENCY >= 8, `concurrency ${ICON_CONCURRENCY}`);
  const finder = Deno.readTextFileSync(
    path.join(
      path.dirname(path.fromFileUrl(import.meta.url)),
      "chrome",
      "modules",
      "HuneIconFinder.sys.mjs",
    ),
  );
  const timeout = Number(/const TIMEOUT_MS = (\d+)/.exec(finder)?.[1]);
  const budget = Number(/const SITE_BUDGET_MS = (\d+)/.exec(finder)?.[1]);
  assert(timeout > 0 && timeout <= 3000, `request timeout ${timeout}`);
  assert(budget > 0 && budget <= 8000, `site budget ${budget}`);
  const icons = Deno.readTextFileSync(
    path.join(
      path.dirname(path.fromFileUrl(import.meta.url)),
      "chrome",
      "modules",
      "HuneImportIcons.sys.mjs",
    ),
  );
  assert(
    !/pages\.slice\(/.test(icons),
    "every bookmark of a site gets its icon",
  );
  const page = Deno.readTextFileSync(
    path.join(
      path.dirname(path.fromFileUrl(import.meta.url)),
      "chrome",
      "pages",
      "import.js",
    ),
  );
  // The pass starts with the import, not on a second click.
  assert(/HuneImportIcons\.start\(/.test(page), "the import starts the pass");
  assert(!page.includes('t("Fetch icons")'), "no second click to fetch icons");
  const css = Deno.readTextFileSync(
    path.join(
      path.dirname(path.fromFileUrl(import.meta.url)),
      "chrome",
      "pages",
      "import.css",
    ),
  );
  assert(
    /\.hune-import \[hidden\] \{ display: none !important; \}/.test(css),
    "hidden buttons stay hidden",
  );
});

Deno.test("A10 : only the add-ons the user installed are offered, once each, the disabled ones marked", () => {
  // Hand-made, shaped like a Zen profile: built-in and system add-ons,
  // themes, a dictionary and a language pack, a temporary one, a duplicate.
  const addon = (id: string, more: Record<string, unknown>) => ({
    id,
    type: "extension",
    location: "app-profile",
    defaultLocale: { name: id },
    ...more,
  });
  const json = JSON.stringify({
    schemaVersion: 36,
    addons: [
      addon("on-1@x", {}),
      addon("on-2@x", {}),
      addon("off-1@x", { userDisabled: true }),
      addon("off-2@x", { softDisabled: true }),
      addon("on-1@x", {}),
      addon("builtin@x", { location: "app-builtin-addons", hidden: true }),
      addon("builtin-2@x", { location: "app-builtin" }),
      addon("system@x", { location: "app-system-defaults" }),
      addon("hidden@x", { hidden: true }),
      addon("temp@x", { location: "app-temporary", temporary: true }),
      addon("theme@x", { type: "theme", location: "app-builtin" }),
      addon("user-theme@x", { type: "theme" }),
      addon("dict@x", { type: "dictionary" }),
      addon("lang@x", { type: "locale" }),
    ],
  });
  const list = firefoxExtensionList(json);
  assertEquals(list.map((e) => [e.id, e.disabled]), [
    ["off-1@x", true],
    ["off-2@x", true],
    ["on-1@x", false],
    ["on-2@x", false],
  ]);
  assertEquals(firefoxExtensions(json).map((e) => e.id), ["on-1@x", "on-2@x"]);
  // The offer: one row per extension, the disabled ones unticked.
  const rows = extensionOffer({ gecko: list }, []);
  assertEquals(rows.length, 4);
  assertEquals(new Set(rows.map((r) => r.key)).size, 4);
  assertEquals(rows.filter((r) => r.checked).length, 2);
});

/** A hand-made extensions.json with `n` extensions (never a real profile). */
function fixtureExtensions(n: number) {
  return JSON.stringify({
    schemaVersion: 36,
    addons: Array.from({ length: n }, (_, i) => ({
      id: `qa-ext-${i}@hune.test`,
      type: "extension",
      location: "app-profile",
      userDisabled: i === 3,
      defaultLocale: { name: `Extension ${String(i).padStart(2, "0")}` },
      icons: { "16": "i16.png", "48": "icons/i48.png", "96": "i96.png" },
      rootURI: `jar:file:///C:/fixture/extensions/qa-ext-${i}.xpi!/`,
      sourceURI: i % 2
        ? "https://addons.mozilla.org/firefox/downloads/file/1/x.xpi"
        : "file:///C:/x.xpi",
    })),
  });
}

Deno.test("A10 : a Firefox-family profile lists all its extensions, the disabled ones unticked", () => {
  const list = firefoxExtensionList(fixtureExtensions(40));
  assertEquals(list.length, 40);
  assertEquals(list[0].icon, "icons/i48.png");
  assert(list[0].root.startsWith("jar:file:"));
  assertEquals(list.filter((e) => e.disabled).length, 1);
  assertEquals(list.filter((e) => e.fromAmo).length, 20);
  // The old reader still gives the enabled ones as { id, name }.
  assertEquals(firefoxExtensions(fixtureExtensions(40)).length, 39);
  const rows = extensionOffer({ gecko: list }, ["qa-ext-5@hune.test"]);
  assertEquals(rows.length, 40);
  assertEquals(rows.filter((r) => r.kind === "direct").length, 39);
  assertEquals(rows.filter((r) => r.kind === "installed").length, 1);
  assertEquals(rows.filter((r) => r.checked).length, 38);
  // Tickable rows first.
  assertEquals(rows.at(-1)?.kind, "installed");
  assertEquals(
    extensionsToInstall(rows, rows.map((r) => r.key)).length,
    39,
  );
  assertEquals(filterExtensions(rows, "extension 1").length, 10);
  assertEquals(filterExtensions(rows, "  ").length, 40);
});

Deno.test("A10 : Chromium extensions come through their addons.mozilla.org version, the rest greyed", () => {
  const chromium = [
    chromiumExtension("cjpalhdlnbpafiamejdnhcphjbkeiagm", {
      name: "uBlock Origin",
      icons: { "128": "/img/128.png" },
    }, null),
    // Another store id, matched by its name.
    chromiumExtension("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", {
      name: "Dark Reader",
    }, null),
    chromiumExtension("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", {
      name: "__MSG_n__",
      default_locale: "en",
    }, { n: { message: "Bitwarden Password Manager" } }),
    chromiumExtension("cccccccccccccccccccccccccccccccc", {
      name: "Some Chrome-only helper",
    }, null),
    chromiumExtension("dddddddddddddddddddddddddddddddd", {
      name: "A theme",
      theme: {},
    }, null),
    chromiumExtension("eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", {
      name: "An app",
      app: {},
    }, null),
    // The same extension twice gives one row to install.
    chromiumExtension("ffffffffffffffffffffffffffffffff", {
      name: "uBlock Origin",
    }, null),
  ].filter(Boolean) as Array<{ storeId: string; name: string; icon: string }>;
  assertEquals(chromium.length, 5);
  assertEquals(chromium[0].icon, "img/128.png");
  assertEquals(amoEquivalent(chromium[0])?.amoId, "uBlock0@raymondhill.net");
  assertEquals(
    amoEquivalent({ storeId: "", name: "dark  READER" })?.amoId,
    "addon@darkreader.org",
  );
  const rows = extensionOffer({ chromium }, ["addon@darkreader.org"]);
  const by = (n: string) => rows.find((r) => r.name === n);
  assertEquals(by("uBlock Origin")?.kind, "equivalent");
  assertEquals(
    by("Bitwarden Password Manager")?.amoId,
    "{446900e4-71c2-419f-a6a7-df9c091e268b}",
  );
  assertEquals(by("Dark Reader")?.kind, "installed");
  assertEquals(by("Some Chrome-only helper")?.kind, "none");
  assertEquals(by("Some Chrome-only helper")?.checked, false);
  assertEquals(rows.length, 4);
  // A greyed row is never installed, even when its key is passed.
  assertEquals(
    extensionsToInstall(rows, rows.map((r) => r.key)).sort(),
    ["uBlock0@raymondhill.net", "{446900e4-71c2-419f-a6a7-df9c091e268b}"]
      .sort(),
  );
  assertEquals(bestIcon({ "16": "a.png", "64": "b.png" }), "b.png");
  assertEquals(bestIcon(null), "");
});

Deno.test("A10 : the quiet install keeps the id check and never opens a panel", async () => {
  let panel = 0;
  let installed = 0;
  const deps = {
    AddonManager: {
      getAddonByID: () => Promise.resolve(null),
      getInstallForURL: () =>
        Promise.resolve({
          listener: null as null | Record<string, (i: unknown) => void>,
          addon: { id: "other@x" },
          addListener(l: Record<string, (i: unknown) => void>) {
            this.listener = l;
          },
          cancel() {
            this.listener?.onDownloadCancelled?.(this);
          },
          install() {
            this.listener?.onDownloadEnded?.(this);
            if (this.addon.id === "a@x") {
              installed++;
              this.listener?.onInstallEnded?.(this);
            }
            return Promise.resolve();
          },
        }),
      installAddonFromWebpage: () => panel++,
    },
    fetch: (url: string, init?: { method?: string }) =>
      Promise.resolve({
        ok: true,
        url: init?.method === "HEAD"
          ? "https://addons.cdn.mozilla.net/x.xpi"
          : url,
        json: () =>
          Promise.resolve({
            current_version: {
              file: { url: "https://addons.mozilla.org/x.xpi" },
            },
          }),
      }),
  };
  assertEquals(await installQuietly("a@x", deps), "mismatch");
  assertEquals(installed, 0);
  assertEquals(panel, 0);
});

// A places-like fixture, made by hand: the roots, a folder, a separator, an
// address filed twice, a bookmarklet, a place: query, a tag and an empty
// folder.
Deno.test("Gecko bookmarks: every filed bookmark comes, duplicates across folders included", () => {
  const rows = [
    { id: 1, type: 2, parent: 0, guid: "root________", title: "" },
    { id: 2, type: 2, parent: 1, guid: "menu________", title: "menu" },
    { id: 3, type: 2, parent: 1, guid: "toolbar_____", title: "toolbar" },
    { id: 4, type: 2, parent: 1, guid: "tags________", title: "tags" },
    { id: 5, type: 2, parent: 1, guid: "unfiled_____", title: "unfiled" },
    { id: 6, type: 2, parent: 1, guid: "mobile______", title: "mobile" },
    {
      id: 10,
      type: 1,
      parent: 3,
      guid: "a",
      title: "A",
      url: "https://a.example/",
    },
    { id: 11, type: 2, parent: 3, guid: "f", title: "Folder" },
    {
      id: 12,
      type: 1,
      parent: 11,
      guid: "a2",
      title: "A again",
      url: "https://a.example/",
    },
    { id: 13, type: 3, parent: 11, guid: "sep", title: "" },
    {
      id: 14,
      type: 1,
      parent: 11,
      guid: "js",
      title: "Let",
      url: "javascript:void(0)",
    },
    {
      id: 15,
      type: 1,
      parent: 2,
      guid: "q",
      title: "Recent",
      url: "place:sort=8",
    },
    { id: 16, type: 2, parent: 2, guid: "e", title: "Empty" },
    { id: 17, type: 2, parent: 4, guid: "t", title: "tag" },
    {
      id: 18,
      type: 1,
      parent: 17,
      guid: "tb",
      title: "",
      url: "https://a.example/",
    },
    {
      id: 19,
      type: 1,
      parent: 5,
      guid: "b",
      title: "B",
      url: "https://b.example/",
    },
    {
      id: 20,
      type: 1,
      parent: 5,
      guid: "c",
      title: "C",
      url: "https://c.example/",
    },
  ];
  const types = { bookmark: 1, folder: 2 };
  const { roots, count } = geckoBookmarkTree(rows, new Set(), types);
  assertEquals(count, 4);
  assertEquals(roots.map(([g]) => g), ["toolbar_____", "unfiled_____"]);
  const [, toolbar] = roots[0];
  assertEquals(toolbar.length, 2);
  assertEquals(toolbar[1].title, "Folder");
  assertEquals(toolbar[1].children.map((c: { url: string }) => c.url), [
    "https://a.example/",
  ]);
  // Imported again: what Hune already has is left out.
  const again = geckoBookmarkTree(
    rows,
    new Set(["https://a.example/", "https://b.example/", "https://c.example/"]),
    types,
  );
  assertEquals(again.count, 0);
  assertEquals(again.roots, []);
});

Deno.test("RC10 A4: the icon pass says it is finishing near the end, and done after", () => {
  assertEquals(
    iconPassPhase({ running: false, runs: 0, done: 0, total: 0 }),
    "idle",
  );
  assertEquals(
    iconPassPhase({ running: true, runs: 1, done: 10, total: 101 }),
    "counting",
  );
  assertEquals(
    iconPassPhase({ running: true, runs: 1, done: 91, total: 101 }),
    "finishing",
  );
  assertEquals(
    iconPassPhase({ running: true, runs: 1, done: 100, total: 101 }),
    "finishing",
  );
  assertEquals(
    iconPassPhase({ running: false, runs: 1, done: 101, total: 101 }),
    "done",
  );
});

Deno.test("RC14 P1: the icon row waits with the others, then counts", () => {
  const idle = {
    running: false,
    runs: 0,
    found: 0,
    done: 0,
    total: 0,
  };
  const old = { running: false, runs: 1, found: 40, done: 50, total: 50 };
  const counting = { running: true, runs: 0, found: 3, done: 9, total: 101 };
  assertEquals(iconRowPhase(idle, true), "waiting");
  assertEquals(
    iconRowPhase(old, true),
    "waiting",
    "an older pass is not shown",
  );
  assertEquals(iconRowPhase(counting, false), "counting");
  assertEquals(iconRowCount(old, "waiting"), null);
  assertEquals(iconRowCount(idle, "idle"), null);
  assertEquals(iconRowCount(counting, "counting"), { n: 9, total: 101 });
  assertEquals(iconRowCount(old, "done"), { n: 40, total: 50 }, "found");
});

Deno.test("RC14: the icon row takes the other rows' states", () => {
  assertEquals(iconRowState("idle", false), "", "before the import, its box");
  assertEquals(iconRowState("waiting", false), "waiting");
  assertEquals(
    iconRowState("waiting", true),
    "waiting",
    "an older pass still running is not shown",
  );
  assertEquals(iconRowState("counting", true), "running");
  assertEquals(iconRowState("finishing", true), "running");
  assertEquals(iconRowState("done", false), "done");
  assertEquals(iconRowState("skipped", false), "skipped");
});

Deno.test("RC14: the Icons row is a ticked row of the list before the import", () => {
  const importJs = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  const row = importJs.slice(
    importJs.indexOf("function iconRow()"),
    importJs.indexOf("async function offerIcons"),
  );
  assert(row.includes('input.value = "icons"'), "its box is a kind");
  assert(row.includes("input.checked = true"), "ticked by default");
  const draw = importJs.slice(
    importJs.indexOf("function drawWhat()"),
    importJs.indexOf("function pick("),
  );
  assert(draw.includes("what.append(iconsRow)"), "drawn with the list");
  assert(draw.includes("iconsAllowed(marks)"), "follows the bookmarks row");
  const run = importJs.slice(importJs.indexOf("async function run()"));
  assert(
    run.includes('.filter((k) => k !== "icons")'),
    "not a kind for the importers",
  );
  assert(
    /if \(icons\) \{\s+offerIcons\(iconsRow/.test(run),
    "fetched only when ticked",
  );
  assert(
    run.indexOf("offerIcons(iconsRow") < run.indexOf("await runGecko"),
    "waiting with the others from the start",
  );
  assert(
    run.indexOf("bookmarksIn(") > run.indexOf("await runGecko"),
    "the pass starts after the bookmarks",
  );
});

Deno.test("RC10 A2, A5: the passwords row has no description, and the welcome keeps the import done", () => {
  const pages = (name: string) =>
    Deno.readTextFileSync(new URL(`./chrome/pages/${name}`, import.meta.url));
  const importJs = pages("import.js");
  assert(
    !importJs.includes('"d", t("From a CSV file'),
    "no line under Passwords",
  );
  assert(importJs.includes("imp-csv-pick"), "the CSV button is on the row");
  const welcome = pages("welcome.js");
  assert(
    welcome.includes('importAction(c) === "import"'),
    "no second import after Back: Continue asks importStepAction",
  );
});

Deno.test("RC16: the tour imports only a chosen browser not yet imported, with something ticked", () => {
  const base = { sources: 2, chosen: true, done: false, ticked: ["bookmarks"] };
  assertEquals(importStepAction(base), "import");
  // Back to an import that ran: Continue goes on (RC10, A5).
  assertEquals(importStepAction({ ...base, done: true }), "continue");
  // "Change browser": nothing chosen, nothing imported.
  assertEquals(importStepAction({ ...base, chosen: false }), "continue");
  assertEquals(importStepAction({ ...base, ticked: [] }), "continue");
  assertEquals(importStepAction({ ...base, ticked: ["icons"] }), "continue");
  assertEquals(importStepAction({ ...base, sources: 0 }), "continue");
  assertEquals(
    importedNames(["Firefox", "Zen", "Firefox", ""]),
    "Firefox, Zen",
  );
  assertEquals(importedNames([]), "");
});

Deno.test("Arc Step A: Arc is a Chromium source and matches the Packages prefix without a hard-coded hash", () => {
  const importJs = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  const namesBlock =
    importJs.match(/const CHROMIUM_NAMES = \{([^}]*)\}/)?.[1] ??
      "";
  assert(/\barc:\s*"Arc"/.test(namesBlock), "arc is in CHROMIUM_NAMES");
  const dataBlock =
    importJs.match(/const CHROMIUM_DATA = \{([\s\S]*?)\n {2}\};/)?.[1] ??
      "";
  assert(/\barc:\s*\{/.test(dataBlock), "arc is in CHROMIUM_DATA");
  assert(
    importJs.includes("arcUserDataCandidates("),
    "chromiumProfileDir uses arcUserDataCandidates",
  );
  assertEquals(ARC_PACKAGE_PREFIX, "TheBrowserCompany.Arc_");
  assertEquals(
    arcUserDataCandidates("C:\\Users\\test\\AppData\\Local", [
      "Microsoft.WindowsTerminal_8wekyb3d8bbwe",
      "TheBrowserCompany.Arc_examplehash01",
      "TheBrowserCompany.Arc_examplehash02",
    ]),
    [
      "C:\\Users\\test\\AppData\\Local\\Packages\\TheBrowserCompany.Arc_examplehash01\\LocalCache\\Local\\Arc\\User Data",
      "C:\\Users\\test\\AppData\\Local\\Packages\\TheBrowserCompany.Arc_examplehash02\\LocalCache\\Local\\Arc\\User Data",
      "C:\\Users\\test\\AppData\\Local\\Arc\\User Data",
    ],
  );
  assertEquals(
    arcUserDataCandidates("C:\\Users\\test\\AppData\\Local", []),
    ["C:\\Users\\test\\AppData\\Local\\Arc\\User Data"],
  );
  assertEquals(arcUserDataCandidates("", ["TheBrowserCompany.Arc_x"]), []);
  // The sidebar sits next to User Data, on Windows as on macOS.
  assertEquals(
    arcSidebarBeside(
      "C:\\Users\\test\\AppData\\Local\\Packages\\TheBrowserCompany.Arc_x\\LocalCache\\Local\\Arc\\User Data",
    ),
    "C:\\Users\\test\\AppData\\Local\\Packages\\TheBrowserCompany.Arc_x\\LocalCache\\Local\\Arc\\StorableSidebar.json",
  );
  assertEquals(
    arcSidebarBeside("/Users/test/Library/Application Support/Arc/User Data"),
    "/Users/test/Library/Application Support/Arc/StorableSidebar.json",
  );
  assertEquals(arcSidebarBeside(""), "");
  assertEquals(arcSidebarBeside("User Data"), "");
});

Deno.test("Arc Step C: what is kept about a tab already brought is a digest, never its address", async () => {
  const tab = {
    url: "https://secret.example/path?q=1",
    title: "Secret",
    space: "Alpha",
    folder: [],
  };
  const key = arcTabKey(tab);
  assert(
    key.includes("secret.example"),
    "the plain key is only used in memory",
  );
  const digest = await arcKeyDigest(key);
  assertEquals(digest.length, 32);
  assert(/^[0-9a-f]{32}$/.test(digest));
  assert(!digest.includes("secret"));
  assertEquals(
    await arcKeyDigest(key),
    digest,
    "the same tab gives the same digest",
  );
  assertNotEquals(
    await arcKeyDigest(arcTabKey({ ...tab, url: "https://other.example/" })),
    digest,
  );
  // A second import compares the digests.
  const first = unseenArcTabs([{ ...tab, key: digest }], []);
  assertEquals(first.fresh.length, 1);
  assertEquals(first.freshKeys, [digest]);
  assertEquals(unseenArcTabs([{ ...tab, key: digest }], first.keys).fresh, []);
  assertEquals(
    unseenArcTabs([{
      ...tab,
      key: await arcKeyDigest(arcTabKey({ ...tab, folder: ["Work"] })),
    }], first.keys)
      .fresh.length,
    1,
    "the same address in another folder is another tab",
  );
});

const arcFixture = () => ({
  sidebar: {
    containers: [
      { global: {} },
      {
        items: [
          "fav",
          {
            id: "fav",
            parentID: null,
            childrenIds: ["t0"],
            data: { list: {} },
          },
          "t0",
          {
            id: "t0",
            parentID: "fav",
            data: {
              tab: { savedURL: "https://fav.example/", savedTitle: "Fav" },
            },
          },
          "pinA",
          {
            id: "pinA",
            parentID: null,
            childrenIds: ["t1", "f1", "t2", "x1"],
            data: { list: {} },
          },
          "t1",
          {
            id: "t1",
            parentID: "pinA",
            data: { tab: { savedURL: "https://a.example/", savedTitle: "A" } },
          },
          "f1",
          {
            id: "f1",
            parentID: "pinA",
            title: "Work",
            childrenIds: ["t3", "f2", "loop"],
            data: { list: {} },
          },
          "t2",
          {
            id: "t2",
            parentID: "pinA",
            data: { tab: { savedURL: "", savedTitle: "No url" } },
          },
          "x1",
          { id: "x1", parentID: "pinA", data: { easel: {} } },
          "t3",
          {
            id: "t3",
            parentID: "f1",
            data: { tab: { savedURL: "https://b.example/", savedTitle: "B" } },
          },
          "f2",
          {
            id: "f2",
            parentID: "f1",
            title: "Deep",
            childrenIds: ["t4"],
            data: { list: {} },
          },
          "t4",
          {
            id: "t4",
            parentID: "f2",
            data: { tab: { savedURL: "https://c.example/", savedTitle: "C" } },
          },
          "loop",
          {
            id: "loop",
            parentID: "f1",
            title: "Loop",
            childrenIds: ["f1"],
            data: { list: {} },
          },
          "pinB",
          { id: "pinB", parentID: null, data: { list: {} } },
          "t5",
          {
            id: "t5",
            parentID: "pinB",
            data: { tab: { savedURL: "https://d.example/", savedTitle: "D" } },
          },
        ],
        topAppsContainerIDs: [{ default: true }, "fav"],
        spaces: [
          "sA",
          {
            id: "sA",
            title: "Alpha",
            containerIDs: ["unpinned", "uA", "pinned", "pinA"],
            customInfo: {
              windowTheme: { color: { red: 1, green: 0, blue: 0.5 } },
            },
          },
          "sB",
          { id: "sB", title: "Beta", containerIDs: ["pinned", "pinB"] },
          "sC",
          { id: "sC", title: "  ", containerIDs: [] },
        ],
      },
    ],
  },
});

Deno.test("Arc Step B: the sidebar parser reads spaces, nested folders and Favorites, skipping what it cannot place", () => {
  const p = parseArcSidebar(arcFixture());
  assertEquals(p.favorites, [{
    url: "https://fav.example/",
    title: "Fav",
    profile: ARC_DEFAULT_PROFILE,
  }]);
  assertEquals(p.spaces.map((s) => s.name), ["Alpha", "Beta"]);
  assertEquals(p.spaces[0].color, "#ff0080");
  assertEquals(p.spaces[1].color, null);
  assertEquals(p.spaces[0].items, [
    { url: "https://a.example/", title: "A" },
    {
      folder: "Work",
      items: [
        { url: "https://b.example/", title: "B" },
        { folder: "Deep", items: [{ url: "https://c.example/", title: "C" }] },
      ],
    },
  ]);
  assertEquals(p.spaces[1].items, [{ url: "https://d.example/", title: "D" }]);
});

Deno.test("Arc Step B: the parser never throws on a wrong shape", () => {
  for (
    const bad of [null, 1, "x", [], {}, { sidebar: 3 }, {
      sidebar: { containers: [{ global: 1 }, 5] },
    }]
  ) {
    assertEquals(parseArcSidebar(bad), { spaces: [], favorites: [] });
  }
});

Deno.test("Arc Step B: the mapping puts Favorites in the first space and keeps folder paths", () => {
  const m = mapArcSidebar(parseArcSidebar(arcFixture()));
  assertEquals(m.spaces, [{ name: "Alpha", color: "#ff0080" }, {
    name: "Beta",
  }]);
  assertEquals(m.tabs.map((t) => [t.space, t.folder.join("/"), t.url]), [
    ["Alpha", "", "https://fav.example/"],
    ["Alpha", "", "https://a.example/"],
    ["Alpha", "Work", "https://b.example/"],
    ["Alpha", "Work/Deep", "https://c.example/"],
    ["Beta", "", "https://d.example/"],
  ]);
  assertEquals(
    mapArcSidebar({
      spaces: [],
      favorites: [{ url: "https://x.example/", title: "" }],
    }),
    { spaces: [], tabs: [] },
  );
});

Deno.test("Arc Step C: a second import brings only the tabs the first did not", () => {
  const tabs = [
    { url: "https://a.example/", title: "A", space: "Alpha", folder: [] },
    { url: "https://a.example/", title: "A", space: "Alpha", folder: ["Work"] },
  ];
  const first = unseenArcTabs(tabs, []);
  assertEquals(first.fresh.length, 2);
  const again = unseenArcTabs(tabs, first.keys);
  assertEquals(again.fresh, []);
  assertEquals(again.keys, first.keys);
  const more = unseenArcTabs([...tabs, {
    url: "https://n.example/",
    title: "",
    space: "Alpha",
    folder: [],
  }], first.keys);
  assertEquals(more.fresh.map((t) => t.url), ["https://n.example/"]);
  assertEquals(more.freshKeys.length, 1);
  assertEquals(more.freshKeys[0], more.keys.at(-1));
  assertEquals(unseenArcTabs(tabs, "garbage").fresh.length, 2);
  assertEquals(
    mergeArcSeen(["a", "b"], ["b", "c", "a", 3]),
    ["a", "b", "c"],
  );
  assertEquals(mergeArcSeen([], ["x"]), ["x"]);
});

Deno.test("Arc Step B: the layout the community exporters read also parses (newContainerIDs, no global marker, titled folders)", () => {
  const json = {
    sidebar: {
      containers: [
        { other: 1 },
        {
          items: [
            { id: "pin", parentID: "sp", title: null },
            { id: "f", parentID: "pin", title: "Docs" },
            {
              id: "t",
              parentID: "f",
              data: {
                tab: { savedURL: "https://a.example/", savedTitle: "A" },
              },
            },
            {
              id: "t2",
              parentID: "pin",
              title: "Own title",
              data: {
                tab: { savedURL: "https://b.example/", savedTitle: "B" },
              },
            },
          ],
          spaces: [{
            title: "One",
            newContainerIDs: [{ unpinned: 1 }, "un", { pinned: 1 }, "pin"],
          }],
        },
      ],
    },
  };
  const p = parseArcSidebar(json);
  assertEquals(p.spaces[0].name, "One");
  assertEquals(p.spaces[0].items.length, 2);
  assertEquals(p.spaces[0].items[0], {
    folder: "Docs",
    items: [{ url: "https://a.example/", title: "A" }],
  });
});

Deno.test("Arc Step B: spaces and Favorites are filtered by Arc profile", () => {
  const json = {
    sidebar: {
      containers: [
        { global: {} },
        {
          items: [
            "tf",
            {
              id: "tf",
              parentID: null,
              childrenIds: ["fav"],
              data: { list: {} },
            },
            "fav",
            {
              id: "fav",
              parentID: "tf",
              data: {
                tab: {
                  savedURL: "https://fav.example/",
                  savedTitle: "Fav",
                },
              },
            },
            "pinD",
            {
              id: "pinD",
              parentID: null,
              childrenIds: ["td"],
              data: { list: {} },
            },
            "td",
            {
              id: "td",
              parentID: "pinD",
              data: {
                tab: { savedURL: "https://d.example/", savedTitle: "D" },
              },
            },
            "pinP",
            {
              id: "pinP",
              parentID: null,
              childrenIds: ["tp"],
              data: { list: {} },
            },
            "tp",
            {
              id: "tp",
              parentID: "pinP",
              data: {
                tab: { savedURL: "https://p.example/", savedTitle: "P" },
              },
            },
          ],
          topAppsContainerIDs: [
            { custom: { _0: { directoryBasename: "Profile 1" } } },
            "tf",
            { custom: { _0: { directoryBasename: "Default" } } },
            "tf",
          ],
          spaces: [
            "sP",
            {
              id: "sP",
              title: "Perso",
              profile: {
                custom: { _0: { directoryBasename: "Profile 1" } },
              },
              containerIDs: ["pinned", "pinP"],
            },
            "sD",
            {
              id: "sD",
              title: "Default space",
              containerIDs: ["pinned", "pinD"],
            },
          ],
        },
      ],
    },
  };
  const one = parseArcSidebar(json, "Profile 1");
  assertEquals(one.spaces.map((s) => s.name), ["Perso"]);
  assertEquals(one.favorites.map((f) => f.profile), ["Profile 1"]);
  const def = parseArcSidebar(json, "Default");
  assertEquals(def.spaces.map((s) => s.name), ["Default space"]);
  assertEquals(def.favorites.map((f) => f.profile), ["Default"]);
  const mapped = mapArcSidebar(one, "Profile 1");
  assertEquals(mapped.spaces, [{ name: "Perso" }]);
  assertEquals(mapped.tabs.map((t) => t.url), [
    "https://fav.example/",
    "https://p.example/",
  ]);
  assertEquals(
    mapArcSidebar(parseArcSidebar(json, "Default"), "Default").tabs.map((t) =>
      t.url
    ),
    ["https://fav.example/", "https://d.example/"],
  );
  assertEquals(parseArcSidebar(json, "Missing"), {
    spaces: [],
    favorites: [],
  });
});

Deno.test("Arc Step B: empty childrenIds fall back to parentID children; an empty title takes the other one", () => {
  const json = {
    sidebar: {
      containers: [
        {
          items: [
            "pin",
            { id: "pin", childrenIds: [], data: { list: {} } },
            "t",
            {
              id: "t",
              parentID: "pin",
              title: "Item title",
              data: { tab: { savedURL: "https://a.example/", savedTitle: "" } },
            },
          ],
          spaces: [{
            id: "s",
            title: "S",
            containerIDs: ["pinned", "pin"],
          }],
        },
      ],
    },
  };
  const p = parseArcSidebar(json);
  assertEquals(p.spaces[0].items, [{
    url: "https://a.example/",
    title: "Item title",
  }]);
});

Deno.test("Arc Step B: a marker that is not an object with custom._0.directoryBasename belongs to Default", () => {
  const json = {
    sidebar: {
      containers: [
        {
          items: [
            "pin",
            { id: "pin", childrenIds: ["t"], data: { list: {} } },
            "t",
            {
              id: "t",
              parentID: "pin",
              data: {
                tab: { savedURL: "https://a.example/", savedTitle: "A" },
              },
            },
          ],
          topAppsContainerIDs: ["default", "pin"],
          spaces: [
            {
              id: "s1",
              title: "Plain",
              profile: "default",
              containerIDs: ["pinned", "pin"],
            },
            {
              id: "s2",
              title: "Other",
              profile: { custom: {} },
              containerIDs: [],
            },
          ],
        },
      ],
    },
  };
  // Firefox's ArcProfileMigrator reads custom._0.directoryBasename and
  // falls back to "Default" for anything else, a plain string included.
  const def = parseArcSidebar(json, "Default");
  assertEquals(def.spaces.map((s) => s.name), ["Plain", "Other"]);
  assertEquals(def.favorites.map((f) => f.profile), ["Default"]);
  assertEquals(parseArcSidebar(json, "default").spaces, []);
});

Deno.test("Arc Step C: the bookmarks and spaces rows of Arc exclude each other", () => {
  const both = ["bookmarks", "history", "spaces"];
  assertEquals(arcBookmarksSkipped("arc", both), true);
  assertEquals(arcBookmarksSkipped("arc", ["bookmarks", "history"]), false);
  assertEquals(arcBookmarksSkipped("arc", ["spaces"]), false);
  assertEquals(arcBookmarksSkipped("chrome", both), false);
  assertEquals(arcBookmarksSkipped("arc", "spaces"), false);
});

Deno.test("Arc Step B: one level of folders, a nested folder goes into its top-level folder (#169)", () => {
  const m = mapArcSidebar(parseArcSidebar(arcFixture()));
  assertEquals(m.tabs.map((t) => [t.url, topFolder(t.folder)]), [
    ["https://fav.example/", ""],
    ["https://a.example/", ""],
    ["https://b.example/", "Work"],
    ["https://c.example/", "Work"],
    ["https://d.example/", ""],
  ]);
  assertEquals(topFolder(["  Work ", "Deep"]), "Work");
  assertEquals(topFolder([]), "");
  assertEquals(topFolder("Solo"), "Solo");
  assertEquals(topFolder(undefined), "");
  assertEquals(topFolder([3]), "");
});

Deno.test("Arc Step B: profile markers in other Swift encodings, and what stays Default", () => {
  const sidebar = (profiles: unknown[]) => ({
    sidebar: {
      containers: [{
        items: profiles.flatMap((_, i) => [
          `p${i}`,
          { id: `p${i}`, childrenIds: [`t${i}`], data: { list: {} } },
          `t${i}`,
          {
            id: `t${i}`,
            parentID: `p${i}`,
            data: {
              tab: { savedURL: `https://s${i}.example/`, savedTitle: "" },
            },
          },
        ]),
        spaces: profiles.map((profile, i) => ({
          id: `s${i}`,
          title: `S${i}`,
          profile,
          containerIDs: ["pinned", `p${i}`],
        })),
      }],
    },
  });
  const json = sidebar([
    { custom: { _0: { directoryBasename: "Profile 1" } } },
    { custom: { directoryBasename: "Profile 2" } },
    { directoryBasename: " Profile 3 " },
    "Profile 4",
    { custom: { _0: { directoryBasename: "" } } },
    null,
  ]);
  assertEquals(parseArcSidebar(json, "Profile 1").spaces.map((s) => s.name), [
    "S0",
  ]);
  assertEquals(parseArcSidebar(json, "Profile 2").spaces.map((s) => s.name), [
    "S1",
  ]);
  assertEquals(parseArcSidebar(json, "Profile 3").spaces.map((s) => s.name), [
    "S2",
  ]);
  // A plain string, an empty name or nothing: Default (as Firefox reads it).
  assertEquals(parseArcSidebar(json, "Default").spaces.map((s) => s.name), [
    "S3",
    "S4",
    "S5",
  ]);
  assertEquals(parseArcSidebar(json, "Profile 4").spaces, []);
});

Deno.test("Arc Step B: fields missing or of another type never stop the parser", () => {
  const base = arcFixture();
  const container = base.sidebar.containers[1] as Record<string, unknown>;
  const variants: unknown[] = [
    {
      sidebar: {
        containers: [{}, { ...container, topAppsContainerIDs: undefined }],
      },
    },
    {
      sidebar: { containers: [{}, { ...container, topAppsContainerIDs: "x" }] },
    },
    {
      sidebar: {
        containers: [{}, {
          ...container,
          spaces: [null, 3, "sX", { title: 5 }],
        }],
      },
    },
    {
      sidebar: {
        containers: [{}, { ...container, items: ["a", null, 7, { id: 3 }] }],
      },
    },
    {
      sidebar: {
        containers: [{}, {
          ...container,
          spaces: [{ title: "T", containerIDs: "pinned" }],
        }],
      },
    },
    { version: 99, sidebar: { containers: [{ ...container }] } },
  ];
  for (const v of variants) {
    const p = parseArcSidebar(v);
    assert(Array.isArray(p.spaces) && Array.isArray(p.favorites));
    mapArcSidebar(p);
  }
  // No Favorites list: the spaces still come.
  assertEquals(parseArcSidebar(variants[0]).spaces.map((s) => s.name), [
    "Alpha",
    "Beta",
  ]);
  // A space without containers keeps its name, with no tab.
  assertEquals(parseArcSidebar(variants[4]).spaces, [{
    name: "T",
    profile: "Default",
    color: null,
    items: [],
  }]);
});

Deno.test("import: the spaces row replaces Arc's bookmarks and Zen's open tabs", () => {
  const zen = ["bookmarks", "history", "tabs", "spaces"];
  assertEquals(skippedForSpaces("zen", zen), "tabs");
  assertEquals(skippedForSpaces("zen", ["tabs"]), "");
  assertEquals(skippedForSpaces("arc", ["bookmarks", "spaces"]), "bookmarks");
  assertEquals(skippedForSpaces("firefox", zen), "");
  assertEquals(skippedForSpaces("toString", zen), "");
  assertEquals(skippedForSpaces("vivaldi", zen), "tabs");
  assertEquals(rowToUntick("zen", zen, "spaces"), "tabs");
  assertEquals(rowToUntick("zen", zen, "tabs"), "spaces");
  assertEquals(rowToUntick("zen", zen, "bookmarks"), "");
  assertEquals(arcBookmarksSkipped("zen", zen), false);
});

Deno.test("import: the default browser from its Windows ProgId", () => {
  assertEquals(browserKeyOfProgId("ChromeHTML"), "chrome");
  assertEquals(browserKeyOfProgId("MSEdgeHTM"), "chromium-edge");
  assertEquals(browserKeyOfProgId("BraveHTML"), "brave");
  assertEquals(browserKeyOfProgId("VivaldiHTM.ABCDEF"), "vivaldi");
  assertEquals(browserKeyOfProgId("OperaStable"), "opera");
  assertEquals(browserKeyOfProgId("Opera GXStable"), "opera-gx");
  assertEquals(browserKeyOfProgId("FirefoxURL-308046B0AF4A39CB"), "firefox");
  assertEquals(browserKeyOfProgId("zenURL-F0DC299D809B9700"), "zen");
  assertEquals(browserKeyOfProgId("LibreWolfHTML-1234"), "librewolf");
  assertEquals(
    browserKeyOfProgId("AppXabc123", "TheBrowserCompany.Arc_ttt1ap7aakyb4!Arc"),
    "arc",
  );
  assertEquals(browserKeyOfProgId("AppXabc123", "Something.Else!App"), "");
  assertEquals(browserKeyOfProgId("HuneURL-1"), "");
  assertEquals(browserKeyOfProgId(""), "");
  assertEquals(browserKeyOfProgId(undefined), "");
});

Deno.test("import: the default browser first, then the recent ones; the others behind Show all", () => {
  const now = Date.UTC(2026, 11, 16);
  const day = 864e5;
  const src = (key: string, ...used: number[]) => ({
    key,
    name: key,
    profiles: used.map((u, i) => ({ id: `p${i}`, used: u })),
  });
  // Thomas's onboarding (2026-12-16): Zen his main browser, Firefox just
  // installed, an old Chrome, an Edge never opened.
  const sources = [
    src("firefox", now - 1 * day),
    src("zen", now - 2 * 3600e3),
    src("chrome", now - 400 * day),
    src("chromium-edge", 0),
  ];
  const r = rankSources(sources, { defaultKey: "zen", now });
  assertEquals(r.shown.map((s) => s.key), ["zen", "firefox"]);
  assertEquals(r.hidden.map((s) => s.key), ["chrome", "chromium-edge"]);
  assertEquals(r.shown[0].isDefault, true);
  // No default known: the most recent first.
  assertEquals(rankSources(sources, { now }).shown.map((s) => s.key), [
    "zen",
    "firefox",
  ]);
  // An old default stays in front.
  assertEquals(
    rankSources(sources, { defaultKey: "chrome", now }).shown.map((s) => s.key),
    ["chrome", "zen", "firefox"],
  );
  // Nothing recent: everything shown, newest first, never an empty list.
  const old = rankSources([
    src("a", now - 200 * day),
    src("b", now - 100 * day),
  ], { now });
  assertEquals(old.shown.map((s) => s.key), ["b", "a"]);
  assertEquals(old.hidden, []);
  // The threshold, and a source's date is its newest profile's, profiles newest first.
  const edge = rankSources([
    src("x", now - (RECENT_USE_DAYS - 1) * day),
    src("y", now - (RECENT_USE_DAYS + 1) * day),
  ], { now });
  assertEquals([edge.shown.map((s) => s.key), edge.hidden.map((s) => s.key)], [[
    "x",
  ], ["y"]]);
  const multi = rankSources([src("m", now - 300 * day, now - day)], { now });
  assertEquals(multi.shown[0].profiles.map((p: { id: string }) => p.id), [
    "p1",
    "p0",
  ]);
  // No date to read (Safari, Chrome Beta...): unknown, so shown, after the dated ones.
  const unknown = rankSources([
    src("old", now - 400 * day),
    { key: "safari", name: "safari", profiles: [{ id: "p0" }] },
    {
      key: "chrome-beta",
      name: "chrome-beta",
      profiles: [{ id: "p0", used: undefined }],
    },
    src("recent", now - day),
  ], { now });
  assertEquals(unknown.shown.map((s) => s.key), [
    "recent",
    "safari",
    "chrome-beta",
  ]);
  assertEquals(unknown.hidden.map((s) => s.key), ["old"]);
  assertEquals(rankSources([], { now }), { shown: [], hidden: [] });
  assertEquals(rankSources(undefined as unknown as [], { now }), {
    shown: [],
    hidden: [],
  });
});

Deno.test("Arc Step B: eight spaces, the tabs of the seventh and eighth land in folders of the first space", () => {
  const n = 8;
  const json = {
    sidebar: {
      containers: [{
        items: Array.from({ length: n }, (_, i) => [
          `p${i}`,
          { id: `p${i}`, childrenIds: [`t${i}`, `f${i}`], data: { list: {} } },
          `t${i}`,
          {
            id: `t${i}`,
            parentID: `p${i}`,
            data: {
              tab: { savedURL: `https://s${i}.example/`, savedTitle: "" },
            },
          },
          `f${i}`,
          {
            id: `f${i}`,
            parentID: `p${i}`,
            title: "Inner",
            childrenIds: [`u${i}`],
            data: { list: {} },
          },
          `u${i}`,
          {
            id: `u${i}`,
            parentID: `f${i}`,
            data: {
              tab: { savedURL: `https://in${i}.example/`, savedTitle: "" },
            },
          },
        ]).flat(),
        spaces: Array.from({ length: n }, (_, i) => ({
          id: `s${i}`,
          title: `S${i}`,
          containerIDs: ["pinned", `p${i}`],
        })),
      }],
    },
  };
  const parsed = parseArcSidebar(json);
  assertEquals(parsed.spaces.length, 8, "every space is read");
  const m = mapArcSidebar(parsed);
  assertEquals(m.spaces.map((s) => s.name), [
    "S0",
    "S1",
    "S2",
    "S3",
    "S4",
    "S5",
  ]);
  const where = (url: string) => {
    const t = m.tabs.find((x) => x.url === url)!;
    return [t.space, topFolder(t.folder)];
  };
  assertEquals(where("https://s5.example/"), ["S5", ""]);
  assertEquals(where("https://s6.example/"), ["S0", "S6"]);
  assertEquals(
    where("https://in7.example/"),
    ["S0", "S7"],
    "its own folder flattens into the space's",
  );
  assertEquals(m.tabs.length, 16, "no tab dropped");
});

Deno.test("Arc import plan: this profile's spaces, top-level folders, digests only, nothing brought twice", async () => {
  const first = await arcImportPlan(arcFixture(), "Default");
  assertEquals(first.spaces.map((x) => x.name), ["Alpha", "Beta"]);
  assertEquals(first.tabs.map((t) => [t.url, t.space, t.pinned, t.folder]), [
    ["https://fav.example/", "Alpha", true, ""],
    ["https://a.example/", "Alpha", true, ""],
    ["https://b.example/", "Alpha", false, "Work"],
    ["https://c.example/", "Alpha", false, "Work"],
    ["https://d.example/", "Beta", true, ""],
  ]);
  for (const t of first.tabs) {
    assert(/^[0-9a-f]{32}$/.test(t.key), "a 128-bit digest");
    assert(!t.key.includes("example"), "never the address");
  }
  // The keys kept after a first import: a second brings nothing, a new tab only.
  const kept = JSON.stringify(first.tabs.map((t) => t.key));
  assertEquals((await arcImportPlan(arcFixture(), "Default", kept)).tabs, []);
  // Another profile: none of Default's spaces.
  assertEquals(await arcImportPlan(arcFixture(), "Profile 9"), {
    spaces: [],
    tabs: [],
  });
  // A broken seen list counts as none.
  assertEquals(
    (await arcImportPlan(arcFixture(), "Default", "{oops")).tabs.length,
    5,
  );
});

Deno.test("import rows: the spaces row and the row it replaces untick each other, in both pages", () => {
  const box = (checked: boolean) => {
    const listeners: Array<() => void> = [];
    return {
      checked,
      addEventListener: (_: string, f: () => void) => listeners.push(f),
      tick(on: boolean) {
        this.checked = on;
        for (const f of listeners) f();
      },
    };
  };
  for (
    const [key, kinds, other] of [
      ["arc", ["bookmarks", "history", "spaces"], "bookmarks"],
      ["zen", ["bookmarks", "tabs", "spaces", "cookies"], "tabs"],
    ] as const
  ) {
    const rows: Record<string, ReturnType<typeof box>> = {};
    for (const k of kinds) rows[k] = box(true);
    let changes = 0;
    assertEquals(linkSpacesRows(key, [...kinds], rows, () => changes++), true);
    assertEquals(
      [rows.spaces.checked, rows[other].checked],
      [true, false],
      `${key}: spaces first`,
    );
    rows[other].tick(true);
    assertEquals([rows.spaces.checked, rows[other].checked], [false, true]);
    rows.spaces.tick(true);
    assertEquals([rows.spaces.checked, rows[other].checked], [true, false]);
    rows.spaces.tick(false);
    assertEquals(rows[other].checked, false, "unticking never ticks the other");
    assertEquals(changes, 3);
    assertEquals(
      rows.history?.checked ?? rows.cookies.checked,
      true,
      "other rows untouched",
    );
  }
  // Firefox, or Arc without its sidebar: nothing linked.
  const plain = { bookmarks: box(true), tabs: box(true) };
  assertEquals(linkSpacesRows("firefox", ["bookmarks", "tabs"], plain), false);
  assertEquals([plain.bookmarks.checked, plain.tabs.checked], [true, true]);
  assertEquals(
    linkSpacesRows("arc", ["bookmarks", "history"], { bookmarks: box(true) }),
    false,
  );
});

Deno.test("import: a slow frecency recompute runs in the background, its errors are logged", async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  let finished = false;
  const errors: unknown[] = [];
  const p = inBackground(async () => {
    await gate;
    finished = true;
  }, (e: unknown) => errors.push(e));
  assertEquals(finished, false, "the caller is not made to wait");
  release();
  await p;
  assertEquals([finished, errors.length], [true, 0]);
  const failing = inBackground(() => {
    throw new Error("places busy");
  }, (e: unknown) => errors.push((e as Error).message));
  await failing;
  assertEquals(errors, ["places busy"]);
  await inBackground(() => Promise.reject(new Error("x")), () => {
    throw new Error("log failed");
  });
});

Deno.test("import: both import pages start the frecency recompute after the import, never waiting for it", () => {
  const importJs = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  assertEquals(importJs.includes("await refreshFrecency"), false);
  assertEquals(importJs.includes("await recalculator"), true);
  // Settings (go handler) and the tour (run): one call each.
  assertEquals(
    importJs.split("recalculateFrecencyInBackground();").length - 1,
    2,
  );
});

Deno.test("Arc: digests are salted per profile, still match from one import to the next", async () => {
  const salt = newArcSalt();
  assert(/^[0-9a-f]{32}$/.test(salt));
  assertNotEquals(salt, newArcSalt());
  const key = arcTabKey({
    space: "Home",
    folder: [],
    url: "https://mail.example/",
  });
  const plain = await arcKeyDigest(key);
  const salted = await arcKeyDigest(key, salt);
  assertNotEquals(salted, plain, "a table of plain digests does not match");
  assertNotEquals(salted, await arcKeyDigest(key, newArcSalt()));
  assertEquals(salted, await arcKeyDigest(key, salt));
  assert(/^[0-9a-f]{32}$/.test(salted));
  const first = await arcImportPlan(arcFixture(), "Default", "[]", salt);
  assert(first.tabs.length > 0);
  const kept = JSON.stringify(first.tabs.map((t) => t.key));
  assertEquals(
    (await arcImportPlan(arcFixture(), "Default", kept, salt)).tabs,
    [],
  );
  assertEquals(
    (await arcImportPlan(arcFixture(), "Default", kept, newArcSalt())).tabs
      .length,
    first.tabs.length,
    "another salt does not recognise the kept digests",
  );
});

Deno.test("Arc: no space for the profile falls back to the bookmarks, or says there is nothing, never done with 0", async () => {
  const none = await arcImportPlan(arcFixture(), "Profile 9");
  assertEquals(none.spaces, []);
  const spaces = ["spaces", "history"];
  // The sidebar has no space and the migrator finds bookmarks: they come in.
  assertEquals(
    arcSpacesOutcome(null, ["bookmarks", "history", "spaces"], spaces),
    {
      row: "skipped",
      kinds: ["history", "bookmarks"],
    },
  );
  assertEquals(
    arcSpacesOutcome(null, ["bookmarks"], ["spaces", "bookmarks"]).kinds,
    ["bookmarks"],
  );
  // Nothing else to bring: the row says so.
  assertEquals(arcSpacesOutcome(null, ["history"], spaces), {
    row: "nothing",
    kinds: spaces,
  });
  assertEquals(arcSpacesOutcome(null, undefined, spaces).row, "nothing");
  // Spaces found, or the step failed.
  assertEquals(arcSpacesOutcome(0, ["bookmarks"], spaces), {
    row: "done",
    kinds: spaces,
  });
  assertEquals(arcSpacesOutcome(3, [], spaces).row, "done");
  assertEquals(arcSpacesOutcome(undefined, [], spaces).row, "failed");
});

Deno.test("Arc: the no-spaces message is in every language", () => {
  const key = "Nothing to import: Arc has no spaces for this profile.";
  for (
    const l of [
      "ar",
      "de",
      "es",
      "fr",
      "hi",
      "it",
      "ja",
      "ko",
      "pt",
      "ru",
      "zh",
    ]
  ) {
    const text = Deno.readTextFileSync(
      new URL(`./chrome/pages/locales/${l}.js`, import.meta.url),
    );
    assert(text.includes(`"${key}": "`), l);
  }
});

Deno.test("import: every browser the importer can list has a capability entry, and the note says what is true", () => {
  const src = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  const chromium = /const CHROMIUM_NAMES = {([^}]*)}/.exec(src)![1];
  const keys = [
    ...[...chromium.matchAll(/^\s*"?([\w-]+)"?:/gm)].map((m) => m[1]),
    ...[...src.matchAll(/^\s{6}key: "([\w-]+)",/gm)].map((m) => m[1]),
  ];
  assert(keys.length >= 18, keys.join());
  for (const k of keys) {
    assert(
      Object.hasOwn(IMPORT_CAPABILITIES, k),
      `no capability entry for ${k}`,
    );
  }
  // Chromium without a session file: bookmarks, history and a password
  // file; no cookies, no open tabs.
  assertEquals(
    importCapabilities("chrome", ["bookmarks", "history", "passwords"], true),
    {
      experimental: false,
      topFolders: false,
      can: ["bookmarks", "history", "passwords"],
      cannot: ["tabs", "cookies"],
      csv: true,
      notes: ["visits", "groups", "unnamedGroups", "lockedSignins"],
    },
  );
  // With one, the open tabs come in, and only the cookies cannot.
  const withTabs = importCapabilities("chrome", ["bookmarks", "tabs"], false);
  assertEquals([withTabs.can, withTabs.cannot], [["bookmarks", "tabs"], [
    "cookies",
  ]]);
  // What each browser keeps that Hune does not (#171): Edge's workspaces
  // and collections, Opera's workspaces, Firefox's containers.
  assert(IMPORT_CAPABILITIES["chromium-edge"].notes.includes("edgeWorkspaces"));
  assert(IMPORT_CAPABILITIES.opera.notes.includes("operaWorkspaces"));
  assert(IMPORT_CAPABILITIES["opera-gx"].notes.includes("operaWorkspaces"));
  for (const k of ["firefox", "librewolf", "waterfox", "zen"] as const) {
    assert(IMPORT_CAPABILITIES[k].notes.includes("containers"), k);
  }
  // Arc's tabs are its sidebar: no note about Chromium's tab groups.
  assertEquals(IMPORT_CAPABILITIES.arc.notes, ["visits", "lockedSignins"]);
  // Arc: experimental, one level of folders.
  const arc = importCapabilities("arc", ["spaces", "history"], false);
  assertEquals([arc.experimental, arc.topFolders, arc.csv], [
    true,
    true,
    false,
  ]);
  // Zen and Firefox: nothing they hold is left out.
  const zen = importCapabilities("zen", [
    "bookmarks",
    "history",
    "tabs",
    "spaces",
    "cookies",
    "passwords",
  ], true);
  assertEquals(zen.cannot, []);
  assertEquals(zen.can.includes("spaces"), true);
  assertEquals(importCapabilities("firefox", ["bookmarks"], true).csv, false);
  // An unknown key says nothing is left out rather than throwing.
  assertEquals(importCapabilities("toString", ["bookmarks"], false).cannot, []);
});

Deno.test("import: the capability note strings are in every language", () => {
  const keys = [
    "Pages without visits are not imported.",
    "Sign-ins come in from every container; a second account of a site goes to a space with its own cookies.",
    "Sign-ins the browser locks to itself stay behind: sign in again on those sites.",
    "The browser's own default bookmarks are not imported.",
    "Experimental.",
    "Can come in: {list}.",
    "Cannot come in: {list}.",
    "Passwords come in through a file you export from the browser.",
    "Folders keep only their top level.",
    "Tab group colours and saved groups are not kept.",
    "Tab groups without a name open as ordinary tabs.",
    "Containers are not kept: their tabs open as ordinary tabs.",
    "Workspaces and collections are not kept.",
    "Workspaces are not kept.",
    "Nothing to import: no web page was open.",
    "The browser encrypts its open tabs: they cannot be read.",
  ];
  for (
    const l of [
      "ar",
      "de",
      "es",
      "fr",
      "hi",
      "it",
      "ja",
      "ko",
      "pt",
      "ru",
      "zh",
    ]
  ) {
    const text = Deno.readTextFileSync(
      new URL(`./chrome/pages/locales/${l}.js`, import.meta.url),
    );
    for (const k of keys) assert(text.includes(`"${k}": "`), `${l}: ${k}`);
  }
});

Deno.test("import: on Windows every Chromium-family browser gives its passwords through a file, never the migrator", () => {
  // Chrome and Edge 127+ use app-bound encryption: the migrator imports none
  // and still says it succeeded.
  assertEquals(chromiumPasswordsViaCsv("WINNT", false), true);
  assertEquals(chromiumPasswordsViaCsv("WINNT", true), true);
  assertEquals(chromiumPasswordsViaCsv("Darwin", false), false);
  assertEquals(chromiumPasswordsViaCsv("Darwin", true), true);
  const src = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  assert(
    src.includes(
      "core.chromiumPasswordsViaCsv(OS, migrator.showsManualPasswordImport)",
    ),
  );
  // A passwords row on the file path is never sent to the migrator.
  assert(src.includes('!(k === "passwords" && profile.csvPasswords)'));
});

Deno.test("import: a passwords file with a byte-order mark or semicolons is put in the form LoginCSVImport reads (fake data)", () => {
  const comma =
    "name,url,username,password,note\r\nex,https://ex.example/,ann,s3cret,\r\n";
  const same = normalizePasswordCsv(comma);
  assertEquals([same.changed, same.rows, same.text], [false, 1, comma]);
  const bom = normalizePasswordCsv("﻿" + comma);
  assertEquals([bom.changed, bom.text, bom.rows], [true, comma, 1]);
  const semi = normalizePasswordCsv(
    '﻿name;url;username;password;note\r\nex;https://ex.example/;ann;pa,ss;\r\nq;https://q.example/;bo;"a;b""c";mémo\r\n',
  );
  assertEquals(semi.rows, 2);
  assertEquals(
    semi.text,
    'name,url,username,password,note\r\nex,https://ex.example/,ann,"pa,ss",\r\nq,https://q.example/,bo,"a;b""c",mémo\r\n',
  );
  // A site marked "never save" has no password: not an entry.
  const never = normalizePasswordCsv(
    "name,url,username,password\nnever,https://never.example/,,\nok,https://ok.example/,u,p\n",
  );
  assertEquals(never.rows, 1);
  assertEquals(never.text.includes("never.example"), false);
  // Tab-separated, LF endings.
  const tabs = normalizePasswordCsv(
    "name\turl\tusername\tpassword\nex\thttps://ex.example/\tann\tpw\n",
  );
  assertEquals(
    tabs.text,
    "name,url,username,password\r\nex,https://ex.example/,ann,pw\r\n",
  );
  assertEquals(normalizePasswordCsv("").rows, 0);
  assertEquals(normalizePasswordCsv(undefined).changed, false);
});

// ------------------------------------------- Chromium session files (#171)

const ok = (bytes: Uint8Array) => chromiumSessionTabs([{ bytes }], MAX_TABS);

Deno.test("CA-01 chromium tabs: two windows, six open tabs, pinned, a collapsed group, a tab and a window closed: exactly the open tabs, in order, at the right address", () => {
  const got = ok(chromiumSession());
  assertEquals(got.status, "ok");
  assertEquals(got.tabs, expectedChromiumTabs());
  // The tab gone back in its history opens where it was, not forward.
  assert(!got.tabs.some((t) => t.url.includes("forward")));
  // Closed tab, closed window and pop-up left out.
  for (const gone of ["closed-tab", "closed-window", "popup"]) {
    assert(!got.tabs.some((t) => t.url.includes(gone)), gone);
  }
});

const vivaldi = (bytes: Uint8Array) =>
  chromiumSessionTabs([{ bytes }], MAX_TABS, true);

Deno.test("Vivaldi (#171): its workspaces come in as spaces, their tabs in them, named stacks as folders; no web panel", () => {
  const got = vivaldi(vivaldiSession());
  assertEquals(got.status, "ok");
  const { spaces, tabs } = vivaldiSpaces(
    vivaldiWorkspaces(vivaldiPreferences()),
    got.tabs,
  );
  assertEquals(spaces, [{ name: "QA Desk" }, { name: "QA Home" }]);
  assertEquals(tabs, vivaldiSpacesTabs());
});

Deno.test("Vivaldi (#171): Chromium's tab groups at Vivaldi's command ids; a Chromium file is not read with them", () => {
  const session = (forVivaldi: boolean) =>
    new Snss(3, forVivaldi).windowType(1)
      .tab(1, 1, 0, "https://a.example/").group(1, GROUP)
      .groupMeta(GROUP, "QA Work").marker().bytes();
  assertEquals(vivaldi(session(true)).tabs[0].folder, "QA Work");
  assertEquals(ok(session(false)).tabs[0].folder, "QA Work");
  assertEquals(vivaldi(session(false)).tabs[0].folder, "");
});

Deno.test("Vivaldi (#171): more than six workspaces, a deleted one, data that cannot be read: no tab is lost", () => {
  const names = ["A", "B", "C", "D", "E", "F", "G"];
  const id = (i: number) => 1700000000001 + i;
  const s = new Snss(3, true).windowType(1)
    .tab(1, 1, 0, "https://seventh.example/").pinned(1)
    .vivaldiTab(1, { workspaceId: id(6) })
    .tab(1, 2, 1, "https://deleted.example/")
    .vivaldiTab(2, { workspaceId: 5 })
    .tab(1, 3, 2, "https://broken.example/")
    .raw(21, new Uint8Array(3))
    .marker().bytes();
  const { spaces, tabs } = vivaldiSpaces(
    vivaldiWorkspaces(vivaldiPreferences(names)),
    vivaldi(s).tabs,
  );
  assertEquals(spaces.map((x) => x.name), names.slice(0, 6));
  type Placed = { space: string; folder: string; pinned: boolean };
  assertEquals(tabs.map((x: Placed) => [x.space, x.folder, x.pinned]), [
    ["A", "G", false],
    ["", "", false],
    ["", "", false],
  ]);
  for (const none of [null, {}, { vivaldi: { workspaces: { list: [{}] } } }]) {
    assertEquals(vivaldiWorkspaces(none), []);
  }
});

Deno.test("CA-01 chromium tabs: a window without a type (not restored by Chromium) and a tab without an address are left out; a group without a name gives plain tabs", () => {
  const bytes = new Snss()
    .windowType(1)
    .tab(1, 1, 0, "https://a.example/")
    .tab(9, 2, 0, "https://no-type.example/")
    .tabWindow(1, 3).tabIndex(3, 1)
    .tab(1, 4, 2, "https://unnamed.example/").group(4, OTHER_GROUP)
    .tab(1, 5, 3, "https://ungrouped.example/").group(5, GROUP).group(5, null)
    .groupMeta(GROUP, "  Named  ")
    .marker().bytes();
  assertEquals(ok(bytes).tabs, [
    {
      url: "https://a.example/",
      title: "https://a.example/",
      pinned: false,
      folder: "",
    },
    {
      url: "https://unnamed.example/",
      title: "https://unnamed.example/",
      pinned: false,
      folder: "",
    },
    {
      url: "https://ungrouped.example/",
      title: "https://ungrouped.example/",
      pinned: false,
      folder: "",
    },
  ]);
});

Deno.test("CA-02 chromium tabs: only http(s), ftp and file addresses; at most MAX_TABS", () => {
  const urls = [
    "https://web.example/",
    "http://plain.example/",
    "ftp://files.example/a.txt",
    "file:///C:/Users/test/page.html",
    "chrome://settings/",
    "edge://favorites/",
    "javascript:alert(1)",
    "data:text/html,x",
    "about:blank",
    "chrome-extension://abc/page.html",
  ];
  const s = new Snss().windowType(1);
  urls.forEach((u, i) => s.tab(1, i + 1, i, u, "T" + i));
  assertEquals(ok(s.marker().bytes()).tabs.map((t) => t.url), urls.slice(0, 4));
  const many = new Snss().windowType(1);
  for (let i = 0; i < MAX_TABS + 5; i++) {
    many.tab(1, i + 1, i, `https://m.example/${i}`);
  }
  const got = ok(many.marker().bytes()).tabs;
  assertEquals(got.length, MAX_TABS);
  assertEquals(got[MAX_TABS - 1].url, `https://m.example/${MAX_TABS - 1}`);
  assertEquals(snssTabs(readSnss(many.marker().bytes()).commands, 3).length, 3);
});

Deno.test("CA-03 chromium tabs: a file cut anywhere never throws, and keeps the tabs read before the cut", () => {
  const full = chromiumSession();
  for (let n = 0; n <= full.length; n++) {
    const got = ok(full.subarray(0, n));
    assert(["ok", "unreadable"].includes(got.status), `${n}: ${got.status}`);
    assert(got.tabs.length <= 6);
  }
  // Commands written after the marker and cut short (here the address of
  // the last tab): the tabs before stay.
  const s = new Snss().windowType(1).tab(1, 1, 0, "https://kept.example/")
    .marker()
    .tabWindow(1, 2).tabIndex(2, 1).nav(2, 0, "https://cut.example/");
  const bytes = s.bytes();
  const cut = ok(bytes.subarray(0, bytes.length - 3));
  assertEquals([cut.status, cut.tabs.map((t) => t.url)], ["ok", [
    "https://kept.example/",
  ]]);
  // Garbage in a command (a size past the end, a broken pickle) is skipped.
  const broken = new Snss().windowType(1)
    .command(6, new Uint8Array([0xff, 0xff, 0xff, 0x7f, 1, 2]))
    .tab(1, 1, 0, "https://after.example/").marker().bytes();
  assertEquals(ok(broken).tabs.map((t) => t.url), ["https://after.example/"]);
  // Not arrays, not session files.
  for (
    const bad of [
      undefined,
      null,
      "SNSS",
      new Uint8Array(3),
      new Uint8Array(64),
    ]
  ) {
    assertEquals(
      chromiumSessionTabs([{ bytes: bad as Uint8Array }], MAX_TABS).status,
      "unreadable",
    );
  }
  assertEquals(
    chromiumSessionTabs(undefined as unknown as [], MAX_TABS).status,
    "none",
  );
});

Deno.test("CA-03 chromium tabs: only Session_ files are listed, newest first; Tabs_ and Apps_ never", () => {
  const names = [
    "Tabs_13399999999999999",
    "Session_13300000000000001",
    "Apps_13399999999999999",
    "Session_13300000000000010",
    "Session_13300000000000002.tmp",
    "Session_",
    "session_13300000000000011",
    "Session_9",
  ];
  // Timestamps past 2^53 still sort right (BigInt).
  assertEquals(newestSessionFiles(names), [
    "Session_13300000000000010",
    "Session_13300000000000001",
    "Session_9",
  ]);
  const objects = newestSessionFiles([{ name: "Tabs_2" }, {
    name: "Session_1",
    x: 1,
  }]);
  assertEquals(objects, [{ name: "Session_1", x: 1 }]);
  assertEquals(newestSessionFiles(undefined as unknown as []), []);
  // import.js lists the folder through newestSessionFiles only, and reads
  // nothing else of it.
  const src = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  assert(
    src.includes("core.newestSessionFiles(all).slice(0, core.SNSS_MAX_FILES)"),
  );
  assert(
    !/Tabs_|Apps_|"Current Session"|"Last Session"/.test(
      src.replace(/\/\/.*$/gm, ""),
    ),
  );
});

Deno.test("CA-03 chromium tabs: the newest complete file decides; one without its marker is passed over, as Chromium does", () => {
  const old = new Snss().windowType(1).tab(1, 1, 0, "https://old.example/")
    .marker().bytes();
  const half = new Snss().windowType(1).tab(1, 1, 0, "https://half.example/")
    .bytes();
  const fresh = new Snss().windowType(1).tab(1, 1, 0, "https://new.example/")
    .marker().bytes();
  const urls = (files: Array<{ bytes: Uint8Array | null }>) =>
    chromiumSessionTabs(files, MAX_TABS).tabs.map((t) => t.url);
  assertEquals(urls([{ bytes: fresh }, { bytes: old }]), [
    "https://new.example/",
  ]);
  assertEquals(urls([{ bytes: half }, { bytes: old }]), [
    "https://old.example/",
  ]);
  // The newest file could not be copied or is too large: an older one
  // would bring back tabs closed since, so nothing is read.
  assertEquals(
    chromiumSessionTabs([{ bytes: null }, { bytes: old }], MAX_TABS).status,
    "unreadable",
  );
  assertEquals(
    chromiumSessionTabs([{ bytes: half }], MAX_TABS).status,
    "unreadable",
  );
  // At most SNSS_MAX_FILES files are tried.
  const files = [...Array(SNSS_MAX_FILES).fill({ bytes: half }), {
    bytes: old,
  }];
  assertEquals(chromiumSessionTabs(files, MAX_TABS).status, "unreadable");
});

Deno.test("CA-04 chromium tabs: an encrypted session says so, an unreadable one too, never an import of 0", () => {
  // command_storage_backend.cc reads 3 (clear) and 5 (encrypted with
  // OSCrypt); 1, 2 and 4 it refuses, and so does Hune.
  assertEquals(ok(new Snss(5).bytes()).status, "encrypted");
  for (const version of [1, 2, 4, 6]) {
    assertEquals(
      ok(new Snss(version).bytes()).status,
      "unreadable",
      String(version),
    );
  }
  assertEquals(
    chromiumSessionTabs([{ encrypted: true }], MAX_TABS).status,
    "encrypted",
  );
  // The newest file encrypted: an older clear one would bring closed tabs back.
  const old = new Snss().windowType(1).tab(1, 1, 0, "https://old.example/")
    .marker().bytes();
  assertEquals(
    chromiumSessionTabs([{ encrypted: true }, { bytes: old }], MAX_TABS).status,
    "encrypted",
  );
  assertEquals(chromiumTabsOutcome("encrypted", 0, 0).row, "encrypted");
  assertEquals(chromiumTabsOutcome("unreadable", 0, 0).row, "unreadable");
  assertEquals(chromiumTabsOutcome("none", 0, 0).row, "unreadable");
  assertEquals(chromiumTabsOutcome("ok", 0, 0).row, "nothing");
  assertEquals(chromiumTabsOutcome("ok", 3, 0).row, "failed");
  assertEquals(chromiumTabsOutcome("ok", 3, 3), { row: "done", count: 3 });
  // The row of each outcome says what happened in words; "done" only with
  // tabs opened.
  const src = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  const body = src.slice(
    src.indexOf("async function chromiumTabs("),
    src.indexOf("async function runChromium("),
  );
  assert(body.includes("report(row, true, outcome.count)"));
  assert(
    body.includes(
      't("The browser encrypts its open tabs: they cannot be read.")',
    ),
  );
  assert(body.includes('t("Nothing to import: no web page was open.")'));
  assert(!/report\(row, true, 0\)/.test(body));
});

// CA-05 (copies removed, nothing logged) is a behaviour of the page's file
// access: the Windows QA check import-chromium-tabs measures it (no
// hune-import-* folder left after the import).

Deno.test("chromium tabs: a history cut by Chromium (from the back, from the front past 50 entries, or in the middle) opens the right entry", () => {
  const u = (p: string) => `https://${p}.example/`;
  const one = (s: Snss) => ok(s.marker().bytes()).tabs.map((t) => t.url);
  const navs = (s: Snss, n: number) => {
    for (let i = 0; i < n; i++) s.nav(1, i, u("a" + i));
    return s;
  };
  const base = () => new Snss().windowType(1).tabWindow(1, 1).tabIndex(1, 0);
  // From the front: a0..a4, the oldest two dropped (a2..a4 now 0..2), a new
  // page b at 3, then back one: a4, not the stale a2.
  assertEquals(
    one(
      navs(base(), 5).selected(1, 4).prunedFromFront(1, 2)
        .prunedFromBack(1, 3).nav(1, 3, u("b")).selected(1, 3).selected(1, 2),
    ),
    [u("a4")],
  );
  // From the back: a0..a2 on a2, the entries from 1 cut: the closest left
  // is a0 (Chromium keeps the current index, then takes the last entry).
  assertEquals(
    one(navs(base(), 3).selected(1, 2).prunedFromBack(1, 1)),
    [u("a0")],
  );
  // In the middle: a1 and a2 removed from a0..a4; a3 moves to 1.
  assertEquals(
    one(navs(base(), 5).selected(1, 4).pruned(1, 1, 2).selected(1, 1)),
    [u("a3")],
  );
  // The current entry removed: the one before it.
  assertEquals(
    one(navs(base(), 5).selected(1, 2).pruned(1, 1, 3)),
    [u("a0")],
  );
  // Commands Chromium refuses change nothing.
  assertEquals(
    one(
      navs(base(), 3).selected(1, 2).prunedFromFront(1, 0).pruned(1, -1, 2)
        .pruned(1, 0, 0),
    ),
    [u("a2")],
  );
});

Deno.test("chromium tabs: memory stays bounded: unused commands are not kept, and a file with too many commands is not read", () => {
  // Commands snssTabs never reads (21: last active time) are skipped.
  const noise = new Snss().windowType(1).tab(1, 1, 0, "https://a.example/");
  for (let i = 0; i < 1000; i++) noise.command(21, new Uint8Array(12));
  const read = readSnss(noise.marker().bytes());
  assertEquals([read.status, read.commands.length], ["ok", 5]);
  const many = new Snss().windowType(1);
  for (let i = 0; i < SNSS_MAX_COMMANDS; i++) many.tabIndex(1, i);
  assertEquals(readSnss(many.marker().bytes()).status, "unreadable");
  assert(SNSS_MAX_BYTES <= 16 * 1024 * 1024);
});

Deno.test("zen import (#171): an older Zen's spaces are read from the copy of its places.sqlite", () => {
  const src = Deno.readTextFileSync(
    new URL("./chrome/pages/import.js", import.meta.url),
  );
  // Offered with any session file, not only zen-sessions.jsonlz4.
  assert(
    src.includes('if (browser.key === "zen" && session) kinds.push("spaces");'),
  );
  // The table Zen's own migration reads, from the copy runGecko opens.
  assert(
    src.includes(
      'db.execute("SELECT * FROM zen_workspaces ORDER BY created_at ASC")',
    ),
  );
  assert(
    src.includes("if (zenSpacesRow) placesSpaces = await zenPlacesSpaces(db);"),
  );
  assert(
    src.includes(
      "zenSpaces(await sessionFiles(profile.dir) ?? profile.session, win, containers, placesSpaces)",
    ),
  );
  assert(
    src.includes(
      "firstRun.spacesFromSessions({ firefox, zen, places }, MAX_TABS)",
    ),
  );
});

Deno.test("qa-import-history: the three fixture states are what they claim (#76)", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { buildHistory, FIXTURE_PAGES } = await import(
    "./qa-import-history.ts"
  );
  const count = (file: string, immutable: boolean) => {
    const url = "file:" + file.replaceAll("\\", "/") +
      (immutable ? "?immutable=1" : "");
    const db = new DatabaseSync(url, { readOnly: true });
    try {
      return Number(
        (db.prepare("SELECT count(*) AS n FROM urls").get() as { n: number }).n,
      );
    } finally {
      db.close();
    }
  };
  const root = Deno.makeTempDirSync({ prefix: "hune-history-test-" });
  const built: Awaited<ReturnType<typeof buildHistory>>[] = [];
  try {
    for (const kind of ["journal", "wal", "locked"] as const) {
      const sub = path.join(root, kind);
      const b = await buildHistory(sub, kind);
      built.push(b);
      const file = path.join(b.dir, "History");
      assertEquals(count(file, true), kind === "wal" ? 0 : FIXTURE_PAGES, kind);
      if (kind === "wal") {
        assert(
          Deno.statSync(file + "-wal").size > 0,
          "the rows are in History-wal",
        );
        assertEquals(
          count(file, false),
          FIXTURE_PAGES,
          "a reader that reads the WAL sees them",
        );
      }
      if (kind === "locked") {
        const other = new DatabaseSync(file, { timeout: 0 });
        let busy = false;
        try {
          other.exec("INSERT INTO meta(key, value) VALUES ('x', 'y')");
        } catch {
          busy = true;
        } finally {
          other.close();
        }
        assert(busy, "another process holds the lock");
      }
    }
  } finally {
    for (const b of built) await b.release();
    try {
      Deno.removeSync(root, { recursive: true });
    } catch { /* a handle may linger on Windows */ }
  }
});

// #174: the sign-ins of a Firefox-family profile.
Deno.test("import: stored origin attributes give a container and a partition, or nothing", () => {
  assertEquals(storedJar({ userContextId: 0, partitionKey: "" }), {
    jar: 0,
    partitionKey: "",
  });
  assertEquals(storedJar({ userContextId: 2 }), { jar: 2, partitionKey: "" });
  assertEquals(
    storedJar({ userContextId: 0, partitionKey: "(https,example.com)" }),
    { jar: 0, partitionKey: "(https,example.com)" },
  );
  // A private window's, first-party isolation's: Hune never holds them.
  assertEquals(storedJar({ privateBrowsingId: 1 }), null);
  assertEquals(storedJar({ firstPartyDomain: "example.com" }), null);
  assertEquals(storedJar({ userContextId: -1 }), null);
  assertEquals(storedJar(null as unknown as object), null);
});

Deno.test("import: one container per site, the default one first, else the one used last", () => {
  const chosen = chooseJars([
    // In both: the default container wins, whatever was used last.
    { site: "both.example", jar: 0, last: 1 },
    { site: "both.example", jar: 2, last: 9 },
    // Only in containers: the one used last.
    { site: "work.example", jar: 2, last: 5 },
    { site: "work.example", jar: 3, last: 7 },
    { site: "work.example", jar: 2, last: 6 },
    // Embedded in the default container, signed in in a container: the
    // partitioned cookie does not hide the sign-in.
    { site: "video.example", jar: 0, partitioned: true, last: 9 },
    { site: "video.example", jar: 4, last: 1 },
    // Only partitioned: nothing chosen, the default container stays.
    { site: "embed.example", jar: 2, partitioned: true, last: 3 },
  ]);
  // The containers with a second account (#332): "both" in 2, "work" in 2;
  // an embed's partitioned cookie is no account.
  assertEquals(
    secondJars([
      { site: "both.example", jar: 0 },
      { site: "both.example", jar: 2 },
      { site: "work.example", jar: 2 },
      { site: "work.example", jar: 3 },
      { site: "both.example", jar: 5, partitioned: true },
    ], chosen),
    [2],
  );
  assertEquals(secondJars([{ site: "work.example", jar: 3 }], chosen), []);
  assertEquals(chosen.get("both.example"), 0);
  assertEquals(chosen.get("work.example"), 3);
  assertEquals(chosen.get("video.example"), 4);
  assertEquals(chosen.has("embed.example"), false);
  assert(jarKept(chosen, "both.example", 0));
  assert(!jarKept(chosen, "both.example", 2));
  assert(jarKept(chosen, "video.example", 4));
  assert(!jarKept(chosen, "video.example", 0));
  assert(jarKept(chosen, "embed.example", 0));
  assert(!jarKept(chosen, "embed.example", 2));
  // A visit without an account in the default container (cookies the page
  // reads) does not hide a sign-in kept in a container.
  const anonymous = { site: "s", jar: 0, last: 9 };
  const signedIn = { site: "s", jar: 2, last: 1, httpOnly: true };
  assertEquals(chooseJars([anonymous, signedIn]).get("s"), 2);
  assertEquals(
    chooseJars([anonymous, { site: "s", jar: 3, last: 5 }, signedIn]).get("s"),
    2,
    "not a container without a sign-in either",
  );
  // The default container stays when it may hold a sign-in itself.
  assertEquals(
    chooseJars([{ ...anonymous, httpOnly: true }, signedIn]).get("s"),
    0,
  );
  assertEquals(
    chooseJars([anonymous, { site: "s", jar: 0, storage: true }, signedIn])
      .get("s"),
    0,
    "a sign-in kept in local storage",
  );
  // A tie goes to the lower container.
  assertEquals(
    chooseJars([{ site: "t", jar: 5, last: 1 }, { site: "t", jar: 3, last: 1 }])
      .get("t"),
    3,
  );
});

Deno.test("import: times in microseconds or milliseconds", () => {
  assertEquals(toMs(1_765_000_000_000_000), 1_765_000_000_000);
  assertEquals(toMs(1_765_000_000_000), 1_765_000_000_000);
  assertEquals(toMs(null), 0);
});

Deno.test("import: the origin of a storage folder", () => {
  assertEquals(storageOrigin("https+++www.example.com"), {
    origin: "https://www.example.com",
    suffix: "",
  });
  assertEquals(storageOrigin("http+++qa.test+8080^userContextId=2"), {
    origin: "http://qa.test:8080",
    suffix: "^userContextId=2",
  });
  assertEquals(
    storageOrigin("https+++a.example^partitionKey=%28https%2Cb.example%29")
      ?.suffix,
    "^partitionKey=%28https%2Cb.example%29",
  );
  for (
    const other of [
      "file++++C++x",
      "moz-extension+++abc",
      "http+++[++1]+80",
      "chrome",
    ]
  ) {
    assertEquals(storageOrigin(other), null, other);
  }
});

Deno.test("import: local storage values, plain or Snappy-compressed", () => {
  // "abc" then a copy of 9 bytes 3 back: "abcabcabcabc".
  const packed = Uint8Array.of(0x0c, 0x08, 0x61, 0x62, 0x63, 0x15, 0x03);
  assertEquals(
    new TextDecoder().decode(snappyUncompress(packed)),
    "abcabcabcabc",
  );
  assertEquals(storageValue(packed, 1), "abcabcabcabc");
  assertEquals(storageValue(new TextEncoder().encode("jeton é"), 0), "jeton é");
  assertEquals(storageValue([0x6f, 0x6b], 0), "ok");
  assertEquals(storageValue("older text column", 0), "older text column");
  // conversion_type 0: UTF-16 code units, for a text with no UTF-8 form.
  const units = () => Uint8Array.of(0x61, 0, 0, 0xd8, 0x62, 0);
  assertEquals(storageValue(units(), 0, 0), "a\ud800b");
  assertEquals(
    storageValue(Uint8Array.of(6, 5 << 2, ...units()), 1, 0),
    "a\ud800b",
    "compressed too",
  );
  // The bytes are wiped, the row's and the uncompressed ones.
  const row = [0x6f, 0x6b];
  const typed = new TextEncoder().encode("secret");
  storageValue(row, 0);
  storageValue(typed, 0);
  assertEquals([...row, ...typed].some(Boolean), false);
  // A literal of 61 bytes takes one more length byte.
  const long = "y".repeat(61);
  const lit = Uint8Array.of(61, 60 << 2, 60, ...new TextEncoder().encode(long));
  assertEquals(storageValue(lit, 1), long);
  let threw = false;
  try {
    snappyUncompress(Uint8Array.of(0x05, 0x05, 0x09));
  } catch {
    threw = true;
  }
  assert(threw, "a copy before any byte is refused");
});

Deno.test("import: only the permissions that keep a sign-in come in", () => {
  assert(isSigninPermission("cookie"));
  assert(isSigninPermission("3rdPartyStorage^https://accounts.example"));
  assert(isSigninPermission("3rdPartyFrameStorage^https://accounts.example"));
  for (
    const t of [
      "camera",
      "desktop-notification",
      "geo",
      "3rdPartyStorage^chrome://x",
    ]
  ) {
    assert(!isSigninPermission(t), t);
  }
});

Deno.test("import: a Chromium cookie opened with its key; the key's bytes and the opened ones are wiped", async () => {
  const text = new TextEncoder();
  const raw = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
  const iv = Uint8Array.from({ length: 12 }, (_, i) => i + 1);
  const seal = async (plain: Uint8Array) => {
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "encrypt",
    ]);
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        plain as BufferSource,
      ),
    );
    return Uint8Array.of(...text.encode("v10"), ...iv, ...sealed);
  };
  // Keeps the buffer the cipher gives back, to look at it afterwards.
  let opened = new Uint8Array(0);
  const subtle = {
    importKey: crypto.subtle.importKey.bind(crypto.subtle),
    decrypt: async (...a: Parameters<SubtleCrypto["decrypt"]>) => {
      const buffer = await crypto.subtle.decrypt(...a);
      opened = new Uint8Array(buffer);
      return buffer;
    },
  } as unknown as SubtleCrypto;
  const v23 = await seal(text.encode("value-é"));
  const v24 = await seal(
    Uint8Array.of(...new Uint8Array(32).fill(7), ...text.encode("newer")),
  );
  const bytes = raw.slice();
  const key = await chromiumAesKey(bytes, subtle);
  assertEquals(bytes.some(Boolean), false, "the key's bytes");
  assertEquals(await chromiumCookieValue(v23, key, 23, subtle), "value-é");
  assertEquals([opened.length > 0, opened.some(Boolean)], [true, false]);
  assertEquals(await chromiumCookieValue(v24, key, 24, subtle), "newer");
  assertEquals([opened.length > 0, opened.some(Boolean)], [true, false]);
});

Deno.test("import: a Chromium cookie's time, cipher, SameSite and scheme", () => {
  // 2026-12-23T00:00:00Z in microseconds since 1601.
  const ms = Date.UTC(2026, 11, 23);
  assertEquals(chromiumTimeMs((ms + 11644473600000) * 1000), ms);
  assertEquals(chromiumTimeMs(0), 0);
  assertEquals(chromiumCipher(new TextEncoder().encode("v10xxxx")), "v10");
  assertEquals(chromiumCipher(new TextEncoder().encode("v20xxxx")), "v20");
  assertEquals(chromiumCipher(new TextEncoder().encode("v11xxxx")), "other");
  assertEquals(chromiumCipher(Uint8Array.of(1, 0, 0, 0)), "other");
  assertEquals([-1, 0, 1, 2, 7].map(chromiumSameSite), [256, 0, 1, 2, 256]);
  assertEquals([0, 1, 2].map(chromiumSchemeMap), [3, 1, 2]);
});

Deno.test("#332: a container's name: the user's, or Firefox's own four by number", () => {
  const label = (id: number) => `<${id}>`;
  const file = [{ userContextId: 2 }, { userContextId: 7, name: " Boulot " }];
  assertEquals(containerName(file, 7, label), "Boulot");
  assertEquals(containerName(file, 2, label), "<2>");
  assertEquals(containerName([], 4, label), "<4>");
  assertEquals(containerName(file, 9, label), "");
});

Deno.test("opera bookmarks: custom_root is read in order, the speed dial as a folder, never the trash", () => {
  const url = (name: string, at: string) => ({ type: "url", name, url: at });
  const folder = (name: string, children: unknown[]) => ({
    type: "folder",
    name,
    children,
  });
  const json = {
    roots: {
      bookmark_bar: folder("Bar", [url("bar", "https://bar.example/")]),
      custom_root: {
        userRoot: folder("All", [
          folder("F", [url("in", "https://in.example/"), folder("Empty", [])]),
          url("top", " https://top.example/ "),
          url("page", "opera://settings/"),
          url("broken", "not an address"),
        ]),
        unsorted: folder("Unsorted", [url("loose", "https://loose.example/")]),
        speedDial: folder("Speed Dial", [url("dial", "https://dial.example/")]),
        trash: folder("Trash", [url("gone", "https://gone.example/")]),
      },
    },
  };
  assertEquals(operaBookmarks(json, 2), [
    {
      type: 2,
      title: "F",
      children: [
        { url: "https://in.example/", title: "in" },
        { type: 2, title: "Empty", children: [] },
      ],
    },
    { url: "https://top.example/", title: "top" },
    { url: "https://loose.example/", title: "loose" },
    {
      type: 2,
      title: "Speed Dial",
      children: [{ url: "https://dial.example/", title: "dial" }],
    },
  ]);
  // A Chrome file, or a damaged one, brings nothing more.
  assertEquals(operaBookmarks({ roots: { bookmark_bar: {} } }, 2), []);
  assertEquals(operaBookmarks(null, 2), []);
});
