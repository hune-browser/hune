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
//                   its tabs carry the folder's rail.
//   folder-kept     "Keep this folder": its tabs closed, the folder stays as
//                   a row and opens again with them, also after a restart;
//                   a folder not kept is gone with its tabs.
//   sleep-icon      a sleeping tab keeps its favicon (quieter) and shows the
//                   sleep mark: at the end of its row, or on the icon's
//                   corner in icons only; hovered in icons only, the close
//                   button replaces the icon.
//   tab-favicons    about:home, about:newtab and Settings show the same
//                   Hune icon in the tab.
//   launcher-search Ctrl+T opens the quick search over the page and no tab;
//                   Escape closes it, still no tab; a destination validated
//                   there opens a new tab and leaves the first one alone.

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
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

    // 4. The sidebar's two buttons, hidden by their settings.
    const buttons = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const shown = () => {
           const nf = document.getElementById("hune-folder-new");
           const nt = document.getElementById("vertical-tabs-newtab-button");
           const vis = (e) => !!e && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden";
           return { folder: vis(nf), tab: vis(nt) };
         };
         const out = { on: shown() };
         Services.prefs.setBoolPref("hune.sidebar.showNewFolder", false);
         await wait(400);
         out.noFolder = shown();
         Services.prefs.setBoolPref("hune.sidebar.showNewTab", false);
         await wait(400);
         out.none = shown();
         Services.prefs.setBoolPref("hune.sidebar.showNewFolder", true);
         Services.prefs.setBoolPref("hune.sidebar.showNewTab", true);
         await wait(400);
         out.back = shown();
         return out;
       })();`,
    );
    d.buttons = buttons;
    const b = buttons as Record<string, { folder: boolean; tab: boolean }>;
    if (!b.on.folder || !b.on.tab) {
      d.buttonsNote = "a button is not drawn by default: nothing to hide";
    } else {
      if (b.noFolder.folder) {
        fail("the New folder button stays after its setting is off", buttons);
      }
      if (!b.noFolder.tab) {
        fail("the New tab button went with the folder one", buttons);
      }
      if (b.none.tab) {
        fail("the New tab button stays after its setting is off", buttons);
      }
      if (!b.back.folder || !b.back.tab) {
        fail("the buttons do not come back", buttons);
      }
    }

    // 5. The folder's tab rail in the full sidebar, then in icons only.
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
           const box = g.querySelector(".tab-group-label-container").getBoundingClientRect();
           const tab = g.tabs[0];
           const cs = getComputedStyle(tab.querySelector(".tab-background"));
           const tabs = document.getElementById("tabbrowser-tabs");
           return { expanded: tabs.hasAttribute("expanded"), w: Math.round(box.width), h: Math.round(box.height),
             shadow: cs.boxShadow, ink: getComputedStyle(g).getPropertyValue("--hune-folder").trim(),
             hasRail: cs.boxShadow !== "none" && cs.boxShadow.includes("inset") };
         })();`,
        [mode, id],
      );
    const off = await rail("off");
    d.railFull = off;
    if (!off.hasRail) {
      fail(
        "the tabs of an open folder carry no rail of its colour (full sidebar)",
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
      if (!icons.hasRail) {
        fail(
          "the tabs of an open folder carry no rail of its colour (icons only)",
          icons,
        );
      }
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

export async function checkFolderKept(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("folder-kept", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  let s: Session = await start(bin, { prefs: PREFS });
  let m = s.m;
  const profile = s.profile;
  const rows = () =>
    chrome<{ id: string; name: string }[]>(
      m,
      `return [...document.querySelectorAll("#hune-kept .hune-kept-row")].map((r) => ({ id: r.dataset.id, name: r.title }));`,
    );
  try {
    await sleep(3000);
    const keptId = await chrome<string>(m, MAKE_FOLDER, [base, "Kept", 2]);
    const lostId = await chrome<string>(m, MAKE_FOLDER, [base, "Lost", 2]);
    d.ids = { keptId, lostId };

    // "Keep this folder" in the folder's menu.
    const menu = await chrome<{ label: string; ok: boolean }>(
      m,
      `return (async () => {
         const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const menu = document.getElementById("hune-folder-menu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         g.labelElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
           screenX: window.screenX + 100, screenY: window.screenY + 200 }));
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const item = document.getElementById("hune-folder-keep");
         const label = item?.getAttribute("label") ?? "";
         item?.doCommand();
         menu.hidePopup();
         return { label, ok: !!item };
       })();`,
      [keptId],
    );
    d.menu = menu;
    if (!menu.ok) {
      fail(
        'the folder\'s menu has no "Keep this folder"',
        menu,
        "blocks daily use",
      );
      return;
    }
    await sleep(1500);
    const pref = await chrome<string>(
      m,
      `return Services.prefs.getStringPref("hune.tabs.kept", "{}");`,
    );
    const kept = JSON.parse(pref)[keptId];
    d.kept = kept;
    if (!kept || kept.tabs?.length !== 2 || kept.name !== "Kept") {
      fail("a kept folder is not copied with its name and its two tabs", kept);
    }

    // Close the tabs of both folders: only the kept one stays, as a row.
    await chrome(
      m,
      `const keep = gBrowser.tabs[0];
       gBrowser.selectedTab = keep;
       for (const g of [...gBrowser.getAllTabGroups()]) {
         if (!["Kept", "Lost"].includes(g.label)) continue;
         for (const t of [...g.tabs]) gBrowser.removeTab(t, { animate: false });
       }`,
    );
    await sleep(2000);
    const closed = await rows();
    d.closedRows = closed;
    if (closed.length !== 1 || closed[0].id !== keptId) {
      fail(
        "closing a kept folder's tabs leaves no row for it (or a row for another folder)",
        closed,
      );
    }
    const open = await chrome<string[]>(
      m,
      `return gBrowser.getAllTabGroups().map((g) => g.label);`,
    );
    if (open.includes("Lost")) {
      fail("a folder not kept stays after its tabs close", open);
    }

    // Click the row: the folder opens again with its two tabs.
    await chrome(
      m,
      `document.querySelector("#hune-kept .hune-kept-row").click();`,
    );
    await sleep(2000);
    const back = await chrome<
      { label: string; tabs: number; urls: string[] } | null
    >(
      m,
      `const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
       return g ? { label: g.label, tabs: g.tabs.length,
         urls: g.tabs.map((t) => t.linkedBrowser.currentURI?.spec ?? "") } : null;`,
      [keptId],
    );
    d.reopened = back;
    if (!back || back.tabs !== 2 || back.label !== "Kept") {
      fail(
        "a click on a kept folder's row does not open it again with its tabs",
        back,
        "blocks daily use",
      );
    }
    if ((await rows()).length !== 0) {
      fail(
        "the row of a kept folder stays once the folder is open",
        await rows(),
      );
    }

    // Closed again, then a restart: the row is still there.
    await chrome(
      m,
      `gBrowser.selectedTab = gBrowser.tabs[0];
       const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
       for (const t of [...g.tabs]) gBrowser.removeTab(t, { animate: false });`,
      [keptId],
    );
    await sleep(2000);
  } finally {
    await quit(s);
  }

  s = await start(bin, { profile, prefs: PREFS });
  m = s.m;
  try {
    await sleep(4000);
    const after = await poll(rows, (v) => v.length > 0, 15);
    d.afterRestart = after;
    if (!after?.some((r) => r.name === "Kept")) {
      fail("a kept folder is gone after a restart", after, "blocks daily use");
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
    if (full.rowMark === "none" || full.rowMark === "normal") {
      fail("a sleeping tab has no sleep mark at the end of its row", full);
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
    // Hovered: the close button takes the icon's place (when the headless
    // window takes a pointer at all).
    const hover = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const t = window.__rc5Sleeper;
         const r = t.getBoundingClientRect();
         window.windowUtils.sendMouseEvent("mousemove", r.left + r.width / 2, r.top + r.height / 2, 0, 0, 0);
         await new Promise((x) => setTimeout(x, 500));
         const close = t.querySelector(".tab-close-button");
         const stack = t.querySelector(".tab-icon-stack");
         return { hovered: t.matches(":hover"),
           close: getComputedStyle(close).display, stack: getComputedStyle(stack).visibility };
       })();`,
    );
    d.hover = hover;
    if (hover.hovered) {
      if (hover.close === "none") {
        fail("hovered in icons only, a tab shows no close button", hover);
      }
      if (hover.stack !== "hidden") {
        fail(
          "hovered in icons only, the close button sits over the icon",
          hover,
        );
      }
    } else {d.hoverNote =
        "the headless window took no pointer: hover not judged";}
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
    await chrome(
      m,
      `gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0] + "/first"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      [base],
    );
    await sleep(2500);
    const before = await info();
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
