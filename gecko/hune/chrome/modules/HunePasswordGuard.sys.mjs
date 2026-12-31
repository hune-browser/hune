// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-passwords-page.ts
//
// Firefox writes "no Windows sign-in for passwords" into every new profile
// (BrowserGlue, _beforeUIStartup), over any default. Dropped right after,
// once per profile, so that hune.js's default holds: Firefox's password
// sidebar asks for Windows before it shows, copies, edits or exports a
// password. A value a policy sets is a default too: it stays.

const OS_AUTH_PREF = "signon.management.page.os-auth.locked.enabled";
const DONE_PREF = "hune.passwords.osAuthDefaultKept";

export const HunePasswordGuard = {
  beforeUI() {
    if (Services.prefs.getBoolPref(DONE_PREF, false)) return;
    // Firefox locks the pref as it writes it, and again each time it reads it.
    Services.prefs.unlockPref(OS_AUTH_PREF);
    Services.prefs.clearUserPref(OS_AUTH_PREF);
    Services.prefs.setBoolPref(DONE_PREF, true);
  },
};
