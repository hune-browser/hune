/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Starts the features of a browser window, in place of Floorp's module
// script (bridge/startup/src/chrome_root.ts) in the packaged browser.xhtml:
// hune/startup-loader.ts says why. A classic script and importESModule: both
// come from Gecko's startup cache, and no module of the window is ever being
// fetched while Firefox's own scripts import theirs.
{
  // The markers of Floorp's script: the runtime and HuneStartupCache read
  // the mode.
  Services.prefs.setStringPref("nora.startup.mode", "production");
  Services.prefs.setStringPref("nora.startup.loader", "");
  Services.prefs.setStringPref("nora.startup.test", "");
  Services.prefs.setStringPref("nora.startup.error", "");
  // Registered after Firefox's own load handler (browser-main.js), so the
  // window and its first tab exist before any feature runs.
  window.addEventListener("load", () => {
    ChromeUtils.importESModule("chrome://noraneko/content/core.js", {
      global: "current",
    }).default();
  }, { once: true });
}
