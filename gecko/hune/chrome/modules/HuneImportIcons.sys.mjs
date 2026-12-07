// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// The "Fetch icons" offer after an import: imported bookmarks come without
// their icons, and each site is asked once for /favicon.ico. Runs here, not
// in the page (the pages' policy allows no network). Nothing runs before
// the user's click, and the cancel button stops it at once.
//
// What a bookmark may make the browser do is limited: only public web
// hosts are asked (never this machine, a private or link-local address or a
// `.local` name), no cookie and no referrer are sent, a redirect is not
// followed (it could lead anywhere), a site that does not answer in a few
// seconds is left alone, and the answer is read through a byte limit.

import {
  ALLOW_LOCAL_ICONS_PREF,
  dataUrlOf,
  fetchIcons,
  readBounded,
  withTimeout,
} from "resource://hune-modules/HuneImportCore.mjs";

const TIMEOUT_MS = 8000;

const allowLocal = () =>
  Services.prefs.getBoolPref(ALLOW_LOCAL_ICONS_PREF, false);

async function storeIcon({ origin, pages }, signal) {
  const { PlacesUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  );
  const iconUrl = `${origin}/favicon.ico`;
  const limit = withTimeout(TIMEOUT_MS, signal);
  let body;
  try {
    const res = await fetch(iconUrl, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "force-cache",
      redirect: "manual",
      signal: limit.signal,
    });
    if (!res.ok) return false;
    body = await readBounded(res);
  } finally {
    limit.done();
  }
  if (!body || !/^image\//.test(body.type)) return false;
  const data = Services.io.newURI(dataUrlOf(body.bytes, body.type));
  const icon = Services.io.newURI(iconUrl);
  for (const page of pages.slice(0, 200)) {
    await PlacesUtils.favicons.setFaviconForPage(
      Services.io.newURI(page),
      icon,
      data,
    );
  }
  return true;
}

export const HuneImportIcons = {
  /** Web bookmarks that have no icon yet. */
  async missing() {
    const { PlacesUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/PlacesUtils.sys.mjs",
    );
    const db = await PlacesUtils.promiseDBConnection();
    // Sqlite.sys.mjs refuses a LIKE without a bound value.
    const rows = await db.execute(
      `SELECT DISTINCT p.url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk
        WHERE b.type = 1 AND p.url LIKE :web
          AND NOT EXISTS (SELECT 1 FROM moz_pages_w_icons w
                           WHERE w.page_url_hash = hash(p.url) AND w.page_url = p.url)`,
      { web: "http%" },
    );
    return rows.map((r) => r.getResultByName("url"));
  },

  /** { total, found, failed, cancelled }; `signal` cancels. */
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
