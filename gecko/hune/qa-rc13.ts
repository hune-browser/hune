// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the sidebar, compact mode, folders and tabs after
// Thomas's hand test of RC12 (docs/prd-rc13.md, B).
//   labels-after-toggle  every way of switching the layout (the sidebar
//                      button, Ctrl+B, the layout menu), from the full
//                      sidebar, icons only and compact mode: within 500 ms
//                      the tab words, the "New tab" words and the favicons
//                      are drawn (opacity 1) and no motion attribute is left
//                      on the window (B1).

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
import { activate, realPointer } from "./qa-sidebar.ts";
import { decodePng, type Image } from "./visual-diff.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const THEME = "browser-features/chrome/common/hune-theme";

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

export async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc13-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

// ------------------------------------------------------------ B1 labels

/** One way of switching the layout. */
export type Toggle =
  | "button"
  | "ctrl-b"
  | "menu-off"
  | "menu-icons"
  | "menu-sidebar"
  | "menu-all";

/**
/**
 * Starts sampling every frame, for 500 ms from the moment the layout
 * changes (the sidebar folds or unfolds, compact mode goes on or off) or,
 * with `fromPeek`, from the moment the sidebar peeks. `window.__rc13Labels`
 * resolves to when the sidebar's words and icons were all drawn, and what
 * it held at the end. It gives up 4 s after SENT: before that the switch
 * was not asked yet (moving the real cursor starts a PowerShell first, which
 * a busy runner can hold for seconds).
 */
const WATCH = `
  const [fromPeek] = arguments;
  const sign = () => [tabs.hasAttribute("expanded"), root.getAttribute("hune-compact"), root.getAttribute("hune-compact-mode")].join();
  const root = document.documentElement;
  const tabs = document.getElementById("tabbrowser-tabs");
  const box = document.getElementById("sidebar-container");
  // The opacity the eye gets: the element's and its ancestors' up to the
  // sidebar's card.
  const seen = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return 0;
    let o = 1;
    for (let e = el; e; e = e.parentElement) {
      o *= Number(getComputedStyle(e).opacity);
      if (e === box) break;
    }
    return Math.round(o * 100) / 100;
  };
  const state = () => {
    const expanded = tabs.hasAttribute("expanded");
    const tab = gBrowser.selectedTab;
    return {
      expanded,
      compact: root.getAttribute("hune-compact") === "true" && root.getAttribute("hune-compact-mode") !== "top",
      peek: root.hasAttribute("hune-sidebar-peek"),
      width: Math.round(box.getBoundingClientRect().width),
      iconsMotion: root.getAttribute("hune-icons-motion"),
      layoutMotion: root.getAttribute("hune-layout-motion"),
      label: expanded ? seen(tab.querySelector(".tab-label-container")) : null,
      newtab: expanded ? seen(document.querySelector("#vertical-tabs-newtab-button > .toolbarbutton-text")) : null,
      icon: seen(tab.querySelector(".tab-icon-stack")),
      plus: seen(document.querySelector("#vertical-tabs-newtab-button > .toolbarbutton-icon")),
    };
  };
  const good = (s) => !s.iconsMotion && !s.layoutMotion && s.icon >= 0.99 && s.plus >= 0.99 &&
    (!s.expanded || (s.label >= 0.99 && s.newtab >= 0.99));
  window.__rc13Sent = null;
  window.__rc13Labels = new Promise((ok) => {
    const before = sign();
    let t0 = null;
    let at = null;
    const step = () => {
      const now = performance.now();
      const s = state();
      if (t0 === null && (fromPeek ? s.peek : sign() !== before)) t0 = now;
      if (t0 === null) {
        if (window.__rc13Sent !== null && now - window.__rc13Sent > 4000) { ok({ at: null, end: s, why: fromPeek ? "the sidebar never peeked" : "the layout did not change" }); return; }
        requestAnimationFrame(step);
        return;
      }
      const t = Math.round(now - t0);
      if (good(s)) { if (at === null) at = t; } else at = null;
      if (t < 500) requestAnimationFrame(step);
      else ok({ at, end: s });
    };
    requestAnimationFrame(step);
  });
  return true;`;

/** The switch, or the cursor to the edge, is done: WATCH's 4 s start. */
const SENT = `window.__rc13Sent = performance.now(); return true;`;

/** What a step saw (WATCH). */
interface Seen {
  expanded: boolean;
  compact: boolean;
  peek: boolean;
  width: number;
  iconsMotion: string | null;
  layoutMotion: string | null;
  label: number | null;
  newtab: number | null;
  icon: number | null;
  plus: number | null;
}

/** Ctrl+B as the keyboard sends it, and the layout menu's choices. */
const ACT = `
  const [how] = arguments;
  if (how === "ctrl-b") {
    window.focus();
    gBrowser.selectedBrowser.focus();
    const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
    if (!tip.beginInputTransactionForTests(window)) return false;
    const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
    const b = new KeyboardEvent("", { key: "b", code: "KeyB", keyCode: KeyboardEvent.DOM_VK_B });
    tip.keydown(ctrl); tip.keydown(b); tip.keyup(b); tip.keyup(ctrl);
    return true;
  }
  if (how === "button") { document.getElementById("sidebar-button").doCommand(); return true; }
  const item = document.getElementById("hune-layout-compact-" + how.slice(5));
  item.dispatchEvent(new Event("command", { bubbles: true }));
  return true;`;

/** The walk: each step from where the one before left the window. */
export const LABEL_WALK: Toggle[] = [
  "button", // full -> icons only
  "button", // icons only -> full
  "ctrl-b", // -> sidebar hidden
  "ctrl-b", // -> top bar hidden too
  "ctrl-b", // -> shown
  "menu-icons",
  "menu-sidebar",
  "menu-off",
  "menu-all",
  "menu-off",
  "button", // -> icons only
  "ctrl-b", // icons only, sidebar hidden
  "ctrl-b",
  "ctrl-b",
  "button", // -> full
  "menu-sidebar",
  "menu-off",
];

/** Moves the real cursor (CSS pixels of the window) and clicks there. */
async function osPointer(m: M, x: number, y: number, click: boolean) {
  const [sx, sy, dpr] = await run<[number, number, number]>(
    m,
    "window.focus(); return [mozInnerScreenX, mozInnerScreenY, devicePixelRatio];",
  );
  const px = Math.round((sx + x) * dpr), py = Math.round((sy + y) * dpr);
  const script =
    `Add-Type -Namespace HuneQa13 -Name Mouse -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);'; ` +
    `[void][HuneQa13.Mouse]::SetCursorPos(${px}, ${py})` +
    (click
      ? `; Start-Sleep -Milliseconds 60; [HuneQa13.Mouse]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero); [HuneQa13.Mouse]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`
      : "");
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "null",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
}

/**
 * B1: words and favicons drawn within 500 ms of every layout switch (the
 * sidebar button, Ctrl+B, the layout menu), with motion and with reduced
 * motion. On the Windows CI runner the window is real and the cursor too:
 * the button is clicked and the sidebar brought back from the edge as a
 * user does. Elsewhere headless, the peek set by hand.
 */
export async function checkLabelsAfterToggle(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const real = realPointer() === null;
  d.real = real;
  for (const reduce of [0, 1]) {
    // A second real window on the runner does not get the cursor: the
    // reduced motion pass is headless, with the peek set by hand.
    const live = real && reduce === 0;
    const s = await start(bin, {
      headed: live,
      prefs: {
        ...QUIET,
        "ui.prefersReducedMotion": reduce,
        // activate() presses Alt: no menu bar.
        "ui.key.menuAccessKeyFocuses": false,
      },
    });
    const m = s.m;
    try {
      await m.setContext("chrome");
      await sleep(3000);
      await run(
        m,
        `for (let i = 0; i < 3; i++) gBrowser.addTab("about:robots", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      );
      await sleep(1000);
      if (live) await activate();
      const steps: unknown[] = [];
      for (const [i, how] of LABEL_WALK.entries()) {
        const tag = `${reduce ? "reduced" : "motion"} ${i} ${how}`;
        // The pointer leaves for the page: the step before's peek goes.
        const page = await run<[number, number]>(
          m,
          `const b = document.getElementById("tabbrowser-tabbox").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];`,
        );
        if (live) await osPointer(m, page[0], page[1], false);
        else {
          await run(
            m,
            `document.documentElement.removeAttribute("hune-sidebar-peek");`,
          );
        }
        await sleep(800);
        const button = await run<[number, number] | null>(
          m,
          `const b = document.getElementById("sidebar-button"); const r = b?.getBoundingClientRect();
           return r && r.width > 0 ? [r.left + r.width / 2, r.top + r.height / 2] : null;`,
        );
        if (how === "button" && !button) {
          steps.push({ tag, skipped: "no sidebar button here" });
          continue;
        }
        const compactAfter = async () =>
          await run<boolean>(
            m,
            `const r = document.documentElement; return r.getAttribute("hune-compact") === "true" && r.getAttribute("hune-compact-mode") !== "top";`,
          );
        await run(m, WATCH, [false]);
        if (how === "button" && live && button) {
          await osPointer(m, button[0], button[1], true);
        } else {
          await run(m, ACT, [how]);
        }
        await run(m, SENT);
        let r = await run<{ at: number | null; end: Seen; why?: string }>(
          m,
          "return window.__rc13Labels;",
        );
        if (await compactAfter()) {
          // Hidden by compact mode: judged as it peeks back.
          await sleep(500);
          await run(m, WATCH, [true]);
          if (live) {
            const mid = await run<number>(m, "return innerHeight / 2;");
            const end = await run<boolean>(
              m,
              `return document.documentElement.hasAttribute("sidebar-positionend");`,
            );
            const w = await run<number>(m, "return innerWidth;");
            await osPointer(m, end ? w - 3 : 3, mid, false);
          } else {
            await run(
              m,
              `document.documentElement.setAttribute("hune-sidebar-peek", "");`,
            );
          }
          await run(m, SENT);
          r = await run(m, "return window.__rc13Labels;");
        }
        steps.push({ tag, ...r });
        if (r.at === null) {
          await shot(m, `labels-${reduce ? "reduced" : "motion"}-${i}-${how}`);
          f.push(
            finding(
              "labels-after-toggle",
              `${tag}: the sidebar's words or icons are not drawn 500 ms after the switch${
                r.why ? ` (${r.why})` : ""
              }`,
              JSON.stringify(r.end),
              "visible bug",
              `${THEME}/icons-motion.ts`,
            ),
          );
        }
      }
      d[reduce ? "reduced" : "motion"] = steps;
      await shot(m, `labels-end-${reduce ? "reduced" : "motion"}`);
    } finally {
      await quit(s);
    }
  }
}

// ------------------------------------------------------------ B6 space arrow

/** Two spaces and icons only, for the space checks. */
const TWO_SPACES = `
  window.dispatchEvent(new CustomEvent("hune-spaces-setup",
    { detail: JSON.stringify(["Personal", "Work"]) }));`;

const ICONS_ONLY = `
  return (async () => {
    const st = SidebarController.getUIState();
    if (st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: false });
    return true;
  })();`;

/**
 * B6: in the icons-only column the arrow to the next space replaces the
 * space's mark on hover, in the same slot and at the same size; nothing is
 * added beside it; a click goes to the next space, Shift+click back.
 */
export async function checkSpaceArrow(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "space-arrow",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/sidebar.css",
      ),
    );
  await withHune(bin, {}, async (m) => {
    await run(m, TWO_SPACES);
    await sleep(2500);
    await run(m, ICONS_ONLY);
    await sleep(1200);
    const r = await run<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const bar = document.getElementById("hune-spaces");
         const name = bar.querySelector(".hune-spaces-name");
         const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
           return r.width ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null; };
         const shown = () => [...bar.querySelectorAll("button, svg")].filter((e) => box(e)).map((e) => e.getAttribute("class"));
         const before = { mark: box(name.querySelector(".hune-spaces-mark")), arrow: box(name.querySelector(".hune-spaces-arrow")),
           name: box(name), shown: shown(), next: !!bar.querySelector(".hune-spaces-next") };
         InspectorUtils.addPseudoClassLock(name, ":hover");
         InspectorUtils.addPseudoClassLock(bar, ":hover");
         await wait(150);
         const hover = { mark: box(name.querySelector(".hune-spaces-mark")), arrow: box(name.querySelector(".hune-spaces-arrow")),
           name: box(name), shown: shown() };
         const space = () => window.workspacesFuncs.getSelectedWorkspaceID();
         const order = () => [...bar.querySelectorAll(".hune-spaces-dot")].findIndex((d) => d.getAttribute("aria-current") === "true");
         const start = order();
         const fire = (shiftKey) => name.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, view: window }));
         fire(false); await wait(500);
         const afterClick = order();
         fire(true); await wait(500);
         const afterShift = order();
         const menu = document.querySelector("menupopup[state='open'], menupopup[state='showing']");
         InspectorUtils.removePseudoClassLock(name, ":hover");
         InspectorUtils.removePseudoClassLock(bar, ":hover");
         return { before, hover, start, afterClick, afterShift, count: bar.dataset.count, menuOpen: !!menu, space: space() };
       })();`,
    );
    d.result = r;
    await shot(m, "space-arrow");
    const before = r.before as Record<string, unknown>;
    const hover = r.hover as Record<string, unknown>;
    const mark = before.mark as number[] | null;
    const arrow = hover.arrow as number[] | null;
    if (before.next) {
      bad("the RC12 arrow button beside the mark is still there", r);
    }
    if (before.arrow) bad("the arrow shows without the pointer", r);
    if (!mark || !arrow) {
      bad("no mark at rest or no arrow on hover", r);
    } else {
      if (hover.mark) bad("on hover the mark stays beside the arrow", r);
      if (mark.some((v, i) => Math.abs(v - arrow[i]) > 1)) {
        bad("the arrow is not in the mark's slot at its size", { mark, arrow });
      }
      const nb = before.name as number[];
      const nh = hover.name as number[];
      if (nb.some((v, i) => Math.abs(v - nh[i]) > 1)) {
        bad("the space button changes size on hover", { nb, nh });
      }
    }
    if (r.afterClick === r.start) {
      bad("a click on the arrow does not go to the next space", r);
    }
    if (r.afterShift !== r.start) {
      bad("Shift+click does not go back to the previous space", r);
    }
    if (r.menuOpen) bad("the click opened the space menu instead", r);
  });
}

// ------------------------------------------------------------ B4 narrow

/** The sidebar, the page card and every row of the list, in a window. */
const NARROW = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; };
  const box = document.getElementById("sidebar-container");
  const tabs = document.getElementById("tabbrowser-tabs");
  const rows = [...gBrowser.visibleTabs].filter((t) => !t.pinned).map((t) => {
    const close = t.querySelector(".tab-close-button");
    const shown = getComputedStyle(close).visibility === "visible" && close.getBoundingClientRect().width > 0;
    return { row: r(t.querySelector(".tab-background")), close: shown ? r(close) : null };
  });
  const nt = document.getElementById("vertical-tabs-newtab-button");
  return { win: innerWidth, expanded: tabs.hasAttribute("expanded"), sidebar: r(box),
    card: r(document.getElementById("tabbrowser-tabbox")), rows, newtab: nt ? r(nt) : null };`;

interface Span {
  l: number;
  r: number;
  w: number;
}

interface Narrow {
  win: number;
  expanded: boolean;
  sidebar: Span;
  card: Span;
  rows: { row: Span; close: Span | null }[];
  newtab: Span | null;
}

/** What is wrong with the layout of a window `x.win` wide (B4). */
export function narrowFaults(x: Narrow): string[] {
  const out: string[] = [];
  if (x.win < 720 && x.expanded) {
    out.push(`at ${x.win} px the full sidebar stays (icons only under 720)`);
  }
  if (x.expanded && x.sidebar.w > Math.round(x.win * 0.4) + 1) {
    out.push(
      `at ${x.win} px the sidebar takes ${x.sidebar.w} px, over 40 %`,
    );
  }
  if (x.win >= 720 && x.card.w < 479) {
    out.push(`at ${x.win} px the page card is ${x.card.w} px, under 480`);
  }
  const edge = x.sidebar.r;
  for (const [i, row] of x.rows.entries()) {
    if (row.row.r > edge + 1) {
      out.push(`at ${x.win} px tab row ${i} runs past the sidebar`);
      break;
    }
    if (row.close && (row.close.r > edge + 1 || row.close.r > row.row.r + 1)) {
      out.push(`at ${x.win} px the close button of tab ${i} is cut`);
      break;
    }
  }
  if (x.newtab && x.newtab.r > edge + 1) {
    out.push(`at ${x.win} px the New tab row runs past the sidebar`);
  }
  return out;
}

/**
 * B4: a sidebar made wide, then the window narrowed step by step and widened
 * again: at most 40 % of the window, the page card 480 px or more, icons
 * only under 720 px and the full sidebar back past 760, no row or close
 * button cut.
 */
export async function checkNarrowSidebar(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async (m) => {
    await run(
      m,
      `for (let i = 0; i < 3; i++) gBrowser.addTrustedTab("data:text/html,<title>A rather long page title " + i + "</title>x");`,
    );
    await sleep(1200);
    // Wide: the splitter dragged to 480 px, as sidebar-resize does.
    const sp = await run<{ x: number; y: number; w: number }>(
      m,
      `const s = document.getElementById("sidebar-launcher-splitter").getBoundingClientRect();
       return { x: s.left + s.width / 2, y: s.top + s.height / 2, w: document.getElementById("sidebar-container").getBoundingClientRect().width };`,
    );
    const dx = Math.round(480 - sp.w);
    await m.send("WebDriver:PerformActions", {
      actions: [{
        type: "pointer",
        id: "mouse",
        parameters: { pointerType: "mouse" },
        actions: [
          {
            type: "pointerMove",
            x: Math.round(sp.x),
            y: Math.round(sp.y),
            origin: "viewport",
          },
          { type: "pointerDown", button: 0 },
          {
            type: "pointerMove",
            x: Math.round(sp.x + dx / 2),
            y: Math.round(sp.y),
            origin: "viewport",
            duration: 100,
          },
          {
            type: "pointerMove",
            x: Math.round(sp.x + dx),
            y: Math.round(sp.y),
            origin: "viewport",
            duration: 100,
          },
          { type: "pointerUp", button: 0 },
        ],
      }],
    });
    await m.send("WebDriver:ReleaseActions", {});
    await sleep(600);
    const seen: Narrow[] = [];
    for (const w of [1440, 1100, 900, 780, 700, 600, 800, 1100, 1440]) {
      await m.send("WebDriver:SetWindowRect", { width: w, height: 800 });
      await sleep(1200);
      // The selected tab shows its close button: hover the first row too.
      const x = await run<Narrow>(m, NARROW);
      seen.push(x);
      const faults = narrowFaults(x);
      if (faults.length) {
        await shot(m, `narrow-${w}`);
        f.push(
          finding(
            "narrow-sidebar",
            faults.join("; "),
            JSON.stringify(x),
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ),
        );
      }
    }
    d.widths = seen;
    // Back past 760 after the narrow steps: the full sidebar returns.
    const back = seen[seen.length - 2];
    if (back && !back.expanded) {
      f.push(
        finding(
          "narrow-sidebar",
          `the full sidebar did not come back at ${back.win} px after the window was narrow`,
          JSON.stringify(back),
          "visible bug",
          `${THEME}/narrow.ts`,
        ),
      );
    }
    await shot(m, "narrow-end");
  });
}

// ------------------------------------------------------------ B8 rings

/**
 * Paints the ring token red and gives the card's box, in CSS pixels, and
 * the window's device pixel ratio; the screenshot that follows is read in
 * Deno, seven pixels across the middle of each side (`ringSides`).
 */
const RINGS = `
  const [selector] = arguments;
  document.documentElement.style.setProperty("--hune-card-ring", "rgb(255, 0, 0)");
  const el = document.querySelector(selector);
  const b = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  return { box: [b.left, b.top, b.right, b.bottom], dpr: devicePixelRatio,
    css: { outline: s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor, shadow: s.boxShadow.slice(0, 120),
      ring: getComputedStyle(document.documentElement).getPropertyValue('--hune-card-ring') } };`;

/** The seven pixels across each side of a box, from 3 px outside in. */
export function ringSides(
  img: Image,
  box: number[],
  dpr: number,
): Record<string, number[][]> {
  const at = (x: number, y: number) => {
    const px = Math.floor(x * dpr), py = Math.floor(y * dpr);
    const i = (py * img.width + px) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
  const [l, t, r, b] = box;
  const mx = (l + r) / 2, my = (t + b) / 2;
  const side = (x0: number, y0: number, dx: number, dy: number) =>
    [-3, -2, -1, 0, 1, 2, 3].map((k) => at(x0 + dx * k, y0 + dy * k));
  return {
    top: side(mx, t, 0, 1),
    bottom: side(mx, b - 1, 0, -1),
    start: side(l, my, 1, 0),
    end: side(r - 1, my, -1, 0),
  };
}
type Px = number[];

/** Whether a pixel is the test ring's red (RINGS paints the ring token red). */
const red = ([r, g, b]: Px) => r >= 180 && g <= 90 && b <= 90;

/**
 * The ring on a side read from 3 px outside (index 0) through the edge to
 * 3 px inside (6), with the ring token painted red: how many pixels across
 * are ring. One ring of 1 px is exactly one.
 */
export function ringOnSide(px: Px[]): { ring: boolean; lines: number } {
  const lines = px.filter(red).length;
  return { ring: lines > 0, lines };
}
/**
 * B8: in each compact mode, by day and by night, the page card, the
 * peeking top bar and the floating sidebar each show one 1 px ring on all
 * four sides.
 */
export async function checkCompactRings(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (const theme of ["day", "night"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async (m) => {
      await run(
        m,
        `gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<body style='background:#fff'>page</body>"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      );
      await sleep(800);
      const cases: [string, string, string][] = [
        [
          "sidebar hidden",
          `Services.prefs.setStringPref("hune.compact.mode", "left"); Services.prefs.setBoolPref("hune.compact.enabled", true);`,
          "#tabbrowser-tabbox",
        ],
        [
          "top bar hidden too",
          `Services.prefs.setStringPref("hune.compact.mode", "full");`,
          "#tabbrowser-tabbox",
        ],
        // RC14 (U4): the top bar pushing the page is flat (no ring of its
        // own); the page card under it keeps its ring.
        [
          "card under the pushing top bar",
          `document.documentElement.setAttribute("hune-topbar-peek", "");`,
          "#tabbrowser-tabbox",
        ],
        [
          "sidebar pushing",
          `document.documentElement.removeAttribute("hune-topbar-peek"); document.documentElement.setAttribute("hune-sidebar-peek", "");`,
          "#tabbrowser-tabbox",
        ],
        [
          "sidebar floating",
          `Services.prefs.setStringPref("hune.compact.sidebarMode", "float");`,
          "#sidebar-container",
        ],
        ["card under the floating sidebar", ``, "#tabbrowser-tabbox"],
        [
          "top bar floating",
          `document.documentElement.removeAttribute("hune-sidebar-peek"); document.documentElement.setAttribute("hune-topbar-peek", "");`,
          "#navigator-toolbox",
        ],
      ];
      for (const [what, script, selector] of cases) {
        if (script) await run(m, script);
        await sleep(900);
        const at = await run<{ box: number[]; dpr: number; css: unknown }>(
          m,
          RINGS,
          [
            selector,
          ],
        );
        await sleep(150);
        const img = await decodePng(await m.takeScreenshot({ full: false }));
        await run(
          m,
          `document.documentElement.style.removeProperty("--hune-card-ring");`,
        );
        const x: Record<string, unknown> = {
          box: at.box,
          css: at.css,
          ...ringSides(img, at.box, at.dpr),
        };
        d[`${theme} ${what}`] = x;
        const bad: string[] = [];
        for (const side of ["top", "bottom", "start", "end"]) {
          // The top bar's bottom is straight and open on the page (RC11, B2);
          // the floating sidebar covers the card's start side on purpose.
          if (selector === "#navigator-toolbox" && side === "bottom") continue;
          if (what === "card under the floating sidebar" && side === "start") {
            continue;
          }
          const s = ringOnSide(x[side] as Px[]);
          if (!s.ring) bad.push(`no ring on its ${side} side`);
          else if (s.lines > 1) {
            bad.push(`${s.lines} lines on its ${side} side`);
          }
        }
        if (bad.length) {
          await shot(m, `rings-${theme}-${what.replace(/ /g, "-")}`);
          f.push(
            finding(
              "compact-rings",
              `${theme}, ${what}: ${selector} ${bad.join(", ")}`,
              JSON.stringify(x),
              "visible bug",
              "hune/chrome/theme/compact.css",
            ),
          );
        }
      }
      await shot(m, `rings-${theme}`);
    });
  }
}

// ------------------------------------------------------------ B9 float

/**
 * B9: hune.compact.sidebarMode. "push" (the default): the peeking sidebar
 * moves the page card aside and is flat. "float": the card stays where it
 * is and the sidebar lies over it as a card (background, rounding, shadow).
 */
export async function checkCompactFloat(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "compact-float",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  await withHune(bin, {}, async (m) => {
    const read = `
      const sb = document.getElementById("sidebar-container");
      const s = getComputedStyle(sb);
      const card = document.getElementById("tabbrowser-tabbox").getBoundingClientRect();
      const b = sb.getBoundingClientRect();
      return { pref: Services.prefs.getStringPref("hune.compact.sidebarMode", "?"),
        attr: document.documentElement.getAttribute("hune-compact-sidebar"),
        card: Math.round(card.left), sidebarRight: Math.round(b.right), bg: s.backgroundColor,
        radius: parseFloat(s.borderTopLeftRadius) || 0, shadow: s.boxShadow };`;
    await run(
      m,
      `Services.prefs.setStringPref("hune.compact.mode", "left"); Services.prefs.setBoolPref("hune.compact.enabled", true);`,
    );
    await sleep(1200);
    const restCard = await run<{ card: number }>(m, read);
    await run(
      m,
      `document.documentElement.setAttribute("hune-sidebar-peek", "");`,
    );
    await sleep(900);
    const push = await run<Record<string, unknown>>(m, read);
    await shot(m, "compact-push");
    await run(
      m,
      `Services.prefs.setStringPref("hune.compact.sidebarMode", "float");`,
    );
    await sleep(900);
    const float = await run<Record<string, unknown>>(m, read);
    await shot(m, "compact-float");
    d.rest = restCard;
    d.push = push;
    d.float = float;
    if (push.pref !== "push" || push.attr !== "push") {
      bad("the default is not push", push);
    }
    if ((push.card as number) <= (push.sidebarRight as number)) {
      bad("push: the page card is under the sidebar", push);
    }
    if (push.shadow !== "none") {
      bad("push: the sidebar has a shadow (it must be flat)", push);
    }
    if (float.attr !== "float") bad("float: the window did not take it", float);
    if (Math.abs((float.card as number) - restCard.card) > 1) {
      bad("float: the page card moved", { rest: restCard, float });
    }
    if ((float.sidebarRight as number) <= (float.card as number)) {
      bad("float: the sidebar does not lie over the page card", float);
    }
    if (
      (float.radius as number) < 8 ||
      /rgba\(0, 0, 0, 0\)|transparent/.test(String(float.bg)) ||
      float.shadow === "none"
    ) {
      bad(
        "float: the sidebar is not a card (background, rounding, shadow)",
        float,
      );
    }
  });
}
