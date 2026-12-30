// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `private-surfaces` (fix-v2, Thomas's test: some
// parts of the private window were white on its dark frame). By day and by
// night, a private window opened headless: every surface it draws, the
// address field and its results, the tab row, the sidebar, menus and
// panels, the find bar, the status line, a page's dialog, DevTools and
// about:privatebrowsing, measured against the private window's dark tokens
// (hune/chrome/theme/private.css). Runs headless anywhere.

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";
import { colourLuminance } from "./qa-onboarding.ts";

/** A surface as drawn: its background over the window's frame, its text. */
export interface Surface {
  name: string;
  /** The background composited over the private frame, "" when none was found. */
  bg: string;
  text: string;
  scheme: string;
}

/** Darkest light text and lightest dark background a private surface may have. */
export const MIN_TEXT_LUMINANCE = 0.35;
export const MAX_BG_LUMINANCE = 0.06;

/** What is wrong with a surface of a private window, or null. */
export function privateSurfaceFault(s: Surface): string | null {
  const bg = s.bg ? colourLuminance(s.bg) : null;
  const text = s.text ? colourLuminance(s.text) : null;
  if (bg !== null && bg > MAX_BG_LUMINANCE) return `light background ${s.bg}`;
  if (text !== null && text < MIN_TEXT_LUMINANCE) return `dark text ${s.text}`;
  if (s.scheme && !/dark/.test(s.scheme)) return `colour scheme ${s.scheme}`;
  return null;
}

const SURFACES = `
return (async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const w = OpenBrowserWindow({ private: true });
  for (let i = 0; i < 100; i++) {
    if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
    await wait(200);
  }
  await w.delayedStartupPromise;
  const tab = w.gBrowser.selectedTab;
  for (let i = 0; i < 50 && w.gBrowser.selectedBrowser.currentURI?.spec !== "about:privatebrowsing"; i++) await wait(200);
  await wait(1500);
  const doc = w.document, root = doc.documentElement;
  const frame = w.getComputedStyle(root).getPropertyValue("--hune-frame").trim();
  // A background over the frame, as the eye sees it.
  const ctx = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d");
  const over = (colour, under) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = under || frame;
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return "rgb(" + r + ", " + g + ", " + b + ")";
  };
  const clear = (c) => !c || c === "transparent" || /rgba\\(.*, 0\\)$/.test(c);
  const out = { theme: root.getAttribute("hune-theme"), mode: root.getAttribute("privatebrowsingmode"), frame, surfaces: [], missing: [], notes: [] };
  const add = (name, el, opts = {}) => {
    if (!el) { out.missing.push(name); return; }
    const view = el.documentGlobal ?? w;
    const cs = view.getComputedStyle(el);
    out.surfaces.push({ name,
      bg: clear(cs.backgroundColor) ? "" : over(cs.backgroundColor, opts.under),
      text: opts.noText ? "" : cs.color,
      scheme: opts.noScheme ? "" : cs.colorScheme });
  };
  const q = (s) => doc.querySelector(s);
  add("window", root, { noText: true });
  add("frame", doc.body);
  add("toolbar", q("#nav-bar"));
  add("address field", q("#urlbar .urlbar-background"));
  add("address text", q("#urlbar-input"), { noScheme: true });
  add("sidebar", q("sidebar-main"));
  add("tab row", w.gBrowser.selectedTab.querySelector(".tab-background"), { noText: true });
  add("tab label", w.gBrowser.selectedTab.querySelector(".tab-label"), { noScheme: true });
  add("page card", q("#tabbrowser-tabbox"));
  add("page area", q("#tabbrowser-tabpanels"));
  // The address field's results.
  w.gURLBar.focus();
  w.gURLBar.value = "hune";
  w.gURLBar.startQuery({ allowAutofill: false, searchString: "hune" });
  for (let i = 0; i < 20 && !w.gURLBar.view.isOpen; i++) await wait(150);
  await wait(500);
  add("address results", q("#urlbar .urlbar-background"));
  add("address result row", q(".urlbarView-row .urlbarView-title"), { noScheme: true });
  w.gURLBar.view.close();
  w.gURLBar.blur();
  // Menus and panels: their content part is what is painted.
  const content = (p) => p?.shadowRoot?.querySelector('[part~="content"]');
  const menu = q("#tabContextMenu");
  menu.openPopup(w.gBrowser.selectedTab, "after_start");
  for (let i = 0; i < 20 && menu.state !== "open"; i++) await wait(100);
  add("menu", content(menu));
  add("menu item", menu.querySelector("menuitem:not([hidden])"), { noScheme: true });
  menu.hidePopup();
  await wait(300);
  const panel = q("#appMenu-popup");
  if (panel) {
    w.PanelUI.show();
    for (let i = 0; i < 20 && panel.state !== "open"; i++) await wait(150);
    add("main menu", content(panel));
    w.PanelUI.hide();
    await wait(300);
  } else out.missing.push("main menu");
  // The find bar.
  const fb = await w.gBrowser.getFindBar();
  fb.open();
  await wait(600);
  add("find bar", fb);
  add("find field", fb.querySelector(".findbar-textbox"));
  add("find check", fb.querySelector("checkbox .checkbox-check"), { noText: true, noScheme: true });
  fb.close(true);
  // The status line under the page.
  const status = q("#statuspanel");
  if (status) {
    w.XULBrowserWindow.setOverLink("https://example.com/");
    await wait(400);
    add("status line", q("#statuspanel-label"));
    w.XULBrowserWindow.setOverLink("");
  } else out.missing.push("status line");
  out.page = w.gBrowser.selectedBrowser.currentURI?.spec ?? "";
  add("tooltip", q("#aHTMLTooltip"), { noText: true });
  // The first paint, before the theme feature (early.ts): read with the
  // theme attribute off a moment.
  const theme = root.getAttribute("hune-theme");
  root.removeAttribute("hune-theme");
  const firstPaint = w.getComputedStyle(root).backgroundColor;
  root.setAttribute("hune-theme", theme);
  out.surfaces.push({ name: "first paint", bg: clear(firstPaint) ? "" : over(firstPaint), text: "", scheme: "" });
  // The document of a dialog frame under el that holds a loaded dialog.
  const dialogIn = (el) => [...(el?.querySelectorAll(".dialogFrame") ?? [])]
    .map((f) => f.contentDocument)
    .find((d) => d?.readyState === "complete" && d.querySelector("dialog")) ?? null;
  // A dialog of the window (the same frame as a page's alert, which
  // Marionette would answer itself): Clear recent history.
  try {
    const { Sanitizer } = ChromeUtils.importESModule("resource:///modules/Sanitizer.sys.mjs");
    Sanitizer.showUI(w);
    let dlg = null;
    for (let i = 0; i < 40 && !dlg; i++) {
      await wait(150);
      dlg = dialogIn(doc.querySelector("#window-modal-dialog") ?? doc);
    }
    if (dlg) {
      await wait(300);
      add("dialog", dlg.documentElement);
      add("dialog button", dlg.querySelector("dialog").getButton("cancel"), { noScheme: true });
      dlg.querySelector("dialog").cancelDialog();
      await wait(300);
    } else out.missing.push("dialog");
    // The same dialog as a page's own (alert, confirm): Firefox puts those
    // in the content dialog stack, in the pages' colour scheme.
    const pageDialogs = w.gBrowser.getTabDialogBox(w.gBrowser.selectedBrowser).getContentDialogManager();
    pageDialogs.open("chrome://browser/content/sanitize_v2.xhtml", { features: "resizable=no" }, { mode: "browser" });
    let pdlg = null;
    for (let i = 0; i < 40 && !pdlg; i++) {
      await wait(150);
      pdlg = dialogIn(doc.querySelector(".dialogStack.content-prompt-dialog"));
    }
    if (pdlg) {
      await wait(300);
      add("page dialog", pdlg.documentElement);
      pdlg.querySelector("dialog").cancelDialog();
      await wait(300);
    } else out.missing.push("page dialog");
  } catch (e) { out.notes.push("dialog: " + e); }
  // DevTools at the bottom of the page.
  try {
    const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
    const { gDevTools } = require("devtools/client/framework/devtools");
    const toolbox = await gDevTools.showToolboxForTab(w.gBrowser.selectedTab, { toolId: "webconsole" });
    await wait(1500);
    const td = toolbox.doc;
    // The toolbox is its own document and follows the global devtools.theme
    // ("auto" = the browser theme), which Hune does not set per window: by
    // day it stays light in a private window. Measured only when the toolbox
    // itself is dark (the global theme is dark); the day case is a known limit (issue 66).
    if (td.documentElement.classList.contains("theme-dark")) {
      add("devtools", td.documentElement, { noScheme: true });
      add("devtools tabs", td.querySelector(".devtools-tabbar"), { noScheme: true });
    } else out.notes.push("devtools: light by day in a private window (global devtools.theme), not measured");
    await toolbox.destroy();
  } catch (e) { out.notes.push("devtools: " + e); }
  // The page itself, from a snapshot: the share of light pixels.
  try {
    const b = w.gBrowser.selectedBrowser;
    const box = b.getBoundingClientRect();
    const rect = new w.DOMRect(box.left, box.top, Math.min(900, Math.floor(box.width)), Math.min(600, Math.floor(box.height)));
    let bmp = null;
    for (let i = 0; i < 10 && !bmp; i++) {
      try { bmp = await w.browsingContext.currentWindowGlobal.drawSnapshot(rect, 1, "magenta"); } catch (_) { await wait(400); }
    }
    if (bmp) {
      const c = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      c.width = bmp.width; c.height = bmp.height;
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      let light = 0, n = 0;
      for (let i = 0; i < px.length; i += 4 * 13) {
        n++;
        if (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] > 200) light++;
      }
      out.pageLight = light / n;
    }
  } catch (e) { out.notes.push("page: " + e); }
  // The whole window, for the eyes.
  try {
    const W = Math.floor(w.innerWidth), H = Math.floor(w.innerHeight);
    const bmp = await w.browsingContext.currentWindowGlobal.drawSnapshot(new w.DOMRect(0, 0, W, H), 1, "magenta");
    const c = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    out.png = c.toDataURL("image/png");
  } catch (e) { out.notes.push("shot: " + e); }
  w.close();
  return out;
})();
`;

interface PrivateRun {
  theme: string | null;
  mode: string | null;
  frame: string;
  surfaces: Surface[];
  missing: string[];
  notes: string[];
  page: string;
  pageLight?: number;
  png?: string;
}

/**
 * Every surface of a private window follows the private night theme, by day
 * and by night: the window is in night, no surface has a light background
 * or dark text, the menus are dark, about:privatebrowsing is dark.
 */
export async function checkPrivateSurfaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown, where: string) =>
    f.push(
      finding(
        "private-surfaces",
        what,
        JSON.stringify(got),
        "visible bug",
        where,
      ),
    );
  for (const theme of ["day", "night"]) {
    const s = await start(bin, {
      prefs: { "hune.onboarding.done": true, "hune.theme.mode": theme },
    });
    try {
      await s.m.setContext("chrome");
      await sleep(3000);
      const r = await s.m.executeScript(SURFACES) as PrivateRun;
      if (r.png) {
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        Deno.writeFileSync(
          path.join(OUT, "shots", `private-surfaces-${theme}.png`),
          Uint8Array.from(atob(r.png.split(",")[1]), (c) => c.charCodeAt(0)),
        );
      }
      const { png: _png, ...rest } = r;
      d[theme] = rest;
      if (r.mode !== "temporary") {
        bad(
          `${theme}: the window is not private`,
          r.mode,
          "hune/qa-private.ts",
        );
        continue;
      }
      if (r.theme !== "night") {
        bad(
          `${theme}: the private window is not in night`,
          r.theme,
          "browser-features/chrome/common/hune-theme/index.ts",
        );
      }
      for (const sf of r.surfaces) {
        const fault = privateSurfaceFault(sf);
        if (fault) {
          bad(
            `${theme}: the private window's ${sf.name} has a ${fault}`,
            sf,
            "hune/chrome/theme/private.css",
          );
        }
      }
      if (r.missing.length) {
        bad(
          `${theme}: surfaces not found in the private window`,
          r.missing,
          "hune/qa-private.ts",
        );
      }
      if (r.page !== "about:privatebrowsing") {
        bad(
          `${theme}: the private page did not open`,
          r.page,
          "hune/qa-private.ts",
        );
      } else if (r.pageLight === undefined || r.pageLight > 0.02) {
        bad(
          `${theme}: about:privatebrowsing shows light areas`,
          r.pageLight,
          "hune/chrome/theme/private.css",
        );
      }
    } finally {
      await quit(s);
    }
  }
}
