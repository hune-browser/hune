// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the faults Thomas found in his hand test of the
// RC14b installer (RC15). Each check measures what the eye saw.
//   urlbar-panel   Ctrl+T, then "r": the results under the floating field,
//                  with the address bar on top and in the sidebar, day and
//                  night. One outline round field and results (no second
//                  line between them past one separator, no notch where they
//                  meet, read with the line colour painted red), the
//                  selected row's fill inside the panel with even insets,
//                  rounded, clear of the line above it, and no row's words
//                  running past the panel's inner edge (F1).
//   folder-pill    the full sidebar: the selected tab in an open folder of
//                  1, 2 and 4 tabs has the pill of a loose selected tab
//                  (same edges, height and rounding, even insets in the
//                  plate), day, night, right to left (F2a).
//   folder-fold    the full sidebar: a folded folder holding the selected
//                  tab (its row tinted, rounded on top, as tall as folded
//                  without it, no counter; RC16: the plate runs on under
//                  the selected tab with no break, nothing under it),
//                  folders of 1, 2 and 4 tabs, and every frame of the fold
//                  and the unfold (F2b).
//   sidebar-drag   the sidebar's edge dragged with the mouse to 300, 200,
//                  150, 120 and 80 px: full above 140 px with no row's words
//                  past the sidebar and no folder name under its count,
//                  icons only below; the drag always ends; the icons-only
//                  edge pulled brings the full sidebar back at its last
//                  width; the sidebar button always switches (F3).
//   narrow-state   narrow window, icons only by itself; the button, the
//                  layout menu and Ctrl+B leave it and it stays left while
//                  narrow; wide again then narrow again folds again; what
//                  Firefox keeps of the sidebar is the user's choice all
//                  along (F3).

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
import { apart, redRuns } from "./qa-rc14.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

type M = Session["m"];
type Px = number[];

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
      path.join(OUT, "shots", `rc15-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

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

interface B {
  l: number;
  t: number;
  r: number;
  b: number;
}

// ------------------------------------------------------------ F1 panel

/** Ctrl+T, then "r", with real key events (the launcher's own path). */
const TYPE = `
  const [keys] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  for (const k of keys) {
    if (k === "ctrl-t") {
      const t = new KeyboardEvent("", { key: "t", code: "KeyT", keyCode: 84 });
      tip.keydown(ctrl); tip.keydown(t); tip.keyup(t); tip.keyup(ctrl);
    } else {
      const e = new KeyboardEvent("", { key: k, code: "Key" + k.toUpperCase(), keyCode: k.toUpperCase().charCodeAt(0) });
      tip.keydown(e); tip.keyup(e);
    }
  }
  return true;`;

/** Pages in the history (some bookmarked, some with long titles). */
const HISTORY = `
  return (async () => {
    const pages = [
      ["https://github.com/hune-browser/hune", "Hune repo"],
      ["https://rideup.example/tableau-de-bord", "Vue d'ensemble, tableau de bord | RideUp"],
      ["https://github.com/example/leash-skills", "Leash/leash-skills: Keep your coding agent on a leash. Rules, hooks and a very long title that runs on"],
      ["https://ranks.example/", "Rank Tracker – UULE-Powered Local Rank Tracker for SEO Agencies and Freelancers"],
      ["https://analytics.example/analytics/web/?authuser=1#/a353193631p486848777/realtime/overview?params=_u..nav%3Dmaui", "Analytics | Realtime overview"],
      ["https://ray.example/", "Image Code"],
      ["https://portal.example/?my=edt", "PORTAL"],
      ["https://calendar.example/calendar/u/7/r", "Hoko – Agenda"],
    ];
    const now = Date.now() * 1000;
    await PlacesUtils.history.insertMany(pages.map(([url, title], i) => ({ url, title,
      visits: Array.from({ length: 8 - i }, (_, k) => ({ date: new Date(Date.now() - (k + 1) * 3600e3) })) })));
    for (const [url, title] of pages.slice(0, 4)) {
      await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.unfiledGuid, url, title });
    }
    return pages.length;
  })();`;

/** The field, its results and their rows, in CSS px, and their styles. */
const PANEL = `
  const urlbar = document.getElementById("urlbar");
  const view = urlbar.querySelector(".urlbarView");
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const st = (e) => { if (!e) return null; const s = getComputedStyle(e);
    return { border: s.borderTopWidth + " " + s.borderTopColor + " / " + s.borderBottomWidth + " " + s.borderBottomColor,
      radius: s.borderTopLeftRadius + " " + s.borderBottomLeftRadius, outline: s.outlineStyle + " " + s.outlineWidth,
      clip: s.clipPath, bg: s.backgroundColor, shadow: s.boxShadow.slice(0, 80), pad: s.paddingInlineStart + " " + s.paddingInlineEnd }; };
  const rows = [...view.querySelectorAll(".urlbarView-row")].filter((x) => !x.hidden && x.getBoundingClientRect().height > 0);
  const sel = view.querySelector(".urlbarView-row[selected]");
  const inner = sel?.querySelector(".urlbarView-row-inner");
  return {
    open: urlbar.hasAttribute("open") || view.matches(":popover-open"),
    launcher: document.documentElement.hasAttribute("hune-launcher"),
    dpr: devicePixelRatio, win: [innerWidth, innerHeight],
    urlbar: r(urlbar), field: r(urlbar.querySelector(".urlbar-input-container")),
    bg: r(urlbar.querySelector(".urlbar-background, #urlbar-background")), bgStyle: st(urlbar.querySelector(".urlbar-background, #urlbar-background")),
    view: r(view), viewStyle: st(view),
    vbg: r(view.querySelector(".urlbarView-background")), vbgStyle: st(view.querySelector(".urlbarView-background")),
    results: r(view.querySelector(".urlbarView-results")), resultsStyle: st(view.querySelector(".urlbarView-results")),
    sel: r(sel), selStyle: st(sel), inner: r(inner), innerStyle: st(inner),
    rows: rows.map((x) => ({ type: x.getAttribute("type"), box: r(x), inner: r(x.querySelector(".urlbarView-row-inner")),
      title: r(x.querySelector(".urlbarView-title")), url: r(x.querySelector(".urlbarView-url")),
      overflow: !!x.querySelector("[overflow]"), selected: x.hasAttribute("selected") })),
  };`;

export interface PanelRead {
  open: boolean;
  launcher: boolean;
  bg: B | null;
  vbg: B | null;
  view: B | null;
  field: B | null;
  sel: B | null;
  inner: B | null;
  innerStyle: { radius: string } | null;
  rows: {
    type: string | null;
    box: B;
    inner: B | null;
    title: B | null;
    url: B | null;
    overflow: boolean;
    selected: boolean;
  }[];
}

/** The red pixels a scan sees, as the scan's indexes where a run starts. */
export function redStarts(px: Px[]): number[] {
  const out: number[] = [];
  let prev = false;
  for (const [i, p] of px.entries()) {
    const red = p[0] >= 180 && p[1] <= 90 && p[2] <= 90;
    if (red && !prev) out.push(i);
    prev = red;
  }
  return out;
}

/**
 * What is wrong with the open panel, from its boxes and the red scans:
 * `down` a column down the middle from above the field to the first row,
 * `sides` one scan in from the start edge per height (field, seam, rows).
 */
export function panelFaults(
  x: PanelRead,
  down: Px[],
  sides: Px[][],
  fill: Px[] = [],
): string[] {
  const out: string[] = [];
  if (!x.open || !x.rows.length) return ["the results did not open"];
  // The field's own surface, top to bottom: one colour (a band of the page
  // under it was its box shorter than its row, RC15).
  const off = fill.findIndex((p) => apart(p, fill[0]) > 12);
  if (off >= 0) {
    out.push(
      `the field's surface breaks ${off} px down its row (${fill[off]} under ${
        fill[0]
      })`,
    );
  }
  const lines = redRuns(down);
  if (lines < 2) {
    out.push(
      `${lines} line from the field's top to the first row: the field is not drawn above its results`,
    );
  }
  if (lines > 2) {
    out.push(
      `${lines} lines from the field's top to the first row (one outline and one separator at most)`,
    );
  }
  const edges = sides.map((s) => redStarts(s)[0] ?? -1);
  if (edges.some((e) => e < 0)) {
    out.push(`a side of the outline is missing (${edges})`);
  } else if (Math.max(...edges) - Math.min(...edges) > 1) {
    out.push(
      `the outline's side is not straight where the field meets its results (${edges})`,
    );
  }
  const box = x.vbg ?? x.view;
  if (x.inner && box) {
    const left = x.inner.l - box.l, right = box.r - x.inner.r;
    if (Math.abs(left - right) > 1.5) {
      out.push(
        `the selected row's fill sits ${
          left.toFixed(1)
        } px from the start and ${right.toFixed(1)} px from the end`,
      );
    }
    if (parseFloat(x.innerStyle?.radius ?? "0") < 4) {
      out.push("the selected row's fill has square corners");
    }
  }
  const edge = box ? box.r : Infinity;
  for (const [i, row] of x.rows.entries()) {
    for (const part of [row.title, row.url]) {
      if (part && row.inner && part.r > row.inner.r + 0.5 && !row.overflow) {
        out.push(`row ${i}'s words are cut at the row's end with no fade`);
      }
      if (
        part && part.l < edge &&
        Math.min(part.r, row.inner?.r ?? part.r) > edge - 2
      ) {
        out.push(`row ${i}'s words run to the panel's edge`);
      }
    }
  }
  return out;
}

/** F1: the results under the Ctrl+T field. */
export async function checkUrlbarPanel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "urlbar-panel",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  for (const theme of ["day", "night"]) {
    for (const where of ["top", "sidebar", "sidebar-compact"]) {
      const tag = `${theme}, address ${where}`;
      await withHune(bin, {
        "hune.theme.mode": theme,
        "hune.urlbar.position": where.startsWith("sidebar") ? "sidebar" : "top",
        "hune.compact.enabled": where === "sidebar-compact",
        "hune.compact.mode": "left",
      }, async (m) => {
        await run(m, HISTORY);
        await sleep(800);
        await run(m, TYPE, [["ctrl-t"]]);
        await sleep(700);
        await run(m, TYPE, [["r"]]);
        let x = await run<PanelRead & Record<string, unknown>>(m, PANEL);
        for (let i = 0; i < 20 && (!x.open || x.rows.length < 4); i++) {
          await sleep(250);
          x = await run(m, PANEL);
        }
        await sleep(400);
        x = await run(m, PANEL);
        await shot(m, `panel-${theme}-${where}`);
        const top = x.bg ?? x.field;
        const box = x.vbg ?? x.view;
        const first = x.rows[0]?.box;
        let down: Px[] = [];
        let fill: Px[] = [];
        const sides: Px[][] = [];
        if (top && box && first) {
          await run(
            m,
            `document.documentElement.style.setProperty("--hune-popup-line", "rgb(255, 0, 0)");`,
          );
          await sleep(200);
          if (x.field) {
            const fy: number[] = [];
            for (let y = x.field.t + 3; y <= x.field.b - 3; y++) fy.push(y);
            fill = await pixels(m, fy.map((y) => [box.r - 90, y]));
          }
          const cx = (box.l + box.r) / 2 + 37;
          const ys: number[] = [];
          for (let y = top.t - 4; y <= first.t + 4; y++) ys.push(y);
          down = await pixels(m, ys.map((y) => [cx, y]));
          const seam = x.field?.b ?? top.b;
          const at = [
            (top.t + top.b) / 2,
            seam - 2,
            seam + 1,
            seam + 3,
            seam + 6,
            (first.t + first.b) / 2,
            (box.t + box.b) / 2,
          ];
          const left = Math.min(top.l, box.l) - 6;
          for (const y of at) {
            const xs: number[] = [];
            for (let k = 0; k < 30; k++) xs.push(left + k);
            sides.push(await pixels(m, xs.map((xx) => [xx, y])));
          }
          await shot(m, `panel-${theme}-${where}-red`);
          await run(
            m,
            `document.documentElement.style.removeProperty("--hune-popup-line");`,
          );
        }
        const faults = panelFaults(x, down, sides, fill);
        d[tag] = {
          read: x,
          lines: redRuns(down),
          edges: sides.map((s) => redStarts(s)),
        };
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, d[tag]);
      });
    }
  }
}

// ------------------------------------------------------------ F2 folders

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
    window.__rc15 = { g, before, inside, after };
    return true;
  })();`;

/** Boxes of the folder's row, its selected tab's pill, a loose tab's. */
const PILL_BOXES = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const { g, inside, after } = window.__rc15;
    const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    const head = g.querySelector(":scope > .tab-group-label-container");
    const tab = inside.find((t) => t.selected);
    const pill = tab.querySelector(".tab-background");
    const radius = (e) => getComputedStyle(e).borderTopLeftRadius + " " + getComputedStyle(e).borderBottomRightRadius;
    const inFolder = { head: r(head), tab: r(tab), pill: r(pill), radius: radius(pill) };
    gBrowser.selectedTab = after;
    await wait(700);
    const q = after.querySelector(".tab-background");
    const loose = { tab: r(after), pill: r(q), radius: radius(q) };
    gBrowser.selectedTab = tab;
    await wait(600);
    return { inFolder, loose, rtl: getComputedStyle(tab).direction === "rtl" };
  })();`;

interface PillRead {
  inFolder: { head: B; tab: B; pill: B; radius: string };
  loose: { tab: B; pill: B; radius: string };
  rtl: boolean;
}

/** What is wrong with the selected pill in an open folder (F2a). */
export function pillFaults(x: PillRead): string[] {
  const out: string[] = [];
  const p = x.inFolder.pill, q = x.loose.pill, h = x.inFolder.head;
  if (Math.abs(p.l - q.l) > 0.6 || Math.abs(p.r - q.r) > 0.6) {
    out.push(
      `the pill spans ${p.l}-${p.r}, a loose tab's ${q.l}-${q.r}`,
    );
  }
  if (Math.abs((p.b - p.t) - (q.b - q.t)) > 0.6) {
    out.push(`the pill is ${p.b - p.t} px tall, a loose tab's ${q.b - q.t}`);
  }
  if (x.inFolder.radius !== x.loose.radius) {
    out.push(
      `the pill's rounding ${x.inFolder.radius} is not a loose tab's ${x.loose.radius}`,
    );
  }
  const start = p.l - h.l, end = h.r - p.r;
  if (Math.abs(start - end) > 0.6) {
    out.push(
      `in the plate the pill stands ${start} px from one side, ${end} px from the other`,
    );
  }
  return out;
}

/** F2a: the selected pill in an open folder, full sidebar. */
export async function checkFolderPill(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-pill",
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
      for (const n of pass === "rtl" ? [2] : [1, 2, 4]) {
        const tag = `${pass}, ${n} tab${n > 1 ? "s" : ""}`;
        await run(m, FOLDER_SETUP, [n, true, "#2f8f5b"]);
        const x = await run<PillRead>(m, PILL_BOXES);
        // The pill reaches the plate's edges: its colour 1 px in from each.
        const p = x.inFolder.pill, y = (p.t + p.b) / 2;
        const px = await pixels(m, [[p.l + 1.5, y], [p.r - 1.5, y], [
          (p.l + p.r) / 2,
          p.t + 3,
        ]]);
        const faults = pillFaults(x);
        if (apart(px[0], px[2]) > 24 || apart(px[1], px[2]) > 24) {
          faults.push(
            `the pill's colour does not reach its edges (${px[0]} / ${
              px[1]
            }, middle ${px[2]})`,
          );
        }
        d[tag] = { ...x, px };
        await shot(m, `pill-${pass}-${n}`);
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, d[tag]);
      }
    });
  }
}

/**
 * Reads a folder: its row's box, the selected tab's, the folder's tint at
 * its start, the sidebar beside it, and the pixels where nothing but the
 * sidebar may be (beside and under the selected tab, outside the start).
 */
const FOLD_READ = `
  const { g, inside, after } = window.__rc15;
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = c.height = 1;
  const k = c.getContext("2d");
  const px = (x, y) => { k.drawWindow(window, Math.floor(x), Math.floor(y), 1, 1, "rgb(255,0,255)"); return [...k.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const head = g.querySelector(":scope > .tab-group-label-container");
  const label = g.querySelector(".tab-group-label");
  const h = r(head), lb = r(label);
  const rtl = getComputedStyle(g).direction === "rtl";
  const at = (inset, b) => rtl ? b.r - inset : b.l + inset;
  const sel = inside.find((t) => t.selected && t.getBoundingClientRect().height > 0);
  const s = sel ? r(sel) : null;
  const pill = sel ? r(sel.querySelector(".tab-background")) : null;
  const counter = g.querySelector(".tab-group-overflow-count-container");
  const cb = counter ? counter.getBoundingClientRect() : null;
  const out = { head: h, label: lb, sel: s, pill, collapsed: g.collapsed,
    counter: cb && cb.width > 0 && cb.height > 0 ? r(counter) : null,
    tint: px(at(4, lb), (lb.t + lb.b) / 2), bg: px(at(-3, h), (h.t + h.b) / 2),
    corners: [px(at(0.5, lb), lb.t + 0.5), px(at(0.5, lb), lb.b - 0.6)],
    gap: [], step: null, under: null, outside: [] };
  if (s) {
    for (let y = h.b + 1; y < s.t; y += 1) out.gap.push(px(at(4, h), y));
    out.step = px(at(4, h), (s.t + s.b) / 2);
    out.under = [px(at(4, h), s.b + 2), px((h.l + h.r) / 2, s.b + 2)];
    for (let y = h.t; y <= s.b; y += 2) out.outside.push(px(at(-3, h), y));
  }
  return out;`;

export interface FoldRead {
  head: B;
  label: B;
  sel: B | null;
  pill: B | null;
  collapsed: boolean;
  counter: B | null;
  tint: Px;
  bg: Px;
  corners: Px[];
  gap: Px[];
  step: Px | null;
  under: Px[] | null;
  outside: Px[];
}

/**
 * What is wrong with a folded folder holding the selected tab (F2b), against
 * the same folder folded with a loose tab selected (`ref`).
 */
export function foldFaults(x: FoldRead, ref: FoldRead): string[] {
  const out: string[] = [];
  if (!x.collapsed) return ["the folder did not fold"];
  if (apart(x.tint, ref.tint) > 10) {
    out.push(`the folder's row ${x.tint} is not its folded tint ${ref.tint}`);
  }
  const hh = x.head.b - x.head.t, rh = ref.head.b - ref.head.t;
  if (Math.abs(hh - rh) > 0.6) {
    out.push(`the folder's row is ${hh} px tall, ${rh} px folded`);
  }
  // RC16: with the selected tab under it, the row's foot runs on into the
  // tab's piece of the plate; only its top is rounded.
  const corners = x.sel ? x.corners.slice(0, 1) : x.corners;
  if (corners.some((p) => apart(p, x.tint) < apart(p, x.bg))) {
    out.push("the folder's row has square corners");
  }
  if (x.counter) out.push("a counter shows under the selected tab");
  if (!x.sel) return [...out, "the selected tab is not shown"];
  const plain = (p: Px | null) => !p || apart(p, x.bg) <= 8;
  // RC16 (Thomas, shot 74): the selected tab is a piece of the plate, not
  // a pill on the sidebar beside it (hune/qa-rc16.ts measures its edges).
  if (x.gap.some(plain)) {
    out.push("the plate breaks between the folder's row and the selected tab");
  }
  if (plain(x.step)) {
    out.push(`the sidebar shows beside the selected tab (${x.step})`);
  }
  if (!(x.under ?? []).every(plain)) {
    out.push("something is drawn under the selected tab");
  }
  if (!x.outside.every(plain)) {
    out.push("something sticks out past the folder's start edge");
  }
  return out;
}

/** Samples a fold or an unfold every frame for `ms`; frames on window.__rc15Fold. */
const FOLD_FRAMES = `
  const [fold, ms] = arguments;
  const { g } = window.__rc15;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = c.height = 1;
  const k = c.getContext("2d");
  const px = (x, y) => { k.drawWindow(window, Math.floor(x), Math.floor(y), 1, 1, "rgb(255,0,255)"); return [...k.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const head = g.querySelector(":scope > .tab-group-label-container");
  const rtl = getComputedStyle(g).direction === "rtl";
  const h0 = head.getBoundingClientRect();
  const bg = px(rtl ? h0.right + 3 : h0.left - 3, (h0.top + h0.bottom) / 2);
  window.__rc15Fold = new Promise((ok) => {
    const frames = [];
    const t0 = performance.now();
    const step = () => {
      const h = head.getBoundingClientRect();
      const shown = [...g.querySelectorAll(":scope > .tabbrowser-tab")].filter((t) => t.getBoundingClientRect().height > 0);
      const last = shown.at(-1)?.getBoundingClientRect() ?? h;
      const outside = [];
      for (let y = h.top; y <= last.bottom; y += 3) outside.push(px(rtl ? h.right + 3 : h.left - 3, y));
      frames.push({ t: Math.round(performance.now() - t0), head: h.bottom - h.top, rows: shown.length,
        outside, under: px((h.left + h.right) / 2, last.bottom + 2), collapsed: g.collapsed });
      if (performance.now() - t0 < ms) requestAnimationFrame(step); else ok({ bg, frames });
    };
    g.collapsed = fold;
    step();
  });
  return true;`;

interface FoldFrames {
  bg: Px;
  frames: {
    t: number;
    head: number;
    rows: number;
    outside: Px[];
    under: Px;
    collapsed: boolean;
  }[];
}

/** The frames of a fold or an unfold where something sticks out. */
export function foldFrameFaults(x: FoldFrames, headH: number): string[] {
  const out: string[] = [];
  for (const fr of x.frames) {
    if (fr.outside.some((p) => apart(p, x.bg) > 8)) {
      out.push(`at ${fr.t} ms something sticks out past the start edge`);
    }
    if (apart(fr.under, x.bg) > 8) {
      out.push(`at ${fr.t} ms something is drawn under the last row shown`);
    }
    if (Math.abs(fr.head - headH) > 0.6) {
      out.push(`at ${fr.t} ms the folder's row is ${fr.head} px tall`);
    }
  }
  return [...new Set(out)].slice(0, 6);
}

/** F2b: a folded folder with the selected tab in it, full sidebar. */
export async function checkFolderFold(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-fold",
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
      for (const n of pass === "rtl" ? [2] : [1, 2, 4]) {
        const tag = `${pass}, ${n} tab${n > 1 ? "s" : ""}`;
        await run(m, FOLDER_SETUP, [n, false, "#2f8f5b"]);
        // The reference: folded, a loose tab selected.
        await run(
          m,
          `window.__rc15.g.collapsed = true; return true;`,
        );
        await sleep(900);
        const ref = await run<FoldRead>(m, FOLD_READ);
        await run(
          m,
          `const { g, inside } = window.__rc15; g.collapsed = false; return true;`,
        );
        await sleep(700);
        await run(
          m,
          `const { inside } = window.__rc15; gBrowser.selectedTab = inside[inside.length - 1]; return true;`,
        );
        await sleep(700);
        // Fold with the selected tab inside, every frame.
        await run(m, FOLD_FRAMES, [true, 500]);
        const folding = await run<FoldFrames>(m, "return window.__rc15Fold;");
        await sleep(500);
        const x = await run<FoldRead>(m, FOLD_READ);
        await shot(m, `fold-${pass}-${n}`);
        const unfolding = (await run(m, FOLD_FRAMES, [false, 500]),
          await run<
            FoldFrames
          >(m, "return window.__rc15Fold;"));
        await sleep(400);
        const headOpen = await run<number>(
          m,
          `const h = window.__rc15.g.querySelector(":scope > .tab-group-label-container").getBoundingClientRect(); return h.bottom - h.top;`,
        );
        const headFolded = ref.head.b - ref.head.t;
        const faults = [
          ...foldFaults(x, ref),
          ...foldFrameFaults(
            { bg: folding.bg, frames: folding.frames.slice(1) },
            headFolded,
          ).map((s) => `folding: ${s}`),
          ...foldFrameFaults(
            { bg: unfolding.bg, frames: unfolding.frames.slice(2) },
            headOpen,
          ).map((s) => `unfolding: ${s}`),
        ];
        d[tag] = {
          ref,
          folded: x,
          folding: folding.frames.length,
          unfolding: unfolding.frames.length,
        };
        if (faults.length) {
          bad(`${tag}: ${faults.join("; ")}`, {
            ...d[tag] as object,
            folding,
          });
        }
      }
    });
  }
}

// ------------------------------------------------------------ F3 drag

/** Drags from (x, y) to (x + dx, y) with the mouse, in a few steps. */
async function drag(m: M, x: number, y: number, dx: number): Promise<void> {
  const steps = [0.25, 0.5, 0.75, 1].map((k) => ({
    type: "pointerMove",
    x: Math.round(x + dx * k),
    y: Math.round(y),
    origin: "viewport",
    duration: 60,
  }));
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        {
          type: "pointerMove",
          x: Math.round(x),
          y: Math.round(y),
          origin: "viewport",
        },
        { type: "pointerDown", button: 0 },
        ...steps,
        { type: "pointerUp", button: 0 },
      ],
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
}

/** The sidebar's state, its edge and its rows' words. */
export const SIDEBAR_READ = `
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const box = document.getElementById("sidebar-container");
  const tabs = document.getElementById("tabbrowser-tabs");
  const sp = document.getElementById("sidebar-launcher-splitter");
  const st = SidebarController.getUIState();
  const words = [];
  for (const t of gBrowser.tabs) {
    if (t.pinned || t.hidden || t.getBoundingClientRect().height === 0) continue;
    const l = t.querySelector(".tab-label-container") ?? t.querySelector(".tab-label");
    words.push({ what: "tab " + t.label, row: r(t), words: r(l), fades: l?.hasAttribute("textoverflow") ?? false });
  }
  const nt = document.getElementById("vertical-tabs-newtab-button");
  const ntText = nt?.querySelector(".toolbarbutton-text");
  if (ntText && ntText.getBoundingClientRect().width > 0) words.push({ what: "new tab", row: r(nt), words: r(ntText), fades: false });
  const folders = [];
  for (const g of gBrowser.getAllTabGroups()) {
    const label = g.querySelector(".tab-group-label");
    const count = g.querySelector(".hune-folder-count");
    const cs = count ? getComputedStyle(count) : null;
    let text = null;
    if (label && label.firstChild) {
      const range = document.createRange();
      range.selectNodeContents(label);
      const rr = range.getBoundingClientRect();
      text = { l: rr.left, t: rr.top, r: Math.min(rr.right, label.getBoundingClientRect().right - parseFloat(getComputedStyle(label).paddingInlineEnd)), b: rr.bottom };
    }
    folders.push({ label: r(label), text, ellipsis: label ? getComputedStyle(label).textOverflow : null,
      count: count && cs.display !== "none" ? r(count) : null, collapsed: g.collapsed });
  }
  return { iconsOnly: !tabs.hasAttribute("expanded"), width: box.getBoundingClientRect().width, box: r(box),
    splitter: r(sp), splitterState: sp.getAttribute("state"), dragActive: !!SidebarController._state?.launcherDragActive,
    expandedWidth: st?.expandedLauncherWidth ?? null, words, folders, auto: document.documentElement.hasAttribute("hune-icons-only-auto"),
    motion: document.documentElement.getAttribute("hune-icons-motion") };`;

export interface SidebarRead {
  iconsOnly: boolean;
  width: number;
  box: B;
  splitter: B | null;
  splitterState: string | null;
  dragActive: boolean;
  expandedWidth: number | null;
  words: { what: string; row: B; words: B | null; fades: boolean }[];
  folders: {
    label: B | null;
    text: B | null;
    ellipsis: string | null;
    count: B | null;
    collapsed: boolean;
  }[];
}

/** What is wrong with the sidebar after a drag of its edge to `target`. */
export function dragFaults(
  x: SidebarRead,
  target: number,
  min = 140,
): string[] {
  const out: string[] = [];
  if (x.splitterState === "dragging" || x.dragActive) {
    out.push("the drag never ended (Firefox still drags the sidebar's edge)");
  }
  if (target < min) {
    if (!x.iconsOnly) {
      out.push(`dragged to ${target} px the sidebar stays full at ${x.width}`);
    }
    return out;
  }
  if (x.iconsOnly) {
    out.push(`dragged to ${target} px the sidebar went to icons only`);
    return out;
  }
  if (Math.abs(x.width - target) > 4) {
    out.push(`dragged to ${target} px the sidebar is ${x.width} px wide`);
  }
  for (const w of x.words) {
    if (!w.words) continue;
    if (w.words.r > x.box.r + 0.5 || w.words.l < x.box.l - 0.5) {
      out.push(`${w.what}: its words run past the sidebar`);
    }
  }
  for (const [i, g] of x.folders.entries()) {
    if (g.text && g.count && g.text.r > g.count.l - 2) {
      out.push(`folder ${i}: its name runs under its count`);
    }
    if (g.label && g.label.r > x.box.r + 0.5) {
      out.push(`folder ${i}: its row runs past the sidebar`);
    }
  }
  return out;
}

/** F3: the sidebar's edge dragged with the mouse. */
export async function checkSidebarDrag(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "sidebar-drag",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "browser-features/chrome/common/hune-theme/sidebar-drag.ts",
      ),
    );
  await withHune(bin, {}, async (m) => {
    await m.send("WebDriver:SetWindowRect", { width: 1280, height: 800 });
    await run(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         gBrowser.addTrustedTab("data:text/html,<title>Nouvel onglet de test</title>x");
         const a = gBrowser.addTrustedTab("data:text/html,<title>A rather long page title</title>x");
         await wait(800);
         const g = gBrowser.addTabGroup([a], { label: "EXEMPLE" });
         g.collapsed = true;
         await wait(800);
         return true;
       })();`,
    );
    const read = () => run<SidebarRead>(m, SIDEBAR_READ);
    const edge = async (to: number) => {
      const x = await read();
      const sp = x.splitter!;
      const onRight = x.box.l + (x.box.r - x.box.l) / 2 > 640;
      const sx = (sp.l + sp.r) / 2, sy = (sp.t + sp.b) / 2;
      const want = onRight ? x.box.r - to : x.box.l + to;
      await drag(m, sx, sy, want - sx);
      await sleep(1000);
      return await read();
    };
    const steps: Record<string, unknown>[] = [];
    d.steps = steps;
    let lastWide = 0;
    for (const target of [300, 200, 150, 120, 80]) {
      const before = await read();
      if (before.iconsOnly) {
        // Pull the icons-only edge out: the full sidebar at its last width.
        const pulled = await edge(200);
        const pf: string[] = [];
        if (pulled.iconsOnly) {
          pf.push(
            "pulling the icons-only edge does not bring the full sidebar",
          );
        } else if (lastWide && Math.abs(pulled.width - lastWide) > 4) {
          pf.push(
            `pulled out, the full sidebar is ${pulled.width} px, not its last ${lastWide}`,
          );
        }
        if (pulled.splitterState === "dragging" || pulled.dragActive) {
          pf.push("the pull left a drag going");
        }
        steps.push({ pull: true, read: pulled });
        if (pf.length) {
          await shot(m, `drag-pull-${target}`);
          bad(`before ${target}: ${pf.join("; ")}`, pulled);
        }
      }
      const x = await edge(target);
      steps.push({ target, read: x });
      await shot(m, `drag-${target}`);
      const faults = dragFaults(x, target);
      if (!x.iconsOnly) lastWide = x.width;
      if (faults.length) {
        bad(`dragged to ${target} px: ${faults.join("; ")}`, x);
      }
    }
    // Never stuck: the sidebar button switches both ways.
    const toggles: boolean[] = [];
    for (let i = 0; i < 2; i++) {
      await run(
        m,
        `document.getElementById("sidebar-button").doCommand(); return true;`,
      );
      await sleep(900);
      toggles.push((await read()).iconsOnly);
    }
    d.toggles = toggles;
    if (toggles[0] === toggles[1]) {
      bad(
        `the sidebar button no longer switches the sidebar (${toggles})`,
        toggles,
      );
    }
  });
}

// ------------------------------------------------------------ F3 narrow

/** The user's ways to leave icons only (RC13's ACT). */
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

const STATE = `
  const st = SidebarController.getUIState();
  let session = null;
  try { session = JSON.parse(SessionStore.getWindowState(window)).windows?.[0]?.sidebar?.launcherExpanded ?? null; } catch {}
  return { iconsOnly: !document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
    kept: st?.launcherExpanded ?? null, session, compact: Services.prefs.getBoolPref("hune.compact.enabled", false),
    auto: document.documentElement.hasAttribute("hune-icons-only-auto"), width: innerWidth,
    backup: Services.prefs.getStringPref("sidebar.backupState", "") };`;

interface NarrowStateRead {
  iconsOnly: boolean;
  kept: boolean | null;
  session: boolean | null;
  compact: boolean;
  auto: boolean;
  width: number;
  backup: string;
}

/** F3: the narrow-window rule is an overlay the user can always leave. */
export async function checkNarrowState(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "narrow-state",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "browser-features/chrome/common/hune-theme/narrow.ts",
      ),
    );
  await withHune(bin, {}, async (m) => {
    const state = () => run<NarrowStateRead>(m, STATE);
    const size = async (w: number) => {
      await m.send("WebDriver:SetWindowRect", { width: w, height: 800 });
      await sleep(1200);
    };
    const act = async (how: string) => {
      await run(m, ACT, [how]);
      await sleep(1000);
    };
    const log: Record<string, unknown>[] = [];
    d.log = log;
    const expect = async (step: string, icons: boolean, userFull = true) => {
      const x = await state();
      log.push({ step, ...x, backup: undefined });
      if (x.iconsOnly !== icons) {
        await shot(m, `narrow-${log.length}`);
        bad(
          `${step}: the sidebar is ${x.iconsOnly ? "icons only" : "full"}`,
          x,
        );
      }
      if (userFull && (x.kept === false || x.session === false)) {
        bad(
          `${step}: the user's full sidebar is not what Firefox keeps (${x.kept}, session ${x.session})`,
          x,
        );
      }
      return x;
    };
    await size(1280);
    const first = await expect("wide", false);
    await size(640);
    await expect("narrow", true);
    for (const how of ["button", "menu-off"]) {
      await act(how);
      await expect(`narrow, left with ${how}`, false);
      await size(620);
      await expect(`narrow, left with ${how}, resized`, false);
      await size(1000);
      await expect(`wide again after ${how}`, false);
      await size(640);
      await expect(`narrow again after ${how}`, true);
    }
    // Ctrl+B walks compact mode; back out of it, the button still works.
    for (let i = 0; i < 3; i++) await act("ctrl-b");
    const after = await state();
    log.push({ step: "after ctrl-b x3", ...after, backup: undefined });
    if (after.compact) bad("Ctrl+B three times did not come back", after);
    if (after.iconsOnly) {
      await act("button");
      await expect("button after Ctrl+B", false);
    }
    await size(1280);
    const last = await expect("wide at the end", false);
    if (last.backup !== first.backup) {
      bad("the narrow rule wrote the sidebar's backup state", {
        first: first.backup,
        last: last.backup,
      });
    }
    // The user's own icons only, chosen wide, stays when narrow and wide.
    await act("button");
    await expect("icons only, the user's", true, false);
    await size(640);
    await size(1280);
    const own = await state();
    log.push({
      step: "the user's icons only after narrow",
      ...own,
      backup: undefined,
    });
    if (!own.iconsOnly) {
      bad("the user's own icons only was undone by the window", own);
    }
    await act("button");
  });
}
