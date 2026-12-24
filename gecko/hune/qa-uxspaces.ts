// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the spaces and the compact peek of the UX pass
// Thomas accepted on 2026-12-22 (pages 03, 04 and 10 of the UX review).
//   sidebar-ux-spaces  icons only, three spaces: a change of space (Ctrl+N
//                      or the wheel over the space bar) shows the space's
//                      name and place at the page card's bottom left, on
//                      the page, for a moment, then it goes; the wheel
//                      moves one space per notch; the space menu starts
//                      with "New space…" and, in icons only, lists the
//                      spaces (current one checked, Ctrl+N); no stack of
//                      spaces for a dragged tab (Thomas dropped 10-4).
//   compact-ux-peek    compact mode, the sidebar hidden: a menu opened
//                      outside the sidebar does not keep the peek out;
//                      one opened from the sidebar does; Escape, a click on
//                      a tab (then leaving it) and a click in the page put
//                      it away at once; the keyboard's focus brings it and
//                      takes it away.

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

// ------------------------------------------------------------ spaces

type Box = { l: number; t: number; r: number; b: number };

export interface SpacesRead {
  error?: string;
  expanded: boolean;
  /** The name shown, and the page card it sits on. */
  flash: { shown: boolean; text: string; box: Box | null; card: Box | null };
  flashLater: boolean;
  wheel: { moved: number; flash: boolean };
  menu: {
    first: string;
    /** The menu's rows: "pick", "-" for a separator, else the item's id. */
    order: string[];
    picks: number;
    checked: number;
    keys: string[];
    picked: boolean;
    /** Spaces whose label no longer draws its text (a sheet's ::before). */
    erased: number;
    /** What could still pop over the open menu (#371). */
    tips: string[];
  };
  /** Whether a stack of spaces exists by the space bar (10-4, dropped). */
  stack: boolean;
}

export function spacesFaults(x: SpacesRead): string[] {
  if (x.error) return [x.error];
  const out: string[] = [];
  if (x.expanded) return ["the sidebar is not icons only"];
  const f = x.flash;
  if (!f.shown) out.push("a change of space shows no name on the page");
  else {
    if (!/Work/.test(f.text) || !/2/.test(f.text) || !/3/.test(f.text)) {
      out.push(`the name shown is "${f.text}", not Work, 2 of 3`);
    }
    const b = f.box, c = f.card;
    if (
      !b || !c || b.l < c.l || b.b > c.b || b.l - c.l > FLASH_NEAR_PX ||
      c.b - b.b > FLASH_NEAR_PX
    ) {
      out.push("the name is not at the page card's bottom left, on the page");
    }
  }
  if (x.flashLater) out.push("the name is still shown 1.8 s later");
  if (x.wheel.moved !== 1) {
    out.push(`one notch of the wheel moved ${x.wheel.moved} spaces, not 1`);
  }
  if (!x.wheel.flash) out.push("a change by the wheel shows no name");
  const m = x.menu;
  if (m.first !== "hune-spaces-new") {
    out.push(`the space menu starts with ${m.first}, not "New space…"`);
  }
  if (m.order.join() !== MENU_ORDER.join()) {
    out.push(`the space menu reads ${m.order.join(" ")}`);
  }
  if (m.picks !== 3) out.push(`the menu lists ${m.picks} spaces, not 3`);
  if (m.checked !== 1) out.push(`${m.checked} spaces are checked, not 1`);
  if (m.keys.join(",") !== "Ctrl+1,Ctrl+2,Ctrl+3") {
    out.push(`the spaces' keys are ${m.keys.join(",")}`);
  }
  if (!m.picked) out.push("a space picked in the menu is not opened");
  if (m.erased) {
    out.push(`${m.erased} spaces' names are not drawn in the menu`);
  }
  if (m.tips.length) {
    out.push(`a tooltip can cover the open menu: ${m.tips.join(", ")}`);
  }
  if (x.stack) out.push("a stack of spaces is drawn by the space bar");
  return out;
}

/**
 * The menu in icons only, with one snapshot (#371): the spaces, the actions,
 * the snapshots under them; a separator after the spaces and one between
 * "Edit space…" and "Save a snapshot", no other.
 */
export const MENU_ORDER = [
  "pick",
  "pick",
  "pick",
  "-",
  "hune-spaces-new",
  "hune-spaces-edit",
  "-",
  "hune-spaces-save",
  "hune-spaces-delete",
  "hune-spaces-snapshots",
  "item",
];

/** How far from the page card's bottom left corner the name may sit, in px. */
export const FLASH_NEAR_PX = 24;

const SETUP_SPACES = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work", "Studies"]) }));
    await wait(2000);
    document.getElementById("hune-layout-compact-icons")?.doCommand();
    await wait(1500);
    return true;
  })();`;

const READ_SPACES = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const f = window.workspacesFuncs;
    const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const shown = () => { const e = document.getElementById("hune-space-flash"); return !!e && !e.hidden && Number(getComputedStyle(e).opacity) > 0.5; };
    const expanded = document.getElementById("tabbrowser-tabs").hasAttribute("expanded");
    // Personal first; the setup leaves the first space selected.
    const start = f.getSelectedWorkspaceID();
    f.changeWorkspaceToNext();
    await wait(400);
    const second = f.getSelectedWorkspaceID();
    const el = document.getElementById("hune-space-flash");
    const flash = { shown: shown(), text: el?.textContent ?? "", box: box(el), card: box(document.getElementById("tabbrowser-tabbox")) };
    await wait(1800);
    const flashLater = shown();
    // One notch of a mouse wheel (3 lines), then a touchpad's small steps.
    const bar = document.getElementById("hune-spaces");
    const before = f.getSelectedWorkspaceID();
    bar.dispatchEvent(new WheelEvent("wheel", { deltaY: 3, deltaMode: 1, bubbles: true, cancelable: true }));
    for (let i = 0; i < 5; i++) bar.dispatchEvent(new WheelEvent("wheel", { deltaY: 4, deltaMode: 0, bubbles: true, cancelable: true }));
    await wait(300);
    const now = f.getSelectedWorkspaceID();
    const wheel = { moved: now === before ? 0 : (now === start ? 2 : 1), flash: shown() };
    await wait(1800);
    // The menu, by a right click on the mark, with one snapshot to list.
    Services.prefs.setStringPref("hune.spaces.snapshots", JSON.stringify({ [f.getSelectedWorkspaceID()]: [{ at: Date.now(), tabs: [{ url: "https://example.com/", title: "Example" }] }] }));
    const menu = document.getElementById("hune-spaces-menu");
    const opened = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
    const name = document.querySelector("#hune-spaces .hune-spaces-name");
    const nb = name.getBoundingClientRect();
    name.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: nb.left + 4, clientY: nb.top + 4, screenX: mozInnerScreenX + nb.left + 4, screenY: mozInnerScreenY + nb.top + 4 }));
    await Promise.race([opened, wait(3000)]);
    const items = [...menu.children];
    const order = items.filter((i) => !i.hidden).map((i) => i.localName === "menuseparator" ? "-" : i.classList.contains("hune-spaces-pick") ? "pick" : i.id || "item");
    const picks = items.filter((i) => i.classList.contains("hune-spaces-pick"));
    const firstOther = items.find((i) => i.localName === "menuitem" && !i.classList.contains("hune-spaces-pick"));
    const target = picks.find((p) => p.getAttribute("checked") !== "true");
    const wantId = target?.getAttribute("data-space");
    // Firefox draws the label's text in its ::before (content: attr(value)).
    const erased = picks.filter((p) => { const l = p.querySelector(".menu-text"); return !l || getComputedStyle(l, "::before").content === '""'; }).length;
    const tips = [name, document.querySelector("#hune-spaces .hune-spaces-add")].map((b) => b.getAttribute("title") ?? "").filter(Boolean);
    const dot = document.querySelector("#hune-spaces .hune-spaces-dot");
    dot.setAttribute("data-tip-shown", "");
    if (getComputedStyle(dot.querySelector(".hune-spaces-tip")).display !== "none") tips.push("a dot's name");
    dot.removeAttribute("data-tip-shown");
    target?.doCommand();
    menu.hidePopup();
    await wait(600);
    const m = { first: firstOther?.id ?? "", order, picks: picks.length,
      checked: picks.filter((p) => p.getAttribute("checked") === "true").length,
      keys: picks.map((p) => p.getAttribute("acceltext") ?? ""), picked: !!wantId && f.getSelectedWorkspaceID() === wantId, erased, tips };
    const stack = !!document.getElementById("hune-spaces-tray");
    return { expanded, flash, flashLater, wheel, menu: m, stack };
  })();`;

export async function checkUxSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s: Session = await start(bin, { prefs: QUIET });
  try {
    const m: M = s.m;
    await m.setContext("chrome");
    await sleep(3000);
    await m.executeScript(SETUP_SPACES, []);
    const x = await m.executeScript(READ_SPACES, []) as SpacesRead;
    d.read = x;
    await shot(m, "ux-spaces-day");
    const faults = spacesFaults(x);
    if (faults.length) {
      f.push(
        finding(
          "sidebar-ux-spaces",
          faults.join("; "),
          JSON.stringify(x).slice(0, 4000),
          "visible bug",
          "browser-features/chrome/common/hune-spaces/index.ts",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------ compact peek

export interface PeekRead {
  error?: string;
  peeked: boolean;
  outsideMenuKeeps: boolean;
  insideMenuKeeps: boolean;
  escape: boolean;
  tabClick: boolean;
  pageClick: boolean;
  focusIn: boolean;
  focusOut: boolean;
}

export function peekFaults(x: PeekRead): string[] {
  if (x.error) return [x.error];
  if (!x.peeked) return ["the edge does not bring the sidebar"];
  const out: string[] = [];
  if (x.outsideMenuKeeps) {
    out.push("a menu opened outside the sidebar keeps the peek out");
  }
  if (!x.insideMenuKeeps) {
    out.push("a menu opened from the sidebar does not keep it out");
  }
  if (!x.escape) out.push("Escape does not put the peek away");
  if (!x.tabClick) {
    out.push("after a click on a tab, leaving the sidebar waits 450 ms");
  }
  if (!x.pageClick) out.push("a click in the page does not put the peek away");
  if (!x.focusIn) {
    out.push("the keyboard's focus in the sidebar does not bring it");
  }
  if (!x.focusOut) {
    out.push("the focus leaving the sidebar does not take it away");
  }
  return out;
}

const READ_PEEK = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const root = document.documentElement;
    const st = SidebarController.getUIState();
    if (!st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: true });
    const tab = gBrowser.addTrustedTab("data:text/html,<title>Other</title>other", { inBackground: true });
    await wait(1000);
    document.getElementById("hune-layout-compact-sidebar")?.doCommand();
    await wait(1500);
    const zone = document.getElementById("hune-edge-side");
    const side = document.getElementById("sidebar-container");
    const peek = () => root.hasAttribute("hune-sidebar-peek");
    const bring = async () => {
      zone.dispatchEvent(new MouseEvent("mouseenter"));
      await wait(300);
      zone.dispatchEvent(new MouseEvent("mouseleave"));
      side.dispatchEvent(new MouseEvent("mouseenter"));
      await wait(100);
      return peek();
    };
    const leave = () => side.dispatchEvent(new MouseEvent("mouseleave"));
    const out = {};
    out.peeked = await bring();
    if (!out.peeked) return out;
    // A menu of its own, opened at a point: no anchor in the sidebar.
    const popup = document.createXULElement("menupopup");
    popup.id = "hune-qa-menu";
    const mi = document.createXULElement("menuitem");
    mi.setAttribute("label", "QA");
    popup.append(mi);
    document.getElementById("mainPopupSet").append(popup);
    let shown = new Promise((ok) => popup.addEventListener("popupshown", ok, { once: true }));
    popup.openPopupAtScreen(mozInnerScreenX + 400, mozInnerScreenY + 300, false);
    await Promise.race([shown, wait(2000)]);
    leave();
    await wait(800);
    out.outsideMenuKeeps = peek();
    popup.hidePopup();
    await wait(300);
    // The same menu opened from a tab of the sidebar.
    await bring();
    shown = new Promise((ok) => popup.addEventListener("popupshown", ok, { once: true }));
    popup.openPopup(gBrowser.selectedTab, "after_start");
    await Promise.race([shown, wait(2000)]);
    leave();
    await wait(800);
    out.insideMenuKeeps = peek();
    popup.hidePopup();
    popup.remove();
    await wait(800);
    // Escape.
    await bring();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
    await wait(60);
    out.escape = !peek();
    // A click on a tab, then the pointer leaves: at once, not 450 ms later.
    await bring();
    tab.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await wait(100);
    leave();
    await wait(100);
    out.tabClick = !peek();
    // A click in the page.
    await bring();
    leave();
    gBrowser.selectedBrowser.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    await wait(80);
    out.pageClick = !peek();
    await wait(600);
    // The keyboard: the focus on a tab, then back to the page.
    gBrowser.selectedTab.focus();
    await wait(150);
    out.focusIn = peek();
    gBrowser.selectedBrowser.focus();
    await wait(150);
    out.focusOut = !peek();
    document.getElementById("hune-layout-compact-off")?.doCommand();
    await wait(800);
    return out;
  })();`;

export async function checkUxPeek(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s: Session = await start(bin, { prefs: QUIET });
  try {
    const m: M = s.m;
    await m.setContext("chrome");
    await sleep(3000);
    const x = await m.executeScript(READ_PEEK, []) as PeekRead;
    d.read = x;
    const faults = peekFaults(x);
    if (faults.length) {
      f.push(
        finding(
          "compact-ux-peek",
          faults.join("; "),
          JSON.stringify(x).slice(0, 4000),
          "visible bug",
          "browser-features/chrome/common/hune-theme/peek.ts",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}
