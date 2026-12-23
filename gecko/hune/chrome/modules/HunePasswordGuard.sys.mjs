// SPDX-License-Identifier: MPL-2.0
//
// Firefox writes "no Windows sign-in for passwords" into every new profile
// (BrowserGlue, _beforeUIStartup), over any default. Dropped right after, so
// that hune.js's default holds: Firefox's password sidebar asks for Windows
// before it shows, copies, edits or exports a password.

const OS_AUTH_PREF = "signon.management.page.os-auth.locked.enabled";

export const HunePasswordGuard = {
  beforeUI() {
    Services.prefs.unlockPref(OS_AUTH_PREF);
    Services.prefs.clearUserPref(OS_AUTH_PREF);
  },
};
