// SPDX-License-Identifier: MPL-2.0
//
// Hune's release page (about:whatsnew, issue #182): shown once after an
// update by HuneWhatsNew.sys.mjs. Everything is local and drawn at once: the
// signed notes saved by HuneUpdate (typed lines and links), else the notes
// built into this version (HuneReleaseNotes.mjs), else just the version.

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
  let embedded;
  try {
    embedded = ChromeUtils.importESModule(
      "resource://hune-modules/HuneReleaseNotes.mjs",
    ).RELEASE_NOTES;
  } catch (_) {
    embedded = undefined;
  }
  const locale = Services.locale.appLocaleAsBCP47;
  const page = core.whatsNewPage(
    Services.prefs.getStringPref(core.NOTES_PREF, ""),
    VERSION,
    locale,
    embedded,
  );

  const chromeWindow = () => {
    try {
      return globalThis.browsingContext.topChromeWindow;
    } catch (_) {
      return null;
    }
  };
  // A link opens in a tab of the window: this page cannot navigate itself
  // to a web address.
  function link(href, text) {
    const a = document.createElement("a");
    a.href = href;
    a.textContent = text;
    a.addEventListener("click", (event) => {
      const win = chromeWindow();
      if (!win?.openTrustedLinkIn) return;
      event.preventDefault();
      win.openTrustedLinkIn(href, "tab");
    });
    return a;
  }

  const title = document.getElementById("wn-title");
  title.textContent = `v${VERSION}`;
  document.title = t("What's new in Hune {version}").replace(
    "{version}",
    VERSION,
  );

  const names = {
    release: t("GitHub Release"),
    run: t("Workflow run"),
    compare: t("Compare changes"),
  };
  const nav = document.getElementById("wn-links");
  for (const key of ["release", "run", "compare"]) {
    if (page.links[key]) nav.append(link(page.links[key], names[key]));
  }
  nav.hidden = !nav.childElementCount;

  const date = document.getElementById("wn-date");
  const when = page.date ? new Date(page.date) : null;
  if (when && !Number.isNaN(when.getTime())) {
    date.textContent = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(when);
    date.dateTime = when.toISOString().slice(0, 10);
    date.hidden = false;
  }

  const [before, after = ""] = t(
    "If you encounter any issues, please report them on {link}.",
  ).split("{link}");
  document.getElementById("wn-report").append(
    before,
    link("about:hune-feedback", t("the Report a problem page")),
    after,
  );

  const labels = {
    security: t("Security"),
    fixed: t("Fixed"),
    // Its own key: "Added" elsewhere says "already there" in some languages.
    added: t("Added (changes)") === "Added (changes)"
      ? "Added"
      : t("Added (changes)"),
    changed: t("Changed"),
    removed: t("Removed"),
  };
  const rows = document.getElementById("wn-rows");
  const generic = document.getElementById("wn-generic");
  if (page.count) {
    rows.replaceChildren(
      ...page.groups.map((group) => {
        const row = document.createElement("section");
        row.className = "wn-row";
        const label = document.createElement("span");
        label.className = "wn-type";
        label.dataset.type = group.type;
        label.textContent = labels[group.type];
        const list = document.createElement("ul");
        list.className = "wn-lines";
        list.append(
          ...group.lines.map((line) => {
            const li = document.createElement("li");
            li.append(line.text);
            if (line.issue) {
              li.append(
                " (",
                link(`${page.repo}/issues/${line.issue}`, `#${line.issue}`),
                ")",
              );
            }
            return li;
          }),
        );
        row.append(label, list);
        return row;
      }),
    );
    rows.hidden = false;
    generic.hidden = true;
  } else {
    rows.hidden = true;
    generic.textContent = t("You're now on Hune {version}.").replace(
      "{version}",
      VERSION,
    );
    generic.hidden = false;
  }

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
    location.href = "about:newtab";
  });
  button.focus({ preventScroll: true });
})();
