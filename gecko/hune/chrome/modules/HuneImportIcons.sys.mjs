// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// The icons of an import's bookmarks (RC6, A1 to A3). Imported bookmarks
// come without their icons. First the import copies the icons the source
// browser already holds, from the copy of its icon database it made
// (copyFromSource: on the device, nothing fetched). Then it asks each site
// still without one, once (HuneIconFinder.sys.mjs: the icon its page
// declares, /favicon.ico, an Apple touch icon, the https and www forms of
// the host). The import's own click is the user's go; the cancel button
// stops it at once. Runs here, not in the page (the pages' policy allows no
// network), so a pass started from the welcome window goes on when the
// window closes, and a page that opens later can show it. The limits on
// what a bookmark may make the browser do (public hosts only, on every
// redirect too, no cookie, no referrer, a byte limit, short timeouts) are
// the finder's.
//
// The count is per site (createIconTally): one total, fixed when the pass
// starts, and "done" never above it. "Try the others again" asks every site
// that is not found, failed or never reached.

import {
  ALLOW_LOCAL_ICONS_PREF,
  createIconTally,
  dataUrlOf,
  fetchIcons,
  iconTargets,
  sourceIcons,
} from "resource://hune-modules/HuneImportCore.mjs";
import { lookUpIcon } from "resource://hune-modules/HuneIconFinder.sys.mjs";

const allowLocal = () =>
  Services.prefs.getBoolPref(ALLOW_LOCAL_ICONS_PREF, false);

function places() {
  return ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  ).PlacesUtils;
}

/** "found", or why the site gave none (HuneImportCore ICON_FAILURES). */
async function storeIcon({ origin, pages }, signal) {
  const PlacesUtils = places();
  const { icon: found, outcome } = await lookUpIcon(origin, {
    signal,
    allowLocal: allowLocal(),
  });
  if (!found) return outcome;
  const data = Services.io.newURI(dataUrlOf(found.bytes, found.type));
  const icon = Services.io.newURI(found.iconUrl);
  // Every bookmark of the site (a cap here left hundreds of a big site's
  // bookmarks without an icon).
  for (const page of pages) {
    try {
      await PlacesUtils.favicons.setFaviconForPage(
        Services.io.newURI(page),
        icon,
        data,
      );
    } catch (_) { /* a page Places refuses keeps no icon; the rest go on */ }
  }
  return "found";
}

/** The pass of the last import: kept here so it outlives the page. */
const pass = {
  tally: null,
  targets: new Map(),
  abort: null,
  running: false,
  cancelled: false,
  runs: 0,
  lastAsked: 0,
  listeners: new Set(),
};

function snapshot() {
  const c = pass.tally?.counts() ??
    { total: 0, found: 0, failed: 0, done: 0, pending: 0 };
  return {
    ...c,
    running: pass.running,
    cancelled: pass.cancelled,
    runs: pass.runs,
    lastAsked: pass.lastAsked,
    // The retry is offered only once a pass has ended with sites left.
    canRetry: !pass.running && pass.runs > 0 && c.total > c.found,
  };
}

function notify() {
  const s = snapshot();
  for (const fn of pass.listeners) {
    try {
      fn(s);
    } catch (_) { /* a closed page's listener */ }
  }
}

async function run(list) {
  pass.abort = new AbortController();
  pass.running = true;
  pass.cancelled = false;
  pass.lastAsked = list.length;
  notify();
  const signal = pass.abort.signal;
  try {
    const r = await fetchIcons({
      targets: list,
      signal,
      allowLocal: allowLocal(),
      fetchOne: (target) => storeIcon(target, signal),
      onResult: (target, ok, outcome) => {
        pass.tally.set(target.origin, ok, outcome);
        notify();
      },
    });
    pass.cancelled = r.cancelled;
  } catch (e) {
    console.error("[HuneImport] icons", e?.name ?? "error");
  } finally {
    pass.running = false;
    pass.runs++;
    notify();
  }
  return snapshot();
}

export const HuneImportIcons = {
  /** Web bookmarks that have no icon yet. */
  async missing() {
    const db = await places().promiseDBConnection();
    // Sqlite.sys.mjs refuses a LIKE without a bound value.
    const rows = await db.execute(
      `SELECT DISTINCT p.url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk
        WHERE b.type = 1 AND p.url LIKE :web
          AND NOT EXISTS (SELECT 1 FROM moz_pages_w_icons w
                           WHERE w.page_url_hash = hash(p.url) AND w.page_url = p.url)`,
      { web: "http%" },
    );
    // A site's /favicon.ico is stored as its root icon, with no row in
    // moz_pages_w_icons: ask Places, as the tabs do.
    const urls = rows.map((r) => r.getResultByName("url"));
    const bare = await Promise.all(urls.map(async (url) => {
      try {
        return !(await places().favicons.getFaviconForPage(
          Services.io.newURI(url),
        ));
      } catch (_) {
        return true;
      }
    }));
    return urls.filter((_, i) => bare[i]);
  },

  /**
   * Gives the bookmarks still without an icon the one the source browser
   * holds, read from `path`: a copy of its icon database (a Firefox-family
   * favicons.sqlite, `family` "gecko", or a Chromium "Favicons" file,
   * "chromium"). The caller owns and deletes the copy. Pages and icons are
   * never logged; failures are counted by error name only.
   * Resolves to { asked, found, stored, failed, errors }.
   */
  async copyFromSource(path, family) {
    const PlacesUtils = places();
    const urls = await this.missing();
    const out = { asked: urls.length, found: 0, stored: 0, failed: 0, errors: [] };
    if (!urls.length) return out;
    const { Sqlite } = ChromeUtils.importESModule(
      "resource://gre/modules/Sqlite.sys.mjs",
    );
    const db = await Sqlite.openConnection({ path, readOnly: true });
    let icons;
    try {
      icons = await sourceIcons(family, async (sql, params, columns) =>
        (await db.execute(sql, params)).map((r) =>
          Object.fromEntries(columns.map((c) => [c, r.getResultByName(c)]))
        ), urls);
    } finally {
      await db.close();
    }
    out.found = icons.size;
    const errors = new Set();
    const list = [...icons];
    for (let i = 0; i < list.length; i += 50) {
      await Promise.all(list.slice(i, i + 50).map(async ([page, icon]) => {
        try {
          await PlacesUtils.favicons.setFaviconForPage(
            Services.io.newURI(page),
            Services.io.newURI(icon.iconUrl),
            Services.io.newURI(dataUrlOf(icon.bytes, icon.type)),
          );
          out.stored++;
        } catch (e) {
          out.failed++;
          errors.add(e?.name ?? String(e?.result ?? "error"));
        }
      }));
    }
    out.errors = [...errors];
    return out;
  },

  /** { total, found, failed, done, pending, running, cancelled, canRetry }. */
  state: snapshot,

  /**
   * Each site of the last pass and where it stands (origin -> "pending",
   * "found", or why it gave none: "noIcon", "timeout", "error"): the
   * autotest tells a site that has no icon from one that did not answer
   * and from a bookmark the pass missed.
   */
  sites() {
    return pass.tally?.states() ?? {};
  },

  /** Calls `fn(state)` on every change; returns the function that stops it. */
  subscribe(fn) {
    pass.listeners.add(fn);
    return () => pass.listeners.delete(fn);
  },

  /**
   * Starts the pass over the bookmarks without an icon (or `urls`), unless
   * one is running. Resolves when it ends.
   */
  async start(urls) {
    if (pass.running) return snapshot();
    const list = urls ?? await this.missing();
    const targets = iconTargets(list, { allowLocal: allowLocal() });
    pass.tally = createIconTally();
    pass.targets = new Map(targets.map((t) => [t.origin, t]));
    pass.tally.add(targets.map((t) => t.origin));
    pass.runs = 0;
    return await run(targets);
  },

  /** Asks again every site of the pass that has no icon. */
  async retry() {
    if (pass.running || !pass.tally) return snapshot();
    const list = pass.tally.retry().map((o) => pass.targets.get(o))
      .filter(Boolean);
    return await run(list);
  },

  cancel() {
    pass.abort?.abort();
  },

  /** One run outside the pass (tests): { total, found, failed, cancelled }. */
  fetch(urls, { signal, onProgress }) {
    return fetchIcons({
      urls,
      signal,
      onProgress,
      allowLocal: allowLocal(),
      fetchOne: (target) => storeIcon(target, signal),
    });
  },
};
