// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-notices`, find in page wears Hune's
// design (hune/chrome/theme/notices.css), day and night. A local page is
// searched for a word that is on it five times, with "Highlight all" on:
// the bar is a card in the bottom-right corner of the page, 16 px from its
// edges, not a full-width strip; its options are pills, not checkboxes; the
// matches are in Hune's dusk, not Firefox's green. Shots in
// shots/theme-notices-find-<theme>.png.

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
  radius: string;
  /** Gaps from the bar to the right and bottom edges of the page's box. */
  right: number;
  bottom: number;
  /** The bar's width over the page's. */
  share: number;
  checkboxShown: boolean;
  font: string;
  highlight: string;
  current: string;
}

export const MEASURE_FIND = `
  const fb = gBrowser.getCachedFindBar();
  if (!fb || fb.hidden) return null;
  const box = fb.parentNode.getBoundingClientRect();
  const r = fb.getBoundingClientRect();
  const cs = getComputedStyle(fb);
  const check = fb.querySelector("checkbox .checkbox-check");
  return {
    position: cs.position,
    radius: cs.borderTopLeftRadius,
    right: Math.round(box.right - r.right),
    bottom: Math.round(box.bottom - r.bottom),
    share: Math.round((r.width / box.width) * 100) / 100,
    checkboxShown: !!check && getComputedStyle(check).display !== "none",
    font: getComputedStyle(fb.querySelector(".findbar-textbox")).fontFamily,
    highlight: Services.prefs.getStringPref("ui.textHighlightBackground", ""),
    current: Services.prefs.getStringPref("ui.textSelectAttentionBackground", ""),
  };`;

/** What is not Hune's in the find bar; empty when it is. */
export function findFaults(m: FindMeasure): string[] {
  const out: string[] = [];
  if (m.position !== "absolute") {
    out.push(`a strip in the page's flow (${m.position}), not a card`);
  }
  if (m.radius !== "16px") out.push(`radius ${m.radius}, not 16px`);
  if (Math.abs(m.right - 16) > 1 || Math.abs(m.bottom - 16) > 1) {
    out.push(
      `${m.right} px from the right, ${m.bottom} px from the bottom, not 16`,
    );
  }
  if (m.share > 0.8) {
    out.push(`${Math.round(m.share * 100)} % of the page's width`);
  }
  if (m.checkboxShown) out.push("options drawn as checkboxes");
  if (!/^"?Red Hat Display/.test(m.font)) out.push(`field in ${m.font}`);
  if (m.highlight.toUpperCase() !== "#F3D2BC") {
    out.push(`matches in "${m.highlight || "Firefox's green"}"`);
  }
  if (m.current.toUpperCase() !== "#E0763A") {
    out.push(`current match in "${m.current || "Firefox's colour"}"`);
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
        const faults = findFaults(m);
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
