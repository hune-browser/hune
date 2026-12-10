// SPDX-License-Identifier: MPL-2.0
//
// "Fetch icons" on Hune's bookmarks and history pages: after an import the
// sites carry no icon until they are visited. This asks each site once for
// its icon (HuneIconFinder.sys.mjs: the icon its page declares, then
// /favicon.ico, then an Apple touch icon, then the https and www forms of the
// host), with no cookies, no referrer and a few requests at a time, and
// stores the answer in Places. The page offers it (hune/chrome/pages/
// favicons.js); since RC6 (D2) the same pass also runs by itself in the
// background, once a day at most, a batch at a time (autoFetch), unless
// hune.favicons.auto is off. The background pass asks the sites of bookmarks
// only, never of the history, and over https only (pre-release review).

import {
  AUTO_BATCH,
  autoRunDue,
  CONCURRENCY,
  fetchIcons,
  pickAutoBatch,
  recordAutoRun,
  saveForSite,
  sitesOf,
} from "resource://hune-modules/HuneFaviconsCore.mjs";
import {
  ALLOW_LOCAL_ICONS_PREF,
  dataUrlOf,
} from "resource://hune-modules/HuneImportCore.mjs";
import { findIcon } from "resource://hune-modules/HuneIconFinder.sys.mjs";

const { PlacesUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/PlacesUtils.sys.mjs",
);

async function hasIcon(url) {
  try {
    return Boolean(
      await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(url)),
    );
  } catch (_) {
    return false;
  }
}

/**
 * The sites of the places Hune knows that have no icon yet. The bookmarks
 * page counts bookmarked places only (`bookmarksOnly`): the sites of the
 * imported history are the history page's (RC6, A3).
 */
export async function missing({ bookmarksOnly = false } = {}) {
  const db = await PlacesUtils.promiseDBConnection();
  const rows = await db.executeCached(
    bookmarksOnly
      ? `SELECT url FROM moz_places
         WHERE url LIKE :web AND foreign_count > 0
         ORDER BY frecency DESC LIMIT 20000`
      : `SELECT url FROM moz_places
         WHERE url LIKE :web AND (foreign_count > 0 OR visit_count > 0)
         ORDER BY frecency DESC LIMIT 20000`,
    { web: "http%" },
  );
  const sites = sitesOf(rows.map((r) => r.getResultByName("url")));
  const out = [];
  for (const site of sites) {
    if (await hasIcon(site.url) || await hasIcon(site.origin + "/")) continue;
    out.push(site);
  }
  return out;
}

async function load(site, signal, httpsOnly) {
  const allowLocal = Services.prefs.getBoolPref(ALLOW_LOCAL_ICONS_PREF, false);
  const found = await findIcon(site.origin, {
    signal,
    allowLocal,
    // The QA's local fixture (allowLocal, tests only) answers over http.
    httpsOnly: httpsOnly && !allowLocal,
  });
  return found
    ? { iconUrl: found.iconUrl, dataUrl: dataUrlOf(found.bytes, found.type) }
    : null;
}

// The page seen must take the icon (an error is counted by fetchIcons); the
// site's home page is a bonus: Places refuses a page it does not hold, which
// used to throw after the first page was set and count the site as not
// saved (RC6, D2: "saved: 0" while every site had its icon).
function save(site, icon) {
  const icons = Services.io.newURI(icon.iconUrl);
  const data = Services.io.newURI(icon.dataUrl);
  return saveForSite(site, (page) =>
    PlacesUtils.favicons.setFaviconForPage(
      Services.io.newURI(page),
      icons,
      data,
    ));
}

/**
 * Fetches the icons of `sites`; `signal` cancels; `onSite(site, saved)`
 * after each site; `httpsOnly` for the background pass. See fetchIcons().
 */
export function fetchAll(sites, onProgress, signal, onSite, httpsOnly = false) {
  return fetchIcons(sites, {
    load: (site) => load(site, signal, httpsOnly),
    save,
    onProgress,
    onSite,
    signal,
    concurrency: CONCURRENCY,
  });
}

export const AUTO_PREF = "hune.favicons.auto";
export const AUTO_LAST_PREF = "hune.favicons.autoLast";
let autoRunning = null;

// The sites the background pass missed and when to ask them again
// (HuneFaviconsCore pickAutoBatch, recordAutoRun), in the profile: origins
// only, of places Hune already holds; the file goes when the history is
// cleared.
export const RETRY_FILE = "hune-favicons-retry.json";
const retryPath = () => PathUtils.join(PathUtils.profileDir, RETRY_FILE);

async function readRetries() {
  try {
    const data = await IOUtils.readJSON(retryPath());
    return data && typeof data.sites === "object" && data.sites
      ? data.sites
      : {};
  } catch (_) {
    return {}; // none yet, or unreadable: every site is asked
  }
}

async function writeRetries(sites) {
  try {
    await IOUtils.writeJSON(retryPath(), { version: 1, sites }, {
      tmpPath: retryPath() + ".tmp",
    });
  } catch (e) {
    console.error("[HuneFavicons] retry record", e?.name ?? "error");
  }
}

const forgetRetries = () => {
  IOUtils.remove(retryPath(), { ignoreAbsent: true }).catch(() => {});
};
Services.obs.addObserver(forgetRetries, "browser:purge-session-history");
Services.obs.addObserver(
  forgetRetries,
  "browser:purge-session-history-for-domain",
);

/**
 * The background pass: the bookmarked sites with no icon, AUTO_BATCH at
 * most, fetched as "Fetch icons" does but over https only, skipping the
 * sites it missed before until their wait is over (pickAutoBatch). The
 * history's sites are never asked unprompted. Once a day at most unless
 * `force` (the QA).
 * Runs one at a time; returns its result, or null when it did not run.
 */
export function autoFetch({ force = false } = {}) {
  if (autoRunning) return autoRunning;
  const prefs = Services.prefs;
  const now = Date.now();
  // Seconds in the pref: an int pref holds them for the next 68 years.
  const last = prefs.getIntPref(AUTO_LAST_PREF, 0) * 1000;
  if (!force && !autoRunDue(prefs.getBoolPref(AUTO_PREF, true), last, now)) {
    return Promise.resolve(null);
  }
  prefs.setIntPref(AUTO_LAST_PREF, Math.floor(now / 1000));
  autoRunning = (async () => {
    try {
      const all = await missing({ bookmarksOnly: true });
      const retries = await readRetries();
      const sites = pickAutoBatch(all, retries, now, AUTO_BATCH);
      const results = new Map();
      const run = sites.length
        ? await fetchAll(
          sites,
          () => {},
          undefined,
          (site, saved) => results.set(site.origin, saved),
          true,
        )
        : { done: 0, saved: 0, errors: 0, errorNames: [], cancelled: false };
      await writeRetries(
        recordAutoRun(retries, results, now, all.map((s) => s.origin)),
      );
      return run;
    } finally {
      autoRunning = null;
    }
  })();
  return autoRunning;
}
