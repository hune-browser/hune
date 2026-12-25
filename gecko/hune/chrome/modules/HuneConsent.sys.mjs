// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-consent.ts
//
// Cookie banners hidden on web pages (hune.cookies.hideBanners, on by
// default, Settings > Privacy & security). Firefox 161 no longer has its own
// cookie banner service, so Hune does it with a style sheet: nothing is
// clicked, nothing accepted. HuneConsentChild adds it page by page, so that a
// site turned off from the shield shows its banner.

const PREF = "hune.cookies.hideBanners";
const ACTOR = "HuneConsent";
let on = false;

function apply() {
  const want = Services.prefs.getBoolPref(PREF, true);
  if (want === on) return;
  on = want;
  if (!on) {
    ChromeUtils.unregisterWindowActor(ACTOR);
    return;
  }
  ChromeUtils.registerWindowActor(ACTOR, {
    child: {
      esModuleURI: "resource://hune-actors/HuneConsentChild.sys.mjs",
      events: { DOMDocElementInserted: {} },
    },
    matches: ["http://*/*", "https://*/*"],
    allFrames: true,
    // Web pages need this since Firefox 154. The child sends nothing.
    safeForUntrustedWebProcess: true,
  });
}

export const HuneConsent = {
  /** Before the first window, so that the first page has it too. */
  beforeUI() {
    apply();
    Services.prefs.addObserver(PREF, apply);
  },
};
