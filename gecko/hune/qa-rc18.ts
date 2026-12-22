// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of RC17 (RC18, the release
// candidate). Every check drives the window the way a hand does: real
// Windows input (the cursor moved and clicked with user32, Ctrl+wheel sent
// as WM_MOUSEWHEEL notches) on the CI runner, and the event shapes a
// Windows mouse and touchpad produce through the window (lines and pixel
// notches, merged notches, fractions of a line, small touchpad steps).
//   rc18-zoom-free     above 100 % Ctrl+wheel zooms freely (the visual
//                      zoom, not Firefox's steps): every wheel shape, after
//                      a zoom out and back, after Ctrl+0, a navigation, a
//                      new tab, a site with a saved zoom, a notch out soon
//                      after a notch in; real WM_MOUSEWHEEL notches and
//                      fine ones; below 100 % still by tenths
//   rc18-star-panel    the bookmark panel, opened from the site tools
//                      panel's tile (#108), stays open (and the button it
//                      hangs on shown) while the real pointer goes from the
//                      button to the panel; the name is edited, Escape and a
//                      click outside close it; the site panel the same way
//   rc18-fades         the icons that come and go fade in and out, sampled
//                      every frame from real cursor moves, typing and
//                      navigation: the field's reload, back and
//                      forward, reload and stop, the zoom pill, the go
//                      button, a tab's close button; mid-fade shots
//   rc18-default-bookmarks  no Firefox default bookmark in a new profile
//                      (three starts) nor from a Zen profile whose default
//                      folder Zen modified (French, German...), the user's
//                      Mozilla pages kept; a profile that already holds the
//                      default folder is cleaned once, only in the proven
//                      case; shots of the Library
//   rc18-site-panel    the shield's panel in French (long words), day and
//                      night, http with trackers, https, a long name, right
//                      to left, its subviews: the connection never cut, one
//                      card, every text on one line from the left, every
//                      icon in one column, three sizes of type; shots

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { openWelcome, plant, serve, unplant } from "./qa-onboarding.ts";
import { activate, screenPng } from "./qa-rc14.ts";
import { MARKS_SCRIPT, marksFaults } from "./qa-rc17pages.ts";
import { realPointer } from "./qa-sidebar.ts";

type M = Session["m"];

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  // The Alt that brings the window to the front (activate) must not show
  // the menu bar: it moved the field 40 px down, then back, under the
  // cursor (CI 48909046749).
  "ui.key.menuAccessKeyFocuses": false,
};

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc18-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/** The screen under a rectangle of CSS px of the screen, as a named shot. */
async function screenShot(
  rect: { x: number; y: number; w: number; h: number; dpr: number },
  name: string,
): Promise<string> {
  try {
    const k = rect.dpr;
    const file = await screenPng(
      Math.round(rect.x * k),
      Math.round(rect.y * k),
      Math.max(1, Math.round(rect.w * k)),
      Math.max(1, Math.round(rect.h * k)),
    );
    const to = path.join(OUT, "shots", `rc18-${name}.png`);
    await Deno.rename(file, to);
    return path.basename(to);
  } catch (e) {
    return `no shot: ${e instanceof Error ? e.message : e}`;
  }
}

/** Runs user32 calls in one PowerShell (the CI runner only). */
async function user32(lines: string[]): Promise<void> {
  const head =
    `Add-Type -Namespace HuneQa18 -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, int d, System.UIntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, System.IntPtr e);'`;
  const out = await new Deno.Command("powershell", {
    args: [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      [head, ...lines].join("; "),
    ],
    stdout: "null",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
}

const cursorTo = (x: number, y: number) =>
  `[void][HuneQa18.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})`;
const pause = (ms: number) => `Start-Sleep -Milliseconds ${ms}`;
const leftClick = [
  `[HuneQa18.U]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero)`,
  pause(40),
  `[HuneQa18.U]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`,
];
/** One WM_MOUSEWHEEL: `delta` 120 a notch up (in), negative down. */
const wheelNative = (delta: number) =>
  `[HuneQa18.U]::mouse_event(0x0800, 0, 0, ${
    Math.round(delta)
  }, [System.UIntPtr]::Zero)`;
const ctrl = (down: boolean) =>
  `[HuneQa18.U]::keybd_event(0x11, 0, ${down ? 0 : 2}, [System.IntPtr]::Zero)`;

/** Screen device px of a point of the window (CSS px). */
async function screenPoint(
  m: M,
  x: number,
  y: number,
): Promise<[number, number]> {
  const [sx, sy, dpr] = await chrome<[number, number, number]>(
    m,
    "return [mozInnerScreenX, mozInnerScreenY, devicePixelRatio];",
  );
  return [(sx + x) * dpr, (sy + y) * dpr];
}

/** The centre of an element of the window (CSS px of the window). */
async function centre(m: M, sel: string): Promise<[number, number] | null> {
  return await chrome<[number, number] | null>(
    m,
    `const e = document.querySelector(arguments[0]); if (!e) return null;
     const b = e.getBoundingClientRect(); if (!b.width) return null;
     return [b.left + b.width / 2, b.top + b.height / 2];`,
    [sel],
  );
}

/** Real cursor glides from (x0, y0) to (x1, y1), window CSS px, in steps. */
async function glide(
  m: M,
  from: [number, number],
  to: [number, number],
  steps = 8,
  stepMs = 30,
  then: string[] = [],
) {
  const a = await screenPoint(m, ...from);
  const b = await screenPoint(m, ...to);
  const lines = [cursorTo(...a), pause(60)];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    lines.push(cursorTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    lines.push(pause(stepMs));
  }
  await user32([...lines, ...then]);
}

/** Real key events in the chrome window ("escape", "ctrl-0", letters). */
const KEYS = `
  const [keys] = arguments;
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  for (const k of keys) {
    if (k === "ctrl-0") {
      const e = new KeyboardEvent("", { key: "0", code: "Digit0", keyCode: 48 });
      tip.keydown(ctrl); tip.keydown(e); tip.keyup(e); tip.keyup(ctrl);
    } else if (k === "ctrl-l") {
      const e = new KeyboardEvent("", { key: "l", code: "KeyL", keyCode: 76 });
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
  await chrome(m, KEYS, [k]);
}

// ------------------------------------------------------------ zoom

/** One wheel event through the window: [deltaY, deltaMode, gap ms after]. */
type Wheel = [number, number, number];

/**
 * Sends wheel events with Ctrl over the page through the window (the
 * widget's path, as a device's), sampling the page's visual scale every
 * frame meanwhile; resolves when the last glide has settled.
 */
const WHEEL = `
  const [events] = arguments;
  const b = gBrowser.selectedBrowser.getBoundingClientRect();
  return (async () => {
    for (const [dy, mode, gap] of events) {
      window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, dy, 0,
        mode, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0,
        mode === 1 && Math.abs(dy) >= 1 ? Math.sign(dy) : 0, 0);
      if (gap) await new Promise((r) => setTimeout(r, gap));
    }
    return true;
  })();`;

/** What the zoom holds now: the window's level, the page's scale, the pill. */
const ZOOM_READ = `
  const b = gBrowser.selectedBrowser;
  return (async () => {
    let child = null;
    try { child = await b.browsingContext.currentWindowGlobal.getActor("HuneZoom").sendQuery("HuneZoom:State"); } catch (e) { child = String(e); }
    const pill = document.getElementById("hune-zoom-indicator");
    return { zoom: ZoomManager.zoom, scale: child?.scale ?? null, stepped: child?.stepped ?? null,
      child, pill: pill && !pill.hidden ? pill.querySelector("span")?.textContent ?? "" : "" };
  })();`;

export interface ZoomState {
  zoom: number;
  scale: number | null;
  stepped: boolean | null;
  pill: string;
}

/**
 * What is wrong with a zoom read against what is wanted (pure, unit-
 * tested): `zoom` the window's level (within 0.005), `scale` the visual
 * zoom at least `minScale` (and at most `maxScale`), never stepped, and the
 * pill showing the product.
 */
export function zoomFreeFaults(
  r: ZoomState,
  want: { zoom: number; minScale: number; maxScale?: number },
): string[] {
  const out: string[] = [];
  if (Math.abs(r.zoom - want.zoom) > 0.005) {
    out.push(`window zoom ${r.zoom}, want ${want.zoom}`);
  }
  const s = r.scale ?? 0;
  if (s < want.minScale - 0.01) {
    out.push(`visual scale ${s}, want at least ${want.minScale}`);
  }
  if (want.maxScale !== undefined && s > want.maxScale + 0.01) {
    out.push(`visual scale ${s}, want at most ${want.maxScale}`);
  }
  if (r.stepped) out.push("the page fell back to Firefox's stepped zoom");
  const total = r.zoom * s;
  const pill = Math.abs(total - 1) < 0.005
    ? ""
    : `${Math.round(total * 100)} %`;
  // The page's scale is read a moment after the pill's: a percent apart.
  const near = pill !== "" && /^\d+ %$/.test(r.pill) &&
    Math.abs(parseInt(r.pill) - Math.round(total * 100)) <= 1;
  if (s > 0 && r.pill !== pill && !near) {
    out.push(`pill "${r.pill}", want "${pill}"`);
  }
  return out;
}

const notches = (n: number, dir: number, gap = 120): Wheel[] =>
  Array.from({ length: n }, () => [dir * 3, 1, gap] as Wheel);

export async function checkRc18ZoomFree(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc18-zoom-free",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/actors/HuneZoomChild.sys.mjs",
      ),
    );
  const real = realPointer() === null;
  d.real = real;
  const site = serve((req) =>
    new Response(
      `<!doctype html><title>Zoom ${
        new URL(req.url).pathname
      }</title><body style='margin:0;width:3000px;height:3000px;font:20px sans-serif'><p>zoom ${
        new URL(req.url).pathname
      }</p>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { headed: real, prefs: QUIET });
  const { m } = s;
  try {
    await sleep(3000);
    await openTab(m, `${site.origin}/a`);
    await m.setContext("chrome");
    await sleep(2500);
    if (real) await activate();
    const read = async () => {
      await sleep(900);
      return await chrome<ZoomState>(m, ZOOM_READ);
    };
    const wheel = (events: Wheel[]) => chrome(m, WHEEL, [events]);
    const reset = async () => {
      await chrome(
        m,
        `try { gBrowser.selectedBrowser.browsingContext.currentWindowGlobal.getActor("HuneZoom").reset(); } catch (_) {}
         FullZoom.reset(); gBrowser.selectedBrowser.focus(); return true;`,
      );
      await sleep(900);
    };
    const want = async (
      label: string,
      w: { zoom: number; minScale: number; maxScale?: number },
    ) => {
      const r = await read();
      d[label] = r;
      const faults = zoomFreeFaults(r, w);
      if (faults.length) fail(`${label}: ${faults.join("; ")}`, r);
      return r;
    };
    // Every shape of a wheel turned in from 100 %.
    const shapes: Array<[string, Wheel[], number]> = [
      ["line notches", notches(3, -1), 1.8],
      ["line notches merged", [[-9, 1, 0]], 1.8],
      ["line notches quick", notches(3, -1, 0), 1.8],
      ["pixel notches 100 px", Array(3).fill([-100, 0, 120]), 1.8],
      ["pixel notches 120 px", Array(2).fill([-120, 0, 120]), 1.5],
      ["touchpad 4 px steps", Array(40).fill([-4, 0, 16]), 1.3],
      ["touchpad 9 px steps", Array(20).fill([-9, 0, 16]), 1.3],
      ["fine wheel, quarter lines", Array(24).fill([-0.25, 1, 16]), 1.5],
      ["fine wheel, 0.1 lines", Array(40).fill([-0.1, 1, 16]), 1.3],
    ];
    for (const [label, events, minScale] of shapes) {
      await reset();
      await wheel(events);
      await want(`in, ${label}`, { zoom: 1, minScale });
    }
    // Back out from an enlarged page: down to 100 % again.
    await wheel(notches(4, 1));
    await want("back out to 100 %", { zoom: 1, minScale: 1, maxScale: 1 });

    // Below 100 % and back, then in: free again.
    await reset();
    await wheel(notches(2, 1, 450));
    await want("out two notches", { zoom: 0.8, minScale: 1, maxScale: 1 });
    await wheel(notches(2, -1, 450));
    await want("back to 100 %", { zoom: 1, minScale: 1, maxScale: 1 });
    await sleep(600);
    await wheel(notches(2, -1));
    await want("in after a zoom out", { zoom: 1, minScale: 1.5 });
    // A pixel notch out is one tenth, as a line notch.
    await reset();
    await wheel([[3, 1, 450], [120, 0, 450]]);
    await want("out, a line notch then a 120 px notch", {
      zoom: 0.8,
      minScale: 1,
      maxScale: 1,
    });

    // A notch in, then soon one out (the hold check of the first ran in
    // the glide of the second): the page must stay free.
    await reset();
    await wheel([[-3, 1, 340], [3, 1, 0]]);
    await sleep(800);
    await want("in then quickly out", { zoom: 1, minScale: 1, maxScale: 1 });
    await wheel(notches(2, -1));
    await want("in again after in-out", { zoom: 1, minScale: 1.5 });
    // Escape soon after a notch in, then in again.
    await reset();
    await wheel([[-3, 1, 200]]);
    await chrome(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await keys(m, ["escape"]);
    await sleep(800);
    await wheel(notches(2, -1));
    await want("in again after a quick Escape", { zoom: 1, minScale: 1.5 });

    // Ctrl+0, then in.
    await reset();
    await wheel(notches(1, -1));
    await chrome(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await keys(m, ["ctrl-0"]);
    await sleep(800);
    await wheel(notches(2, -1));
    await want("in after Ctrl+0", { zoom: 1, minScale: 1.5 });

    // A navigation, then in.
    await reset();
    await m.setContext("content");
    await m.executeScript(`location.href = "/b"; return true;`);
    await m.setContext("chrome");
    await sleep(2000);
    await wheel(notches(2, -1));
    await want("in after a navigation", { zoom: 1, minScale: 1.5 });

    // A new tab of the site, then in.
    await openTab(m, `${site.origin}/c`);
    await m.setContext("chrome");
    await sleep(2000);
    await wheel(notches(2, -1));
    await want("in on a new tab", { zoom: 1, minScale: 1.5 });
    await shot(m, "zoom-new-tab-enlarged");

    // A site with a saved zoom (110 %, Ctrl++): the visual zoom over it.
    await reset();
    await chrome(m, `FullZoom.enlarge(); return true;`);
    await sleep(1200);
    await wheel(notches(2, -1));
    await want("in over a saved 110 %", { zoom: 1.1, minScale: 1.5 });
    await reset();
    await chrome(m, `FullZoom.reset(); return true;`);
    await sleep(800);

    // The real wheel: WM_MOUSEWHEEL with Ctrl held, over the page.
    if (real) {
      const b = await chrome<[number, number]>(
        m,
        `const b = gBrowser.selectedBrowser.getBoundingClientRect(); return [b.left + 320, b.top + 240];`,
      );
      const at = await screenPoint(m, ...b);
      const nativeTurn = async (deltas: number[], gap: number) => {
        await activate();
        const lines = [cursorTo(...at), pause(150), ctrl(true), pause(60)];
        for (const dd of deltas) lines.push(wheelNative(dd), pause(gap));
        lines.push(ctrl(false));
        await user32(lines);
      };
      await reset();
      await nativeTurn([120, 120, 120], 140);
      await want("real wheel, three notches in", { zoom: 1, minScale: 1.8 });
      await reset();
      await nativeTurn(Array(30).fill(10), 16);
      await want("real fine wheel, 30 steps of 10", { zoom: 1, minScale: 1.3 });
      await reset();
      await nativeTurn([-120], 0);
      await want("real wheel, one notch out", {
        zoom: 0.9,
        minScale: 1,
        maxScale: 1,
      });
      await nativeTurn([120], 0);
      await want("real wheel, back to 100 %", {
        zoom: 1,
        minScale: 1,
        maxScale: 1,
      });
      await sleep(500);
      await nativeTurn([120, 120], 140);
      const r = await want("real wheel, in after out", {
        zoom: 1,
        minScale: 1.5,
      });
      // The page enlarged, as the screen shows it (chrome shots draw the
      // page at 100 %).
      const rect = await chrome<
        { x: number; y: number; w: number; h: number; dpr: number }
      >(
        m,
        `const b = gBrowser.selectedBrowser.getBoundingClientRect();
         return { x: mozInnerScreenX + b.left, y: mozInnerScreenY + b.top - 60, w: Math.min(900, b.width), h: Math.min(500, b.height + 60), dpr: devicePixelRatio };`,
      );
      d.realShot = await screenShot(
        rect,
        `zoom-real-${Math.round((r.scale ?? 1) * 100)}`,
      );
    }
  } finally {
    await site.close();
    await quit(s);
  }
}

// ------------------------------------------------------------ star panel

/** The button the bookmark panel hangs on (#108: the site tools button,
 * the star is in its panel), the field and the bookmark panel, as drawn. */
const STAR_READ = `
  const box = document.getElementById("hune-site-tools-button");
  const b = box?.getBoundingClientRect();
  const s = box ? getComputedStyle(box) : null;
  const panel = document.getElementById("editBookmarkPanel");
  const trust = document.getElementById("trustpanel-popup");
  const urlbar = document.getElementById("urlbar");
  return { star: b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null,
    opacity: s ? Number(s.opacity) : 0, visibility: s?.visibility ?? "", display: s?.display ?? "",
    starred: !!document.getElementById("star-button")?.hasAttribute("starred"), open: box?.getAttribute("open") ?? null,
    panel: panel?.state ?? "none", trust: trust?.state ?? "none",
    anchored: urlbar?.hasAttribute("hune-anchored") ?? false, hovered: urlbar?.matches(":hover") ?? false,
    name: document.getElementById("editBMPanel_namePicker")?.value ?? null,
    why: (() => { try { return box ? { hidden: box.hidden, urlbar: [...urlbar.attributes].map((a) => a.name).join(" "), rules: (InspectorUtils.getMatchingCSSRules ?? InspectorUtils.getCSSStyleRules)(box).filter((r) => /display|width|opacity|visibility/.test(r.style.cssText)).map((r) => r.selectorText.slice(0, 160)).slice(-6) } : null; } catch (e) { return String(e); } })(),
    panelBox: panel && panel.state === "open" ? (() => { const r = panel.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })() : null };`;

interface StarRead {
  star: { x: number; y: number; w: number; h: number } | null;
  opacity: number;
  visibility: string;
  starred: boolean;
  panel: string;
  trust: string;
  anchored: boolean;
  hovered: boolean;
  name: string | null;
  panelBox: { x: number; y: number; w: number; h: number } | null;
}

/** Whether the star is drawn: full strength, its width, visible. */
export function starShown(r: StarRead): boolean {
  return !!r.star && r.star.w >= 16 && r.opacity >= 0.95 &&
    r.visibility === "visible";
}

/** Whether the star is folded away: no width or no ink. */
export function starFolded(r: StarRead): boolean {
  return !r.star || r.star.w < 1 || r.opacity < 0.05 ||
    r.visibility !== "visible";
}

export async function checkRc18StarPanel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc18-star-panel",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  const skip = realPointer();
  if (skip) {
    d.skipped = skip;
    return;
  }
  const site = serve((req) =>
    new Response(
      `<!doctype html><title>Star ${
        new URL(req.url).pathname
      }</title><body style='font:20px sans-serif'><p>a page to save</p>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, {
    headed: true,
    prefs: { ...QUIET, "intl.locale.requested": "fr" },
  });
  const { m } = s;
  const read = () => chrome<StarRead>(m, STAR_READ);
  try {
    await sleep(3000);
    for (const pass of ["new bookmark", "saved page"]) {
      await openTab(m, `${site.origin}/${pass === "new bookmark" ? "a" : "b"}`);
      await m.setContext("chrome");
      await sleep(2000);
      if (pass === "saved page") {
        await chrome(
          m,
          `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
           return PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: gBrowser.currentURI.spec, title: "Saved" }).then(() => true);`,
        );
        await sleep(800);
      }
      await activate();
      const page = await chrome<[number, number]>(
        m,
        `const b = gBrowser.selectedBrowser.getBoundingClientRect(); return [b.left + 400, b.top + 300];`,
      );
      const field = (await centre(m, "#urlbar"))!;
      // The pointer comes onto the field: the site tools button is there.
      await glide(m, page, field);
      await sleep(500);
      const star = await centre(m, "#hune-site-tools-button");
      const hovered = await read();
      d[`${pass}, field hovered shot`] = await screenShot(
        await chrome(m, URLBAR_RECT),
        `star-${pass.replace(/W+/g, "-")}-hovered`,
      );
      d[`${pass}, field hovered`] = hovered;
      if (!star || !starShown(hovered)) {
        fail(
          `${pass}: the site tools button is not shown with the field hovered`,
          hovered,
        );
        continue;
      }
      // A real click on the button, then on the panel's bookmark tile,
      // opens the bookmark panel.
      await glide(m, field, star, 4, 30, [pause(120), ...leftClick]);
      await poll(
        () =>
          chrome<string>(
            m,
            `return document.getElementById("hune-site-tools-panel")?.state ?? "";`,
          ),
        (v) => v === "open",
        8,
      );
      await sleep(400);
      const tile = await centre(
        m,
        '#hune-site-tools-panel .hune-tools-tile[data-tile="bookmark"]',
      );
      if (tile) await glide(m, star, tile, 6, 30, [pause(120), ...leftClick]);
      const opened = await poll(read, (r) => r?.panel === "open", 10);
      await sleep(700);
      const onStar = await read();
      d[`${pass}, clicked shot`] = await screenShot(
        await chrome(m, URLBAR_RECT),
        `star-${pass.replace(/W+/g, "-")}-clicked`,
      );
      d[`${pass}, panel opened`] = onStar;
      if (onStar.panel !== "open" || !onStar.panelBox) {
        fail(`${pass}: the bookmark tile opens no panel`, { opened, onStar });
        continue;
      }
      // The pointer goes from the button down to the panel, as a hand does.
      const target: [number, number] = [
        onStar.panelBox.x + onStar.panelBox.w / 2,
        onStar.panelBox.y + Math.min(90, onStar.panelBox.h / 3),
      ];
      await glide(m, star, target, 12, 35);
      await sleep(700);
      const inPanel = await read();
      d[`${pass}, pointer in the panel`] = inPanel;
      if (inPanel.panel !== "open") {
        fail(`${pass}: the panel closed as the pointer went to it`, inPanel);
      }
      if (!starShown(inPanel)) {
        fail(`${pass}: the button folded while its panel is open`, inPanel);
      }
      const pr = await chrome<
        { x: number; y: number; w: number; h: number; dpr: number }
      >(
        m,
        `const u = document.getElementById("urlbar").getBoundingClientRect();
         const p = document.getElementById("editBookmarkPanel");
         const r = p && p.state === "open" ? p.getBoundingClientRect() : u;
         const x = Math.min(u.left, r.left) - 10, y = u.top - 10;
         return { x: mozInnerScreenX + x, y: mozInnerScreenY + y, w: Math.max(u.right, r.right) - x + 10, h: Math.max(u.bottom, r.bottom) - y + 10, dpr: devicePixelRatio };`,
      );
      d[`${pass}, shot`] = await screenShot(
        pr,
        `star-panel-${pass.replace(/\W+/g, "-")}`,
      );
      // The name is edited in the panel.
      if (inPanel.panel === "open") {
        await keys(m, ["q", "a"]);
        await sleep(300);
        const typed = await read();
        d[`${pass}, typed`] = typed;
        if (!/qa$/.test(typed.name ?? "")) {
          fail(`${pass}: the name could not be edited in the panel`, typed);
        }
        if (pass === "saved page") {
          // A click outside, on the page: the panel closes, the button
          // stays.
          await glide(m, target, page, 8, 30, [pause(100), ...leftClick]);
        } else {
          await keys(m, ["escape"]);
        }
        await poll(read, (r) => r?.panel !== "open", 6);
        await glide(m, pass === "saved page" ? page : target, page);
        await sleep(900);
        const away = await read();
        d[`${pass}, closed, pointer away`] = away;
        if (away.panel === "open") {
          fail(`${pass}: the panel did not close`, away);
        }
        if (!starShown(away)) {
          fail(`${pass}: the site tools button does not stay shown`, away);
        }
      }
    }

    // The site panel: opened from the shield by a real click, the pointer
    // then goes into it: it stays open.
    await activate();
    const shield = await centre(
      m,
      "#trust-icon-container, #tracking-protection-icon-container, #identity-icon-box",
    );
    const page = await chrome<[number, number]>(
      m,
      `const b = gBrowser.selectedBrowser.getBoundingClientRect(); return [b.left + 400, b.top + 300];`,
    );
    if (shield) {
      await glide(m, page, shield, 8, 30, [pause(120), ...leftClick]);
      await poll(read, (r) => r?.trust === "open", 8);
      const tb = await chrome<
        { x: number; y: number; w: number; h: number } | null
      >(
        m,
        `const p = document.getElementById("trustpanel-popup"); if (!p || p.state !== "open") return null;
         const r = p.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height };`,
      );
      if (tb) {
        await glide(m, shield, [tb.x + tb.w / 2, tb.y + 60], 10, 35);
        await sleep(700);
      }
      const t = await read();
      d["site panel, pointer in it"] = t;
      if (t.trust !== "open") {
        fail("the site panel closed as the pointer went to it", t);
      }
      await keys(m, ["escape"]);
    } else d["site panel"] = "no shield found";
  } finally {
    await site.close();
    await quit(s);
  }
}

// ------------------------------------------------------------ fades

/**
 * Samples how strongly `sel` is drawn (its opacity times its parents', 0
 * when not displayed or hidden) and its width, as [ms, strength, width]
 * rows left on window.__hune18, and a promise of them on window.__hune18Wait.
 *
 * Once an opacity transition of the element or of a parent starts, the
 * transitions around it are paused and walked through their own timeline in
 * 16 ms steps, so the series shows the fade the CSS defines whatever the
 * load of the machine (a loaded runner paints 2 or 3 frames of a 150 ms
 * fade, which says nothing about the fade). When no transition ever starts,
 * the series is what every frame showed for `ms`: a pop still shows as a
 * jump.
 */
const SAMPLE = `
  const [sel, ms] = arguments;
  const read = () => {
    const el = document.querySelector(sel);
    if (!el) return [0, 0];
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement ?? e.getRootNode()?.host) {
      const s = getComputedStyle(e);
      if (s.display === "none") return [0, 0];
      o *= parseFloat(s.opacity);
    }
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    if (s.visibility !== "visible" || !b.width || !b.height) return [0, Math.round(b.width * 10) / 10];
    return [Math.round(o * 1000) / 1000, Math.round(b.width * 10) / 10];
  };
  const chain = () => {
    const list = [];
    for (let e = document.querySelector(sel); e && e.nodeType === 1; e = e.parentElement ?? e.getRootNode()?.host) list.push(e);
    return list;
  };
  const out = [];
  window.__hune18 = out;
  window.__hune18Wait = new Promise((resolve) => {
    const t0 = performance.now();
    out.push([0, ...read()]);
    const seek = () => {
      const found = new Set(document.getAnimations());
      for (const e of chain()) for (const a of e.getAnimations({ subtree: true })) found.add(a);
      const anims = [...found].filter((a) => a instanceof CSSTransition && a.effect);
      const endOf = (a) => a.effect.getComputedTiming().endTime;
      let end = 0;
      for (const a of anims) {
        a.pause();
        end = Math.max(end, endOf(a));
      }
      out.length = 1;
      for (let t = 0; t <= end + 32; t += 16) {
        for (const a of anims) a.currentTime = Math.min(t, endOf(a));
        out.push([t + 16, ...read()]);
      }
      for (const a of anims) a.finish();
      resolve(out);
    };
    const tick = () => {
      const caught = chain().some((e) => e.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === "opacity"));
      if (caught) return seek();
      out.push([Math.round(performance.now() - t0), ...read()]);
      if (performance.now() - t0 < ms) requestAnimationFrame(tick);
      else resolve(out);
    };
    requestAnimationFrame(tick);
  });
  return true;`;

/**
 * What is wrong with a sampled fade ([ms, strength, width] rows, the first
 * before the change; `dir` 1 appears, -1 goes; pure, unit-tested). The
 * strength must take at least three distinct values strictly between 0.05
 * and 0.95, move one way only (0.03 of noise), and run from its first
 * change to its end in 50 to 300 ms. `width` asks the same of the width
 * (at least two values between) when the icon opens or gives back room.
 */
export function rampFaults(
  series: number[][],
  dir: 1 | -1,
  width = false,
  minMid = 3,
): string[] {
  const out: string[] = [];
  if (series.length < 4) return ["too few frames sampled"];
  const v = series.map((s) => s[1]);
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  if (hi - lo < 0.5) {
    return [`never ${dir === 1 ? "appears" : "goes"} (${lo} to ${hi})`];
  }
  const startV = dir === 1 ? lo : hi;
  const endV = dir === 1 ? hi : lo;
  const first = v.findIndex((x, i) =>
    i > 0 && Math.abs(x - startV) > 0.02 && Math.abs(v[i - 1] - startV) <= 0.02
  );
  if (first < 0) return ["no change found"];
  const done = v.findIndex((x, i) => i >= first && Math.abs(x - endV) <= 0.02);
  if (done < 0) return [`never settles at ${endV}`];
  const mid = new Set(
    v.slice(first, done).filter((x) => x > 0.05 && x < 0.95).map((x) =>
      Math.round(x * 100)
    ),
  );
  if (mid.size < minMid) {
    out.push(
      `${dir === 1 ? "pops in" : "vanishes"}: ${mid.size} frame(s) between (${
        v.slice(Math.max(0, first - 1), done + 1).join(" ")
      })`,
    );
  }
  for (let i = first + 1; i <= done; i++) {
    if ((v[i] - v[i - 1]) * dir < -0.03) {
      out.push(`goes back at ${series[i][0]} ms (${v[i - 1]} to ${v[i]})`);
      break;
    }
  }
  const span = series[done][0] - series[first - 1][0];
  if (span < 50 || span > 300) out.push(`the fade takes ${span} ms`);
  if (width) {
    const w = series.map((s) => s[2]);
    const wlo = Math.min(...w);
    const whi = Math.max(...w);
    const between = new Set(
      w.filter((x) => x > wlo + 1 && x < whi - 1).map((x) => Math.round(x)),
    );
    if (whi - wlo > 4 && between.size < 2) {
      out.push(
        `its room ${
          dir === 1 ? "opens" : "closes"
        } at once (${wlo} to ${whi} px)`,
      );
    }
  }
  return out;
}

async function sampled(
  m: M,
  sel: string,
  act: () => Promise<unknown>,
  ms = 2600,
): Promise<number[][]> {
  await chrome(m, SAMPLE, [sel, ms]);
  await act();
  return await chrome<number[][]>(m, `return window.__hune18Wait;`);
}

/**
 * A fade frozen halfway for a shot: waits for the element's transition to
 * start after `act`, pauses it at `at` ms, shoots, lets it finish.
 */
async function midShot(
  m: M,
  sel: string,
  act: () => Promise<unknown>,
  name: string,
  rect: string,
  at = 60,
) {
  await chrome(
    m,
    `const [sel] = arguments;
     window.__hune18Mid = new Promise((resolve) => {
       const t0 = performance.now();
       const look = () => {
         const el = document.querySelector(sel);
         const runs = el ? el.getAnimations().filter((a) => a.transitionProperty === "opacity") : [];
         if (runs.length) { for (const a of el.getAnimations()) a.pause(); resolve(true); return; }
         if (performance.now() - t0 > 4000) { resolve(false); return; }
         requestAnimationFrame(look);
       };
       requestAnimationFrame(look);
     });
     return true;`,
    [sel],
  );
  await act();
  const caught = await chrome<boolean>(
    m,
    `const [sel, at] = arguments;
     return window.__hune18Mid.then((ok) => {
       if (!ok) return false;
       for (const a of document.querySelector(sel).getAnimations()) a.currentTime = at;
       return true;
     });`,
    [sel, at],
  );
  if (caught) {
    const r = await chrome<
      { x: number; y: number; w: number; h: number; dpr: number }
    >(m, rect);
    await screenShot(r, name);
  }
  await chrome(
    m,
    `const e = document.querySelector(arguments[0]); for (const a of e?.getAnimations() ?? []) a.play(); return true;`,
    [sel],
  );
  return caught;
}

const URLBAR_RECT =
  `const u = document.getElementById("urlbar").getBoundingClientRect();
  return { x: mozInnerScreenX + u.right - 260, y: mozInnerScreenY + u.top - 6, w: 266, h: u.height + 12, dpr: devicePixelRatio };`;

export async function checkRc18Fades(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc18-fades",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/theme/misc.css",
      ),
    );
  const skip = realPointer();
  if (skip) {
    d.skipped = skip;
    return;
  }
  const site = serve(async (req) => {
    const p = new URL(req.url).pathname;
    if (p === "/slow") await new Promise((r) => setTimeout(r, 2500));
    return new Response(
      `<!doctype html><title>Fade ${p}</title><body style='font:20px sans-serif;height:2000px'><p>fade ${p}</p>`,
      { headers: { "content-type": "text/html" } },
    );
  });
  const s = await start(bin, {
    headed: true,
    prefs: { ...QUIET, "hune.theme.mode": "night" },
  });
  const { m } = s;
  const check = (
    name: string,
    series: number[][],
    dir: 1 | -1,
    width = false,
    minMid = 3,
  ) => {
    const faults = rampFaults(series, dir, width, minMid);
    d[name] = { series, faults };
    if (faults.length) fail(`${name}: ${faults.join("; ")}`, series);
  };
  try {
    await sleep(3000);
    await openTab(m, `${site.origin}/a`);
    await m.setContext("chrome");
    await sleep(2500);
    await activate();
    d.window = await chrome(
      m,
      `return { fades: document.documentElement.hasAttribute("hune-fades"),
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        focused: Services.focus.activeWindow === window };`,
    );
    const page = await chrome<[number, number]>(
      m,
      `const b = gBrowser.selectedBrowser.getBoundingClientRect(); return [b.left + 400, b.top + 300];`,
    );
    const field = (await centre(m, "#urlbar"))!;
    await glide(m, field, page);
    await sleep(800);
    // #108: copy and the star are in the site tools panel; the field's
    // own icon that comes and goes is its reload. Typing in the field: the
    // site tools button goes with the field's other icons; Escape brings
    // them back.
    await glide(m, page, field, 6, 25);
    await sleep(500);
    await keys(m, ["ctrl-l"]);
    await sleep(600);
    await keys(m, ["q"]);
    await sleep(1200);
    d.toolsWhileTyping = await chrome<number>(
      m,
      `return Math.round(document.getElementById("hune-site-tools-button")?.getBoundingClientRect().width ?? -1);`,
    );
    if (d.toolsWhileTyping !== 0) {
      fail(
        "the site tools button stays while an address is typed",
        d.toolsWhileTyping,
      );
    }
    await keys(m, ["escape", "escape"]);
    await chrome(m, `gBrowser.selectedBrowser.focus(); return true;`);
    await glide(m, field, page, 4, 25);
    await sleep(900);
    // The field's reload (Settings: reload in the address field).
    await chrome(
      m,
      `Services.prefs.setStringPref("hune.topbar.reload", "urlbar"); return true;`,
    );
    await sleep(800);
    d.reloadMode = await chrome(
      m,
      `return document.documentElement.getAttribute("hune-reload");`,
    );
    d.midIn = await midShot(
      m,
      "#hune-urlbar-reload",
      () => glide(m, page, field, 6, 25),
      "fade-reload-mid-in",
      URLBAR_RECT,
    );
    await glide(m, field, page, 6, 25);
    await sleep(800);
    check(
      "field's reload, cursor onto the field",
      await sampled(
        m,
        "#hune-urlbar-reload",
        () => glide(m, page, field, 6, 25),
      ),
      1,
      true,
    );
    check(
      "field's reload, cursor off the field",
      await sampled(
        m,
        "#hune-urlbar-reload",
        () => glide(m, field, page, 6, 25),
      ),
      -1,
      true,
    );
    await chrome(
      m,
      `Services.prefs.clearUserPref("hune.topbar.reload"); return true;`,
    );
    await sleep(600);
    // Back and forward: a navigation makes back come, going back makes it
    // go and forward come.
    check(
      "back, a link followed",
      await sampled(m, "#back-button", async () => {
        await m.setContext("content");
        await m.executeScript(`location.href = "/b"; return true;`);
        await m.setContext("chrome");
      }),
      1,
      true,
    );
    await sleep(500);
    check(
      "forward, back pressed",
      await sampled(
        m,
        "#forward-button",
        () => chrome(m, `gBrowser.goBack(); return true;`),
      ),
      1,
      true,
    );
    await sleep(500);
    check(
      "forward, forward pressed",
      await sampled(
        m,
        "#forward-button",
        () => chrome(m, `gBrowser.goForward(); return true;`),
      ),
      -1,
      true,
    );
    await sleep(500);
    check(
      "back, back pressed to the first page",
      await sampled(
        m,
        "#back-button",
        () => chrome(m, `gBrowser.goBack(); return true;`),
      ),
      -1,
      true,
    );
    // Reload and stop while a slow page loads.
    check(
      "stop, a slow page starts",
      await sampled(
        m,
        "#stop-button",
        () =>
          chrome(
            m,
            `gBrowser.loadURI(Services.io.newURI(arguments[0]), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
            [`${site.origin}/slow`],
          ),
        1500,
      ),
      1,
    );
    check(
      "reload, the slow page done",
      await sampled(m, "#reload-button", async () => {}, 3500),
      1,
    );
    // The zoom pill, in and out. It comes as the page is laid out again at
    // the new zoom, which costs the window frames (CI 48904487458: 78 ms
    // between two): two frames between are asked there.
    const wheelOut = () => chrome(m, WHEEL, [[[3, 1, 0]]]);
    check(
      "zoom pill, a zoom out",
      await sampled(m, "#hune-zoom-indicator", wheelOut),
      1,
      false,
      2,
    );
    check(
      "zoom pill, back to 100 %",
      await sampled(
        m,
        "#hune-zoom-indicator",
        () =>
          chrome(
            m,
            `document.getElementById("hune-zoom-indicator").click(); return true;`,
          ),
      ),
      -1,
    );
    // A tab's close button, the real cursor onto a tab and off it.
    await openTab(m, `${site.origin}/c`);
    await m.setContext("chrome");
    await sleep(1500);
    const tab = await centre(
      m,
      "#tabbrowser-tabs .tabbrowser-tab:not([selected])",
    );
    if (tab) {
      const sel =
        "#tabbrowser-tabs .tabbrowser-tab:not([selected]) .tab-close-button";
      check(
        "tab close, cursor onto the tab",
        await sampled(m, sel, () => glide(m, page, tab, 6, 25)),
        1,
      );
      check(
        "tab close, cursor off the tab",
        await sampled(m, sel, () => glide(m, tab, page, 6, 25)),
        -1,
      );
    }
  } finally {
    await site.close();
    await quit(s);
  }
}

// ------------------------------------------------------------ bookmarks

/** Firefox's default folder in some of its languages, as Zen keeps it. */
export const ZEN_DEFAULTS: Array<[string, string]> = [
  ["Obtenir de l’aide", "https://support.mozilla.org/fr/products/firefox"],
  [
    "Personnaliser Firefox",
    "https://support.mozilla.org/fr/kb/customize-firefox-controls-buttons-and-toolbars?utm_source=firefox-browser&utm_medium=default-bookmarks&utm_campaign=customize",
  ],
  ["Participer", "https://www.mozilla.org/fr/contribute/"],
  ["À propos de Mozilla", "https://www.mozilla.org/fr/about/"],
  ["Hilfe erhalten", "https://support.mozilla.org/de/products/firefox"],
  ["Über uns", "https://www.mozilla.org/de/about/"],
  ["Obtener ayuda", "https://support.mozilla.org/es-ES/products/firefox"],
  ["Get Help", "https://support.mozilla.org/products/firefox"],
  ["About Us", "https://www.mozilla.org/about/"],
];
/** Mozilla pages the user keeps: renamed in the folder, filed elsewhere. */
export const ZEN_USER: Array<[string, string, string]> = [
  [
    "My Firefox help",
    "https://support.mozilla.org/fr/products/firefox",
    "folder",
  ],
  ["Mozilla jobs", "https://www.mozilla.org/about/", "toolbar"],
  ["Firefox notes", "https://support.mozilla.org/kb/firefox-notes", "folder"],
];

/**
 * Adds to a planted Zen profile its "Mozilla Firefox" folder in the menu
 * as Zen keeps it (lastModified later than dateAdded: Zen touched it), the
 * old Getting Started on the toolbar, and the user's Mozilla pages.
 */
const ADD_ZEN = `
  const [base, defaults, user] = arguments;
  const p = PathUtils.join(base, "Roaming", "zen", "Profiles", "qa.fixture", "places.sqlite");
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(p);
  const conn = Services.storage.openUnsharedDatabase(file);
  const run = (sql, params = {}) => { const st = conn.createStatement(sql); try { for (const [k, v] of Object.entries(params)) st.params[k] = v; st.execute(); } finally { st.finalize(); } };
  try {
    run("ALTER TABLE moz_bookmarks ADD COLUMN lastModified INTEGER");
    run("UPDATE moz_bookmarks SET lastModified = dateAdded");
    const t = (Date.now() - 86400000 * 400) * 1000;
    const m = t + 86400000 * 1000 * 30;
    run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (500, 2, NULL, 2, 0, 'Mozilla Firefox', :t, 'qazendefault', :m)", { t, m });
    run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (501, 2, NULL, 2, 1, 'Work', :t, 'qazenworkfdr', :m)", { t, m });
    defaults.forEach(([title, url], i) => {
      run("INSERT INTO moz_places VALUES (:id, :url, :title)", { id: 600 + i, url, title });
      run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (:id, 1, :id, 500, :pos, :title, :t, :guid, :m)",
        { id: 600 + i, pos: i, title, t, m: i % 2 ? m : t, guid: "qazendef" + String(i).padStart(4, "0") });
    });
    run("INSERT INTO moz_places VALUES (650, 'https://www.mozilla.org/fr/firefox/central/', 'Getting Started')");
    run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (650, 1, 650, 3, 50, 'Getting Started', :t, 'qazengettingst', :m)", { t, m });
    user.forEach(([title, url, where], i) => {
      run("INSERT INTO moz_places VALUES (:id, :url, :title)", { id: 700 + i, url, title });
      run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (:id, 1, :id, :parent, :pos, :title, :t, :guid, :m)",
        { id: 700 + i, parent: where === "toolbar" ? 3 : (title === "Firefox notes" ? 501 : 500), pos: 20 + i, title, t, m, guid: "qazenuser" + String(i).padStart(3, "0") });
    });
    return true;
  } finally { conn.close(); }`;

/** Imports the bookmarks of the one planted browser through the tour. */
async function importBookmarks(m: M): Promise<string> {
  await openWelcome(m, "import");
  await poll(
    () =>
      m.executeScript(
        "return document.querySelectorAll('.what .srow').length;",
      ),
    (n: number) => n > 0,
    30,
  );
  await m.executeScript(
    `for (const i of document.querySelectorAll(".what input.check")) {
       const want = i.value === "bookmarks";
       if (i.checked !== want) i.click();
     }
     document.getElementById("next").click();
     return true;`,
  );
  const state = await poll(
    () =>
      m.executeScript(
        `return document.querySelector('.what .srow:has(input[value="bookmarks"])')?.dataset.state ?? "";`,
      ),
    (v: string) => v === "done" || v === "failed",
    60,
  );
  await m.setContext("chrome");
  return String(state);
}

interface Marks {
  items: { type: number; title: string; url: string; parent: string }[];
  distFiles: string[];
  allowed: boolean;
  prefs: Record<string, unknown>;
}

/** Opens the Library on the bookmarks menu and shoots it (CI only). */
async function libraryShot(m: M, name: string): Promise<string> {
  await chrome(
    m,
    `PlacesCommandHook.showPlacesOrganizer("BookmarksMenu"); return true;`,
  );
  await sleep(2500);
  const r = await chrome<
    { x: number; y: number; w: number; h: number; dpr: number } | null
  >(
    m,
    `const w = Services.wm.getMostRecentWindow("Places:Organizer");
     if (!w) return null;
     try { w.PlacesOrganizer.selectLeftPaneBuiltIn("BookmarksMenu"); } catch (_) {}
     return { x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight, dpr: w.devicePixelRatio };`,
  );
  await sleep(800);
  const out = r ? await screenShot(r, name) : "no Library window";
  await chrome(
    m,
    `Services.wm.getMostRecentWindow("Places:Organizer")?.close(); return true;`,
  );
  await sleep(500);
  return out;
}

/** Hune's own copy of the default folder, as an import before RC18 left it. */
const PLANT_HUNE_DEFAULTS = `
  return (async () => {
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    const B = PlacesUtils.bookmarks;
    await B.insertTree({ guid: B.menuGuid, children: [
      { type: B.TYPE_FOLDER, title: "Mozilla Firefox", children: [
        { url: "https://support.mozilla.org/products/firefox", title: "Get Help" },
        { url: "https://support.mozilla.org/kb/customize-firefox-controls-buttons-and-toolbars?utm_source=firefox-browser&utm_medium=default-bookmarks&utm_campaign=customize", title: "Customize Firefox" },
        { url: "https://www.mozilla.org/contribute/", title: "Get Involved" },
        { url: "https://www.mozilla.org/about/", title: "About Us" },
      ] },
      { type: B.TYPE_FOLDER, title: "Mozilla Firefox", children: [
        { url: "https://support.mozilla.org/fr/products/firefox", title: "Obtenir de l’aide" },
        { url: "https://qa.example/mine", title: "Mine" },
      ] },
      { url: "https://www.mozilla.org/fr/about/", title: "À propos de Mozilla" },
    ] });
    Services.prefs.setBoolPref("hune.bookmarks.mozillaDefaultsCleaned", false);
    return true;
  })();`;

export async function checkRc18DefaultBookmarks(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (
    what: string,
    got: unknown,
    where = "hune/chrome/modules/HuneImportCore.mjs",
  ) =>
    f.push(
      finding(
        "rc18-default-bookmarks",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        where,
      ),
    );
  const real = realPointer() === null;
  const prefs = { ...QUIET, "intl.locale.requested": "fr" };
  // A new profile, started three times: no bookmark at all.
  const fresh = Deno.makeTempDirSync({ prefix: "hune-qa-rc18-fresh-" });
  for (let i = 0; i < 3; i++) {
    const s = await start(bin, {
      profile: fresh,
      prefs,
      headed: real && i === 2,
    });
    try {
      await sleep(i ? 4500 : 6500);
      const r = await chrome<Marks>(s.m, MARKS_SCRIPT);
      d[`fresh ${i + 1}`] = r;
      for (const x of marksFaults(`new profile, start ${i + 1}`, r, [])) {
        fail(x, r, "hune/prefs/hune.js");
      }
      if (i === 2 && real) {
        d.freshShot = await libraryShot(s.m, "bookmarks-fresh");
      }
    } finally {
      await quit(s);
    }
  }

  // A Zen profile whose default folder Zen modified, imported in the tour.
  const imp = Deno.makeTempDirSync({ prefix: "hune-qa-rc18-zen-" });
  const origin = "http://127.0.0.1:9";
  const own = [0, 1, 2].map((i) => `${origin}/page${i}`);
  const want = [...own, ...ZEN_USER.map(([, u]) => u)];
  {
    const s = await start(bin, { profile: imp, prefs, headed: real });
    let base: string | undefined;
    try {
      await sleep(3000);
      base = await plant(s, {
        browsers: [{ dir: "zen", profile: "Fixture" }],
        origins: [origin],
        bookmarks: 3,
        history: 0,
        cookies: 0,
      });
      d.planted = await chrome(s.m, ADD_ZEN, [base, ZEN_DEFAULTS, ZEN_USER]);
      d.importState = await importBookmarks(s.m);
      await sleep(1500);
      const r = await chrome<Marks>(s.m, MARKS_SCRIPT);
      d.afterImport = r;
      if (d.importState !== "done") {
        fail(
          "the import of the Zen fixture did not end",
          d.importState,
          "hune/chrome/pages/import.js",
        );
      }
      for (const x of marksFaults("Zen imported", r, want)) fail(x, r);
      if (real) d.importShot = await libraryShot(s.m, "bookmarks-zen-imported");
    } finally {
      await unplant(s, base);
      await quit(s);
    }
  }
  for (let i = 0; i < 2; i++) {
    const s = await start(bin, { profile: imp, prefs });
    try {
      await sleep(5000);
      const r = await chrome<Marks>(s.m, MARKS_SCRIPT);
      d[`zen restart ${i + 1}`] = r;
      for (const x of marksFaults(`Zen imported, restart ${i + 1}`, r, want)) {
        fail(x, r);
      }
    } finally {
      await quit(s);
    }
  }

  // A profile that already holds the default folder (an import before
  // RC18): taken out once at the next start, only where it is proven.
  const held = Deno.makeTempDirSync({ prefix: "hune-qa-rc18-held-" });
  {
    const s = await start(bin, { profile: held, prefs });
    try {
      await sleep(4000);
      await chrome(s.m, PLANT_HUNE_DEFAULTS);
      await sleep(800);
    } finally {
      await quit(s);
    }
  }
  {
    const s = await start(bin, { profile: held, prefs, headed: real });
    try {
      const done = await poll(
        () =>
          chrome<boolean>(
            s.m,
            `return Services.prefs.getBoolPref("hune.bookmarks.mozillaDefaultsCleaned", false);`,
          ),
        Boolean,
        40,
      );
      await sleep(1000);
      const r = await chrome<Marks>(s.m, MARKS_SCRIPT);
      d.cleaned = { done, r };
      const urls = r.items.filter((i) => i.type === 1).map((i) => i.url);
      const folders = r.items.filter((i) =>
        i.type === 2 && i.title === "Mozilla Firefox"
      );
      if (!done) {
        fail(
          "the one-off cleanup did not run",
          r,
          "hune/chrome/modules/HuneBookmarkDefaults.sys.mjs",
        );
      }
      if (
        urls.includes("https://www.mozilla.org/contribute/") ||
        folders.length !== 1
      ) {
        fail(
          "the untouched default folder is still there after the cleanup",
          r,
          "hune/chrome/modules/HuneBookmarkDefaults.sys.mjs",
        );
      }
      for (
        const u of [
          "https://qa.example/mine",
          "https://support.mozilla.org/fr/products/firefox",
          "https://www.mozilla.org/fr/about/",
        ]
      ) {
        if (!urls.includes(u)) {
          fail(
            `the cleanup took a bookmark it could not prove (${u})`,
            r,
            "hune/chrome/modules/HuneImportCore.mjs",
          );
        }
      }
      if (real) d.cleanedShot = await libraryShot(s.m, "bookmarks-cleaned");
    } finally {
      await quit(s);
    }
  }
  for (const p of [fresh, imp, held]) {
    try {
      Deno.removeSync(p, { recursive: true });
    } catch { /* a temporary folder */ }
  }
}

// ------------------------------------------------------------ site panel

/** The open site panel, measured: lines, columns, boxes, type, clipping. */
export const PANEL = `
  const p = document.getElementById("trustpanel-popup");
  if (!p || p.state !== "open") return { state: p?.state ?? "none" };
  const pr = p.getBoundingClientRect();
  const rtl = getComputedStyle(p).direction === "rtl";
  const view = [...p.querySelectorAll("panelview")].find((v) => v.getAttribute("visible") === "true" && v.getBoundingClientRect().height > 0) ?? p;
  const vr = view.getBoundingClientRect();
  const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible" && e.getBoundingClientRect().width > 2;
  const fromStart = (x) => Math.round(rtl ? vr.right - x : x - vr.left);
  const textStart = (e) => {
    // Where its words start: the start edge of its content box (every
    // text here is aligned to its start).
    const b = e.getBoundingClientRect(); const st = getComputedStyle(e);
    return fromStart(rtl ? b.right - parseFloat(st.paddingRight) - parseFloat(st.borderRightWidth) : b.left + parseFloat(st.paddingLeft) + parseFloat(st.borderLeftWidth));
  };
  const iconMid = (e) => { const b = e.getBoundingClientRect(); return fromStart(rtl ? b.right - b.width / 2 : b.left + b.width / 2); };
  const q = (s) => [...view.querySelectorAll(s)].find(shown) ?? null;
  const texts = {};
  const add = (k, e) => { if (shown(e)) texts[k] = textStart(e); };
  add("host", q("#trustpanel-popup-host"));
  add("connection", q("#trustpanel-connection-label"));
  add("card title", q("#trustpanel-graphic-section .trustpanel-header:not([hidden])"));
  add("card text", q("#trustpanel-description"));
  add("trackers", q(".hune-tracker-label"));
  add("switch", q("#trustpanel-etp-label"));
  add("switch text", q("#trustpanel-etp-description"));
  const kids = (n) => { try { return [...InspectorUtils.getChildrenForNode(n, true, false)]; } catch (_) { return [...n.children]; } };
  const words = (n, out = []) => { for (const k of kids(n)) { if (k.nodeType !== 1) continue; const own = [...k.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) || !!k.getAttribute("value"); if (own && shown(k)) out.push(k); words(k, out); } return out; };
  for (const id of ["trustpanel-clear-cookies-button", "hune-forget-site", "trustpanel-privacy-link"]) {
    const b = q("#" + id);
    if (!shown(b)) continue;
    const starts = words(b).map(textStart).filter((v) => v != null);
    if (starts.length) texts[id] = Math.min(...starts);
  }
  const icons = {};
  const addIcon = (k, e) => { if (shown(e)) icons[k] = iconMid(e); };
  addIcon("site icon", q("#trustpanel-popup-icon"));
  addIcon("connection icon", q("#trustpanel-connection-icon"));
  addIcon("shield plate", q("#trustpanel-graphic-image-legacy"));
  addIcon("count", q(".hune-tracker-count"));
  const clipped = [];
  for (const e of view.querySelectorAll("label, description, span, .toolbarbutton-text")) {
    if (!shown(e) || e.id === "trustpanel-popup-host") continue;
    if (e.closest("#trustpanel-blocker-section") && !e.matches(".hune-tracker-count, .hune-tracker-label")) continue;
    const s = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 1 && (s.overflow !== "visible" || s.textOverflow === "ellipsis")) clipped.push({ id: e.id || e.className, text: e.textContent.trim().slice(0, 50), sw: e.scrollWidth, cw: e.clientWidth });
    const b = e.getBoundingClientRect();
    if (b.left < pr.left - 1 || b.right > pr.right + 1) clipped.push({ outside: e.id || e.className, l: Math.round(b.left - pr.left), r: Math.round(pr.right - b.right) });
  }
  const conn = q("#trustpanel-connection-label");
  const host = q("#trustpanel-popup-host");
  const boxes = [];
  for (const e of view.querySelectorAll("*")) {
    if (!shown(e) || e.closest("moz-button-group, moz-toggle, .subviewbutton, #hune-site-section li")) continue;
    const s = getComputedStyle(e);
    const bg = s.backgroundColor;
    if (!bg || bg === "transparent" || /rgba\\([^)]*, 0\\)$/.test(bg)) continue;
    const b = e.getBoundingClientRect();
    if (b.width * b.height < 1500) continue;
    boxes.push({ id: e.id || e.localName, bg, radius: s.borderRadius, w: Math.round(b.width), h: Math.round(b.height) });
  }
  const sizes = new Set();
  for (const e of view.querySelectorAll("label, description, span, .toolbarbutton-text, h1, p")) {
    if (!shown(e) || !e.textContent.trim()) continue;
    if (e.closest("#trustpanel-blocker-section") && !e.matches(".hune-tracker-count, .hune-tracker-label")) continue;
    if (e.matches(".hune-site-title")) continue;
    sizes.add(getComputedStyle(e).fontSize);
  }
  const s = p.getOuterScreenRect();
  return { state: p.state, view: view.id, rtl, w: Math.round(pr.width), h: Math.round(pr.height),
    connection: { tp: p.getAttribute("tracking-protection"), state: p.getAttribute("connection") },
    texts, icons, clipped, boxes, sizes: [...sizes],
    connCut: conn ? { cut: conn.scrollWidth > conn.clientWidth + 1, ellipsis: getComputedStyle(conn).textOverflow, w: Math.round(conn.getBoundingClientRect().width), text: conn.textContent } : null,
    hostTop: host ? Math.round(host.getBoundingClientRect().top - pr.top) : null, connTop: conn ? Math.round(conn.getBoundingClientRect().top - pr.top) : null,
    screen: { x: s.left, y: s.top, w: s.width, h: s.height, dpr: devicePixelRatio } };`;

export interface PanelMeasure {
  state: string;
  view?: string;
  rtl?: boolean;
  texts?: Record<string, number | null>;
  icons?: Record<string, number>;
  clipped?: unknown[];
  boxes?: { id: string; bg: string }[];
  sizes?: string[];
  connCut?: { cut: boolean; w: number; text: string } | null;
  hostTop?: number | null;
  connTop?: number | null;
  screen?: { x: number; y: number; w: number; h: number; dpr: number };
}

/**
 * What is wrong with the main view of the site panel (pure, unit-tested):
 * the connection's words cut or beside the name, text that starts off the
 * one text line (2 px), icons off the one column (2 px), more than one
 * tinted box, more than three sizes of type besides the count's, text cut.
 */
export function sitePanelFaults(r: PanelMeasure): string[] {
  const out: string[] = [];
  if (r.state !== "open") return [`the panel is ${r.state}`];
  if (r.connCut?.cut) out.push(`the connection is cut ("${r.connCut.text}")`);
  if (
    r.hostTop != null && r.connTop != null &&
    Math.abs(r.connTop - r.hostTop) < 12
  ) out.push("the connection sits beside the site's name");
  const t = Object.entries(r.texts ?? {}).filter(([, v]) => v != null) as [
    string,
    number,
  ][];
  if (t.length) {
    const line = t.find(([k]) => k === "host")?.[1] ?? t[0][1];
    const off = t.filter(([, v]) => Math.abs(v - line) > 2);
    if (off.length) {
      out.push(
        `text off the line at ${line} px: ${
          off.map(([k, v]) => `${k} ${v}`).join(", ")
        }`,
      );
    }
  }
  const ic = Object.entries(r.icons ?? {});
  if (ic.length > 1) {
    const col = ic[0][1];
    const off = ic.filter(([, v]) => Math.abs(v - col) > 2);
    if (off.length) {
      out.push(
        `icons off the column at ${col} px: ${
          off.map(([k, v]) => `${k} ${v}`).join(", ")
        }`,
      );
    }
  }
  const tinted = new Set((r.boxes ?? []).map((b) => b.bg));
  if ((r.boxes ?? []).length > 1 || tinted.size > 1) {
    out.push(
      `${(r.boxes ?? []).length} tinted boxes (${[...tinted].join(", ")})`,
    );
  }
  const sizes = (r.sizes ?? []).filter((s) => s !== "22px");
  if (sizes.length > 3) {
    out.push(`${sizes.length} sizes of type (${sizes.join(", ")})`);
  }
  if (r.clipped?.length) {
    out.push(`cut or outside: ${JSON.stringify(r.clipped).slice(0, 300)}`);
  }
  return out;
}

const LONG_HOST = "www.un-nom-de-site-plutot-long-pour-le-panneau.test";
const TRACKER = "tracker.qa-trackers.test";

export async function checkRc18SitePanel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc18-site-panel",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  let port = 0;
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req: Request): Response => {
      const u = new URL(req.url);
      if (u.hostname === TRACKER) {
        return new Response("/* tracker */", {
          headers: { "content-type": "text/javascript" },
        });
      }
      return new Response(
        `<!doctype html><title>Panneau</title><p>Une page avec des traqueurs.</p>` +
          `<script src="http://${TRACKER}:${port}/a.js"></script>` +
          `<img src="http://${TRACKER}:${port}/b.gif"><iframe src="http://${TRACKER}:${port}/c"></iframe>`,
        { headers: { "content-type": "text/html" } },
      );
    },
  );
  port = server.addr.port;
  const real = realPointer() === null;
  const variants: [string, Record<string, string | number | boolean>][] = [
    ["night-fr", { "hune.theme.mode": "night", "intl.locale.requested": "fr" }],
    ["day-fr", { "hune.theme.mode": "day", "intl.locale.requested": "fr" }],
    ["night-en", {
      "hune.theme.mode": "night",
      "intl.locale.requested": "en-US",
    }],
    ["rtl", { "hune.theme.mode": "night", "intl.l10n.pseudo": "bidi" }],
  ];
  try {
    for (const [tag, extra] of variants) {
      const s = await start(bin, {
        headed: real,
        prefs: {
          ...QUIET,
          ...extra,
          "network.dns.localDomains": `${LONG_HOST},${TRACKER}`,
          "urlclassifier.trackingTable.testEntries": TRACKER,
          "urlclassifier.trackingAnnotationTable.testEntries": TRACKER,
          "privacy.trackingprotection.enabled": true,
          "dom.security.https_only_mode": false,
        },
      });
      const { m } = s;
      try {
        await sleep(3500);
        const pages: [string, string][] = tag === "night-fr"
          ? [["http", `http://${LONG_HOST}:${port}/`], [
            "https",
            "https://example.com/",
          ], ["about", "about:robots"]]
          : [["http", `http://${LONG_HOST}:${port}/`], [
            "https",
            "https://example.com/",
          ]];
        for (const [name, url] of pages) {
          await chrome(
            m,
            `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;`,
            [url],
          );
          await poll(
            () =>
              chrome<boolean>(
                m,
                `return !gBrowser.selectedTab.hasAttribute("busy") && gBrowser.currentURI.spec !== "about:blank";`,
              ),
            Boolean,
            25,
          );
          await sleep(1500);
          if (real) await activate();
          await chrome(m, `gTrustPanelHandler.showPopup({}); return true;`);
          await poll(
            () => chrome<PanelMeasure>(m, PANEL),
            (v) => v?.state === "open",
            15,
          );
          await sleep(1200);
          if (name === "http") {
            // Two trackers, as a page that loads two would show them.
            d[`${tag} ${name} forced`] = await chrome(
              m,
              `const sec = document.getElementById("trustpanel-blocker-section");
               if (!sec) return "no blocker section";
               for (const e of [sec, ...sec.querySelectorAll("*")]) if (e.hidden) e.hidden = false;
               const card = sec.closest(".trustpanel-card-divided") ?? sec.parentElement;
               if (card?.hidden) card.hidden = false;
               const h = document.getElementById("trustpanel-blocker-section-header");
               if (h) document.l10n.setAttributes(h, h.getAttribute("data-l10n-id"), { count: 2 });
               return true;`,
            );
            await sleep(800);
          }
          const r = await chrome<PanelMeasure>(m, PANEL);
          const faults = name === "about" ? [] : sitePanelFaults(r);
          d[`${tag} ${name}`] = { ...r, faults };
          if (faults.length) fail(`${tag} ${name}: ${faults.join("; ")}`, r);
          if (real && r.screen) {
            d[`${tag} ${name} shot`] = await screenShot(
              r.screen,
              `site-${tag}-${name}`,
            );
          }
          // The subviews: the connection's details, the trackers, the
          // data of the site.
          if (name === "http" && (tag === "night-fr" || tag === "rtl")) {
            for (
              const [sub, sel] of [
                ["connection", "#trustpanel-popup-connection"],
                ["trackers", "#trustpanel-blocker-see-all"],
                ["clear-data", "#trustpanel-clear-cookies-button"],
              ]
            ) {
              const went = await chrome<boolean>(
                m,
                `const b = document.querySelector(arguments[0]);
                 if (!b || !b.getClientRects().length) return false; b.click(); return true;`,
                [sel],
              );
              if (!went) {
                d[`${tag} ${sub}`] = "not shown";
                continue;
              }
              await sleep(1000);
              const v = await chrome<PanelMeasure>(m, PANEL);
              d[`${tag} ${sub}`] = v;
              if (v.clipped?.length) {
                fail(`${tag} ${sub}: cut or outside`, v.clipped);
              }
              if (real && v.screen) {
                d[`${tag} ${sub} shot`] = await screenShot(
                  v.screen,
                  `site-${tag}-${sub}`,
                );
              }
              await chrome(
                m,
                `const p = document.getElementById("trustpanel-popup"); p.querySelector("panelmultiview")?.goBack?.(); return true;`,
              );
              await sleep(900);
            }
          }
          await chrome(
            m,
            `PanelMultiView.hidePopup(document.getElementById("trustpanel-popup")); return true;`,
          );
          await sleep(400);
        }
      } finally {
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}
