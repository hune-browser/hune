// SPDX-License-Identifier: MPL-2.0
//
// QA modules of hune/qa.ts for RC5 (Thomas's test of the RC4, tabs and
// folders). Each check starts a fresh profile in the sandbox of
// qa-sandbox.ts, headless.
//
//   folders-rc5     a click on the folder's row (not its name) folds it; the
//                   tabs of a folded folder sleep after the delay of
//                   hune.tabs.folderSleepDelay, not at once, and not when
//                   it was opened again; no icon by default when asked; the
//                   sidebar's two buttons hidden by their settings; the
//                   folder's tile in icons only is big enough and drawn, and
//                   its tabs carry no guide down the side (RC11, C1 and C2;
//                   RC6 asked for one). folder-kept
//                   moved to qa-rc6sidebar.ts (no kept folders since RC6).
//   sleep-icon      a sleeping tab keeps its favicon (quieter) and shows the
//                   sleep mark on the icon's corner, in the full list
//                   (#231) and in icons only; hovered in icons only, the
//                   close button replaces the icon.
//   tab-favicons    about:home, about:newtab and Settings show the same
//                   Hune icon in the tab.
//   launcher-search Ctrl+T opens the quick search over the page and no tab;
//                   Escape closes it, still no tab; a destination validated
//                   there opens a new tab and leaves the first one alone.

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  BROWSER_STATE,
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  type Severity,
  sleep,
  start,
} from "./qa-core.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "browser.startup.page": 3,
  "hune.theme.mode": "day",
  "intl.locale.requested": "en-US",
};

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** A page of the QA's own, so tabs have an address and a title. */
function pageServer() {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(
        `<!doctype html><title>qa ${
          new URL(req.url).pathname
        }</title><p>rc5 qa</p>`,
        { headers: { "content-type": "text/html" } },
      ),
  );
  return { server, base: `http://127.0.0.1:${server.addr.port}` };
}

/** Makes a folder named `name` of `n` tabs of the QA server; returns its id. */
const MAKE_FOLDER = `
  const [base, name, n] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  return (async () => {
    const tabs = [];
    for (let i = 0; i < n; i++) {
      const t = gBrowser.addTrustedTab(base + "/" + name + i, { inBackground: true });
      tabs.push(t);
    }
    await wait(1500);
    const g = gBrowser.addTabGroup(tabs, { label: name, insertBefore: tabs[0] });
    await wait(800);
    return g.id;
  })();`;

export async function checkFoldersRc5(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("folders-rc5", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  const s: Session = await start(bin, {
    prefs: { ...PREFS, "hune.tabs.folderSleepDelay": 3 },
  });
  const m = s.m;
  try {
    await sleep(3000);
    const id = await chrome<string>(m, MAKE_FOLDER, [base, "Rows", 3]);
    const state = () =>
      chrome<{ collapsed: boolean; probe: number }>(
        m,
        `const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         return { collapsed: g.collapsed, probe: (window.__huneFolderSleep ?? []).length };`,
        [id],
      );

    // 1. A click on the row, away from its name, folds and unfolds.
    const click = (where: string) =>
      chrome<{ before: boolean; after: boolean; label: number; row: number }>(
        m,
        `const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const box = g.querySelector(".tab-group-label-container");
         const before = g.collapsed;
         gBrowser.selectedTab = g.tabs[0];
         const target = arguments[1] === "row" ? box : g.labelElement;
         target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, view: window }));
         return { before, after: g.collapsed, label: g.labelElement.getBoundingClientRect().width,
           row: box.getBoundingClientRect().width };`,
        [id, where],
      );
    const fold = await click("row");
    d.rowFold = fold;
    if (fold.before || !fold.after) {
      fail(
        "a click on the folder's row (outside its name) does not fold it",
        fold,
      );
    }
    if (fold.row <= fold.label + 4) {
      d.rowNote = "the row is no wider than the name here: nothing to prove";
    }
    // 2. Folded: nothing sleeps at once.
    await sleep(1000);
    const early = await state();
    d.afterFold1s = early;
    if (early.probe !== 0) {
      fail(
        "a folded folder's tabs go to sleep at once, not after the delay",
        early,
      );
    }
    // Opened again before the delay: they never sleep.
    const open = await click("row");
    d.rowUnfold = open;
    if (!open.before || open.after) {
      fail("a second click on the folder's row does not unfold it", open);
    }
    await sleep(5000);
    const cancelled = await state();
    d.afterUnfold = cancelled;
    if (cancelled.probe !== 0) {
      fail(
        "a folder opened again before the delay still put its tabs to sleep",
        cancelled,
      );
    }
    // Folded and left alone: they sleep once the delay has passed.
    await click("row");
    const late = await poll(state, (v) => v.probe > 0, 12);
    d.afterDelay = late;
    if (!late || late.probe === 0) {
      fail("a folded folder's tabs never went to sleep after the delay", late);
    }

    // 3. No icon by default (a setting), and the editor's "no icon".
    await chrome(
      m,
      `Services.prefs.setBoolPref("hune.tabs.folderIcon", false);`,
    );
    const bare = await chrome<{ icon: string | null; drawn: boolean }>(
      m,
      `return (async () => {
         const t = gBrowser.addTrustedTab(arguments[0] + "/bare", { inBackground: true });
         await new Promise((r) => setTimeout(r, 1200));
         const g = gBrowser.addTabGroup([t], { label: "Bare", insertBefore: t });
         await new Promise((r) => setTimeout(r, 800));
         return { icon: g.getAttribute("hune-folder"), drawn: !!g.querySelector(".hune-folder-icon") };
       })();`,
      [base],
    );
    d.noIcon = bare;
    if (bare.icon !== "none" || bare.drawn) {
      fail("with the icon setting off, a new folder still gets an icon", bare);
    }
    await chrome(
      m,
      `Services.prefs.setBoolPref("hune.tabs.folderIcon", true);`,
    );

    // 4. "New tab" hidden by its setting (RC6: New folder is in the
    // panel's menu, not a button).
    const buttons = await chrome<Record<string, boolean>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const nt = () => {
           const e = document.getElementById("vertical-tabs-newtab-button");
           return !!e && getComputedStyle(e).display !== "none";
         };
         const out = { folderButton: !!document.getElementById("hune-folder-new"), on: nt() };
         Services.prefs.setBoolPref("hune.sidebar.showNewTab", false);
         await wait(400);
         out.off = nt();
         Services.prefs.setBoolPref("hune.sidebar.showNewTab", true);
         await wait(400);
         out.back = nt();
         return out;
       })();`,
    );
    d.buttons = buttons;
    if (buttons.folderButton) {
      fail("the New folder button is still drawn", buttons);
    }
    if (!buttons.on || buttons.off || !buttons.back) {
      fail("the New tab setting does not hide and show it", buttons);
    }

    // 5. The folder's tab rail in the full sidebar, then in icons only
    // (none since RC11: found, it fails).
    // RC6 (G3): the rail is judged by where it is drawn, not by its CSS: a
    // box of real size inside the list's visible height and the sidebar's
    // column, and, when the window can be read back, a pixel on it that
    // differs from the pixel just beside it. In icons only the guide is the
    // tab's own background (a gradient layer); in the full sidebar, the
    // tab stack's ::after.
    const rail = (mode: string) =>
      chrome<Record<string, unknown>>(
        m,
        `return (async () => {
           const wait = (t) => new Promise((r) => setTimeout(r, t));
           document.getElementById("hune-layout-compact-" + arguments[0])?.doCommand();
           await wait(1500);
           const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[1]);
           g.collapsed = false;
           await wait(600);
           const label = g.querySelector(".tab-group-label-container");
           const box = label.getBoundingClientRect();
           const tab = g.tabs[0];
           const tabs = document.getElementById("tabbrowser-tabs");
           const expanded = tabs.hasAttribute("expanded");
           let guide = null;
           if (expanded) {
             const stack = tab.querySelector(".tab-stack");
             const cs = getComputedStyle(stack, "::after");
             const r = stack.getBoundingClientRect();
             if (cs.content !== "none" && cs.display !== "none" && cs.backgroundColor !== "rgba(0, 0, 0, 0)") {
               guide = { x: r.left + parseFloat(cs.left), w: parseFloat(cs.width),
                 y: r.top + parseFloat(cs.top), h: parseFloat(cs.height) };
             }
           } else {
             const cs = getComputedStyle(tab);
             const r = tab.getBoundingClientRect();
             if (cs.backgroundImage.includes("gradient")) {
               const [gw, gh] = cs.backgroundSize.split(",")[0].trim().split(/\\s+/);
               const px = (v, of) => v.endsWith("%") ? of * parseFloat(v) / 100 : parseFloat(v);
               guide = { x: r.left + px(cs.backgroundPositionX.split(",")[0].trim(), r.width), w: px(gw, r.width),
                 y: r.top + px(cs.backgroundPositionY.split(",")[0].trim(), r.height), h: px(gh ?? gw, r.height) };
             }
           }
           const list = document.getElementById("tabbrowser-arrowscrollbox").getBoundingClientRect();
           const col = (document.querySelector("sidebar-main") ?? tabs).getBoundingClientRect();
           // Across, the sidebar's column bounds the guide: in icons only it
           // sits on the tab's own box, which starts left of the tab list.
           const left = col.left, right = col.right;
           const inside = !!guide && guide.w >= 1 && guide.h >= 8 && guide.x >= left - 0.5 &&
             guide.x + guide.w <= right + 0.5 && guide.y >= list.top - 0.5 && guide.y + guide.h <= list.bottom + 0.5;
           let pixel = null;
           if (guide) {
             try {
               const read = (x, y) => {
                 const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
                 c.width = c.height = 1;
                 const ctx = c.getContext("2d");
                 ctx.drawWindow(window, Math.round(x), Math.round(y), 1, 1, "rgb(255,0,255)");
                 return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
               };
               const y = guide.y + guide.h / 2;
               const on = read(guide.x + guide.w / 2, y);
               const beside = read(guide.x + guide.w + 2, y);
               pixel = { on, beside, diff: on.reduce((s, v, i) => s + Math.abs(v - beside[i]), 0) };
             } catch (e) {
               pixel = { error: String(e) };
             }
           }
           // The rhythm of the open folder in icons only: tile, then each tab.
           const tops = [box.top, ...g.tabs.filter((t) => !t.hidden).map((t) => t.getBoundingClientRect().top)];
           const steps = tops.slice(1).map((t, i) => Math.round(t - tops[i]));
           const visible = inside && (!pixel || pixel.error !== undefined || pixel.diff >= 30);
           return { expanded, w: Math.round(box.width), h: Math.round(box.height),
             ink: getComputedStyle(g).getPropertyValue("--hune-folder").trim(),
             guide, list: { left: list.left, right: list.right }, col: { left: col.left, right: col.right },
             inside, pixel, steps, hasRail: visible };
         })();`,
        [mode, id],
      );
    // RC11 (C1 and C2, Thomas, 2026-12-09): an open folder is its header and
    // its tabs a light step in, no band and no guide down the side, in the
    // full sidebar and in icons only. The rail RC6 asked for is now a fault;
    // the step and the selected tint are measured by folder-corners and
    // tabs-rc6.
    const off = await rail("off");
    d.railFull = off;
    if (off.guide) {
      fail(
        "the tabs of an open folder still carry a rail down the side (full sidebar)",
        off,
      );
    }
    const icons = await rail("icons");
    d.railIcons = icons;
    if (icons.expanded) {
      d.iconsNote = "the sidebar stayed expanded: icons-only not reached";
    } else {
      if ((icons.w as number) < 36 || (icons.h as number) < 36) {
        fail("a folder's tile in icons only is smaller than 36 px", icons);
      }
      if (icons.guide) {
        fail(
          "the tabs of an open folder still carry a rail down the side (icons only)",
          icons,
        );
      }
      const steps = icons.steps as number[];
      if (
        steps.length && Math.max(...steps) - Math.min(...steps) > 1
      ) {
        fail(
          "an open folder's tile and tabs are not one rhythm in icons only",
          icons,
        );
      }
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

export async function checkSleepIcon(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("sleep-icon", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3000);
    await chrome(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const icon = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='red'/></svg>");
         const t = gBrowser.addTrustedTab(arguments[0] + "/asleep");
         await wait(1500);
         gBrowser.setIcon(t, icon);
         const other = gBrowser.addTrustedTab(arguments[0] + "/front");
         gBrowser.selectedTab = other;
         await wait(1000);
         try { await gBrowser.explicitUnloadTabs([t]); } catch (e) {}
         if (!t.hasAttribute("pending")) gBrowser.discardBrowser(t, true);
         window.__rc5Sleeper = t;
         await wait(1000);
       })();`,
      [base],
    );
    const measure = () =>
      chrome<Record<string, unknown>>(
        m,
        `const t = window.__rc5Sleeper;
         const img = t.querySelector(".tab-icon-image");
         const cs = getComputedStyle(img);
         const r = img.getBoundingClientRect();
         const content = getComputedStyle(t.querySelector(".tab-content"), "::after").content;
         const stack = getComputedStyle(t.querySelector(".tab-icon-stack"), "::after").content;
         return { pending: t.hasAttribute("pending"), src: !!img.getAttribute("src"),
           display: cs.display, visibility: cs.visibility, opacity: Number(cs.opacity),
           w: Math.round(r.width), rowMark: content, cornerMark: stack };`,
      );
    const full = await measure();
    d.full = full;
    if (!full.pending) {
      d.note =
        "Firefox refused to unload any tab here: the sleeping look cannot be judged";
      return;
    }
    if (
      !full.src || full.display === "none" || full.visibility === "hidden" ||
      (full.w as number) < 10 || (full.opacity as number) < 0.3
    ) {
      fail("a sleeping tab shows no icon in the full list", full);
    }
    if ((full.opacity as number) >= 1) {
      fail("a sleeping tab's icon is not quieter than an awake one's", full);
    }
    // #231: the moon is a badge on the favicon in the full list too, the
    // sound badge's place; the row's end holds only the close button.
    if (full.cornerMark === "none" || full.cornerMark === "normal") {
      fail(
        "a sleeping tab has no sleep mark on its icon in the full list",
        full,
      );
    }
    await chrome(
      m,
      `document.getElementById("hune-layout-compact-icons")?.doCommand();`,
    );
    await sleep(1500);
    const compact = await measure();
    d.compact = compact;
    const expanded = await chrome<boolean>(
      m,
      `return document.getElementById("tabbrowser-tabs").hasAttribute("expanded");`,
    );
    if (expanded) {
      d.compactNote = "the sidebar stayed expanded: icons-only not reached";
      return;
    }
    if (
      !compact.src || compact.display === "none" ||
      compact.visibility === "hidden" || (compact.w as number) < 10
    ) {
      fail("a sleeping tab shows no icon in icons only", compact);
    }
    if (compact.cornerMark === "none" || compact.cornerMark === "normal") {
      fail(
        "a sleeping tab has no sleep mark on its icon in icons only",
        compact,
      );
    }
    // Hovered (pseudo-class locked: no pointer needed): the icon stays and
    // the close chip sits in the top left corner of the tile (#138).
    const hover = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const t = window.__rc5Sleeper;
         InspectorUtils.addPseudoClassLock(t, ":hover");
         await new Promise((x) => setTimeout(x, 500));
         const close = t.querySelector(".tab-close-button");
         const stack = t.querySelector(".tab-icon-stack");
         const tr = t.getBoundingClientRect(), cr = close.getBoundingClientRect();
         const out = { hovered: t.matches(":hover"),
           close: getComputedStyle(close).display, stack: getComputedStyle(stack).visibility,
           chipTopLeft: cr.width > 0 && cr.left + cr.width / 2 < tr.left + tr.width / 2 && cr.top + cr.height / 2 < tr.top + tr.height / 2 };
         InspectorUtils.removePseudoClassLock(t, ":hover");
         return out;
       })();`,
    );
    d.hover = hover;
    if (hover.hovered) {
      if (hover.close === "none") {
        fail("hovered in icons only, a tab shows no close button", hover);
      }
      if (hover.stack !== "visible") {
        fail("hovered in icons only, the sleeping tab hides its icon", hover);
      }
      if (!hover.chipTopLeft) {
        fail(
          "hovered in icons only, the close chip is not in the top left corner",
          hover,
        );
      }
    } else {d.hoverNote =
        "the headless window took no pointer: hover not judged";}
    // RC6 (G3): at night a sleeping grey icon stays readable on the column,
    // 3:1 or more, read from the drawn pixels.
    const night = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         Services.prefs.setStringPref("hune.theme.mode", "night");
         const t = window.__rc5Sleeper;
         gBrowser.setIcon(t, "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='#7a7a7a'/></svg>"));
         await wait(1200);
         const img = t.querySelector(".tab-icon-image");
         const r = img.getBoundingClientRect();
         const col = (document.querySelector("sidebar-main") ?? t).getBoundingClientRect();
         const read = (x, y) => {
           const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
           c.width = c.height = 1;
           const ctx = c.getContext("2d");
           ctx.drawWindow(window, Math.round(x), Math.round(y), 1, 1, "rgb(255,0,255)");
           return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
         };
         const lum = (c) => {
           const [R, G, B] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
           return 0.2126 * R + 0.7152 * G + 0.0722 * B;
         };
         const out = { night: document.documentElement.getAttribute("hune-theme"), pending: t.hasAttribute("pending"),
           plate: t.hasAttribute("hune-dark-icon"), opacity: Number(getComputedStyle(img).opacity) };
         try {
           const y = r.top + r.height / 2 + 2;
           const icon = read(r.left + 4, y);
           const bg = read(col.left + 2, y);
           const [a, b] = [lum(icon), lum(bg)].sort((x, z) => z - x);
           Object.assign(out, { icon, bg, ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 });
         } catch (e) {
           out.error = String(e);
         }
         Services.prefs.setStringPref("hune.theme.mode", "day");
         return out;
       })();`,
    );
    d.nightContrast = night;
    if (night.error !== undefined) {
      d.nightNote = "the window could not be read back: contrast not judged";
    } else if (night.night !== "night") {
      d.nightNote = "night mode not reached: contrast not judged";
    } else if (night.pending && (night.ratio as number) < 3) {
      fail(
        "at night a sleeping tab's grey icon is under 3:1 on the sidebar",
        night,
      );
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

export async function checkTabFavicons(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("tab-favicons", what, JSON.stringify(got), sev));
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3000);
    const icons = await chrome<Record<string, string>>(
      m,
      `return (async () => {
         const out = {};
         for (const u of ["about:home", "about:newtab", "about:settings"]) {
           const t = gBrowser.addTrustedTab(u);
           for (let i = 0; i < 24 && !t.getAttribute("image"); i++) await new Promise((r) => setTimeout(r, 250));
           await new Promise((r) => setTimeout(r, 1500));
           out[u] = t.getAttribute("image") ?? "";
         }
         return out;
       })();`,
    );
    d.icons = icons;
    const set = new Set(Object.values(icons));
    if (set.size !== 1 || set.has("")) {
      fail("Hune's pages do not all show the same icon in their tab", icons);
    }
  } finally {
    await quit(s);
  }
}

export async function checkLauncherSearch(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("launcher-search", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3000);
    const key = (name: string, code: string, ctrl: boolean) =>
      chrome<boolean>(
        m,
        `window.focus();
         const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
         if (!tip.beginInputTransactionForTests(window)) return false;
         const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
         const k = new KeyboardEvent("", { key: arguments[0], code: arguments[1], keyCode: arguments[3] });
         if (arguments[2]) tip.keydown(ctrl);
         tip.keydown(k); tip.keyup(k);
         if (arguments[2]) tip.keyup(ctrl);
         return true;`,
        [name, code, ctrl, name === "t" ? 84 : name === "Enter" ? 13 : 27],
      );
    const info = () =>
      chrome<{ tabs: number; url: string; on: boolean }>(
        m,
        `return { tabs: gBrowser.tabs.length, url: gBrowser.selectedBrowser.currentURI.spec,
           on: document.documentElement.hasAttribute("hune-launcher") };`,
      );
    // On a first launch the selected browser can be remote before its
    // content process is up: loadURI then throws "remoteTab is null" (the
    // #49 family, one CI run of RC6). Wait for the process, load again if
    // it still throws, then wait for the page itself.
    const loaded = await poll(
      () =>
        chrome<boolean>(
          m,
          `const b = gBrowser.selectedBrowser;
           if (b.isRemoteBrowser && !b.frameLoader?.remoteTab) return false;
           b.loadURI(Services.io.newURI(arguments[0] + "/first"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
           return true;`,
          [base],
        ),
      (v) => v === true,
      20,
    );
    d.loaded = loaded === true;
    const atFirst = (v: { url?: string } | undefined) =>
      !!v?.url?.endsWith("/first");
    let before = await poll(info, atFirst, 15);
    if (!atFirst(before)) {
      // The load never committed (#49 family, CI 48010033179): the tab's
      // state, then one more load before anything is judged.
      d.firstRetry = await chrome(
        m,
        `const tab = gBrowser.tabs[0], b = tab.linkedBrowser;
         const state = { selectedUri: gBrowser.selectedBrowser.currentURI?.spec ?? null, ...(${BROWSER_STATE})(b, tab) };
         gBrowser.selectedTab = tab;
         const url = arguments[0] + "/first";
         if (b.currentURI?.spec === url) b.reload();
         else b.loadURI(Services.io.newURI(url), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         return state;`,
        [base],
      ).catch((e) => ({ unreadable: String(e) }));
      before = await poll(info, atFirst, 15);
      d.firstRecovered = atFirst(before);
    }
    if (!atFirst(before)) {
      // A fixture that never loaded says nothing about the quick search.
      fail(
        "harness: page never loaded (/first, after one more load); the quick search is not judged",
        { before, retry: d.firstRetry },
      );
      return;
    }
    await chrome(m, `gBrowser.selectedBrowser.focus();`);
    await key("t", "KeyT", true);
    const open = await poll(info, (v) => v.on, 8);
    d.open = open;
    if (!open?.on) {
      fail("Ctrl+T does not open the quick search", open, "blocks daily use");
      return;
    }
    if (open.tabs !== before.tabs || open.url !== before.url) {
      fail("Ctrl+T opened a tab or left the page", { before, open });
    }
    await key("Escape", "Escape", false);
    await sleep(800);
    const escaped = await info();
    d.escaped = escaped;
    if (
      escaped.on || escaped.tabs !== before.tabs || escaped.url !== before.url
    ) {
      fail("Escape does not put the window back as it was", {
        before,
        escaped,
      });
    }
    // A destination validated in the quick search opens a new tab.
    await key("t", "KeyT", true);
    await poll(info, (v) => v.on, 8);
    await chrome(
      m,
      `gURLBar.value = arguments[0] + "/second"; gURLBar.focus();`,
      [base],
    );
    await key("Enter", "Enter", false);
    const went = await poll(info, (v) => v.tabs > before.tabs, 12);
    d.went = went;
    if (!went || went.tabs !== before.tabs + 1) {
      fail("a destination validated in the quick search opens no new tab", {
        before,
        went,
      });
    }
    const first = await chrome<string>(
      m,
      `return gBrowser.tabs[0].linkedBrowser.currentURI.spec;`,
    );
    if (!first.endsWith("/first")) {
      fail("the first tab was navigated by the quick search", first);
    }
    await sleep(1000);
    if ((await info()).on) {
      fail("the quick search stays up after a destination", await info());
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
