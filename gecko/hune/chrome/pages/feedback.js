// SPDX-License-Identifier: MPL-2.0
//
// Hune's Report a problem page (hune://feedback, about:hune-feedback): a quick
// form (title, category, description, screenshot) sent to the reports relay
// at hunebrowser.app, which opens a public GitHub issue without a GitHub
// account (issue #24). The technical details stay in the Privacy dialog and
// are sent only while the box is ticked. Nothing leaves the device before Send.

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

  let system = "";
  let cpu = "";
  let gpu = "";
  let screenInfo = "";
  try {
    const osVersion = Services.sysinfo.getProperty("version") ||
      Services.appinfo.OSVersion ||
      core.platformVersionFromUA(navigator.userAgent);
    const build = Services.sysinfo.getProperty("build");
    const arch = Services.sysinfo.getProperty("arch");
    system = core.platformLabel(Services.appinfo.OS, osVersion) +
      (build ? ` build ${build}` : "") + (arch ? ` (${arch})` : "");
  } catch (e) {
    console.error("[HuneFeedback] system", e);
    system = core.platformLabel(
      Services.appinfo.OS,
      Services.appinfo.OSVersion ||
        core.platformVersionFromUA(navigator.userAgent),
    );
  }
  try {
    cpu = `${navigator.hardwareConcurrency || "?"}`;
  } catch (_) { /* optional */ }
  try {
    gpu = Cc["@mozilla.org/gfx/info;1"].getService(Ci.nsIGfxInfo)
      .adapterDescription || "";
  } catch (_) { /* optional */ }
  try {
    screenInfo = `${screen.width} × ${screen.height} @ ${
      devicePixelRatio || 1
    }x`;
  } catch (_) { /* optional */ }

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

  $("info-version").value = version;
  $("info-system").value = system;
  $("info-date").value = new Date().toISOString();
  $("info-cpu").value = cpu;
  $("info-gpu").value = gpu;
  $("info-screen").value = screenInfo;
  $("info-addons").value = addons.join("\n");

  // --- category chips
  let category = "bug";
  const chips = [...$("categories").querySelectorAll("[data-cat]")];
  for (const chip of chips) {
    chip.addEventListener("click", () => {
      category = chip.dataset.cat;
      for (const c of chips) {
        c.setAttribute("aria-checked", String(c === chip));
      }
    });
  }

  // --- screenshot (file or the page the user came from)
  let shot = null;
  let shotUrl = "";
  const preview = $("shot-preview");
  const shotImg = $("shot-img");
  const fileInput = $("shot-file");

  function clearShot() {
    shot = null;
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    shotUrl = "";
    shotImg.removeAttribute("src");
    preview.hidden = true;
    $("shot-warn").hidden = true;
    fileInput.value = "";
  }
  function setShot(blob, name) {
    if (!blob) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(blob.type)) {
      setStatus(t("Could not use this screenshot."), "error");
      return;
    }
    if (blob.size > core.MAX_SCREENSHOT) {
      setStatus(
        t("Screenshot is too large. Use an image under 4 MB."),
        "error",
      );
      return;
    }
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    shot = { blob, name };
    shotUrl = URL.createObjectURL(blob);
    shotImg.src = shotUrl;
    preview.hidden = false;
    $("shot-warn").hidden = false;
    setStatus("", "");
  }

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) setShot(file, file.name || "screenshot.png");
  });
  $("shot-remove").addEventListener("click", clearShot);

  async function capturePage() {
    const win = chromeWindow();
    const gb = win?.gBrowser;
    if (!gb) throw new Error("no browser window");
    const embedder = globalThis.browsingContext?.top?.embedderElement;
    const selfTab = embedder ? gb.getTabForBrowser(embedder) : gb.selectedTab;
    const tabs = [...gb.tabs];
    const index = selfTab ? tabs.indexOf(selfTab) : -1;
    const tab = (index > 0 ? tabs[index - 1] : null) ??
      tabs.find((t) => t !== selfTab && !t.hidden && !t.closed) ??
      tabs.find((t) => t !== selfTab);
    const browser = tab?.linkedBrowser;
    const global = browser?.browsingContext?.currentWindowGlobal;
    if (!global) throw new Error("no page to capture");
    const box = browser.getBoundingClientRect();
    const width = box.width || win.innerWidth;
    const height = box.height || win.innerHeight;
    const bitmap = await global.drawSnapshot(
      new win.DOMRect(0, 0, width, height),
      1,
      "white",
    );
    const scale = Math.min(1, 1600 / bitmap.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(
      bitmap,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    bitmap.close?.();
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (!blob) throw new Error("no screenshot");
    return blob;
  }

  $("capture").addEventListener("click", async () => {
    try {
      setShot(await capturePage(), "hune-page.png");
    } catch (e) {
      console.error("[HuneFeedback] capture", e);
      setStatus(
        t("Could not capture the page. Add a screenshot instead."),
        "error",
      );
    }
  });

  // --- privacy dialog
  const privacy = $("privacy");
  $("privacy-open").addEventListener("click", () => privacy.showModal());
  $("privacy-close").addEventListener("click", () => privacy.close());
  privacy.addEventListener("click", (e) => {
    if (e.target === privacy) privacy.close();
  });

  // --- form and send
  const form = $("form");
  const send = $("send");
  const status = $("status");
  let sending = false;

  function setStatus(text, kind = "") {
    status.textContent = text;
    if (kind) status.dataset.kind = kind;
    else delete status.dataset.kind;
  }
  function syncSend() {
    send.disabled = sending || !$("title").value.trim() ||
      !$("description").value.trim();
  }
  $("title").addEventListener("input", syncSend);
  $("description").addEventListener("input", syncSend);
  syncSend();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sending) return;
    const includeInfo = $("include-info").checked;
    const report = core.buildReport({
      title: $("title").value,
      category,
      description: $("description").value,
      pseudo: $("pseudo").value,
      contact: $("contact").value,
      includeInfo,
      info: {
        version: $("info-version").value,
        system: $("info-system").value,
        date: $("info-date").value,
        cpu: $("info-cpu").value,
        gpu: $("info-gpu").value,
        screen: $("info-screen").value,
        addons: $("info-addons").value,
      },
    });
    if (!report) return;
    sending = true;
    syncSend();
    setStatus("", "");
    try {
      const body = new FormData();
      body.append("report", JSON.stringify(report));
      if (shot) body.append("screenshot", shot.blob, shot.name);
      const res = await fetch(core.REPORT_ENDPOINT, {
        method: "POST",
        body,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (res.status === 429) {
        sending = false;
        syncSend();
        setStatus(
          t("Too many reports were sent today. Please try again tomorrow."),
          "error",
        );
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.ok) throw new Error(data?.error || "refused");
      sending = false;
      send.disabled = true;
      setStatus(
        t("Report sent. It will appear as a GitHub issue shortly."),
        "ok",
      );
    } catch (err) {
      console.error("[HuneFeedback] send", err);
      sending = false;
      syncSend();
      setStatus(
        t("Could not send the report. Check your connection and try again."),
        "error",
      );
    }
  });

  addEventListener("unload", () => {
    if (shotUrl) URL.revokeObjectURL(shotUrl);
    Services.prefs.removeObserver("hune.theme.mode", applyTheme);
  });
})();
