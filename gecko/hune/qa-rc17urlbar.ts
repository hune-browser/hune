// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of RC16, the address field
// (RC17). Each check measures what the eye saw, from painted pixels.
//   urlbar-typed   the field and the words typed in it ("y", then "yy")
//                  always on show above their results: compact mode (the
//                  sidebar or the top bar hidden, pushing or floating), the
//                  address in the top bar and in the sidebar, the window in
//                  full screen; opened by Ctrl+L, Ctrl+T and a click; day
//                  and night. The field in the window, nothing over its
//                  words (a hit test), no blur and no fade on it or its
//                  parents, the results under it, and the typed letters
//                  painted sharp (shots 76, 77).
//   zoom-pill-shown  the zoom level in the address field below 100 %
//                  (90, 50 and 30 % by real Ctrl+wheel notches) and above
//                  it: the pill drawn (its words' pixels), not covered, in
//                  the field, focused or not, address on top, in the
//                  sidebar and in compact mode; a real click goes back to
//                  100 % and the pill goes.
//   zoom-relaunch  the launches zoom-pill-shown does not make: the same
//                  profile started again, its features read back from
//                  Gecko's startup cache, and a second window opened in the
//                  session: each takes Ctrl+wheel and Ctrl+L (#357).
//   icon-fade      icons that come and go fade, sampled every frame: a
//                  tab's close button on hover (in and out), the zoom pill
//                  at a zoom change and back to 100 % (in and out); never
//                  at full strength on their first frame, steadily up or
//                  down, settled within 260 ms at the strength they had.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";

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
      path.join(OUT, "shots", `rc17-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/** Pointer actions on the window (real mouse events). */
async function pointer(m: M, actions: Record<string, unknown>[]) {
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions,
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
}

const moveTo = (x: number, y: number, duration = 60) => ({
  type: "pointerMove",
  x: Math.round(x),
  y: Math.round(y),
  origin: "viewport",
  duration,
});

async function clickAt(m: M, x: number, y: number) {
  await pointer(m, [
    moveTo(x, y),
    { type: "pointerDown", button: 0 },
    { type: "pointerUp", button: 0 },
  ]);
}

/** Real key events: "ctrl-l", "ctrl-t", "escape" or one letter. */
const KEYS = `
  const [keys] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  for (const k of keys) {
    if (k === "ctrl-minus" || k === "ctrl-0") {
      const e = k === "ctrl-0"
        ? new KeyboardEvent("", { key: "0", code: "Digit0", keyCode: 48 })
        : new KeyboardEvent("", { key: "-", code: "Minus", keyCode: 173 });
      tip.keydown(ctrl); tip.keydown(e); tip.keyup(e); tip.keyup(ctrl);
    } else if (k.startsWith("ctrl-")) {
      const c = k.slice(5);
      const e = new KeyboardEvent("", { key: c, code: "Key" + c.toUpperCase(), keyCode: c.toUpperCase().charCodeAt(0) });
      tip.keydown(ctrl); tip.keydown(e); tip.keyup(e); tip.keyup(ctrl);
    } else if (k === "escape") {
      const e = new KeyboardEvent("", { key: "Escape", code: "Escape", keyCode: KeyboardEvent.DOM_VK_ESCAPE });
      tip.keydown(e); tip.keyup(e);
    } else {
      const e = new KeyboardEvent("", { key: k, code: "Key" + k.toUpperCase(), keyCode: k.toUpperCase().charCodeAt(0) });
      tip.keydown(e); tip.keyup(e);
    }
  }
  return true;`;

async function keys(m: M, k: string[]) {
  await run(m, KEYS, [k]);
}

/**
 * The strongest colour step in a block of the window against its most
 * common colour: sharp letters step far (> 250 summed over R, G and B),
 * blurred or faded ones barely.
 */
const INK = `
  const [x, y, w, h] = arguments;
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.drawWindow(window, Math.floor(x), Math.floor(y), W, H, "rgb(255,0,255)");
  const d = g.getImageData(0, 0, W, H).data;
  const freq = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const k = (d[i] >> 3) + "," + (d[i + 1] >> 3) + "," + (d[i + 2] >> 3);
    freq.set(k, (freq.get(k) ?? 0) + 1);
  }
  let top = null, n = -1;
  for (const [k, v] of freq) if (v > n) { n = v; top = k; }
  const bg = top.split(",").map((v) => Number(v) * 8 + 4);
  let max = 0, count = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
    if (a > max) max = a;
    if (a > 120) count++;
  }
  return { bg, max, count };`;

export interface Ink {
  bg: number[];
  max: number;
  count: number;
}

interface B {
  l: number;
  t: number;
  r: number;
  b: number;
}

// ------------------------------------------------------------ urlbar-typed

/** The field, the words in it, what covers them, their parents' looks. */
const TYPED = `
  const urlbar = document.getElementById("urlbar");
  const input = document.getElementById("urlbar-input");
  const view = urlbar.querySelector(".urlbarView");
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const rows = view ? [...view.querySelectorAll(".urlbarView-row")].filter((x) => !x.hidden && x.getBoundingClientRect().height > 0) : [];
  const ib = input.getBoundingClientRect();
  const cx = ib.left + Math.min(10, ib.width / 2), cy = ib.top + ib.height / 2;
  const hit = document.elementFromPoint(cx, cy);
  let opacity = 1;
  const looks = [];
  for (let e = input; e && e.nodeType === 1; e = e.parentElement ?? e.getRootNode()?.host) {
    const s = getComputedStyle(e);
    opacity *= parseFloat(s.opacity);
    const name = e.id || e.localName;
    if (s.filter !== "none") looks.push(name + " filter " + s.filter);
    if (s.visibility !== "visible") looks.push(name + " " + s.visibility);
    if (s.display === "none") looks.push(name + " display none");
    if (s.transform !== "none") looks.push(name + " transform " + s.transform);
  }
  const root = document.documentElement;
  return {
    value: input.value,
    focused: urlbar.hasAttribute("focused"),
    open: urlbar.hasAttribute("open") || !!view?.matches(":popover-open"),
    launcher: root.hasAttribute("hune-launcher"),
    root: ["sizemode", "inFullscreen", "hune-compact", "hune-compact-mode", "hune-compact-sidebar", "hune-urlbar-position", "hune-topbar-peek", "hune-sidebar-peek"].map((a) => a + "=" + root.getAttribute(a)).join(" "),
    win: [innerWidth, innerHeight],
    input: r(input), field: r(urlbar.querySelector(".urlbar-input-container")), urlbar: r(urlbar),
    view: r(view), first: r(rows[0]), rows: rows.length,
    hit: hit ? (hit.id || hit.localName) + (hit.className && typeof hit.className === "string" ? "." + hit.className.split(" ")[0] : "") : null,
    hitIn: !!hit && (hit === input || !!hit.closest?.(".urlbar-input-container")),
    opacity, looks,
    toolbox: r(document.getElementById("navigator-toolbox")),
    place: [urlbar, view].map((e) => { if (!e) return null; const s = getComputedStyle(e);
      return [e.id || e.className, s.position, s.top, s.left, s.positionAnchor ?? "", s.marginTop, e.matches(":popover-open")].join(" "); }),
  };`;

export interface TypedRead {
  value: string;
  focused: boolean;
  open: boolean;
  launcher: boolean;
  root: string;
  win: number[];
  input: B | null;
  field: B | null;
  view: B | null;
  first: B | null;
  rows: number;
  hit: string | null;
  hitIn: boolean;
  opacity: number;
  looks: string[];
}

/** What keeps the typed words from being read, from a read and its ink. */
export function typedFaults(x: TypedRead, want: string, ink: Ink): string[] {
  const out: string[] = [];
  if (x.value !== want) {
    out.push(`the field holds "${x.value}", not the typed "${want}"`);
  }
  const i = x.input;
  if (!i || i.r - i.l < 20 || i.b - i.t < 8) {
    out.push("the field has no box");
    return out;
  }
  const [w, h] = x.win;
  if (i.t < 0 || i.b > h || i.l < 0 || i.r > w) {
    out.push(
      `the field is out of the window (${Math.round(i.l)},${
        Math.round(i.t)
      } to ${Math.round(i.r)},${Math.round(i.b)})`,
    );
  }
  if (!x.hitIn) out.push(`the field's words are under ${x.hit}`);
  if (x.opacity < 0.95) {
    out.push(`the field is faded (opacity ${x.opacity.toFixed(2)})`);
  }
  const blur = x.looks.filter((l) => / filter | hidden| display none/.test(l));
  if (blur.length) out.push(`the field is drawn ${blur.join(", ")}`);
  const f = x.first;
  if (
    f && f.t < i.b - 1 && f.b > i.t + 1 && f.l < i.r && f.r > i.l
  ) {
    out.push(
      `the first result (${Math.round(f.t)} to ${
        Math.round(f.b)
      }) covers the field (${Math.round(i.t)} to ${Math.round(i.b)})`,
    );
  }
  if (ink.max < 250 || ink.count < 6) {
    out.push(
      `the typed words are not painted sharp (strongest step ${ink.max}, ${ink.count} inked px)`,
    );
  }
  return out;
}

interface Layout {
  name: string;
  prefs: Record<string, string | number | boolean>;
  full?: boolean;
}

const LAYOUTS: Layout[] = [
  { name: "top", prefs: { "hune.urlbar.position": "top" } },
  {
    name: "compact-left-push-top",
    prefs: {
      "hune.urlbar.position": "top",
      "hune.compact.enabled": true,
      "hune.compact.mode": "left",
      "hune.compact.sidebarMode": "push",
    },
  },
  {
    name: "compact-full-push-top",
    prefs: {
      "hune.urlbar.position": "top",
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
      "hune.compact.sidebarMode": "push",
    },
  },
  {
    name: "compact-full-float-top",
    prefs: {
      "hune.urlbar.position": "top",
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
      "hune.compact.sidebarMode": "float",
    },
  },
  {
    name: "compact-left-push-sidebar",
    prefs: {
      "hune.urlbar.position": "sidebar",
      "hune.compact.enabled": true,
      "hune.compact.mode": "left",
      "hune.compact.sidebarMode": "push",
    },
  },
  {
    name: "compact-left-float-sidebar",
    prefs: {
      "hune.urlbar.position": "sidebar",
      "hune.compact.enabled": true,
      "hune.compact.mode": "left",
      "hune.compact.sidebarMode": "float",
    },
  },
  {
    name: "compact-full-push-sidebar",
    prefs: {
      "hune.urlbar.position": "sidebar",
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
      "hune.compact.sidebarMode": "push",
    },
  },
  {
    name: "fullscreen-top",
    prefs: { "hune.urlbar.position": "top" },
    full: true,
  },
  {
    name: "fullscreen-sidebar",
    prefs: { "hune.urlbar.position": "sidebar" },
    full: true,
  },
  {
    name: "fullscreen-compact-full-top",
    prefs: {
      "hune.urlbar.position": "top",
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
    },
    full: true,
  },
];

const DAY = new Set([
  "compact-left-push-top",
  "compact-full-push-top",
  "compact-left-push-sidebar",
  "fullscreen-top",
]);

/** Back to rest: the field closed and blurred, the page focused. */
async function rest(m: M) {
  await keys(m, ["escape", "escape"]);
  await run(
    m,
    `for (const a of ["hune-launcher", "hune-topbar-peek", "hune-sidebar-peek"]) document.documentElement.removeAttribute(a);
     try { gURLBar.view.close(); } catch {}
     gBrowser.selectedBrowser.focus(); return true;`,
  );
  await pointer(m, [moveTo(700, 600)]);
  await sleep(900);
}

/** Opens the field the way `how` says (Ctrl+L, Ctrl+T or a click). */
async function openField(m: M, how: string, layout: Layout): Promise<boolean> {
  if (how !== "click") {
    await keys(m, [how]);
    await sleep(700);
    return true;
  }
  const compact = !!layout.prefs["hune.compact.enabled"];
  const inSidebar = layout.prefs["hune.urlbar.position"] === "sidebar";
  // Bring the bar holding the field in first, as the pointer resting on
  // the window's edge does (peek.ts).
  if (compact) {
    await run(
      m,
      `document.documentElement.setAttribute(arguments[0], ""); return true;`,
      [inSidebar ? "hune-sidebar-peek" : "hune-topbar-peek"],
    );
    await sleep(900);
  } else if (layout.full) {
    await pointer(m, [moveTo(720, 2), moveTo(722, 1, 400)]);
    await sleep(1100);
  }
  // The bar slides in over a moment: read the field again until its centre and
  // its left words (the point the typed check tests) both sit under the field,
  // then click where it is now. It still clicks if it never settles, so the
  // fault shows.
  let b: B | null = null;
  for (let i = 0; i < 20; i++) {
    const r = await run<{ b: B | null; ok: boolean }>(
      m,
      `const e = document.getElementById("urlbar-input"); const b = e.getBoundingClientRect();
       if (!b.width) return { b: null, ok: false };
       const under = (x) => { const h = document.elementFromPoint(x, b.top + b.height / 2); return !!h && (h === e || !!h.closest?.(".urlbar-input-container")); };
       return { b: { l: b.left, t: b.top, r: b.right, b: b.bottom }, ok: under(b.left + b.width / 2) && under(b.left + Math.min(10, b.width / 2)) };`,
    );
    b = r.b;
    if (r.ok) break;
    await sleep(150);
  }
  if (!b || b.t < 0 || b.b > 900) return false;
  await clickAt(m, (b.l + b.r) / 2, (b.t + b.b) / 2);
  await sleep(700);
  return true;
}

export async function checkUrlbarTyped(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "urlbar-typed",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  for (const theme of ["night", "day"]) {
    for (const layout of LAYOUTS) {
      if (theme === "day" && !DAY.has(layout.name)) continue;
      await withHune(bin, {
        "hune.theme.mode": theme,
        ...layout.prefs,
      }, async (m) => {
        await openTab(m, "about:robots");
        await m.setContext("chrome");
        await sleep(1500);
        if (layout.full) {
          await run(m, `window.fullScreen = true; return true;`);
          await sleep(2000);
        }
        await rest(m);
        for (const how of ["ctrl-l", "ctrl-t", "click"]) {
          const tag = `${theme}, ${layout.name}, ${how}`;
          if (!await openField(m, how, layout)) {
            d[tag] = "the field could not be reached for a click";
            await rest(m);
            continue;
          }
          for (const want of ["y", "yy"]) {
            await keys(m, ["y"]);
            await sleep(900);
            const x = await run<TypedRead>(m, TYPED);
            let ink: Ink = { bg: [], max: 0, count: 0 };
            if (x.input && x.input.r > x.input.l) {
              const cy = (x.input.t + x.input.b) / 2;
              ink = await run<Ink>(m, INK, [
                Math.max(0, x.input.l - 2),
                Math.max(0, cy - 9),
                Math.min(48, x.input.r - x.input.l),
                18,
              ]);
            }
            const faults = typedFaults(x, want, ink);
            d[`${tag}, "${want}"`] = { read: x, ink, faults };
            if (faults.length) {
              bad(`${tag}, "${want}": ${faults.join("; ")}`, { read: x, ink });
            }
            if (want === "yy") {
              await shot(
                m,
                `typed-${theme}-${layout.name}-${how.replace("ctrl-", "")}`,
              );
            }
          }
          await rest(m);
        }
      });
    }
  }
}

// ------------------------------------------------------------ fullscreen-keys

/** What the window shows once a key has been pressed in full screen. */
const FS_STATE = `
  const u = document.getElementById("urlbar-input").getBoundingClientRect();
  return {
    fullScreen: window.fullScreen,
    focused: gURLBar.focused,
    field: u.width > 0 && u.top >= 0 && u.bottom <= innerHeight,
    launcher: document.documentElement.hasAttribute("hune-launcher"),
  };`;

/**
 * #137: in the window's full screen, Ctrl+T and Ctrl+K bring the window back
 * and then do their work (the launcher's field takes focus); Ctrl+L stays in
 * full screen, where Firefox shows the toolbars when the field takes focus.
 */
export async function checkFullscreenKeys(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "fullscreen-keys",
        what,
        JSON.stringify(got).slice(0, 2000),
        "visible bug",
        "gecko/browser-features/chrome/common/hune-theme/fullscreen.ts",
      ),
    );
  await withHune(bin, { "hune.urlbar.position": "top" }, async (m) => {
    await openTab(m, "about:robots");
    await m.setContext("chrome");
    await sleep(1500);
    for (const key of ["ctrl-t", "ctrl-k", "ctrl-l"]) {
      await run(m, `window.fullScreen = true; return true;`);
      await sleep(2000);
      await keys(m, [key]);
      await sleep(1800);
      const x = await run<
        { fullScreen: boolean; focused: boolean; field: boolean }
      >(m, FS_STATE);
      d[key] = x;
      if (key === "ctrl-l") {
        if (!x.fullScreen || !x.field || !x.focused) {
          bad(
            "Ctrl+L in the window's full screen: the field is not shown and focused",
            x,
          );
        }
      } else if (x.fullScreen) {
        bad(`${key} in full screen did not leave full screen`, x);
      } else if (key === "ctrl-t" && (!x.field || !x.focused)) {
        bad(
          "Ctrl+T in full screen: the field is not shown and focused after the exit",
          x,
        );
      }
      await shot(m, `fullscreen-${key}`);
      await run(m, `window.fullScreen = false; return true;`);
      await sleep(1200);
      await rest(m);
    }
  });
  await checkPaletteKey(bin, d, f);
}

/** The palette and the address field after Ctrl+K. */
const PALETTE_STATE = `
  return {
    fullScreen: window.fullScreen,
    palette: !!document.getElementById("command-palette-overlay"),
    focused: gURLBar.focused,
  };`;

/**
 * #137: Ctrl+K with the command palette on opens it (in full screen, after
 * the window has left full screen); with it off the key is Firefox's: no
 * palette, the address field takes focus. Day and night, a shot of each.
 */
async function checkPaletteKey(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "fullscreen-keys",
        what,
        JSON.stringify(got).slice(0, 2000),
        "visible bug",
        "gecko/browser-features/chrome/common/hune-theme/fullscreen.ts",
      ),
    );
  for (const theme of ["night", "day"]) {
    for (const on of [true, false]) {
      await withHune(
        bin,
        {
          "hune.urlbar.position": "top",
          "hune.theme.mode": theme,
          "hune.commandPalette.enabled": on,
        },
        async (m) => {
          await openTab(m, "about:robots");
          await m.setContext("chrome");
          await sleep(1500);
          for (const fs of [false, true]) {
            const tag = `palette-${on ? "on" : "off"}-${
              fs ? "fullscreen" : "window"
            }-${theme}`;
            if (fs) {
              await run(m, `window.fullScreen = true; return true;`);
              await sleep(2000);
            }
            await keys(m, ["ctrl-k"]);
            await sleep(2200);
            const x = await run<
              { fullScreen: boolean; palette: boolean; focused: boolean }
            >(m, PALETTE_STATE);
            d[tag] = x;
            if (on && !x.palette) {
              bad(`${tag}: Ctrl+K did not open the palette`, x);
            }
            if (on && x.fullScreen) bad(`${tag}: still in full screen`, x);
            if (!on && x.palette) {
              bad(`${tag}: the palette opened though it is off`, x);
            }
            if (!on && !x.focused) {
              bad(
                `${tag}: Firefox did not take the key (field not focused)`,
                x,
              );
            }
            await shot(m, tag);
            if (x.palette) {
              await run(
                m,
                `window.dispatchEvent(new Event("floorp-command-palette-toggle")); return true;`,
              );
            }
            await run(m, `window.fullScreen = false; return true;`);
            await sleep(1200);
            await rest(m);
          }
        },
      );
    }
  }
}

// ------------------------------------------------------------ zoom-pill-shown

/** The pill: its state, box, looks up the tree, what covers it. */
const PILL = `
  const p = document.getElementById("hune-zoom-indicator");
  const u = document.getElementById("urlbar");
  const zb = document.getElementById("urlbar-zoom-button");
  const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  if (!p) return { present: false };
  let opacity = 1;
  const looks = [];
  for (let e = p; e && e.nodeType === 1; e = e.parentElement ?? e.getRootNode()?.host) {
    const s = getComputedStyle(e);
    opacity *= parseFloat(s.opacity);
    const name = e.id || e.localName;
    if (s.display === "none") looks.push(name + " display none");
    if (s.visibility !== "visible") looks.push(name + " " + s.visibility);
    if (s.filter !== "none") looks.push(name + " filter " + s.filter);
  }
  const b = p.getBoundingClientRect();
  const hit = b.width > 0 ? document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) : null;
  return {
    present: true, hidden: p.hidden, text: p.firstChild?.textContent ?? "",
    zoom: ZoomManager.zoom, box: r(p), urlbar: r(u), win: [innerWidth, innerHeight],
    parent: p.parentNode?.id ?? null, opacity, looks,
    hit: hit ? (hit.id || hit.localName) : null, hitIn: !!hit && (hit === p || p.contains(hit)),
    focused: u.hasAttribute("focused"),
    firefoxButton: zb ? { hidden: zb.hidden, label: zb.getAttribute("label") } : null,
  };`;

export interface PillRead {
  present: boolean;
  hidden?: boolean;
  text?: string;
  zoom?: number;
  box?: B;
  urlbar?: B;
  win?: number[];
  opacity?: number;
  looks?: string[];
  hit?: string | null;
  hitIn?: boolean;
}

/** What keeps the pill from showing `want` ("90 %"). */
export function zoomPillFaults(x: PillRead, want: string, ink: Ink): string[] {
  if (!x.present) return ["no zoom pill in the window"];
  const out: string[] = [];
  if (x.hidden) out.push("the pill is hidden");
  if (x.text !== want) out.push(`the pill says "${x.text}", not "${want}"`);
  const b = x.box, u = x.urlbar;
  if (!b || b.r - b.l < 24 || b.b - b.t < 10) {
    out.push("the pill has no box");
    return out;
  }
  if (b.b - b.t > 26) out.push("the pill's level wraps onto two lines");
  if (u && (b.l < u.l - 1 || b.r > u.r + 1 || b.t < u.t - 1 || b.b > u.b + 1)) {
    out.push("the pill is not inside the address field");
  }
  const [w, h] = x.win ?? [Infinity, Infinity];
  if (b.t < 0 || b.b > h || b.l < 0 || b.r > w) {
    out.push("the pill is out of the window");
  }
  if ((x.opacity ?? 1) < 0.95) {
    out.push(`the pill is faded (opacity ${x.opacity?.toFixed(2)})`);
  }
  if (x.looks?.length) out.push(`the pill is drawn ${x.looks.join(", ")}`);
  if (!x.hitIn) out.push(`the pill is under ${x.hit}`);
  if (ink.max < 250 || ink.count < 6) {
    out.push(
      `the pill's level is not painted (strongest step ${ink.max}, ${ink.count} inked px)`,
    );
  }
  return out;
}

const ZOOM_PAGE =
  "data:text/html,<title>Zoom</title><body style='margin:0;height:3000px;width:3000px;font:20px sans-serif'><p>zoom</p>";

/**
 * Why a window did not zoom, read once when it fails: seen on CI in 2 of
 * 126 windows of #358, where Ctrl+L did not reach the field either, and
 * never explained. Says whether the input stops at the window (a dialog, an
 * element over the page), on its way to the page, or in Hune's zoom.
 */
async function inputEvidence(m: M): Promise<unknown> {
  try {
    await m.setContext("chrome");
    const chrome = await run<Record<string, unknown>>(
      m,
      `return (async () => {
       const b = gBrowser.selectedBrowser, r = b.getBoundingClientRect();
       const hit = document.elementFromPoint(r.left + 300, r.top + 200);
       window.__huneQaWheel = 0;
       window.addEventListener("wheel", () => window.__huneQaWheel++, true);
       window.__huneQaKeys = [];
       for (const type of ["keydown", "keyup"]) {
         window.addEventListener(type, (e) => window.__huneQaKeys.push(type + " " + e.key + (e.defaultPrevented ? " taken" : "")), { capture: true, mozSystemGroup: true });
       }
       const actor = (() => {
         try { return b.browsingContext.currentWindowGlobal.getActor("HuneZoom"); }
         catch (e) { return String(e); }
       })();
       const state = typeof actor === "string" ? actor : await Promise.race([
         actor.sendQuery("HuneZoom:State").catch(String),
         new Promise((ok) => setTimeout(ok, 2000, "no answer")),
       ]);
       return {
         uri: b.currentURI.spec.slice(0, 40), pid: b.browsingContext.currentWindowGlobal?.osPid,
         hit: hit === b ? "the page" : hit?.id || hit?.localName,
         activeWindow: Services.focus.activeWindow === window,
         focused: document.activeElement?.id || document.activeElement?.localName,
         dialog: !!window.gDialogBox?.isOpen,
         inert: [...document.querySelectorAll("[inert]")].map((e) => e.id || e.localName),
         windows: [...Services.wm.getEnumerator(null)].map((w) => w.location.href),
         state,
       };
       })();`,
    );
    await m.setContext("content");
    await m.executeScript(
      `window.__huneQaWheel = 0; addEventListener("wheel", () => window.__huneQaWheel++, true);
       window.__huneQaKeys = []; addEventListener("keydown", (e) => window.__huneQaKeys.push(e.key), true);`,
    );
    await m.setContext("chrome");
    await shot(m, `zoom-failed-${Date.now()}`);
    await notches(m, 1, 1);
    await keys(m, ["ctrl-l"]);
    await sleep(600);
    const chromeAfter = await run(
      m,
      `return { wheel: window.__huneQaWheel, zoom: ZoomManager.zoom, keys: window.__huneQaKeys,
        field: document.getElementById("urlbar").hasAttribute("focused"),
        focused: document.activeElement?.id || document.activeElement?.localName };`,
    );
    await m.setContext("content");
    const page = await m.executeScript(
      `return { wheel: window.__huneQaWheel, keys: window.__huneQaKeys, hidden: document.hidden, focus: document.hasFocus() };`,
    );
    // The same page in another tab: is it this page or the whole window?
    const got = await m.send("WebDriver:GetWindowHandle");
    const handle = String(got?.value ?? got);
    await m.setContext("chrome");
    await run(m, `window.__huneQaTab = gBrowser.selectedTab; return true;`);
    await openTab(m, ZOOM_PAGE);
    await m.setContext("chrome");
    await sleep(2500);
    await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await notches(m, 1, 1);
    const nextTab = await run(m, `return ZoomManager.zoom;`);
    await run(
      m,
      `const t = gBrowser.selectedTab;
       gBrowser.selectedTab = window.__huneQaTab;
       gBrowser.removeTab(t, { animate: false });
       return true;`,
    );
    await m.send("WebDriver:SwitchToWindow", { handle });
    return {
      ...chrome,
      afterOneMoreNotch: { window: chromeAfter, page },
      zoomInAnotherTab: nextTab,
    };
  } catch (e) {
    return String(e).slice(0, 300);
  } finally {
    await m.setContext("chrome");
  }
}

/** `n` real Ctrl+wheel notches over the page, out (1) or in (-1). */
async function notches(m: M, dir: number, n: number) {
  for (let i = 0; i < n; i++) {
    await run(
      m,
      `const [dir] = arguments;
       const b = gBrowser.selectedBrowser.getBoundingClientRect();
       window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, dir * 3, 0,
         WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, dir, 0);
       return true;`,
      [dir],
    );
    await sleep(450);
  }
  await sleep(1300);
}

async function readPill(m: M): Promise<{ x: PillRead; ink: Ink }> {
  const x = await run<PillRead>(m, PILL);
  let ink: Ink = { bg: [], max: 0, count: 0 };
  if (x.box && x.box.r > x.box.l) {
    ink = await run<Ink>(m, INK, [
      x.box.l,
      x.box.t,
      x.box.r - x.box.l,
      x.box.b - x.box.t,
    ]);
  }
  return { x, ink };
}

const PILL_LAYOUTS: Layout[] = [
  { name: "top", prefs: { "hune.urlbar.position": "top" } },
  // Thomas's screen is scaled: the page's own scale reads the window's
  // zoom through the device pixels.
  {
    name: "top-dpr125",
    prefs: {
      "hune.urlbar.position": "top",
      "layout.css.devPixelsPerPx": "1.25",
    },
  },
  {
    name: "top-dpr150",
    prefs: {
      "hune.urlbar.position": "top",
      "layout.css.devPixelsPerPx": "1.5",
    },
  },
  { name: "sidebar", prefs: { "hune.urlbar.position": "sidebar" } },
  {
    name: "compact-left-top",
    prefs: {
      "hune.urlbar.position": "top",
      "hune.compact.enabled": true,
      "hune.compact.mode": "left",
    },
  },
  {
    name: "compact-full-top",
    prefs: {
      "hune.urlbar.position": "top",
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
    },
  },
];

export async function checkZoomPillShown(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "zoom-pill-shown",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "browser-features/chrome/common/hune-zoom/index.ts",
      ),
    );
  for (const theme of ["night", "day"]) {
    for (const layout of PILL_LAYOUTS) {
      if (theme === "day" && layout.name !== "top") continue;
      await withHune(
        bin,
        { "hune.theme.mode": theme, ...layout.prefs },
        async (m) => {
          await openTab(m, ZOOM_PAGE);
          await m.setContext("chrome");
          await sleep(2500);
          const hidden = layout.name === "compact-full-top";
          const peek = async (on: boolean) => {
            if (!hidden) return;
            await run(
              m,
              on
                ? `document.documentElement.setAttribute("hune-topbar-peek", ""); return true;`
                : `document.documentElement.removeAttribute("hune-topbar-peek"); return true;`,
            );
            await sleep(700);
          };
          const look = async (tag: string, want: string, focus: boolean) => {
            if (focus) {
              await keys(m, ["ctrl-l"]);
              await sleep(600);
            } else {
              await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
              await peek(true);
            }
            const { x, ink } = await readPill(m);
            const faults = zoomPillFaults(x, want, ink);
            const key = `${theme}, ${layout.name}, ${tag}${
              focus ? ", focused" : ""
            }`;
            d[key] = { read: x, ink, faults };
            if (faults.length) {
              bad(`${key}: ${faults.join("; ")}`, { read: x, ink });
            }
            await shot(
              m,
              `zoom-${theme}-${layout.name}-${tag.replace(/\D/g, "")}${
                focus ? "-focused" : ""
              }`,
            );
            if (focus) {
              await keys(m, ["escape", "escape"]);
              await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
              await sleep(400);
            }
            await peek(false);
          };
          // From 100 % each time (Escape in the page goes back to 100 %).
          const steps: Array<[string, number]> = [["90 %", 1], ["50 %", 5], [
            "30 %",
            7,
          ]];
          for (const [want, n] of steps) {
            await peek(false);
            await run(
              m,
              `FullZoom.reset(); gBrowser.selectedBrowser.focus(); return true;`,
            );
            await sleep(900);
            await notches(m, 1, n);
            const z = await run<number>(m, `return ZoomManager.zoom;`);
            await m.setContext("content");
            const vv = await m.executeScript(
              `return [visualViewport.scale, devicePixelRatio];`,
            );
            await m.setContext("chrome");
            d[`${theme}, ${layout.name}, zoom after ${want}`] = { z, vv };
            if (z === 1) {
              const key = `${theme}, ${layout.name}, ${want}`;
              bad(
                `${key}: Ctrl+wheel did not zoom the page`,
                await inputEvidence(m),
              );
            }
            await look(want, want, false);
            await look(want, want, true);
          }
          // A real click on the pill goes back to 100 %.
          await peek(true);
          const { x } = await readPill(m);
          if (x.box && x.box.r > x.box.l) {
            await clickAt(m, (x.box.l + x.box.r) / 2, (x.box.t + x.box.b) / 2);
            await sleep(1500);
          }
          const after = await run<PillRead>(m, PILL);
          d[`${theme}, ${layout.name}, after click`] = after;
          if (after.zoom !== 1 || !after.hidden) {
            bad(
              `${theme}, ${layout.name}: a click on the pill at 30 % does not go back to 100 %`,
              after,
            );
          }
          await peek(false);
          if (layout.name.startsWith("top")) {
            await notches(m, -1, 3);
            const { x: up, ink } = await readPill(m);
            const want =
              up.text && /^\d+ %$/.test(up.text) && up.text !== "100 %"
                ? up.text
                : "> 100 %";
            const faults = zoomPillFaults(up, want, ink);
            d[`${theme}, top, above 100 %`] = { read: up, ink, faults };
            if (faults.length) {
              bad(`${theme}, top, above 100 %: ${faults.join("; ")}`, up);
            }
          }
          if (theme === "night" && layout.name === "top") {
            await siteZoom(m, d, bad);
          }
        },
      );
    }
  }
}

/** Whether Gecko's startup cache of a profile holds the features (closed browser). */
function featuresCached(profile: string): boolean {
  const dir = path.join(profile, "startupCache");
  const latin1 = new TextDecoder("latin1");
  try {
    return [...Deno.readDirSync(dir)].some((e) =>
      e.isFile &&
      latin1.decode(Deno.readFileSync(path.join(dir, e.name)))
        .includes("noraneko/content/core.js")
    );
  } catch {
    return false;
  }
}

export async function checkZoomRelaunch(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "zoom-relaunch",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/startup/startup.js",
      ),
    );
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-relaunch-" });
  const prefs = {
    ...QUIET,
    "hune.compact.enabled": false,
    "layout.css.devPixelsPerPx": "-1.0",
  };
  const takesInput = async (m: M, key: string) => {
    await openTab(m, ZOOM_PAGE);
    await m.setContext("chrome");
    await sleep(2500);
    await run(
      m,
      `FullZoom.reset(); gBrowser.selectedBrowser.focus(); return true;`,
    );
    await sleep(900);
    await notches(m, 1, 1);
    const zoom = await run<number>(m, `return ZoomManager.zoom;`);
    await keys(m, ["ctrl-l"]);
    await sleep(600);
    const field = await run<boolean>(
      m,
      `return document.getElementById("urlbar").hasAttribute("focused");`,
    );
    d[key] = { zoom, field };
    if (zoom === 1 || !field) {
      await keys(m, ["escape", "escape"]);
      await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
      bad(
        `${key}: ${zoom === 1 ? "Ctrl+wheel did not zoom the page" : ""}${
          zoom === 1 && !field ? "; " : ""
        }${field ? "" : "Ctrl+L did not reach the address field"}`,
        await inputEvidence(m),
      );
    }
    await run(m, `FullZoom.reset(); return true;`);
  };
  try {
    // Twice: Gecko writes its startup cache during the first start and
    // reads it from the second on (perf-start.ts).
    for (let i = 0; i < 2; i++) {
      const s = await start(bin, { profile, prefs });
      await sleep(8000);
      await quit(s);
    }
    d.cached = featuresCached(profile);
    if (!d.cached) {
      bad(
        "the features are not in the startup cache after two starts",
        profile,
      );
    }
    for (const layout of PILL_LAYOUTS) {
      const s = await start(bin, {
        profile,
        prefs: { ...prefs, ...layout.prefs },
      });
      try {
        const m = s.m;
        await m.setContext("chrome");
        await sleep(3000);
        await takesInput(m, `${layout.name}, later launch`);
        const before: string[] = await m.send("WebDriver:GetWindowHandles");
        await run(
          m,
          `window.__huneQaSecond = OpenBrowserWindow(); return true;`,
        );
        await sleep(5000);
        const after: string[] = await m.send("WebDriver:GetWindowHandles");
        const handle = after.find((h) => !before.includes(h));
        if (!handle) throw new Error("the new window has no tab");
        await m.send("WebDriver:SwitchToWindow", { handle });
        await takesInput(m, `${layout.name}, new window`);
        // It was the second one; closed, so the next launch restores one window.
        const second = await run<boolean>(
          m,
          `const first = [...Services.wm.getEnumerator("navigator:browser")].find((w) => w.__huneQaSecond);
           return first?.__huneQaSecond === window;`,
        );
        if (!second) throw new Error("the window tested is not the second one");
        await m.send("WebDriver:SwitchToWindow", { handle: before[0] });
        await run(m, `window.__huneQaSecond.close(); return true;`);
        await sleep(500);
      } finally {
        await quit(s);
      }
    }
  } finally {
    try {
      Deno.removeSync(profile, { recursive: true });
    } catch { /* still held by Windows: a temporary folder */ }
  }
}

/**
 * A real site (a host, so its zoom is kept for it): zoomed to 90 %, then a
 * link followed, a new tab of the site, a tab switch and a reload; the
 * pill must say the page's level after each.
 */
async function siteZoom(
  m: M,
  d: Record<string, unknown>,
  bad: (what: string, got: unknown) => void,
) {
  const site = serve((req) => {
    const p = new URL(req.url).pathname;
    return new Response(
      `<!doctype html><meta charset="utf-8"><title>Site ${p}</title><a id="next" href="/b">next</a><p style="height:3000px">site</p>`,
      { headers: { "content-type": "text/html" } },
    );
  });
  try {
    const check = async (tag: string) => {
      await sleep(1800);
      const z = await run<number>(m, `return ZoomManager.zoom;`);
      await m.setContext("content");
      const vv = await m.executeScript(
        `return visualViewport.scale;`,
      ) as number;
      await m.setContext("chrome");
      const seen = z * vv;
      const { x, ink } = await readPill(m);
      const want = Math.abs(seen - 1) < 0.005
        ? null
        : `${Math.round(seen * 100)} %`;
      const faults = want
        ? zoomPillFaults(x, want, ink)
        : (x.hidden ? [] : ["the pill shows at 100 %"]);
      d[`site, ${tag}`] = { zoom: z, vv, read: x, ink, faults };
      if (faults.length) bad(`site, ${tag}: ${faults.join("; ")}`, x);
      await shot(m, `zoom-site-${tag.replace(/\W+/g, "-")}`);
    };
    await openTab(m, `${site.origin}/a`);
    await m.setContext("chrome");
    await sleep(2500);
    await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await notches(m, -1, 3);
    await check("enlarged");
    await notches(m, 1, 6);
    await check("from enlarged to below 100 %");
    await run(m, `FullZoom.reset(); return true;`);
    await sleep(800);
    await notches(m, 1, 1);
    await check("zoomed out");
    await m.setContext("content");
    await m.executeScript(
      `document.getElementById("next").click(); return true;`,
    );
    await m.setContext("chrome");
    await check("link followed");
    await openTab(m, `${site.origin}/c`);
    await m.setContext("chrome");
    await check("new tab of the site");
    await run(
      m,
      `gBrowser.selectedTab = gBrowser.tabs[gBrowser.tabs.length - 2]; return true;`,
    );
    await check("tab switched");
    await run(m, `gBrowser.reload(); return true;`);
    await check("reloaded");
    // The keys: Ctrl+0 then Ctrl+- (Firefox's own steps).
    await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await keys(m, ["ctrl-0"]);
    await check("Ctrl+0");
    await keys(m, ["ctrl-minus"]);
    await check("Ctrl+-");
    await keys(m, ["ctrl-minus", "ctrl-minus", "ctrl-minus"]);
    await check("Ctrl+- four times");
  } finally {
    await site.close();
  }
}

// ------------------------------------------------------------ icon-fade

/**
 * Samples, every frame for `ms`, how strongly `sel` is drawn (its opacity
 * times its parents', 0 while not displayed or hidden), then runs `act`.
 * The samples are left on window.__huneFade.
 */
const SAMPLE = `
  const [sel, ms, act] = arguments;
  const strength = () => {
    const el = typeof sel === "string" ? document.querySelector(sel) : null;
    if (!el) return 0;
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement ?? e.getRootNode()?.host) {
      const s = getComputedStyle(e);
      if (s.display === "none") return 0;
      o *= parseFloat(s.opacity);
    }
    const s = getComputedStyle(el);
    if (s.visibility !== "visible") return 0;
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 ? o : 0;
  };
  const out = [];
  window.__huneFade = out;
  const t0 = performance.now();
  out.push([0, strength()]);
  window.__huneAct(act);
  const tick = () => {
    out.push([Math.round(performance.now() - t0), Math.round(strength() * 1000) / 1000]);
    if (performance.now() - t0 < ms) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;`;

/**
 * What is wrong with a sampled fade ([ms, strength] pairs, the first one
 * before the change): `dir` 1 appears, -1 goes. It must start under 0.9 on
 * its first frame drawn, move one way (0.03 of noise), and settle within
 * `within` ms at `end`.
 */
export function fadeFaults(
  series: number[][],
  dir: 1 | -1,
  end: number,
  within = 260,
): string[] {
  const out: string[] = [];
  if (series.length < 4) return ["too few frames sampled"];
  const v = series.map((s) => s[1]);
  const start = v[0];
  const moved = v.findIndex((x, i) => i > 0 && Math.abs(x - start) > 0.02);
  if (moved < 0) return [`never ${dir === 1 ? "appears" : "goes"}`];
  const first = v[moved];
  if (dir === 1 && first >= 0.9 * end) {
    out.push(`pops in at ${first} on its first frame drawn`);
  }
  if (dir === -1 && first <= 0.1 * v[0]) {
    out.push(`vanishes at once (${first} on its first frame)`);
  }
  for (let i = moved + 1; i < v.length; i++) {
    if ((v[i] - v[i - 1]) * dir < -0.03) {
      out.push(`goes back at ${series[i][0]} ms (${v[i - 1]} to ${v[i]})`);
      break;
    }
  }
  const settled = v.findIndex((x, i) =>
    i >= moved && Math.abs(x - end) <= 0.02
  );
  if (settled < 0) {
    out.push(`never settles at ${end} (last ${v[v.length - 1]})`);
  } else if (series[settled][0] - series[moved - 1][0] > within) {
    out.push(
      `takes ${series[settled][0] - series[moved - 1][0]} ms to settle`,
    );
  }
  if (Math.abs(v[v.length - 1] - end) > 0.02) {
    out.push(`ends at ${v[v.length - 1]}, not ${end}`);
  }
  return out;
}

/** The changes the fades follow, by name (chrome scripts cannot eval). */
const ACTS = `
  const lock = (el, on) => el && (on ? InspectorUtils.addPseudoClassLock(el, ":hover") : InspectorUtils.removePseudoClassLock(el, ":hover"));
  const tab = () => document.querySelector("#tabbrowser-tabs .tabbrowser-tab:not([selected])");
  const wheel = () => {
    const b = gBrowser.selectedBrowser.getBoundingClientRect();
    window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, 3, 0,
      WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, 1, 0);
  };
  window.__huneAct = (name) => {
    if (name === "hover-urlbar") lock(document.getElementById("urlbar"), true);
    if (name === "leave-urlbar") lock(document.getElementById("urlbar"), false);
    if (name === "hover-tab") lock(tab(), true);
    if (name === "leave-tab") lock(tab(), false);
    if (name === "zoom-out") wheel();
    if (name === "zoom-reset") document.getElementById("hune-zoom-indicator")?.click();
  };
  return true;`;

async function sampled(
  m: M,
  sel: string,
  act: string,
  ms = 700,
): Promise<number[][]> {
  await run(m, SAMPLE, [sel, ms, act]);
  await sleep(ms + 300);
  return await run<number[][]>(m, `return window.__huneFade;`);
}

export async function checkIconFade(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "icon-fade",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  await withHune(bin, { "hune.theme.mode": "night" }, async (m) => {
    // Can a display change wait for a fade out here (transition-behavior)?
    d.discreteDisplay = await run(
      m,
      `const e = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
       e.style.cssText = "position:fixed;top:0;left:0;width:10px;height:10px;transition:opacity .2s, display .2s allow-discrete";
       document.documentElement.append(e);
       getComputedStyle(e).opacity;
       e.style.display = "none"; e.style.opacity = "0";
       const mid = getComputedStyle(e).display;
       e.remove();
       return mid;`,
    );
    await openTab(m, "data:text/html,<title>Fade</title><p>fade</p>");
    await m.setContext("chrome");
    await sleep(2500);
    await run(m, ACTS);
    await run(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await pointer(m, [moveTo(700, 600)]);
    await sleep(600);
    const TAB =
      "#tabbrowser-tabs .tabbrowser-tab:not([selected]) .tab-close-button";
    const cases: Array<[string, string, string, string, 1 | -1]> = [
      ["tab close button, tab hovered", TAB, "hover-tab", "leave-tab", 1],
      ["tab close button, tab left", TAB, "leave-tab", "hover-tab", -1],
      [
        "zoom pill, zoom out",
        "#hune-zoom-indicator",
        "zoom-out",
        "zoom-reset",
        1,
      ],
      [
        "zoom pill, back to 100 %",
        "#hune-zoom-indicator",
        "zoom-reset",
        "zoom-out",
        -1,
      ],
    ];
    for (const [name, sel, act, setup, dir] of cases) {
      // The state before: the opposite of the change.
      await run(m, `window.__huneAct(arguments[0]); return true;`, [setup]);
      await sleep(setup.startsWith("zoom") ? 2500 : 700);
      const skip = await run<boolean>(
        m,
        `const e = document.querySelector(arguments[0]); return !!e?.hidden && arguments[1] === 1 && !arguments[2];`,
        [sel, dir, setup.startsWith("zoom")],
      );
      if (skip) {
        d[name] = "hidden by Firefox on this page";
        continue;
      }
      const series = await sampled(
        m,
        sel,
        act,
        act.startsWith("zoom") ? 2200 : 700,
      );
      const end = dir === 1 ? Math.max(...series.map((s) => s[1])) : 0;
      const faults = fadeFaults(series, dir, end);
      if (dir === 1 && end < 0.5) faults.push(`only reaches ${end}`);
      d[name] = { series, faults };
      if (faults.length) bad(`${name}: ${faults.join("; ")}`, series);
    }
    await run(
      m,
      `window.__huneAct("leave-urlbar"); window.__huneAct("leave-tab"); return true;`,
    );
  });
}
