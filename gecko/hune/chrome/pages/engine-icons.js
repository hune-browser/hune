// SPDX-License-Identifier: MPL-2.0
//
// The marks of the common search engines, packaged (pages/engines/*.svg), so
// the engine tiles never wait for the search service's remote icons or for
// the network. Used to name the engine, nominatively; provenance in
// hune/TOUCHED.md. An engine not listed here keeps the icon the search
// service gives, then its own site's favicon, then its first letter.

"use strict";

globalThis.HuneEngineIcons = (() => {
  const BASE = "chrome://hune-pages/content/engines/";
  const BY_HOST = [
    [/(^|\.)brave\.com$/, "brave"],
    [/(^|\.)ecosia\.org$/, "ecosia"],
    [/(^|\.)qwant\.com$/, "qwant"],
    [/(^|\.)startpage\.com$/, "startpage"],
    [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
    [/(^|\.)google\.[a-z.]+$/, "google"],
    [/(^|\.)bing\.com$/, "bing"],
    [/(^|\.)wikipedia\.org$/, "wikipedia"],
    [/(^|\.)you\.com$/, "you"],
  ];
  const BY_NAME = [
    [/^brave/i, "brave"],
    [/^ecosia/i, "ecosia"],
    [/^qwant/i, "qwant"],
    [/^startpage/i, "startpage"],
    [/^duckduckgo/i, "duckduckgo"],
    [/^google/i, "google"],
    [/^bing/i, "bing"],
    [/^wikip/i, "wikipedia"],
    [/^you\.com$/i, "you"],
  ];
  function urlFor(engine) {
    let host = "";
    try {
      host = engine.searchURLWithNoTerms?.host ?? "";
    } catch (_) { /* a name match below */ }
    const hit = BY_HOST.find(([re]) => re.test(host)) ??
      BY_NAME.find(([re]) => re.test(engine.name ?? ""));
    return hit ? `${BASE}${hit[1]}.svg` : null;
  }
  return { urlFor };
})();
