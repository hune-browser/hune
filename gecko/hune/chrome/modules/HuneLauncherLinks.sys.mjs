// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services); the logic is tested by hune/bugs105_test.ts
//
// The links under Ctrl+T's empty field (#190). Firefox's address bar asks
// the activity stream for its top sites (AboutNewTab.getTopSites), which
// holds none in Hune: its new tab is its own page, so the list was empty
// except when something had started the activity stream. The launcher
// answers with the new tab's own "Recent links": the most frecent pages of
// the history and bookmarks, one per site.
//
// AboutNewTab is one object for every browser window, so what replaces its
// function lives here and not in a window: made in the first window, it kept
// that window in memory once closed, as long as another was open (#425).

/** Only pages the address bar can open in a tab. */
export function usableLinks(links, max) {
  return links.filter((l) => /^https?:/.test(l.url)).slice(0, max);
}

let links = [];
let windows = 0;
let original = null;

const newTab = () =>
  ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs")
    .AboutNewTab;

export const HuneLauncherLinks = {
  /** A window uses the links: the first one puts them in Firefox's place. */
  addWindow() {
    if (windows++ > 0) return;
    const target = newTab();
    original = target.getTopSites;
    target.getTopSites = () => links;
  },

  /** A window goes: the last one puts Firefox's function back. */
  removeWindow() {
    if (--windows > 0) return;
    newTab().getTopSites = original;
    original = null;
    links = [];
  },

  /** Reads the links again (before each launcher), at most `max`. */
  async refresh(max) {
    try {
      const { NewTabUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/NewTabUtils.sys.mjs",
      );
      const { PlacesUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/PlacesUtils.sys.mjs",
      );
      // The frecency of a page visited a minute ago is not computed yet
      // (-1): do a chunk now, as the new tab does.
      Cc["@mozilla.org/places/frecency-recalculator;1"]
        .getService(Ci.nsIObserver)
        .wrappedJSObject.recalculateSomeFrecencies();
      const found = await NewTabUtils.activityStreamLinks.getTopSites({
        numItems: max,
        includeFavicon: false,
        onePerDomain: true,
        topsiteFrecency: PlacesUtils.history.pageFrecencyThreshold(
          30,
          1,
          false,
        ),
      });
      links = usableLinks(found ?? [], max);
    } catch (e) {
      console.error("[HuneLauncher] links", e);
    }
  },
};
