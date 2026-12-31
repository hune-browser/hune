// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts (#231): the controls of a tab row in the full list
// are one family (design rules 9 to 11).
//   tab-controls  full list, day and night: the close button is 22 x 22 with
//                 the same end inset on the tab in front and on the others
//                 (the x does not jump sideways from row to row), its hover
//                 background is a tint, not a solid fill, and a sleeping
//                 tab's moon is a badge on its favicon, not an item at the
//                 row's end, the same before and while hovered.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import {
  type Finding,
  finding,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { shot } from "./qa-rc13.ts";

type M = Session["m"];

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

export interface TabControls {
  expanded: boolean;
  front: { w: number; h: number; inset: number } | null;
  other: { w: number; h: number; inset: number } | null;
  hoverBg: number[];
  moon: { atRest: string; hovered: string; atRowEnd: boolean } | null;
}

/** The most the close button's end inset may differ between rows, in px. */
export const INSET_TOLERANCE = 0.5;
/** The most opaque a hover tint may be: a solid fill is 1. */
export const TINT_MAX_ALPHA = 0.5;

export function tabControlFaults(x: TabControls): string[] {
  const out: string[] = [];
  if (!x.expanded) return ["the sidebar is not the full list"];
  for (
    const [name, c] of [["in front", x.front], ["other", x.other]] as const
  ) {
    if (!c) out.push(`the ${name} tab shows no close button`);
    else if (Math.abs(c.w - 22) > 0.5 || Math.abs(c.h - 22) > 0.5) {
      out.push(
        `the close button of the ${name} tab is ${c.w} x ${c.h}, not 22 x 22`,
      );
    }
  }
  if (
    x.front && x.other &&
    Math.abs(x.front.inset - x.other.inset) > INSET_TOLERANCE
  ) {
    out.push(
      `the close button sits ${x.front.inset} px from the end on the tab in front and ${x.other.inset} px on the others`,
    );
  }
  const a = x.hoverBg[3];
  if (a === undefined || a > TINT_MAX_ALPHA) {
    out.push(`the close button's hover background is solid (alpha ${a})`);
  }
  if (x.moon) {
    if (x.moon.atRowEnd) out.push("the moon is an item at the row's end");
    if (x.moon.atRest !== x.moon.hovered) {
      out.push(
        `the moon moves on hover: ${x.moon.atRest} then ${x.moon.hovered}`,
      );
    }
  }
  return out;
}

const READ = `
  const rows = window.__tabctl;
  const lock = (el, on) => on ? InspectorUtils.addPseudoClassLock(el, ":hover") : InspectorUtils.removePseudoClassLock(el, ":hover");
  const close = (tab) => {
    lock(tab, true);
    const c = tab.querySelector(".tab-close-button");
    const b = c.getBoundingClientRect(), r = tab.querySelector(".tab-background").getBoundingClientRect();
    const out = c.getBoundingClientRect().width ? { w: b.width, h: b.height, inset: r.right - b.right } : null;
    lock(tab, false);
    return out;
  };
  const pseudo = (tab) => { const s = getComputedStyle(tab.querySelector(".tab-icon-stack"), "::after"); return [s.position, s.top, s.right, s.width, s.content].join(" "); };
  const res = { expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
    front: close(rows.front), other: close(rows.other) };
  const c = rows.other.querySelector(".tab-close-button");
  lock(rows.other, true);
  lock(c, true);
  const bg = getComputedStyle(c).backgroundColor;
  lock(c, false);
  const atRest = pseudo(rows.sleeper);
  lock(rows.sleeper, true);
  const hovered = pseudo(rows.sleeper);
  const end = getComputedStyle(rows.sleeper.querySelector(".tab-content"), "::after").content;
  lock(rows.sleeper, false);
  lock(rows.other, false);
  const m = /rgba?\\(([^)]+)\\)/.exec(bg);
  const v = m ? m[1].split(",").map((n) => Number(n)) : [0, 0, 0, 0];
  res.hoverBg = [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
  res.moon = { atRest, hovered, atRowEnd: end !== "none" && end !== "normal" };
  return res;`;

export async function checkTabControls(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const theme of ["day", "night"]) {
    const s: Session = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": theme },
    });
    try {
      const m: M = s.m;
      await m.setContext("chrome");
      await sleep(3000);
      await m.executeScript(
        `return (async () => {
           const wait = (t) => new Promise((r) => setTimeout(r, t));
           const st = SidebarController.getUIState();
           if (!st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: true });
           const other = gBrowser.addTrustedTab("data:text/html,<title>Other</title>other");
           const sleeper = gBrowser.addTrustedTab("data:text/html,<title>Asleep</title>asleep");
           const front = gBrowser.addTrustedTab("about:blank");
           await wait(1500);
           gBrowser.selectedTab = front;
           await wait(500);
           try { await gBrowser.explicitUnloadTabs([sleeper]); } catch (e) {}
           if (!sleeper.hasAttribute("pending")) gBrowser.discardBrowser(sleeper, true);
           window.__tabctl = { front, other, sleeper };
           await wait(1200);
           return true;
         })();`,
        [],
      );
      const x = await m.executeScript(READ, []) as TabControls;
      d[theme] = x;
      await shot(m, `tab-controls-${theme}`);
      const faults = tabControlFaults(x);
      if (faults.length) {
        f.push(
          finding(
            "tab-controls",
            `${theme}: ${faults.join("; ")}`,
            JSON.stringify(x).slice(0, 4000),
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ),
        );
      }
    } finally {
      await quit(s);
    }
  }
}
