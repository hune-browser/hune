/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { NEVER_SLEEP_ATTR } from "../tab-auto-unload/types.ts";
import type { TabLike } from "./types.ts";

/**
 * Tabs of a folded folder that can go to sleep: loaded ones, except the
 * tab in use, pinned tabs, tabs marked "Never sleep" (or in a folder marked
 * so, #223) and tabs playing sound or sharing the camera,
 * microphone or screen (Firefox refuses to unload those anyway).
 */
export function tabsToSleep<T extends TabLike>(tabs: readonly T[]): T[] {
  return tabs.filter((tab) =>
    !tab.selected &&
    !tab.pinned &&
    !tab.hasAttribute(NEVER_SLEEP_ATTR) &&
    !tab.group?.hasAttribute(NEVER_SLEEP_ATTR) &&
    !tab.hasAttribute("pending") &&
    !tab.hasAttribute("soundplaying") &&
    !tab.hasAttribute("sharing")
  );
}
