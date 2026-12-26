/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The accelerator, as Firefox's own shortcuts mean it: Cmd on macOS, Ctrl on
// every other system. No browser global at load: tested under Deno.

export function isMac(os: string = Services.appinfo.OS): boolean {
  return os === "Darwin";
}

export function accelKey(
  e: { ctrlKey?: boolean; metaKey?: boolean },
  mac: boolean = isMac(),
): boolean {
  return !!(mac ? e.metaKey : e.ctrlKey);
}
