// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; the decision is tested by hune/rc18_test.ts
//
// RC18, once per profile: Firefox's default bookmarks ("Mozilla Firefox":
// Get Help, Customize Firefox, Get Involved, About Us) that an import
// before RC18 brought from a Firefox-family profile are taken out, in the
// one case proven to be Firefox's set and not the user's
// (HuneImportCore.mozillaDefaultsToRemove). The count is logged, never the
// addresses. hune.bookmarks.mozillaDefaultsCleaned marks it done.

const PREF_DONE = "hune.bookmarks.mozillaDefaultsCleaned";
const TAG = "[hune-bookmarks]";

export const HuneBookmarkDefaults = {
  async startup() {
    if (Services.prefs.getBoolPref(PREF_DONE, false)) return;
    try {
      const { PlacesUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/PlacesUtils.sys.mjs",
      );
      const { mozillaDefaultsToRemove } = ChromeUtils.importESModule(
        "resource://hune-modules/HuneImportCore.mjs",
      );
      const db = await PlacesUtils.promiseDBConnection();
      const rows = (await db.execute(
        `SELECT b.guid, b.type, b.title, p.guid AS parent, h.url,
                IFNULL(h.visit_count, 0) AS visits
           FROM moz_bookmarks b
           LEFT JOIN moz_bookmarks p ON p.id = b.parent
           LEFT JOIN moz_places h ON h.id = b.fk`,
      )).map((r) => ({
        guid: r.getResultByName("guid"),
        type: r.getResultByName("type"),
        title: r.getResultByName("title") ?? "",
        parent: r.getResultByName("parent"),
        url: r.getResultByName("url"),
        visits: r.getResultByName("visits"),
      }));
      const { bookmarks, folders } = mozillaDefaultsToRemove(rows);
      if (bookmarks.length) {
        // A folder goes with what it holds.
        for (const guid of folders) await PlacesUtils.bookmarks.remove(guid);
        console.log(
          `${TAG} took out Firefox's default bookmarks: ${bookmarks.length} in ${folders.length} folder(s)`,
        );
      }
      Services.prefs.setBoolPref(PREF_DONE, true);
    } catch (e) {
      console.error(TAG, e);
    }
  },
};
