// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services, ChromeUtils); the logic is tested by hune/builtins_test.ts
//
// hune/apply.ts leaves two of the runtime's built-in add-ons out of the
// package (UNUSED_BUILTIN_ADDONS). A new profile never sees them. A profile
// made by an earlier build still lists them: Firefox forgets a built-in
// add-on only when it rescans its install locations, which it does when the
// application's build id changes, and a Hune update on the same runtime
// keeps that id. So once per profile, at idle, if one of them is still
// known, Firefox's record of the last build id is cleared: the next start
// rescans the locations as after any Firefox update and drops them. Nothing
// the user sees: both add-ons are hidden.

const TAG = "[hune-builtins]";

/** Same ids as UNUSED_BUILTIN_ADDONS in hune/apply.ts (checked by the test). */
export const DROPPED_BUILTINS = [
  "addons-search-detection@mozilla.com",
  "ipp-activator@mozilla.com",
];
/** XPIProvider rescans every location when this differs from the build id. */
export const BUILD_ID_PREF = "extensions.lastAppBuildId";
/** Set once the profile has been checked for this list. */
export const CHECKED_PREF = "hune.builtins.dropped";

/**
 * @param {(id: string) => Promise<unknown>} getAddonByID
 * @param {{
 *   getStringPref(name: string, fallback: string): string,
 *   setStringPref(name: string, value: string): void,
 *   clearUserPref(name: string): void,
 * }} prefs
 * @returns {Promise<string | null>} the id that asked for a rescan, if any
 */
export async function forgetDroppedBuiltins(getAddonByID, prefs) {
  const list = DROPPED_BUILTINS.join(",");
  if (prefs.getStringPref(CHECKED_PREF, "") === list) return null;
  let found = null;
  for (const id of DROPPED_BUILTINS) {
    if (await getAddonByID(id)) {
      found = id;
      break;
    }
  }
  if (found) prefs.clearUserPref(BUILD_ID_PREF);
  prefs.setStringPref(CHECKED_PREF, list);
  return found;
}

export const HuneBuiltins = {
  async startup() {
    try {
      const { AddonManager } = ChromeUtils.importESModule(
        "resource://gre/modules/AddonManager.sys.mjs",
      );
      await forgetDroppedBuiltins(
        (id) => AddonManager.getAddonByID(id),
        Services.prefs,
      );
    } catch (e) {
      console.error(TAG, e);
    }
  },
};
