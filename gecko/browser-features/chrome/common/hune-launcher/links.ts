/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The links under Ctrl+T's empty field (#190). Firefox's address bar asks
// the activity stream for its top sites (AboutNewTab.getTopSites), which
// holds none in Hune: its new tab is its own page, so the list was empty
// except when something had started the activity stream. The launcher
// answers with the new tab's own "Recent links": the most frecent pages of
// the history and bookmarks, one per site.

import type { LauncherLink } from "./types.ts";
import { MAX_LINKS } from "./types.ts";

type Bookmarked = { bookmarkGuid?: string | null };

/** With history off, how far down the frecent sites a bookmark is looked for. */
const BOOKMARK_SEARCH = 500;

/**
 * What the windows share: AboutNewTab is one object for every browser
 * window, so the patch, the links and the count of windows that use them
 * are kept on it, and Firefox's function goes back only when the last
 * window is gone.
 */
interface Shared {
  links: LauncherLink[];
  windows: number;
  original: () => unknown[];
}

interface TopSitesProvider {
  huneNoPrivate?: boolean;
  startQuery(context: { isPrivate: boolean }, add: unknown): Promise<void>;
}

interface AboutNewTabModule {
  AboutNewTab: { getTopSites(): unknown[]; huneLauncherLinks?: Shared };
}

/** Only pages the address bar can open in a tab. */
export function usableLinks<T extends { url: string }>(links: T[]): T[] {
  return links.filter((l) => /^https?:/.test(l.url)).slice(0, MAX_LINKS);
}

/**
 * What the settings leave of the links: none with top sites, or both of
 * their sources, turned off; the bookmarked ones alone with history off.
 */
export function allowedLinks<T extends { bookmarkGuid?: string | null }>(
  links: T[],
  on: { topSites: boolean; history: boolean; bookmarks: boolean },
): T[] {
  if (!on.topSites || (!on.history && !on.bookmarks)) return [];
  return on.history ? links : links.filter((l) => l.bookmarkGuid);
}

const pref = (name: string) =>
  Services.prefs.getBoolPref(`browser.urlbar.suggest.${name}`, true);

/**
 * A private window's empty field lists none of them. The address bar asks
 * for the top sites without saying for which window, so the provider that
 * lists them is told; it stays the one that answers, so nothing else fills
 * the empty field in its place.
 */
function hideFromPrivateWindows(): void {
  const { UrlbarProviderTopSites } = ChromeUtils.importESModule(
    "moz-src:///browser/components/urlbar/UrlbarProviderTopSites.sys.mjs",
  ) as unknown as { UrlbarProviderTopSites: { prototype: TopSitesProvider } };
  const provider = UrlbarProviderTopSites.prototype;
  if (provider.huneNoPrivate) return;
  provider.huneNoPrivate = true;
  const startQuery = provider.startQuery;
  provider.startQuery = async function (context, add) {
    if (!context.isPrivate) await startQuery.call(this, context, add);
  };
}

/**
 * Makes the address bar's top sites the launcher's links; returns what
 * refreshes them (before each launcher) and what puts Firefox's back.
 */
export function launcherLinks(): {
  /** Reads the links again; true when they changed. */
  refresh(): Promise<boolean>;
  restore(): void;
} {
  const { AboutNewTab } = ChromeUtils.importESModule(
    "resource:///modules/AboutNewTab.sys.mjs",
  ) as unknown as AboutNewTabModule;
  const shared = AboutNewTab.huneLauncherLinks ??= {
    links: [],
    windows: 0,
    original: AboutNewTab.getTopSites,
  };
  if (shared.windows++ === 0) AboutNewTab.getTopSites = () => shared.links;
  let restored = false;
  hideFromPrivateWindows();

  // Cleared history leaves nothing in memory either.
  const forget = () => {
    shared.links = [];
  };
  const PURGED = [
    "browser:purge-session-history",
    "browser:purge-session-history-for-domain",
  ];
  for (const topic of PURGED) Services.obs.addObserver(forget, topic);
  const places = (globalThis as unknown as {
    PlacesObservers?: {
      addListener(types: string[], fn: () => void): void;
      removeListener(types: string[], fn: () => void): void;
    };
  }).PlacesObservers;
  places?.addListener(["history-cleared"], forget);

  const refresh = async () => {
    const before = shared.links.map((l) => l.url).join(" ");
    try {
      const { NewTabUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/NewTabUtils.sys.mjs",
      );
      const { PlacesUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/PlacesUtils.sys.mjs",
      );
      // The frecency of a page visited a minute ago is not computed yet
      // (-1): do a chunk now, as the new tab does.
      (Cc["@mozilla.org/places/frecency-recalculator;1"].getService(
        Ci.nsIObserver,
      ) as unknown as {
        wrappedJSObject: { recalculateSomeFrecencies(): void };
      }).wrappedJSObject.recalculateSomeFrecencies();
      const found = await NewTabUtils.activityStreamLinks.getTopSites({
        // History off keeps bookmarked sites only: looked for further down,
        // or the cut to MAX_LINKS would leave them out.
        numItems: pref("history") ? MAX_LINKS : BOOKMARK_SEARCH,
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
        allowedLinks((found ?? []) as (LauncherLink & Bookmarked)[], {
          topSites: pref("topsites"),
          history: pref("history"),
          bookmarks: pref("bookmark"),
        }),
      );
      // The list draws the icon it is given: none means a globe (#408).
      const icons = NewTabUtils.activityStreamProvider;
      shared.links = icons._faviconBytesToDataURI(
        await icons._addFavicons(kept),
      ) as LauncherLink[];
    } catch (e) {
      console.error("[HuneLauncher] links", e);
    }
    return shared.links.map((l) => l.url).join(" ") !== before;
  };

  return {
    refresh,
    restore() {
      if (restored) return;
      restored = true;
      for (const topic of PURGED) Services.obs.removeObserver(forget, topic);
      places?.removeListener(["history-cleared"], forget);
      if (--shared.windows > 0) return;
      AboutNewTab.getTopSites = shared.original;
      delete AboutNewTab.huneLauncherLinks;
    },
  };
}
