// SPDX-License-Identifier: MPL-2.0
//
// Hune's Report a problem page (hune://feedback, about:hune-feedback): what
// happened, the version, the system and the active add-ons, all visible and
// editable. Send opens a pre-filled GitHub issue in a new tab; Copy puts the
// same text on the clipboard. Hune itself sends nothing (issue #24).

"use strict";

(async () => {
  const core = ChromeUtils.importESModule(
    "resource://hune-modules/HuneFeedbackCore.mjs",
  );
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);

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

  const chromeWindow = () => {
    try {
      return globalThis.browsingContext.topChromeWindow;
    } catch (_) {
      return null;
    }
  };

  let version = "";
  try {
    version = ChromeUtils.importESModule(
      "resource://hune-modules/HuneBuild.mjs",
    ).VERSION;
  } catch (_) { /* a development build has no build file */ }
  version = version || "development";

  $("version").value = version;
  $("system").value = core.platformLabel(
    Services.appinfo.OS,
    Services.appinfo.OSVersion ||
      core.platformVersionFromUA(navigator.userAgent),
  );

  let addons = [];
  try {
    const { AddonManager } = ChromeUtils.importESModule(
      "resource://gre/modules/AddonManager.sys.mjs",
    );
    addons = core.activeAddons(
      await AddonManager.getAddonsByTypes(["extension"]),
    );
  } catch (e) {
    console.error("[HuneFeedback] add-ons", e);
  }
  $("addons").value = addons.join("\n");

  const fields = () => ({
    what: $("what").value,
    version: $("version").value,
    system: $("system").value,
    addons: $("addons").value,
    labels: {
      what: t("What happened?"),
      details: t("Details in the report"),
      version: t("Hune version"),
      system: t("System version"),
      addons: t("Active add-ons"),
      none: t("None"),
      fallback: t("Report a problem"),
    },
  });

  const send = $("send");
  const copy = $("copy");
  const status = $("status");

  function sync() {
    send.disabled = !$("what").value.trim();
  }
  $("what").addEventListener("input", sync);
  sync();

  send.addEventListener("click", () => {
    const url = core.issueUrl(fields());
    const win = chromeWindow();
    if (win?.openTrustedLinkIn) {
      win.openTrustedLinkIn(url, "tab");
    } else {
      window.open(url, "_blank", "noopener");
    }
  });

  copy.addEventListener("click", () => {
    const text = core.formatReport(fields());
    try {
      Cc["@mozilla.org/widget/clipboardhelper;1"]
        .getService(Ci.nsIClipboardHelper)
        .copyString(text, null);
      status.textContent = t("Copied");
    } catch (e) {
      console.error("[HuneFeedback] copy", e);
      status.textContent = t("Nothing was copied");
    }
  });

  addEventListener("unload", () => {
    Services.prefs.removeObserver("hune.theme.mode", applyTheme);
  });
})();
