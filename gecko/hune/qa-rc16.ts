// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's RC15 hand test (RC16).
//   folder-whole   the full sidebar: a folder is one plate, open or folded,
//                  read from painted pixels. Every row of it (the folder's
//                  row and each tab shown under it) is painted from a loose
//                  selected pill's start edge to its end edge with no hole;
//                  down both sides the plate never breaks between rows;
//                  nothing of it past its edges or under its last row; the
//                  selected tab's pill is a loose selected pill (colour and
//                  edges). The folder is made the way Thomas made his (the
//                  panel's "New folder", the editor's name and star, its new
//                  tab selected, folded by a click on its row: shot 74),
//                  and with Firefox's own call in folders of 1, 2 and 4
//                  tabs, the selected tab in or out, a second tab
//                  multiselected, a busy tab and one asking for attention.
//                  Night, day, right to left, compact push and float. Each
//                  state leaves a zoomed shot of the sidebar.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { decodeBase64 } from "@std/encoding/base64";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { apart } from "./qa-rc14.ts";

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

/** A zoomed (x2) picture of the sidebar around the folder. */
const CROP = `
  const { g } = window.__rc16;
  const tabs = document.getElementById("tabbrowser-tabs").getBoundingClientRect();
  const head = g.querySelector(":scope > .tab-group-label-container").getBoundingClientRect();
  const rows = [...document.querySelectorAll("#tabbrowser-tabs .tabbrowser-tab")].filter((t) => t.getBoundingClientRect().height > 0);
  const bottom = Math.max(head.bottom, ...rows.map((t) => t.getBoundingClientRect().bottom)) + 24;
  const top = Math.max(0, Math.min(head.top, ...rows.map((t) => t.getBoundingClientRect().top)) - 24);
  const x = Math.max(0, tabs.left - 8), w = tabs.width + 16, h = bottom - top;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = Math.ceil(w * 2);
  c.height = Math.ceil(h * 2);
  const k = c.getContext("2d");
  k.scale(2, 2);
  k.drawWindow(window, x, top, w, h, "rgb(255,0,255)");
  return c.toDataURL("image/png");`;

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    const url = await run<string>(m, CROP);
    await Deno.writeFile(
      path.join(OUT, "shots", `rc16-${name}.png`),
      decodeBase64(url.slice(url.indexOf(",") + 1)),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/** Removes every folder and tab but a blank one, then adds loose tabs. */
const RESET = `
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  for (const g of gBrowser.getAllTabGroups()) g.ungroupTabs();
  await wait(300);
  const keep = gBrowser.addTrustedTab("about:blank");
  gBrowser.selectedTab = keep;
  gBrowser.removeTabs(gBrowser.tabs.filter((t) => t !== keep && !t.pinned));
  await wait(500);
  const add = (t) => gBrowser.addTrustedTab("data:text/html,<title>" + t + "</title>" + t);`;

/**
 * Thomas's folder: the panel's menu, "New folder", the editor's name and
 * star, OK (hune-tabs create(): a new tab in a new folder, selected).
 */
const UI_FOLDER = `
  const [name] = arguments;
  return (async () => {
    ${RESET}
    const before = [add("y at DuckDuckGo"), add("z at DuckDuckGo")];
    gBrowser.removeTab(keep);
    await wait(1000);
    const menu = document.getElementById("hune-layout-menu");
    if (!menu) return "no panel menu";
    const shown = new Promise((r) => menu.addEventListener("popupshown", r, { once: true }));
    menu.openPopupAtScreen(window.screenX + 120, window.screenY + 400, true);
    await Promise.race([shown, wait(2000)]);
    const item = document.getElementById("hune-panel-new-folder");
    if (!item) { menu.hidePopup(); return "no New folder entry"; }
    item.doCommand();
    menu.hidePopup();
    let card = null;
    for (let i = 0; i < 40 && !card; i++) { await wait(100); card = document.querySelector("#hune-folder-editor .hfe-card"); }
    if (!card) return "no folder editor";
    const input = card.querySelector(".hfe-name");
    input.value = name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    card.querySelector('.hfe-icon[data-icon="star"]')?.click();
    await wait(200);
    card.querySelector(".hfe-ok").click();
    await wait(1800);
    const g = gBrowser.selectedTab.group;
    if (!g) return "no folder made, or its new tab is not selected";
    window.__rc16 = { g, before: before[1], inside: [...g.tabs], after: null, plain: before[0] };
    return gBrowser.getAllTabGroups().length === 1 ? "" : "another folder is left";
  })();`;

/** A folder of n tabs made by Firefox's own call, between loose tabs. */
const FOLDER = `
  const [n, color] = arguments;
  return (async () => {
    ${RESET}
    const before = add("Loose above");
    const inside = Array.from({ length: n }, (_, i) => add("In folder " + (i + 1)));
    const after = add("Loose below");
    gBrowser.removeTab(keep);
    await wait(1200);
    const g = gBrowser.addTabGroup(inside, { label: "Plate", insertBefore: inside[0] });
    Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({ [g.id]: { color, icon: "star" } }));
    g.collapsed = false;
    await wait(1200);
    window.__rc16 = { g, before, inside, after, plain: after };
    return "";
  })();`;

/**
 * Puts the folder in a state: open or folded, which tab is selected (an
 * index in the folder, or -1 for the loose tab above), a second tab
 * multiselected, marks (busy on the selected tab, attention on another).
 */
const STATE = `
  const [collapsed, select, multi, marks] = arguments;
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const { g, before, inside } = window.__rc16;
    gBrowser.clearMultiSelectedTabs();
    for (const t of gBrowser.tabs) { t.removeAttribute("busy"); t.removeAttribute("attention"); }
    if (g.collapsed) { g.collapsed = false; await wait(500); }
    const sel = select < 0 ? before : inside[Math.min(select, inside.length - 1)];
    gBrowser.selectedTab = sel;
    await wait(400);
    if (multi >= 0 && inside[multi] && inside[multi] !== sel) gBrowser.addToMultiSelectedTabs(inside[multi]);
    if (marks) {
      sel.setAttribute("busy", "true");
      const other = inside.find((t) => t !== sel);
      other?.setAttribute("attention", "true");
    }
    g.collapsed = collapsed;
    await wait(900);
    document.documentElement.toggleAttribute("hune-sidebar-peek", !!window.__rc16Peek);
    await wait(window.__rc16Peek ? 900 : 100);
    return true;
  })();`;

/** A loose selected pill: its box and colour (the reference). */
const LOOSE = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const { g, before } = window.__rc16;
    const prev = gBrowser.selectedTab, folded = g.collapsed;
    gBrowser.selectedTab = before;
    await wait(700);
    const p = before.querySelector(".tab-background").getBoundingClientRect();
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = c.height = 1;
    const k = c.getContext("2d");
    k.drawWindow(window, Math.floor((p.left + p.right) / 2), Math.floor(p.top + 6), 1, 1, "rgb(255,0,255)");
    const mid = [...k.getImageData(0, 0, 1, 1).data].slice(0, 3);
    gBrowser.selectedTab = prev;
    if (g.collapsed !== folded) g.collapsed = folded;
    await wait(700);
    return { mid, box: { l: p.left, t: p.top, r: p.right, b: p.bottom } };
  })();`;

/** The folder's painted pixels, read in one drawWindow (L, R: the loose pill's edges). */
const MEASURE = `
  const [L, R] = arguments;
  const { g, plain } = window.__rc16;
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const head = r(g.querySelector(":scope > .tab-group-label-container"));
  const tabs = [...g.querySelectorAll(":scope > .tabbrowser-tab")].filter((t) => t.getBoundingClientRect().height > 0);
  const rows = [{ what: "the folder's row", ...head, selected: false }]
    .concat(tabs.map((t) => ({ what: "tab " + t.label, ...r(t), selected: t.selected, pill: r(t.querySelector(".tab-background")) })));
  const last = rows[rows.length - 1];
  const x0 = Math.floor(L) - 8, top = Math.floor(head.t) - 4;
  const w = Math.ceil(R - L) + 16, h = Math.ceil(last.b - head.t) + 12;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = w; c.height = h;
  const k = c.getContext("2d");
  k.drawWindow(window, x0, top, w, h, "rgb(255,0,255)");
  const d = k.getImageData(0, 0, w, h).data;
  const at = (x, y) => { const i = (Math.floor(y - top) * w + Math.floor(x - x0)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const hline = (y) => Array.from({ length: w }, (_, i) => at(x0 + i, y));
  const vline = (x, from, to) => { const out = []; for (let y = Math.ceil(from); y < to; y++) out.push(at(x, y)); return out; };
  const lines = [];
  rows.forEach((row, i) => {
    const isLast = i === rows.length - 1;
    const ys = i === 0 ? [row.t + 8, isLast ? row.b - 8 : row.b - 2] : [row.t + 2, row.t + 6, isLast ? row.b - 8 : row.b - 2];
    for (const y of ys) lines.push({ row: i, y: Math.round(y - head.t), px: hline(y) });
  });
  // A multiselection draws Firefox's ring round the pills: no pill check.
  const pills = gBrowser.multiSelectedTabsCount > 1 ? [] : rows.filter((row) => row.selected).map((row) => {
    const y = row.pill.t + 6;
    return { what: row.what, line: hline(y), mid: at((row.pill.l + row.pill.r) / 2, y) };
  });
  // The sidebar itself, column by column: a loose tab's row that is not
  // selected (its top, above its icon and words).
  const q = plain.getBoundingClientRect();
  const k2 = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d");
  k2.canvas.width = w; k2.canvas.height = 1;
  k2.drawWindow(window, x0, Math.floor(q.top + 3), w, 1, "rgb(255,0,255)");
  const e = k2.getImageData(0, 0, w, 1).data;
  const side = Array.from({ length: w }, (_, i) => [e[i * 4], e[i * 4 + 1], e[i * 4 + 2]]);
  const midY = (head.t + head.b) / 2;
  const col = (x, from, to) => ({ x: Math.floor(x), px: vline(x, from, to) });
  return {
    side,
    box: (() => { const b = document.getElementById("sidebar-container").getBoundingClientRect(); return { l: b.left, r: b.right }; })(),
    collapsed: g.collapsed, x0, rows: rows.map(({ what, t, b, selected }) => ({ what, t, b, selected })),
    plate: at(L + 2, midY), lines, pills,
    start: col(L + 2, head.t + 8, last.b - 8), end: col(R - 3, head.t + 8, last.b - 8),
    outStart: col(L - 3, head.t, last.b), outEnd: col(R + 2, head.t, last.b),
    under: [L + 2, (L + R) / 2, R - 3].map((x) => ({ x: Math.floor(x), px: [at(x, last.b + 2)] })),
  };`;

export interface LooseRead {
  mid: Px;
  box: { l: number; t: number; r: number; b: number };
}

/** A loose selected pill's edges [l, r) in whole px, and its colour. */
export function looseSpan(x: LooseRead): { l: number; r: number; pill: Px } {
  return { l: Math.round(x.box.l), r: Math.round(x.box.r), pill: x.mid };
}

/** A column of pixels at x, top to bottom. */
export interface Col {
  x: number;
  px: Px[];
}

/**
 * The first gap of at least `min` pixels in a run (a rounded pill's edge
 * blends with what is under it over a pixel or two: not a gap), or -1.
 */
export function gapAt(
  px: Px[],
  off: (p: Px, i: number) => boolean,
  min = 3,
): number {
  let start = -1;
  for (let i = 0; i < px.length; i++) {
    if (off(px[i], i)) {
      if (start < 0) start = i;
      if (i - start + 1 >= min) return start;
    } else start = -1;
  }
  return -1;
}

/**
 * The run [lo, hi) of pixels around the middle of `px` that pass `ok`,
 * over gaps of up to 2 pixels (its rounded ends blend).
 */
export function runAround(px: Px[], ok: (p: Px) => boolean): [number, number] {
  const mid = Math.floor(px.length / 2);
  if (!ok(px[mid])) return [mid, mid];
  const walk = (dir: number) => {
    let i = mid, last = mid, miss = 0;
    while (i + dir >= 0 && i + dir < px.length && miss <= 2) {
      i += dir;
      if (ok(px[i])) {
        last = i;
        miss = 0;
      } else miss++;
    }
    return last;
  };
  return [walk(-1), walk(1) + 1];
}

export interface WholeRead {
  collapsed: boolean;
  /**
   * The sidebar's own box (RC17): a row's pixels outside it are the
   * window's frame round a floating sidebar, whose glow changes down the
   * window, not the plate.
   */
  box?: { l: number; r: number };
  x0: number;
  rows: { what: string; t: number; b: number; selected: boolean }[];
  /** The sidebar's own pixels on a loose row, one per x from x0. */
  side: Px[];
  plate: Px;
  lines: { row: number; y: number; px: Px[] }[];
  pills: { what: string; line: Px[]; mid: Px }[];
  start: Col;
  end: Col;
  outStart: Col;
  outEnd: Col;
  under: Col[];
}

/**
 * What is wrong with a folder in the full sidebar (RC16): it is one plate
 * whose every row is painted from the loose pill's start edge `l` to its
 * end edge `r` with no hole, unbroken down both sides, nothing past it or
 * under it; the selected tab's pill is the loose selected pill `pill`,
 * edge to edge. "Painted" is told against the sidebar's own pixel in the
 * same column (`side`), so its gradients and edges do not count.
 */
export function wholeFaults(
  x: WholeRead,
  ref: { l: number; r: number; pill: Px },
): string[] {
  const out: string[] = [];
  const bgAt = (xx: number) =>
    x.side[Math.min(x.side.length - 1, Math.max(0, Math.floor(xx) - x.x0))];
  const bg = bgAt(ref.l + 2);
  const tint = apart(x.plate, bg);
  if (tint < 10) {
    return [
      `the folder's row is not tinted at its start (${x.plate} on ${bg})`,
    ];
  }
  const lim = Math.max(6, Math.min(tint, apart(ref.pill, bg)) / 2);
  const on = (p: Px, xx: number) => apart(p, bgAt(xx)) > lim;
  for (const line of x.lines) {
    const what = `${x.rows[line.row]?.what ?? "a row"} (${line.y} px down)`;
    const inBox = (xx: number) => !x.box || (xx >= x.box.l && xx < x.box.r);
    const idx = line.px.flatMap((p, i) =>
      inBox(x.x0 + i) && on(p, x.x0 + i) ? [i] : []
    );
    if (!idx.length) {
      out.push(`${what}: no plate at all`);
      continue;
    }
    const a = x.x0 + idx[0], b = x.x0 + idx[idx.length - 1] + 1;
    if (Math.abs(a - ref.l) > 1.5 || Math.abs(b - ref.r) > 1.5) {
      out.push(
        `${what}: the plate spans ${a}-${b}, a loose pill ${ref.l}-${ref.r}`,
      );
    }
    const hole = gapAt(
      line.px.slice(idx[0], idx[idx.length - 1] + 1),
      (p, i) => !on(p, x.x0 + idx[0] + i),
    );
    if (hole >= 0) {
      out.push(
        `${what}: the plate is cut at x ${
          x.x0 + idx[0] + hole
        } (the sidebar shows through)`,
      );
    }
  }
  const brk = (c: Col, side: string) => {
    const i = gapAt(c.px, (p) => !on(p, c.x));
    if (i >= 0) {
      out.push(
        `the plate breaks down its ${side} side ${i} px under the row's rounding`,
      );
    }
  };
  brk(x.start, "left");
  brk(x.end, "right");
  if ([x.outStart, x.outEnd].some((c) => c.px.some((p) => on(p, c.x)))) {
    out.push("something of the plate sticks out past its edges");
  }
  if (x.under.some((c) => c.px.some((p) => on(p, c.x)))) {
    out.push("the plate runs on under its last row");
  }
  for (const p of x.pills) {
    if (apart(p.mid, ref.pill) > 12) {
      out.push(
        `${p.what}: the selected pill ${p.mid} is not a loose selected pill ${ref.pill}`,
      );
    }
    const [lo, hi] = runAround(p.line, (q) => apart(q, p.mid) <= 12);
    if (hi > lo) {
      const a = x.x0 + lo, b = x.x0 + hi;
      if (Math.abs(a - ref.l) > 1.5 || Math.abs(b - ref.r) > 1.5) {
        out.push(
          `${p.what}: the selected pill spans ${a}-${b}, a loose one ${ref.l}-${ref.r}`,
        );
      }
    }
  }
  return [...new Set(out)];
}

/** Clicks the folder's row as a user does (folds or unfolds it). */
async function clickRow(m: M): Promise<void> {
  const b = await run<{ x: number; y: number }>(
    m,
    `const h = window.__rc16.g.querySelector(":scope > .tab-group-label-container").getBoundingClientRect();
     const rtl = getComputedStyle(window.__rc16.g).direction === "rtl";
     return { x: rtl ? h.left + 44 : h.right - 44, y: (h.top + h.bottom) / 2 };`,
  );
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        {
          type: "pointerMove",
          x: Math.round(b.x),
          y: Math.round(b.y),
          origin: "viewport",
        },
        { type: "pointerDown", button: 0 },
        { type: "pointerUp", button: 0 },
        { type: "pointerMove", x: 4, y: Math.round(b.y), origin: "viewport" },
      ],
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
  await sleep(900);
}

/** RC16: a folder is one plate in the full sidebar, open or folded. */
export async function checkFolderWhole(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "folder-whole",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/folders.css",
      ),
    );
  type Case = [string, number, number, number, boolean];
  const passes: [string, Record<string, string | boolean>, Case[], boolean][] =
    [
      ["night", { "hune.theme.mode": "night" }, [
        ["1 tab", 1, 0, -1, false],
        ["2 tabs", 2, 1, -1, false],
        ["4 tabs", 4, 1, -1, false],
        ["2 tabs, loose selected", 2, -1, -1, false],
        ["2 tabs, multiselected, busy, attention", 2, 0, 1, true],
      ], false],
      ["day", { "hune.theme.mode": "day" }, [
        ["2 tabs", 2, 1, -1, false],
        ["2 tabs, loose selected", 2, -1, -1, false],
      ], false],
      ["rtl", { "hune.theme.mode": "night", "intl.locale.requested": "ar" }, [
        ["2 tabs", 2, 1, -1, false],
      ], false],
      [
        "compact push",
        {
          "hune.theme.mode": "night",
          "hune.compact.enabled": true,
          "hune.compact.mode": "left",
          "hune.compact.sidebarMode": "push",
        },
        [],
        true,
      ],
      [
        "compact float",
        {
          "hune.theme.mode": "day",
          "hune.compact.enabled": true,
          "hune.compact.mode": "left",
          "hune.compact.sidebarMode": "float",
        },
        [],
        true,
      ],
    ];
  for (const [pass, prefs, cases, peek] of passes) {
    const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
    try {
      const m = s.m;
      await m.setContext("chrome");
      await sleep(3000);
      await run(m, `window.__rc16Peek = ${peek}; return true;`);
      const peekIn = async () => {
        if (!peek) return;
        await run(
          m,
          `document.documentElement.setAttribute("hune-sidebar-peek", ""); return true;`,
        );
        await sleep(900);
      };
      type Ref = { l: number; r: number; pill: Px };
      const refOf = async (tag: string): Promise<Ref | null> => {
        await peekIn();
        const lr = await run<LooseRead>(m, LOOSE);
        const ref = looseSpan(lr);
        if (Number.isFinite(ref.l)) return ref;
        bad(`${tag}: no loose selected pill to compare with`, lr);
        return null;
      };
      const judge = async (tag: string, slug: string, ref: Ref) => {
        await peekIn();
        const x = await run<WholeRead>(m, MEASURE, [ref.l, ref.r]);
        await shot(m, slug);
        const faults = wholeFaults(x, ref);
        d[tag] = {
          ref,
          collapsed: x.collapsed,
          rows: x.rows,
          bg: x.side[Math.floor(ref.l + 2) - x.x0],
          plate: x.plate,
          faults,
        };
        if (faults.length) bad(`${tag}: ${faults.join("; ")}`, d[tag]);
      };
      const slug = pass.replace(/\s+/g, "-");
      // Thomas's path (shot 74): made from the panel's menu, folded and
      // unfolded by clicks on its row.
      const made = await run<string>(m, UI_FOLDER, ["qzdq"]);
      if (made) {
        bad(`${pass}: Thomas's folder could not be made (${made})`, made);
      } else {
        const ref = await refOf(`${pass}, Thomas's folder`);
        if (ref) {
          await judge(`${pass}, Thomas's folder, open`, `${slug}-ui-open`, ref);
          await clickRow(m);
          await judge(
            `${pass}, Thomas's folder, folded by a click`,
            `${slug}-ui-folded`,
            ref,
          );
          await clickRow(m);
          await judge(
            `${pass}, Thomas's folder, unfolded by a click`,
            `${slug}-ui-unfolded`,
            ref,
          );
        }
      }
      for (const [name, n, select, multi, marks] of cases) {
        await run(m, FOLDER, [n, "#2f8f5b"]);
        const ref = await refOf(`${pass}, ${name}`);
        if (!ref) continue;
        for (const folded of [false, true]) {
          await run(m, STATE, [folded, select, multi, marks]);
          const tag = `${pass}, ${name}, ${folded ? "folded" : "open"}`;
          await judge(
            tag,
            `${slug}-${name.replace(/[^a-z0-9]+/gi, "-")}-${
              folded ? "folded" : "open"
            }`,
            ref,
          );
        }
      }
    } finally {
      await quit(s);
    }
  }
}
