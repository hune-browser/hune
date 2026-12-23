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
  // The interface's font (theme/frame.css, the same descriptors), fetched
  // while the window loads: the theme's sheet asks for it only once a text
  // uses it, and the first visible frame waits for it (hune-theme/topbar.ts).
  const font = new FontFace(
    "Red Hat Display",
    'url("chrome://hune-fonts/content/RedHatDisplay.ttf")',
    { weight: "300 900", style: "normal" },
  );
  document.fonts.add(font);
  font.load().catch(console.error);
  // The same for the icons the tab list draws in its first frame.
  for (
    const src of [
      "chrome://hune-pages/content/favicon.svg",
      "resource://content-accessible/close-12.svg",
    ]
  ) {
    new Image().src = src;
  }
  // Registered after Firefox's own load handler (browser-main.js), so the
  // window and its first tab exist before any feature runs.
  window.addEventListener("load", () => {
    ChromeUtils.importESModule("chrome://noraneko/content/core.js", {
      global: "current",
    }).default();
  }, { once: true });
}
