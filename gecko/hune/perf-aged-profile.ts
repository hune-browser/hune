// SPDX-License-Identifier: MPL-2.0
//
// Does the browser slow down as its profile ages? (issue #203)
//
// Builds SYNTHETIC aged profiles, by hand and from made-up data only (no real
// profile is read): the browser itself is started on an empty profile and fed
// through Marionette with PlacesUtils (history visits, bookmarks in folders,
// favicons, lazy tabs in folders), level after level, so each level is the
// previous one plus a few more days of use. Every level is saved closed, then
// copied and started again for each round, and measured:
//
//   start (window ready, first paint, session restored, first usable tab),
//   new tab, Ctrl+T quick search, address bar suggestion latency, the palette's
//   history and bookmark queries, idle memory, shutdown time, file sizes.
//
//   deno run -A hune/perf-aged-profile.ts --hune <Hune folder>
//       [--exe firefox=<firefox.exe>,zen=<zen.exe>] [--levels first,fresh,10k,50k,200k]
//       [--also <prefs for Hune, JSON>]
//       [--rounds 3] [--idle 10] [--quick] [--out <dir>]
//
// "-stale" levels are the same profile before Places had time to recalculate
// the frecency of what was just written (what an import leaves, #170).
// Method and results: docs/perf/aged-profile.md. Runs headless in the QA
// sandbox (launchHune): it never touches a real profile.

import * as path from "@std/path";
import { copy, ensureDir } from "@std/fs";
import { arg, exeOf, quit, type Session, sleep, start } from "./qa-core.ts";
import { median } from "./perfmon_core.ts";

export interface Level {
  id: string;
  visits: number;
  bookmarks: number;
  icons: number;
  tabs: number;
  /** Also measured before Places recalculated the frecency of this level. */
  stale?: boolean;
}

export const LEVELS: Level[] = [
  { id: "fresh", visits: 0, bookmarks: 0, icons: 0, tabs: 1 },
  { id: "10k", visits: 10_000, bookmarks: 1_000, icons: 1_000, tabs: 20 },
  {
    id: "50k",
    visits: 50_000,
    bookmarks: 5_000,
    icons: 3_000,
    tabs: 60,
    stale: true,
  },
  {
    id: "200k",
    visits: 200_000,
    bookmarks: 5_000,
    icons: 5_000,
    tabs: 150,
    stale: true,
  },
];

/** A visited page has this many visits on average. */
export const VISITS_PER_PAGE = 5;
/** One bookmark folder per this many bookmarks, one tab folder per this many tabs. */
export const BOOKMARKS_PER_FOLDER = 50;
export const TABS_PER_FOLDER = 10;

export function pagesOf(visits: number): number {
  return Math.ceil(visits / VISITS_PER_PAGE);
}

export interface Metrics {
  readyMs: number;
  firstPaintMs: number | null;
  restoredMs: number | null;
  usableMs: number | null;
  shownMs: number | null;
  newTabMs: number | null;
  newTabLinksMs: number | null;
  newTabWarmMs: number | null;
  topSitesMs: number | null;
  launcherMs: number | null;
  urlbarFirstMs: number | null;
  urlbarDoneMs: number | null;
  urlbarMissMs: number | null;
  paletteHistoryMs: number | null;
  paletteBookmarksMs: number | null;
  idleMB: number | null;
  quitMs: number;
}

export type MetricKey = keyof Metrics;

export const COLUMNS: [MetricKey, string][] = [
  ["readyMs", "Window ready"],
  ["restoredMs", "Session restored"],
  ["usableMs", "First tab usable"],
  ["shownMs", "Interface shown"],
  ["newTabMs", "New tab (first)"],
  ["newTabLinksMs", "New tab links"],
  ["newTabWarmMs", "New tab (warm)"],
  ["topSitesMs", "Top sites query"],
  ["launcherMs", "Ctrl+T"],
  ["urlbarFirstMs", "Address bar, first row"],
  ["urlbarDoneMs", "Address bar, done"],
  ["urlbarMissMs", "Address bar, no match"],
  ["paletteHistoryMs", "Palette history query"],
  ["paletteBookmarksMs", "Palette bookmark query"],
  ["idleMB", "Idle memory (MB)"],
  ["quitMs", "Shutdown"],
];

export function medianOf(values: (number | null | undefined)[]): number | null {
  const xs = values.filter((v): v is number =>
    typeof v === "number" && Number.isFinite(v)
  );
  return xs.length ? Math.round(median(xs) * 10) / 10 : null;
}

export function tableOf(
  rows: { browser: string; level: string; runs: Partial<Metrics>[] }[],
  columns: [MetricKey, string][] = COLUMNS,
): string {
  const head = ["Browser", "Profile", ...columns.map((c) => c[1])];
  const lines = [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
  ];
  for (const r of rows) {
    const cells = columns.map(([k]) => {
      const v = medianOf(r.runs.map((x) => x[k]));
      return v === null ? "-" : String(v);
    });
    lines.push(`| ${[r.browser, r.level, ...cells].join(" | ")} |`);
  }
  return lines.join("\n");
}

// ---- Seeding (runs inside the browser, through Marionette) -----------------

const PLACES =
  `ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs")`;

/** Pages [from, to): 1 to 9 visits each over 90 days, titles, https URLs. */
export const SEED_HISTORY = `return (async () => {
  const { PlacesUtils } = ${PLACES};
  const [from, to, hosts] = arguments;
  const now = Date.now(), DAY = 86400000;
  const infos = [];
  for (let i = from; i < to; i++) {
    const n = 1 + (i * 7) % 9;
    infos.push({
      url: "https://site" + (i % hosts) + ".example/p/" + i,
      title: "Page " + i + " of site " + (i % hosts),
      visits: Array.from({ length: n }, (_, k) => ({
        date: new Date(now - ((i * 2654435761 + k * 9973) % (90 * DAY))),
        transition: k ? PlacesUtils.history.TRANSITIONS.LINK : PlacesUtils.history.TRANSITIONS.TYPED,
      })),
    });
  }
  await PlacesUtils.history.insertMany(infos);
  return infos.length;
})();`;

/** Bookmarks [from, to) in folders of 50, on pages of the history when they exist. */
export const SEED_BOOKMARKS = `return (async () => {
  const { PlacesUtils } = ${PLACES};
  const [from, to, pages, hosts, perFolder] = arguments;
  const folders = new Map();
  for (let i = from; i < to; i++) {
    const f = Math.floor(i / perFolder);
    if (!folders.has(f)) {
      folders.set(f, { type: PlacesUtils.bookmarks.TYPE_FOLDER, title: "Folder " + f, children: [] });
    }
    folders.get(f).children.push({
      url: i < pages ? "https://site" + (i % hosts) + ".example/p/" + i : "https://bookmark" + i + ".example/",
      title: "Bookmark " + i,
    });
  }
  await PlacesUtils.bookmarks.insertTree({
    guid: PlacesUtils.bookmarks.menuGuid,
    children: [...folders.values()],
  });
  return to - from;
})();`;

/** Favicons for pages [from, to): one 1.4 KB SVG each, as a data URI. */
export const SEED_ICONS = `return (async () => {
  const { PlacesUtils } = ${PLACES};
  const [from, to, hosts] = arguments;
  for (let start = from; start < to; start += 50) {
    const jobs = [];
    for (let i = start; i < Math.min(to, start + 50); i++) {
      const filler = ("m" + i + " ").repeat(200).slice(0, 1200);
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#' +
        ((i * 2654435761) % 0xffffff).toString(16).padStart(6, "0") + '"/><!--' + filler + '--></svg>';
      jobs.push(PlacesUtils.favicons.setFaviconForPage(
        Services.io.newURI("https://site" + (i % hosts) + ".example/p/" + i),
        Services.io.newURI("https://site" + (i % hosts) + ".example/f/" + i + ".svg"),
        Services.io.newURI("data:image/svg+xml;base64," + btoa(svg)),
      ).catch(() => {}));
    }
    await Promise.all(jobs);
  }
  return to - from;
})();`;

/** Lazy tabs [from, to), in folders of 10; the first tab stays the new tab. */
export const SEED_TABS = `return (async () => {
  const [from, to, perFolder] = arguments;
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  let group = [];
  const flush = (n) => {
    if (!group.length) return;
    try {
      gBrowser.addTabGroup(group, { label: "Folder " + n, insertBefore: group[0] }).collapsed = true;
    } catch (_) {}
    group = [];
  };
  for (let i = from; i < to; i++) {
    const tab = gBrowser.addTrustedTab("https://site" + i + ".example/tab/" + i, {
      inBackground: true,
      createLazyBrowser: true,
      title: "Tab " + i + " of the session",
      triggeringPrincipal: system,
    });
    group.push(tab);
    if (group.length === perFolder) flush(Math.floor(i / perFolder));
  }
  flush("last");
  return gBrowser.tabs.length;
})();`;

export const COUNTS = `return (async () => {
  const { PlacesUtils } = ${PLACES};
  const db = await PlacesUtils.promiseDBConnection();
  const one = async (sql) => (await db.execute(sql))[0].getResultByIndex(0);
  let stale = null;
  try { stale = await one("SELECT count(*) FROM moz_places WHERE recalc_frecency = 1"); } catch (_) {}
  return {
    pages: await one("SELECT count(*) FROM moz_places"),
    visits: await one("SELECT count(*) FROM moz_historyvisits"),
    bookmarks: await one("SELECT count(*) FROM moz_bookmarks WHERE type = 1"),
    stale,
    tabs: gBrowser.tabs.length,
    sleeping: [...gBrowser.tabs].filter((t) => t.hasAttribute("pending")).length,
    processes: ChromeUtils.getAllDOMProcesses().length,
  };
})();`;

/** Waits until Places has recalculated every frecency, at most `arguments[0]` s. */
export const SETTLE = `return (async () => {
  const { PlacesUtils } = ${PLACES};
  const db = await PlacesUtils.promiseDBConnection();
  const end = Date.now() + arguments[0] * 1000;
  let left = -1;
  while (Date.now() < end) {
    try {
      left = (await db.execute("SELECT count(*) FROM moz_places WHERE recalc_frecency = 1"))[0].getResultByIndex(0);
    } catch (_) { return -2; }
    if (!left) return 0;
    try { Cc["@mozilla.org/places/frecency-recalculator;1"].getService(Ci.nsIObserver).wrappedJSObject.recalculateSomeFrecencies(); } catch (_) {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  return left;
})();`;

// ---- Measuring ---------------------------------------------------------------

const STARTUP_INFO = `const i = Services.startup.getStartupInfo();
  const n = (d) => (d instanceof Date ? d.getTime() : null);
  return { process: n(i.process), firstPaint: n(i.firstPaint), restored: n(i.sessionRestored) };`;

/**
 * Hune's bars on screen, from the process start: the first frame that shows
 * them in the start-up recorder (hune-theme/startup-frames.ts), which only
 * runs with --also '{"hune.qa.startupFrames":true}'. Null otherwise.
 */
const SHOWN =
  `const f = (window.huneStartupFrames ?? []).find((x) => x.opacity > 0);
  return f ? performance.timing.domContentLoadedEventStart + f.t - Services.startup.getStartupInfo().process.getTime() : null;`;

const NEW_TAB = `return (async () => {
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  const isNewTab = (spec) => /^(about:(newtab|home)|chrome:\\/\\/hune)/.test(spec);
  const once = async () => {
    const t0 = performance.now();
    const tab = gBrowser.addTab("about:newtab", { triggeringPrincipal: system });
    gBrowser.selectedTab = tab;
    const b = tab.linkedBrowser;
    const loadMs = await new Promise((res) => {
      const l = {
        onStateChange(br, wp, req, flags) {
          const stop = Ci.nsIWebProgressListener.STATE_STOP | Ci.nsIWebProgressListener.STATE_IS_WINDOW;
          if (br === b && (flags & stop) === stop && isNewTab(br.currentURI?.spec ?? "")) {
            gBrowser.removeTabsProgressListener(l);
            res(performance.now() - t0);
          }
        },
        QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
      };
      gBrowser.addTabsProgressListener(l);
      setTimeout(() => { gBrowser.removeTabsProgressListener(l); res(null); }, 15000);
    });
    let linksMs = null;
    for (let w = 0; w < 300 && loadMs !== null; w++) {
      const n = b.contentDocument?.querySelectorAll("#sites a").length ?? 0;
      if (n) { linksMs = performance.now() - t0; break; }
      await new Promise((r) => setTimeout(r, 10));
    }
    gBrowser.removeTab(tab, { animate: false });
    return { loadMs, linksMs };
  };
  const first = await once();
  await new Promise((r) => setTimeout(r, 500));
  const second = await once();
  await new Promise((r) => setTimeout(r, 500));
  const third = await once();
  return { first, warm: [second.loadMs, third.loadMs].filter((x) => x !== null) };
})();`;

const TOP_SITES = `return (async () => {
  const { NewTabUtils } = ChromeUtils.importESModule("resource://gre/modules/NewTabUtils.sys.mjs");
  const { PlacesUtils } = ${PLACES};
  const t0 = performance.now();
  try {
    Cc["@mozilla.org/places/frecency-recalculator;1"].getService(Ci.nsIObserver).wrappedJSObject.recalculateSomeFrecencies();
  } catch (_) {}
  await NewTabUtils.activityStreamLinks.getTopSites({
    numItems: 5, includeFavicon: false, onePerDomain: true,
    topsiteFrecency: PlacesUtils.history.pageFrecencyThreshold(30, 1, false),
  });
  return performance.now() - t0;
})();`;

const CTRL_T = `return (async () => {
  window.focus();
  gBrowser.selectedBrowser.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return null;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  const t = new KeyboardEvent("", { key: "t", code: "KeyT", keyCode: KeyboardEvent.DOM_VK_T });
  const t0 = performance.now();
  tip.keydown(ctrl); tip.keydown(t); tip.keyup(t); tip.keyup(ctrl);
  while (performance.now() - t0 < 5000) {
    if (document.documentElement.hasAttribute("hune-launcher") && gURLBar.focused) return performance.now() - t0;
    await new Promise((r) => setTimeout(r, 2));
  }
  return null;
})();`;

const URLBAR_QUERY = `return (async () => {
  const one = (s) => new Promise((res) => {
    const c = gURLBar.controller, t0 = performance.now();
    let first = null;
    const l = {
      onQueryStarted() {},
      onQueryResults() { if (first === null) first = performance.now() - t0; },
      onQueryCancelled() { c.removeListener(l); res(null); },
      onQueryFinished() { c.removeListener(l); res({ first, done: performance.now() - t0 }); },
    };
    c.addListener(l);
    gURLBar.focus();
    gURLBar.search(s);
    setTimeout(() => { c.removeListener(l); res(null); }, 15000);
  });
  const out = {};
  for (const [name, text] of [["common", "s"], ["site", "site12"], ["miss", "zzqxv"]]) {
    const a = await one(text);
    await new Promise((r) => setTimeout(r, 300));
    const b = await one(text);
    out[name] = { cold: a, warm: b };
  }
  gURLBar.view.close();
  gURLBar.handleRevert();
  return out;
})();`;

/** The palette's history and bookmark lookups, as command-palette/history-provider.ts makes them. */
const PALETTE = `return (async () => {
  const { PlacesUtils } = ${PLACES};
  const t0 = performance.now();
  const q = PlacesUtils.history.getNewQuery();
  q.searchTerms = "page";
  q.beginTime = (Date.now() - 7 * 86400000) * 1000;
  q.endTime = Date.now() * 1000;
  const o = PlacesUtils.history.getNewQueryOptions();
  o.sortingMode = Ci.nsINavHistoryQueryOptions.SORT_BY_DATE_DESCENDING;
  o.maxResults = 10;
  const root = PlacesUtils.history.executeQuery(q, o).root;
  root.containerOpen = true;
  const rows = root.childCount;
  root.containerOpen = false;
  const history = performance.now() - t0;
  const t1 = performance.now();
  const found = await PlacesUtils.bookmarks.search("Bookmark 1");
  return { history, rows, bookmarks: performance.now() - t1, found: found.length };
})();`;

const MEMORY = `return (async () => {
  const p = await ChromeUtils.requestProcInfo();
  return (p.memory + p.children.reduce((s, c) => s + c.memory, 0)) / 1048576;
})();`;

/** --also: prefs (a JSON object) for Hune only, such as hune.features.enabled. */
const HUNE_ALSO: Record<string, string | number | boolean> = JSON.parse(
  arg("--also", "") || "{}",
);

export interface Browser {
  name: string;
  exe: string;
  hune: boolean;
}

export function prefsOf(
  b: Browser,
): Record<string, string | number | boolean> {
  return {
    "browser.shell.checkDefaultBrowser": false,
    "browser.startup.page": 3,
    "browser.startup.homepage_override.mstone": "ignore",
    "startup.homepage_welcome_url": "",
    "startup.homepage_welcome_url.additional": "",
    "datareporting.policy.dataSubmissionEnabled": false,
    "toolkit.telemetry.enabled": false,
    "app.update.auto": false,
    "app.update.enabled": false,
    "app.normandy.enabled": false,
    "browser.aboutwelcome.enabled": false,
    "browser.tabs.warnOnClose": false,
    "browser.warnOnQuit": false,
    "zen.welcome-screen.seen": true,
    ...(b.hune
      ? {
        "hune.onboarding.done": true,
        "hune.theme.mode": "day",
        "hune.favicons.auto": false,
      }
      : {}),
  };
}

export async function open(
  bin: string,
  b: Browser,
  profile: string,
  extra: Record<string, string | number | boolean> = {},
): Promise<Session> {
  const s = await start(bin, {
    profile,
    exe: b.exe,
    prefs: { ...prefsOf(b), ...extra },
    coldStart: false,
  });
  await s.m.send("WebDriver:SetTimeouts", { script: 600_000 });
  await s.m.setContext("chrome");
  return s;
}

export async function run<T>(
  s: Session,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  const r = await s.m.sendWithTimeout(
    "WebDriver:ExecuteScript",
    { script, args },
    600_000,
  );
  return r?.value as T;
}

function sizes(profile: string): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (name: string, file: string) => {
    try {
      out[name] = Math.round(
        Deno.statSync(path.join(profile, file)).size / 1024,
      );
    } catch { /* absent */ }
  };
  add("placesKB", "places.sqlite");
  add("placesWalKB", "places.sqlite-wal");
  add("faviconsKB", "favicons.sqlite");
  add("sessionKB", path.join("sessionstore-backups", "recovery.jsonlz4"));
  return out;
}

/** Feeds `level` on top of what `have` already holds, in chunks the 30 s script limit allows. */
async function feed(s: Session, level: Level, have: Level): Promise<void> {
  const pages = pagesOf(level.visits), had = pagesOf(have.visits);
  const hosts = Math.max(50, Math.min(2000, Math.floor(pages / 25)));
  for (let from = had; from < pages; from += 1000) {
    await run(s, SEED_HISTORY, [from, Math.min(pages, from + 1000), hosts]);
  }
  for (let from = have.bookmarks; from < level.bookmarks; from += 1000) {
    await run(s, SEED_BOOKMARKS, [
      from,
      Math.min(level.bookmarks, from + 1000),
      pages,
      hosts,
      BOOKMARKS_PER_FOLDER,
    ]);
  }
  for (let from = have.icons; from < level.icons; from += 500) {
    await run(s, SEED_ICONS, [from, Math.min(level.icons, from + 500), hosts]);
  }
  if (level.tabs > have.tabs) {
    await run(s, SEED_TABS, [have.tabs, level.tabs, TABS_PER_FOLDER]);
  }
}

async function measure(
  bin: string,
  b: Browser,
  profile: string,
  idleSec: number,
): Promise<Metrics & { counts: unknown; files: Record<string, number> }> {
  const s = await open(bin, b, profile, b.hune ? HUNE_ALSO : {});
  const ready = Date.now() - s.started;
  const info = await run<
    {
      process: number | null;
      firstPaint: number | null;
      restored: number | null;
    }
  >(
    s,
    STARTUP_INFO,
  );
  const since = (t: number | null) =>
    t !== null && info.process !== null ? t - info.process : null;
  // First usable tab: the selected tab has finished loading.
  let usableMs: number | null = null;
  for (let i = 0; i < 600; i++) {
    const done = await run<boolean>(
      s,
      `const b = gBrowser.selectedBrowser;
       return !b.webProgress?.isLoadingDocument && /^(about:(newtab|home)|chrome:|https?:)/.test(b.currentURI?.spec ?? "");`,
    );
    if (done) {
      usableMs = Date.now() - s.started;
      break;
    }
    await sleep(25);
  }
  await sleep(idleSec * 1000);
  const idleMB = await run<number>(s, MEMORY).catch(() => null);
  const counts = await run(s, COUNTS).catch(() => null);
  const shownMs = await run<number | null>(s, SHOWN).catch(() => null);

  const nt = await run<
    { first: { loadMs: number | null; linksMs: number | null }; warm: number[] }
  >(s, NEW_TAB).catch(() => null);
  const topSites = b.hune
    ? await run<number>(s, TOP_SITES).catch(() => null)
    : null;
  const palette = await run<{ history: number; bookmarks: number }>(s, PALETTE)
    .catch(() => null);
  const launcher = b.hune
    ? await run<number | null>(s, CTRL_T).catch(() => null)
    : null;
  const bar = await run<
    Record<
      string,
      {
        cold: { first: number; done: number } | null;
        warm: { done: number } | null;
      }
    >
  >(s, URLBAR_QUERY).catch((e) => {
    console.log("[aged] address bar:", String(e).slice(0, 300));
    return null;
  });

  const q0 = Date.now();
  await quit(s);
  const quitMs = Date.now() - q0;
  return {
    readyMs: ready,
    firstPaintMs: since(info.firstPaint),
    restoredMs: since(info.restored),
    usableMs,
    shownMs,
    newTabMs: nt?.first.loadMs ?? null,
    newTabLinksMs: nt?.first.linksMs ?? null,
    newTabWarmMs: medianOf(nt?.warm ?? []),
    topSitesMs: topSites,
    launcherMs: launcher,
    urlbarFirstMs: bar?.common?.cold?.first ?? null,
    urlbarDoneMs: bar?.common?.cold?.done ?? null,
    urlbarMissMs: bar?.miss?.cold?.done ?? null,
    paletteHistoryMs: palette?.history ?? null,
    paletteBookmarksMs: palette?.bookmarks ?? null,
    idleMB,
    quitMs,
    counts,
    files: sizes(profile),
  };
}

export function parseExes(value: string): Browser[] {
  return value.split(",").filter(Boolean).map((p) => {
    const [name, ...rest] = p.split("=");
    return { name, exe: rest.join("="), hune: false };
  });
}

async function main(): Promise<number> {
  const bin = arg("--hune", "");
  if (!bin) {
    console.error("--hune <Hune folder> is required");
    return 2;
  }
  const quick = Deno.args.includes("--quick");
  const rounds = Number(arg("--rounds", quick ? "2" : "3"));
  const idleSec = Number(arg("--idle", quick ? "4" : "10"));
  const wanted = arg("--levels", LEVELS.map((l) => l.id).join(",")).split(",");
  const levels = LEVELS.filter((l) => wanted.includes(l.id));
  const out = path.resolve(arg("--out", path.join("_dist", "perf-aged")));
  const work = Deno.makeTempDirSync({ prefix: "hune-aged-" });
  const browsers: Browser[] = [
    { name: "Hune", exe: exeOf(bin), hune: true },
    ...parseExes(arg("--exe", "")).map((b) => ({
      ...b,
      name: b.name[0].toUpperCase() + b.name.slice(1),
    })),
  ];
  await ensureDir(out);

  const rows: {
    browser: string;
    level: string;
    runs: Partial<Metrics>[];
    counts?: unknown;
    files?: unknown;
  }[] = [];
  try {
    for (const b of browsers) {
      console.log(`[aged] ${b.name}: building ${levels.length} levels`);
      const masters = new Map<string, string>();
      const cur = path.join(work, `${b.name}-cur`);
      await ensureDir(cur);
      let have: Level = { id: "", visits: 0, bookmarks: 0, icons: 0, tabs: 1 };
      const snapshot = async (id: string) => {
        const dir = path.join(work, `${b.name}-${id}`);
        await copy(cur, dir, { overwrite: true });
        masters.set(id, dir);
      };
      // "first": a profile never started, copied empty for every round (a
      // new user's first launch; "fresh" is the same profile once started).
      if (wanted.includes("first")) {
        const dir = path.join(work, `${b.name}-first`);
        await ensureDir(dir);
        masters.set("first", dir);
      }
      for (const level of levels) {
        let s = await open(bin, b, cur, b.hune ? HUNE_ALSO : {});
        if (level.id !== "fresh") await feed(s, level, have);
        have = level;
        if (level.stale) {
          await sleep(1500);
          await quit(s);
          await snapshot(`${level.id}-stale`);
          s = await open(bin, b, cur, b.hune ? HUNE_ALSO : {});
        }
        if (level.id !== "fresh") {
          const left = await run<number>(s, SETTLE, [240]);
          console.log(`[aged] ${b.name} ${level.id}: frecencies left ${left}`);
        }
        await sleep(1500);
        await quit(s);
        await snapshot(level.id);
      }
      const ids = [...masters.keys()].sort((x, y) =>
        levelOrder(x) - levelOrder(y)
      );
      const runs = new Map<string, Partial<Metrics>[]>();
      const extra = new Map<string, { counts?: unknown; files?: unknown }>();
      for (let r = 0; r < rounds; r++) {
        for (const id of ids) {
          const profile = path.join(work, `${b.name}-run-${id}`);
          await Deno.remove(profile, { recursive: true }).catch(() => {});
          await copy(masters.get(id)!, profile);
          const m = await measure(bin, b, profile, idleSec);
          console.log(
            `[aged] ${b.name} ${id} round ${r + 1}: ${JSON.stringify(m)}`,
          );
          if (!runs.has(id)) runs.set(id, []);
          runs.get(id)!.push(m);
          extra.set(id, { counts: m.counts, files: m.files });
          await Deno.remove(profile, { recursive: true }).catch(() => {});
        }
      }
      for (const id of ids) {
        rows.push({
          browser: b.name,
          level: id,
          runs: runs.get(id)!,
          ...extra.get(id),
        });
      }
    }
  } finally {
    await Deno.remove(work, { recursive: true }).catch(() => {});
  }

  const table = tableOf(rows);
  const info = rows.map((r) =>
    `${r.browser} ${r.level}: ${JSON.stringify(r.counts)} ${
      JSON.stringify(r.files)
    }`
  ).join("\n");
  await Deno.writeTextFile(
    path.join(out, "results.json"),
    JSON.stringify({ rounds, idleSec, rows }, null, 2),
  );
  await Deno.writeTextFile(
    path.join(out, "results.md"),
    `${table}\n\nMedians of ${rounds} rounds, milliseconds unless noted.\n\n\`\`\`\n${info}\n\`\`\`\n`,
  );
  console.log(table);
  return 0;
}

function levelOrder(id: string): number {
  const base = id.replace(/-stale$/, "");
  const i = LEVELS.findIndex((l) => l.id === base);
  return i * 2 + (id.endsWith("-stale") ? 0 : 1);
}

if (import.meta.main) Deno.exit(await main());
