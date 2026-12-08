// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `test-page` (issue 48). The component sheet
// (about:hune-test, test builds only, `package.ts --test-page`) opens in
// day and night and draws every section, every colour token, with nothing
// past the window's edges.

import {
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

/** The sections the sheet must draw (ids of hune-test.html). */
export const TEST_PAGE_SECTIONS = [
  "colours",
  "surfaces",
  "shapes",
  "type",
  "buttons",
  "controls",
  "lists",
  "dense",
  "menus",
  "cards",
  "tabs",
  "plates",
  "toasts",
  "empty",
];

/**
 * Content script: what is wrong with the sheet, as { theme, missing, wide,
 * spill, bare, scroll }. `wide` lists the blocks past the window's edges,
 * `spill` the blocks whose content sticks out of them, `bare` the colour
 * swatches whose token resolved to nothing.
 */
export const TEST_PAGE_MEASURE = `
  const sections = arguments[0];
  const root = document.documentElement;
  const vw = root.clientWidth;
  const name = (e) => e.localName + (e.id ? "#" + e.id : "") +
    (typeof e.className === "string" && e.className ? "." + e.className.split(" ")[0] : "");
  const missing = sections.filter((id) => {
    const e = document.getElementById(id);
    if (!e) return true;
    const r = e.getBoundingClientRect();
    return !r.width || !r.height;
  });
  const wide = [];
  const spill = [];
  // Tooltip hosts and switches draw a pseudo-element (the tip, the knob) on
  // purpose past their own box: that is not content sticking out.
  const drawn = "[data-tip], .ttw, .toggle";
  for (const e of document.querySelectorAll("main *")) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > vw + 1 || r.left < -1)) wide.push(name(e));
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 &&
        getComputedStyle(e).overflowX === "visible" && !e.matches(drawn)) {
      spill.push(name(e));
    }
  }
  const bare = [...document.querySelectorAll(".swatches > div")]
    .filter((e) => getComputedStyle(e).backgroundColor === "rgba(0, 0, 0, 0)")
    .map((e) => e.textContent.trim());
  return { theme: root.getAttribute("hune-theme"), missing,
    wide: wide.slice(0, 8), spill: spill.slice(0, 8), bare,
    scroll: root.scrollWidth - vw };
`;

export interface TestPageReport {
  theme: string | null;
  missing: string[];
  wide: string[];
  spill: string[];
  bare: string[];
  scroll: number;
}

/** What is wrong in a report, one phrase each (empty: nothing). */
export function testPageProblems(r: TestPageReport, theme: string): string[] {
  const out: string[] = [];
  if (r.theme !== theme) out.push(`theme is ${r.theme}, not ${theme}`);
  if (r.missing.length) out.push(`sections not drawn: ${r.missing.join(", ")}`);
  if (r.scroll > 1) out.push(`the page scrolls sideways by ${r.scroll}px`);
  if (r.wide.length) out.push(`past the window edge: ${r.wide.join(", ")}`);
  if (r.spill.length) out.push(`content sticks out of: ${r.spill.join(", ")}`);
  if (r.bare.length) {
    out.push(`tokens that resolve to nothing: ${r.bare.join(", ")}`);
  }
  return out;
}

/** hune://test draws every section, no overflow, day and night. */
export async function checkTestPage(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const theme of ["day", "night"]) {
    const s = await start(bin, {
      prefs: {
        "hune.theme.mode": theme,
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
      },
    });
    try {
      for (const [w, h] of [[1135, 776], [1440, 900]]) {
        await s.m.setContext("chrome");
        await s.m.send("WebDriver:SetWindowRect", { width: w, height: h });
        await openTab(s.m, "about:hune-test");
        const ready = await poll(
          () =>
            s.m.executeScript(
              "return !!document.getElementById('cards') && document.readyState === 'complete';",
            ),
          Boolean,
          20,
        );
        if (!ready) {
          f.push(finding(
            "test-page",
            `about:hune-test does not open (${theme}); the build needs --test-page`,
            "no #cards",
            "visible bug",
            "hune/chrome/pages/hune-test.html",
          ));
          continue;
        }
        await sleep(500);
        const r = await s.m.executeScript(TEST_PAGE_MEASURE, [
          TEST_PAGE_SECTIONS,
        ]) as TestPageReport;
        d[`${theme} ${w}x${h}`] = r;
        const bad = testPageProblems(r, theme);
        if (bad.length) {
          f.push(finding(
            "test-page",
            `hune://test (${theme}, ${w}x${h}): ${bad.join("; ")}`,
            JSON.stringify(r),
            "cosmetic",
            "hune/chrome/pages/hune-test.css",
          ));
        }
      }
    } finally {
      await quit(s);
    }
  }
}
