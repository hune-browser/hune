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
  type Finding,
  finding,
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
          const head = document.getElementById("hune-sidebar-head");
          if (!u || !head) return null;
          const a = u.getBoundingClientRect(), h = head.getBoundingClientRect();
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
      side.urlRight > side.headRight - 4 || side.urlLeft < side.headLeft
    ) {
      f.push(finding(
        "urlbar-focus",
        "in the sidebar the field's background runs past the sidebar's content",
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
  });
}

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
    await new Promise((r) => setTimeout(r, 4000));
    const cs = w.getComputedStyle(root);
    const icon = doc.querySelector(".private-browsing-indicator-icon");
    const info = {
      mode: root.getAttribute("privatebrowsingmode"),
      frame: cs.getPropertyValue("--hune-frame").trim(),
      bodyImage: w.getComputedStyle(doc.body).backgroundImage,
      sidebarImage: w.getComputedStyle(doc.querySelector("sidebar-main")).backgroundImage,
      icon: icon ? w.getComputedStyle(icon).listStyleImage : "",
      url: w.gBrowser.selectedBrowser.currentURI.spec,
    };
    const b = w.gBrowser.selectedBrowser;
    const bmp = await b.drawSnapshot(0, 0, 900, 600, 1, "white");
    const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = 900; canvas.height = 600;
    const g = canvas.getContext("2d");
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, 900, 600).data;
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
      bad("the private page did not open", r.url);
    }
  });
}

/** CA-54: Ctrl+wheel and the zoom commands show a pill with the level and a reset, gone after 1.5 s. */
export async function checkZoomPill(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    await m.executeScript(
      `gBrowser.selectedTab = gBrowser.addTrustedTab("data:text/html,<body style='height:3000px'><p>zoom</p>"); return true;`,
    );
    await sleep(3500);
    const state = `
      const p = document.getElementById("hune-zoom-level");
      return p ? { hidden: p.hidden, text: p.querySelector("span")?.textContent ?? "", zoom: ZoomManager.zoom } : null;`;
    const wheel = `
      const b = gBrowser.selectedBrowser.getBoundingClientRect();
      window.windowUtils.sendWheelEvent(b.left + 200, b.top + 200, 0, -100, 0,
        WheelEvent.DOM_DELTA_PIXEL, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, -1, 0);
      return true;`;
    await m.executeScript(wheel);
    let seen = await poll(
      () => m.executeScript(state),
      (v) => !!v && !v.hidden,
      5,
    );
    d.afterWheel = seen;
    if (!seen || seen.hidden || !/^\d+ %$/.test(seen.text)) {
      // The wheel may not reach the page on a machine with no real pointer:
      // the command path (Ctrl +) must still show the pill.
      await m.executeScript("FullZoom.enlarge(); return true;");
      seen = await poll(
        () => m.executeScript(state),
        (v) => !!v && !v.hidden,
        5,
      );
      d.afterCommand = seen;
    }
    if (!seen || seen.hidden || !/^\d+ %$/.test(seen.text)) {
      f.push(
        finding(
          "zoom-pill",
          "no zoom level shown after a zoom change",
          JSON.stringify(seen),
          "visible bug",
          "browser-features/chrome/common/hune-zoom/index.ts",
        ),
      );
      return;
    }
    await sleep(2400);
    const gone = await m.executeScript(state) as { hidden: boolean } | null;
    d.afterWait = gone;
    if (!gone?.hidden) {
      f.push(
        finding(
          "zoom-pill",
          "the zoom level stays after 1.5 s",
          JSON.stringify(gone),
          "visible bug",
          "browser-features/chrome/common/hune-zoom/index.ts",
        ),
      );
    }
    await m.executeScript("FullZoom.enlarge(); return true;");
    await poll(() => m.executeScript(state), (v) => !!v && !v.hidden, 5);
    await m.executeScript(
      `document.querySelector("#hune-zoom-level button").click(); return true;`,
    );
    await sleep(800);
    const reset = await m.executeScript(state) as { zoom: number } | null;
    d.afterReset = reset;
    if (reset?.zoom !== 1) {
      f.push(
        finding(
          "zoom-pill",
          "the reset button does not return to 100 %",
          JSON.stringify(reset),
          "visible bug",
          "browser-features/chrome/common/hune-zoom/index.ts",
        ),
      );
    }
  });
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

/** CA-57: top-bar controls sit 8 px or more from the window's left edge and 6 px or more from its top (their boxes are 32 px centred in 44; the 16 px glyph is 14 px away). */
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
      if (it.top < 6 && it.what !== "urlbar-container") {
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
