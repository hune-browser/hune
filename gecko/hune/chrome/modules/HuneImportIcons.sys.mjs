// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck
//
// The "Fetch icons" offer after an import: imported bookmarks come without
// their icons, and each site is asked once for it (HuneIconFinder.sys.mjs:
// the icon its page declares, /favicon.ico, an Apple touch icon, the https
// and www forms of the host). Runs here, not in the page (the pages' policy
// allows no network). Nothing runs before the user's click, and the cancel
// button stops it at once. The limits on what a bookmark may make the
// browser do (public hosts only, no cookie, no referrer, no redirect, a byte
// limit) are the finder's.

import {
  ALLOW_LOCAL_ICONS_PREF,
  dataUrlOf,
  fetchIcons,
} from "resource://hune-modules/HuneImportCore.mjs";
import { findIcon } from "resource://hune-modules/HuneIconFinder.sys.mjs";

const allowLocal = () =>
  Services.prefs.getBoolPref(ALLOW_LOCAL_ICONS_PREF, false);

async function storeIcon({ origin, pages }, signal) {
  const { PlacesUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PlacesUtils.sys.mjs",
  );
  const found = await findIcon(origin, { signal, allowLocal: allowLocal() });
  if (!found) return false;
  const data = Services.io.newURI(dataUrlOf(found.bytes, found.type));
  const icon = Services.io.newURI(found.iconUrl);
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
