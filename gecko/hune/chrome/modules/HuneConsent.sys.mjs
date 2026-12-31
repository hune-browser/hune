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
let registered = false;

/** Nothing runs in pages until the setting is on. */
function register() {
  if (registered || !Services.prefs.getBoolPref(PREF, true)) return;
  registered = true;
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

/** The setting changed: the open pages follow, each reads it again. */
function changed() {
  register();
  if (!registered) return;
  for (const win of Services.wm.getEnumerator("navigator:browser")) {
    for (const browser of win.gBrowser?.browsers ?? []) {
      const all = browser.browsingContext?.getAllBrowsingContextsInSubtree();
      for (const context of all ?? []) {
        try {
          context.currentWindowGlobal.getActor(ACTOR).sendAsyncMessage("apply");
        } catch {
          // The page is gone, or not a web page.
        }
      }
    }
  }
}

export const HuneConsent = {
  /** Before the first window, so that the first page has it too. */
  beforeUI() {
    register();
    Services.prefs.addObserver(PREF, changed);
  },
};
