// SPDX-License-Identifier: MPL-2.0
//
// Translations for Hune's own pages (new tab, welcome, settings, history,
// bookmarks). The key is the English text, so a missing entry shows
// English. Each language is one file in locales/, loaded only when it is
// the one in use. At load, text nodes and a few attributes are translated
// in place; scripts call HuneI18n.t("English text") for what they build.
//
// Language: the one Firefox settled on for the menus
// (intl.locale.requested, empty for the system's: see
// hune/chrome/modules/HuneLanguages.sys.mjs), English if Hune's pages do
// not speak it. Arabic pages are laid out right to left. Every language
// but English and French is machine-drafted and waits for a native
// speaker's review.

"use strict";

(() => {
  /** Languages Hune's pages speak, each in its own name. */
  const LANGS = [
    ["en", "English"],
    ["fr", "Français"],
    ["es", "Español"],
    ["de", "Deutsch"],
    ["it", "Italiano"],
    ["pt", "Português"],
    ["ru", "Русский"],
    ["zh", "中文"],
    ["ja", "日本語"],
    ["ko", "한국어"],
    ["hi", "हिन्दी"],
    ["ar", "العربية"],
  ];
  const CODES = new Set(LANGS.map(([code]) => code));
  const RTL = new Set(["ar"]);

  function lang() {
    const base = Services.locale.appLocaleAsBCP47.toLowerCase().split("-")[0];
    return CODES.has(base) ? base : "en";
  }

  let current = lang();
  globalThis.HuneLocales ??= {};

  /** The strings of a language, loading its file once (English: none). */
  function dictionary(code) {
    if (code === "en") return {};
    if (!globalThis.HuneLocales[code]) {
      try {
        Services.scriptloader.loadSubScript(
          `chrome://hune-pages/content/locales/${code}.js`,
          globalThis,
        );
      } catch (e) {
        console.error("[HuneI18n]", code, e);
      }
    }
    return globalThis.HuneLocales[code] ?? {};
  }

  let dict = dictionary(current);
  const has = (en) => Object.hasOwn(dict, en);
  // Linux and macOS read their own words and keys (HuneSystem.mjs).
  const system = globalThis.ChromeUtils?.importESModule(
    "resource://hune-modules/HuneSystem.mjs",
  );
  const lookup = (en) => (has(en) ? dict[en] : en);
  const t = (en) => (system ? system.systemText(en, lookup) : lookup(en));
  const changes = (en) => has(en) || t(en) !== en;

  // What translate() replaced, so setLanguage() can start again from the
  // English text.
  const textOriginals = new WeakMap();
  const attrOriginals = new WeakMap();
  const ATTRS = ["placeholder", "aria-label", "title"];

  function translate(rootNode) {
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const raw = textOriginals.get(node) ?? node.nodeValue;
      const key = raw.replace(/\s+/g, " ").trim();
      if (!key || !changes(key)) continue;
      if (!textOriginals.has(node)) textOriginals.set(node, raw);
      // Keep the surrounding spaces of inline text (e.g. after <strong>).
      const lead = /^\s/.test(raw) && !/^[,.:;，。：、]/.test(t(key))
        ? " "
        : "";
      const trail = /\s$/.test(raw) ? " " : "";
      node.nodeValue = lead + t(key) + trail;
    }
    for (const attr of ATTRS) {
      for (const el of rootNode.querySelectorAll(`[${attr}]`)) {
        const saved = attrOriginals.get(el) ?? {};
        const v = saved[attr] ?? el.getAttribute(attr);
        if (!changes(v)) continue;
        attrOriginals.set(el, { ...saved, [attr]: v });
        el.setAttribute(attr, t(v));
      }
    }
    // The default text of a field (the attribute, not what was typed).
    for (const el of rootNode.querySelectorAll("input[value]")) {
      const v = el.getAttribute("value");
      if (changes(v)) el.setAttribute("value", t(v));
    }
  }

  /**
   * A count: `{n} tabs` in the language's plural form. `one` and `other`
   * are the English texts; a language with more forms (Russian: few;
   * Arabic: zero, two, few, many) adds keys such as "{n} tabs|few".
   */
  function tn(n, one, other) {
    let category = "other";
    try {
      category = new Intl.PluralRules(current).select(n);
    } catch (_) { /* "other" */ }
    const key = `${other}|${category}`;
    const text = has(key) ? dict[key] : t(category === "one" ? one : other);
    return text.replace("{n}", n.toLocaleString(current));
  }

  /**
   * Switches the page to another language in place (the welcome tour's
   * language step): the same document, no reload. Text the page built
   * itself with t() keeps the old language until the page draws it again.
   */
  function setLanguage(code) {
    current = CODES.has(code) ? code : "en";
    dict = dictionary(current);
    document.documentElement.lang = current;
    document.documentElement.dir = RTL.has(current) ? "rtl" : "ltr";
    translate(document.body);
    // A string with no entry in the new language goes back to English.
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const raw = textOriginals.get(node);
      if (raw !== undefined && !changes(raw.replace(/\s+/g, " ").trim())) {
        node.nodeValue = raw;
      }
    }
    for (const attr of ATTRS) {
      for (const el of document.body.querySelectorAll(`[${attr}]`)) {
        const v = attrOriginals.get(el)?.[attr];
        if (v !== undefined && !changes(v)) el.setAttribute(attr, v);
      }
    }
  }

  document.documentElement.lang = current;
  if (RTL.has(current)) document.documentElement.dir = "rtl";
  if (changes(document.title)) document.title = t(document.title);
  translate(document.body);

  globalThis.HuneI18n = {
    t,
    tn,
    get lang() {
      return current;
    },
    translate,
    setLanguage,
    LANGS,
  };
})();
