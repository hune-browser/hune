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

interface AboutNewTabModule {
  AboutNewTab: { getTopSites(): unknown[]; huneLauncherLinks?: Shared };
}

/** Only pages the address bar can open in a tab. */
export function usableLinks<T extends { url: string }>(links: T[]): T[] {
  return links.filter((l) => /^https?:/.test(l.url)).slice(0, MAX_LINKS);
}

/**
 * Makes the address bar's top sites the launcher's links; returns what
 * refreshes them (before each launcher) and what puts Firefox's back.
 */
export function launcherLinks(): {
  refresh(): Promise<void>;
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

  const refresh = async () => {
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
        numItems: MAX_LINKS,
        // The list draws the icon it is given: none means a globe (#408).
        includeFavicon: true,
        onePerDomain: true,
        topsiteFrecency: PlacesUtils.history.pageFrecencyThreshold(
          30,
          1,
          false,
        ),
      });
      shared.links = usableLinks((found ?? []) as LauncherLink[]);
    } catch (e) {
      console.error("[HuneLauncher] links", e);
    }
  };

  return {
    refresh,
    restore() {
      if (restored) return;
      restored = true;
      if (--shared.windows > 0) return;
      AboutNewTab.getTopSites = shared.original;
      delete AboutNewTab.huneLauncherLinks;
    },
  };
}
