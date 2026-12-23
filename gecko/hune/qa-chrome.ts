// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, phase P5 of the v0.9 plan (browser chrome and
// popups). Checks: `urlbar-focus` (CA-50), `popup-tint` (CA-51),
// `caption-corner` (CA-52), `private` (CA-53), `zoom-pill` (CA-54),
// `shortcuts` (CA-56), `edge-distance` (CA-57). A real window is opened on
// CI (GITHUB_ACTIONS); a check that needs one says so and skips elsewhere.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  BROWSER_STATE,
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
import { knownKeyIds } from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";

const HEADED = !!Deno.env.get("GITHUB_ACTIONS");
const FILE = "hune/qa-chrome.ts";

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (s: Session) => Promise<void>,
): Promise<void> {
  const s = await start(bin, {
    headed: HEADED,
    prefs: { "hune.onboarding.done": true, ...prefs },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s);
  } finally {
    await quit(s);
  }
}

const RECTS = `
  const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
  const u = document.getElementById("urlbar");
  const bg = u.querySelector(".urlbar-background");
  const cs = getComputedStyle(bg);
  return { url: box(u), bg: box(bg), outline: cs.outlineWidth + " " + cs.outlineStyle,
    focused: u.hasAttribute("focused") };
`;

interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}
interface Rects {
  url: Box;
  bg: Box;
  outline: string;
  focused: boolean;
}

function moved(a: Box, b: Box): string {
  const d = ["l", "r", "t", "b"].filter((k) =>
    Math.abs(a[k as keyof Box] - b[k as keyof Box]) > 0.6
  );
  return d.length
    ? d.map((k) => `${k} ${a[k as keyof Box]} -> ${b[k as keyof Box]}`).join(
      ", ",
    )
    : "";
}

/** CA-50: the address field keeps its size on focus, with a 2 px ring; in the sidebar it ends inside it. */
export async function checkUrlbarFocus(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    await m.executeScript("document.activeElement?.blur(); return true;");
    await sleep(500);
    const before = await m.executeScript(RECTS) as Rects;
    await m.executeScript("gURLBar.focus(); return true;");
    await sleep(1000);
    const after = await m.executeScript(RECTS) as Rects;
    d.top = { before, after };
    const growth = moved(before.bg, after.bg) || moved(before.url, after.url);
    if (growth) {
      f.push(
        finding(
          "urlbar-focus",
          "the address field changes size on focus",
          growth,
          "visible bug",
          FILE,
        ),
      );
    }
    if (!after.focused) {
      f.push(
        finding(
          "urlbar-focus",
          "the field did not take focus",
          JSON.stringify(after),
          "visible bug",
          FILE,
        ),
      );
    } else if (!after.outline.startsWith("2px solid")) {
      f.push(
        finding(
          "urlbar-focus",
          "the focus ring is not 2 px",
          after.outline,
          "visible bug",
          FILE,
        ),
      );
    }

    await m.executeScript(
      `Services.prefs.setStringPref("hune.urlbar.position", "sidebar"); return true;`,
    );
    const side = await poll(
      () =>
        m.executeScript(`
          const u = document.querySelector("#hune-sidebar-urlbar #urlbar");
          const row = document.querySelector(".tabbrowser-tab:not([hidden])");
          if (!u || !row) return null;
          const a = u.getBoundingClientRect(), h = row.getBoundingClientRect();
          return { urlRight: a.right, urlLeft: a.left, headRight: h.right, headLeft: h.left };`),
      (v) => !!v,
      15,
    ) as {
      urlRight: number;
      urlLeft: number;
      headRight: number;
      headLeft: number;
    } | null;
    d.side = side;
    if (!side) {
      f.push(
        finding(
          "urlbar-focus",
          "the field did not move to the sidebar",
          "no #hune-sidebar-urlbar #urlbar",
          "visible bug",
          FILE,
        ),
      );
    } else if (
      Math.abs(side.urlRight - side.headRight) > 1 ||
      Math.abs(side.urlLeft - side.headLeft) > 1
    ) {
      f.push(finding(
        "urlbar-focus",
        "in the sidebar the field's edges do not line up with the tab rows",
        JSON.stringify(side),
        "visible bug",
        FILE,
      ));
    }
  });
}

const POPUP_IDS = [
  "appMenu-popup",
  "tabContextMenu",
  "contentAreaContextMenu",
  "unified-extensions-panel",
  "downloadsPanel",
  "hune-layout-menu",
  "customizationui-widget-panel",
];

const SURFACES = `
  const ids = arguments[0];
  const root = document.documentElement;
  root.setAttribute("hune-space-theme", "on");
  const out = {};
  for (const colour of ["#d94f3a", "#3a6fd9"]) {
    root.style.setProperty("--g1", colour);
    await new Promise((r) => setTimeout(r, 150));
    out[colour] = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      const cs = getComputedStyle(el);
      const view = el.querySelector("panelview");
      out[colour][id] = [cs.getPropertyValue("--panel-background").trim(),
        cs.getPropertyValue("--arrowpanel-background").trim(),
        view ? getComputedStyle(view).backgroundColor : ""].join(" | ");
    }
  }
  root.style.removeProperty("--g1");
  return out;
`;

/** CA-51: the surfaces of the popups differ between two spaces of different colours. */
export async function checkPopupTint(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    const out = await m.executeScript(
      `return (async () => { ${SURFACES} })();`,
      [POPUP_IDS],
    ) as Record<string, Record<string, string>>;
    d.surfaces = out;
    const [a, b] = Object.values(out);
    const ids = Object.keys(a).filter((id) => id in b);
    const differ = ids.filter((id) => a[id] !== b[id]);
    d.popups = ids;
    d.tinted = differ;
    if (ids.length < 5) {
      f.push(
        finding(
          "popup-tint",
          `only ${ids.length} of the popups exist to be read`,
          ids.join(", "),
          "visible bug",
          FILE,
        ),
      );
    }
    for (const id of ids) {
      if (!differ.includes(id)) {
        f.push(
          finding(
            "popup-tint",
            `${id} keeps the same surface in two spaces of different colours`,
            a[id],
            "visible bug",
            FILE,
          ),
        );
      }
    }
  });
}

/** CA-52: the window's close button touches its top-right corner. */
export async function checkCaptionCorner(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  if (!HEADED) return "native window buttons need a real window (CI)";
  await withHune(bin, {}, async ({ m }) => {
    const r = await m.executeScript(`
      const b = document.querySelector(".titlebar-close")?.getBoundingClientRect();
      return b ? { right: b.right, top: b.top, width: b.width, inner: window.innerWidth } : null;`) as
      | { right: number; top: number; width: number; inner: number }
      | null;
    d.close = r;
    if (!r || !r.width) {
      f.push(
        finding(
          "caption-corner",
          "no close button found",
          String(r),
          "visible bug",
          FILE,
        ),
      );
    } else if (Math.abs(r.inner - r.right) > 0.6 || r.top > 0.6) {
      f.push(finding(
        "caption-corner",
        "the close button does not touch the window's corner",
        `gap right ${(r.inner - r.right).toFixed(1)} px, top ${
          r.top.toFixed(1)
        } px`,
        "visible bug",
        FILE,
      ));
    }
    // agent G1 (RC6): every layout the menu offers keeps the Windows buttons
    // shown and clickable (the hidden top bar with the address in the
    // sidebar lost them). Compact "hide the top bar too" hides them with the
    // bar on purpose: there they must come back with the bar's peek.
    const combos = captionCombos();
    const bad: Record<string, unknown>[] = [];
    for (const c of combos) {
      const got = await m.executeScript(CAPTION_IN_LAYOUT, [
        c.urlbar,
        c.topbar,
        c.left,
        c.compact,
      ]) as CaptionState;
      const ok = got.min && got.max && got.close;
      if (!ok) bad.push({ ...c, ...got });
    }
    await m.executeScript(CAPTION_RESET);
    d.layouts = { tried: combos.length, failed: bad.length };
    d.layoutsFailed = bad;
    for (const b of bad) {
      f.push(finding(
        "caption-corner",
        `the window buttons are not all shown and clickable with the address ${b.urlbar}, top bar ${b.topbar}, sidebar ${
          b.left ? "left" : "right"
        }, compact ${b.compact}`,
        JSON.stringify(b),
        "blocks daily use",
        "hune/chrome/theme/topbar.css",
      ));
    }
  });
}

/** One layout of the menu: address, top bar, sidebar side, compact mode. */
export interface CaptionCombo {
  urlbar: "top" | "sidebar";
  topbar: "normal" | "reduced" | "hidden";
  left: boolean;
  compact: "off" | "icons" | "sidebar" | "all";
}

/** Every combination the layout menu can reach (the top bar's modes apply
 * with the address in the sidebar only). */
export function captionCombos(): CaptionCombo[] {
  const out: CaptionCombo[] = [];
  for (const urlbar of ["top", "sidebar"] as const) {
    const topbars = urlbar === "sidebar"
      ? (["normal", "reduced", "hidden"] as const)
      : (["normal"] as const);
    for (const topbar of topbars) {
      for (const left of [true, false]) {
        for (const compact of ["off", "icons", "sidebar", "all"] as const) {
          out.push({ urlbar, topbar, left, compact });
        }
      }
    }
  }
  return out;
}

interface CaptionState {
  min: boolean;
  max: boolean;
  close: boolean;
  peeked: boolean;
  boxes: Record<string, unknown>;
}

/** Sets a layout, then reads each Windows button: shown, in the window and
 * the topmost thing under its centre. */
const CAPTION_IN_LAYOUT = `
  return (async () => {
    const [urlbar, topbar, left, compact] = arguments;
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    const root = document.documentElement;
    root.removeAttribute("hune-topbar-peek");
    Services.prefs.setStringPref("hune.urlbar.position", urlbar);
    Services.prefs.setStringPref("hune.topbar.mode", topbar);
    Services.prefs.setBoolPref("sidebar.position_start", left);
    document.getElementById("hune-layout-compact-" + compact)?.doCommand();
    await wait(900);
    const read = () => {
      const out = {};
      const boxes = {};
      for (const [key, sel] of [["min", ".titlebar-min"], ["max", ".titlebar-max, .titlebar-restore"], ["close", ".titlebar-close"]]) {
        const b = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0);
        if (!b) { out[key] = false; boxes[key] = null; continue; }
        const r = b.getBoundingClientRect();
        let opacity = 1, shown = true;
        for (let e = b; e && e.nodeType === 1; e = e.parentElement) {
          const cs = getComputedStyle(e);
          opacity *= parseFloat(cs.opacity);
          if (cs.display === "none" || cs.visibility !== "visible") shown = false;
        }
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const hit = document.elementFromPoint(x, y);
        const inside = r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5;
        const top = !!hit && (hit === b || b.contains(hit) || hit.closest(sel) !== null);
        boxes[key] = { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height * 100) / 100,
          opacity: Math.round(opacity * 100) / 100, shown, inside, top, hit: hit ? (hit.id || hit.className || hit.localName) : null };
        // 14 px: the buttons measure 15.x px high in CI (12 px glyph plus
        // padding); the check is about a clickable button, not its exact size.
        out[key] = shown && opacity >= 0.9 && inside && top && r.width >= 16 && r.height >= 14;
      }
      return { ...out, boxes };
    };
    let state = read();
    let peeked = false;
    if (compact === "all" && !(state.min && state.max && state.close)) {
      // Hidden with the bar on purpose: the bar's peek must bring them back.
      root.setAttribute("hune-topbar-peek", "");
      await wait(900);
      state = read();
      peeked = true;
      root.removeAttribute("hune-topbar-peek");
    }
    return { ...state, peeked };
  })();
`;

const CAPTION_RESET = `
  document.documentElement.removeAttribute("hune-topbar-peek");
  document.getElementById("hune-layout-compact-off")?.doCommand();
  for (const p of ["hune.urlbar.position", "hune.topbar.mode", "sidebar.position_start"]) Services.prefs.clearUserPref(p);
  return true;
`;

const PRIVATE = `
  return (async () => {
    const w = OpenBrowserWindow({ private: true });
    for (let i = 0; i < 100; i++) {
      if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await w.delayedStartupPromise;
    const doc = w.document, root = doc.documentElement;
    const tab = w.gBrowser.addTrustedTab("about:privatebrowsing");
    w.gBrowser.selectedTab = tab;
    const opened = () => w.gBrowser.selectedBrowser.currentURI.spec === "about:privatebrowsing";
    const waitOpened = async () => {
      for (let i = 0; i < 100 && !opened(); i++) {
        await new Promise((r) => setTimeout(r, 200));
      }
    };
    await waitOpened();
    // #49 family: a load that never commits. The tab's state at the
    // timeout, then one more load before judging.
    let retry = null;
    if (!opened()) {
      const b = tab.linkedBrowser;
      retry = { before: (${BROWSER_STATE})(b, tab), selectedWas: w.gBrowser.selectedBrowser.currentURI?.spec ?? null };
      w.gBrowser.selectedTab = tab;
      if (b.currentURI?.spec === "about:privatebrowsing") b.reload();
      else b.loadURI(Services.io.newURI("about:privatebrowsing"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      await waitOpened();
      retry.recovered = opened();
      if (!retry.recovered) retry.after = (${BROWSER_STATE})(b, tab);
    }
    await new Promise((r) => setTimeout(r, 1500));
    const cs = w.getComputedStyle(root);
    const icon = doc.querySelector(".private-browsing-indicator-icon");
    const info = {
      mode: root.getAttribute("privatebrowsingmode"),
      frame: cs.getPropertyValue("--hune-frame").trim(),
      bodyImage: w.getComputedStyle(doc.body).backgroundImage,
      sidebarImage: w.getComputedStyle(doc.querySelector("sidebar-main")).backgroundImage,
      icon: icon ? w.getComputedStyle(icon).listStyleImage : "",
      url: w.gBrowser.selectedBrowser.currentURI.spec,
      retry,
    };
    // The browser element's drawSnapshot swallows any error and resolves to
    // false, which drawImage then refuses. Draw the private window's own top
    // window global instead (remote content included, as the first-run test
    // picture does), cropped to the page, on a canvas of that same window.
    const b = w.gBrowser.selectedBrowser;
    const box = b.getBoundingClientRect();
    const W = Math.min(900, Math.floor(box.width)), H = Math.min(600, Math.floor(box.height));
    const rect = new w.DOMRect(box.left, box.top, W, H);
    let bmp = null;
    info.snapshotErrors = [];
    for (let i = 0; i < 10 && !bmp; i++) {
      try {
        bmp = await w.browsingContext.currentWindowGlobal.drawSnapshot(rect, 1, "white");
      } catch (e) {
        info.snapshotErrors.push(String(e));
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    if (!bmp) { w.close(); throw new Error("no snapshot of the private window: " + info.snapshotErrors.join(" | ")); }
    const canvas = w.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = bmp.width; canvas.height = bmp.height;
    const g = canvas.getContext("2d");
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let violet = 0, total = 0;
    for (let i = 0; i < px.length; i += 4 * 17) {
      total++;
      const r = px[i], gr = px[i + 1], bl = px[i + 2];
      if (bl - r >= 40 && bl - gr >= 40) violet++;
    }
    info.png = canvas.toDataURL("image/png");
    info.violetShare = violet / total;
    info.corner = [px[0], px[1], px[2]];
    w.close();
    return info;
  })();
`;

/** CA-53: the private window and about:privatebrowsing are Hune's, with no violet and no gradient. */
export async function checkPrivate(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    const r = await m.executeScript(PRIVATE) as {
      mode: string;
      frame: string;
      bodyImage: string;
      sidebarImage: string;
      icon: string;
      url: string;
      violetShare: number;
      corner: number[];
      png: string;
      retry: { recovered: boolean } | null;
    };
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    Deno.writeFileSync(
      path.join(OUT, "shots", "private-newtab.png"),
      Uint8Array.from(atob(r.png.split(",")[1]), (c) => c.charCodeAt(0)),
    );
    const { png: _png, ...rest } = r;
    d.private = rest;
    const bad = (what: string, error: string) =>
      f.push(
        finding(
          "private",
          what,
          error,
          "visible bug",
          "hune/chrome/theme/private.css",
        ),
      );
    if (r.mode !== "temporary") {
      bad("the window is not private", String(r.mode));
    }
    if (/^#1b1530$/i.test(r.frame)) {
      bad("the frame is still Firefox's violet", r.frame);
    }
    // With the Windows 11 backdrop on, Gecko serialises its own clear image
    // as image(rgba(0, 0, 0, 0)): nothing is painted, no gradient.
    if (
      r.bodyImage !== "none" &&
      r.bodyImage.replace(/\s/g, "") !== "image(rgba(0,0,0,0))"
    ) bad("the window has a gradient", r.bodyImage);
    if (r.sidebarImage !== "none") {
      bad("the sidebar has a gradient", r.sidebarImage);
    }
    if (!r.icon.includes("private-mark.svg")) {
      bad("the indicator does not use Hune's private mark", r.icon);
    }
    if (r.violetShare > 0.005) {
      bad(
        "about:privatebrowsing still shows violet",
        `${(r.violetShare * 100).toFixed(1)} % of the sampled pixels`,
      );
    }
    if (r.url !== "about:privatebrowsing") {
      bad(
        "the private page did not open, after one more load",
        `${r.url}; ${JSON.stringify(r.retry)}`,
      );
    }
  });
}

/**
 * CA-54, replaced in RC6 (E1): Ctrl+wheel zooms like a touchpad pinch, into
 * the point under the pointer (the page's visual viewport grows, the point
 * stays put, the text zoom stays at 100 %); the address field shows the
 * level only while zoomed and a click on it goes back to 100 %; the main
 * menu has no zoom row. Where the page cannot hold a visual zoom (no
 * compositor zoom), the stepped zoom into the pointer is accepted;
 * `details.mode` says which one ran.
 */
export async function checkZoomPill(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const FILE_ZOOM = "browser-features/chrome/common/hune-zoom/index.ts";
  const bad = (what: string, got: unknown, where = FILE_ZOOM) =>
    f.push(
      finding("zoom-pill", what, JSON.stringify(got), "visible bug", where),
    );
  await withHune(bin, {}, async ({ m }) => {
    // Marionette's content context must follow the new tab: without the
    // switch, visualViewport was read in the first tab (always 1).
    await openTab(
      m,
      "data:text/html,<body style='margin:0;height:3000px;width:3000px'><p>zoom</p>",
    );
    await m.setContext("chrome");
    await sleep(3500);
    const state = `
      const p = document.getElementById("hune-zoom-indicator");
      return { present: !!p, hidden: p ? p.hidden : true, inField: !!p?.closest("#urlbar"),
        text: p?.querySelector("span")?.textContent ?? "", zoom: ZoomManager.zoom };`;
    const viewport = async () => {
      await m.setContext("content");
      try {
        return await m.executeScript(
          `const v = window.visualViewport; return { scale: v.scale, left: v.pageLeft, top: v.pageTop };`,
        ) as { scale: number; left: number; top: number };
      } finally {
        await m.setContext("chrome");
      }
    };
    const before = await state_(m, state);
    d.before = before;
    if (!before.present) bad("no zoom indicator in the address field", before);
    if (!before.hidden) bad("the zoom indicator shows at 100 %", before);
    // Three notches up at (300, 200) in the page.
    const wheel = `
      const b = gBrowser.selectedBrowser.getBoundingClientRect();
      for (let i = 0; i < 3; i++) {
        window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, -3, 0,
          WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, -1, 0);
      }
      return true;`;
    d.apz = await m.executeScript(
      `return window.windowUtils.asyncPanZoomEnabled;`,
    );
    const vv0 = await viewport();
    await m.executeScript(wheel);
    // A glide (8 frames), the hold check (300 ms) and, in the fallback, one
    // stepped zoom and its reflow.
    await sleep(2500);
    const vv = await viewport();
    const after = await state_(m, state);
    d.viewport = vv;
    d.afterWheel = after;
    // The pinch route: the visual viewport grows, the text zoom stays 1.
    // The fallback (no compositor zoom in this session): the window's
    // stepped zoom, still into the point under the pointer.
    const mode = vv.scale > 1.2 && after.zoom === 1
      ? "pinch"
      : vv.scale < 1.01 && after.zoom > 1.05
      ? "stepped"
      : "none";
    d.mode = mode;
    if (mode === "none") {
      bad("Ctrl+wheel does not zoom the page", { vv, zoom: after.zoom });
    } else {
      // The page point under the pointer before is under it after: the
      // pointer sits at (300, 200) of the page's box, and the visual
      // viewport maps that spot to pageLeft + 300 / scale.
      const z = vv.scale * after.zoom;
      const wantX = vv0.left + 300 / vv0.scale;
      const wantY = vv0.top + 200 / vv0.scale;
      const px = vv.left + 300 / z;
      const py = vv.top + 200 / z;
      d.pointKept = { px, py, wantX, wantY };
      if (Math.abs(px - wantX) > 6 || Math.abs(py - wantY) > 6) {
        bad("the zoom does not keep the point under the pointer", d.pointKept);
      }
    }
    if (after.hidden || !after.inField || !/^\d+ %$/.test(after.text)) {
      bad("no level in the address field while zoomed", after);
    }
    await m.executeScript(
      `document.getElementById("hune-zoom-indicator").click(); return true;`,
    );
    await sleep(800);
    const back = await viewport();
    const reset = await state_(m, state);
    d.afterReset = { back, reset };
    if (Math.abs(back.scale - 1) > 0.01 || reset.zoom !== 1) {
      bad("the indicator does not return to 100 %", { back, zoom: reset.zoom });
    }
    if (!reset.hidden) bad("the indicator stays at 100 %", reset);
    const pad = (dir: number, n: number, pixels: number, lines = false) =>
      m.executeScript(
        `const [dir, n, pixels, lines] = arguments;
        const b = gBrowser.selectedBrowser.getBoundingClientRect();
        for (let i = 0; i < n; i++) {
          window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, dir * pixels, 0,
            lines ? WheelEvent.DOM_DELTA_LINE : WheelEvent.DOM_DELTA_PIXEL,
            Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, lines ? dir : 0, 0);
        }
        return true;`,
        [dir, n, pixels, lines],
      );
    const click = async () => {
      await m.executeScript(
        `document.getElementById("hune-zoom-indicator").click(); return true;`,
      );
      await sleep(1200);
    };
    // RC15: above 100 % a touchpad's small steps zoom freely, to the level
    // its fingers ask (5 x 10 px: 111.6 %), not by steps.
    if (mode === "pinch") {
      await pad(-1, 5, 10);
      await sleep(1500);
      const free = await viewport();
      const freeState = await state_(m, state);
      const want = Math.exp(50 * 0.0022);
      d.free = { free, freeState, want };
      if (Math.abs(free.scale - want) > 0.01 || freeState.zoom !== 1) {
        bad("a touchpad does not zoom freely above 100 %", d.free);
      }
      if (freeState.text !== `${Math.round(free.scale * 100)} %`) {
        bad("the pill does not show the free level", d.free);
      }
      await click();
    }
    // Below 100 %: one tenth a notch, and the pill says the step.
    const tenths: Array<{ zoom: number; text: string }> = [];
    for (let i = 0; i < 2; i++) {
      await pad(1, 1, 3, true);
      await sleep(1500);
      const st = await state_(m, state);
      tenths.push({ zoom: st.zoom, text: st.hidden ? "" : st.text });
    }
    await click();
    const rest = await state_(m, state);
    d.tenths = { tenths, rest };
    if (
      tenths[0]?.zoom !== 0.9 || tenths[0]?.text !== "90 %" ||
      tenths[1]?.zoom !== 0.8 || tenths[1]?.text !== "80 %"
    ) bad("a notch out is not a tenth, or the pill is not its step", d.tenths);
    if (rest.zoom !== 1 || !rest.hidden) {
      bad("the pill does not return to 100 % from below", d.tenths);
    }
    const zoomRow = await m.executeScript(
      `const r = document.getElementById("appMenu-zoom-controls");
       return !!r && !!r.closest("#appMenu-mainView") && getComputedStyle(r).display !== "none" && !r.hidden;`,
    );
    d.menuZoomRow = zoomRow;
    if (zoomRow) {
      bad(
        "the main menu still shows the zoom row",
        zoomRow,
        "browser-features/chrome/common/hune-theme/appmenu.ts",
      );
    }
  });
}

async function state_(
  m: { executeScript(s: string, a?: unknown[]): Promise<unknown> },
  script: string,
): Promise<
  {
    present: boolean;
    hidden: boolean;
    inField: boolean;
    text: string;
    zoom: number;
  }
> {
  return await m.executeScript(script) as {
    present: boolean;
    hidden: boolean;
    inField: boolean;
    text: string;
    zoom: number;
  };
}

const KEY = `
  const [key, code, vk, mods] = arguments;
  window.focus();
  gBrowser.selectedBrowser.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const mk = (k, c, v) => new KeyboardEvent("", { key: k, code: c, keyCode: v });
  const held = [];
  if (mods.includes("ctrl")) held.push(mk("Control", "ControlLeft", KeyboardEvent.DOM_VK_CONTROL));
  if (mods.includes("shift")) held.push(mk("Shift", "ShiftLeft", KeyboardEvent.DOM_VK_SHIFT));
  const k = mk(key, code, KeyboardEvent["DOM_VK_" + vk]);
  for (const h of held) tip.keydown(h);
  tip.keydown(k); tip.keyup(k);
  for (const h of held.reverse()) tip.keyup(h);
  return true;
`;

/** CA-56: every <key> of the window is in the shortcut list, and Ctrl+Shift+B toggles the bookmarks bar. */
export async function checkShortcuts(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    const ids = await m.executeScript(
      `return [...document.querySelectorAll("key[id]")].map((k) => k.id);`,
    ) as string[];
    const known = knownKeyIds();
    const unknown = ids.filter((id) => !known.has(id));
    d.keys = ids.length;
    d.unknown = unknown;
    for (const id of unknown) {
      f.push(
        finding(
          "shortcuts",
          `<key id="${id}"> is not in the shortcut list`,
          id,
          "cosmetic",
          "browser-features/chrome/common/hune-theme/shortcut-list.ts",
        ),
      );
    }
    // The key itself, not only its <key>: a space matches no keycode.
    const card = `return !!document.getElementById("hune-space-card");`;
    await m.executeScript(KEY, [" ", "Space", "SPACE", ["ctrl", "shift"]]);
    const opened = await poll(() => m.executeScript(card), Boolean, 5);
    d.newSpaceCard = opened;
    if (!opened) {
      f.push(
        finding(
          "shortcuts",
          "Ctrl+Shift+Space does not open the new space card",
          "no #hune-space-card",
          "visible bug",
          "browser-features/chrome/common/hune-theme/shortcuts.ts",
        ),
      );
    }
    await m.executeScript(KEY, ["Escape", "Escape", "ESCAPE", []]);
    const bar =
      `const t = document.getElementById("PersonalToolbar"); return t.collapsed || t.hasAttribute("collapsed");`;
    const before = await m.executeScript(bar) as boolean;
    await m.executeScript(KEY, ["B", "KeyB", "B", ["ctrl", "shift"]]);
    const after = await poll(
      () => m.executeScript(bar),
      (v) => v !== before,
      5,
    );
    d.bookmarksBar = { before, after };
    if (after === before) {
      f.push(
        finding(
          "shortcuts",
          "Ctrl+Shift+B does not toggle the bookmarks bar",
          `collapsed ${before} -> ${after}`,
          "visible bug",
          FILE,
        ),
      );
    }
  });
}

const EDGES = `
  const out = [];
  const win = { w: window.innerWidth, h: window.innerHeight };
  const bar = document.getElementById("nav-bar");
  for (const el of bar.querySelectorAll("toolbarbutton, #urlbar-container")) {
    if (el.closest(".titlebar-buttonbox-container")) continue;
    const icon = el.querySelector(".toolbarbutton-icon");
    const r = (icon ?? el).getBoundingClientRect();
    if (!r.width || !r.height) continue;
    out.push({ what: el.id || el.className, left: r.left, top: r.top, bottom: win.h - r.bottom });
  }
  return { win, items: out.filter((o) => o.left < 400) };
`;

/** CA-57: top-bar controls sit 8 px or more from the window's left edge and 5 px or more from its top (their icon boxes are 26 px centred in the 36 px bar, UX 07-4; they were 6 px in a 44 px bar). */
export async function checkEdgeDistance(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    const r = await m.executeScript(EDGES) as {
      items: { what: string; left: number; top: number }[];
    };
    d.items = r.items;
    const first = [...r.items].sort((a, b) => a.left - b.left)[0];
    if (first && first.left < 8) {
      f.push(
        finding(
          "edge-distance",
          `${first.what} is ${
            first.left.toFixed(1)
          } px from the window's left edge`,
          JSON.stringify(first),
          "cosmetic",
          "hune/chrome/theme/frame.css",
        ),
      );
    }
    for (const it of r.items) {
      if (it.top < 5 && it.what !== "urlbar-container") {
        f.push(
          finding(
            "edge-distance",
            `${it.what} is ${it.top.toFixed(1)} px from the window's top edge`,
            JSON.stringify(it),
            "cosmetic",
            "hune/chrome/theme/frame.css",
          ),
        );
      }
    }
  });
}

const RTL_GEOMETRY = `
  const W = document.documentElement.getBoundingClientRect().width;
  const box = (el) => { const b = el.getBoundingClientRect();
    return { what: el.id || el.localName, left: Math.round(b.left), right: Math.round(b.right), width: Math.round(b.width) }; };
  const parts = [...document.querySelectorAll(
    "#nav-bar toolbarbutton, #nav-bar toolbaritem, #urlbar-container, #urlbar, #sidebar-main, #sidebar-container, #tabbrowser-tabbox, #hune-spaces",
  )].map(box).filter((b) => b.width > 0);
  const urlbar = document.getElementById("urlbar");
  return {
    width: W,
    dir: getComputedStyle(document.documentElement).direction,
    navDir: getComputedStyle(document.getElementById("nav-bar")).direction,
    locale: Services.locale.appLocaleAsBCP47,
    urlbar: urlbar ? box(urlbar) : null,
    scroll: document.documentElement.scrollWidth,
    out: parts.filter((b) => b.left < -1 || b.right > W + 1),
  };
`;

interface RtlGeometry {
  width: number;
  dir: string;
  navDir: string;
  locale: string;
  urlbar: { left: number; right: number; width: number } | null;
  scroll: number;
  out: { what: string; left: number; right: number }[];
}

/**
 * v0.9 test, defect 1: in Arabic (right to left), day and night, the
 * address field is at least 40 % of the window wide and no part of the
 * chrome goes past the window's edges. It used to be 0 px wide, millions
 * of pixels off screen (hune-theme/topbar.ts measured from the left).
 */
export async function checkRtlChrome(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const where = "browser-features/chrome/common/hune-theme/topbar.ts";
  await withHune(bin, { "intl.locale.requested": "ar" }, async ({ m }) => {
    for (const theme of ["day", "night"]) {
      await m.executeScript(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [theme],
      );
      await sleep(1500);
      const g = await m.executeScript(RTL_GEOMETRY) as RtlGeometry;
      d[theme] = g;
      try {
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        Deno.writeFileSync(
          path.join(OUT, "shots", `rtl-ar-${theme}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* the geometry is the proof; a shot is a help */ }
      if (g.navDir !== "rtl") {
        f.push(
          finding(
            "rtl-chrome",
            `${theme}: the top bar is not right to left in Arabic`,
            JSON.stringify({ locale: g.locale, dir: g.dir, navDir: g.navDir }),
            "visible bug",
            FILE,
          ),
        );
        continue;
      }
      if (!g.urlbar || g.urlbar.width < 0.4 * g.width) {
        f.push(
          finding(
            "rtl-chrome",
            `${theme}: the address field is narrower than 40 % of the window in Arabic`,
            JSON.stringify({ urlbar: g.urlbar, window: g.width }),
            "blocks daily use",
            where,
          ),
        );
      }
      if (g.out.length || g.scroll > g.width + 1) {
        f.push(
          finding(
            "rtl-chrome",
            `${theme}: the chrome goes past the window's edges in Arabic`,
            JSON.stringify({ out: g.out, scroll: g.scroll, window: g.width }),
            "visible bug",
            where,
          ),
        );
      }
    }
    // Compact mode: the hidden sidebar leaves by its own (right) edge, not
    // over the page where it would take the clicks.
    await m.executeScript(
      `Services.prefs.setStringPref("hune.compact.mode", "left");
       Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
    );
    await sleep(1500);
    const hidden = await m.executeScript(
      `const b = document.getElementById("sidebar-container").getBoundingClientRect();
       return { left: Math.round(b.left), right: Math.round(b.right),
         window: document.documentElement.getBoundingClientRect().width };`,
    ) as { left: number; right: number; window: number };
    d.compactHidden = hidden;
    if (hidden.left < hidden.window - 1 && hidden.right > 1) {
      f.push(
        finding(
          "rtl-chrome",
          "compact mode: the hidden sidebar stays over the page in Arabic",
          JSON.stringify(hidden),
          "visible bug",
          "hune/chrome/theme/compact.css",
        ),
      );
    }
    await m.executeScript(
      `Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
    );
  });
}

const ALIGN_GEOMETRY = `
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect();
    return b.width ? { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), cx: (b.left + b.right) / 2 } : null; };
  const g = document.querySelector("tab-group");
  return {
    sidebar: r(document.querySelector("sidebar-main")),
    card: r(document.getElementById("tabbrowser-tabbox")),
    favicon: r(document.querySelector(".tabbrowser-tab:not([hidden]):not([pinned]) .tab-icon-stack")),
    icons: {
      sidebarButton: r(document.querySelector("#sidebar-button .toolbarbutton-icon")),
      newTab: r(document.querySelector("#vertical-tabs-newtab-button .toolbarbutton-icon")),
      folder: r(g?.querySelector(".hune-folder-icon")),
      space: r(document.querySelector("#hune-spaces .hune-spaces-name svg")),
    },
    folderTile: r(g?.querySelector(".tab-group-label")),
    selected: r(gBrowser.selectedTab.querySelector(".tab-background")),
  };
`;

const PRIVATE_PILL = `
  return (async () => {
    const w = OpenBrowserWindow({ private: true });
    for (let i = 0; i < 100; i++) {
      if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await w.delayedStartupPromise;
    await new Promise((r) => setTimeout(r, 1500));
    const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.height ? { t: b.top, b: b.bottom } : null; };
    const pills = [...w.document.querySelectorAll(".private-browsing-indicator-with-label")]
      .map((el) => { const b = el.getBoundingClientRect(); return { el, w: b.width, h: b.height }; })
      .filter((p) => p.w > 40 && p.h > 0)
      .sort((a, b) => b.w - a.w);
    const pill = pills.length ? box(pills[0].el) : null;
    const reload = box(w.document.querySelector("#reload-button .toolbarbutton-icon"));
    w.close();
    return { pill, reload };
  })();
`;

/**
 * Thomas's look at the v0.9 build: one icon column for the whole chrome
 * (the top bar's sidebar button, New tab, tabs, folders, the space mark)
 * in the full sidebar and icons only; a folder's tile inside the 48 px
 * sidebar; 6 px or more of frame between the selected tab and the page;
 * Ctrl+T's field centred, at most 60 % wide, a bar's height, a third of the
 * way down; the private pill on the buttons' centre line.
 */
export async function checkChromeAlign(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (
    what: string,
    got: unknown,
    where = "hune/chrome/theme/sidebar.css",
  ) =>
    f.push(
      finding("chrome-align", what, JSON.stringify(got), "cosmetic", where),
    );
  type Box = { l: number; r: number; t: number; b: number; cx: number } | null;
  await withHune(bin, {}, async ({ m }) => {
    await m.executeScript(
      `for (let i = 0; i < 2; i++) gBrowser.addTrustedTab("about:blank");
       const a = gBrowser.addTrustedTab("about:blank"), b = gBrowser.addTrustedTab("about:blank");
       gBrowser.addTabGroup([a, b], { label: "QA", color: "blue" });
       gBrowser.selectedTab = gBrowser.tabs[1]; return true;`,
    );
    for (const mode of ["full", "icons"]) {
      if (mode === "icons") {
        await m.executeScript(
          `document.getElementById("hune-layout-compact-icons")?.doCommand(); return true;`,
        );
      }
      await sleep(1500);
      const g = await m.executeScript(ALIGN_GEOMETRY) as {
        sidebar: Box;
        card: Box;
        favicon: Box;
        icons: Record<string, Box>;
        folderTile: Box;
        selected: Box;
      };
      d[mode] = g;
      for (const [name, box] of Object.entries(g.icons)) {
        if (!box || !g.favicon || Math.abs(box.cx - g.favicon.cx) > 1) {
          fail(`${mode}: the ${name} icon is off the favicons' column`, {
            [name]: box,
            favicon: g.favicon,
          });
        }
      }
      if (
        mode === "full" && g.selected && g.card && g.card.l - g.selected.r < 6
      ) {
        fail("the selected tab runs up to the page card", {
          selected: g.selected,
          card: g.card,
        }, "hune/chrome/theme/frame.css");
      }
      if (
        mode === "icons" && g.folderTile && g.sidebar &&
        (g.folderTile.r > g.sidebar.r ||
          Math.abs(g.folderTile.cx - (g.favicon?.cx ?? 0)) > 1)
      ) {
        fail(
          "icons only: the folder's tile is off the column or past the sidebar",
          {
            tile: g.folderTile,
            sidebar: g.sidebar,
          },
          "hune/chrome/theme/folders.css",
        );
      }
    }
    await m.executeScript(
      `document.getElementById("hune-layout-compact-icons")?.doCommand(); return true;`,
    );
    await sleep(800);
    const openLauncher = async (theme: string) => {
      await m.executeScript(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [theme],
      );
      await sleep(1000);
      await m.executeScript(KEY, ["t", "KeyT", "T", ["ctrl"]]);
      await sleep(1500);
      return await m.executeScript(
        `const b = document.getElementById("urlbar").getBoundingClientRect();
         const bg = getComputedStyle(document.querySelector("#urlbar .urlbar-background")).backgroundColor;
         const out = { on: document.documentElement.hasAttribute("hune-launcher"),
           l: b.left, r: b.right, t: b.top, h: b.height, w: innerWidth, H: innerHeight, bg };
         gURLBar.view?.close?.(); document.activeElement?.blur?.();
         gBrowser.selectedBrowser.focus(); return out;`,
      ) as {
        on: boolean;
        l: number;
        r: number;
        t: number;
        h: number;
        w: number;
        H: number;
        bg: string;
      };
    };
    // RC2 test, defect F: at night the field was see-through and the blurred
    // greeting read through it. The field's fill must be (nearly) opaque.
    const alphaOf = (c: string) => {
      const m = c.match(/\/\s*([\d.]+)\s*\)|rgba\([^)]*,\s*([\d.]+)\)/);
      return m ? Number(m[1] ?? m[2]) : 1;
    };
    const nightLauncher = await openLauncher("night");
    d.launcherNight = nightLauncher;
    if (!nightLauncher.on || alphaOf(nightLauncher.bg) < 0.95) {
      fail(
        "at night, Ctrl+T's field is see-through",
        nightLauncher,
        "hune/chrome/theme/misc.css",
      );
    }
    const dayLauncher = await openLauncher("day");
    d.launcherDay = dayLauncher;
    if (!dayLauncher.on || alphaOf(dayLauncher.bg) < 0.95) {
      fail(
        "by day, Ctrl+T's field is see-through",
        dayLauncher,
        "hune/chrome/theme/misc.css",
      );
    }
    const launcher = dayLauncher;
    d.launcher = launcher;
    if (launcher.on) {
      const width = launcher.r - launcher.l;
      const middle = launcher.t + launcher.h / 2;
      if (
        width > 0.5 * launcher.w + 1 || width < 0.4 * launcher.w - 1 ||
        Math.abs((launcher.l + launcher.r) / 2 - launcher.w / 2) > 2 ||
        Math.abs(middle - launcher.H / 3) > 6 || launcher.h < 48 ||
        launcher.h > 64
      ) {
        fail(
          "Ctrl+T's field is not centred, 40 to 50 % wide, 48 to 64 px high, a third down",
          launcher,
          "hune/chrome/theme/misc.css",
        );
      }
    } else {
      fail(
        "Ctrl+T did not open the quick search field",
        launcher,
        "hune/chrome/theme/misc.css",
      );
    }
    const pill = await m.executeScript(PRIVATE_PILL) as {
      pill: { t: number; b: number } | null;
      reload: { t: number; b: number } | null;
    };
    d.privatePill = pill;
    if (
      !pill.pill || !pill.reload ||
      Math.abs(
          (pill.pill.t + pill.pill.b) / 2 - (pill.reload.t + pill.reload.b) / 2,
        ) > 1.5
    ) {
      fail(
        "the private pill is off the buttons' centre line",
        pill,
        "hune/chrome/theme/private.css",
      );
    }
  });
}

/** What the two Settings pages show for compact mode's keys. */
const COMPACT_KEYS_SHOWN = `
  const text = (el) => (el?.textContent ?? "").replace(/\\s+/g, "");
  const rows = [...document.querySelectorAll(".srow")];
  const appearance = rows.find((r) => r.querySelector(".t")?.textContent === "Compact mode");
  const own = [...document.querySelectorAll("dl.own-keys dt")]
    .find((dt) => dt.textContent === "Compact mode");
  return {
    appearance: text(appearance?.querySelector(".d .combo")),
    shortcuts: text(own?.nextElementSibling?.querySelector(".combo")),
  };
`;

/**
 * v0.9 test, defect 2: the compact mode key is pressed for real (a key
 * event through the window, as a keyboard sends it) on a page and toggles
 * compact mode on and off; Settings > Appearance and Settings > Shortcuts
 * name the same keys, the ones that work (Ctrl+B).
 */
export async function checkCompactKey(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, where = FILE) =>
    f.push(
      finding("compact-key", what, JSON.stringify(got), "visible bug", where),
    );
  await withHune(
    bin,
    { "intl.locale.requested": "en-US", "hune.compact.mode": "left" },
    async (s) => {
      const { m } = s;
      const compact = () =>
        m.executeScript(
          `return Services.prefs.getBoolPref("hune.compact.enabled", false);`,
        ) as Promise<boolean>;
      await m.executeScript(
        `gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank"); return true;`,
      );
      await sleep(1000);
      const before = await compact();
      await m.executeScript(KEY, ["b", "KeyB", "B", ["ctrl"]]);
      const on = await poll(compact, (v) => v !== before, 5);
      // The cycle (RC6, B14): sidebar hidden, both hidden, then shown.
      await m.executeScript(KEY, ["b", "KeyB", "B", ["ctrl"]]);
      await sleep(600);
      const both = await compact();
      await m.executeScript(KEY, ["b", "KeyB", "B", ["ctrl"]]);
      const off = await poll(compact, (v) => v === before, 5);
      d.key = { before, on, both, off };
      if (on === before) fail("Ctrl+B does not turn compact mode on", d.key);
      else if (!both) fail("a second Ctrl+B leaves compact mode", d.key);
      else if (off !== before) {
        fail("a third Ctrl+B does not turn compact mode off", d.key);
      }
      await openTab(m, "about:settings#appearance");
      const shown = await poll(
        () => m.executeScript(COMPACT_KEYS_SHOWN),
        (v: { appearance: string; shortcuts: string }) =>
          !!v?.appearance && !!v?.shortcuts,
        10,
      ) as { appearance: string; shortcuts: string };
      d.shown = shown;
      await m.setContext("chrome");
      if (shown?.appearance !== "Ctrl+B" || shown?.shortcuts !== "Ctrl+B") {
        fail(
          "Settings do not name Ctrl+B for compact mode in both places",
          shown,
          "hune/chrome/pages/settings.js",
        );
      }
    },
  );
}

/**
 * v0.9 RC2 test, defect J: with the sidebar on the right the address field
 * stayed 259 px from the left (where the left sidebar was placed) and the
 * sidebar button sat in the middle of the top bar. The field must follow the
 * reload button, and the button must sit at the right end, over the sidebar's
 * side.
 */
export async function checkSidebarRight(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "sidebar-right",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  for (const theme of ["night", "day"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async ({ m }) => {
      await m.executeScript(
        `Services.prefs.setBoolPref("sidebar.position_start", false); return true;`,
      );
      await sleep(2500);
      const g = await m.executeScript(
        `const b = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { l: Math.round(r.left), r: Math.round(r.right), cx: (r.left + r.right) / 2 } : null; };
         return { w: innerWidth, reload: b("#stop-reload-button"), field: b("#urlbar-container"),
           button: b("#sidebar-button"), card: b("#tabbrowser-tabbox"), sidebar: b("#sidebar-container"),
           end: document.documentElement.hasAttribute("sidebar-positionend") };`,
      ) as {
        w: number;
        reload: { r: number } | null;
        field: { l: number; r: number } | null;
        button: { l: number; r: number; cx: number } | null;
        card: { l: number; r: number } | null;
        sidebar: { l: number } | null;
        end: boolean;
      };
      d[`right-${theme}`] = g;
      if (
        !g.end || !g.reload || !g.field || !g.button || !g.card || !g.sidebar
      ) {
        fail(`${theme}: the right sidebar layout is not measurable`, g);
        return;
      }
      if (g.field.l - g.reload.r > 16) {
        fail(`${theme}: the address field is not next to the reload button`, g);
      }
      if (g.field.r > g.card.r + 1) {
        fail(`${theme}: the address field runs over the sidebar`, g);
      }
      if (g.button.cx < g.sidebar.l - 80 || g.button.l < g.field.r) {
        fail(
          `${theme}: the sidebar button is not at the right end, by the sidebar`,
          g,
        );
      }
    });
  }
}

/**
 * X1: a long address was cut to a few characters in the sidebar field
 * ("http://127.0.(") and in a 600 px window. In the sidebar the domain shows
 * whole, in the input's own box, never under a button (at rest, then with
 * the pointer over the field); in a 600 px window the field keeps room for
 * the host and the buttons that only show on hover take none at rest.
 */
export async function checkLongAddress(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    () =>
      new Response("<!doctype html><title>long</title><p>ok</p>", {
        headers: { "content-type": "text/html" },
      }),
  );
  const port = (server.addr as Deno.NetAddr).port;
  const url = `http://127.0.0.1:${port}/a/very/long/path/that/goes/on/and/on/` +
    `index.html?query=one&second=two&third=three`;
  const bad = (what: string, got: unknown) =>
    f.push(
      finding("long-address", what, JSON.stringify(got), "visible bug", FILE),
    );
  const MEASURE = `
    const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; };
    const label = document.getElementById("hune-urlbar-domain");
    const shown = (id) => { const e = document.getElementById(id); return e && e.getBoundingClientRect().width > 0 ? r(e) : null; };
    const host = label?.querySelector(".hune-urlbar-host");
    const path = label?.querySelector(".hune-urlbar-path");
    return { text: label?.textContent ?? null, label: r(label),
      host: host?.textContent ?? null, path: path?.textContent ?? null,
      hostRight: host ? Math.round(host.getBoundingClientRect().right) : null,
      labelCut: label ? label.scrollWidth > label.clientWidth + 1 : null,
      input: r(document.querySelector("#urlbar .urlbar-input-box")),
      copy: shown("hune-copy-button"), star: shown("star-button-box"),
      ext: shown("unified-extensions-button"),
      tools: shown("hune-site-tools-button"), win: innerWidth };
  `;
  type Seen = {
    text: string | null;
    label: { l: number; r: number; w: number } | null;
    host: string | null;
    path: string | null;
    hostRight: number | null;
    labelCut: boolean | null;
    input: { l: number; r: number; w: number } | null;
    copy: { l: number; r: number } | null;
    star: { l: number; r: number } | null;
    ext: { l: number; r: number } | null;
    tools: { l: number; r: number } | null;
    win: number;
  };
  try {
    await withHune(bin, {}, async ({ m }) => {
      const load = async (position: string) => {
        await m.executeScript(
          `Services.prefs.setStringPref("hune.urlbar.position", arguments[0]); return true;`,
          [position],
        );
        await sleep(1500);
        await m.executeScript(
          `gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
          [url],
        );
        await poll(
          () =>
            m.executeScript(
              `return gBrowser.selectedBrowser.currentURI.spec.startsWith("http://127.0.0.1");`,
            ),
          Boolean,
          20,
        );
        await sleep(1500);
      };
      const pointer = (x: number, y: number) =>
        m.send("WebDriver:PerformActions", {
          actions: [{
            type: "pointer",
            id: "mouse",
            parameters: { pointerType: "mouse" },
            actions: [{ type: "pointerMove", x, y, origin: "viewport" }],
          }],
        });

      await m.send("WebDriver:SetWindowRect", { width: 1135, height: 776 });
      await load("sidebar");
      await pointer(900, 400);
      await sleep(400);
      const rest = await m.executeScript(MEASURE) as Seen;
      d.sidebarRest = rest;
      if (
        !rest.host?.startsWith("127.0.0.1") ||
        !rest.path?.startsWith("/a/very/long") ||
        rest.text?.includes("?") || !rest.label || !rest.input
      ) {
        bad("the sidebar field does not show the domain and path label", rest);
      } else {
        if (
          Math.abs(rest.label.l - rest.input.l) > 1 ||
          Math.abs(rest.label.r - rest.input.r) > 1
        ) {
          bad("the domain label is not in the input's own box", rest);
        }
        if (rest.hostRight === null || rest.hostRight > rest.label.r + 1) {
          bad("the domain is cut in the sidebar field", rest);
        }
        for (const b of [rest.tools, rest.ext]) {
          if (b && rest.label.r > b.l + 1) {
            bad("the domain is under a button at rest", rest);
          }
        }
      }
      const at = await m.executeScript(`
        const b = document.getElementById("urlbar").getBoundingClientRect();
        return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };`) as {
        x: number;
        y: number;
      };
      await pointer(at.x, at.y);
      await sleep(500);
      const hover = await m.executeScript(MEASURE) as Seen;
      d.sidebarHover = hover;
      for (const b of [hover.tools, hover.ext]) {
        if (b && hover.label && hover.label.r > b.l + 1) {
          bad("the domain is under a button with the pointer over", hover);
        }
      }
      // #108: one site tools button; copy and the star are in its panel.
      if (!hover.tools) {
        bad("the site tools button is not in the sidebar field", hover);
      }
      await pointer(900, 400);

      await m.send("WebDriver:SetWindowRect", { width: 600, height: 700 });
      await load("top");
      await sleep(500);
      const narrow = await m.executeScript(MEASURE) as Seen;
      d.top600 = narrow;
      if (!narrow.input || narrow.input.w < 100) {
        bad("a 600 px window leaves under 100 px for the address", narrow);
      }
      if (!narrow.host?.startsWith("127.0.0.1") || narrow.text?.includes("?")) {
        bad(
          "the top bar's field does not show the domain and path at rest",
          narrow,
        );
      }
      if (narrow.copy || narrow.star) {
        bad("copy or the star takes room in the field", narrow);
      }
    });
  } finally {
    await server.shutdown();
  }
}
