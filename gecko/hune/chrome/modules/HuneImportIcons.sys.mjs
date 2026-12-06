// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// The "Fetch icons" offer after an import: imported bookmarks come without
// their icons, and each site is asked once for /favicon.ico. Runs here, not
// in the page (the pages' policy allows no network). Nothing runs before
// the user's click; no cookie and no referrer are sent, a site that does not
// answer in a few seconds is left alone, and the cancel button stops it at
// once.

import {
  fetchIcons,
  ICON_MAX_BYTES,
} from "resource://hune-modules/HuneImportCore.mjs";

const TIMEOUT_MS = 8000;

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function storeIcon({ origin, pages }, signal) {
  const { PlacesUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  );
  const iconUrl = `${origin}/favicon.ico`;
  const res = await fetch(iconUrl, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "force-cache",
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!res.ok) return false;
  const blob = await res.blob();
  if (!blob.size || blob.size > ICON_MAX_BYTES || !/^image\//.test(blob.type)) {
    return false;
  }
  const data = Services.io.newURI(await dataUrl(blob));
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
    const rows = await db.execute(
      `SELECT DISTINCT p.url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk
        WHERE b.type = 1 AND p.url LIKE 'http%'
          AND NOT EXISTS (SELECT 1 FROM moz_pages_w_icons w
                           WHERE w.page_url_hash = hash(p.url) AND w.page_url = p.url)`,
    );
    return rows.map((r) => r.getResultByName("url"));
  },

  /** { total, found, failed, cancelled }; `signal` cancels. */
  fetch(urls, { signal, onProgress }) {
    return fetchIcons({
      urls,
      signal,
      onProgress,
      fetchOne: (target) => storeIcon(target, signal),
    });
  },
};
