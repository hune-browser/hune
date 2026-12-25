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
// AboutNewTab and the address bar's providers are shared by every browser
// window, so what replaces their functions lives here and not in a window:
// made in the first window, it kept that window in memory once closed, as
// long as another was open (#425).

/** With history off, how far down the frecent sites a bookmark is looked for. */
const BOOKMARK_SEARCH = 500;

const PURGED = [
  "browser:purge-session-history",
  "browser:purge-session-history-for-domain",
];

/** Only pages the address bar can open in a tab. */
export function usableLinks(links, max) {
  return links.filter((l) => /^https?:/.test(l.url)).slice(0, max);
}

/**
 * What the settings leave of the links: none with top sites, or both of
 * their sources, turned off; the bookmarked ones alone with history off.
 */
export function allowedLinks(links, on) {
  if (!on.topSites || (!on.history && !on.bookmarks)) return [];
  return on.history ? links : links.filter((l) => l.bookmarkGuid);
}

const pref = (name) =>
  Services.prefs.getBoolPref(`browser.urlbar.suggest.${name}`, true);

let links = [];
let windows = 0;
/** Puts Firefox's functions back; set while a window uses the links. */
let undo = null;

// Cleared history leaves nothing in memory either.
const forget = () => {
  links = [];
};

function patch() {
  const { AboutNewTab } = ChromeUtils.importESModule(
    "resource:///modules/AboutNewTab.sys.mjs",
  );
  const { getTopSites } = AboutNewTab;
  AboutNewTab.getTopSites = () => links;

  // A private window's empty field lists none of them. The address bar asks
  // for the top sites without saying for which window, so the provider that
  // lists them is told; it stays the one that answers, so nothing else fills
  // the empty field in its place.
  const provider = ChromeUtils.importESModule(
    "moz-src:///browser/components/urlbar/UrlbarProviderTopSites.sys.mjs",
  ).UrlbarProviderTopSites.prototype;
  const { startQuery } = provider;
  provider.startQuery = async function (context, add) {
    if (!context.isPrivate) await startQuery.call(this, context, add);
  };

  for (const topic of PURGED) Services.obs.addObserver(forget, topic);
  PlacesObservers.addListener(["history-cleared"], forget);

  return () => {
    AboutNewTab.getTopSites = getTopSites;
    provider.startQuery = startQuery;
    for (const topic of PURGED) Services.obs.removeObserver(forget, topic);
    PlacesObservers.removeListener(["history-cleared"], forget);
    forget();
  };
}

export const HuneLauncherLinks = {
  /** A window uses the links: the first one puts them in Firefox's place. */
  addWindow() {
    if (windows++ === 0) undo = patch();
  },

  /** A window goes: the last one puts Firefox's functions back. */
  removeWindow() {
    if (--windows > 0) return;
    undo?.();
    undo = null;
  },

  /** Reads the links again, at most `max`; true when they changed. */
  async refresh(max) {
    const before = links.map((l) => l.url).join(" ");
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
        // History off keeps bookmarked sites only: looked for further down,
        // or the cut to `max` would leave them out.
        numItems: pref("history") ? max : BOOKMARK_SEARCH,
        // The icons are read below, for the links kept only.
        includeFavicon: false,
        onePerDomain: true,
        topsiteFrecency: PlacesUtils.history.pageFrecencyThreshold(
          30,
          1,
          false,
        ),
      });
      const kept = usableLinks(
        allowedLinks(found ?? [], {
          topSites: pref("topsites"),
          history: pref("history"),
          bookmarks: pref("bookmark"),
        }),
        max,
      );
      // The list draws the icon it is given: none means a globe (#408).
      const icons = NewTabUtils.activityStreamProvider;
      links = icons._faviconBytesToDataURI(await icons._addFavicons(kept));
    } catch (e) {
      console.error("[HuneLauncher] links", e);
    }
    return links.map((l) => l.url).join(" ") !== before;
  },
};
