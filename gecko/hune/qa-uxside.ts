// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the UX pass on the sidebar Thomas accepted on
// 2026-12-22 (pages 08, 10, 11 and 03 of the UX review).
//   sidebar-ux-icons     icons only, day: a title "(3) ..." gives a badge at the
//                favicon's bottom right, where a never-sleep dot gives way
//                (not on the tab in front); a
//                folded folder shows its count at the bottom right of its
//                tile, inside the column, an open one none; the close chip
//                answers 4 px above its disc; the "never sleep"
//                dot is the deeper sunset; the space's mark reads 3:1 on its
//                tinted frame; a sleeping tab's title (full list) is at .8.
//   sidebar-ux-contrast  day: the small grey text, the focus ring of the window and
//                of Ctrl+Tab are the deeper colours; Ctrl+Tab's chosen tile
//                stands 1.4:1 off its panel with its name in bold; a folder's
//                row deepens its own tint on hover; "New tab" shows its
//                shortcut on hover without moving.
//   sidebar-ux-targets   every visible button of the top bar and the sidebar (full
//                and icons only, a tab hovered) under 24 x 24 px is listed;
//                a small one not in TARGET_BUDGET fails (WCAG 2.5.8).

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
  "hune.theme.mode": "day",
};

// ------------------------------------------------------------ colours

/** [r, g, b, a] of a computed colour: rgb(), rgba() or color(srgb ...). */
export function parseColor(text: string): number[] | null {
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text.trim());
  if (rgb) {
    const v = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
  }
  const srgb = /^color\(srgb\s+([^)]+)\)$/.exec(text.trim());
  if (srgb) {
    const v = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return [v[0] * 255, v[1] * 255, v[2] * 255, v.length > 3 ? v[3] : 1];
  }
  return null;
}

function luminance([r, g, b]: number[]): number {
  const c = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}

/** WCAG contrast of two opaque colours. */
export function contrast(a: number[], b: number[]): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const same = (a: number[] | null, hex: string) => {
  if (!a) return false;
  const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return want.every((v, i) => Math.abs(v - a[i]) <= 1.5);
};

// ------------------------------------------------------------ ux-icons

type Box = { l: number; t: number; r: number; b: number };

export interface IconsRead {
  expanded: boolean;
  unread: { content: string; right: string; bottom: string } | null;
  unreadFront: string;
  /** A never-sleep tab with a count: its badge, and whether its dot shows. */
  keptUnread: { content: string; dot: boolean };
  /** The count, its folder's tile, and the folder's row (its band). */
  folded: { shown: boolean; text: string; box: Box; tile: Box; column: Box };
  openCount: boolean;
  chipHit: boolean;
  neverSleep: string;
  mark: { color: string; frame: string; tinted: string | null };
  asleepLabel: number;
}

/** The deeper sunset of the focus rings (tokens.css --focus, day). */
export const FOCUS_DAY = "#B8561F";
/** The day's small grey text (frame.css --hune-muted). */
export const MUTED_DAY = "#6A5B4B";

export function iconsFaults(x: IconsRead): string[] {
  const out: string[] = [];
  if (x.expanded) return ["the sidebar is not icons only"];
  if (!x.unread || x.unread.content !== '"3"') {
    out.push(`a "(3) Mail" tab shows no unread badge (${x.unread?.content})`);
  } else if (x.unread.right !== "-6px" || x.unread.bottom !== "-6px") {
    out.push(
      `the unread badge is not at the favicon's bottom right (right ${x.unread.right}, bottom ${x.unread.bottom})`,
    );
  }
  if (x.keptUnread.content !== '"2"') {
    out.push(
      `a never-sleep tab's count is not shown (${x.keptUnread.content})`,
    );
  }
  if (x.keptUnread.dot) {
    out.push("a never-sleep tab's dot stays under its count");
  }
  if (x.unreadFront !== "none" && x.unreadFront !== "normal") {
    out.push(`the tab in front shows an unread badge (${x.unreadFront})`);
  }
  const f = x.folded;
  if (!f.shown || f.text !== "4") {
    out.push(`a folded folder of 4 tabs shows no count (${f.text})`);
  } else {
    const midX = (f.tile.l + f.tile.r) / 2, midY = (f.tile.t + f.tile.b) / 2;
    if (f.box.l < midX || f.box.t < midY) {
      out.push("the folder's count is not at its tile's bottom right");
    }
    if (f.box.r > f.tile.r + 0.5 || f.box.l < f.column.l - 0.5) {
      out.push(
        "the folder's count runs past its tile, where the column cuts it",
      );
    }
  }
  if (x.openCount) out.push("an open folder shows a count");
  if (!x.chipHit) {
    out.push("the close chip does not answer 4 px above its disc");
  }
  if (!x.neverSleep.includes("rgb(184, 86, 31)")) {
    out.push(`the "never sleep" dot is not ${FOCUS_DAY} (${x.neverSleep})`);
  }
  const mc = parseColor(x.mark.color), fr = parseColor(x.mark.frame);
  if (x.mark.tinted !== "ochre") out.push("the ochre space did not tint");
  else if (!mc || !fr || contrast(mc, fr) < 3) {
    out.push(
      `the space mark reads ${
        mc && fr ? contrast(mc, fr).toFixed(2) : "?"
      }:1 on its frame, under 3`,
    );
  }
  if (Math.abs(x.asleepLabel - 0.8) > 0.01) {
    out.push(`a sleeping tab's title is at ${x.asleepLabel}, not .8`);
  }
  return out;
}

const SETUP_ICONS = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const st = SidebarController.getUIState();
    if (!st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: true });
    const page = (t) => "data:text/html,<title>" + encodeURIComponent(t) + "</title>" + encodeURIComponent(t);
    const mail = gBrowser.addTrustedTab(page("(3) Mail"));
    const sleeper = gBrowser.addTrustedTab(page("Asleep"));
    const awake = gBrowser.addTrustedTab(page("Kept"));
    const keptMail = gBrowser.addTrustedTab(page("(2) Chat"));
    const fold = [1, 2, 3, 4].map((i) => gBrowser.addTrustedTab(page("Folded " + i), { inBackground: true }));
    const open = [1, 2].map((i) => gBrowser.addTrustedTab(page("Open " + i), { inBackground: true }));
    const front = gBrowser.addTrustedTab("about:blank");
    await wait(1500);
    gBrowser.selectedTab = front;
    await wait(400);
    try { await gBrowser.explicitUnloadTabs([sleeper]); } catch (e) {}
    if (!sleeper.hasAttribute("pending")) gBrowser.discardBrowser(sleeper, true);
    awake.setAttribute("hune-never-sleep", "true");
    keptMail.setAttribute("hune-never-sleep", "true");
    const folded = gBrowser.addTabGroup(fold, { label: "Folded", insertBefore: fold[0] });
    const opened = gBrowser.addTabGroup(open, { label: "Open", insertBefore: open[0] });
    await wait(800);
    folded.collapsed = true;
    const id = window.workspacesFuncs?.getSelectedWorkspaceID?.();
    if (id) Services.prefs.setStringPref("hune.spaces.looks", JSON.stringify({ [id]: { icon: "gust", color: "ochre", purpose: "other" } }));
    window.__ux = { mail, sleeper, awake, keptMail, front, folded, opened };
    await wait(1200);
    return true;
  })();`;

const READ_ICONS = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const x = window.__ux;
    const asleepLabel = Number(getComputedStyle(x.sleeper.querySelector(".tab-label")).opacity);
    document.getElementById("hune-layout-compact-icons")?.doCommand();
    await wait(1500);
    const lock = (el, on) => on ? InspectorUtils.addPseudoClassLock(el, ":hover") : InspectorUtils.removePseudoClassLock(el, ":hover");
    const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const pseudo = (tab, which) => getComputedStyle(tab.querySelector(".tab-icon-stack"), which);
    const u = pseudo(x.mail, "::before");
    const unread = { content: u.content, right: u.right, bottom: u.bottom };
    const kd = pseudo(x.keptMail, "::after");
    const keptUnread = { content: pseudo(x.keptMail, "::before").content, dot: kd.display !== "none" && kd.content !== "none" };
    const fs = x.front.querySelector(".tab-icon-stack");
    x.front.setAttribute("hune-unread", "3");
    x.front.style.setProperty("--hune-unread", '"3"');
    const unreadFront = getComputedStyle(fs, "::before").content;
    x.front.removeAttribute("hune-unread");
    x.front.style.removeProperty("--hune-unread");
    const count = x.folded.querySelector(".hune-folder-count");
    const tile = x.folded.querySelector(".tab-group-label");
    const column = document.getElementById("tabbrowser-tabs");
    const folded = { shown: !!count && getComputedStyle(count).display !== "none", text: count?.textContent ?? "",
      box: count ? box(count) : null, tile: box(tile), column: box(x.folded.querySelector(".tab-group-label-container")) };
    const oc = x.opened.querySelector(".hune-folder-count");
    const openCount = !!oc && getComputedStyle(oc).display !== "none";
    lock(x.mail, true);
    await wait(400);
    // The drawn disc: the button's box less its transparent border and ring.
    const cb = x.mail.querySelector(".tab-close-button");
    const r = cb.getBoundingClientRect(), cs = getComputedStyle(cb);
    const dl = r.left + parseFloat(cs.borderLeftWidth) + 1, dt = r.top + parseFloat(cs.borderTopWidth) + 1;
    const mid = dt + 6.5, cx = dl + 6.5;
    const isClose = (px, py) => !!document.elementFromPoint(px, py)?.closest?.(".tab-close-button");
    // 4 px above the disc's middle (the tab's box cuts the side before it).
    const chipHit = isClose(cx, dt - 4) && isClose(dl - 1, mid);
    lock(x.mail, false);
    const neverSleep = pseudo(x.awake, "::after").backgroundImage;
    const mark = document.querySelector("#hune-spaces .hune-spaces-mark");
    const probe = document.createElement("div");
    probe.style.background = "var(--hune-frame)";
    document.documentElement.append(probe);
    const frame = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { hover: matchMedia("(hover: hover)").matches, expanded: column.hasAttribute("expanded"), unread, unreadFront, keptUnread, folded, openCount, chipHit, neverSleep,
      mark: { color: mark ? getComputedStyle(mark).color : "", frame, tinted: document.documentElement.getAttribute("hune-space-tinted") },
      asleepLabel };
  })();`;

export async function checkUxIcons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s: Session = await start(bin, { prefs: QUIET });
  try {
    const m: M = s.m;
    await m.setContext("chrome");
    await sleep(3000);
    await m.executeScript(SETUP_ICONS, []);
    const x = await m.executeScript(READ_ICONS, []) as IconsRead;
    d.read = x;
    await shot(m, "ux-icons-day");
    const faults = iconsFaults(x);
    if (faults.length) {
      f.push(
        finding(
          "sidebar-ux-icons",
          faults.join("; "),
          JSON.stringify(x).slice(0, 4000),
          "visible bug",
          "hune/chrome/theme/folders.css",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------ ux-contrast

export interface ContrastRead {
  muted: string;
  ring: string;
  ctrlTab: {
    error?: string;
    ring: string;
    tile: string;
    panel: string;
    weight: number;
  };
  folder: { rest: string; hover: string; hoverColor: string };
  newTab: { rest: string; hover: string; content: string; moved: boolean };
}

export function contrastFaults(x: ContrastRead): string[] {
  const out: string[] = [];
  if (!same(parseColor(x.muted), MUTED_DAY)) {
    out.push(`the small grey text is ${x.muted}, not ${MUTED_DAY}`);
  }
  if (!same(parseColor(x.ring), FOCUS_DAY)) {
    out.push(`the window's focus ring is ${x.ring}, not ${FOCUS_DAY}`);
  }
  const c = x.ctrlTab;
  if (c.error) out.push(`Ctrl+Tab: ${c.error}`);
  else {
    if (!same(parseColor(c.ring), FOCUS_DAY)) {
      out.push(`Ctrl+Tab's focus ring is ${c.ring}, not ${FOCUS_DAY}`);
    }
    const t = parseColor(c.tile), p = parseColor(c.panel);
    if (!t || !p || contrast(t, p) < 1.4) {
      out.push(
        `Ctrl+Tab's chosen tile is ${
          t && p ? contrast(t, p).toFixed(2) : "?"
        }:1 off its panel, under 1.4`,
      );
    }
    if (c.weight < 700) {
      out.push(`Ctrl+Tab's chosen name is weight ${c.weight}, not bold`);
    }
  }
  if (x.folder.hover === x.folder.rest) {
    out.push("a folder's row keeps its tint on hover");
  }
  const hc = parseColor(x.folder.hoverColor);
  if (hc && hc[3] > 0) {
    out.push(
      `a folder's row lays a grey wash on hover (${x.folder.hoverColor})`,
    );
  }
  if (x.newTab.content !== '"Ctrl+T"') {
    out.push(`"New tab" shows no shortcut on hover (${x.newTab.content})`);
  } else if (x.newTab.rest !== "0" || x.newTab.hover !== "1") {
    out.push(
      `"New tab"'s shortcut is at ${x.newTab.rest} at rest, ${x.newTab.hover} on hover`,
    );
  }
  if (x.newTab.moved) out.push(`"New tab"'s row moves on hover`);
  return out;
}

const READ_CONTRAST = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const st = SidebarController.getUIState();
    if (!st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: true });
    const probe = (css) => { const p = document.createElement("div"); p.style.color = css; document.documentElement.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
    const muted = probe("var(--hune-muted)");
    const ring = probe("var(--focus-outline-color)");
    const lock = (el, on) => on ? InspectorUtils.addPseudoClassLock(el, ":hover") : InspectorUtils.removePseudoClassLock(el, ":hover");
    const page = (t) => "data:text/html,<title>" + t + "</title>" + t;
    const tabs = [1, 2, 3, 4].map((i) => gBrowser.addTrustedTab(page("Tab " + i), { inBackground: true }));
    await wait(1500);
    const g = gBrowser.addTabGroup(tabs.slice(0, 2), { label: "Work", insertBefore: tabs[0] });
    await wait(800);
    const row = g.querySelector(".tab-group-label-container");
    const rest = getComputedStyle(row).backgroundImage;
    lock(row, true);
    const folder = { rest, hover: getComputedStyle(row).backgroundImage, hoverColor: getComputedStyle(row).backgroundColor };
    lock(row, false);
    const nt = document.getElementById("vertical-tabs-newtab-button");
    const b0 = nt.getBoundingClientRect();
    const restOp = getComputedStyle(nt, "::after").opacity;
    lock(nt, true);
    await wait(400);
    const a = getComputedStyle(nt, "::after");
    const b1 = nt.getBoundingClientRect();
    const newTab = { rest: restOp, hover: a.opacity, content: a.content,
      moved: Math.abs(b0.width - b1.width) > 0.5 || Math.abs(b0.left - b1.left) > 0.5 };
    lock(nt, false);
    for (const t of tabs) { gBrowser.selectedTab = t; await wait(250); }
    let ctrl = { error: "not open", ring: "", tile: "", panel: "", weight: 0 };
    try {
      ctrlTab.readPref();
      ctrlTab.open();
      const panel = document.getElementById("ctrlTab-panel");
      for (let i = 0; i < 40 && panel.state !== "open"; i++) await wait(100);
      await wait(500);
      const sel = document.activeElement?.closest?.(".ctrlTab-preview");
      if (panel.state === "open" && sel) {
        const pp = document.createElement("div");
        pp.style.color = "var(--focus-outline-color)";
        panel.append(pp);
        const panelRing = getComputedStyle(pp).color;
        pp.remove();
        const content = panel.shadowRoot?.querySelector("[part~='content']");
        ctrl = { ring: panelRing, tile: getComputedStyle(sel.querySelector(".ctrlTab-preview-inner")).backgroundColor,
          panel: getComputedStyle(content ?? panel).backgroundColor,
          weight: Number(getComputedStyle(sel.querySelector(".ctrlTab-label")).fontWeight) };
      } else ctrl.error = "no chosen tile (" + panel.state + ")";
      ctrlTab.close();
    } catch (e) { ctrl.error = String(e); }
    return { muted, ring, ctrlTab: ctrl, folder, newTab };
  })();`;

export async function checkUxContrast(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s: Session = await start(bin, {
    prefs: { ...QUIET, "browser.ctrlTab.sortByRecentlyUsed": true },
  });
  try {
    const m: M = s.m;
    await m.setContext("chrome");
    await sleep(3000);
    const x = await m.executeScript(READ_CONTRAST, []) as ContrastRead;
    d.read = x;
    const faults = contrastFaults(x);
    if (faults.length) {
      f.push(
        finding(
          "sidebar-ux-contrast",
          faults.join("; "),
          JSON.stringify(x).slice(0, 4000),
          "visible bug",
          "hune/chrome/theme/frame.css",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------ ux-targets

export interface Target {
  key: string;
  w: number;
  h: number;
  where: string;
}

/**
 * The buttons known to be under 24 x 24 px, each with why it may stay so
 * (WCAG 2.5.8 allows a smaller target with room around it). A new one fails.
 */
export const TARGET_BUDGET: Record<string, string> = {
  // Measured on 2026-12-22 (headless, day, three spaces, a tab hovered).
  "image.tab-close-button":
    "22 x 22 in the full list (design rule 11: one box for a row's hover controls); icons only, a 13 px disc whose target reaches 15 x 18 (UX 08-4), the tab's box cutting the rest; a click there within --hune-close-delay selects the tab (closeguard.ts)",
  "button.hune-spaces-dot":
    "22 x 24: a row of up to nine dots beside the space's name; Ctrl+1 to 9 and the wheel reach the same spaces",
  "toolbarbutton.titlebar-button":
    "the window's own caption buttons, 46 px wide; a headless window draws them 16 px high",
};

/** The smallest a target may be on each side, in CSS px. */
export const TARGET_MIN = 24;

export function targetFaults(list: Target[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of list) {
    if (t.key in TARGET_BUDGET || seen.has(t.key)) continue;
    seen.add(t.key);
    out.push(`${t.key} is ${t.w} x ${t.h} px (${t.where})`);
  }
  return out;
}

const READ_TARGETS = `
  const [where] = arguments;
  const sel = "toolbarbutton, button, .tab-close-button, [role='button'], .hune-spaces-dot, .hune-spaces-add";
  const roots = ["navigator-toolbox", "sidebar-container", "vertical-tabs"].map((id) => document.getElementById(id)).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const root of roots) {
    for (const el of root.querySelectorAll(sel)) {
      if (seen.has(el)) continue;
      seen.add(el);
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== "visible" || Number(s.opacity) === 0) continue;
      if (el.closest("[hidden], [collapsed='true']")) continue;
      const w = Math.round(b.width * 2) / 2, h = Math.round(b.height * 2) / 2;
      if (w >= ${TARGET_MIN} && h >= ${TARGET_MIN}) continue;
      const cls = [...el.classList].filter((c) => !/^(subviewbutton|toolbarbutton-1|chromeclass)/.test(c))[0];
      out.push({ key: el.id ? "#" + el.id : el.localName + (cls ? "." + cls : ""), w, h, where });
    }
  }
  return out;`;

export async function checkUxTargets(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s: Session = await start(bin, { prefs: QUIET });
  try {
    const m: M = s.m;
    await m.setContext("chrome");
    await sleep(3000);
    await m.executeScript(
      `return (async () => {
         const st = SidebarController.getUIState();
         if (!st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: true });
         window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work", "Studies"]) }));
         window.__uxTab = gBrowser.addTrustedTab("data:text/html,<title>A</title>a", { inBackground: true });
         await new Promise((r) => setTimeout(r, 1500));
         return true;
       })();`,
      [],
    );
    const list: Target[] = [];
    for (const layout of ["off", "icons"]) {
      await m.executeScript(
        `return (async () => {
           document.getElementById("hune-layout-compact-" + arguments[0])?.doCommand();
           await new Promise((r) => setTimeout(r, 1500));
           InspectorUtils.addPseudoClassLock(window.__uxTab, ":hover");
           await new Promise((r) => setTimeout(r, 400));
           return true;
         })();`,
        [layout],
      );
      list.push(
        ...await m.executeScript(READ_TARGETS, [
          layout === "off" ? "full sidebar" : "icons only",
        ]) as Target[],
      );
      await m.executeScript(
        `InspectorUtils.removePseudoClassLock(window.__uxTab, ":hover"); return true;`,
        [],
      );
    }
    d.small = list;
    const faults = targetFaults(list);
    if (faults.length) {
      f.push(
        finding(
          "sidebar-ux-targets",
          `buttons under ${TARGET_MIN} x ${TARGET_MIN} px not in TARGET_BUDGET: ${
            faults.join("; ")
          }`,
          JSON.stringify(list).slice(0, 4000),
          "cosmetic",
          "hune/qa-uxside.ts",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}
