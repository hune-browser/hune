// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the page card, split view and folders measured
// as Thomas saw them in his RC7 test (branch fix-v1).
//   compact-margins  each compact mode with the sidebar left or right, the
//                    address in the top bar or in the sidebar, the bookmarks
//                    bar shown or not: the page card stands a gap from the
//                    window's sides and bottom, and from its top too when
//                    the top bar hides; the peeking sidebar spans the card's
//                    height (icons only: down to the window's foot, RC14)
//                    and the peeking top bar pushes the page card
//                    from the window's top edge (RC14, U4); walking the modes in sequence brings each state
//                    back where it was, and a bookmarks bar shown then
//                    hidden leaves no strip behind (points 2 and 4).
//   split-symmetry   a two-page split in each compact mode: the panes fill
//                    the card edge to edge, are as wide as each other, one
//                    gap apart and rounded as the single page card (point 3).
//   split-fullscreen  full screen with a split view: the selected pane alone
//                    fills the page card with no split tools or dividers, the
//                    split itself kept, and leaving brings the panes back;
//                    "Fill the split" dissolves it into two plain tabs
//                    (#185).
//   folder-corners   an open folder by day and by night (RC11, C1): a
//                    header row and its tabs one light step in, no guide
//                    down the side (the plate under them: RC14, U2); icons only
//                    (C2): the folder's tile the size of a tab's pill, on
//                    the column of its tabs' pills, open and folded (RC10,
//                    D1); open, its colour runs on under its tabs as one
//                    band (RC13, B3).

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

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (m: M) => Promise<void>,
): Promise<void> {
  const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s.m);
  } finally {
    await quit(s);
  }
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `geometry-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

const near = (a: number, b: number, px = 1) => Math.abs(a - b) <= px;

/** The layout menu's four compact choices, as hune-theme/layout.ts sets them. */
export type Compact = "off" | "icons" | "sidebar" | "all";

const COMPACT = `
  const [enabled, mode, icons] = arguments;
  return (async () => {
    Services.prefs.setStringPref("hune.compact.mode", mode);
    Services.prefs.setBoolPref("hune.compact.enabled", enabled);
    if (icons !== null) {
      const st = SidebarController.getUIState();
      if (st.launcherExpanded === icons) {
        await SidebarController.updateUIState({ ...st, launcherExpanded: !icons });
      }
    }
    return true;
  })();`;

async function compact(m: M, choice: Compact): Promise<void> {
  const args: Record<Compact, [boolean, string, boolean | null]> = {
    off: [false, "left", false],
    icons: [false, "left", true],
    sidebar: [true, "left", null],
    all: [true, "full", null],
  };
  await run(m, COMPACT, args[choice]);
  await sleep(1100);
}

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Where the page card, the bars and the sidebar are, and the gutters. */
const GEOMETRY = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const root = document.documentElement;
  const px = (v) => parseFloat(getComputedStyle(root).getPropertyValue(v)) || 0;
  const tb = document.getElementById("navigator-toolbox");
  const sb = document.getElementById("sidebar-container");
  return {
    win: { w: window.innerWidth, h: window.innerHeight },
    card: r(document.getElementById("tabbrowser-tabbox")),
    toolbox: r(tb), toolboxShown: getComputedStyle(tb).opacity !== "0",
    sidebar: r(sb), sidebarShown: getComputedStyle(sb).opacity !== "0",
    expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
    gap: px("--hune-gap"), cardTop: px("--hune-card-top") || 2, inset: px("--hune-peek-inset"),
    motion: root.getAttribute("hune-layout-motion"),
    bookmarks: document.getElementById("PersonalToolbar").getBoundingClientRect().height,
  };`;

interface Geometry {
  win: { w: number; h: number };
  card: Box;
  toolbox: Box;
  toolboxShown: boolean;
  sidebar: Box;
  sidebarShown: boolean;
  expanded: boolean;
  gap: number;
  cardTop: number;
  inset: number;
  motion: string | null;
  bookmarks: number;
}

const PEEK = `
  const [attr] = arguments;
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  return (async () => {
    const root = document.documentElement;
    root.setAttribute(attr, "");
    await new Promise((ok) => setTimeout(ok, 800));
    const out = { card: r(document.getElementById("tabbrowser-tabbox")),
      sidebar: r(document.getElementById("sidebar-container")),
      toolbox: r(document.getElementById("navigator-toolbox")) };
    root.removeAttribute(attr);
    await new Promise((ok) => setTimeout(ok, 600));
    return out;
  })();`;

const LAYOUT_PREFS = `
  const [start, urlbar, marks] = arguments;
  Services.prefs.setBoolPref("sidebar.position_start", start);
  Services.prefs.setStringPref("hune.urlbar.position", urlbar);
  setToolbarVisibility(document.getElementById("PersonalToolbar"), marks ? "always" : "never", false);
  return true;`;

/** The compact modes in an order that comes back to each from another. */
export const COMPACT_WALK: Compact[] = [
  "off",
  "sidebar",
  "all",
  "icons",
  "all",
  "sidebar",
  "off",
  "all",
  "off",
];

/**
 * What is wrong with one layout state: the card's distance from the window
 * (or from the top bar above it) on each side, in px.
 */
export function marginFaults(g: Geometry, state: Compact): string[] {
  const out: string[] = [];
  const { card, win, gap } = g;
  const left = card.l, right = win.w - card.r, bottom = win.h - card.b;
  const sidebarRight = g.sidebar.l > win.w / 2;
  if (!near(bottom, gap)) out.push(`bottom ${bottom} px, not ${gap}`);
  const hidden = state === "sidebar" || state === "all";
  // The side away from the sidebar is always a gap; the sidebar's own side
  // is a gap only when the sidebar hides.
  const far = sidebarRight ? left : right;
  const own = sidebarRight ? right : left;
  if (!near(far, gap)) out.push(`far side ${far} px, not ${gap}`);
  if (hidden && !near(own, gap)) out.push(`sidebar side ${own} px, not ${gap}`);
  if (state === "all") {
    if (!near(card.t, gap)) {
      out.push(`top ${card.t} px with the top bar hidden, not ${gap}`);
    }
  } else if (g.toolboxShown && !near(card.t - g.toolbox.b, g.cardTop)) {
    out.push(
      `top ${card.t - g.toolbox.b} px under the top bar, not ${g.cardTop}`,
    );
  }
  return out;
}

/** Points 2 and 4. */
export async function checkCompactMargins(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "compact-margins",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  // Sidebar side, address bar place, bookmarks bar: the four corners of the
  // grid Thomas walked, each with both of the other two values.
  const combos: [boolean, string, boolean][] = [
    [true, "top", false],
    [true, "sidebar", true],
    [false, "top", true],
    [false, "sidebar", false],
  ];
  await withHune(bin, {}, async (m) => {
    // A bar with bookmarks in it: an empty one is a sliver by design.
    await run(
      m,
      `return (async () => {
         gBrowser.addTrustedTab("about:blank");
         for (const [i, title] of ["Docs", "Mail", "News"].entries()) {
           await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.com/" + i, title });
         }
         return true;
       })();`,
    );
    for (const [start, urlbar, marks] of combos) {
      const combo = `${start ? "left" : "right"}/${urlbar}/${
        marks ? "bookmarks" : "no bookmarks"
      }`;
      await compact(m, "off");
      await run(m, LAYOUT_PREFS, [start, urlbar, marks]);
      await sleep(1200);
      const seen = new Map<string, Geometry>();
      for (const [i, state] of COMPACT_WALK.entries()) {
        await compact(m, state);
        const g = await run<Geometry>(m, GEOMETRY);
        d[`${combo} ${i} ${state}`] = g;
        if (g.motion) {
          bad(`${combo}, ${state}: the layout motion never ended`, g);
        }
        // A hidden bookmarks bar, even one shown before, takes no room.
        if (!marks && g.bookmarks > 0) {
          bad(`${combo}: the hidden bookmarks bar is ${g.bookmarks} px tall`, {
            step: i,
            bookmarks: g.bookmarks,
          });
        }
        const faults = marginFaults(g, state);
        if (faults.length) {
          bad(`${combo}, compact ${state}: the page card's margins`, {
            faults,
            card: g.card,
            toolbox: g.toolbox,
          });
          await shot(
            m,
            `${start ? "l" : "r"}-${urlbar}-${marks ? 1 : 0}-${state}`,
          );
        }
        // The same state reached again sits where it sat the first time.
        const key = `${state} ${g.expanded}`;
        const first = seen.get(key);
        if (!first) seen.set(key, g);
        else if (
          (["l", "t", "r", "b"] as const).some((k) =>
            !near(first.card[k], g.card[k])
          )
        ) {
          bad(`${combo}, compact ${state} reached again: the card moved`, {
            first: first.card,
            again: g.card,
            step: i,
          });
        }
        if (state !== "sidebar" && state !== "all") continue;
        const peek = await run<Record<string, Box>>(m, PEEK, [
          "hune-sidebar-peek",
        ]);
        // RC14 (Thomas's last test): icons only, the column pushing the page
        // runs down to the window's foot, as the icons-only sidebar does, so
        // its glow is not cut a gap above it (icons-peek).
        const foot = g.expanded ? peek.card.b : g.win.h;
        if (
          !near(peek.sidebar.t, peek.card.t) ||
          !near(peek.sidebar.b, foot)
        ) {
          bad(
            `${combo}, compact ${state}: the peeking sidebar is not the card's height${
              g.expanded ? "" : " (icons only: down to the window's foot)"
            }`,
            peek,
          );
        }
        if (state === "all") {
          const top = await run<Record<string, Box>>(m, PEEK, [
            "hune-topbar-peek",
          ]);
          // RC14 (U4): pushing the page (the default), the peeking top bar
          // sits where the full layout's top bar sits, flush with the
          // window's top and sides, and the page card stands the full
          // layout's 4 px under it. (RC10 C1's inset card is the "float"
          // look, checked by compact-topbar.)
          const gaps = {
            top: top.toolbox.t,
            left: top.toolbox.l,
            right: g.win.w - top.toolbox.r,
            card: top.card.t - top.toolbox.b,
          };
          if (
            !near(gaps.top, 0) || !near(gaps.left, 0) ||
            !near(gaps.right, 0) || !near(gaps.card, 4)
          ) {
            bad(
              `${combo}: the peeking top bar does not push the page card from the window's top edge as the full layout's top bar`,
              { gaps },
            );
          }
        }
      }
    }
    await compact(m, "off");
    await run(m, LAYOUT_PREFS, [true, "top", false]);
  });
}

const SPLIT = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const panels = document.getElementById("tabbrowser-tabpanels");
  const card = document.getElementById("tabbrowser-tabbox");
  const panes = [...panels.querySelectorAll(":scope > .split-view-panel")]
    .filter((p) => p.getBoundingClientRect().width > 0 && getComputedStyle(p).display !== "none");
  return {
    split: panels.hasAttribute("splitview") || panels.hasAttribute("data-floorp-split"),
    win: { w: window.innerWidth, h: window.innerHeight },
    card: r(card), cardRadius: parseFloat(getComputedStyle(card).borderTopLeftRadius),
    singleRadius: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hune-r-control")),
    gap: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hune-gap")),
    panes: panes.map((p) => ({ ...r(p), radius: parseFloat(getComputedStyle(p).borderTopLeftRadius) })),
  };`;

interface Split {
  split: boolean;
  win: { w: number; h: number };
  card: Box;
  cardRadius: number;
  singleRadius: number;
  gap: number;
  panes: (Box & { radius: number })[];
}

/** What is wrong with a two-pane split's geometry. */
export function splitFaults(s: Split): string[] {
  const out: string[] = [];
  if (!s.split || s.panes.length !== 2) {
    return [`${s.panes.length} pane(s) shown`];
  }
  const [a, b] = [...s.panes].sort((x, y) => x.l - y.l);
  if (!near(a.l, s.card.l) || !near(b.r, s.card.r)) {
    out.push(
      `outer edges ${a.l - s.card.l} / ${s.card.r - b.r} px in from the card`,
    );
  }
  for (const p of [a, b]) {
    if (!near(p.t, s.card.t) || !near(p.b, s.card.b)) {
      out.push(
        `a pane ${p.t - s.card.t} / ${
          s.card.b - p.b
        } px in from the card's top / bottom`,
      );
    }
    if (!near(p.radius, s.singleRadius, 0.5)) {
      out.push(
        `a pane rounded ${p.radius} px, the page card ${s.singleRadius}`,
      );
    }
  }
  if (!near(a.r - a.l, b.r - b.l)) {
    out.push(`widths ${a.r - a.l} and ${b.r - b.l}`);
  }
  if (!near(b.l - a.r, s.gap, 0.5)) {
    out.push(`gap ${b.l - a.r} px, not ${s.gap}`);
  }
  return out;
}

/** Point 3. */
export async function checkSplitSymmetry(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "split-symmetry",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/misc.css",
      ),
    );
  await withHune(bin, {}, async (m) => {
    const made = await run<boolean>(
      m,
      `return (async () => {
         const a = gBrowser.addTrustedTab("data:text/html,<title>A</title>A");
         const b = gBrowser.addTrustedTab("data:text/html,<title>B</title>B");
         await new Promise((r) => setTimeout(r, 1200));
         gBrowser.addTabSplitView([a, b]);
         gBrowser.selectedTab = a;
         await new Promise((r) => setTimeout(r, 1500));
         return !!gBrowser.activeSplitView;
       })();`,
    );
    if (!made) {
      bad("no split view could be made", made);
      return;
    }
    for (const state of ["off", "icons", "sidebar", "all"] as Compact[]) {
      await compact(m, state);
      const s = await run<Split>(m, SPLIT);
      d[state] = s;
      const faults = splitFaults(s);
      if (state === "all") {
        for (
          const [side, v] of Object.entries({
            top: s.card.t,
            bottom: s.win.h - s.card.b,
          })
        ) {
          if (!near(v, s.gap)) {
            faults.push(`card ${side} ${v} px from the window, not ${s.gap}`);
          }
        }
      }
      if (faults.length) {
        bad(`compact ${state}: the split panes are not symmetric cards`, {
          faults,
          card: s.card,
          panes: s.panes,
        });
      }
      await shot(m, `split-${state}`);
    }
    await compact(m, "off");
  });
}

/** The split's panes and tools that are drawn, and the split's state. */
const SPLIT_FS = `
  const panels = document.getElementById("tabbrowser-tabpanels");
  const shown = (el) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && getComputedStyle(el).display !== "none";
  };
  const panes = [...panels.querySelectorAll(":scope > .split-view-panel")].filter(shown);
  return {
    fullScreen: window.fullScreen,
    split: !!gBrowser.activeSplitView,
    tabs: gBrowser.activeSplitView?.tabs.length ?? 0,
    win: { w: window.innerWidth, h: window.innerHeight },
    card: { w: Math.round(document.getElementById("tabbrowser-tabbox").getBoundingClientRect().width) },
    page: Math.round(gBrowser.selectedBrowser.getBoundingClientRect().width),
    panes: panes.map((p) => { const b = p.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), active: p.hasAttribute("hune-active") }; }),
    tools: [...panels.querySelectorAll(".hune-pane-tools, [class*='drag-grip'], [class*='split-handle'], [class*='grid-handle'], .split-view-splitter, splitter")].filter(shown).length,
  };`;

interface SplitFs {
  fullScreen: boolean;
  split: boolean;
  tabs: number;
  win: { w: number; h: number };
  card: { w: number };
  page: number;
  panes: { w: number; h: number; active: boolean }[];
  tools: number;
}

/**
 * #185: in full screen the selected pane alone, the split kept; "Fill the
 * split" dissolves the split into two plain tabs.
 */
export async function checkSplitFullscreen(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "split-fullscreen",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/misc.css",
      ),
    );
  for (const theme of ["day", "night"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async (m) => {
      const made = await run<boolean>(
        m,
        `return (async () => {
           const a = gBrowser.addTrustedTab("data:text/html,<title>A</title>A");
           const b = gBrowser.addTrustedTab("data:text/html,<title>B</title>B");
           await new Promise((r) => setTimeout(r, 1200));
           gBrowser.addTabSplitView([a, b]);
           gBrowser.selectedTab = b;
           await new Promise((r) => setTimeout(r, 1500));
           return !!gBrowser.activeSplitView;
         })();`,
      );
      if (!made) {
        bad(`${theme}: no split view could be made`, made);
        return;
      }
      const before = await run<SplitFs>(m, SPLIT_FS);
      d[`${theme}Before`] = before;
      if (before.panes.length !== 2) {
        bad(`${theme}: the split shows two panes`, before);
      }
      await shot(m, `split-${theme}-normal`);
      for (const full of [true, false, true]) {
        await run(m, `window.fullScreen = ${full}; return true;`);
        await sleep(2500);
        const s = await run<SplitFs>(m, SPLIT_FS);
        d[`${theme}${full ? "Fullscreen" : "Back"}`] = s;
        if (!s.split || s.tabs !== 2) {
          bad(`${theme}, full screen ${full}: the split is no longer there`, s);
        }
        if (full) {
          const p = s.panes;
          if (p.length !== 1 || !p[0].active || p[0].w < s.card.w - 2) {
            bad(
              `${theme}, full screen: the selected pane alone fills the page card`,
              s,
            );
          }
          if (s.tools) {
            bad(
              `${theme}, full screen: split tools or dividers still drawn`,
              s,
            );
          }
          await shot(m, `split-${theme}-fullscreen`);
        } else if (s.panes.length !== 2 || !s.tools) {
          bad(
            `${theme}, leaving full screen: the split's panes and tools are back`,
            s,
          );
        }
      }
      await run(m, `window.fullScreen = false; return true;`);
      // "Fill the split" leaves the split: the two tabs are plain tabs again,
      // side by side, and the selected one fills the page card (also in
      // full screen), never a blank card or a pane out of reach.
      const tabsOf = `
        const [a, b] = window.__huneTabs;
        const all = [...gBrowser.tabs];
        return {
          split: !!gBrowser.activeSplitView,
          panels: document.querySelectorAll("#tabbrowser-tabpanels > .split-view-panel").length,
          adjacent: Math.abs(all.indexOf(a) - all.indexOf(b)) === 1,
          sameGroup: (a.group?.id ?? "") === (b.group?.id ?? ""),
          open: !a.closing && !b.closing && gBrowser.tabs.includes(a) && gBrowser.tabs.includes(b),
          selectedIsA: gBrowser.selectedTab === a,
        };`;
      await run(
        m,
        `return (async () => {
           const panels = document.getElementById("tabbrowser-tabpanels");
           window.__huneTabs = [...gBrowser.activeSplitView.tabs];
           gBrowser.selectedTab = window.__huneTabs[0];
           await new Promise((r) => setTimeout(r, 600));
           panels.querySelector(":scope > .split-view-panel[hune-active] .hune-pane-fill").click();
           await new Promise((r) => setTimeout(r, 1200));
           return true;
         })();`,
      );
      const after = await run<
        {
          split: boolean;
          panels: number;
          adjacent: boolean;
          sameGroup: boolean;
          open: boolean;
          selectedIsA: boolean;
        }
      >(m, tabsOf);
      d[`${theme}FillTabs`] = after;
      if (
        after.split || after.panels > 0 || !after.open ||
        !after.adjacent || !after.sameGroup || !after.selectedIsA
      ) {
        bad(
          `${theme}, Fill the split: the two tabs are plain tabs again, next to each other, the filled one selected`,
          after,
        );
      }
      const filled = await run<SplitFs>(m, SPLIT_FS);
      d[`${theme}Filled`] = filled;
      const fillsCard = (s: SplitFs) =>
        s.panes.length === 0 && s.page >= s.card.w - 2 && !s.tools;
      if (filled.split || !fillsCard(filled)) {
        bad(`${theme}, after Fill: the tab alone fills the page card`, filled);
      }
      await shot(m, `split-${theme}-fill`);
      await run(m, `window.fullScreen = true; return true;`);
      await sleep(2500);
      const ff = await run<SplitFs>(m, SPLIT_FS);
      d[`${theme}FilledFullscreen`] = ff;
      if (ff.split || !fillsCard(ff)) {
        bad(
          `${theme}, full screen after Fill: the tab alone fills the page card`,
          ff,
        );
      }
      await shot(m, `split-${theme}-fill-fullscreen`);
      await run(m, `window.fullScreen = false; return true;`);
    });
  }
}

/**
 * X1: the reorder grip of each split pane sat at the top centre, over the
 * page's text. Two panes side by side: every grip lies in the gap between
 * them (inside none of the panes), the gap being the one fix-v1 sized.
 */
export async function checkSplitHandles(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "split-handles",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/misc.css",
      ),
    );
  await withHune(bin, {}, async (m) => {
    const made = await run<boolean>(
      m,
      `return (async () => {
         const a = gBrowser.addTrustedTab("data:text/html,<title>A</title>A");
         const b = gBrowser.addTrustedTab("data:text/html,<title>B</title>B");
         await new Promise((r) => setTimeout(r, 1200));
         gBrowser.addTabSplitView([a, b]);
         gBrowser.selectedTab = a;
         await new Promise((r) => setTimeout(r, 1500));
         return !!gBrowser.activeSplitView;
       })();`,
    );
    if (!made) {
      bad("no split view could be made", made);
      return;
    }
    const r = await run<{
      panes: Box[];
      grips: Box[];
      gap: number;
    }>(
      m,
      `const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
       const tp = document.getElementById("tabbrowser-tabpanels");
       const panes = [...tp.querySelectorAll(":scope > .split-view-panel")].filter((p) => p.getBoundingClientRect().width > 0);
       const grips = [...tp.querySelectorAll(".floorp-pane-drag-grip")].filter((g) => g.getBoundingClientRect().width > 0);
       return { panes: panes.map(box), grips: grips.map(box),
         gap: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hune-gap")) || 6 };`,
    );
    d.handles = r;
    if (r.panes.length !== 2 || r.grips.length !== 2) {
      bad("expected two panes with one grip each", r);
      return;
    }
    const [a, b] = r.panes.sort((x, y) => x.l - y.l);
    for (const g of r.grips) {
      if (g.l < a.r - 0.5 || g.r > b.l + 0.5) {
        bad("a pane's reorder grip is not in the gap between the panes", {
          grip: g,
          left: a,
          right: b,
        });
      }
    }
    await shot(m, "split-handles");
  });
}

const FOLDER = `
  const corners = (el) => { const s = getComputedStyle(el); return [s.borderStartStartRadius, s.borderStartEndRadius, s.borderEndEndRadius, s.borderEndStartRadius].map((v) => parseFloat(v) || 0); };
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const g = gBrowser.getAllTabGroups()[0];
  const head = g.querySelector(".tab-group-label-container");
  const tabs = [...g.querySelectorAll(":scope > .tabbrowser-tab")].filter((t) => t.getBoundingClientRect().height > 0);
  // Drawn pixels (RC13, B3): beside each pill, inside the band, and past it.
  const read = (x, y) => {
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d");
    ctx.drawWindow(window, Math.round(x), Math.round(y), 1, 1, "rgb(255,0,255)");
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  // On the pills' column: the room between two pills (in the band) against
  // the room above the folder's row (the sidebar).
  const tile = g.querySelector(".tab-group-label").getBoundingClientRect();
  const cx = tile.left + tile.width / 2;
  const above = read(cx, head.getBoundingClientRect().top - 2);
  const beside = [{ band: read(cx, head.getBoundingClientRect().bottom - 2), out: above }]
    .concat(tabs.map((t) => ({ band: read(cx, t.getBoundingClientRect().top + 1), out: above })));
  return {
    beside,
    control: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--r-control")),
    head: { ...r(head), radii: corners(head), bg: getComputedStyle(head).backgroundColor },
    tile: r(g.querySelector(".tab-group-label")),
    tabs: tabs.map((t) => ({ ...r(t), radii: corners(t), pill: r(t.querySelector(".tab-background")), content: r(t.querySelector(".tab-content")), selected: t.selected,
      bg: getComputedStyle(t).backgroundColor, guide: getComputedStyle(t.querySelector(".tab-stack"), "::after").content })),
  };`;

interface Folder {
  control: number;
  /**
   * Pixels on the pills' column (B3): under the tile, then above each tab's
   * pill, each with the sidebar's pixel above the folder.
   */
  beside?: { band: number[]; out: number[] }[];
  head: Box & { radii: number[]; bg: string };
  tile: Box;
  tabs: (Box & {
    radii: number[];
    pill: Box;
    /** The row's icon and words (RC15: the step in is theirs, F2a). */
    content?: Box;
    selected: boolean;
    bg: string;
    guide: string;
  })[];
}

/** Whether a computed colour paints nothing. */
const clear = (c: string) => c === "transparent" || /, 0\)$/.test(c);

/**
 * RC11 (C1): an open folder in the full sidebar is a header row and its
 * tabs a light step in, no guide down the side. RC14 (U2): the folder is
 * one plate under its row and its tabs, drawn as a background image (the
 * pixels are checked by folder-plate, hune/qa-rc14.ts); no other fill.
 */
export function folderFaults(x: Folder, hovered = false): string[] {
  const out: string[] = [];
  if (!hovered && !clear(x.head.bg)) {
    out.push(`the open folder's header has a fill ${x.head.bg}`);
  }
  const steps = new Set<number>();
  for (const t of x.tabs) {
    if (!clear(t.bg)) out.push(`a folder's row has a fill ${t.bg}`);
    if (t.guide && t.guide !== "none" && t.guide !== "normal") {
      out.push(`a folder's row has a guide (${t.guide})`);
    }
    // RC15 (F2a): the pill spans the plate like a loose tab's; the step in
    // is the icon's and the words'.
    steps.add(Math.round((t.content ?? t.pill).l - x.head.l));
  }
  const [step] = steps;
  if (steps.size > 1 || !(step >= 4 && step <= 20)) {
    out.push(`the folder's tabs sit ${[...steps]} px in, not one light step`);
  }
  return [...new Set(out)];
}

/** The tile of a folder against a tab's pill, both in icons only (D1). */
export function tileFaults(tile: Box, pill: Box | null | undefined): string[] {
  const tw = tile.r - tile.l, th = tile.b - tile.t;
  if (!pill) return th < 24 ? [`the folder's tile is ${tw} x ${th} px`] : [];
  const pw = pill.r - pill.l, ph = pill.b - pill.t;
  return near(tw, pw) && near(th, ph)
    ? []
    : [`the folder's tile is ${tw} x ${th} px, a tab's pill ${pw} x ${ph} px`];
}

/**
 * Icons only: the open folder's tile over its tabs' pills (RC11, C2), the
 * folder's colour running on under them as one band (RC13, B3): the tile's
 * row tinted, and beside every pill a pixel of the band that differs from
 * the sidebar past it; rows that meet with no gap.
 */
export function bandFaults(x: Folder): string[] {
  // RC10 (D1, Thomas): the tile is a tab's pill.
  const out = tileFaults(x.tile, x.tabs[0]?.pill);
  const apart = (p?: { band: number[]; out: number[] }) =>
    p ? p.band.reduce((s, v, k) => s + Math.abs(v - p.out[k]), 0) : 0;
  if (apart(x.beside?.[0]) < 6) {
    out.push("the open tile has no band under it");
  }
  let below = x.head.b;
  for (const [i, t] of x.tabs.entries()) {
    if (!near((t.pill.l + t.pill.r) / 2, (x.tile.l + x.tile.r) / 2)) {
      out.push(
        `a pill ${t.pill.l}-${t.pill.r} is off the tile's column ${x.tile.l}-${x.tile.r}`,
      );
      break;
    }
    if (!near(t.t, below)) {
      out.push(`the band breaks above tab ${i} (${below} to ${t.t})`);
      break;
    }
    below = t.b;
    const px = x.beside?.[i + 1];
    if (apart(px) < 6) {
      out.push(
        `no band above tab ${i}'s pill (${px?.band} against ${px?.out})`,
      );
      break;
    }
  }
  return out;
}

/** Point 1. */
export async function checkFolderCorners(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-corners",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/folders.css",
      ),
    );
  for (const theme of ["day", "night"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async (m) => {
      await run(
        m,
        `return (async () => {
           const tabs = ["A", "B", "C", "D"].map((x) => gBrowser.addTrustedTab("data:text/html,<title>Page " + x + "</title>" + x));
           await new Promise((r) => setTimeout(r, 1200));
           gBrowser.addTabGroup(tabs.slice(1), { label: "Work", insertBefore: tabs[1] });
           await new Promise((r) => setTimeout(r, 800));
           gBrowser.selectedTab = tabs[2];
           return true;
         })();`,
      );
      await compact(m, "off");
      const open = await run<Folder>(m, FOLDER);
      d[`${theme} open`] = open;
      let faults = folderFaults(open);
      await run(
        m,
        `InspectorUtils.addPseudoClassLock(gBrowser.getAllTabGroups()[0].querySelector(".tab-group-label-container"), ":hover"); return true;`,
      );
      await sleep(300);
      const hover = await run<Folder>(m, FOLDER);
      d[`${theme} header hovered`] = hover;
      faults = faults.concat(folderFaults(hover, true));
      await shot(m, `folder-${theme}-hover`);
      await run(
        m,
        `InspectorUtils.clearPseudoClassLocks(gBrowser.getAllTabGroups()[0].querySelector(".tab-group-label-container")); return true;`,
      );
      if (faults.length) bad(`${theme}: an open folder's corners`, faults);
      await compact(m, "icons");
      const band = await run<Folder>(m, FOLDER);
      d[`${theme} icons only`] = band;
      const bandBad = bandFaults(band);
      if (bandBad.length) {
        bad(`${theme}, icons only: an open folder's tile and band`, bandBad);
      }
      await shot(m, `folder-${theme}-icons`);
      // RC10 (D1): folded, the tile is the size of a loose tab's pill.
      const folded = await run<{ tile: Box; pill: Box | null }>(
        m,
        `return (async () => {
           const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
           const g = gBrowser.getAllTabGroups()[0];
           g.collapsed = true;
           await new Promise((ok) => setTimeout(ok, 800));
           const loose = gBrowser.tabs.find((t) => !t.group && !t.pinned && !t.hidden);
           const out = { tile: r(g.querySelector(".tab-group-label")),
             pill: loose ? r(loose.querySelector(".tab-background")) : null };
           g.collapsed = false;
           return out;
         })();`,
      );
      d[`${theme} icons only, folded`] = folded;
      const foldedBad = tileFaults(folded.tile, folded.pill);
      if (!folded.pill) foldedBad.push("no loose tab to compare with");
      if (foldedBad.length) {
        bad(`${theme}, icons only: a folded folder's tile`, foldedBad);
      }
      await compact(m, "off");
    });
  }
}
