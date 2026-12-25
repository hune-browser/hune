/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The links under Ctrl+T's empty field (#190), shared by the windows:
// hune/chrome/modules/HuneLauncherLinks.sys.mjs.

import { MAX_LINKS } from "./types.ts";

interface LauncherLinksModule {
  HuneLauncherLinks: {
    addWindow(): void;
    removeWindow(): void;
    refresh(max: number): Promise<boolean>;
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
  const { HuneLauncherLinks } = ChromeUtils.importESModule(
    "resource://hune-modules/HuneLauncherLinks.sys.mjs",
  ) as unknown as LauncherLinksModule;
  HuneLauncherLinks.addWindow();
  let restored = false;
  return {
    refresh: () => HuneLauncherLinks.refresh(MAX_LINKS),
    restore() {
      if (restored) return;
      restored = true;
      HuneLauncherLinks.removeWindow();
    },
  };
}
