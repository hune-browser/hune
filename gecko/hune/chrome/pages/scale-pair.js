// SPDX-License-Identifier: MPL-2.0
//
// Settings > Appearance (#261): is the pair "Interface size" (a fixed
// layout.css.devPixelsPerPx, which ignores the Windows scale) and "Default
// zoom" one that makes the interface tiny or huge? A warning only: nothing is
// clamped, the user may keep an odd pair on purpose. Tested by
// hune/settings_test.ts.

"use strict";

(() => {
  // Thresholds, as a share of the Windows scale; tune them here only.
  const INTERFACE_MIN = 0.75;
  const INTERFACE_MAX = 1.5;
  const PAGES_MIN = 0.6;
  const PAGES_MAX = 3;

  /**
   * @param {number} fixed  the fixed interface scale (1.25 is 125 %), or 0
   *   for "Like Windows"
   * @param {number} system the Windows scale (1.5 is 150 %); 0 if unknown
   * @param {number} zoom   the default zoom (1 is 100 %)
   * @returns {null | "small" | "large" | "pagesSmall" | "pagesLarge"}
   */
  function scalePair(fixed, system, zoom = 1) {
    if (!(system > 0) || !(fixed > 0)) return null;
    const ui = fixed / system;
    if (ui < INTERFACE_MIN) return "small";
    if (ui > INTERFACE_MAX) return "large";
    const pages = ui * (zoom > 0 ? zoom : 1);
    if (pages < PAGES_MIN) return "pagesSmall";
    if (pages > PAGES_MAX) return "pagesLarge";
    return null;
  }

  /**
   * The options with one more, a value set elsewhere (about:config) and not
   * in the list: a number goes in its numeric place, so 90 comes between 80
   * and 100, not after 300. Anything else, or a number with nothing above it,
   * goes last. "Like Windows" (not a number) stays first.
   * @param {{value: string, label: string}[]} options
   * @param {{value: string, label: string}} extra
   */
  function withOption(options, extra) {
    const v = Number(extra.value);
    const at = Number.isFinite(v) && extra.value !== ""
      ? options.findIndex((o) => Number(o.value) > v)
      : -1;
    if (at < 0) return [...options, extra];
    return [...options.slice(0, at), extra, ...options.slice(at)];
  }

  globalThis.HuneScalePair = { scalePair, withOption };
})();
