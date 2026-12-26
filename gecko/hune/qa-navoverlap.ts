// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: no control of the navigation covers another
// (#122, #121, 1.0.4 lot 10), and the layout of UX page 15 with the
// address in the sidebar (page15()).
//   nav-overlap  in every layout of the address and the top bar (address on
//                top or in the sidebar; top bar normal or reduced;
//                sidebar left or right, full or icons only; compact peeks),
//                at 1280, 900 and 700 px, first switched to while the window
//                is open and then after a restart on that profile: the
//                sidebar button, back, forward, reload, the address field,
//                the site tools button, the main menu, the tab list and the
//                page card are each where nothing else is drawn, and no
//                button or address field is cut by the window or the column
//                that holds it.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import {
  type Finding,
  finding,
  poll,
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
type Pref = string | number | boolean;

export interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** One control as drawn: its whole box and the part that can be seen. */
export interface Drawn {
  name: string;
  box: Rect;
  seen: Rect | null;
  /** Names of the other controls inside this one (the button in the field). */
  holds: string[];
  /** Drawn, but wholly outside the window or the column that holds it. */
  out?: boolean;
  /** The sidebar's box, for a control that lives in the sidebar. */
  column?: Rect | null;
}

/** The controls measured, by name. */
export const CONTROLS: [string, string][] = [
  ["sidebar", "#sidebar-button"],
  ["back", "#back-button"],
  ["forward", "#forward-button"],
  ["reload", "#stop-reload-button"],
  ["address", "#urlbar"],
  ["trust", "#trust-icon-container"],
  ["identity", "#identity-box"],
  ["domain", "#hune-urlbar-domain"],
  ["copy", "#hune-copy-button"],
  ["star", "#star-button-box"],
  ["tools", "#hune-site-tools-button"],
  ["search", "#hune-sidebar-search"],
  ["menu", "#PanelUI-menu-button"],
  // The first bookmark: the row's own box runs under the sidebar, which
  // rises into its free part (topbar.ts, hune-sidebar-rises).
  ["bookmark", "#PlacesToolbarItems > .bookmark-item"],
  ["tabs", "#tabbrowser-tabs"],
  ["page", "#tabbrowser-tabbox"],
];

/** What may be cut by its column or the window: a list scrolls, the page is the page. */
const MAY_BE_CUT = new Set(["tabs", "page"]);

export interface Layout {
  name: string;
  prefs: Record<string, Pref>;
  /** The sidebar in icons only (the launcher collapsed). */
  iconsOnly?: boolean;
  /** Compact: the root attribute that shows the hidden sidebar or top bar. */
  peek?: "hune-sidebar-peek" | "hune-topbar-peek";
}

/** Every pref a layout sets, at its default: each layout starts from here. */
export const BASE: Record<string, Pref> = {
  "hune.urlbar.position": "top",
  "hune.topbar.mode": "normal",
  "hune.topbar.reload": "left",
  "sidebar.position_start": true,
  "hune.compact.enabled": false,
  "hune.compact.mode": "left",
  "browser.toolbars.bookmarks.visibility": "never",
};

const SIDE = { "hune.urlbar.position": "sidebar" };
const MARKS = { "browser.toolbars.bookmarks.visibility": "always" };

export const LEFT_HIDDEN = "sidebar address, top bar left hidden by 1.0.3";

export const LAYOUTS: Layout[] = [
  { name: "top", prefs: {} },
  { name: "top, bookmarks", prefs: { ...MARKS } },
  { name: "top, sidebar right", prefs: { "sidebar.position_start": false } },
  {
    name: "top, reload in the field",
    prefs: { "hune.topbar.reload": "urlbar" },
  },
  { name: "top, icons only", prefs: {}, iconsOnly: true },
  { name: "sidebar address", prefs: { ...SIDE } },
  {
    name: "sidebar address, reduced bar",
    prefs: { ...SIDE, "hune.topbar.mode": "reduced" },
  },
  {
    name: "sidebar address, reduced bar, sidebar right",
    prefs: {
      ...SIDE,
      "hune.topbar.mode": "reduced",
      "sidebar.position_start": false,
    },
  },
  {
    name: "sidebar address, reduced bar, icons only",
    prefs: { ...SIDE, "hune.topbar.mode": "reduced" },
    iconsOnly: true,
  },
  {
    name: "sidebar address, reduced bar, icons only, sidebar right",
    prefs: {
      ...SIDE,
      "hune.topbar.mode": "reduced",
      "sidebar.position_start": false,
    },
    iconsOnly: true,
  },
  {
    name: "sidebar address, reduced bar, icons only, bookmarks",
    prefs: { ...SIDE, ...MARKS, "hune.topbar.mode": "reduced" },
    iconsOnly: true,
  },
  {
    name: "sidebar address, reduced bar, bookmarks",
    prefs: { ...SIDE, ...MARKS, "hune.topbar.mode": "reduced" },
  },
  // A profile 1.0.3 left with the top bar hidden: reduced after the restart,
  // bookmarks and sidebar side kept (migrateTopbarMode).
  {
    name: LEFT_HIDDEN,
    prefs: {
      ...SIDE,
      ...MARKS,
      "hune.topbar.mode": "hidden",
      "sidebar.position_start": false,
    },
  },
  { name: "sidebar address, bookmarks", prefs: { ...SIDE, ...MARKS } },
  {
    name: "sidebar address, bookmarks, sidebar right",
    prefs: { ...SIDE, ...MARKS, "sidebar.position_start": false },
  },
  {
    name: "sidebar address, bookmarks, icons only",
    prefs: { ...SIDE, ...MARKS },
    iconsOnly: true,
  },
  {
    name: "compact, sidebar address, bookmarks",
    prefs: { ...SIDE, ...MARKS, "hune.compact.enabled": true },
  },
  {
    name: "compact, sidebar address, sidebar right",
    prefs: {
      ...SIDE,
      "hune.compact.enabled": true,
      "sidebar.position_start": false,
    },
  },
  {
    name: "compact full, sidebar address, bookmarks, top bar peeking",
    prefs: {
      ...SIDE,
      ...MARKS,
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
    },
    peek: "hune-topbar-peek",
  },
  {
    name: "compact, sidebar peeking",
    prefs: { "hune.compact.enabled": true },
    peek: "hune-sidebar-peek",
  },
  {
    name: "compact full, top bar peeking",
    prefs: { "hune.compact.enabled": true, "hune.compact.mode": "full" },
    peek: "hune-topbar-peek",
  },
  {
    name: "compact, sidebar address, reduced bar, sidebar peeking",
    prefs: {
      ...SIDE,
      "hune.topbar.mode": "reduced",
      "hune.compact.enabled": true,
    },
    peek: "hune-sidebar-peek",
  },
];

/** The layouts started again on their own profile (the DOM moves at start). */
export const AFTER_RESTART = [
  "sidebar address",
  "sidebar address, reduced bar",
  LEFT_HIDDEN,
  "sidebar address, reduced bar, icons only",
  "sidebar address, reduced bar, icons only, sidebar right",
  "sidebar address, bookmarks",
  "compact, sidebar address, bookmarks",
  "top, icons only",
];

export const WIDTHS = [1280, 900, 700];

const SWITCH = "after a switch";
const RESTART = "after a restart";

const area = (a: Rect | null) =>
  a ? Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t) : 0;

function meet(a: Rect, b: Rect): Rect | null {
  const r = {
    l: Math.max(a.l, b.l),
    t: Math.max(a.t, b.t),
    r: Math.min(a.r, b.r),
    b: Math.min(a.b, b.b),
  };
  return r.r - r.l > 0 && r.b - r.t > 0 ? r : null;
}

/**
 * What is wrong in one measured layout: each pair of controls whose seen
 * parts cover each other by more than a pixel both ways, and each button or
 * field whose seen part is smaller than its box (cut by its column or the
 * window). A control inside another (the site tools button in the field) is
 * not a pair.
 */
export function overlaps(drawn: Drawn[], slack = 1): string[] {
  const out: string[] = [];
  const seen = drawn.filter((d) => d.seen && area(d.seen) > 0);
  for (let i = 0; i < seen.length; i++) {
    for (let j = i + 1; j < seen.length; j++) {
      const a = seen[i], b = seen[j];
      if (a.holds.includes(b.name) || b.holds.includes(a.name)) continue;
      const m = meet(a.seen!, b.seen!);
      if (m && m.r - m.l > slack && m.b - m.t > slack) {
        out.push(
          `${a.name} and ${b.name} cover each other (${
            Math.round(m.r - m.l)
          } x ${Math.round(m.b - m.t)} px)`,
        );
      }
    }
  }
  for (const d of drawn) {
    if (MAY_BE_CUT.has(d.name)) continue;
    if (d.out) {
      out.push(`${d.name} is out of reach, outside the window or its column`);
    }
    const c = d.column;
    if (c && d.seen) {
      const past = Math.max(c.l - d.box.l, d.box.r - c.r);
      if (past > slack) {
        out.push(`${d.name} runs ${Math.round(past)} px past the sidebar`);
      }
    }
  }
  for (const d of seen) {
    if (MAY_BE_CUT.has(d.name)) continue;
    const s = d.seen!;
    const cut = Math.max(
      s.l - d.box.l,
      d.box.r - s.r,
      s.t - d.box.t,
      d.box.b - s.b,
    );
    if (cut > slack) out.push(`${d.name} is cut by ${Math.round(cut)} px`);
  }
  return out;
}

const mid = (r: Rect) => ({ x: (r.l + r.r) / 2, y: (r.t + r.b) / 2 });

/**
 * UX page 15 with the address in the sidebar (Thomas, 2026-12-22): back,
 * forward and reload stay in the top bar; the bookmarks share its row; when
 * the field is away a search button stands for it, on the icons column's
 * axis when it is in the column, and its shield and site tools stand in the
 * top bar, in that order, before the menu (#335); the sidebar peeking shows
 * the field, with both in it.
 */
export function page15(
  drawn: Drawn[],
  state: {
    urlbar?: unknown;
    fieldAway?: unknown;
    iconsOnly?: unknown;
    peek?: unknown;
    width?: unknown;
  },
): string[] {
  if (state.urlbar !== "sidebar") return [];
  const out: string[] = [];
  const at = (n: string) => drawn.find((d) => d.name === n && d.seen);
  for (const n of ["back", "forward", "reload"]) {
    if (at(n)?.column) out.push(`${n} is in the sidebar, not in the top bar`);
  }
  const mark = at("bookmark"), nav = at("reload") ?? at("back");
  if (mark && nav && Math.abs(mid(mark.seen!).y - mid(nav.seen!).y) > 3) {
    out.push("the bookmarks are not on the top bar's row");
  }
  const search = at("search");
  if (state.fieldAway && !search) {
    out.push("the field is away and no search button stands for it");
  }
  if (state.fieldAway && !state.peek) {
    const ends = ["trust", "tools"].map((n) => {
      const d = at(n);
      if (!d || d.column) {
        out.push(`the field is away and ${n} is not in the top bar`);
      } else if (nav && Math.abs(mid(d.seen!).y - mid(nav.seen!).y) > 3) {
        out.push(`${n} is not on the top bar's row`);
      }
      return d;
    });
    const xs = [...ends, at("menu")].filter((d) => !!d).map((d) =>
      mid(d.seen!).x
    );
    if (xs.some((x, i) => i > 0 && x <= xs[i - 1])) {
      out.push("shield, site tools and menu are not in that order");
    }
    if (xs.length && xs[0] < Number(state.width ?? 0) / 2) {
      out.push("shield and site tools are not at the end of the row");
    }
  }
  const tabs = at("tabs");
  if (search?.column && tabs && state.iconsOnly) {
    const off = Math.abs(mid(search.seen!).x - mid(tabs.seen!).x);
    if (off > 2) {
      out.push(`search is ${Math.round(off)} px off the icons column's axis`);
    }
  }
  return out;
}

/**
 * Chrome script: each control's box and its seen part, clipped by every
 * ancestor that clips (overflow, paint containment) and by the window; null
 * when it or an ancestor is not displayed, is hidden or is transparent.
 */
const MEASURE = `
  const controls = arguments[0];
  const W = innerWidth, H = innerHeight;
  const up = (el) => el.parentElement ?? el.getRootNode?.()?.host ?? null;
  const rect = (b) => ({ l: b.left, t: b.top, r: b.right, b: b.bottom });
  const meet = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  const els = controls.map(([name, sel]) => [name, document.querySelector(sel)]);
  const sidebar = document.getElementById("sidebar-container");
  const out = [];
  const empty = (r) => r.r - r.l < 1 || r.b - r.t < 1;
  for (const [name, el] of els) {
    if (!el) continue;
    const box = rect(el.getBoundingClientRect());
    let hidden = empty(box);
    let seen = meet(box, { l: 0, t: 0, r: W, b: H });
    for (let a = el; a && !hidden; a = up(a)) {
      const cs = getComputedStyle(a);
      if (cs.display === "none" || cs.visibility !== "visible" || parseFloat(cs.opacity) < 0.05) hidden = true;
      else if (a !== el && (cs.overflowX !== "visible" || cs.overflowY !== "visible" || /paint|strict|content/.test(cs.contain))) {
        seen = meet(seen, rect(a.getBoundingClientRect()));
      }
    }
    const out_ = !hidden && empty(seen);
    const holds = els.filter(([n, o]) => o && o !== el && el.contains(o)).map(([n]) => n);
    const column = sidebar?.contains(el) ? rect(sidebar.getBoundingClientRect()) : null;
    out.push({ name, box, seen: hidden || out_ ? null : seen, holds, out: out_, column });
  }
  return out;
`;

/** The layout the window is in, as its root and tab list say. */
const STATE = `
  const root = document.documentElement;
  const tabs = document.getElementById("tabbrowser-tabs");
  return {
    width: innerWidth,
    urlbar: root.getAttribute("hune-urlbar-position"),
    topbar: root.getAttribute("hune-topbar-mode"),
    savedTopbar: Services.prefs.getStringPref("hune.topbar.mode"),
    right: root.hasAttribute("sidebar-positionend"),
    iconsOnly: !tabs.hasAttribute("expanded"),
    fieldAway: root.hasAttribute("hune-field-away"),
    peek: root.hasAttribute("hune-sidebar-peek"),
    compact: root.getAttribute("hune-compact"),
  };
`;

const r1 = (v: number) => Math.round(v * 10) / 10;
const short = (d: Drawn[]) =>
  Object.fromEntries(
    d.map((x) => [
      x.name,
      x.seen ? [r1(x.seen.l), r1(x.seen.t), r1(x.seen.r), r1(x.seen.b)] : null,
    ]),
  );

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

/** The layout's prefs over BASE, the launcher, the peek; focus on the page. */
async function apply(m: M, layout: Layout): Promise<void> {
  await run(
    m,
    `const [prefs, iconsOnly, peek] = arguments;
     const root = document.documentElement;
     root.removeAttribute("hune-sidebar-peek");
     root.removeAttribute("hune-topbar-peek");
     const MARKS = "browser.toolbars.bookmarks.visibility";
     for (const [k, v] of Object.entries(prefs)) {
       if (k === MARKS) setToolbarVisibility(document.getElementById("PersonalToolbar"), v, true, false);
       else if (typeof v === "boolean") Services.prefs.setBoolPref(k, v);
       else if (typeof v === "number") Services.prefs.setIntPref(k, v);
       else Services.prefs.setStringPref(k, v);
     }
     return new Promise((res) => setTimeout(async () => {
       // The state drawn, read from the tab list: getUIState() keeps the
       // user's choice while the narrow-window rule holds icons only.
       const tabs = document.getElementById("tabbrowser-tabs");
       if (!tabs.hasAttribute("expanded") !== iconsOnly) {
         const s = SidebarController.getUIState();
         await SidebarController.updateUIState({ ...s, launcherExpanded: !iconsOnly });
       }
       if (peek) root.setAttribute(peek, "");
       gBrowser.selectedBrowser.focus();
       res(true);
     }, 300));`,
    [{ ...BASE, ...layout.prefs }, !!layout.iconsOnly, layout.peek ?? null],
  );
}

/** Measures until two reads 250 ms apart agree (motion ended), 6 s at most. */
async function settled(m: M): Promise<Drawn[]> {
  let last = "";
  let got: Drawn[] = [];
  for (let i = 0; i < 24; i++) {
    got = await run<Drawn[]>(m, MEASURE, [CONTROLS]);
    const now = JSON.stringify(short(got));
    if (now === last) return got;
    last = now;
    await sleep(250);
  }
  return got;
}

/** Back can be used (two pages in the tab), so it is drawn where it lives. */
async function withHistory(m: M): Promise<void> {
  await run(
    m,
    `const b = gBrowser.selectedBrowser;
     const load = (u) => new Promise((res) => {
       const l = { onLocationChange(p, r, loc) { if (loc.spec === u) { gBrowser.removeProgressListener(l); res(true); } }, QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]) };
       gBrowser.addProgressListener(l);
       b.fixupAndLoadURIString(u, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
     });
     return load("data:text/html,<title>a</title>a").then(() => load("data:text/html,<title>b</title>b"));`,
  );
}

/**
 * The search button standing for the field opens the centred field, in
 * this tab's mode ("here"), whole in the window, with its shield and its
 * site tools in it; then it goes away.
 */
async function centred(m: M): Promise<
  {
    launcher: string | null;
    field: Rect | null;
    ends: string[];
    w: number;
    after: string | null;
    kept: boolean;
  }
> {
  const got = await run<
    { launcher: string | null; field: Rect | null; ends: string[]; w: number }
  >(
    m,
    `document.getElementById("hune-sidebar-search").doCommand();
     return new Promise((res) => setTimeout(() => {
       const b = document.getElementById("urlbar").getBoundingClientRect();
       gURLBar.value = "qa abandoned";
       res({ launcher: document.documentElement.getAttribute("hune-launcher"),
         field: { l: b.left, t: b.top, r: b.right, b: b.bottom },
         ends: ["trust-icon-container", "hune-site-tools-button"].filter((id) => {
           const el = document.getElementById(id), e = el?.getBoundingClientRect();
           return e && e.width > 8 && el.closest("#urlbar") && e.left >= b.left && e.right <= b.right;
         }),
         w: innerWidth });
     }, 700));`,
  );
  await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
  const after = await poll(
    () =>
      run<string | null>(
        m,
        `return document.documentElement.getAttribute("hune-launcher");`,
      ),
    (v) => v === null,
    3,
  );
  // Abandoned text does not come back in the field.
  const kept = await run<boolean>(
    m,
    `return gURLBar.value === "qa abandoned";`,
  );
  return { ...got, after, kept };
}

async function measure(
  m: M,
  layout: Layout,
  when: string,
  d: Record<string, unknown>,
  bad: (what: string, got: unknown) => void,
): Promise<void> {
  for (const width of WIDTHS) {
    await m.send("WebDriver:SetWindowRect", { width, height: 800 });
    await sleep(300);
    // A switch is made at this width: icons only chosen before a resize is
    // undone by the resize (narrow.ts), as it should be.
    if (when === SWITCH) await apply(m, layout);
    else await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
    const drawn = await settled(m);
    const key = `${layout.name} @${width} ${when}`;
    const state = await run<Record<string, unknown>>(m, STATE);
    // Away, the field waits with no size in the sidebar's head (it takes the
    // focus there): not a control on screen.
    const field = drawn.find((x) => x.name === "address");
    const onScreen = state.fieldAway
      ? drawn.filter((x) => x !== field && !field?.holds.includes(x.name))
      : drawn;
    const wrong = [...overlaps(onScreen), ...page15(onScreen, state)];
    if (
      layout.name === LEFT_HIDDEN && when === RESTART &&
      state.savedTopbar !== "reduced"
    ) {
      wrong.push("the hidden top bar saved by 1.0.3 is not reduced");
    }
    if (state.fieldAway && drawn.some((x) => x.name === "search" && x.seen)) {
      const c = await centred(m);
      d[`${key}, centred field`] = c;
      const f = c.field;
      if (
        c.launcher !== "here" || !f || f.r - f.l < 400 || f.l < 0 ||
        f.r > c.w || f.t < 0
      ) {
        wrong.push("search does not open the centred field whole");
      }
      if (c.ends.length !== 2) {
        wrong.push("the centred field misses its shield or its site tools");
      }
      if (c.after !== null) {
        wrong.push("the centred field stays after a click away");
      }
      if (c.kept) wrong.push("the abandoned text stays in the field");
    }
    d[key] = { wrong, state, at: short(drawn) };
    for (const w of wrong) bad(`${key}: ${w}`, { state, at: short(drawn) });
  }
}

/** Ctrl+B through the input processor, as the keyboard sends it. */
const CTRL_B = `
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  const b = new KeyboardEvent("", { key: "b", code: "KeyB", keyCode: KeyboardEvent.DOM_VK_B });
  tip.keydown(ctrl); tip.keydown(b); tip.keyup(b); tip.keyup(ctrl);
  return true;
`;

/** A mouse event at window coordinates, through the pres shell. */
const MOUSE = `
  const [type, x, y, button] = arguments;
  window.synthesizeMouseEvent(type, x, y,
    { button, buttons: type === "mousedown" ? 1 << button : 0, clickCount: type === "mousemove" ? 0 : 1 },
    { toWindow: true, isAsyncEnabled: false });
  return true;
`;

/** Whether the sidebar can be seen: in the window and not transparent. */
const SIDEBAR_SEEN = `
  const sb = document.getElementById("sidebar-container");
  const b = sb.getBoundingClientRect();
  const inside = Math.min(b.right, innerWidth) - Math.max(b.left, 0);
  return {
    seen: inside > 8 && parseFloat(getComputedStyle(sb).opacity) > 0.05,
    peek: document.documentElement.hasAttribute("hune-sidebar-peek"),
    focusIn: sb.matches(":focus-within"),
    active: document.activeElement?.id || document.activeElement?.localName || null,
    compact: document.documentElement.getAttribute("hune-compact"),
  };
`;

interface SidebarSeen {
  seen: boolean;
  peek: boolean;
  focusIn: boolean;
  active: string | null;
  compact: string | null;
}

/**
 * #139: compact "Hide the sidebar", entered from the sidebar's own menu (a
 * real right click on it) and with Ctrl+B (after a click on a tab, or in
 * the address field in the sidebar): the sidebar stays hidden for 3 s with
 * no pointer near it, comes on a rest at the window's edge and goes when
 * the pointer leaves; left and right.
 */
export async function checkCompactStaysHidden(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "compact-stays-hidden",
        what,
        JSON.stringify(got),
        "visible bug",
        "browser-features/chrome/common/hune-theme/peek.ts",
      ),
    );
  for (const left of [true, false]) {
    for (const how of ["menu", "ctrl+b", "ctrl+b in the field"]) {
      const key = `${left ? "left" : "right"}, ${how}`;
      const s = await start(bin, {
        prefs: {
          ...QUIET,
          "sidebar.position_start": left,
          "hune.compact.enabled": false,
          "hune.compact.mode": "left",
          "hune.urlbar.position": how === "menu" ? "top" : "sidebar",
        },
      });
      const m = s.m;
      try {
        await m.setContext("chrome");
        await sleep(2000);
        await run(m, `gBrowser.addTrustedTab("about:blank"); return true;`);
        await m.send("WebDriver:SetWindowRect", { width: 1280, height: 800 });
        await sleep(800);
        const g = await run<
          { tab: Rect; empty: Rect; page: Rect; field: Rect; w: number }
        >(
          m,
          `const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
           const tabs = [...gBrowser.tabs].filter((t) => !t.hidden);
           const last = r(tabs[tabs.length - 1]);
           return { tab: r(tabs[0]), empty: { l: last.l, r: last.r, t: last.b + 60, b: last.b + 70 }, page: r(document.getElementById("tabbrowser-tabbox")), field: r(document.getElementById("urlbar")), w: innerWidth };`,
        );
        const mid = (b: Rect) => [(b.l + b.r) / 2, (b.t + b.b) / 2];
        if (how === "menu") {
          // A right click on the sidebar's empty part opens the layout menu.
          const [x, y] = mid(g.empty);
          await run(m, MOUSE, ["mousemove", x, y, 0]);
          const shown = await run<boolean>(
            m,
            `const [x, y] = arguments;
             const menu = document.getElementById("hune-layout-menu");
             const up = new Promise((ok) => menu.addEventListener("popupshown", () => ok(true), { once: true }));
             const send = (type, buttons) => window.synthesizeMouseEvent(type, x, y, { button: 2, buttons, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
             send("mousedown", 2); send("contextmenu", 2); send("mouseup", 0);
             return Promise.race([up, new Promise((ok) => setTimeout(() => ok(false), 3000))]);`,
            [x, y],
          );
          if (!shown) {
            bad(`${key}: the layout menu does not open on the sidebar`, g);
            continue;
          }
          await run(
            m,
            `const menu = document.getElementById("hune-layout-menu");
             const hidden = new Promise((ok) => menu.addEventListener("popuphidden", ok, { once: true }));
             menu.activateItem(document.getElementById("hune-layout-compact-sidebar"));
             return hidden.then(() => true);`,
          );
        } else {
          // A click on a tab, or in the sidebar's address field, then Ctrl+B.
          const [x, y] = mid(how === "ctrl+b" ? g.tab : g.field);
          for (const t of ["mousemove", "mousedown", "mouseup"]) {
            await run(m, MOUSE, [t, x, y, 0]);
          }
          await sleep(300);
          await run(m, CTRL_B);
        }
        // Compact mode is on once its slide has run (the root's attribute
        // comes after the motion): wait for it, not for a time.
        const on = await poll(
          () =>
            run<string | null>(
              m,
              `return document.documentElement.getAttribute("hune-compact");`,
            ),
          (v) => v === "true",
          5,
        );
        if (on !== "true") {
          bad(`${key}: compact mode did not turn on`, on);
          continue;
        }
        // The pointer leaves for the middle of the page.
        const [px, py] = mid(g.page);
        await run(m, MOUSE, ["mousemove", px, py, 0]);
        const samples: SidebarSeen[] = [];
        for (let i = 0; i < 12; i++) {
          await sleep(250);
          samples.push(await run<SidebarSeen>(m, SIDEBAR_SEEN));
        }
        const last = samples[samples.length - 1];
        d[`${key}: 3 s without the pointer`] = samples.filter((_, i) =>
          i % 4 === 3
        );
        if (last.compact !== "true") {
          bad(`${key}: compact mode did not turn on`, last);
          continue;
        }
        if (samples.slice(4).some((x) => x.seen)) {
          bad(
            `${key}: the hidden sidebar shows again with no pointer near it`,
            samples.slice(4).find((x) => x.seen),
          );
        }
        // A rest at the window's edge brings it; leaving takes it away.
        const ex = left ? 2 : g.w - 2;
        await run(m, MOUSE, ["mousemove", ex, py, 0]);
        await run(m, MOUSE, ["mousemove", ex, py + 4, 0]);
        await sleep(1500);
        const edge = await run<SidebarSeen>(m, SIDEBAR_SEEN);
        await run(m, MOUSE, ["mousemove", px, py, 0]);
        await sleep(2500);
        const away = await run<SidebarSeen>(m, SIDEBAR_SEEN);
        d[`${key}: edge, then away`] = { edge, away };
        if (!edge.seen) {
          bad(`${key}: a rest at the edge does not bring it`, edge);
        }
        if (away.seen) {
          bad(`${key}: the sidebar stays after the pointer left it`, away);
        }
      } finally {
        await quit(s);
      }
    }
  }
}

export async function checkNavOverlap(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "nav-overlap",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-profile-" });
  // The layouts started again: each is set in one session, measured in the
  // next one on the same profile (its prefs and the launcher's state come
  // from the profile, not from this script).
  const again = AFTER_RESTART.map((n) => LAYOUTS.find((l) => l.name === n)!);
  for (let i = 0; i <= again.length; i++) {
    const s = await start(bin, { profile, prefs: QUIET });
    try {
      await s.m.setContext("chrome");
      await sleep(2000);
      await withHistory(s.m);
      if (i === 0) {
        await run(
          s.m,
          `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
           return PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/", title: "Example" }).then(() => true);`,
        );
        for (const layout of LAYOUTS) {
          await measure(s.m, layout, SWITCH, d, bad);
        }
      } else {
        await measure(s.m, again[i - 1], RESTART, d, bad);
      }
      if (i < again.length) {
        await s.m.send("WebDriver:SetWindowRect", { width: 1280, height: 800 });
        await sleep(600);
        await apply(s.m, again[i]);
        await sleep(1000);
      }
    } finally {
      await quit(s);
    }
  }
}

/** Every control of the sidebar and the bookmarks bar that is drawn in the window, and what is under its centre when it is not itself. */
const HITS = `
  const all = document.querySelectorAll("#sidebar-container :is(toolbarbutton, .tabbrowser-tab), #PersonalToolbar toolbarbutton");
  const name = (el) => el.id || el.getAttribute("label") || el.className || el.localName;
  const out = { seen: [], covered: [] };
  for (const el of all) {
    const b = el.getBoundingClientRect();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (b.width < 8 || b.height < 8 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || getComputedStyle(el).pointerEvents === "none") continue;
    const at = document.elementFromPoint(x, y);
    out.seen.push(name(el));
    if (at !== el && !el.contains(at)) out.covered.push(name(el) + " under " + (at ? name(at) : "nothing"));
  }
  // The handle on the sidebar's edge, a few pixels wide (#440).
  const edge = document.getElementById("sidebar-launcher-splitter");
  if (edge.checkVisibility()) {
    const b = edge.getBoundingClientRect();
    for (const k of [0.1, 0.5, 0.9]) {
      const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height * k);
      out.seen.push(edge.id);
      if (at !== edge) out.covered.push(edge.id + " under " + (at ? name(at) : "nothing"));
    }
  }
  return out;
`;

/** A click at the New tab row's centre: the tabs it opens, or the menu a right click shows. */
const NEW_TAB_CLICK = `
  const [button] = arguments;
  const b = document.getElementById("vertical-tabs-newtab-button").getBoundingClientRect();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const send = (type, buttons) => window.synthesizeMouseEvent(type, x, y, { button, buttons, clickCount: type === "mousemove" ? 0 : 1 }, { toWindow: true, isAsyncEnabled: false });
  const tabs = gBrowser.tabs.length;
  let menu = null;
  const shown = (e) => { if (e.target.localName === "menupopup") menu = e.target.id; };
  window.addEventListener("popupshown", shown);
  send("mousemove", 0);
  send("mousedown", button === 2 ? 2 : 1);
  if (button === 2) send("contextmenu", 2);
  send("mouseup", 0);
  return new Promise((res) => setTimeout(() => {
    window.removeEventListener("popupshown", shown);
    const opened = gBrowser.tabs.length - tabs;
    if (opened) gBrowser.removeTab(gBrowser.selectedTab);
    if (menu) document.getElementById(menu).hidePopup();
    res({ opened, menu });
  }, 800));
`;

/**
 * New tab clicked again and again, its tabs left open, at the top, middle and
 * bottom of the row: each click finds the row, lit, and opens a tab.
 */
const NEW_TAB_AGAIN = `
  const row = document.getElementById("vertical-tabs-newtab-button");
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  return (async () => {
    const before = new Set(gBrowser.tabs), was = gBrowser.selectedTab, clicks = [];
    for (const k of [0.5, 0.15, 0.85, 0.5]) {
      const b = row.getBoundingClientRect();
      const x = b.x + b.width / 2, y = b.y + b.height * k;
      const send = (type, buttons) => window.synthesizeMouseEvent(type, x, y, { button: 0, buttons, clickCount: type === "mousemove" ? 0 : 1 }, { toWindow: true, isAsyncEnabled: false });
      const at = document.elementFromPoint(x, y);
      const tabs = gBrowser.tabs.length;
      send("mousemove", 0);
      await wait(150);
      const lit = row.matches(":hover");
      send("mousedown", 1);
      send("mouseup", 0);
      await wait(800);
      clicks.push({ k, found: !!at && row.contains(at), lit, opened: gBrowser.tabs.length - tabs });
    }
    gBrowser.selectedTab = was;
    for (const t of [...gBrowser.tabs]) if (!before.has(t)) gBrowser.removeTab(t, { animate: false });
    return clicks;
  })();
`;

const HIT_LAYOUTS: (Layout & { full?: boolean })[] = [
  { name: "top, bookmarks", prefs: { ...MARKS } },
  {
    name: "top, sidebar right",
    prefs: { ...MARKS, "sidebar.position_start": false },
  },
  { name: "top, icons only", prefs: { ...MARKS }, iconsOnly: true },
  { name: "top, bookmarks hidden", prefs: {} },
  { name: "sidebar address", prefs: { ...SIDE, ...MARKS } },
  {
    name: "sidebar address, reduced bar",
    prefs: { ...SIDE, ...MARKS, "hune.topbar.mode": "reduced" },
  },
  {
    name: "sidebar address, icons only",
    prefs: { ...SIDE, ...MARKS },
    iconsOnly: true,
  },
  {
    name: "compact, sidebar peeking",
    prefs: { ...MARKS, "hune.compact.enabled": true },
    peek: "hune-sidebar-peek",
  },
  {
    name: "compact top, top bar peeking",
    prefs: {
      ...MARKS,
      "hune.compact.enabled": true,
      "hune.compact.mode": "top",
    },
    peek: "hune-topbar-peek",
  },
  { name: "full screen", prefs: { ...MARKS }, full: true },
];

/**
 * #423: every control of the sidebar and of the bookmarks bar answers where
 * it is drawn, in every layout, left to right and in Arabic; the New tab row
 * opens a tab and its right click the layout menu.
 */
export async function checkSidebarHits(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "sidebar-hits",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/theme/topbar.css",
      ),
    );
  for (const locale of ["en-US", "ar"]) {
    const s = await start(bin, {
      prefs: {
        ...QUIET,
        "intl.locale.requested": locale,
        // Full screen keeps its bars, so there is something to measure.
        "browser.fullscreen.autohide": false,
      },
    });
    const m = s.m;
    try {
      await m.setContext("chrome");
      await sleep(2000);
      await run(
        m,
        `for (let i = 0; i < 3; i++) gBrowser.addTrustedTab("about:blank");
         const parentGuid = PlacesUtils.bookmarks.toolbarGuid;
         return (async () => { for (let i = 0; i < 4; i++) await PlacesUtils.bookmarks.insert({ parentGuid, url: "https://example.org/" + i, title: "qa bookmark " + i }); return true; })();`,
      );
      await m.send("WebDriver:SetWindowRect", { width: 1280, height: 800 });
      for (const layout of HIT_LAYOUTS) {
        const key = `${locale}, ${layout.name}`;
        await apply(m, layout);
        if (layout.full) await run(m, `window.fullScreen = true; return true;`);
        await sleep(1200);
        const got = await run<{ seen: string[]; covered: string[] }>(m, HITS);
        d[key] = got;
        if (!got.seen.length) bad(`${key}: no control measured`, got);
        if (got.covered.length) bad(`${key}: a control is covered`, got);
        // The compact top bar peeks alone: the sidebar's New tab is there
        // all along, as in every other layout.
        if (got.seen.includes("vertical-tabs-newtab-button")) {
          const click = await run<{ opened: number; menu: string | null }>(
            m,
            NEW_TAB_CLICK,
            [0],
          );
          const right = await run<{ opened: number; menu: string | null }>(
            m,
            NEW_TAB_CLICK,
            [2],
          );
          d[`${key}, New tab`] = { click, right };
          if (click.opened !== 1 && click.menu === null) {
            // The row opens the launcher instead of a tab (hune-launcher).
            const launcher = await run<boolean>(
              m,
              `const root = document.documentElement;
               const on = root.hasAttribute("hune-launcher");
               gBrowser.selectedBrowser.focus();
               return on;`,
            );
            if (!launcher) {
              bad(`${key}: New tab does not answer a click`, click);
            }
          }
          // The peek set by hand has no pointer to hold it: newtab-click.
          const again = layout.peek === "hune-sidebar-peek" ? [] : await run<
            { found: boolean; lit: boolean; opened: number }[]
          >(m, NEW_TAB_AGAIN);
          d[`${key}, New tab again`] = again;
          if (again.some((c) => !c.found || !c.lit || c.opened !== 1)) {
            bad(`${key}: New tab does not answer every click`, again);
          }
          if (right.menu !== "hune-layout-menu") {
            bad(
              `${key}: New tab's right click does not open the layout menu`,
              right,
            );
          }
        }
        if (layout.full) {
          await run(m, `window.fullScreen = false; return true;`);
          await sleep(1200);
        }
      }
    } finally {
      await quit(s).catch(console.error);
    }
  }
}
