// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-consent.ts
//
// Hides the cookie banners of a page (theme/cookies.css), unless the shield
// is off for its site: its banner then shows, so that the user can answer it.
// The setting, changed, applies to the open pages too. Nothing leaves the page.

const sheets = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
  Ci.nsIStyleSheetService,
);
const uri = Services.io.newURI("chrome://hune/content/cookies.css");
/** Parsed once per process. */
let sheet = null;

export class HuneConsentChild extends JSWindowActorChild {
  handleEvent() {
    this.apply();
  }

  receiveMessage() {
    this.apply();
  }

  apply() {
    const doc = this.document;
    const utils = this.contentWindow?.windowUtils;
    if (!Services.prefs.getBoolPref("hune.cookies.hideBanners", true)) {
      if (this.added) utils?.removeSheet(uri, sheets.USER_SHEET);
      this.added = false;
      return;
    }
    if (
      this.added || !utils || !doc?.documentElement ||
      doc.contentType === "image/svg+xml" ||
      doc.cookieJarSettings.isOnContentBlockingAllowList
    ) return;
    sheet ??= sheets.preloadSheet(uri, sheets.USER_SHEET);
    utils.addSheet(sheet, sheets.USER_SHEET);
    this.added = true;
  }
}
