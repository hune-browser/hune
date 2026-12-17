// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: a split view's tabs in the tab list (#161).
//   split-tabs   two tabs in a split view next to a loose tab, in the
//                full sidebar, icons only and compact mode, by day and by
//                night: the split's card sits inside the tab list, its
//                favicons stand on the column of the loose tab's favicon,
//                each of its rows is as tall as a loose tab, and no
//                favicon is clipped by the card; the card is as wide as the
//                loose tab's pill, its corners are rounded as in the full
//                sidebar, and in compact mode the peeking sidebar is fully
//                out and the page card does not overlap it.

/// <reference path="../libs/@types/gecko/index.d.ts" />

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

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `splittabs-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface SplitTabs {
  list: Box;
  wrapper: Box | null;
  loose: { row: Box; icon: Box } | null;
  split: { row: Box; icon: Box }[];
  radius: number;
  looseRadius: number;
  sidebar: Box;
  card: Box;
}

export const MEASURE = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const strip = document.getElementById("tabbrowser-tabs");
  const row = (t) => ({ row: r(t.querySelector(".tab-background")), icon: r(t.querySelector(".tab-icon-image")) });
  const wrapper = strip.querySelector("tab-split-view-wrapper");
  const loose = gBrowser.tabs.find((t) => t.label === "Loose");
  return {
    list: r(document.getElementById("tabbrowser-arrowscrollbox") || strip),
    wrapper: wrapper ? r(wrapper) : null,
    loose: loose ? row(loose) : null,
    radius: wrapper ? parseFloat(getComputedStyle(wrapper).borderTopLeftRadius) : 0,
    looseRadius: loose ? parseFloat(getComputedStyle(loose.querySelector(".tab-background")).borderTopLeftRadius) : 0,
    sidebar: r(document.getElementById("sidebar-container")),
    card: r(document.getElementById("tabbrowser-tabbox")),
    split: wrapper ? [...wrapper.querySelectorAll(".tabbrowser-tab")].map(row) : [],
  };`;

const near = (a: number, b: number, px = 1) => Math.abs(a - b) <= px;
const mid = (b: Box) => (b.l + b.r) / 2;

/** What is wrong with a split's tabs in the list, next to a loose tab. */
export function splitTabsFaults(
  s: SplitTabs,
  compact = false,
  fullRadius: number | null = null,
): string[] {
  const out: string[] = [];
  if (!s.wrapper || s.split.length !== 2 || !s.loose) {
    return [
      `no split card with two tabs and a loose tab: ${JSON.stringify(s)}`,
    ];
  }
  const w = s.wrapper;
  if (w.l < s.list.l - 1 || w.r > s.list.r + 1) {
    out.push(
      `the split card (${w.l}..${w.r}) goes out of the tab list (${s.list.l}..${s.list.r})`,
    );
  }
  if (!near(w.l, s.loose.row.l) || !near(w.r, s.loose.row.r)) {
    out.push(
      `the split card (${w.l}..${w.r}) is not as wide as a loose tab's pill (${s.loose.row.l}..${s.loose.row.r})`,
    );
  }
  if (s.radius < 8 || s.radius < s.looseRadius - 0.5) {
    out.push(
      `the split card's corners are ${s.radius} px, a loose tab's ${s.looseRadius}`,
    );
  }
  if (fullRadius !== null && !near(s.radius, fullRadius, 0.5)) {
    out.push(
      `the split card's corners are ${s.radius} px, ${fullRadius} in the full sidebar`,
    );
  }
  if (compact) {
    if (s.card.l < s.sidebar.r - 0.5) {
      out.push(
        `the page card (from ${s.card.l}) overlaps the peeking sidebar (to ${s.sidebar.r})`,
      );
    }
    if (s.sidebar.l < -0.5 || w.r > s.sidebar.r + 0.5) {
      out.push(
        `the sidebar is not fully in view (${s.sidebar.l}..${s.sidebar.r}, card ${w.l}..${w.r})`,
      );
    }
  }
  for (const [i, t] of s.split.entries()) {
    if (!near(mid(t.icon), mid(s.loose.icon), 1.5)) {
      out.push(
        `split favicon ${i + 1} is centred at ${
          mid(t.icon)
        } px, the loose tab's at ${mid(s.loose.icon)}`,
      );
    }
    if (t.icon.l < w.l - 0.5 || t.icon.r > w.r + 0.5) {
      out.push(`split favicon ${i + 1} is cut by the card`);
    }
    const h = t.row.b - t.row.t;
    const looseH = s.loose.row.b - s.loose.row.t;
    if (!near(h, looseH, 2)) {
      out.push(`split row ${i + 1} is ${h} px tall, a loose tab ${looseH}`);
    }
  }
  return out;
}

const CASES = ["full sidebar", "icons only", "compact"];

/** The sidebar's state, set the way the layout menu does. */
const SET_LAYOUT = `
  return (async () => {
    const [name] = arguments;
    const root = document.documentElement;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const set = async (enabled, icons) => {
      Services.prefs.setStringPref("hune.compact.mode", "left");
      Services.prefs.setBoolPref("hune.compact.enabled", enabled);
      const st = SidebarController.getUIState();
      if (st.launcherExpanded === icons) await SidebarController.updateUIState({ ...st, launcherExpanded: !icons });
      if (!enabled) root.removeAttribute("hune-sidebar-peek");
    };
    // Each layout is left to settle before the next: compact mode keeps the
    // sidebar's measured width, which a switch in mid-motion would leave stale.
    if (name === "compact") {
      await set(false, false);
      await wait(1600);
      await set(true, false);
      await wait(600);
      root.setAttribute("hune-sidebar-peek", "");
    } else await set(false, name === "icons only");
    // Stable: the sidebar, the page card and the split card did not move
    // for 5 reads, 60 ms apart.
    const sig = () => [document.getElementById("sidebar-container"), document.getElementById("tabbrowser-tabbox"), document.querySelector("tab-split-view-wrapper")]
      .map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map((v) => Math.round(v * 10)).join(","); }).join("|") + (root.getAttribute("hune-layout-motion") || "") + (root.getAttribute("hune-icons-motion") || "");
    let last = "", same = 0;
    for (let i = 0; i < 100 && same < 5; i++) {
      await wait(60);
      const now = sig();
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return same >= 5;
  })();`;

export async function checkSplitTabs(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const theme of ["day", "night"]) {
    const s: Session = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": theme },
    });
    try {
      const m = s.m;
      await m.setContext("chrome");
      await sleep(3000);
      const made = await run<boolean>(
        m,
        `return (async () => {
           const page = (n) => gBrowser.addTrustedTab("data:text/html,<title>" + n + "</title>" + n);
           const a = page("Split A"), b = page("Split B"), c = page("Loose");
           await new Promise((r) => setTimeout(r, 1500));
           gBrowser.addTabSplitView([a, b]);
           gBrowser.selectedTab = c;
           await new Promise((r) => setTimeout(r, 1500));
           return !!gBrowser.tabs.find((t) => t.splitview);
         })();`,
      );
      if (!made) {
        f.push(
          finding(
            "split-tabs",
            `${theme}: no split view could be made`,
            "",
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ),
        );
        continue;
      }
      let fullRadius: number | null = null;
      for (const name of CASES) {
        const stable = await run<boolean>(m, SET_LAYOUT, [name]);
        if (!stable) {
          f.push(
            finding(
              "split-tabs",
              `${theme}, ${name}: the layout never settled`,
              "",
              "visible bug",
              "hune/chrome/theme/sidebar.css",
            ),
          );
        }
        const x = await run<SplitTabs>(m, MEASURE);
        d[`${theme} ${name}`] = x;
        await shot(m, `${theme}-${name.replace(/ /g, "-")}`);
        if (name === "full sidebar") fullRadius = x.radius;
        const faults = splitTabsFaults(x, name === "compact", fullRadius);
        if (faults.length) {
          f.push(
            finding(
              "split-tabs",
              `${theme}, ${name}: a split view's tabs in the list`,
              JSON.stringify({ faults, x }),
              "visible bug",
              "hune/chrome/theme/sidebar.css",
            ),
          );
        }
      }
    } finally {
      await quit(s);
    }
  }
}
