// SPDX-License-Identifier: MPL-2.0
//
// QA modules of hune/qa.ts for RC6 (Thomas's test of the RC5, the sidebar
// panel: docs/prd-rc6.md group B and O1 to O4). Each check starts a fresh
// profile in the sandbox of qa-sandbox.ts, headless.
//
//   sidebar-rc6   B1 one small gap under "New tab", full and icons only;
//                 B2 no New folder button, the panel's right-click menu has
//                 New tab and New folder first, New folder makes a folder;
//                 B3 that menu compact (rows, total height); B9 a folder's
//                 hover list capped; B10 no count on a folded folder in
//                 icons only; B11 the tab preview's size; O3 the close
//                 button of an icons-only tab waits for a rest.
//   space-editor  B4 one editor for a space: no theme panel, no "more
//                 options", the space menu has no other editor; the card
//                 holds name, icon, colour (with a free one) and theme, and
//                 a gradient chosen there is the space's theme. B13 the glow
//                 has the same size for two colours and after a reset.
//   tabs-rc6      B5 "Put to sleep" in the tab menu; B6 a tab dragged onto
//                 the page shows the left and right zones and splits; B7
//                 and O4 a folder's tabs: one light step, no guide (RC11,
//                 C1), no shadow on the selected one; O1 folders drawn in
//                 icons only and
//                 compact modes and back; folders stay where they are put,
//                 among loose tabs, after a move (the drag's own gesture is
//                 Firefox's: eyes); a black favicon on a light plate at
//                 night.
//   undo-toast    off by default: no toast; on: a closed tab gives "Tab
//                 closed" and Undo brings it back; a deleted folder gives
//                 "Folder X closed" and Undo brings it back with its name,
//                 colour, tabs and place.
//   folder-kept   (rewritten for RC6) a folder behaves like a tab: no
//                 "Keep"/pin entry; its last tab closing leaves it with a
//                 new tab; after navigating inside it and a restart, it is
//                 there with its tabs at their last address (O2); RC5's
//                 kept folders open once as plain folders.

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
        }</title><p>rc6 qa</p>`,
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
      tabs.push(gBrowser.addTrustedTab(base + "/" + name + i, { inBackground: true }));
    }
    await wait(1500);
    const g = gBrowser.addTabGroup(tabs, { label: name, insertBefore: tabs[0] });
    await wait(800);
    return g.id;
  })();`;

/** Switches the sidebar to a compact choice of the layout menu. */
const LAYOUT = `
  return (async () => {
    document.getElementById("hune-layout-compact-" + arguments[0])?.doCommand();
    await new Promise((r) => setTimeout(r, 1500));
    return document.getElementById("tabbrowser-tabs").hasAttribute("expanded");
  })();`;

// ------------------------------------------------------------ sidebar-rc6

export async function checkSidebarRc6(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("sidebar-rc6", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3000);
    await chrome(
      m,
      `gBrowser.addTrustedTab(arguments[0] + "/a", { inBackground: true });
       gBrowser.addTrustedTab(arguments[0] + "/b", { inBackground: true });`,
      [base],
    );
    await sleep(1500);

    // B1: the gap under "New tab" to the next row, full and icons only.
    const gap = () =>
      chrome<{ gap: number; next: string } | null>(
        m,
        `const nt = document.getElementById("vertical-tabs-newtab-button");
         if (!nt) return null;
         const bottom = nt.getBoundingClientRect().bottom;
         const rows = [...document.querySelectorAll("#tabbrowser-tabs .tabbrowser-tab:not([hidden]) .tab-background, #tabbrowser-tabs .tab-group-label-container")]
           .map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0 && r.top >= bottom - 1)
           .sort((a, b) => a.top - b.top);
         return rows.length ? { gap: Math.round(rows[0].top - bottom), next: String(rows[0].top) } : null;`,
      );
    const full = await gap();
    await chrome(m, LAYOUT, ["icons"]);
    const icons = await gap();
    await chrome(m, LAYOUT, ["off"]);
    d.newTabGap = { full, icons };
    for (const [mode, g] of [["full", full], ["icons only", icons]] as const) {
      if (!g) fail(`no row under "New tab" to measure (${mode})`, g);
      else if (g.gap < 2 || g.gap > 12) {
        fail(
          `the gap under "New tab" is ${g.gap} px (${mode}), not 2 to 12`,
          g,
        );
      }
    }
    if (full && icons && Math.abs(full.gap - icons.gap) > 3) {
      fail("the gap under New tab differs between full and icons only", {
        full,
        icons,
      });
    }

    // B2 and B3: no button; the panel's menu on an empty area of the panel
    // and on the New tab row; New folder works.
    const emptyArea = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const menu = document.getElementById("hune-layout-menu");
         if (!menu) return { error: "no panel menu" };
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         // A point of the panel under its last row: what a user right-clicks
         // when nothing is there. The runtime's sidebar-main listens on
         // #sidebar-container too, so the event goes through its handler.
         const box = document.getElementById("sidebar-container");
         const b = box.getBoundingClientRect();
         const rows = [...box.querySelectorAll(".tabbrowser-tab:not([hidden]), .tab-group-label-container, #vertical-tabs-newtab-button")]
           .map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0);
         const below = Math.max(b.top, ...rows.map((r) => r.bottom)) + 24;
         const x = b.left + b.width / 2;
         const y = Math.min(below, b.bottom - 60);
         let target = document.elementFromPoint(x, y);
         if (!target || !box.contains(target) || target.closest(".tabbrowser-tab, .tab-group-label-container, #hune-spaces, toolbarbutton, input")) target = box;
         target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true,
           button: 2, buttons: 2, clientX: x, clientY: y,
           screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y, view: window }));
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const out = { target: target.id || target.localName, state: menu.state,
           first: [...menu.children].filter((e) => !e.hidden).slice(0, 2).map((e) => e.id) };
         menu.hidePopup();
         await new Promise((ok) => setTimeout(ok, 300));
         return out;
       })();`,
    );
    d.panelMenuEmpty = emptyArea;
    if (emptyArea.error || emptyArea.state !== "open") {
      fail(
        "a right click on an empty area of the panel opens no menu",
        emptyArea,
        "blocks daily use",
      );
    }
    const menu = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const out = { button: !!document.getElementById("hune-folder-new") };
         const menu = document.getElementById("hune-layout-menu");
         if (!menu) return { ...out, error: "no panel menu" };
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         const nt = document.getElementById("vertical-tabs-newtab-button");
         nt.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
           screenX: window.screenX + 60, screenY: window.screenY + 160 }));
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const items = [...menu.children].filter((e) => !e.hidden && e.localName !== "menuseparator");
         const r = menu.getBoundingClientRect();
         out.state = menu.state;
         out.first = items.slice(0, 2).map((e) => e.id);
         out.ids = items.map((e) => e.id);
         out.height = Math.round(r.height);
         out.rows = items.filter((e) => e.getAttribute("type") === "radio" || e.id.startsWith("hune-panel"))
           .map((e) => Math.round(e.getBoundingClientRect().height));
         const before = gBrowser.getAllTabGroups().length;
         document.getElementById("hune-panel-new-folder")?.doCommand();
         menu.hidePopup();
         await new Promise((ok) => setTimeout(ok, 600));
         const editor = document.getElementById("hune-folder-editor");
         out.editor = !!editor;
         editor?.querySelector(".hfe-ok")?.click();
         await new Promise((ok) => setTimeout(ok, 1200));
         out.folders = gBrowser.getAllTabGroups().length - before;
         return out;
       })();`,
    );
    d.panelMenu = menu;
    if (menu.button) {
      fail("the New folder button is still next to New tab", menu);
    }
    if (menu.error || menu.state !== "open") {
      fail(
        "a right click on the New tab row opens no panel menu",
        menu,
        "blocks daily use",
      );
    } else {
      const first = menu.first as string[];
      if (
        first[0] !== "hune-panel-new-tab" ||
        first[1] !== "hune-panel-new-folder"
      ) {
        fail("the panel menu does not start with New tab, New folder", menu);
      }
      if (!(menu.ids as string[]).includes("hune-layout-compact-icons")) {
        fail("the panel menu has no compact options", menu);
      }
      // B3 after RC6: position, address bar and top bar wait in the
      // "Layout" submenu; the first level is 8 rows (about 290 px).
      if ((menu.height as number) > 360) {
        fail(`the panel menu is ${menu.height} px high (over 360)`, menu);
      }
      if ((menu.ids as string[]).length > 9) {
        fail(
          `the panel menu has ${(menu.ids as string[]).length} rows (over 9)`,
          menu.ids,
        );
      }
      if ((menu.rows as number[]).some((h) => h > 30)) {
        fail("the panel menu's rows are taller than 30 px", menu.rows);
      }
      if (!menu.editor || menu.folders !== 1) {
        fail("New folder of the panel menu made no folder", menu);
      }
    }

    // B9, B10: a folded folder of 30 tabs; icons only.
    const id = await chrome<string>(m, MAKE_FOLDER, [base, "Many", 30]);
    const folded = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         g.collapsed = true;
         document.getElementById("hune-layout-compact-icons")?.doCommand();
         await wait(1500);
         const count = g.querySelector(".hune-folder-count");
         const out = { countShown: !!count && getComputedStyle(count).display !== "none",
           expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded") };
         // The hover list: filled as Firefox fills it, opened by its label.
         const panel = document.getElementById("tabgroup-preview-panel");
         const content = document.getElementById("tabgroup-panel-content");
         if (panel && content) {
           content.replaceChildren(...g.tabs.map((t) => {
             const b = document.createXULElement("toolbarbutton");
             b.setAttribute("label", t.label);
             b.classList.add("subviewbutton", "subviewbutton-iconic", "group-preview-button");
             return b;
           }));
           const shown = new Promise((ok) => panel.addEventListener("popupshown", ok, { once: true }));
           panel.openPopup(g.labelElement ?? g, "topright topleft");
           await Promise.race([shown, wait(2000)]);
           out.preview = Math.round(panel.getBoundingClientRect().height);
           panel.hidePopup();
         }
         document.getElementById("hune-layout-compact-off")?.doCommand();
         await wait(1200);
         return out;
       })();`,
      [id],
    );
    d.folded = folded;
    if (!folded.expanded && folded.countShown) {
      fail("a folded folder shows its tab count in icons only", folded);
    }
    if (folded.preview === undefined) {
      d.previewNote = "no group preview panel in this build";
    } else if ((folded.preview as number) > 420) {
      fail(
        `a folder's hover list of 30 tabs is ${folded.preview} px high`,
        folded,
      );
    }

    // B11, O3: the tab preview's size; the close button's wait.
    await chrome(m, LAYOUT, ["icons"]);
    const sizes = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const p = document.getElementById("tab-preview-panel");
         const thumb = p?.querySelector(".tab-preview-thumbnail-container");
         const loose = [...document.querySelectorAll("#tabbrowser-tabs .tabbrowser-tab:not([pinned]):not([hidden])")].filter((t) => t.parentElement.localName !== "tab-group");
         const tab = loose.find((t) => t.selected) ?? (gBrowser.selectedTab = loose[0]);
         const close = tab.querySelector(".tab-close-button");
         const idle = getComputedStyle(close).transitionDelay;
         InspectorUtils.addPseudoClassLock(tab, ":hover");
         await new Promise((x) => setTimeout(x, 300));
         const delay = getComputedStyle(close).transitionDelay;
         const visibility = getComputedStyle(close).visibility;
         InspectorUtils.removePseudoClassLock(tab, ":hover");
         return { width: p ? getComputedStyle(p).getPropertyValue("--panel-width").trim() : null,
           thumb: thumb ? getComputedStyle(thumb).width : null,
           token: getComputedStyle(document.documentElement).getPropertyValue("--hune-close-delay").trim(),
           idle, delay, visibility, expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded") };
       })();`,
    );
    await chrome(m, LAYOUT, ["off"]);
    d.sizes = sizes;
    if (sizes.width !== null && sizes.width !== "232px") {
      fail("the tab preview is not the smaller one", sizes, "cosmetic");
    }
    const ms = (v: unknown) => {
      const t = String(v).split(",")[0].trim();
      return parseFloat(t) * (t.endsWith("ms") ? 1 : 1000);
    };
    if (
      !sizes.token || sizes.expanded || !(ms(sizes.delay) >= ms(sizes.token))
    ) {
      fail("the icons-only close button does not wait for a rest", sizes);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

// ------------------------------------------------------------ space-editor

/** The least the space card's scrim covers of the page (agent G1, RC6). */
export const SCRIM_MIN = 0.7;

/** The alpha of a computed colour: rgba(), rgb(), color(srgb … / a). */
export function scrimAlpha(colour: string): number {
  const slash = colour.match(/\/\s*([\d.]+)(%?)\s*\)$/);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const rgba = colour.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)$/);
  if (rgba) return Number(rgba[1]);
  if (/^(rgb|color)\(/.test(colour)) return 1;
  return 0;
}

export async function checkSpaceEditor(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("space-editor", what, JSON.stringify(got), sev));
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3500);
    const menu = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const menu = document.getElementById("hune-spaces-menu");
         if (!menu) return { error: "no space menu" };
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         document.querySelector("#hune-spaces .hune-spaces-name")?.click();
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const ids = [...menu.children].filter((e) => !e.hidden && e.localName === "menuitem").map((e) => e.id || e.getAttribute("label"));
         menu.hidePopup();
         return { ids };
       })();`,
    );
    d.menu = menu;
    const ids = (menu.ids as string[]) ?? [];
    if (menu.error) fail("no space menu", menu, "blocks daily use");
    if (ids.includes("hune-space-theme-menuitem")) {
      fail("the space menu still opens a second editor (theme panel)", ids);
    }

    const card = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         document.getElementById("hune-spaces-edit")?.doCommand();
         await wait(400);
         const c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
         if (!c) return { error: "no card" };
         const out = {
           panels: document.querySelectorAll("#hune-space-theme").length,
           more: !!c.querySelector(".hsc-more"),
           name: !!c.querySelector(".hsc-name"),
           icons: c.querySelectorAll(".hsc-icon").length,
           colours: c.querySelectorAll(".hsc-color").length,
           custom: !!c.querySelector(".hsc-color-custom"),
           kinds: [...c.querySelectorAll(".hsc-seg > button")].map((b) => b.dataset.key),
         };
         // The scrim behind the card: what it lets through of the page.
         const o = document.getElementById("hune-space-card");
         const cs = getComputedStyle(o);
         out.scrim = { background: cs.backgroundColor, opacity: cs.opacity, blur: cs.backdropFilter,
           theme: document.documentElement.getAttribute("hune-theme") };
         c.querySelector('.hsc-seg [data-key="gradient"]')?.click();
         await wait(100);
         c.requestSubmit();
         await wait(700);
         const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
         out.fills = Object.values(looks).map((l) => l.theme?.fill ?? null);
         out.root = document.documentElement.getAttribute("hune-space-theme");
         return out;
       })();`,
    );
    d.card = card;
    if (card.error) {
      fail("Edit space opens no card", card, "blocks daily use");
    } else {
      if (card.panels) fail("a theme panel opened beside the card", card);
      const scrim = card.scrim as { background: string; opacity: string };
      const cover = scrimAlpha(scrim.background) * Number(scrim.opacity);
      if (!(cover >= SCRIM_MIN)) {
        fail(
          `the space card's scrim covers ${
            cover.toFixed(2)
          } of the page (under ${SCRIM_MIN}): the new tab shows around the card`,
          card.scrim,
        );
      }
      if (card.more) fail('the card still has "More options"', card);
      if (
        !card.name || !(card.icons as number) || !card.custom ||
        (card.kinds as string[]).join() !== "plain,gradient,none"
      ) {
        fail("the card lacks name, icons, a free colour or the theme", card);
      }
      if (
        !(card.fills as (string | null)[]).includes("gradient") ||
        card.root !== "on"
      ) {
        fail("a gradient chosen in the card is not the space's theme", card);
      }
    }

    // B13: the glow's geometry for two colours, and after a reset.
    const glow = await chrome<Record<string, string>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const sidebar = document.getElementById("sidebar-container");
         const shape = () => getComputedStyle(sidebar).backgroundImage
           .replace(/(rgba?|color|oklab|color-mix)\\([^()]*(\\([^()]*\\)[^()]*)*\\)/g, "C")
           .replace(/#[0-9a-f]{3,8}/gi, "C");
         const set = (color, theme) => {
           const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
           for (const l of Object.values(looks)) {
             l.color = color;
             if (theme) l.theme = { fill: "plain", c1: color === "sky" ? "sky" : "sand", c2: "sand", glow: true, follow: true };
             else delete l.theme;
           }
           Services.prefs.setStringPref("hune.spaces.looks", JSON.stringify(looks));
         };
         set("sky", true); await wait(900);
         const a = shape();
         set("rose", true); await wait(900);
         const b = shape();
         set("dusk", false); await wait(900);
         const reset = shape();
         return { a, b, reset,
           body: getComputedStyle(document.body).backgroundImage.includes("radial-gradient") ? "radial" : "none" };
       })();`,
    );
    d.glow = glow;
    if (glow.a !== glow.b) {
      fail("the glow's size changes with the colour", glow);
    }
    if (glow.reset !== glow.a) {
      fail("after a reset the glow does not come back to the same size", glow);
    }
    if (glow.body === "radial") {
      fail("a second glow is still painted over the window", glow);
    }
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------ tabs-rc6

export async function checkTabsRc6(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("tabs-rc6", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  try {
    await sleep(3000);

    // B5: "Put to sleep" in the tab menu.
    const asleep = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const menu = document.getElementById("tabContextMenu");
         // A real right click on the tab's row (trusted, hit-tested), so the
         // menu's tab is this one; openPopup without a trigger left the menu
         // on the selected tab.
         const rightClick = async (tab) => {
           tab.scrollIntoView?.({ block: "nearest" });
           await wait(200);
           const r = tab.getBoundingClientRect();
           const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
           const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
           // Firefox 161 dropped windowUtils.sendMouseEvent.
           const send = (type, buttons) =>
             window.synthesizeMouseEvent(type, x, y, { button: 2, buttons, clickCount: 1 },
               { toWindow: true, isAsyncEnabled: false });
           send("mousedown", 2);
           send("contextmenu", 2);
           send("mouseup", 0);
           await Promise.race([shown, wait(3000)]);
         };
         const sleepIt = async (tab) => {
           await rightClick(tab);
           const item = document.getElementById("hune-tab-sleep");
           const out = { state: menu.state, item: !!item, hidden: item?.hidden ?? null,
             label: item?.getAttribute("label"), menuTab: TabContextMenu.contextTab === tab };
           item?.doCommand();
           menu.hidePopup();
           // The unload asks the page first: wait for it, up to 8 s.
           for (let i = 0; i < 40 && !tab.hasAttribute("pending"); i++) await wait(200);
           out.pending = tab.hasAttribute("pending");
           out.selected = tab.selected;
           return out;
         };
         const t = gBrowser.addTrustedTab(arguments[0] + "/sleepy", { inBackground: true });
         await wait(1800);
         const out = await sleepIt(t);
         // The tab in front: another one comes forward, then it sleeps.
         const front = gBrowser.addTrustedTab(arguments[0] + "/front");
         gBrowser.selectedTab = front;
         await wait(1800);
         out.front = await sleepIt(front);
         return out;
       })();`,
      [base],
    );
    d.sleep = asleep;
    if (!asleep.item || asleep.hidden) {
      fail('the tab menu has no "Put to sleep"', asleep, "blocks daily use");
    } else if (!asleep.pending) {
      fail('"Put to sleep" left the tab awake', asleep);
    }
    const front = asleep.front as Record<string, unknown> | undefined;
    if (!front?.pending || front.selected) {
      fail('"Put to sleep" on the tab in front left it awake', front);
    }

    // B6: a tab dragged onto the page: two zones, a split.
    const split = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const front = gBrowser.addTrustedTab(arguments[0] + "/front");
         gBrowser.selectedTab = front;
         const dragged = gBrowser.addTrustedTab(arguments[0] + "/dragged", { inBackground: true });
         await wait(1800);
         const TYPE = "application/x-moz-tabbrowser-tab";
         const out = { pref: Services.prefs.getBoolPref("hune.splitView.dragToSplitCreate.enabled", false) };
         let dt;
         try {
           dt = new DataTransfer();
           dt.mozSetDataAt(TYPE, dragged, 0);
         } catch (e) { return { ...out, error: "no synthetic DataTransfer: " + e }; }
         const panels = document.getElementById("tabbrowser-tabpanels");
         const r = panels.getBoundingClientRect();
         const ev = (type, target, x) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true,
           dataTransfer: dt, clientX: x, clientY: r.top + r.height / 2 }));
         out.types = Array.from(dt.types);
         if (!out.types.includes(TYPE)) return { ...out, error: "the synthetic drag carries no tab type" };
         ev("dragstart", dragged, 0);
         // The overlay lives 150 ms past the last dragover: look for it
         // right after each one, and keep dragging while we look.
         const overlayAt = async (x) => {
           for (let i = 0; i < 8; i++) {
             ev("dragover", panels, x);
             const o = document.getElementById("floorp-split-drop-overlay");
             if (o?.getAttribute("data-active-zone")) return o;
             await wait(40);
           }
           return document.getElementById("floorp-split-drop-overlay");
         };
         let overlay = await overlayAt(r.left + r.width * 0.25);
         const zone = (k) => overlay?.querySelector('[data-zone="' + k + '"]');
         const vis = (e) => !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0;
         out.overlay = !!overlay;
         out.left = overlay?.getAttribute("data-active-zone") ?? null;
         out.leftWidth = zone("left") ? Math.round(zone("left").getBoundingClientRect().width / r.width * 100) : null;
         out.topShown = vis(zone("top")) || vis(zone("bottom"));
         out.newWindow = vis(document.getElementById("floorp-new-window-drop-zone"));
         overlay = await overlayAt(r.left + r.width * 0.6);
         out.right = overlay?.getAttribute("data-active-zone") ?? null;
         ev("drop", panels, r.left + r.width * 0.6);
         ev("dragend", dragged, 0);
         await wait(1500);
         out.split = !!dragged.splitview || !!gBrowser.activeSplitView;
         return out;
       })();`,
      [base],
    );
    d.split = split;
    if (split.error) {
      d.splitNote = "the synthetic drag could not be built here: eyes";
    } else if (!split.overlay) {
      // Synthetic events reached the handler (the drop below is judged) but
      // the overlay could not be seen while dragging: the zones need eyes.
      d.splitNote = "no drop overlay under a synthetic drag: eyes";
      if (!split.split) fail("dropping on the right half made no split", split);
    } else {
      if (!split.pref) fail("drag to split is off by default", split);
      if (split.left !== "left" || split.right !== "right") {
        fail(
          "dragging a tab over the page does not show the left and right zones",
          split,
        );
      }
      if (split.topShown || split.newWindow) {
        fail(
          "the drop overlay shows more than the left and right zones",
          split,
        );
      }
      if ((split.leftWidth as number) < 40) {
        fail("the left zone is not about half of the page", split);
      }
      if (!split.split) fail("dropping on the right half made no split", split);
    }

    // B7 and O4: a folder's tabs; O1: folders through the layouts.
    const id = await chrome<string>(m, MAKE_FOLDER, [base, "Client", 3]);
    const guide = await chrome<Record<string, unknown>>(
      m,
      `const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
       g.collapsed = false;
       gBrowser.selectedTab = g.tabs[1];
       const icon = g.querySelector(".hune-folder-icon")?.getBoundingClientRect();
       const fav = g.tabs[0].querySelector(".tab-icon-stack").getBoundingClientRect();
       const after = getComputedStyle(g.tabs[0].querySelector(".tab-stack"), "::after");
       const sel = getComputedStyle(g.tabs[1].querySelector(".tab-background"));
       return { step: icon ? Math.round(fav.left - icon.left) : null,
         guide: after.content !== "none" && parseFloat(after.width) <= 3,
         shadow: sel.boxShadow };`,
      [id],
    );
    d.guide = guide;
    // RC11 (C1, Thomas, 2026-12-09): the guide is gone and the step alone
    // tells a folder's tabs, one light step (folder-corners' 4 to 20 px;
    // folders.css sets 12). RC6 wanted 10 px at most beside a guide.
    if (
      guide.step !== null &&
      ((guide.step as number) < 4 || (guide.step as number) > 20)
    ) {
      fail(`a folder's tabs step in ${guide.step} px (not 4 to 20)`, guide);
    }
    if (guide.guide) fail("a folder's tabs still have a guide", guide);
    if (guide.shadow !== "none") {
      fail("the selected tab in a folder has a shadow", guide);
    }

    const shown = () =>
      chrome<{ h: number; away: boolean }>(
        m,
        `const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const box = g?.querySelector(".tab-group-label-container");
         return { h: box ? Math.round(box.getBoundingClientRect().height) : -1, away: !!g?.hasAttribute("hune-folder-away") };`,
        [id],
      );
    const seen: Record<string, unknown> = {};
    for (const mode of ["icons", "sidebar", "off", "icons", "off"]) {
      await chrome(m, LAYOUT, [mode]);
      if (mode === "sidebar") {
        await chrome(
          m,
          `document.documentElement.setAttribute("hune-sidebar-peek", "");`,
        );
        await sleep(600);
      }
      const v = await shown();
      seen[mode + Object.keys(seen).length] = v;
      if (v.h <= 0 || v.away) {
        fail(`the folder vanished in the "${mode}" layout (O1)`, v);
      }
    }
    d.compactFolders = seen;

    // A folder stays where it is put among loose tabs.
    const order = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const loose = gBrowser.tabs.filter((t) => !t.pinned && !t.group && !t.hidden);
         if (loose.length < 2) return { error: "not enough loose tabs" };
         gBrowser.moveTabTo(g, { tabIndex: gBrowser.tabs.indexOf(loose[loose.length - 1]) });
         await wait(1500);
         const before = gBrowser.tabs.indexOf(g.tabs[0]);
         const looseBefore = gBrowser.tabs.slice(0, before).filter((t) => !t.pinned && !t.group).length;
         await wait(1500);
         return { before, after: gBrowser.tabs.indexOf(g.tabs[0]), looseBefore };
       })();`,
      [id],
    );
    d.order = order;

    // A black favicon gets the light plate at night (agent L's plate).
    const plate = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         Services.prefs.setStringPref("hune.theme.mode", "night");
         const t = gBrowser.addTrustedTab(arguments[0] + "/black", { inBackground: true });
         await wait(1500);
         gBrowser.setIcon(t, "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='black'/></svg>"));
         await wait(1200);
         const img = t.querySelector(".tab-icon-image");
         return { marked: t.hasAttribute("hune-dark-icon"),
           plate: img ? getComputedStyle(img).backgroundColor : null };
       })();`,
      [base],
    );
    d.plate = plate;
    if (!plate.marked || plate.plate === "rgba(0, 0, 0, 0)") {
      fail("a black favicon has no light plate at night", plate);
    }
    if (order.error) d.orderNote = order.error;
    else if (order.before !== order.after || !(order.looseBefore as number)) {
      fail("a folder moved among loose tabs jumps back", order);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

// ------------------------------------------------------------ undo-toast

export async function checkUndoToast(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("undo-toast", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  const s: Session = await start(bin, { prefs: PREFS });
  const m = s.m;
  const closeOne = (name: string) =>
    chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const t = gBrowser.addTrustedTab(arguments[0] + "/" + arguments[1], { inBackground: true });
         await wait(1800);
         gBrowser.removeTab(t, { animate: false });
         await wait(500);
         const toast = document.getElementById("hune-undo-toast");
         return { toast: !!toast && !toast.classList.contains("closing"),
           text: toast?.querySelector(".hune-undo-text")?.textContent ?? "",
           pos: toast ? (() => { const r = toast.getBoundingClientRect(); return { right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom) }; })() : null };
       })();`,
      [base, name],
    );
  try {
    await sleep(3000);
    const off = await closeOne("off");
    d.off = off;
    if (off.toast) fail("a toast shows with the setting off", off);

    await chrome(
      m,
      `Services.prefs.setBoolPref("hune.tabs.undoClose", true);`,
    );
    const on = await closeOne("undo-me");
    d.on = on;
    if (!on.toast || on.text !== "Tab closed") {
      fail('no "Tab closed" toast after a close', on, "blocks daily use");
    } else {
      const pos = on.pos as { right: number; bottom: number };
      if (pos.right > 60 || pos.bottom > 60) {
        fail("the toast is not at the bottom right", on, "cosmetic");
      }
      const back = await chrome<Record<string, unknown>>(
        m,
        `return (async () => {
           document.querySelector("#hune-undo-toast .hune-undo-button").click();
           await new Promise((r) => setTimeout(r, 1500));
           return { back: gBrowser.tabs.some((t) => (t.linkedBrowser?.currentURI?.spec ?? "").endsWith("/undo-me")) };
         })();`,
      );
      d.tabBack = back;
      if (!back.back) fail("Undo did not bring the tab back", back);
    }
    const gone = await chrome<boolean>(
      m,
      `return (async () => {
         await new Promise((r) => setTimeout(r, 4500));
         return !document.getElementById("hune-undo-toast");
       })();`,
    );
    if (!gone) fail("the toast stays instead of going on its own", gone);

    // A folder: deleted from its menu, brought back whole.
    const id = await chrome<string>(m, MAKE_FOLDER, [base, "Client", 3]);
    const folder = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const color = getComputedStyle(g).getPropertyValue("--hune-folder").trim();
         const index = gBrowser.tabs.indexOf(g.tabs[0]);
         // The pages' own titles first: on a slow runner a background tab can
         // still show its address after the folder is made, and a title that
         // never came is not one that was lost.
         for (let i = 0; i < 40 && !g.tabs.every((t) => t.label.startsWith("qa ")); i++) await wait(250);
         // Asleep, as a folded folder's tabs are (verifier, 016): their
         // titles come from the session only.
         try { await gBrowser.explicitUnloadTabs(g.tabs); } catch (e) {}
         await wait(800);
         const titles = g.tabs.map((t) => t.label);
         const menu = document.getElementById("hune-folder-menu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         g.labelElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
           screenX: window.screenX + 100, screenY: window.screenY + 200 }));
         await Promise.race([shown, wait(3000)]);
         document.getElementById("hune-folder-delete")?.doCommand();
         menu.hidePopup();
         await wait(1500);
         const toast = document.getElementById("hune-undo-toast");
         const out = { color, index, titles, gone: !g.isConnected,
           text: toast?.querySelector(".hune-undo-text")?.textContent ?? "" };
         toast?.querySelector(".hune-undo-button")?.click();
         await wait(2500);
         const back = gBrowser.getAllTabGroups().find((x) => x.label === "Client");
         out.back = back ? { tabs: back.tabs.length,
           color: getComputedStyle(back).getPropertyValue("--hune-folder").trim(),
           index: gBrowser.tabs.indexOf(back.tabs[0]),
           urls: back.tabs.map((t) => t.linkedBrowser?.currentURI?.spec ?? ""),
           titles: back.tabs.map((t) => t.label) } : null;
         return out;
       })();`,
      [id],
    );
    d.folder = folder;
    if (!folder.gone) fail("the folder's delete entry left it there", folder);
    if (folder.text !== "Folder Client closed") {
      fail('no "Folder Client closed" toast', folder);
    }
    const back = folder.back as
      | { tabs: number; color: string; index: number; titles: string[] }
      | null;
    if (!back || back.tabs !== 3) {
      fail("Undo did not bring the folder back with its 3 tabs", folder);
    } else {
      // RC6 (G3): each tab comes back under its own title, not "New tab".
      const before = folder.titles as string[];
      if (
        before.some((t) => !t.startsWith("qa ")) ||
        JSON.stringify(back.titles) !== JSON.stringify(before)
      ) {
        fail("a tab of the undone folder lost its title", folder);
      }
      if (back.color !== folder.color) {
        fail("the folder came back in another colour", folder);
      }
      if (back.index !== folder.index) {
        fail("the folder came back somewhere else", folder);
      }
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

// ------------------------------------------------------------ folder-kept

export async function checkFolderStays(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(finding("folder-kept", what, JSON.stringify(got), sev));
  const { server, base } = pageServer();
  // RC5 left a kept folder, closed, in its pref.
  const rc5 = JSON.stringify({
    "rc5-kept": {
      name: "Old",
      color: "#4C8CC4",
      icon: "star",
      space: null,
      tabs: [{ url: `${base}/old0`, title: "old" }],
    },
  });
  let s: Session = await start(bin, {
    prefs: { ...PREFS, "hune.tabs.kept": rc5 },
  });
  let m = s.m;
  const profile = s.profile;
  try {
    await sleep(3500);
    const migrated = await chrome<Record<string, unknown>>(
      m,
      `return { folders: gBrowser.getAllTabGroups().map((g) => g.label),
         pref: Services.prefs.getStringPref("hune.tabs.kept", "{}"),
         pins: document.querySelectorAll(".hune-folder-pin, #hune-kept .hune-kept-row").length };`,
    );
    d.migrated = migrated;
    if (!(migrated.folders as string[]).includes("Old")) {
      fail("a folder kept by RC5 is not open as a folder", migrated);
    }
    if (migrated.pref !== "{}") {
      fail("RC5's kept copy is not emptied", migrated);
    }
    if (migrated.pins) fail("a pin or kept row is still drawn", migrated);

    const id = await chrome<string>(m, MAKE_FOLDER, [base, "Client", 2]);
    const menu = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const menu = document.getElementById("hune-folder-menu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         g.labelElement.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
           screenX: window.screenX + 100, screenY: window.screenY + 200 }));
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const ids = [...menu.children].map((e) => e.id);
         menu.hidePopup();
         return { ids };
       })();`,
      [id],
    );
    d.menu = menu;
    if ((menu.ids as string[]).some((x) => /keep|pin/.test(x))) {
      fail("the folder menu still has a keep or pin entry", menu);
    }

    // Navigate inside the folder (O2), then close all its tabs but one.
    const nav = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const g = gBrowser.getAllTabGroups().find((x) => x.id === arguments[0]);
         const t = g.tabs[0];
         t.linkedBrowser.loadURI(Services.io.newURI(arguments[1] + "/moved-on"), {
           triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         await wait(2000);
         gBrowser.selectedTab = gBrowser.tabs.find((x) => !x.group) ?? gBrowser.selectedTab;
         // Its last tab closing: the folder stays, with a new tab.
         const one = gBrowser.addTrustedTab(arguments[1] + "/last", { inBackground: true });
         await wait(1200);
         const solo = gBrowser.addTabGroup([one], { label: "Solo", insertBefore: one });
         await wait(600);
         gBrowser.removeTab(one, { animate: false });
         await wait(1200);
         const still = gBrowser.getAllTabGroups().find((x) => x.label === "Solo");
         return { url: t.linkedBrowser.currentURI.spec, solo: still ? still.tabs.length : 0 };
       })();`,
      [id, base],
    );
    d.nav = nav;
    if (!nav.solo) {
      fail(
        "a folder vanished when its last tab closed",
        nav,
        "blocks daily use",
      );
    }
  } finally {
    await quit(s);
  }

  s = await start(bin, { profile, prefs: PREFS });
  m = s.m;
  try {
    await sleep(4000);
    const after = await poll(
      () =>
        chrome<{ label: string; urls: string[] }[]>(
          m,
          `return gBrowser.getAllTabGroups().map((g) => ({ label: g.label,
             urls: g.tabs.map((t) => t.linkedBrowser?.currentURI?.spec || SessionStore.getLazyTabValue?.(t, "url") || JSON.parse(SessionStore.getTabState(t)).entries?.at(-1)?.url || "") }));`,
        ),
      (v) => v.some((g) => g.label === "Client"),
      15,
    );
    d.afterRestart = after;
    const client = after?.find((g) => g.label === "Client");
    if (!client) {
      fail("a folder is gone after a restart", after, "blocks daily use");
    } else if (!client.urls.some((u) => u.endsWith("/moved-on"))) {
      fail(
        "after a restart the folder's tab is not where it was navigated (O2)",
        client,
      );
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
