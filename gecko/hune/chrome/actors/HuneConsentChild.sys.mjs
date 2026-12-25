// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-consent.ts
//
// Hides the cookie banners of a page (theme/cookies.css), unless the shield
// is off for its site: its banner then shows, so that the user can answer it.
// No message is sent, nothing leaves the page.

const sheets = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
  Ci.nsIStyleSheetService,
);
/** Parsed once per process. */
let sheet = null;

export class HuneConsentChild extends JSWindowActorChild {
  handleEvent() {
    const doc = this.document;
    if (
      !doc?.documentElement || doc.contentType === "image/svg+xml" ||
      doc.cookieJarSettings.isOnContentBlockingAllowList
    ) return;
    sheet ??= sheets.preloadSheet(
      Services.io.newURI("chrome://hune/content/cookies.css"),
      sheets.USER_SHEET,
    );
    this.contentWindow.windowUtils.addSheet(sheet, sheets.USER_SHEET);
  }
}
