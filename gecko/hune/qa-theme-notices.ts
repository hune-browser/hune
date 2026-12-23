// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-notices`, find in page wears Hune's
// design (hune/chrome/theme/notices.css), day and night. A local page is
// searched for a word that is on it five times, with "Highlight all" on:
// the bar stays docked at the bottom of the page, across its width (it
// never floats over the page); a 30 px field; its options are pills, not
// checkboxes, one that is on filled with the accent; the matches are in
// Hune's dusk, not Firefox's magenta and green. Shots in shots/theme-notices-find-<theme>.png.

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

/** The find bar, measured against the page's box. */
export interface FindMeasure {
  position: string;
  /** Gap from the bar to the bottom edge of the page's box. */
  bottom: number;
  /** The bar's width over the page's. */
  share: number;
  checkboxShown: boolean;
  font: string;
  fieldHeight: number;
  highlight: string;
  current: string;
  /** Fill and label of an option that is on. */
  on: string;
  onLabel: string;
}

export const MEASURE_FIND = `
  const fb = gBrowser.getCachedFindBar();
  if (!fb || fb.hidden) return null;
  const box = fb.parentNode.getBoundingClientRect();
  const r = fb.getBoundingClientRect();
  const field = fb.querySelector(".findbar-textbox");
  const check = fb.querySelector("checkbox .checkbox-check");
  const option = fb.querySelector("checkbox");
  option.setAttribute("checked", "true");
  return {
    on: getComputedStyle(option).backgroundColor,
    onLabel: getComputedStyle(option.querySelector(".checkbox-label")).color,
    position: getComputedStyle(fb).position,
    bottom: Math.round(box.bottom - r.bottom),
    share: Math.round((r.width / box.width) * 100) / 100,
    checkboxShown: !!check && getComputedStyle(check).display !== "none",
    font: getComputedStyle(field).fontFamily,
    fieldHeight: Math.round(field.getBoundingClientRect().height),
    // The colours LookAndFeel is given (prefs/hune.js), not pixels of a
    // highlighted match: the check proves the prefs are set, not how a page
    // paints them.
    highlight: Services.prefs.getStringPref("ui.textHighlightBackground", ""),
    current: Services.prefs.getStringPref("ui.textSelectAttentionBackground", ""),
  };`;

/** An option that is on: the accent's fill and its ink (frame.css). */
export const OPTION_ON = {
  day: { on: "rgb(31, 26, 23)", onLabel: "rgb(251, 246, 238)" },
  night: { on: "rgb(243, 234, 223)", onLabel: "rgb(21, 18, 26)" },
};

/** What is not Hune's in the find bar; empty when it is. */
export function findFaults(
  m: FindMeasure,
  theme: keyof typeof OPTION_ON,
): string[] {
  const out: string[] = [];
  if (m.position === "absolute" || m.position === "fixed") {
    out.push(`floats over the page (${m.position}), not docked`);
  }
  if (Math.abs(m.bottom) > 1) {
    out.push(`${m.bottom} px above the page's bottom`);
  }
  if (m.share < 0.95) {
    out.push(
      `${Math.round(m.share * 100)} % of the page's width, not all of it`,
    );
  }
  if (m.checkboxShown) out.push("options drawn as checkboxes");
  if (!/^"?Red Hat Display/.test(m.font)) out.push(`field in ${m.font}`);
  if (m.fieldHeight !== 30) out.push(`field ${m.fieldHeight} px high, not 30`);
  if (m.highlight.toUpperCase() !== "#F3D2BC") {
    out.push(`matches in "${m.highlight || "Firefox's magenta"}"`);
  }
  if (m.current.toUpperCase() !== "#E0763A") {
    out.push(`current match in "${m.current || "Firefox's green"}"`);
  }
  const want = OPTION_ON[theme];
  if (m.on !== want.on || m.onLabel !== want.onLabel) {
    out.push(`option on hardly visible: ${m.onLabel} on ${m.on}`);
  }
  return out;
}

async function chrome<T>(
  s: Session,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await s.m.setContext("chrome");
  return await s.m.executeScript(script, args) as T;
}

/** theme-notices: find in page is Hune's card, day and night. */
export async function checkThemeNotices(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    () =>
      new Response(
        `<!doctype html><meta charset="utf-8"><title>Dunes</title><h1>Singing dunes</h1><p>The dune sings when the wind falls. Each dune hums. A dune, two dunes.</p>`,
        { headers: { "content-type": "text/html; charset=utf-8" } },
      ),
  );
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  try {
    for (const theme of ["day", "night"] as const) {
      const s = await start(bin, {
        prefs: {
          "hune.theme.mode": theme,
          "browser.aboutwelcome.enabled": false,
          "hune.onboarding.done": true,
        },
      });
      try {
        await chrome(
          s,
          `const t = gBrowser.addTrustedTab(arguments[0]); gBrowser.selectedTab = t;`,
          [`http://127.0.0.1:${server.addr.port}/`],
        );
        await sleep(2000);
        await chrome(s, `gLazyFindCommand("onFindCommand");`);
        await sleep(800);
        await chrome(
          s,
          `const fb = gBrowser.getCachedFindBar(); fb._findField.value = "dune"; fb._find(); fb.toggleHighlight(true);`,
        );
        let m: FindMeasure | null = null;
        for (let i = 0; i < 20 && !m; i++) {
          await sleep(250);
          m = await chrome<FindMeasure | null>(s, MEASURE_FIND);
        }
        await sleep(600);
        m = await chrome<FindMeasure | null>(s, MEASURE_FIND) ?? m;
        await Deno.writeFile(
          path.join(OUT, "shots", `theme-notices-find-${theme}.png`),
          await s.m.takeScreenshot({ full: false }),
        );
        if (!m) {
          d[theme] = "not shown";
          f.push(finding(
            "theme-notices",
            `find bar (${theme}) did not open`,
            "no find bar within 5 s",
            "visible bug",
          ));
          continue;
        }
        const faults = findFaults(m, theme);
        d[theme] = { ...m, faults };
        if (faults.length) {
          f.push(finding(
            "theme-notices",
            `find bar (${theme}) is not drawn in Hune's design`,
            faults.join("; "),
            "visible bug",
            "hune/chrome/theme/notices.css, hune/prefs/hune.js",
          ));
        }
      } finally {
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}
