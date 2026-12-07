// SPDX-License-Identifier: MPL-2.0
//
// The offer to fetch the icons of imported sites, on the bookmarks and
// history pages (hune/chrome/modules/HuneFavicons.sys.mjs does the work).
// It shows only when ten sites or more have no icon, and the user can
// dismiss it for good (pref hune.favicons.dismissed). Nothing is fetched
// before the button is pressed.

"use strict";

(async () => {
  const { t, el } = globalThis.HuneLibrary;
  const DISMISSED = "hune.favicons.dismissed";
  const MIN_SITES = 10;
  if (Services.prefs.getBoolPref(DISMISSED, false)) return;

  const mod = ChromeUtils.importESModule(
    "resource://hune-modules/HuneFavicons.sys.mjs",
  );
  let sites;
  try {
    sites = await mod.missing({
      bookmarksOnly: location.href.includes("bookmarks"),
    });
  } catch (e) {
    console.error("[HuneFavicons]", e);
    return;
  }
  if (sites.length < MIN_SITES) return;

  const offer = el("div", "fav-offer");
  const text = el("div", "fav-text");
  const title = el("div", "fav-title", t("Some of your sites have no icon yet"));
  const detail = el(
    "div",
    "fav-detail",
    t("Hune can ask each site once for its icon. No cookies are sent. Nothing is fetched until you press the button."),
  );
  text.append(title, detail);
  const bar = el("div", "fav-bar");
  const fill = el("span", "fav-fill");
  bar.append(fill);
  bar.hidden = true;
  const go = el("button", "btn primary", t("Fetch icons"));
  go.type = "button";
  const cancel = el("button", "btn", t("Cancel"));
  cancel.type = "button";
  cancel.hidden = true;
  const later = el("button", "btn quiet", t("No thanks"));
  later.type = "button";
  const acts = el("div", "fav-acts");
  acts.append(go, cancel, later);
  offer.append(text, bar, acts);

  const head = document.getElementById("head");
  head.after(offer);

  const stop = new AbortController();
  later.addEventListener("click", () => {
    Services.prefs.setBoolPref(DISMISSED, true);
    stop.abort();
    offer.remove();
  });
  cancel.addEventListener("click", () => stop.abort());
  go.addEventListener("click", async () => {
    go.hidden = later.hidden = true;
    cancel.hidden = bar.hidden = false;
    title.textContent = t("Fetching icons");
    const result = await mod.fetchAll(sites, ({ done, total }) => {
      fill.style.width = `${Math.round((done / total) * 100)}%`;
      detail.textContent = `${done} / ${total}`;
    }, stop.signal);
    cancel.hidden = bar.hidden = true;
    title.textContent = result.cancelled
      ? t("Stopped")
      : t("Icons fetched");
    detail.textContent = `${result.saved} / ${sites.length}`;
    setTimeout(() => location.reload(), 1500);
  });
})();
