// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: four small fixes of 1.0.4 (#101, #190, #123,
// #201), each with a check that fails without its fix.
//   translate-page     "Translate page" is in the main menu and in the page's
//                      right-click menu, hidden and shown as Firefox's own
//                      command (cmd_translate) says (#101).
//   launcher-links     Ctrl+T shows the recent and frequent links ten times
//                      out of ten, and the open panel has one shadow, the
//                      same on both halves of its surface (#190).
//   extensions-icons   a pinned extension's button shows the icon square and
//                      whole: no rounding, the corner pixels are the icon's
//                      own (#123).
//   private-extensions an extension allowed in private windows is listed in a
//                      private window, one that is not allowed is not (#201).

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  poll,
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

async function chrome<T>(
  m: M,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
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

const HTML = { "content-type": "text/html" };

// ------------------------------------------------------------ translate-page

/** What the main menu shows for Translate page, with the command forced. */
const MENU_STATE = `
  const [hidden] = arguments;
  return (async () => {
    const cmd = document.getElementById("cmd_translate");
    cmd.hidden = hidden;
    cmd.removeAttribute("disabled");
    PanelUI.show();
    const panel = document.getElementById("appMenu-popup");
    for (let i = 0; i < 40 && panel.state !== "open"; i++) await new Promise((r) => setTimeout(r, 150));
    await new Promise((r) => setTimeout(r, 400));
    const shown = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const el = document.getElementById("hune-appmenu-translate");
    const out = { exists: !!el, shown: shown(el), label: el?.getAttribute("label") ?? "",
      order: [...document.querySelectorAll("#appMenu-mainView .panel-subview-body > toolbarbutton")].filter(shown).map((e) => e.id) };
    PanelUI.hide();
    await new Promise((r) => setTimeout(r, 400));
    return out;
  })();`;

// Firefox 161 dropped windowUtils.sendMouseEvent: the window's own synthesizer.
const PAGE_MENU_STATE = `
  const [x, y, hidden] = arguments;
  return (async () => {
    const cmd = document.getElementById("cmd_translate");
    cmd.hidden = hidden;
    cmd.removeAttribute("disabled");
    const b = gBrowser.selectedBrowser.getBoundingClientRect();
    window.synthesizeMouseEvent("contextmenu", b.left + x, b.top + y,
      { button: 2, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
    const menu = document.getElementById("contentAreaContextMenu");
    for (let i = 0; i < 30 && menu.state !== "open"; i++) await new Promise((r) => setTimeout(r, 150));
    await new Promise((r) => setTimeout(r, 300));
    const el = document.getElementById("hune-context-translate-page");
    const r = el?.getBoundingClientRect();
    const out = { state: menu.state, exists: !!el, shown: !!el && !el.hidden && r.width > 0 && r.height > 0,
      label: el?.getAttribute("label") ?? "", next: el?.nextElementSibling?.id ?? "" };
    menu.hidePopup();
    await new Promise((r) => setTimeout(r, 300));
    return out;
  })();`;

interface MenuState {
  exists: boolean;
  shown: boolean;
  label: string;
  order?: string[];
  state?: string;
  next?: string;
}

export async function checkTranslatePage(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const site = serve(() =>
    new Response(
      `<!doctype html><html lang="fr"><title>Bonjour</title><body style="margin:0;height:1200px;font:20px sans-serif"><p>Bonjour le monde, ceci est une page.</p></body></html>`,
      { headers: HTML },
    )
  );
  const bad = (what: string, got: unknown, where: string) =>
    f.push(
      finding(
        "translate-page",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        where,
      ),
    );
  try {
    await withHune(bin, {}, async (m) => {
      await openTab(m, `${site.origin}/`);
      await sleep(2500);
      const appMenu = "browser-features/chrome/common/hune-theme/appmenu.ts";
      const pageMenu = "browser-features/chrome/common/hune-menus/index.ts";

      const on = await chrome<MenuState>(m, MENU_STATE, [false]);
      const off = await chrome<MenuState>(m, MENU_STATE, [true]);
      d.menu = { on, off };
      if (!on.exists || !on.shown) {
        bad(
          "#101: the main menu has no visible Translate page entry",
          on,
          appMenu,
        );
      } else {
        if (on.label !== "Translate page") {
          bad("the main menu entry is not named Translate page", on, appMenu);
        }
        const order = on.order ?? [];
        const at = order.indexOf("hune-appmenu-translate");
        if (
          order[at - 1] !== "appMenu-print-button2" ||
          order[at + 1] !== "appMenu-more-button2"
        ) {
          bad("the entry is not between Print and More tools", order, appMenu);
        }
      }
      if (off.shown) {
        bad(
          "the main menu shows Translate page where Firefox hides the command",
          off,
          appMenu,
        );
      }

      const pageOn = await chrome<MenuState>(m, PAGE_MENU_STATE, [
        400,
        300,
        false,
      ]);
      const pageOff = await chrome<MenuState>(m, PAGE_MENU_STATE, [
        400,
        300,
        true,
      ]);
      d.pageMenu = { pageOn, pageOff };
      if (pageOn.state !== "open") {
        bad("harness: the page's menu did not open", pageOn, pageMenu);
      } else if (!pageOn.exists || !pageOn.shown) {
        bad(
          "#101: the page's right-click menu has no Translate page entry",
          pageOn,
          pageMenu,
        );
      } else if (pageOn.next !== "context-translate-selection") {
        bad(
          "Translate page is not above Translate selection",
          pageOn,
          pageMenu,
        );
      }
      if (pageOff.state === "open" && pageOff.shown) {
        bad(
          "the page's menu shows Translate page where Firefox hides the command",
          pageOff,
          pageMenu,
        );
      }
    });
  } finally {
    await site.close();
  }
}

// ------------------------------------------------------------- launcher-links

const SEED = `
  const [origins] = arguments;
  return (async () => {
    for (const [i, url] of origins.entries()) {
      await PlacesUtils.history.insert({ url, title: "Seed " + i,
        visits: Array.from({ length: 8 }, (_, k) => ({ date: new Date(Date.now() - (k + 1) * 3600e3),
          transition: PlacesUtils.history.TRANSITIONS.TYPED })) });
    }
    return true;
  })();`;

const KEY = `
  const [key, code, vk, ctrl] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const ctl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
  const k = new KeyboardEvent("", { key, code, keyCode: vk });
  if (ctrl) tip.keydown(ctl);
  tip.keydown(k); tip.keyup(k);
  if (ctrl) tip.keyup(ctl);
  return true;`;

const LAUNCHER_READ = `
  const root = document.documentElement;
  if (!root.hasAttribute("hune-launcher")) return null;
  const v = gURLBar.view;
  const rows = v.panel ? [...v.panel.querySelectorAll(".urlbarView-row")].filter((r) => {
    const b = r.getBoundingClientRect(); return b.width > 0 && b.height > 0; }) : [];
  return { open: !!v.isOpen, rows: rows.length };`;

const SHADOWS = `
  const read = (e) => e ? getComputedStyle(e).boxShadow : null;
  const u = document.getElementById("urlbar");
  return { field: read(u.querySelector(":scope > .urlbar-background")),
    results: read(u.querySelector(".urlbarView-background")),
    open: u.hasAttribute("open"), popover: u.hasAttribute("popover-open") };`;

/** The layers of a computed box-shadow: [blur, offsetY, spread] each. */
export function shadowLayers(
  value: string | null,
): { blur: number; y: number; spread: number }[] {
  if (!value || value === "none") return [];
  const layers: { blur: number; y: number; spread: number }[] = [];
  const re =
    /rgba?\([^)]*\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:\s+(-?[\d.]+)px)?/g;
  for (const m of value.matchAll(re)) {
    layers.push({
      y: Number(m[2]),
      blur: Number(m[3]),
      spread: Number(m[4] ?? 0),
    });
  }
  return layers;
}

/** Firefox clips the results' surface and its shadow this far past the view. */
export const SHADOW_CLIP_MARGIN = 32;

/** What is wrong with the launcher's two shadows, or null. */
export function launcherShadowFault(
  field: string | null,
  results: string | null,
): string | null {
  const a = shadowLayers(field);
  const b = shadowLayers(results);
  if (a.length !== 1 || b.length !== 1) {
    return `one shadow on each half expected, got ${a.length} on the field and ${b.length} on the results`;
  }
  if (field !== results) {
    return "the two halves of the surface do not carry the same shadow";
  }
  const reach = b[0].y + b[0].blur + b[0].spread;
  if (reach > SHADOW_CLIP_MARGIN) {
    return `the shadow reaches ${reach} px under the results, past the ${SHADOW_CLIP_MARGIN} px Firefox clips at`;
  }
  return null;
}

export async function checkLauncherLinks(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown, where: string) =>
    f.push(
      finding(
        "launcher-links",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        where,
      ),
    );
  const site = serve(() =>
    new Response(
      `<!doctype html><title>Page</title><body style="margin:0;height:1200px"><p>page</p>`,
      { headers: HTML },
    )
  );
  try {
    await withHune(bin, {}, async (m) => {
      await openTab(m, `${site.origin}/first`);
      await m.setContext("chrome");
      await sleep(2500);
      await chrome(m, SEED, [
        [
          "https://alpha.hune.test/",
          "https://bravo.hune.test/",
          "https://charlie.hune.test/",
          "https://delta.hune.test/",
        ],
      ]);
      await sleep(1000);
      const runs: unknown[] = [];
      let missing = 0;
      let shadowFault: string | null = null;
      for (let i = 0; i < 10; i++) {
        if (i === 4) {
          // A second window opens and stays for two runs: its launcher
          // (never opened, so no links of its own) must not take this
          // window's links. Before the shared list, the last window to start
          // replaced the list every window reads, so these runs were empty.
          await chrome(
            m,
            `return (async () => {
               const w = OpenBrowserWindow();
               for (let n = 0; n < 100; n++) {
                 if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
                 await new Promise((r) => setTimeout(r, 200));
               }
               await w.delayedStartupPromise;
               await new Promise((r) => setTimeout(r, 1500));
               window.huneQaSecondWindow = w;
               return true;
             })();`,
          );
        }
        if (i === 6) {
          // The second window goes: the links stay for this one.
          await chrome(
            m,
            `return (async () => {
               window.huneQaSecondWindow?.close();
               delete window.huneQaSecondWindow;
               await new Promise((r) => setTimeout(r, 1500));
               return true;
             })();`,
          );
        }
        await chrome(m, `gBrowser.selectedBrowser.focus(); return true;`);
        // Every other time the last click was in the field: Firefox opened
        // its results only then.
        if (i % 2 === 1) {
          await chrome(
            m,
            `gURLBar.focus(); gURLBar.focusedViaMousedown = true; gBrowser.selectedBrowser.focus(); gURLBar.focusedViaMousedown = false; return true;`,
          );
        }
        await chrome(m, KEY, ["t", "KeyT", 84, true]);
        const read = await poll(
          () =>
            chrome<{ open: boolean; rows: number } | null>(m, LAUNCHER_READ),
          (v) => !!v && v.open && v.rows > 0,
          6,
        );
        runs.push({ ...read, secondWindow: i === 4 || i === 5 });
        if (!read || !read.open || read.rows < 1) missing++;
        else if (i === 0) {
          const shadows = await chrome<
            { field: string | null; results: string | null }
          >(m, SHADOWS);
          d.shadows = shadows;
          shadowFault = launcherShadowFault(shadows.field, shadows.results);
        }
        await chrome(m, KEY, ["Escape", "Escape", 27, false]);
        await sleep(500);
      }
      d.runs = runs;
      if (missing > 0) {
        bad(
          `#190: Ctrl+T showed no links ${missing} times out of 10`,
          runs,
          "browser-features/chrome/common/hune-launcher/index.ts",
        );
      }
      if (shadowFault) {
        bad(
          `#190: the launcher's panel has ${shadowFault}`,
          d.shadows,
          "hune/chrome/theme/misc.css",
        );
      }
    });
  } finally {
    await site.close();
  }
}

// ------------------------------------------------------------- extensions

const ICON_RED = [220, 0, 0];

function extensionDir(name: string, id: string, area?: string): string {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-ext-" });
  Deno.writeTextFileSync(
    path.join(dir, "icon.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="rgb(${
      ICON_RED.join(",")
    })"/></svg>`,
  );
  Deno.writeTextFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({
      manifest_version: 2,
      name,
      version: "1.0",
      browser_specific_settings: { gecko: { id } },
      browser_action: {
        default_title: name,
        default_icon: "icon.svg",
        ...(area ? { default_area: area } : {}),
      },
    }),
  );
  return dir;
}

const INSTALL = `
  const [dir, id, allowPrivate, pin] = arguments;
  return (async () => {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
    const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
    const { CustomizableUI } = ChromeUtils.importESModule("moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs");
    const addon = await AddonManager.installTemporaryAddon(new FileUtils.File(dir));
    if (allowPrivate) {
      await ExtensionPermissions.add(addon.id, { permissions: ["internal:privateBrowsingAllowed"], origins: [] });
      await addon.reload();
    }
    const widget = addon.id.replace(/[^a-z0-9_-]/gi, "_").toLowerCase() + "-browser-action";
    let placement = null;
    for (let i = 0; i < 60; i++) {
      placement = CustomizableUI.getPlacementOfWidget(widget);
      if (placement && placement.area !== "nav-bar") break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (pin) CustomizableUI.addWidgetToArea(widget, "nav-bar");
    await new Promise((r) => setTimeout(r, 1500));
    return { id: addon.id, widget, placed: CustomizableUI.getPlacementOfWidget(widget)?.area ?? null };
  })();`;

const ICON_READ = `
  const [widget] = arguments;
  return (async () => {
    const btn = document.getElementById(widget);
    if (!btn) return { found: false };
    const icon = btn.querySelector(".toolbarbutton-icon");
    const cs = getComputedStyle(icon);
    const r = icon.getBoundingClientRect();
    const out = { found: true, width: r.width, height: r.height, radius: cs.borderTopLeftRadius,
      clip: cs.clipPath, corners: null };
    try {
      const dpr = window.devicePixelRatio;
      const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
      c.width = w; c.height = h;
      const x = c.getContext("2d");
      x.drawWindow(window, r.left, r.top, r.width, r.height, "rgb(255,255,255)");
      const px = (a, b) => [...x.getImageData(a, b, 1, 1).data].slice(0, 3);
      out.corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
    } catch (e) { out.cornersError = String(e); }
    return out;
  })();`;

export async function checkExtensionIcons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const id = "qa-icons@hune.test";
  const dir = extensionDir("Hune QA icons", id);
  try {
    await withHune(bin, {}, async (m) => {
      const placed = await chrome<{ widget: string; placed: string | null }>(
        m,
        INSTALL,
        [dir, id, false, true],
      );
      d.placed = placed;
      const read = await chrome<{
        found: boolean;
        width: number;
        height: number;
        radius: string;
        clip: string;
        corners: number[][] | null;
        cornersError?: string;
      }>(m, ICON_READ, [placed.widget]);
      d.icon = read;
      const bad = (what: string) =>
        f.push(
          finding(
            "extensions-icons",
            what,
            JSON.stringify(read),
            "visible bug",
            "hune/chrome/theme/topbar.css",
          ),
        );
      if (!read.found) {
        bad("harness: the pinned extension's button is not in the top bar");
        return;
      }
      if (parseFloat(read.radius) > 0 || (read.clip && read.clip !== "none")) {
        bad(
          `#123: the extension's icon is rounded or clipped (radius ${read.radius}, clip ${read.clip})`,
        );
      }
      if (read.corners) {
        const cut = read.corners.filter((c) =>
          Math.abs(c[0] - ICON_RED[0]) > 40 || c[1] > 60 || c[2] > 60
        );
        if (cut.length) {
          bad(
            `#123: ${cut.length} of the icon's four corner pixels are not the icon's own`,
          );
        }
      }
    });
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
}

// ------------------------------------------------------------- private-extensions

const PRIVATE_READ = `
  const [widgets] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const w = OpenBrowserWindow({ private: true });
    for (let i = 0; i < 100; i++) {
      if (w.gBrowser && w.document.readyState === "complete" && w.delayedStartupPromise) break;
      await wait(200);
    }
    await w.delayedStartupPromise;
    await wait(2500);
    const out = { private: w.document.documentElement.getAttribute("privatebrowsingmode") ?? "", items: {}, button: null };
    const btn = w.document.getElementById("unified-extensions-button");
    out.button = btn ? { hidden: btn.hidden, w: btn.getBoundingClientRect().width } : null;
    const shown = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    for (const id of Object.keys(widgets)) {
      out.items[id] = { toolbar: shown(w.document.getElementById(widgets[id])), panel: false };
    }
    try {
      await w.gUnifiedExtensions.togglePanel();
      for (let i = 0; i < 30 && w.gUnifiedExtensions.panel.state !== "open"; i++) await wait(150);
      await wait(600);
      for (const id of Object.keys(widgets)) {
        out.items[id].panel = shown(w.document.getElementById(widgets[id]));
      }
      out.panelState = w.gUnifiedExtensions.panel.state;
      w.gUnifiedExtensions.panel.hidePopup();
    } catch (e) { out.panelError = String(e); }
    w.close();
    return out;
  })();`;

export async function checkPrivateExtensions(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const allowed = "qa-private-yes@hune.test";
  const denied = "qa-private-no@hune.test";
  const dirs = [
    extensionDir("Hune QA private allowed", allowed),
    extensionDir("Hune QA private denied", denied),
  ];
  try {
    await withHune(bin, {}, async (m) => {
      const a = await chrome<{ widget: string }>(
        m,
        INSTALL,
        [dirs[0], allowed, true, false],
      );
      const b = await chrome<{ widget: string }>(
        m,
        INSTALL,
        [dirs[1], denied, false, false],
      );
      d.installed = { a, b };
      const read = await chrome<{
        private: string;
        items: Record<string, { toolbar: boolean; panel: boolean }>;
        button: { hidden: boolean; w: number } | null;
      }>(m, PRIVATE_READ, [{ [allowed]: a.widget, [denied]: b.widget }]);
      d.privateWindow = read;
      const bad = (what: string) =>
        f.push(
          finding(
            "private-extensions",
            what,
            JSON.stringify(read),
            "visible bug",
            "browser-features/chrome/common/hune-theme/layout.ts",
          ),
        );
      if (read.private !== "temporary") {
        bad("harness: the window opened is not a private window");
        return;
      }
      const yes = read.items[allowed];
      const no = read.items[denied];
      if (!yes?.toolbar && !yes?.panel) {
        bad(
          "#201: an extension allowed in private windows is not listed in a private window",
        );
      }
      if (no?.toolbar || no?.panel) {
        bad("an extension not allowed in private windows is listed in one");
      }
    });
  } finally {
    for (const dir of dirs) Deno.removeSync(dir, { recursive: true });
  }
}
