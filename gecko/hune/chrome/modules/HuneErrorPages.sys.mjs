// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/error_pages_test.ts
//
// Hune's error pages (#432). "Go back" on a page that opened in its own tab
// used to turn the tab into a New Tab: with nothing in it to lose, it now
// closes and shows the tab that opened it. The actor adds what is left to do when nothing passes.

import { wayBack } from "resource://hune-modules/HuneErrorPagesCore.mjs";

export const HuneErrorPages = {
  startup() {
    // Firefox's one "Go back" for every error page (network, certificate,
    // HTTPS-only) goes through this method.
    const { EscapablePageParent } = ChromeUtils.importESModule(
      "moz-src:///toolkit/actors/NetErrorParent.sys.mjs",
    );
    const firefox = EscapablePageParent.prototype.leaveErrorPage;
    if (!firefox.hune) {
      const leave = function (browser, allowGoingBack = true) {
        const gBrowser = browser.documentGlobal.gBrowser;
        const tab = gBrowser?.getTabForBrowser(browser);
        const opener = tab?.openerTab;
        const typed = browser.userTypedValue;
        const way = wayBack({
          canGoBack: allowGoingBack && browser.canGoBack,
          opener: !!opener?.isConnected && !opener.closing,
          frame: !!this.browsingContext.parent,
          pinned: !!tab?.pinned,
          entries: browser.browsingContext.sessionHistory?.count ?? Infinity,
          typed: !!typed && typed !== browser.currentURI.spec,
        });
        if (way !== "close") {
          return firefox.call(this, browser, allowGoingBack);
        }
        gBrowser.selectedTab = opener;
        gBrowser.removeTab(tab);
      };
      leave.hune = true;
      EscapablePageParent.prototype.leaveErrorPage = leave;
    }

    try {
      ChromeUtils.registerWindowActor("HuneErrorPage", {
        child: {
          esModuleURI: "resource://hune-actors/HuneErrorPageChild.sys.mjs",
          // Sent by the page itself once its card is drawn.
          events: { AboutNetErrorLoad: { wantUntrusted: true } },
        },
        matches: ["about:neterror*"],
        safeForUntrustedWebProcess: true,
      });
    } catch (e) {
      if (e.name !== "NotSupportedError") console.error("[HuneErrorPages]", e);
    }
  },
};
