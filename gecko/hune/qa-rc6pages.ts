// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, RC6 agent P (docs/prd-rc6.md): `urlbar-loader`
// (A9, the loading line runs the whole width of the address bar),
// `translations-name` (E2, the page translator never shows as
// about:translations) and `private-favicon` (D3, a private tab shows Hune's
// private mark). Headless, one browser each.

import {
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

async function withHune(
  bin: string,
  fn: (m: Awaited<ReturnType<typeof start>>["m"]) => Promise<void>,
  prefs: Record<string, string | number | boolean> = {},
): Promise<void> {
  const s = await start(bin, {
    prefs: { "hune.onboarding.done": true, ...prefs },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s.m);
  } finally {
    await quit(s);
  }
}

/**
 * A9: with the selected tab loading, the gust under the address field spans
 * the field from its first pixel to its last (the pseudo-element's box is
 * the field's), in the top bar and with the field in the sidebar.
 */
export async function checkUrlbarLoader(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const READ = `
    gBrowser.selectedTab.setAttribute("busy", "true");
    const c = document.getElementById("urlbar-container");
    const bg = document.querySelector("#urlbar > .urlbar-background, #urlbar-background");
    const cs = getComputedStyle(c, "::after");
    const box = c.getBoundingClientRect();
    const field = bg.getBoundingClientRect();
    const out = { line: parseFloat(cs.width), container: box.width, field: field.width,
      fieldLeft: field.left - box.left, left: cs.left, right: cs.right, opacity: cs.opacity,
      size: cs.backgroundSize, radius: cs.borderTopLeftRadius };
    gBrowser.selectedTab.removeAttribute("busy");
    return out;
  `;
  await withHune(bin, async (m) => {
    const seen: Record<string, Record<string, number | string>> = {};
    for (const where of ["top", "sidebar"]) {
      await m.executeScript(
        `Services.prefs.setStringPref("hune.urlbar.position", arguments[0]);`,
        [where === "sidebar" ? "sidebar" : "top"],
      );
      await sleep(1500);
      seen[where] = await m.executeScript(READ);
    }
    d.loader = seen;
    for (const [where, r] of Object.entries(seen)) {
      const line = Number(r.line);
      if (
        !(Math.abs(line - Number(r.field)) <= 1.5) ||
        Math.abs(Number(r.fieldLeft)) > 1.5 || r.left !== "0px" ||
        r.right !== "0px"
      ) {
        f.push(finding(
          "urlbar-loader",
          `A9: the loading line does not span the address field (${where})`,
          JSON.stringify(r),
          "visible bug",
          "hune/chrome/theme/misc.css",
        ));
      }
    }
  });
}

/**
 * Chrome script: the translator as a real profile has it. Marionette sets
 * browser.translations.enable to false on the default branch
 * (RecommendedPreferences.sys.mjs) and keeps the value the build shipped;
 * that value is put back, and only that one: nothing is forced, so a build
 * that shipped the switch off keeps it off and fails. Returns what decides
 * whether the feature is on for a user.
 */
export const TRANSLATIONS_AS_SHIPPED = `return (async () => {
  const NAME = "browser.translations.enable";
  const defaults = Services.prefs.getDefaultBranch("");
  const replaced = ChromeUtils.importESModule(
    "chrome://remote/content/shared/RecommendedPreferences.sys.mjs",
  ).RecommendedPreferences.alteredPrefs;
  const marionette = replaced.has(NAME);
  const shipped = marionette ? replaced.get(NAME) : defaults.getBoolPref(NAME, false);
  if (marionette && typeof shipped === "boolean") defaults.setBoolPref(NAME, shipped);
  const { TranslationsParent } = ChromeUtils.importESModule(
    "resource://gre/actors/TranslationsParent.sys.mjs",
  );
  return {
    shipped,
    marionette,
    userValue: Services.prefs.prefHasUserValue(NAME),
    locked: Services.prefs.prefIsLocked(NAME),
    enabled: Services.prefs.getBoolPref(NAME, false),
    aiControl: Services.prefs.getStringPref("browser.ai.control.translations", ""),
    aiDefault: Services.prefs.getStringPref("browser.ai.control.default", ""),
    engineSupported: await TranslationsParent.getIsTranslationsEngineSupported(),
  };
})();`;

/** What in TRANSLATIONS_AS_SHIPPED's answer turns the translator off for a user. */
export function translationsOff(s: Record<string, unknown>): string[] {
  const off: string[] = [];
  if (s.shipped !== true) {
    off.push("the build ships browser.translations.enable off");
  }
  if (s.userValue) off.push("the profile holds a user value for the switch");
  if (s.locked) off.push("a policy locks the switch");
  if (s.enabled !== true) off.push("the switch reads off");
  if (s.aiControl === "blocked" || s.aiDefault === "blocked") {
    off.push("Firefox's AI controls block translations");
  }
  if (s.engineSupported !== true) off.push("the engine is not supported here");
  return off;
}

/**
 * E2: about:translations shows as hune://translations, no engine name.
 * RC6 G3 and E2: the page is usable with the switch as the build ships it
 * (TRANSLATIONS_AS_SHIPPED), never forced on. Its engine (Bergamot,
 * WebAssembly) does not depend on browser.ml.enable nor on the `ai` pack.
 * Not provable here: downloading a language model (network; Marionette also
 * points Remote Settings at a dummy server).
 */
export async function checkTranslationsName(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, async (m) => {
    const state = await m.executeScript(TRANSLATIONS_AS_SHIPPED) as Record<
      string,
      unknown
    >;
    d.translationsState = state;
    const off = translationsOff(state);
    if (off.length) {
      f.push(finding(
        "translations-name",
        "the translator is off for a real user: " + off.join("; "),
        JSON.stringify(state),
        "visible bug",
        "hune/prefs/hune.js",
      ));
    }
    await openTab(m, "about:translations");
    await sleep(2000);
    await m.setContext("content");
    const page = await poll<Record<string, unknown> | null>(
      () =>
        m.executeScript(`
          const shown = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; };
          const area = document.getElementById("about-translations-source-textarea");
          if (!area || document.body.style.visibility !== "visible") return null;
          return { href: location.href,
            blocked: shown("about-translations-feature-blocked-info-message"),
            policy: shown("about-translations-policy-disabled-info-message"),
            loadError: shown("about-translations-language-load-error-message"),
            main: shown("about-translations-main-user-interface"),
            areaDisabled: area.disabled };
        `),
      Boolean,
      20,
    );
    d.translationsPage = page;
    if (
      !page || page.blocked || page.policy || page.loadError || !page.main ||
      page.areaDisabled
    ) {
      f.push(finding(
        "translations-name",
        "the translator page is blocked or not usable",
        JSON.stringify(page),
        "visible bug",
        "hune/prefs/hune.js",
      ));
    }
    await m.setContext("chrome");
    const shown = await poll<{ url: string; label: string } | null>(
      () =>
        m.executeScript(`
          const label = gBrowser.selectedTab.label;
          // The page has written its languages in the fragment by now
          // (#src=detect): the bar must still show the bare address.
          return label && label !== "about:translations" || gURLBar.value.startsWith("hune:")
            ? { url: gURLBar.value, label, spec: gBrowser.currentURI.spec } : null;
        `),
      Boolean,
      20,
    );
    d.translations = shown;
    if (!shown || shown.url !== "hune://translations") {
      f.push(finding(
        "translations-name",
        "E2: the address bar shows about:translations, not hune://translations",
        JSON.stringify(shown),
        "visible bug",
        "browser-features/chrome/common/hune-pages/url.ts",
      ));
    }
    if (shown && /firefox|floorp|mozilla|about:/i.test(shown.label)) {
      f.push(finding(
        "translations-name",
        "E2: the translator's tab title names the engine or its about: address",
        JSON.stringify(shown),
        "visible bug",
        "hune/locales.ts",
      ));
    }
  });
}

/** D3: a private window's new tab shows Hune's private mark. */
export async function checkPrivateFavicon(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, async (m) => {
    await m.executeScript(
      "window.__qaPrivate = OpenBrowserWindow({ private: true }); return true;",
    );
    const r = await poll<Record<string, string> | null>(
      () =>
        m.executeScript(`
          const w = window.__qaPrivate;
          if (!w?.gBrowser?.selectedTab) return null;
          const tab = w.gBrowser.selectedTab;
          const icon = tab.querySelector(".tab-icon-image");
          if (!icon || !tab.getAttribute("image")) return null;
          return { image: tab.getAttribute("image"), content: w.getComputedStyle(icon).content,
            private: w.document.documentElement.getAttribute("privatebrowsingmode") ?? "" };
        `),
      Boolean,
      20,
    );
    d.privateTab = r;
    await m.executeScript("window.__qaPrivate?.close(); return true;");
    if (!r || !String(r.content).includes("favicon-private.svg")) {
      f.push(finding(
        "private-favicon",
        "D3: the private tab does not show Hune's private mark",
        JSON.stringify(r),
        "visible bug",
        "hune/chrome/theme/private.css",
      ));
    }
  });
}
