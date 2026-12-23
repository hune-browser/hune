// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the site tools button and its panel (#108).
//   site-tools   one button at the right end of the address field, no copy,
//                star or extensions button in it; its panel: four quick
//                actions (the link copied with "Copied" on its tile, the
//                screenshot and the eyedropper started once the panel is
//                closed, the bookmark editor hung on the button and the tile
//                filled once saved), a test extension in the grid with its
//                badge that opens its popup from there, pinned and unpinned
//                from its menu; "This site" folded at every opening, listing
//                the permission the site holds and not one it never asked
//                for, hidden on about: pages; keyboard (Enter, arrows,
//                Escape back to the button); day, night, the address in the
//                sidebar and compact mode. Shots on the CI runner.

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
import { serve } from "./qa-onboarding.ts";
import { activate, screenPng } from "./qa-rc14.ts";
import { realPointer } from "./qa-sidebar.ts";

type M = Session["m"];

const FILE = "browser-features/chrome/common/hune-tools/index.ts";
const EXT_ID = "qa-tools@hune.test";
const WIDGET = "qa-tools_hune_test-browser-action";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "ui.key.menuAccessKeyFocuses": false,
};

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** A test extension: an icon of its own, a popup, a badge "7". */
function writeExtension(dir: string): void {
  Deno.writeTextFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({
      manifest_version: 2,
      name: "Hune QA tools",
      version: "1.0",
      browser_specific_settings: { gecko: { id: EXT_ID } },
      background: { scripts: ["bg.js"] },
      browser_action: {
        default_title: "QA tools",
        default_popup: "popup.html",
        default_icon: "icon.svg",
      },
    }),
  );
  Deno.writeTextFileSync(
    path.join(dir, "bg.js"),
    `browser.browserAction.setBadgeText({ text: "7" });`,
  );
  Deno.writeTextFileSync(
    path.join(dir, "popup.html"),
    `<!doctype html><meta charset="utf-8"><body style="width:120px;height:60px">QA</body>`,
  );
  Deno.writeTextFileSync(
    path.join(dir, "icon.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#C81E1E"/></svg>`,
  );
}

const INSTALL = `
  return (async () => {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
    await AddonManager.installTemporaryAddon(new FileUtils.File(arguments[0]));
    for (let i = 0; i < 50; i++) {
      const p = WebExtensionPolicy.getByID(arguments[1]);
      if (p && gUnifiedExtensions.browserActionFor(p)) return true;
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  })();`;

/** What the address field shows at its right end. */
const BAR = `
  const w = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return Math.round(b.width); };
  const urlbar = document.getElementById("urlbar");
  const shown = [...urlbar.querySelectorAll(".urlbar-page-action, toolbarbutton")]
    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden"; })
    .map((e) => e.id);
  return { tools: w("hune-site-tools-button"), star: w("star-button-box"),
    copy: w("hune-copy-button"), ext: w("unified-extensions-button"),
    perms: (w("permissions-granted-icon") ?? 0) + (w("blocked-permissions-container") ?? 0), shown };`;

/** The panel, as drawn. */
const PANEL = `
  const p = document.getElementById("hune-site-tools-panel");
  if (!p) return { state: "missing" };
  const q = (s) => p.querySelector(s);
  const site = q(".hune-tools-site");
  const body = q(".hune-tools-site-body");
  const r = p.getOuterScreenRect();
  return {
    state: p.state,
    narrow: p.hasAttribute("narrow"),
    width: Math.round(q(".hune-tools-body").getBoundingClientRect().width),
    tiles: [...p.querySelectorAll(".hune-tools-tile")].map((t) => t.dataset.tile),
    exts: [...p.querySelectorAll(".hune-tools-ext[data-extension-id]")].map((e) => ({
      id: e.dataset.extensionId,
      badge: e.querySelector(".hune-tools-badge")?.textContent ?? null,
      icon: getComputedStyle(e.querySelector(".hune-tools-ext-icon")).backgroundImage.slice(0, 40),
    })),
    add: !!q(".hune-tools-head-add:not([hidden])"),
    buttonSaved: document.getElementById("hune-site-tools-button")?.hasAttribute("saved") ?? null,
    zoom: q(".hune-tools-zoom-level")?.textContent ?? null,
    off: [...p.querySelectorAll(".hune-tools-tile:disabled")].map((t) => t.dataset.tile),
    cut: [...p.querySelectorAll(".hune-tools-tile > span:last-child")].filter((e) => getComputedStyle(e).display !== "none" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    menu: [...document.getElementById("hune-site-tools-more").children].filter((c) => !c.hidden).map((c) => c.localName === "menuseparator" ? "|" : (c.classList.contains("hune-tools-danger") ? "!" : "") + c.className.split(" ")[1]),
    siteShown: !!site && !site.hidden,
    expanded: site?.getAttribute("aria-expanded") ?? null,
    bodyHidden: !!body?.hidden,
    perms: [...p.querySelectorAll(".hune-tools-perm")].map((e) => e.dataset.permission),
    rows: [...p.querySelectorAll(".hune-tools-row")].map((e) => e.className.replace("hune-tools-row ", "")),
    saved: q('.hune-tools-tile[data-tile="bookmark"]')?.hasAttribute("saved") ?? null,
    focus: document.activeElement?.closest?.("#hune-site-tools-panel") ? (document.activeElement.dataset?.tile ?? document.activeElement.className) : (document.activeElement?.id ?? null),
    screen: { x: r.x, y: r.y, w: r.width, h: r.height, dpr: devicePixelRatio },
    suggestions: !!document.getElementById("urlbar").view?.isOpen,
  };`;

/**
 * The ink of the button's icon in each quarter (its four squares), and the
 * mean colour of the top left and bottom right ones (#368).
 */
const SQUARES = `
  return (async () => {
    const icon = document.querySelector("#hune-site-tools-button > .urlbar-icon");
    const r = icon.getBoundingClientRect();
    const shot = await window.browsingContext.currentWindowGlobal.drawSnapshot(
      new DOMRect(r.x, r.y, r.width, r.height), 32 / r.width, "rgb(255,0,255)");
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = c.height = 32;
    const x = c.getContext("2d");
    x.drawImage(shot, 0, 0);
    const d = x.getImageData(0, 0, 32, 32).data;
    const ink = [0, 0, 0, 0];
    const sum = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let j = 0; j < 32; j++) {
      for (let i = 0; i < 32; i++) {
        const k = (j * 32 + i) * 4;
        if (Math.abs(d[k] - d[0]) + Math.abs(d[k + 1] - d[1]) + Math.abs(d[k + 2] - d[2]) < 30) continue;
        const q = (j < 16 ? 0 : 2) + (i < 16 ? 0 : 1);
        ink[q]++;
        for (let n = 0; n < 3; n++) sum[q][n] += d[k + n];
      }
    }
    const mean = (q) => sum[q].map((v) => Math.round(v / (ink[q] || 1)));
    return { ink, outline: mean(0), filled: mean(3) };
  })();`;

/**
 * On a bookmarked page the whole icon shows: four squares, the fourth in
 * another colour, at rest, hovered and open (#368).
 */
async function savedIcon(
  m: M,
  tag: string,
  d: Record<string, unknown>,
  bad: (what: string, got: unknown) => void,
): Promise<void> {
  const button = `document.getElementById("hune-site-tools-button")`;
  const saved = (on: boolean) =>
    poll(
      () => chrome<boolean>(m, `return ${button}.hasAttribute("saved");`),
      (v) => v === on,
      10,
    );
  await chrome(
    m,
    `return PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.unfiledGuid, url: gBrowser.currentURI.spec, title: "QA" }).then(() => true);`,
  );
  await saved(true);
  const states: [string, string][] = [
    ["rest", ""],
    ["hover", `InspectorUtils.addPseudoClassLock(${button}, ":hover");`],
    ["open", `${button}.setAttribute("open", "true");`],
  ];
  for (const [state, set] of states) {
    await chrome(m, `${set} return true;`);
    await sleep(500);
    const got = await chrome<
      { ink: number[]; outline: number[]; filled: number[] }
    >(m, SQUARES);
    d[`${tag} saved icon ${state}`] = got;
    if (got.ink.some((n) => n < 30)) {
      bad(`${tag}, ${state}: the saved page's icon is not whole`, got);
    } else if (
      got.outline.reduce((s, v, n) => s + Math.abs(v - got.filled[n]), 0) < 40
    ) {
      bad(`${tag}, ${state}: the saved page's square is not tinted`, got);
    }
    await chrome(
      m,
      `InspectorUtils.clearPseudoClassLocks(${button}); ${button}.removeAttribute("open"); return true;`,
    );
  }
  await chrome(
    m,
    `return PlacesUtils.bookmarks.fetch({ url: gBrowser.currentURI.spec }).then((b) => PlacesUtils.bookmarks.remove(b.guid)).then(() => true);`,
  );
  await saved(false);
}

const OPEN = `
  const b = document.getElementById("hune-site-tools-button");
  b.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true }));
  return true;`;

const CLOSE = `
  const p = document.getElementById("hune-site-tools-panel");
  if (p.state !== "closed") p.hidePopup();
  return true;`;

type Panel = {
  state: string;
  narrow: boolean;
  width: number;
  tiles: string[];
  exts: { id: string; badge: string | null; icon: string }[];
  add: boolean;
  buttonSaved: boolean | null;
  zoom: string | null;
  off: string[];
  cut: string[];
  menu: string[];
  siteShown: boolean;
  expanded: string | null;
  bodyHidden: boolean;
  perms: string[];
  rows: string[];
  saved: boolean | null;
  focus: string | null;
  screen: { x: number; y: number; w: number; h: number; dpr: number };
  suggestions: boolean;
};

async function openPanel(m: M): Promise<Panel> {
  await chrome(m, OPEN);
  return await poll(
    () => chrome<Panel>(m, PANEL),
    (v) => v.state === "open",
    10,
  );
}

async function closePanel(m: M): Promise<void> {
  await chrome(m, CLOSE);
  await poll(
    () => chrome<Panel>(m, PANEL),
    (v) => v.state === "closed",
    10,
  );
}

async function screenShot(
  rect: Panel["screen"],
  name: string,
): Promise<string> {
  try {
    const k = rect.dpr;
    // The field above the panel and the panel: 120 px over it, 40 around.
    const x = Math.max(0, rect.x - 40);
    const y = Math.max(0, rect.y - 120);
    const file = await screenPng(
      Math.round(x * k),
      Math.round(y * k),
      Math.round((rect.w + 80) * k),
      Math.round((rect.h + 160) * k),
    );
    const to = path.join(OUT, "shots", `site-tools-${name}.png`);
    await Deno.rename(file, to);
    return path.basename(to);
  } catch (e) {
    return `no shot: ${e instanceof Error ? e.message : e}`;
  }
}

export async function checkSiteTools(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding("site-tools", what, JSON.stringify(got), "visible bug", FILE),
    );
  const real = realPointer() === null;
  d.real = real;
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-tools-" });
  writeExtension(dir);
  const site = serve(() =>
    new Response(
      `<!doctype html><title>QA tools</title><body style="font:16px sans-serif;padding:40px">Hune QA page</body>`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const variants: [string, Record<string, string | number | boolean>][] = [
    ["day", { "hune.theme.mode": "day", "intl.locale.requested": "en-US" }],
    ["night", { "hune.theme.mode": "night", "intl.locale.requested": "fr" }],
    ["sidebar", {
      "hune.theme.mode": "night",
      "hune.urlbar.position": "sidebar",
    }],
    ["compact", { "hune.theme.mode": "day", "hune.compact.enabled": true }],
  ];
  try {
    for (const [tag, prefs] of variants) {
      const s = await start(bin, {
        headed: real,
        prefs: { ...QUIET, ...prefs },
      });
      const { m } = s;
      try {
        await m.setContext("chrome");
        await sleep(3000);
        if (!await chrome<boolean>(m, INSTALL, [dir, EXT_ID])) {
          bad(`${tag}: harness: the test extension has no action`, null);
          continue;
        }
        await chrome(
          m,
          `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;`,
          [`${site.origin}/page`],
        );
        await poll(
          () =>
            chrome<boolean>(
              m,
              `return !gBrowser.selectedTab.hasAttribute("busy") && gBrowser.currentURI.spec.startsWith("http");`,
            ),
          Boolean,
          20,
        );
        // A permission the site holds; the camera it never asked for.
        await chrome(
          m,
          `SitePermissions.setForPrincipal(gBrowser.contentPrincipal, "desktop-notification", SitePermissions.BLOCK); return true;`,
        );
        await sleep(800);
        if (real) await activate();

        // CA-01: one button at the right end.
        const bar = await chrome<
          {
            tools: number | null;
            star: number | null;
            copy: number | null;
            ext: number | null;
            perms: number | null;
            shown: string[];
          }
        >(m, BAR);
        d[`${tag} bar`] = bar;
        if (!bar.tools) bad(`${tag}: no site tools button in the field`, bar);
        if (bar.perms) {
          bad(
            `${tag}: a permission icon still shows beside the shield`,
            bar,
          );
        }
        if (bar.star || bar.copy || bar.ext) {
          bad(
            `${tag}: copy, the star or the extensions button still shows`,
            bar,
          );
        }
        const others = bar.shown.filter((id) =>
          id === "star-button-box" || id === "hune-copy-button" ||
          id === "unified-extensions-button"
        );
        if (others.length) {
          bad(`${tag}: ${others.join(", ")} in the field`, bar);
        }

        // #368 (not in compact mode, where the bar is away).
        if (tag !== "compact") await savedIcon(m, tag, d, bad);

        // The panel: tiles, the extension and its badge, "This site" folded.
        const p = await openPanel(m);
        d[`${tag} panel`] = p;
        // #370: the panel alone, never the field's suggestions behind it.
        if (p.suggestions) {
          bad(`${tag}: a click also opens the address suggestions`, p);
        }
        if (p.tiles.join() !== "link,screenshot,eyedropper,bookmark") {
          bad(`${tag}: the quick actions are ${p.tiles.join()}`, p);
        }
        const ext = p.exts.find((e) => e.id === EXT_ID);
        if (!ext) bad(`${tag}: the test extension is not in the grid`, p);
        else {
          if (ext.badge !== "7") {
            bad(`${tag}: its badge reads ${ext.badge}`, ext);
          }
          if (!/url\(/.test(ext.icon)) {
            bad(`${tag}: its icon is not drawn`, ext);
          }
        }
        if (!p.add) bad(`${tag}: no "+" beside the extensions' title`, p);
        if (p.width > 300) bad(`${tag}: the panel is ${p.width} px wide`, p);
        if (p.cut.length) bad(`${tag}: tile names cut: ${p.cut.join(", ")}`, p);
        if (p.zoom !== "100 %" && p.zoom !== "100\u00a0%") {
          bad(`${tag}: the foot's zoom reads ${p.zoom}`, p);
        }
        // 13-5: safe first, then what erases, in rose.
        if (
          p.menu.join() !==
            "hune-tools-manage,hune-tools-settings,|,!hune-tools-clear,!hune-tools-forget"
        ) bad(`${tag}: the ⋯ menu reads ${p.menu.join()}`, p);
        if (!p.siteShown || p.expanded !== "false" || !p.bodyHidden) {
          bad(`${tag}: "This site" is not shown folded`, p);
        }
        if (tag === "sidebar" && !p.narrow) {
          bad("sidebar: the panel is not the sidebar's variant", p);
        }
        if (real) d[`${tag} shot`] = await screenShot(p.screen, `${tag}-open`);

        // CA-03: unfolded, the permission held and not the camera; folded
        // again at the next opening.
        await chrome(
          m,
          `document.querySelector("#hune-site-tools-panel .hune-tools-site").click(); return true;`,
        );
        await sleep(400);
        const open = await chrome<Panel>(m, PANEL);
        d[`${tag} site`] = open;
        if (open.bodyHidden || open.expanded !== "true") {
          bad(`${tag}: "This site" does not unfold`, open);
        }
        if (!open.perms.includes("desktop-notification")) {
          bad(
            `${tag}: the notifications permission the site holds is not listed`,
            open,
          );
        }
        if (open.perms.includes("camera")) {
          bad(`${tag}: the camera, never asked for, is listed`, open);
        }
        if (
          !open.rows.some((r) => r.includes("hune-tools-protection")) ||
          !open.rows.some((r) => r.includes("hune-tools-cookies"))
        ) {
          bad(`${tag}: protection or cookies missing`, open);
        }
        if (real) {
          d[`${tag} site shot`] = await screenShot(open.screen, `${tag}-site`);
        }
        if (tag === "day") {
          // Cookies off then on: no exception left for the site (on is the
          // default, not a written ALLOW). A same-document navigation keeps
          // "This site" unfolded.
          const cookies = await chrome<
            { off: number; on: number | null; error?: string }
          >(
            m,
            `return (async () => {
               const wait = (ms) => new Promise((r) => setTimeout(r, ms));
               const sw = () => document.querySelector("#hune-site-tools-panel .hune-tools-cookies .hune-tools-switch");
               const perm = () => Services.perms.testExactPermissionFromPrincipal(gBrowser.contentPrincipal, "cookie");
               sw().click(); await wait(300);
               const off = perm();
               sw().click(); await wait(300);
               const on = perm();
               return { off, on };
             })();`,
          ).catch((e) => ({ off: -1, on: null, error: String(e) }));
          d.cookies = cookies;
          if (cookies.off !== 2) {
            bad("cookies switched off do not block the site", cookies);
          }
          if (cookies.on !== 0) {
            bad(
              "cookies switched back on leave an exception for the site",
              cookies,
            );
          }
          await m.setContext("content");
          await m.executeScript(
            `history.pushState({}, "", "#qa"); return true;`,
          );
          await m.setContext("chrome");
          await sleep(600);
          const kept = await chrome<Panel>(m, PANEL);
          d.pushState = { expanded: kept.expanded, state: kept.state };
          if (kept.state !== "open" || kept.expanded !== "true") {
            bad('a same-document navigation folds "This site"', d.pushState);
          }
        }
        if (tag === "compact") {
          // The top bar stays out while the panel is open.
          await sleep(1500);
          const top = await chrome<{ top: number; bottom: number }>(
            m,
            `const b = document.getElementById("urlbar").getBoundingClientRect(); return { top: b.top, bottom: b.bottom };`,
          );
          d["compact urlbar while open"] = top;
          if (top.bottom <= 0) {
            bad("compact: the top bar hid under the open panel", top);
          }
        }
        await closePanel(m);
        // #370, by the keyboard.
        await chrome(
          m,
          `document.getElementById("hune-site-tools-button").dispatchEvent(new KeyboardEvent("keypress", { key: "Enter", bubbles: true, cancelable: true })); return true;`,
        );
        const byKey = await poll(
          () => chrome<Panel>(m, PANEL),
          (v) => v.state === "open",
          10,
        );
        if (byKey.suggestions) {
          bad(`${tag}: Enter also opens the address suggestions`, byKey);
        }
        await closePanel(m);
        const again = await openPanel(m);
        if (!again.bodyHidden || again.expanded !== "false") {
          bad(`${tag}: "This site" stayed unfolded at the next opening`, again);
        }

        if (tag === "day") {
          // CA-02: the extension's popup opens from the grid, on the button.
          await chrome(
            m,
            `document.querySelector('#hune-site-tools-panel .hune-tools-ext[data-extension-id="${EXT_ID}"]').click(); return true;`,
          );
          const popup = await poll(
            () =>
              chrome<
                {
                  state: string | null;
                  anchor: string | null;
                  view: string | null;
                }
              >(
                m,
                `const t = document.getElementById("customizationui-widget-panel");
                 return { state: t?.state ?? null, anchor: t?.anchorNode?.id ?? null, view: t?.getAttribute("viewId") ?? null };`,
              ),
            (v) => v.state === "open",
            10,
          ).catch(() => null);
          d["extension popup"] = popup;
          if (popup?.state !== "open") {
            bad("the extension's popup does not open from the grid", popup);
          } else if (popup.anchor !== "hune-site-tools-button") {
            bad(`the extension's popup hangs on ${popup.anchor}`, popup);
          }
          await chrome(
            m,
            `document.getElementById("customizationui-widget-panel")?.hidePopup(); return true;`,
          );
          await sleep(500);

          // Pin and unpin from its menu.
          const pin = await chrome<
            { pinned: string | null; unpinned: string | null }
          >(
            m,
            `return (async () => {
               const p = WebExtensionPolicy.getByID(arguments[0]);
               const area = () => CustomizableUI.getPlacementOfWidget(arguments[1])?.area ?? null;
               const menu = document.getElementById("hune-site-tools-ext-menu");
               const go = async () => {
                 const cell = document.querySelector('#hune-site-tools-panel .hune-tools-ext[data-extension-id="' + arguments[0] + '"]');
                 cell.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, screenX: 400, screenY: 300 }));
                 await new Promise((r) => setTimeout(r, 400));
                 const item = [...menu.children].find((c) => !c.hidden);
                 item.doCommand();
                 menu.hidePopup();
                 await new Promise((r) => setTimeout(r, 400));
               };
               const b = document.getElementById("hune-site-tools-button");
               b.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
               await new Promise((r) => setTimeout(r, 500));
               await go();
               const pinned = area();
               b.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
               await new Promise((r) => setTimeout(r, 500));
               await go();
               return { pinned, unpinned: area() };
             })();`,
            [EXT_ID, WIDGET],
          );
          d.pin = pin;
          if (
            pin.pinned !== "nav-bar" ||
            pin.unpinned !== "unified-extensions-area"
          ) {
            bad(
              "pin / unpin from the grid's menu does not move the extension",
              pin,
            );
          }
          await chrome(m, CLOSE);

          // The link: "Copied" on its tile, the address in the clipboard.
          await openPanel(m);
          const link = await chrome<
            { copied: boolean; label: string; clip: string }
          >(
            m,
            `return (async () => {
               const t = document.querySelector('#hune-site-tools-panel .hune-tools-tile[data-tile="link"]');
               t.click();
               await new Promise((r) => setTimeout(r, 200));
               const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
               trans.init(null); trans.addDataFlavor("text/plain");
               Services.clipboard.getData(trans, Services.clipboard.kGlobalClipboard, null);
               const out = {}; let clip = "";
               try { trans.getTransferData("text/plain", out); clip = out.value.QueryInterface(Ci.nsISupportsString).data; } catch (_) {}
               return { copied: t.hasAttribute("copied"), label: t.lastElementChild.textContent, clip };
             })();`,
          );
          d.link = link;
          if (!link.copied) bad("the link tile shows no feedback", link);
          if (!link.clip.startsWith(site.origin)) {
            bad("the address is not in the clipboard", link);
          }
          await poll(
            () => chrome<Panel>(m, PANEL),
            (v) => v.state === "closed",
            5,
          )
            .catch(() =>
              bad("the panel stays open after the link is copied", null)
            );

          // Screenshot and eyedropper: started once the panel is closed.
          const order = await chrome<
            { shot: string | null; dropper: string | null }
          >(
            m,
            `return (async () => {
               const p = document.getElementById("hune-site-tools-panel");
               const seen = { shot: null, dropper: null };
               const cmd = document.getElementById("Browser:Screenshot");
               const onShot = () => { seen.shot = p.state; };
               cmd.addEventListener("command", onShot, true);
               const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
               const item = require("devtools/client/menus").menuitems.find((i) => i.id === "menu_eyedropper");
               const real = item.oncommand;
               item.oncommand = () => { seen.dropper = p.state; };
               const b = document.getElementById("hune-site-tools-button");
               const tile = (t) => p.querySelector('.hune-tools-tile[data-tile="' + t + '"]');
               b.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
               await new Promise((r) => setTimeout(r, 600));
               tile("screenshot").click();
               await new Promise((r) => setTimeout(r, 1200));
               try { ScreenshotsUtils.exit(gBrowser.selectedBrowser); } catch (_) {}
               await new Promise((r) => setTimeout(r, 400));
               b.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
               await new Promise((r) => setTimeout(r, 600));
               tile("eyedropper").click();
               await new Promise((r) => setTimeout(r, 1200));
               item.oncommand = real;
               cmd.removeEventListener("command", onShot, true);
               return seen;
             })();`,
          ).catch((e) => ({ shot: String(e), dropper: null }));
          d.order = order;
          if (order.shot !== "closed") {
            bad(`the screenshot starts with the panel ${order.shot}`, order);
          }
          if (order.dropper !== "closed") {
            bad(`the eyedropper starts with the panel ${order.dropper}`, order);
          }
          await chrome(m, CLOSE);
          await sleep(600);

          // Bookmark: the editor hangs on the button, the tile fills.
          await openPanel(m);
          await chrome(
            m,
            `document.querySelector('#hune-site-tools-panel .hune-tools-tile[data-tile="bookmark"]').click(); return true;`,
          );
          const editor = await poll(
            () =>
              chrome<{ state: string; anchor: string | null }>(
                m,
                `const e = document.getElementById("editBookmarkPanel"); return { state: e?.state ?? "missing", anchor: e?.anchorNode?.id ?? null };`,
              ),
            (v) => v.state === "open",
            10,
          ).catch(() => null);
          d.editor = editor;
          if (!editor) {
            bad("the bookmark editor does not open from its tile", null);
          } else if (editor.anchor !== "hune-site-tools-button") {
            bad(`the bookmark editor hangs on ${editor.anchor}`, editor);
          }
          await chrome(
            m,
            `document.getElementById("editBookmarkPanel")?.hidePopup(); return true;`,
          );
          await sleep(3500); // the "Saved" hint gone
          const saved = await openPanel(m);
          d.saved = saved.saved;
          if (!saved.saved) {
            bad("the bookmark tile is not filled on a saved page", saved);
          }
          if (!saved.buttonSaved) {
            bad("the button's square is not filled on a saved page", saved);
          }
          // 13-6: the foot's zoom: + then the level back to 100 %.
          const zoom = await chrome<{ up: string | null; back: string | null }>(
            m,
            `return (async () => {
               const wait = (ms) => new Promise((r) => setTimeout(r, ms));
               const q = (s) => document.querySelector("#hune-site-tools-panel " + s);
               q(".hune-tools-zoom-in").click(); await wait(800);
               const up = q(".hune-tools-zoom-level").textContent;
               q(".hune-tools-zoom-level").click(); await wait(800);
               return { up, back: q(".hune-tools-zoom-level").textContent };
             })();`,
          );
          d.zoom = zoom;
          if (!/^11\d/.test(zoom.up ?? "")) {
            bad("+ in the foot does not zoom in", zoom);
          }
          if (!/^100/.test(zoom.back ?? "")) {
            bad("a click on the level does not go back to 100 %", zoom);
          }
          if (real) {
            d["saved shot"] = await screenShot(saved.screen, "day-saved");
          }
          await closePanel(m);

          // Keyboard: Enter opens on the first tile, an arrow moves, Escape
          // closes and gives the focus back.
          const keys = await chrome<
            {
              first: string | null;
              next: string | null;
              group: string | null;
              back: string | null;
              state: string;
            }
          >(
            m,
            `return (async () => {
               const wait = (ms) => new Promise((r) => setTimeout(r, ms));
               const key = async (k, c, v) => {
                 const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
                 tip.beginInputTransactionForTests(window);
                 const e = new KeyboardEvent("", { key: k, code: c, keyCode: KeyboardEvent["DOM_VK_" + v] });
                 tip.keydown(e); tip.keyup(e);
                 await wait(400);
               };
               const p = document.getElementById("hune-site-tools-panel");
               const b = document.getElementById("hune-site-tools-button");
               b.focus();
               await key("Enter", "Enter", "RETURN");
               await wait(400);
               const first = document.activeElement?.dataset?.tile ?? null;
               await key("ArrowRight", "ArrowRight", "RIGHT");
               const next = document.activeElement?.dataset?.tile ?? null;
               await key("Tab", "Tab", "TAB");
               const group = document.activeElement?.dataset?.extensionId ?? document.activeElement?.className ?? null;
               await key("Escape", "Escape", "ESCAPE");
               await wait(400);
               return { first, next, group, back: document.activeElement?.id ?? null, state: p.state };
             })();`,
          );
          d.keys = keys;
          if (keys.first !== "link") {
            bad("Enter does not open on the first tile", keys);
          }
          if (keys.next !== "screenshot") {
            bad("the arrow does not move to the next tile", keys);
          }
          // One Tab stop per group: from a tile, Tab goes to the extensions.
          if (keys.group !== EXT_ID) {
            bad("Tab from the tiles does not go to the extensions", keys);
          }
          if (
            keys.state !== "closed" || keys.back !== "hune-site-tools-button"
          ) {
            bad(
              "Escape does not close and give the focus back to the button",
              keys,
            );
          }

          // An about: page: "This site" is not shown.
          await chrome(
            m,
            `gBrowser.selectedTab = gBrowser.addTrustedTab("about:robots"); return true;`,
          );
          await sleep(1500);
          const about = await openPanel(m);
          d.about = about;
          if (about.siteShown) bad('about:robots shows "This site"', about);
          // 13-8: Link and Bookmark stay in place, off.
          if (!about.off.includes("link") || !about.off.includes("bookmark")) {
            bad(`about:robots: the tiles off are ${about.off.join()}`, about);
          }
          await closePanel(m);
        }
        await closePanel(m).catch(() => {});
      } finally {
        await quit(s);
      }
    }
  } finally {
    await site.close();
    Deno.removeSync(dir, { recursive: true });
  }
}
