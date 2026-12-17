// SPDX-License-Identifier: MPL-2.0
//
// Hune's What's new page (about:whatsnew, issue #182): shown once after an
// update by HuneWhatsNew.sys.mjs, with the signed release notes saved by
// HuneUpdate (or just the installed version when there are none).

"use strict";

(() => {
  const root = document.documentElement;
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const dark = matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const m = Services.prefs.getStringPref("hune.theme.mode", "system");
    root.setAttribute(
      "hune-theme",
      m === "day" || m === "night" ? m : (dark.matches ? "night" : "day"),
    );
  }
  applyTheme();
  dark.addEventListener("change", applyTheme);
  Services.prefs.addObserver("hune.theme.mode", applyTheme);
  addEventListener(
    "unload",
    () => Services.prefs.removeObserver("hune.theme.mode", applyTheme),
  );

  const { VERSION } = ChromeUtils.importESModule(
    "resource://hune-modules/HuneBuild.mjs",
  );
  const core = ChromeUtils.importESModule(
    "resource://hune-modules/HuneWhatsNewCore.mjs",
  );
  const stored = Services.prefs.getStringPref(core.NOTES_PREF, "");
  const notes = core.whatsNewNotes(
    stored,
    VERSION,
    Services.locale.appLocaleAsBCP47,
  );

  const title = document.getElementById("wn-title");
  title.textContent = t("What's new in Hune {version}").replace(
    "{version}",
    VERSION,
  );
  document.title = title.textContent;

  const list = document.getElementById("wn-notes");
  const generic = document.getElementById("wn-generic");
  if (notes.length) {
    list.replaceChildren(
      ...notes.map((line) => {
        const li = document.createElement("li");
        li.textContent = line;
        return li;
      }),
    );
    list.hidden = false;
    generic.hidden = true;
  } else {
    list.hidden = true;
    generic.textContent = t("You're now on Hune {version}.").replace(
      "{version}",
      VERSION,
    );
    generic.hidden = false;
  }

  const chromeWindow = () => {
    try {
      return globalThis.browsingContext.topChromeWindow;
    } catch (_) {
      return null;
    }
  };
  const button = document.getElementById("wn-continue");
  button.textContent = t("Continue");
  button.addEventListener("click", () => {
    // The notes are kept until the user has seen them.
    // Only this version's: a newer offer may have replaced them meanwhile.
    if (
      core.mayClearNotes(
        Services.prefs.getStringPref(core.NOTES_PREF, ""),
        VERSION,
      )
    ) {
      Services.prefs.clearUserPref(core.NOTES_PREF);
    }
    const win = chromeWindow();
    const gb = win?.gBrowser;
    if (gb && gb.selectedTab) {
      gb.removeTab(gb.selectedTab);
      return;
    }
    location.href = "about:newtab";
  });
  button.focus();
})();
