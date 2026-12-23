// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the sidebar, compact mode, folders and menu
// faults Thomas found again in his hand test of the RC13 installer (RC14,
// U1 to U6). Each check measures what the eye sees, in pixels and boxes,
// more finely than the eye: the RC13 checks passed while the faults stood.
//   labels-reveal  every way of switching the layout (the sidebar button,
//                  Ctrl+B, the layout menu; full, icons only, compact and
//                  its peek), sampled every frame for 1 s: the selected
//                  tab's words, by their opacity and by their pixels
//                  (drawWindow), are fully drawn from 150 ms after the
//                  sidebar stops moving at the latest, and never hidden
//                  while in view as the full sidebar opens (U1).
//   folder-plate   the full sidebar: an open folder of 1, 2 and 4 tabs is
//                  one plate in its colour, rounded, from its row to its
//                  last tab, as wide as the rows, nothing past it; the
//                  selected tab in it keeps the normal selected pill; a
//                  folded folder as before. Day, night, right to left (U2).
//   folder-band    icons only: the open folder's band, as wide as the
//                  tiles, from under its tile down its 1, 2 or 5 tabs,
//                  rounded at the end, the tile on top looking as folded;
//                  the selected tab's pill the normal one (U3).
//   topbar-push    compact "full": the peeking top bar pushes the page card
//                  flat (no ring, shadow or rounding of its own, flush with
//                  the window), the card keeps its rounded corners and one
//                  ring, the two never overlap while they slide; "float"
//                  keeps the RC11 card over the page (U4).
//   folder-drop    a tab dropped on an open folder's row, on its tabs or in
//                  their gaps, down to its last tab, goes into the folder:
//                  the drop places from the real layout, and on the CI a
//                  real drag with the Windows cursor (U5).
//   history-rule   the History submenu: no rule between its header row and
//                  its first item, by the elements in the panel and, on the
//                  CI, by the screen's pixels, day and night (U6).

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
import { realPointer } from "./qa-sidebar.ts";
import { ringOnSide, ringSides } from "./qa-rc13.ts";
import { decodePng, encodePng, type Image } from "./visual-diff.ts";
import {
  type DropFolder,
  folderDropAt,
} from "../browser-features/chrome/common/hune-tabs/drop.ts";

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
  headed = false,
): Promise<void> {
  const s = await start(bin, { headed, prefs: { ...QUIET, ...prefs } });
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
      path.join(OUT, "shots", `rc14-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

type Px = number[];

/** The sum of the channel differences of two colours. */
export function apart(a: Px, b: Px): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

/** Reads pixels of the window by drawWindow, at CSS px points. */
const PIXELS = `
  const [points] = arguments;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = c.height = 1;
  const g = c.getContext("2d");
  return points.map(([x, y]) => {
    g.drawWindow(window, Math.floor(x), Math.floor(y), 1, 1, "rgb(255,0,255)");
    return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
  });`;

async function pixels(m: M, points: number[][]): Promise<Px[]> {
  return await run<Px[]>(m, PIXELS, [points]);
}

// ------------------------------------------------------------ U1 labels

/** One frame of the sampler: the sidebar's box and the selected tab's words. */
export interface Frame {
  t: number;
  w: number;
  l: number;
  expanded: boolean;
  /** The words' first 36 px lie in the sidebar's box, the sidebar shown. */
  inView: boolean;
  /** Their opacity, theirs and their ancestors'. */
  o: number | null;
  /** The share of their pixels that stand out of the row (drawWindow). */
  ink: number | null;
  motion: string | null;
}

/**
 * Samples every frame for `ms` from now: the sidebar's box, and the
 * selected tab's words (opacity, and pixels read with drawWindow).
 * `window.__rc14Frames` resolves to the frames.
 */
const SAMPLER = `
  const [ms] = arguments;
  const root = document.documentElement;
  const box = document.getElementById("sidebar-container");
  const tabs = document.getElementById("tabbrowser-tabs");
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  const ink = (x, y, w, h) => {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.drawWindow(window, Math.round(x), Math.round(y), w, h, "rgb(255,0,255)");
    const d = g.getImageData(0, 0, w, h).data;
    const lum = [];
    for (let i = 0; i < d.length; i += 4) lum.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    const med = [...lum].sort((a, b) => a - b)[lum.length >> 1];
    return Math.round(lum.filter((v) => Math.abs(v - med) > 40).length / lum.length * 1000) / 1000;
  };
  const opacity = (el) => {
    let o = 1;
    for (let e = el; e && e !== root; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return Math.round(o * 100) / 100;
  };
  const shown = () => {
    if (root.getAttribute("hune-compact") !== "true" || root.getAttribute("hune-compact-mode") === "top") return true;
    return root.hasAttribute("hune-sidebar-peek");
  };
  const frame = (t0) => {
    const b = box.getBoundingClientRect();
    const expanded = tabs.hasAttribute("expanded");
    const label = gBrowser.selectedTab.querySelector(".tab-label");
    const r = label?.getBoundingClientRect();
    const out = { t: Math.round(performance.now() - t0), w: Math.round(b.width * 2) / 2, l: Math.round(b.left * 2) / 2,
      expanded, inView: false, o: null, ink: null,
      motion: root.getAttribute("hune-icons-motion") || root.getAttribute("hune-layout-motion") };
    if (expanded && r && r.width > 4 && r.height > 4) {
      const w = Math.min(36, r.width);
      const x = getComputedStyle(label).direction === "rtl" ? r.right - w : r.left;
      out.inView = shown() && x >= Math.max(0, b.left - 0.5) && x + w <= Math.min(innerWidth, b.right + 0.5);
      out.o = opacity(label);
      if (out.inView) out.ink = ink(x, r.top, w, r.height);
    }
    return out;
  };
  window.__rc14Frames = new Promise((ok) => {
    const t0 = performance.now();
    const frames = [];
    const step = () => {
      frames.push(frame(t0));
      if (performance.now() - t0 < ms) requestAnimationFrame(step);
      else ok(frames);
    };
    step();
  });
  return true;`;

/** When the sidebar's box last moved, in ms from the start of the frames. */
export function settledAt(frames: Frame[]): number {
  let at = 0;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (Math.abs(a.w - b.w) > 0.5 || Math.abs(a.l - b.l) > 0.5) at = b.t;
  }
  return at;
}

/**
 * What is wrong with the words over a switch: once the sidebar has settled,
 * from 150 ms on, the words in view are drawn at full opacity with as many
 * pixels as at rest (75 % of `ref`, the ink once still); `opening` (the
 * full sidebar sliding open, not a peek that fades in on purpose): while
 * the sidebar moves, words in view are never transparent nor blank.
 */
export function revealFaults(
  frames: Frame[],
  ref: number,
  opening: boolean,
): string[] {
  const out: string[] = [];
  if (ref < 0.02) return [`the words at rest have no ink (${ref})`];
  const settle = settledAt(frames);
  for (const f of frames) {
    if (!f.inView || f.o === null) continue;
    const late = f.t >= settle + 150;
    if (late && (f.o < 0.99 || (f.ink ?? 0) < ref * 0.75)) {
      out.push(
        `${f.t} ms (settled at ${settle}): the words are not fully drawn (opacity ${f.o}, ink ${f.ink} of ${ref})`,
      );
      break;
    }
    if (
      opening && !late && (f.o < 0.99 || (f.ink ?? 0) < ref * 0.5)
    ) {
      out.push(
        `${f.t} ms, while the sidebar opens (settled at ${settle}): the words in view are hidden (opacity ${f.o}, ink ${f.ink} of ${ref})`,
      );
      break;
    }
  }
  const last = frames[frames.length - 1];
  if (last?.motion) out.push(`a motion attribute is left: ${last.motion}`);
  return out;
}

/** Ctrl+B as the keyboard sends it, the sidebar button, the layout menu. */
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
  if (how === "peek") { document.documentElement.setAttribute("hune-sidebar-peek", ""); return true; }
  const item = document.getElementById("hune-layout-compact-" + how.slice(5));
  item.dispatchEvent(new Event("command", { bubbles: true }));
  return true;`;

/** Each step from where the one before left the window. */
export const REVEAL_WALK = [
  "button", // full -> icons only
  "button", // icons only -> full
  "ctrl-b", // -> sidebar hidden (then the peek)
  "ctrl-b", // -> top bar hidden too (then the peek)
  "ctrl-b", // -> shown
  "menu-icons",
  "menu-off",
  "menu-sidebar",
  "menu-off",
  "menu-all",
  "button", // the button with the sidebar hidden: icons only (then the peek)
  "button", // full again (then the peek)
  "menu-off",
];

/** U1: the words drawn as soon as the sidebar has its width. */
export async function checkLabelsReveal(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "labels-reveal",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  await withHune(bin, {}, async (m) => {
    await run(
      m,
      `for (const t of ["Hune reveal page one", "Hune reveal page two"]) gBrowser.addTrustedTab("data:text/html,<title>" + t + "</title>x");
       return true;`,
    );
    await sleep(1500);
    await run(
      m,
      `gBrowser.selectedTab = gBrowser.visibleTabs.find((t) => t.label.startsWith("Hune reveal page one")); return true;`,
    );
    await sleep(500);
    const steps: Record<string, unknown>[] = [];
    // The ink of the words at rest, full sidebar.
    const still = async () => {
      await run(m, SAMPLER, [60]);
      const fr = await run<Frame[]>(m, "return window.__rc14Frames;");
      return fr.find((x) => x.ink !== null)?.ink ?? 0;
    };
    const ref = await still();
    d.ref = ref;
    for (const [i, how] of REVEAL_WALK.entries()) {
      await run(
        m,
        `document.documentElement.removeAttribute("hune-sidebar-peek"); return true;`,
      );
      await sleep(700);
      const before = await run<{ expanded: boolean; hidden: boolean }>(
        m,
        `const r = document.documentElement;
         return { expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
           hidden: r.getAttribute("hune-compact") === "true" && r.getAttribute("hune-compact-mode") !== "top" };`,
      );
      await run(m, SAMPLER, [1000]);
      await run(m, ACT, [how]);
      let frames = await run<Frame[]>(m, "return window.__rc14Frames;");
      const after = frames[frames.length - 1];
      const hidden = await run<boolean>(
        m,
        `const r = document.documentElement; return r.getAttribute("hune-compact") === "true" && r.getAttribute("hune-compact-mode") !== "top";`,
      );
      // The full sidebar comes into view: it opens from icons only, or comes
      // back from compact mode, sliding.
      const opening = after.expanded && !hidden &&
        (!before.expanded || before.hidden);
      let faults = revealFaults(frames, ref, opening);
      let peek: Frame[] | null = null;
      if (hidden && after.expanded) {
        // Hidden by compact mode on purpose: judged as it peeks.
        await sleep(300);
        await run(m, SAMPLER, [1000]);
        await run(m, ACT, ["peek"]);
        peek = await run<Frame[]>(m, "return window.__rc14Frames;");
        faults = faults.concat(revealFaults(peek, ref, false));
        frames = peek;
      }
      const inView = frames.filter((x) => x.inView);
      if (after.expanded && !inView.length) {
        faults.push("the words never came into view");
      }
      steps.push({
        i,
        how,
        opening,
        settled: settledAt(frames),
        frames: frames.map((x) => [x.t, x.w, x.o, x.ink]),
      });
      if (faults.length) {
        await shot(m, `labels-${i}-${how}`);
        bad(`step ${i} (${how}): ${faults.join("; ")}`, { how, frames });
      }
    }
    d.steps = steps;
  }, realPointer() === null);
}

// ------------------------------------------------------------ U2 plate

/** A folder of `n` tabs between two loose tabs, in a known colour. */
const FOLDER_SETUP = `
  const [n, selectIn, color] = arguments;
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    for (const g of gBrowser.getAllTabGroups()) gBrowser.removeTabGroup(g);
    await wait(300);
    const keep = gBrowser.addTrustedTab("about:blank");
    gBrowser.selectedTab = keep;
    gBrowser.removeTabs(gBrowser.tabs.filter((t) => t !== keep && !t.pinned));
    await wait(500);
    const add = (t) => gBrowser.addTrustedTab("data:text/html,<title>" + t + "</title>" + t);
    const before = add("Loose above");
    const inside = Array.from({ length: n }, (_, i) => add("In folder " + (i + 1)));
    const after = add("Loose below");
    gBrowser.removeTab(keep);
    await wait(1200);
    const g = gBrowser.addTabGroup(inside, { label: "Plate", insertBefore: inside[0] });
    Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({ [g.id]: { color, icon: "star" } }));
    g.collapsed = false;
    gBrowser.selectedTab = selectIn ? inside[Math.min(1, n - 1)] : after;
    await wait(1500);
    window.__rc14 = { g, before, inside, after };
    return true;
  })();`;

/** Boxes of the folder, its rows and a loose row, in CSS px. */
const FOLDER_BOXES = `
  const { g, before, inside, after } = window.__rc14;
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const head = g.querySelector(":scope > .tab-group-label-container");
  return { head: r(head), tile: r(g.querySelector(".tab-group-label")),
    tabs: inside.map((t) => ({ ...r(t), pill: r(t.querySelector(".tab-background")), selected: t.selected })),
    loose: { ...r(after), pill: r(after.querySelector(".tab-background")) },
    above: r(before), radius: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--r-sm")) || 8,
    sidebar: r(document.getElementById("sidebar-container")),
    rtl: getComputedStyle(document.getElementById("tabbrowser-tabs")).direction === "rtl" };`;

interface B {
  l: number;
  t: number;
  r: number;
  b: number;
}

interface FolderBoxes {
  head: B;
  tile: B;
  tabs: (B & { pill: B; selected: boolean })[];
  loose: B & { pill: B };
  above: B;
  radius: number;
  sidebar: B;
  rtl: boolean;
}

/** The pixels the plate check reads, named. */
export interface PlateRead {
  /** The sidebar beside the plate (in its padding, on the start side). */
  bg: Px;
  /** The plate on the folder's own row, on the start side. */
  plate: Px;
  /**
   * Down the start side, a pixel every 2 px from top to bottom, on the rows
   * that are not selected (RC15: the selected pill reaches the plate's
   * edges, F2a).
   */
  side: Px[];
  /** Down the end side, on the rows that are not selected. */
  end: Px[];
  /** Just outside the start side, from top to bottom. */
  outside: Px[];
  /** The top-start and bottom-start corner pixels. */
  corners: Px[];
  /** Just under the plate, on the loose row below. */
  under: Px;
}

/**
 * What is wrong with an open folder's plate (U2): every pixel down its
 * sides is the one plate colour (the colour of its own row), clearly not
 * the sidebar's; nothing of it past its start edge; its corners rounded;
 * nothing of it under its last tab. With the boxes: the plate's pieces
 * meet (no gap between the row and its tabs) and are as wide as a loose
 * row.
 */
export function plateFaults(x: PlateRead, boxes?: FolderBoxes): string[] {
  const out: string[] = [];
  if (apart(x.plate, x.bg) < 10) {
    return [`the folder's row is not tinted (${x.plate} on ${x.bg})`];
  }
  const off = x.side.findIndex((p) => apart(p, x.plate) > 8);
  if (off >= 0) {
    out.push(
      `the plate breaks down its start side at ${off * 2} px (${
        x.side[off]
      }, the plate is ${x.plate})`,
    );
  }
  const offEnd = x.end.findIndex((p) => apart(p, x.plate) > 8);
  if (offEnd >= 0) {
    out.push(
      `the plate breaks down its end side (${
        x.end[offEnd]
      }, the plate is ${x.plate})`,
    );
  }
  if (x.outside.some((p) => apart(p, x.bg) > 6)) {
    out.push("something of the plate sticks out past its start edge");
  }
  if (x.corners.some((p) => apart(p, x.plate) < apart(p, x.bg))) {
    out.push("the plate's corners are not rounded");
  }
  if (apart(x.under, x.bg) > 6) {
    out.push(`the plate runs on under its last tab (${x.under})`);
  }
  if (boxes) {
    let below = boxes.head.b;
    for (const [i, t] of boxes.tabs.entries()) {
      if (Math.abs(t.t - below) > 0.6) {
        out.push(`a gap of ${t.t - below} px above tab ${i}`);
      }
      below = t.b;
      if (
        Math.abs(t.l - boxes.loose.pill.l) > 1 ||
        Math.abs(t.r - boxes.loose.pill.r) > 1
      ) {
        out.push(
          `tab ${i}'s piece ${t.l}-${t.r} is not a row's width ${boxes.loose.pill.l}-${boxes.loose.pill.r}`,
        );
      }
    }
    if (
      Math.abs(boxes.head.l - boxes.loose.pill.l) > 1 ||
      Math.abs(boxes.head.r - boxes.loose.pill.r) > 1
    ) {
      out.push(
        `the folder's row ${boxes.head.l}-${boxes.head.r} is not a row's width`,
      );
    }
  }
  return out;
}

/** The plate's pixels, from the boxes (start side by direction). */
async function readPlate(m: M, x: FolderBoxes): Promise<PlateRead> {
  const top = x.head.t, bottom = x.tabs[x.tabs.length - 1].b;
  const start = (inset: number) => x.rtl ? x.head.r - inset : x.head.l + inset;
  const end = (inset: number) => x.rtl ? x.head.l + inset : x.head.r - inset;
  const r = x.radius;
  const ys: number[] = [];
  for (let y = top + r; y <= bottom - r; y += 2) ys.push(y);
  const endYs = ys.filter((y) =>
    !x.tabs.some((t) => t.selected && y >= t.t && y <= t.b)
  );
  const pts = [
    [start(-4), (top + x.head.b) / 2],
    [start(4), (top + x.head.b) / 2],
    ...endYs.map((y) => [start(4), y]),
    ...endYs.map((y) => [end(4), y]),
    ...ys.map((y) => [start(-3), y]),
    [start(0.5), top + 0.5],
    [start(0.5), bottom - 0.6],
    [start(4), bottom + 0.4],
  ];
  const px = await pixels(m, pts);
  let k = 0;
  const bg = px[k++], plate = px[k++];
  const side = endYs.map(() => px[k++]);
  const endPx = endYs.map(() => px[k++]);
  const outside = ys.map(() => px[k++]);
  const corners = [px[k++], px[k++]];
  return { bg, plate, side, end: endPx, outside, corners, under: px[k++] };
}

/**
 * The selected pill's middle against a loose tab's selected pill, and the
 * folder's mark at its start.
 */
const PILLS = `
  const { inside, after } = window.__rc14;
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const read = (x, y) => {
      const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      c.width = c.height = 1;
      const g = c.getContext("2d");
      g.drawWindow(window, Math.floor(x), Math.floor(y), 1, 1, "rgb(255,0,255)");
      return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const tab = inside.find((t) => t.selected);
    const p = tab.querySelector(".tab-background").getBoundingClientRect();
    const rtl = getComputedStyle(tab).direction === "rtl";
    const mid = read(p.left + p.width * 0.6, p.top + 3);
    const mark = read(rtl ? p.right - 5 : p.left + 4, p.top + p.height / 2);
    gBrowser.selectedTab = after;
    await wait(700);
    const q = after.querySelector(".tab-background").getBoundingClientRect();
    const normal = read(q.left + q.width * 0.6, q.top + 3);
    const plain = read(q.left + 4, q.top + q.height / 2);
    gBrowser.selectedTab = tab;
    await wait(500);
    return { mid, normal, mark, plain };
  })();`;

/** U2: the open folder's plate in the full sidebar. */
export async function checkFolderPlate(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-plate",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/folders.css",
      ),
    );
  const passes: [string, Record<string, string>][] = [
    ["day", { "hune.theme.mode": "day" }],
    ["night", { "hune.theme.mode": "night" }],
    ["rtl", { "hune.theme.mode": "night", "intl.locale.requested": "ar" }],
  ];
  for (const [pass, prefs] of passes) {
    await withHune(bin, prefs, async (m) => {
      const cases: [number, boolean][] = pass === "rtl"
        ? [[2, true]]
        : [[1, false], [2, true], [4, false]];
      for (const [n, selectIn] of cases) {
        const tag = `${pass}, ${n} tab${n > 1 ? "s" : ""}${
          selectIn ? ", one selected" : ""
        }`;
        await run(m, FOLDER_SETUP, [n, selectIn, "#2f8f5b"]);
        const x = await run<FolderBoxes>(m, FOLDER_BOXES);
        const px = await readPlate(m, x);
        const faults = plateFaults(px, x);
        const got: Record<string, unknown> = { boxes: x, px };
        if (selectIn) {
          const p = await run<Record<string, Px>>(m, PILLS);
          got.pills = p;
          if (apart(p.mid, p.normal) > 12) {
            faults.push(
              `the selected pill ${p.mid} is not the normal selected pill ${p.normal}`,
            );
          }
          if (apart(p.mark, p.mid) < 20) {
            faults.push("no folder mark at the selected pill's start");
          }
        }
        d[tag] = got;
        await shot(m, `plate-${pass}-${n}`);
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, got);
      }
      // Folded: its row tinted as before, nothing under it.
      const folded = await run<Record<string, Px>>(
        m,
        `return (async () => {
           // The tab above selected: the row under the folder is plain.
           const { g, before } = window.__rc14;
           gBrowser.selectedTab = before;
           g.collapsed = true;
           await new Promise((r) => setTimeout(r, 900));
           const read = (x, y) => {
             const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
             c.width = c.height = 1;
             const k = c.getContext("2d");
             k.drawWindow(window, Math.floor(x), Math.floor(y), 1, 1, "rgb(255,0,255)");
             return [...k.getImageData(0, 0, 1, 1).data].slice(0, 3);
           };
           const h = g.querySelector(":scope > .tab-group-label-container").getBoundingClientRect();
           const rtl = getComputedStyle(g).direction === "rtl";
           const x = rtl ? h.right - 4 : h.left + 4;
           return { row: read(x, h.top + h.height / 2), bg: read(rtl ? h.right + 3 : h.left - 3, h.top + h.height / 2),
             under: read(x, h.bottom + 2) };
         })();`,
      );
      d[`${pass} folded`] = folded;
      await shot(m, `plate-${pass}-folded`);
      if (apart(folded.row, folded.bg) < 10) {
        bad(`${pass}: a folded folder's row lost its colour`, folded);
      }
      if (apart(folded.under, folded.bg) > 6) {
        bad(`${pass}: a folded folder draws a plate under its row`, folded);
      }
    });
  }
}

// ------------------------------------------------------------ U3 band

/** The pixels the band check reads, named. */
export interface BandRead {
  bg: Px;
  /** The band between the tile and the first pill, on the column. */
  band: Px;
  /** On the column, in each gap between two pills and under the last one. */
  gaps: Px[];
  /** Down the band's start and end edges (1 px in), below the tile. */
  edges: Px[];
  /** Just outside the band's edges (2 px out), from the tile down. */
  outside: Px[];
  /** The same two columns beside the loose row above the folder. */
  outsideRef: Px[];
  /** The two corners at the tile's foot, which the band fills. */
  foot: Px[];
  /** The band's bottom corners. */
  corners: Px[];
  /** The tile, open and folded. */
  tile: Px;
  foldedTile: Px;
}

/**
 * What is wrong with the icons-only band (U3): it is there under the tile,
 * the same colour in every gap down to the last tab and along both edges,
 * nothing past its edges, rounded at its end, and the tile on it looks as
 * it does folded.
 */
export function bandFaults14(x: BandRead): string[] {
  const out: string[] = [];
  if (apart(x.band, x.bg) < 6) {
    return [`no band under the tile (${x.band} on ${x.bg})`];
  }
  const gap = x.gaps.findIndex((p) => apart(p, x.band) > 8);
  if (gap >= 0) {
    out.push(`the band breaks at gap ${gap} (${x.gaps[gap]}, band ${x.band})`);
  }
  const edge = x.edges.findIndex((p) => apart(p, x.bg) < 4);
  if (edge >= 0) out.push(`the band is narrower than the tile (edge ${edge})`);
  if (x.outside.some((p, i) => apart(p, x.outsideRef[i % 2]) > 6)) {
    out.push("the band is wider than the tile");
  }
  if (x.foot.some((p) => apart(p, x.band) > apart(p, x.bg))) {
    out.push("the band leaves the corners at the tile's foot open");
  }
  if (x.corners.some((p) => apart(p, x.band) < apart(p, x.bg))) {
    out.push("the band's end is not rounded");
  }
  if (apart(x.tile, x.foldedTile) > 10) {
    out.push(
      `the tile on the band ${x.tile} does not look as folded ${x.foldedTile}`,
    );
  }
  return out;
}

/** U3: the open folder's band in icons only. */
export async function checkFolderBand(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-band",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/folders.css",
      ),
    );
  for (const theme of ["day", "night"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async (m) => {
      for (const [n, selectIn] of [[1, false], [2, true], [5, true]] as const) {
        const tag = `${theme}, ${n} tab${n > 1 ? "s" : ""}${
          selectIn ? ", one selected" : ""
        }`;
        await run(m, FOLDER_SETUP, [n, selectIn, "#2f8f5b"]);
        await run(
          m,
          `return (async () => { const st = SidebarController.getUIState();
             if (st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: false });
             return true; })();`,
        );
        await sleep(1200);
        const x = await run<FolderBoxes>(m, FOLDER_BOXES);
        const tile = x.tile, last = x.tabs[x.tabs.length - 1];
        const cx = (tile.l + tile.r) / 2;
        const r = x.radius;
        const ys: number[] = [];
        for (let y = tile.b + 1; y <= last.b - r; y += 2) ys.push(y);
        const gapYs = [
          ...x.tabs.map((t) => t.pill.t - 2),
          last.pill.b + 2,
        ];
        const pts = [
          [tile.l - 5, (tile.t + tile.b) / 2],
          [cx, tile.b + 2],
          ...gapYs.map((y) => [cx, y]),
          ...ys.flatMap((y) => [[tile.l + 1, y], [tile.r - 1.5, y]]),
          ...ys.flatMap((y) => [[tile.l - 2, y], [tile.r + 1.5, y]]),
          [tile.l + 0.5, last.b - 0.6],
          [tile.r - 1, last.b - 0.6],
          [tile.l + 3, (tile.t + tile.b) / 2],
          [tile.l - 2, (x.above.t + x.above.b) / 2],
          [tile.r + 1.5, (x.above.t + x.above.b) / 2],
          [tile.l + 0.5, tile.b - 0.6],
          [tile.r - 1, tile.b - 0.6],
        ];
        const px = await pixels(m, pts);
        let k = 0;
        const read: BandRead = {
          bg: px[k++],
          band: px[k++],
          gaps: gapYs.map(() => px[k++]),
          edges: ys.flatMap(() => [px[k++], px[k++]]),
          outside: ys.flatMap(() => [px[k++], px[k++]]),
          corners: [px[k++], px[k++]],
          tile: px[k++],
          outsideRef: [px[k++], px[k++]],
          foot: [px[k++], px[k++]],
          foldedTile: [0, 0, 0],
        };
        // The same tile folded, a loose tab selected.
        read.foldedTile = (await run<Px[]>(
          m,
          `return (async () => {
             const { g, after } = window.__rc14;
             const was = gBrowser.selectedTab;
             gBrowser.selectedTab = after;
             g.collapsed = true;
             await new Promise((r) => setTimeout(r, 900));
             const t = g.querySelector(".tab-group-label").getBoundingClientRect();
             const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
             c.width = c.height = 1;
             const k = c.getContext("2d");
             k.drawWindow(window, Math.floor(t.left + 3), Math.floor(t.top + t.height / 2), 1, 1, "rgb(255,0,255)");
             const px = [...k.getImageData(0, 0, 1, 1).data].slice(0, 3);
             g.collapsed = false;
             gBrowser.selectedTab = was;
             await new Promise((r) => setTimeout(r, 700));
             return [px];
           })();`,
        ))[0];
        const faults = bandFaults14(read);
        const got: Record<string, unknown> = { boxes: x, read };
        if (selectIn) {
          const p = await run<Record<string, Px>>(m, PILLS);
          got.pills = p;
          if (apart(p.mid, p.normal) > 12) {
            faults.push(
              `the selected pill ${p.mid} is not the normal selected pill ${p.normal}`,
            );
          }
        }
        d[tag] = got;
        await shot(m, `band-${theme}-${n}`);
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, got);
        await run(
          m,
          `return (async () => { const st = SidebarController.getUIState();
             if (!st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: true });
             return true; })();`,
        );
        await sleep(800);
      }
    });
  }
}

// ------------------------------------------------------------ U4 top bar

/** The top bar's and the page card's boxes and looks, and the card's corner. */
const TOPBAR = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const tb = document.getElementById("navigator-toolbox");
  const card = document.getElementById("tabbrowser-tabbox");
  const s = getComputedStyle(tb);
  return { win: innerWidth, toolbox: r(tb), card: r(card), dpr: devicePixelRatio,
    bar: { shadow: s.boxShadow, radius: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => parseFloat(v) || 0),
      bg: s.backgroundColor, after: getComputedStyle(tb, "::after").backgroundImage, opacity: Number(s.opacity) },
    cardRadius: parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0,
    inset: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hune-peek-inset")) || 4 };`;

interface Topbar {
  win: number;
  toolbox: B;
  card: B;
  dpr: number;
  bar: {
    shadow: string;
    radius: number[];
    bg: string;
    after: string;
    opacity: number;
  };
  cardRadius: number;
  inset: number;
}

/**
 * What is wrong with the top bar pushing the page (U4): it is flush with
 * the window's top and sides and has no look of its own (no shadow, ring,
 * rounding, background or inverse corners); the page card stands 4 px under
 * it with rounded corners; while they slide the two never overlap
 * (`overlap`, the most the card's top went above the bar's bottom).
 */
export function pushFaults(x: Topbar, overlap: number): string[] {
  const out: string[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  if (x.bar.opacity < 0.99) out.push("the top bar is not shown");
  if (
    !near(x.toolbox.t, 0) || !near(x.toolbox.l, 0) || !near(x.toolbox.r, x.win)
  ) {
    out.push(
      `the top bar is not flush with the window (${x.toolbox.l}, ${x.toolbox.t}, ${x.toolbox.r} of ${x.win})`,
    );
  }
  if (x.bar.shadow !== "none") {
    out.push(`the top bar has a shadow or ring (${x.bar.shadow})`);
  }
  if (x.bar.radius.some((v) => v > 0)) {
    out.push(`the top bar is rounded (${x.bar.radius})`);
  }
  if (!/rgba\(0, 0, 0, 0\)|transparent/.test(x.bar.bg)) {
    out.push(`the top bar has a background of its own (${x.bar.bg})`);
  }
  if (/radial-gradient/.test(x.bar.after)) {
    out.push("the top bar still hangs inverse corners");
  }
  if (!near(x.card.t - x.toolbox.b, 4)) {
    out.push(
      `the page card is ${x.card.t - x.toolbox.b} px under the top bar, not 4`,
    );
  }
  if (x.cardRadius < 8) {
    out.push(`the page card's corners are not rounded (${x.cardRadius})`);
  }
  if (overlap > 0.5) {
    out.push(
      `the page card went ${overlap} px under the top bar while sliding`,
    );
  }
  return out;
}

/** U4: the top bar's peek pushes the page card, flat; or floats. */
export async function checkTopbarPush(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "topbar-push",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  for (const theme of ["day", "night"]) {
    await withHune(bin, {
      "hune.theme.mode": theme,
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
    }, async (m) => {
      await run(
        m,
        `gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<body style='background:#fff;margin:0'>page</body>"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
      );
      await sleep(1200);
      const rest = await run<Topbar>(m, TOPBAR);
      // Every frame of the slide: how far the card's top goes above the
      // bar's bottom (the bar shown).
      const overlap = await run<number>(
        m,
        `return new Promise((ok) => {
           const tb = document.getElementById("navigator-toolbox");
           const card = document.getElementById("tabbrowser-tabbox");
           let worst = -1e9;
           const t0 = performance.now();
           document.documentElement.setAttribute("hune-topbar-peek", "");
           const step = () => {
             if (Number(getComputedStyle(tb).opacity) > 0.02) {
               worst = Math.max(worst, tb.getBoundingClientRect().bottom - card.getBoundingClientRect().top);
             }
             if (performance.now() - t0 < 700) requestAnimationFrame(step); else ok(Math.round(worst * 10) / 10);
           };
           requestAnimationFrame(step);
         });`,
      );
      await sleep(300);
      const push = await run<Topbar>(m, TOPBAR);
      // The card's ring painted red, then the screen read: one red line on
      // each side; the bar shows none; the card's top corner shows the frame.
      await run(
        m,
        `document.documentElement.style.setProperty("--hune-card-ring", "rgb(255, 0, 0)"); return true;`,
      );
      await sleep(200);
      const img = await decodePng(await m.takeScreenshot({ full: false }));
      await run(
        m,
        `document.documentElement.style.removeProperty("--hune-card-ring"); return true;`,
      );
      await shot(m, `topbar-push-${theme}`);
      const sides = ringSides(
        img,
        [push.card.l, push.card.t, push.card.r, push.card.b],
        push.dpr,
      );
      const at = (x: number, y: number): Px => {
        const i =
          (Math.floor(y * push.dpr) * img.width + Math.floor(x * push.dpr)) * 4;
        return [img.data[i], img.data[i + 1], img.data[i + 2]];
      };
      const red = (p: Px) => p[0] >= 180 && p[1] <= 90 && p[2] <= 90;
      const barRed = [0, 0.25, 0.5, 0.75, 1].map((k) =>
        at(
          Math.min(push.win - 1, push.toolbox.l + k * (push.win - 1)),
          push.toolbox.b - 1,
        )
      ).concat([
        at(1, (push.toolbox.t + push.toolbox.b) / 2),
        at(push.win - 2, (push.toolbox.t + push.toolbox.b) / 2),
      ])
        .filter(red).length;
      const corner = at(push.card.l + 1, push.card.t + 1);
      const inner = at(
        push.card.l + push.cardRadius + 4,
        push.card.t + push.cardRadius + 4,
      );
      const frame = at(push.card.l - 3, push.card.t + 40);
      const faults = pushFaults(push, overlap);
      for (const side of ["top", "bottom", "start", "end"]) {
        const s = ringOnSide(sides[side] as Px[]);
        if (s.lines !== 1) {
          faults.push(
            `the page card has ${s.lines} ring line(s) on its ${side} side`,
          );
        }
      }
      if (barRed) {
        faults.push(
          `the pushing top bar draws a ring (${barRed} red pixels at its edges)`,
        );
      }
      if (apart(corner, inner) < apart(corner, frame)) {
        faults.push(
          `the page card's top corner is square (${corner}; page ${inner}, frame ${frame})`,
        );
      }
      d[`${theme} push`] = {
        rest: rest.card,
        push,
        overlap,
        corner,
        inner,
        frame,
        barRed,
        sides,
      };
      if (faults.length) {
        bad(`${theme}, pushing: ${faults.join("; ")}`, d[`${theme} push`]);
      }
      // Floating: the RC11 card over the page, the page card still.
      await run(
        m,
        `Services.prefs.setStringPref("hune.compact.sidebarMode", "float"); return true;`,
      );
      await sleep(900);
      const float = await run<Topbar>(m, TOPBAR);
      await shot(m, `topbar-float-${theme}`);
      d[`${theme} float`] = float;
      const ff: string[] = [];
      if (Math.abs(float.card.t - rest.card.t) > 1) {
        ff.push(`the page card moved (${rest.card.t} to ${float.card.t})`);
      }
      if (
        Math.abs(float.toolbox.t - float.inset) > 1 ||
        Math.abs(float.toolbox.l - float.inset) > 1
      ) {
        ff.push("the floating top bar is not inset from the window's edges");
      }
      if (float.bar.radius[0] < 12 || float.bar.shadow === "none") {
        ff.push("the floating top bar is not a card");
      }
      if (ff.length) {
        bad(`${theme}, floating: ${ff.join("; ")}`, float);
      }
      await run(
        m,
        `Services.prefs.setStringPref("hune.compact.sidebarMode", "push"); document.documentElement.removeAttribute("hune-topbar-peek"); return true;`,
      );
      await sleep(600);
    });
  }
}

// ------------------------------------------------------------ icons peek

/** The sidebar, the page card and the selected tab, as the window lays them. */
const PEEK_READ = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const sb = document.getElementById("sidebar-container");
  return { win: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
    sidebar: r(sb), card: r(document.getElementById("tabbrowser-tabbox")), tab: r(gBrowser.selectedTab),
    shown: Number(getComputedStyle(sb).opacity),
    expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded") };`;

export interface PeekRead {
  win: { w: number; h: number };
  dpr: number;
  sidebar: B;
  card: B;
  tab: B;
  shown: number;
  expanded: boolean;
}

/** Whether the sidebar stands on the window's right. */
function onRight(x: PeekRead): boolean {
  return x.sidebar.l + x.sidebar.r > x.win.w;
}

/**
 * Where the glow is read: three columns of the icons-only sidebar (the
 * window's edge, the gutter before the pills, the gutter after them) at
 * four heights over the window's foot, the glow's corner, in CSS px.
 */
export function glowPoints(x: PeekRead): number[][] {
  const w = x.sidebar.r - x.sidebar.l;
  const right = onRight(x);
  const out: number[][] = [];
  for (const inset of [1, 4, w - 5]) {
    const px = right ? x.win.w - 1 - inset : inset;
    for (const up of [2, 12, 60, 200]) out.push([px, x.win.h - up]);
  }
  return out;
}

/** The most the glow may differ from the layout's, summed over R, G, B. */
export const GLOW_TOLERANCE = 8;

/**
 * What is wrong with the icons-only sidebar pushing the page (RC14,
 * Thomas's last test) against the icons-only layout: its width, its edge
 * on the window, the page card's edge on its side, the selected tab's pill,
 * its foot at the window's, and the glow's pixels behind it at the same
 * points (`normalPx`, `peekPx`, read at glowPoints of the layout).
 */
export function iconsPeekFaults(
  normal: PeekRead,
  peek: PeekRead,
  normalPx: Px[],
  peekPx: Px[],
): string[] {
  const out: string[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
  const right = onRight(normal);
  const width = (x: PeekRead) => x.sidebar.r - x.sidebar.l;
  if (normal.expanded || peek.expanded) {
    out.push("the sidebar is not icons only");
  }
  if (peek.shown < 0.99) out.push("the sidebar does not peek");
  if (!near(width(peek), width(normal))) {
    out.push(
      `the peeking column is ${width(peek)} px wide, the icons-only sidebar ${
        width(normal)
      } px`,
    );
  }
  const edge = (x: PeekRead) => right ? x.win.w - x.sidebar.r : x.sidebar.l;
  if (!near(edge(peek), edge(normal))) {
    out.push(
      `the peeking column stands ${
        edge(peek)
      } px from the window's edge, the icons-only sidebar ${edge(normal)} px`,
    );
  }
  const card = (x: PeekRead) => right ? x.win.w - x.card.r : x.card.l;
  if (!near(card(peek), card(normal))) {
    out.push(
      `the pushed page card starts ${
        card(peek)
      } px from the sidebar's edge of the window, ${
        card(normal)
      } px in the icons-only layout`,
    );
  }
  if (!near(peek.tab.l, normal.tab.l) || !near(peek.tab.r, normal.tab.r)) {
    out.push(
      `the selected tab's pill is at ${peek.tab.l}-${peek.tab.r}, ${normal.tab.l}-${normal.tab.r} in the layout`,
    );
  }
  if (!near(peek.sidebar.b, peek.win.h)) {
    out.push(
      `the peeking column ends ${
        peek.win.h - peek.sidebar.b
      } px above the window's foot`,
    );
  }
  const off = normalPx.map((p, i) => apart(p, peekPx[i] ?? [0, 0, 0]));
  const worst = Math.max(0, ...off);
  if (worst > GLOW_TOLERANCE) {
    out.push(
      `the glow behind the peeking column differs from the layout's by up to ${worst} (${
        off.join(",")
      })`,
    );
  }
  return out;
}

/**
 * RC14 (Thomas's last test): compact mode with the sidebar icons only, the
 * column pushing the page. It was 12 px wider than the icons-only sidebar
 * (half a gap from the window's edge, a gap from the page card) and its
 * glow stopped in bands at its sides and a gap above the window's foot.
 * Measured against the icons-only layout in the same window: compact
 * "full" and "left", day, night, the sidebar on the right, right to left;
 * and the full sidebar's peek kept as it was.
 */
export async function checkIconsPeek(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "icons-peek",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  const passes: [string, Record<string, string | boolean>][] = [
    ["day", { "hune.theme.mode": "day" }],
    ["night", { "hune.theme.mode": "night" }],
    ["right", { "hune.theme.mode": "day", "sidebar.position_start": false }],
    ["rtl", { "hune.theme.mode": "night", "intl.locale.requested": "ar" }],
  ];
  const expand = (open: boolean) =>
    `return (async () => { const st = SidebarController.getUIState();
       if (st.launcherExpanded !== ${open}) await SidebarController.updateUIState({ ...st, launcherExpanded: ${open} });
       return true; })();`;
  for (const [pass, prefs] of passes) {
    await withHune(bin, prefs, async (m) => {
      await run(
        m,
        `gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<body style='background:#fff;margin:0'>page</body>"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
      );
      await run(m, expand(false));
      await sleep(1500);
      const glow = async (x: PeekRead): Promise<Px[]> => {
        const img = await decodePng(await m.takeScreenshot({ full: false }));
        return glowPoints(x).map(([px, py]) => {
          const i =
            (Math.floor(py * x.dpr) * img.width + Math.floor(px * x.dpr)) * 4;
          return [img.data[i], img.data[i + 1], img.data[i + 2]];
        });
      };
      const normal = await run<PeekRead>(m, PEEK_READ);
      const normalPx = await glow(normal);
      await shot(m, `icons-peek-${pass}-layout`);
      const peekIn = async (mode: string) => {
        await run(
          m,
          `Services.prefs.setStringPref("hune.compact.mode", "${mode}"); Services.prefs.setBoolPref("hune.compact.enabled", true);
           document.documentElement.removeAttribute("hune-topbar-peek"); return true;`,
        );
        await sleep(1300);
        await run(
          m,
          `document.documentElement.setAttribute("hune-sidebar-peek", ""); return true;`,
        );
        await sleep(1000);
        return await run<PeekRead>(m, PEEK_READ);
      };
      for (const mode of ["full", "left"]) {
        const peek = await peekIn(mode);
        // The glow is read where the layout has it: the same window.
        const peekPx = await glow({ ...peek, sidebar: normal.sidebar });
        await shot(m, `icons-peek-${pass}-${mode}`);
        d[`${pass} ${mode}`] = { normal, peek, normalPx, peekPx };
        const faults = iconsPeekFaults(normal, peek, normalPx, peekPx);
        if (normal.win.w !== peek.win.w || normal.win.h !== peek.win.h) {
          faults.push("the window changed size between the reads");
        }
        if (faults.length) {
          bad(
            `${pass}, compact ${mode}: ${faults.join("; ")}`,
            d[`${pass} ${mode}`],
          );
        }
        await run(
          m,
          `document.documentElement.removeAttribute("hune-sidebar-peek"); Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
        );
        await sleep(1300);
      }
      // The full sidebar's peek is as it was (RC12, B14): half a gap in from
      // the window's edge, the page card a gap after it, the card's height.
      if (pass === "day" || pass === "rtl") {
        await run(m, expand(true));
        await sleep(1200);
        const full = await peekIn("full");
        await shot(m, `icons-peek-${pass}-full-sidebar`);
        d[`${pass} full sidebar`] = full;
        const right = onRight(full);
        const edge = right ? full.win.w - full.sidebar.r : full.sidebar.l;
        const gap = right
          ? full.sidebar.l - full.card.r
          : full.card.l - full.sidebar.r;
        if (
          !full.expanded || Math.abs(edge - 4) > 0.5 ||
          // 6 px: the window's gap since the UX round (07-5, frame.css).
          Math.abs(gap - 6) > 0.5 ||
          Math.abs(full.sidebar.b - full.card.b) > 0.5
        ) {
          bad(`${pass}: the full sidebar's peek moved`, { full, edge, gap });
        }
      }
    });
  }
}

// ------------------------------------------------------------ U5 drop

/** Rows of the open folder where they lie without the drag's shift. */
const DROP_ROWS = `
  const { g } = window.__rc14;
  const shift = (el) => { const m = /translateY\\((-?[\\d.]+)px\\)/.exec(el.style.transform || ""); return m ? Number(m[1]) : 0; };
  const row = (el) => { const b = el.getBoundingClientRect(); const s = shift(el); return { top: b.top - s, bottom: b.bottom - s }; };
  return { header: row(g.querySelector(":scope > .tab-group-label-container")),
    tabs: g.tabs.filter((t) => !t.hidden).map(row) };`;

/** Moves the loose tab next to a folder's tab as Firefox's drop does. */
const DROP_APPLY = `
  const [index, before] = arguments;
  const { g, before: loose } = window.__rc14;
  const target = g.tabs.filter((t) => !t.hidden)[index];
  if (before) gBrowser.moveTabsBefore([loose], target); else gBrowser.moveTabsAfter([loose], target);
  const into = loose.group === g;
  gBrowser.moveTabsBefore([loose], g);
  return { into, back: loose.group == null };`;

/** Moves the real cursor and presses or releases the left button, in steps. */
async function cursorDrag(path: number[][], holdMs: number): Promise<void> {
  const lines = [
    `Add-Type -Namespace HuneQa14 -Name Mouse -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);'`,
  ];
  const [x0, y0] = path[0];
  lines.push(
    `[void][HuneQa14.Mouse]::SetCursorPos(${x0}, ${y0}); Start-Sleep -Milliseconds 150`,
  );
  lines.push(
    `[HuneQa14.Mouse]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero); Start-Sleep -Milliseconds 120`,
  );
  for (const [x, y] of path.slice(1)) {
    lines.push(
      `[void][HuneQa14.Mouse]::SetCursorPos(${x}, ${y}); Start-Sleep -Milliseconds 35`,
    );
  }
  lines.push(`Start-Sleep -Milliseconds ${holdMs}`);
  lines.push(
    `[HuneQa14.Mouse]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`,
  );
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", lines.join("; ")],
    stdout: "null",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
}

/** U5: a tab dropped on an open folder's plate goes into it. */
export async function checkFolderDrop(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-drop",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "browser-features/chrome/common/hune-tabs/drop.ts",
      ),
    );
  const real = realPointer() === null;
  d.real = real;
  await withHune(bin, {}, async (m) => {
    await run(m, FOLDER_SETUP, [3, false, "#2f8f5b"]);
    // 1. The places, from the real layout: the folder's row (its top
    // quarter too, where Firefox drops before the folder), each tab, each
    // gap, the lower part of its last tab; none above or below the plate.
    const rows = await run<DropFolder>(m, DROP_ROWS);
    d.rows = rows;
    const last = rows.tabs[rows.tabs.length - 1];
    const h = rows.header;
    const probes: [string, number, boolean][] = [
      ["the folder's row, top quarter", h.top + (h.bottom - h.top) / 4, true],
      ["the folder's row, middle", (h.top + h.bottom) / 2, true],
      ["between the row and the first tab", h.bottom + 0.5, true],
      ["the first tab", (rows.tabs[0].top + rows.tabs[0].bottom) / 2, true],
      ["the last tab, lower part", last.bottom - 3, true],
      ["above the plate", h.top - 4, false],
      ["below the plate", last.bottom + 6, false],
    ];
    const seen: Record<string, unknown> = {};
    for (const [what, y, inside] of probes) {
      const at = folderDropAt(y, [rows]);
      let applied: { into: boolean; back: boolean } | null = null;
      if (at) applied = await run(m, DROP_APPLY, [at.tab, at.before]);
      seen[what] = { y, at, applied };
      if (inside && (!at || !applied?.into)) {
        bad(`a drop on ${what} does not go into the folder`, seen[what]);
      }
      if (!inside && at) bad(`a drop ${what} goes into the folder`, seen[what]);
    }
    d.places = seen;
    if (!real) {
      d.drag = "a real drag moves the cursor: CI runner only";
      return;
    }
  }, false);
  if (!real) return;
  // 2. On the CI, real drags with the Windows cursor, in a real window.
  await withHune(bin, {}, async (m) => {
    await run(m, FOLDER_SETUP, [3, false, "#2f8f5b"]);
    await activate();
    await run(
      m,
      `window.__rc14Drag = { over: 0, drop: 0 };
       const s = gBrowser.tabContainer;
       s.addEventListener("dragover", () => window.__rc14Drag.over++, true);
       s.addEventListener("drop", () => window.__rc14Drag.drop++, true);
       return true;`,
    );
    const screen = async (sel: string, fy: number) =>
      await run<number[]>(
        m,
        `const [sel, fy] = arguments;
         window.focus();
         const { g, before } = window.__rc14;
         const el = sel === "loose" ? before : sel === "after" ? window.__rc14.after : sel === "header" ? g.querySelector(":scope > .tab-group-label-container") : g.tabs[g.tabs.length - 1];
         const b = el.getBoundingClientRect();
         return [Math.round((mozInnerScreenX + b.left + Math.min(60, b.width / 2)) * devicePixelRatio),
           Math.round((mozInnerScreenY + b.top + b.height * fy) * devicePixelRatio)];`,
        [sel, fy],
      );
    const drags: [string, string, number][] = [
      ["onto the folder's row, top quarter", "header", 0.25],
      ["onto the lower part of the folder's last tab", "last", 0.85],
      // The control: a drop on the loose row under the folder stays out.
      ["onto the loose row under the folder", "after", 0.5],
    ];
    const results: Record<string, unknown> = {};
    for (const [what, target, fy] of drags) {
      const from = await screen("loose", 0.5);
      const to = await screen(target, fy);
      const path: number[][] = [from];
      for (let k = 1; k <= 3; k++) path.push([from[0], from[1] + k * 4]);
      for (let k = 1; k <= 16; k++) {
        path.push([
          Math.round(from[0] + (to[0] - from[0]) * k / 16),
          Math.round(from[1] + 12 + (to[1] - from[1] - 12) * k / 16),
        ]);
      }
      await cursorDrag(path, 500);
      await sleep(900);
      const r = await run<Record<string, unknown>>(
        m,
        `const { g, before } = window.__rc14;
         const out = { into: before.group === g, events: { ...window.__rc14Drag } };
         window.__rc14Drag = { over: 0, drop: 0 };
         gBrowser.moveTabsBefore([before], g);
         return out;`,
      );
      results[what] = r;
      await shot(m, `drop-${target}`);
      const ev = r.events as { over: number; drop: number };
      if (!ev.over) {
        results[`${what}, note`] = "no native drag started";
        continue;
      }
      if (target === "after" && r.into) {
        bad(`a real drag ${what} puts the tab into the folder`, r);
      } else if (target !== "after" && !r.into) {
        bad(`a real drag ${what} does not put the tab into the open folder`, r);
      }
    }
    d.drags = results;
    if (Object.keys(results).some((k) => k.endsWith("note"))) {
      d.drag = "some native drags did not start on the runner (see drags)";
    }
  }, true);
}

// ------------------------------------------------------------ U6 history

/**
 * Rows of a panel's pixels, between `top` and `bottom` (device px of the
 * image), that are a rule: across the middle 60 % of the panel nearly every
 * pixel the same colour and that colour apart from the panel's.
 */
export function ruleRows(
  img: Image,
  box: { l: number; r: number; top: number; bottom: number },
  bg: Px,
): number[] {
  const out: number[] = [];
  const x0 = Math.round(box.l + (box.r - box.l) * 0.2);
  const x1 = Math.round(box.r - (box.r - box.l) * 0.2);
  for (let y = Math.round(box.top); y < Math.round(box.bottom); y++) {
    const row: Px[] = [];
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      row.push([img.data[i], img.data[i + 1], img.data[i + 2]]);
    }
    const first = row[0];
    const same = row.filter((p) => apart(p, first) <= 6).length / row.length;
    if (same >= 0.9 && apart(first, bg) >= 6) out.push(y);
  }
  return out;
}

/** Opens the History submenu; the elements drawing a rule above its first item. */
const HISTORY = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    PanelUI.hide();
    await wait(300);
    await PanelUI.show();
    await wait(600);
    document.getElementById("hune-appmenu-history").doCommand();
    await wait(1000);
    const view = document.getElementById("hune-appmenu-historyView");
    const body = view.querySelector(".panel-subview-body");
    const back = body.querySelector(".hune-appmenu-back");
    const first = [...body.children].find((e) => e !== back && e.getBoundingClientRect().height > 0);
    const panel = document.getElementById("appMenu-popup");
    const pr = panel.getBoundingClientRect();
    const fr = first.getBoundingClientRect();
    const br = back.getBoundingClientRect();
    const vr = view.getBoundingClientRect();
    const alpha = (c) => { const m = /rgba?\\(([^)]+)\\)/.exec(c); if (!m) return 0; const p = m[1].split(",").map(Number); return p.length > 3 ? p[3] : 1; };
    const rules = [];
    for (const el of [view, ...view.querySelectorAll("*")]) {
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility !== "visible") continue;
      const b = el.getBoundingClientRect();
      if (b.width < 20 || b.height <= 0 || b.top < pr.top - 1 || b.bottom > fr.top + 0.5) continue;
      const line = (el.localName === "toolbarseparator" || b.height <= 3) && alpha(s.backgroundColor) > 0;
      const border = ["Top", "Bottom"].some((k) => parseFloat(s["border" + k + "Width"]) >= 0.5 && alpha(s["border" + k + "Color"]) > 0);
      const shadow = /inset/.test(s.boxShadow) && el !== view;
      if (line || border || shadow) rules.push({ el: el.id || el.className || el.localName, top: b.top, h: b.height, bg: s.backgroundColor });
    }
    const screen = panel.getOuterScreenRect();
    // The panel's surface colour, resolved by a probe in the view.
    const probe = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    probe.style.cssText = "position:absolute;width:1px;height:1px;background-color:var(--arrowpanel-background, var(--panel-background))";
    view.append(probe);
    const surface = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { surface, rules, first: first.className || first.localName, firstTop: fr.top - pr.top, backBottom: br.bottom - pr.top,
      backTop: br.top - pr.top, viewTop: vr.top - pr.top, panel: { x: screen.left, y: screen.top, w: screen.width, h: screen.height }, dpr: devicePixelRatio,
      bg: getComputedStyle(view).backgroundColor,
      headers: [...view.querySelectorAll(":scope > .panel-header, :scope > toolbarseparator")].map((e) => ({ el: e.localName, display: getComputedStyle(e).display })) };
  })();`;

interface History {
  rules: { el: string; top: number; h: number }[];
  first: string;
  firstTop: number;
  backTop: number;
  backBottom: number;
  viewTop: number;
  surface: string;
  panel: { x: number; y: number; w: number; h: number };
  dpr: number;
}

/** Brings the Hune window to the front (CI only: no foreground lock there). */
export async function activate(): Promise<void> {
  const script = [
    `Add-Type -Namespace HuneQa14 -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, System.IntPtr e);'`,
    `$w = Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1`,
    `if ($w) { [HuneQa14.Win]::keybd_event(0x12, 0, 0, [System.IntPtr]::Zero); [void][HuneQa14.Win]::SetForegroundWindow($w.MainWindowHandle); [HuneQa14.Win]::keybd_event(0x12, 0, 2, [System.IntPtr]::Zero) }`,
  ].join("; ");
  await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "null",
    stderr: "null",
  }).output();
  await sleep(400);
}

/** Copies a rectangle of the screen (device px) to a PNG. */
export async function screenPng(x: number, y: number, w: number, h: number) {
  const file = path.join(OUT, "shots", `rc14-screen-${Date.now()}.png`);
  Deno.mkdirSync(path.dirname(file), { recursive: true });
  const script = `Add-Type -AssemblyName System.Drawing; ` +
    `$b = New-Object System.Drawing.Bitmap ${w}, ${h}; ` +
    `[System.Drawing.Graphics]::FromImage($b).CopyFromScreen(${x}, ${y}, 0, 0, $b.Size); ` +
    `$b.Save('${
      file.replace(/'/g, "''")
    }', [System.Drawing.Imaging.ImageFormat]::Png)`;
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "null",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  return file;
}

// ------------------------------------------------------------ Ctrl+Tab

/**
 * The lines a scan across an edge crosses (one sample per CSS px): runs of at most 2 pixels that
 * stand out from the pixels on both sides of them, both lighter or both
 * darker (a shadow's gradient is never one). One clean border is one.
 */
export function ringLines(px: Px[], tol = 12): number[] {
  const lum = (p: Px) => p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11;
  const runs: { at: number; n: number; p: Px }[] = [];
  for (const [i, p] of px.entries()) {
    const last = runs.at(-1);
    if (last && apart(last.p, p) <= tol) last.n++;
    else runs.push({ at: i, n: 1, p });
  }
  const out: number[] = [];
  for (let i = 1; i < runs.length - 1; i++) {
    const [a, r, b] = [runs[i - 1], runs[i], runs[i + 1]];
    if (r.n > 2 || apart(r.p, a.p) <= tol || apart(r.p, b.p) <= tol) continue;
    const up = lum(r.p) > lum(a.p) && lum(r.p) > lum(b.p);
    const down = lum(r.p) < lum(a.p) && lum(r.p) < lum(b.p);
    if (up || down) out.push(r.at);
  }
  return out;
}

/**
 * Opens Firefox's Ctrl+Tab panel (the previews of the tabs) or the list of
 * all tabs, five tabs open, and reads where they are on the screen and the
 * styles that could draw a line on their edges.
 */
const CTRLTAB = `
  const [mode] = arguments;
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    if (!window.__ctTabs) {
      window.__ctTabs = [];
      for (const [i, c] of ["#e8d5c4", "#c9d8c5", "#d4cde6", "#f0e0b0", "#c4d8e8"].entries()) {
        window.__ctTabs.push(gBrowser.addTrustedTab("data:text/html,<title>Tab " + (i + 1) + "</title><body style='margin:0;background:" + c + "'><h1>Tab " + (i + 1) + "</h1>"));
      }
      await wait(1500);
      for (const t of window.__ctTabs) { gBrowser.selectedTab = t; await wait(300); }
    }
    let panel;
    if (mode === "previews") {
      ctrlTab.readPref();
      ctrlTab.open();
      panel = document.getElementById("ctrlTab-panel");
    } else {
      // Without a list of all tabs to open (no tab strip button), Firefox
      // hides "List all tabs" and Ctrl+Shift+Tab has nothing to show.
      if (!gTabsPanel.canOpen) return { skipped: "gTabsPanel.canOpen is false: no list of all tabs" };
      gTabsPanel.showAllTabsPanel(null, "hune-qa");
      await wait(300);
      panel = document.getElementById("allTabsMenu-allTabsView")?.closest("panel");
    }
    for (let i = 0; i < 40 && panel?.state !== "open"; i++) await wait(100);
    await wait(500);
    if (panel?.state !== "open") return { error: "not open", state: panel?.state ?? null };
    const pr = panel.getBoundingClientRect();
    const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left - pr.left, t: b.top - pr.top, r: b.right - pr.left, b: b.bottom - pr.top }; };
    const style = (e) => { if (!e) return null; const s = getComputedStyle(e);
      return { border: s.borderTopWidth + " " + s.borderTopStyle + " " + s.borderTopColor, outline: s.outlineWidth + " " + s.outlineStyle + " " + s.outlineColor,
        shadow: s.boxShadow, text: s.textShadow, bg: s.backgroundColor, radius: s.borderTopLeftRadius, appearance: s.appearance }; };
    const content = panel.shadowRoot?.querySelector("[part~='content']");
    const sel = mode === "previews" ? document.activeElement?.closest?.(".ctrlTab-preview") : null;
    const tile = sel?.querySelector(".ctrlTab-preview-inner") ?? null;
    const screen = panel.getOuterScreenRect();
    return { mode, state: panel.state, dpr: devicePixelRatio,
      screen: { x: screen.left, y: screen.top, w: screen.width, h: screen.height },
      panel: style(panel), content: style(content), contentBox: box(content),
      tile: box(tile), tileStyle: style(tile), preview: style(sel),
      canvas: style(sel?.querySelector(".ctrlTab-canvas")), favicon: style(sel?.querySelector(".ctrlTab-favicon")),
      label: style(sel?.querySelector(".ctrlTab-label")), showAll: style(document.getElementById("ctrlTab-showAll")) };
  })();`;

interface CtrlTabRead {
  error?: string;
  skipped?: string;
  mode: string;
  dpr: number;
  screen: { x: number; y: number; w: number; h: number };
  contentBox: B | null;
  tile: B | null;
  [k: string]: unknown;
}

/** How many separate red lines a scan crosses (a ring painted red). */
export function redRuns(px: Px[]): number {
  let n = 0, prev = false;
  for (const p of px) {
    const red = p[0] >= 180 && p[1] <= 90 && p[2] <= 90;
    if (red && !prev) n++;
    prev = red;
  }
  return n;
}

/**
 * The pixels across the panel's edges and the selected tile's, read on a
 * screen copy taken `pad` device px around the panel, one per CSS px.
 */
export function ctrlTabScans(
  img: Image,
  x: { contentBox: B | null; tile: B | null; dpr: number },
  pad: number,
): Record<string, Px[]> {
  const k = x.dpr;
  const at = (cx: number, cy: number): Px => {
    const i =
      (Math.round(cy * k + pad) * img.width + Math.round(cx * k + pad)) *
      4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
  const scan = (
    from: [number, number],
    dx: number,
    dy: number,
    n: number,
  ) =>
    Array.from({ length: n }, (_, i) => at(from[0] + dx * i, from[1] + dy * i));
  const out: Record<string, Px[]> = {};
  const c = x.contentBox;
  if (c) {
    const my = (c.t + c.b) / 2, mx = (c.l + c.r) / 2;
    // From 10 px outside to 14 px inside, across each side's middle.
    out.panelStart = scan([c.l - 10, my], 1, 0, 24);
    out.panelEnd = scan([c.r + 10, my], -1, 0, 24);
    out.panelTop = scan([mx, c.t - 10], 0, 1, 24);
    out.panelBottom = scan([mx, c.b + 10], 0, -1, 24);
  }
  const t = x.tile;
  if (t) {
    const my = (t.t + t.b) / 2, mx = (t.l + t.r) / 2;
    // From the panel's surface into the tile, short of the page's preview.
    out.tileStart = scan([t.l - 6, my], 1, 0, 14);
    out.tileEnd = scan([t.r + 6, my], -1, 0, 14);
    out.tileTop = scan([mx, t.t - 6], 0, 1, 12);
  }
  return out;
}

/**
 * What is wrong with the Ctrl+Tab panel (Thomas's RC14 test, "a weird
 * outline"): its ring painted red is one line on each side; the selected
 * tile draws no line of its own (its fill only) and stands clear of the
 * panel's ring; no halo around the words.
 */
export function ctrlTabFaults(
  x: {
    contentBox: B | null;
    tile: B | null;
    preview?: { text: string } | null;
    label?: { text: string } | null;
  },
  natural: Record<string, Px[]>,
  red: Record<string, Px[]>,
): string[] {
  const out: string[] = [];
  for (const side of ["panelStart", "panelEnd", "panelTop", "panelBottom"]) {
    const n = red[side] ? redRuns(red[side]) : -1;
    if (n !== 1) {
      out.push(
        `${n} ring line(s) on the panel's ${side.slice(5).toLowerCase()} side`,
      );
    }
  }
  for (const side of ["tileStart", "tileEnd", "tileTop"]) {
    const lines = natural[side] ? ringLines(natural[side]) : [];
    if (lines.length) {
      out.push(
        `${lines.length} line(s) on the selected tile's ${
          side.slice(4).toLowerCase()
        } side`,
      );
    }
  }
  if (x.tile && x.contentBox && x.tile.t - x.contentBox.t < 6) {
    out.push(
      `the selected tile stands ${
        x.tile.t - x.contentBox.t
      } px under the panel's edge`,
    );
  }
  for (
    const [what, s] of [["preview", x.preview], ["label", x.label]] as const
  ) {
    if (s && s.text !== "none") {
      out.push(
        `a halo around the ${what}'s words (${s.text})`,
      );
    }
  }
  return out;
}

/**
 * Thomas's RC14 test: the Ctrl+Tab panel had an odd outline around it or
 * its tiles: Firefox's 2 px focus border, recoloured, around the selected
 * tile, pulled up against the panel's ring, and a dark halo around every
 * label. A real window on CI: the previews panel (five tabs; the list of
 * all tabs when Firefox can open one), day and night, copied from the
 * screen and magnified; ctrlTabFaults on the copies.
 */
export async function checkCtrlTabRing(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "ctrltab-ring",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/misc.css",
      ),
    );
  const real = realPointer() === null;
  if (!real) {
    d.skipped = realPointer();
    return;
  }
  for (const theme of ["day", "night"]) {
    await withHune(bin, {
      "hune.theme.mode": theme,
      "browser.ctrlTab.sortByRecentlyUsed": true,
    }, async (m) => {
      for (const mode of ["previews", "all"]) {
        await activate();
        const x = await run<CtrlTabRead>(m, CTRLTAB, [mode]);
        const tag = `${theme} ${mode}`;
        if (x.skipped) {
          d[tag] = x;
          continue;
        }
        if (x.error) {
          bad(`${tag}: the panel did not open`, x);
          continue;
        }
        const pad = 16;
        const k = x.dpr;
        const file = await screenPng(
          Math.round(x.screen.x * k) - pad,
          Math.round(x.screen.y * k) - pad,
          Math.round(x.screen.w * k) + 2 * pad,
          Math.round(x.screen.h * k) + 2 * pad,
        );
        const img = await decodePng(await Deno.readFile(file));
        const natural = ctrlTabScans(img, x, pad);
        // The panel's ring painted red for one more copy of the screen.
        await run(
          m,
          `document.documentElement.style.setProperty("--hune-popup-line", "rgb(255, 0, 0)"); return true;`,
        );
        await sleep(300);
        const redFile = await screenPng(
          Math.round(x.screen.x * k) - pad,
          Math.round(x.screen.y * k) - pad,
          Math.round(x.screen.w * k) + 2 * pad,
          Math.round(x.screen.h * k) + 2 * pad,
        );
        await run(
          m,
          `document.documentElement.style.removeProperty("--hune-popup-line"); return true;`,
        );
        const red = ctrlTabScans(
          await decodePng(await Deno.readFile(redFile)),
          x,
          pad,
        );
        const lines = Object.fromEntries(
          Object.entries(natural).map(([k2, v]) => [k2, ringLines(v)]),
        );
        const rings = Object.fromEntries(
          Object.entries(red).map(([k2, v]) => [k2, redRuns(v)]),
        );
        d[tag] = { ...x, lines, rings, file: path.basename(file) };
        // Magnified corner and selected tile, to read by eye.
        const zoom = 3;
        const crop = {
          x: 0,
          y: 0,
          w: Math.min(img.width, 360),
          h: Math.min(img.height, 260),
        };
        const big = new Uint8Array(crop.w * zoom * crop.h * zoom * 4);
        for (let yy = 0; yy < crop.h * zoom; yy++) {
          for (let xx = 0; xx < crop.w * zoom; xx++) {
            const s =
              (Math.floor(yy / zoom) * img.width + Math.floor(xx / zoom)) * 4;
            big.set(img.data.subarray(s, s + 4), (yy * crop.w * zoom + xx) * 4);
          }
        }
        await Deno.writeFile(
          path.join(OUT, "shots", `rc14-ctrltab-${theme}-${mode}-corner.png`),
          await encodePng({
            width: crop.w * zoom,
            height: crop.h * zoom,
            data: big,
          }),
        );
        await Deno.copyFile(
          file,
          path.join(OUT, "shots", `rc14-ctrltab-${theme}-${mode}.png`),
        );
        const faults = ctrlTabFaults(
          x as Parameters<typeof ctrlTabFaults>[0],
          natural,
          red,
        );
        if (mode === "previews" && !x.tile) faults.push("no selected tile");
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, d[tag]);
        await run(
          m,
          `ctrlTab.close(); for (const p of document.querySelectorAll("panel[panelopen], panel[open]")) p.hidePopup?.(); return true;`,
        );
        await sleep(600);
      }
    }, real);
  }
}

/** U6: no rule between the History submenu's header row and its first item. */
export async function checkHistoryRule(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "history-rule",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/menus.css",
      ),
    );
  const real = realPointer() === null;
  for (const theme of ["day", "night"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async (m) => {
      await run(
        m,
        `return (async () => { const now = Date.now();
           await PlacesUtils.history.insertMany(Array.from({ length: 6 }, (_, i) => ({ url: "https://example.org/rc14-" + i,
             title: "Page " + i, visits: [{ date: new Date(now - i * 60000) }] })));
           const t = gBrowser.addTrustedTab("data:text/html,<title>Closed</title>x");
           await new Promise((r) => setTimeout(r, 800)); gBrowser.removeTab(t); return true; })();`,
      );
      await sleep(800);
      if (real) await activate();
      let h = await run<History>(m, HISTORY);
      d[theme] = h;
      if (h.rules.length) {
        bad(
          `${theme}: ${h.rules.length} rule(s) drawn above the first item "${h.first}" of the History submenu`,
          h,
        );
      }
      if (real) {
        // The screen as the eye gets it: the panel from its top to its
        // first item, rows that are a rule.
        // Read only when the screen shows the panel (its surface under the
        // back row): the window brought to the front, up to three times.
        const surface = (/\d+, \d+, \d+/.exec(h.surface)?.[0] ?? "")
          .split(", ").map(Number);
        let k = h.dpr, file = "", bg: Px = [0, 0, 0];
        let img: Image | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt) {
            await run(m, `PanelUI.hide(); return true;`);
            await activate();
            h = await run<History>(m, HISTORY);
          }
          k = h.dpr;
          file = await screenPng(
            Math.round(h.panel.x * k),
            Math.round(h.panel.y * k),
            Math.round(h.panel.w * k),
            Math.round((h.firstTop + 30) * k),
          );
          const shot = await decodePng(await Deno.readFile(file));
          const at = (Math.round((h.backBottom + 2) * k) * shot.width +
            Math.round(shot.width * 0.5)) * 4;
          bg = [shot.data[at], shot.data[at + 1], shot.data[at + 2]];
          if (surface.length !== 3 || apart(bg, surface) <= 16) {
            img = shot;
            break;
          }
        }
        if (!img) {
          bad(
            `${theme}: the screen never showed the panel (surface ${h.surface}, read ${bg})`,
            { file: path.basename(file) },
          );
          await run(m, `PanelUI.hide(); return true;`);
          return;
        }
        // From inside the view's top edge (under the panel's ring) to the
        // first item, outside the back row's own words.
        const lines = [
          ...ruleRows(img, {
            l: 0,
            r: img.width,
            top: (h.viewTop + 1) * k,
            bottom: h.backTop * k,
          }, bg),
          ...ruleRows(img, {
            l: 0,
            r: img.width,
            top: h.backBottom * k,
            bottom: h.firstTop * k,
          }, bg),
        ];
        d[`${theme} screen`] = { file: path.basename(file), bg, lines };
        // A copy, magnified, to read by eye.
        const zoom = 3;
        const big = new Uint8Array(img.width * zoom * img.height * zoom * 4);
        for (let y = 0; y < img.height * zoom; y++) {
          for (let x = 0; x < img.width * zoom; x++) {
            const s =
              (Math.floor(y / zoom) * img.width + Math.floor(x / zoom)) * 4;
            big.set(
              img.data.subarray(s, s + 4),
              (y * img.width * zoom + x) * 4,
            );
          }
        }
        await Deno.writeFile(
          path.join(OUT, "shots", `rc14-history-${theme}.png`),
          await encodePng({
            width: img.width * zoom,
            height: img.height * zoom,
            data: big,
          }),
        );
        if (lines.length) {
          bad(
            `${theme}: the screen shows ${lines.length} rule row(s) between the panel's top and its first item`,
            d[`${theme} screen`],
          );
        }
      }
      await run(m, `PanelUI.hide(); return true;`);
    }, real);
  }
}
