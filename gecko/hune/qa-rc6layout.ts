// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: layout and system after the RC5 test (RC6,
// agent L; docs/prd-rc6.md).
//   ctrlb-cycle        Ctrl+B walks shown -> sidebar hidden -> sidebar and
//                      top bar hidden -> shown, twice; the peeking sidebar's
//                      rows sit where the full sidebar's do; nothing is left
//                      offset after the cycle (B14).
//   icons-only-return  icons only that came with a window resize goes back
//                      to the full sidebar when the window grows (B15).
//   compact-topbar     compact "full", floating (RC14: hune.compact.sidebarMode
//                      "float"): the peeking top bar is a rounded
//                      card and the page card does not move (C1); it comes
//                      out of the window's top edge with the peeking
//                      sidebar's inset (RC10, C1); its bottom straight with
//                      two inverse corners under it (RC11, B2).
//   sidebar-urlbar     address in the sidebar with the bookmarks bar shown:
//                      no band above it, its edges and height are a tab
//                      row's (C2, C3).
//   window-default     a new profile's first window is 1080 px wide or more
//                      (or maximised on a narrower screen) (C4).
//   resize-gaps        at 1000, 1280 and 1700 px the gaps between the tab
//                      rows, the page card and the window's edge stay (C5).
//   rdm-close          responsive design mode closed: no notice of it left
//                      over the page, the page takes its area again (E3).
//   newtab-icon-plate  at night a dark site icon on the new tab sits on a
//                      light plate (contrast 4.5:1 or more) (D1).
//   favicons-auto      bookmarked sites with no icon get one from the
//                      background pass, local fixture server, no click (D2);
//                      a site known from the history only is never asked.
//   popup-hover        while a menu is open the rows under it show no hover;
//                      the toast layer is the top one (O5).
//   sites-theme        web pages follow Hune's day and night; the setting
//                      off hands them back to the system (G1).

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

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const THEME = "browser-features/chrome/common/hune-theme";

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (s: Session) => Promise<void>,
): Promise<void> {
  const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s);
  } finally {
    await quit(s);
  }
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
  const k = mk(key, code, KeyboardEvent["DOM_VK_" + vk]);
  for (const h of held) tip.keydown(h);
  tip.keydown(k); tip.keyup(k);
  for (const h of held.reverse()) tip.keyup(h);
  return true;
`;

/** Where things are: the first tab row, the page card, the compact state. */
const LAYOUT = `
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
  const tab = document.querySelector("#vertical-tabs .tabbrowser-tab:not([hidden]) .tab-background");
  const root = document.documentElement;
  const sb = document.getElementById("sidebar-container");
  return {
    tab: r(tab), card: r(document.getElementById("tabbrowser-tabbox")),
    sidebar: r(sb), toolbox: r(document.getElementById("navigator-toolbox")),
    enabled: Services.prefs.getBoolPref("hune.compact.enabled", false),
    mode: Services.prefs.getStringPref("hune.compact.mode", ""),
    motion: root.getAttribute("hune-layout-motion"),
    margin: sb ? getComputedStyle(sb).marginInlineStart : "",
    win: window.innerWidth,
  };
`;

interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
  w: number;
  h: number;
}
interface Layout {
  tab: Box | null;
  card: Box | null;
  sidebar: Box | null;
  toolbox: Box | null;
  enabled: boolean;
  mode: string;
  motion: string | null;
  margin: string;
  win: number;
}

const near = (a: number | undefined, b: number | undefined, px = 1.5) =>
  a !== undefined && b !== undefined && Math.abs(a - b) <= px;

/** B14. */
export async function checkCtrlBCycle(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "ctrlb-cycle",
        what,
        JSON.stringify(got),
        "visible bug",
        `${THEME}/index.ts`,
      ),
    );
  await withHune(bin, { "hune.compact.enabled": false }, async ({ m }) => {
    await run(m, `gBrowser.addTrustedTab("about:blank"); return true;`);
    await sleep(1000);
    const layout = () => run<Layout>(m, LAYOUT);
    const press = async () => {
      await run(m, KEY, ["b", "KeyB", "B", ["ctrl"]]);
      await sleep(900);
    };
    const first = await layout();
    d.first = first;
    const want = [
      { enabled: true, mode: "left" },
      { enabled: true, mode: "full" },
      { enabled: false, mode: "full" },
    ];
    for (let round = 0; round < 2; round++) {
      for (const [i, step] of want.entries()) {
        await press();
        const now = await layout();
        d[`round ${round} step ${i}`] = now;
        if (now.enabled !== step.enabled || now.mode !== step.mode) {
          bad(`Ctrl+B step ${i + 1} is not ${JSON.stringify(step)}`, now);
          return;
        }
        if (step.enabled) {
          await run(
            m,
            `document.documentElement.setAttribute("hune-sidebar-peek", ""); return true;`,
          );
          await sleep(900);
          const peek = await layout();
          d[`round ${round} step ${i} peek`] = peek;
          if (
            !near(peek.tab?.l, first.tab?.l) || !near(peek.tab?.w, first.tab?.w)
          ) {
            bad(
              "the peeking sidebar's tab rows are not where they are in the full sidebar",
              {
                full: first.tab,
                peek: peek.tab,
              },
            );
          }
          // RC11 (B3): the rows keep a half gap from both edges of the card.
          if (
            !peek.tab || !peek.sidebar || peek.tab.l - peek.sidebar.l < 3 ||
            peek.sidebar.r - peek.tab.r < 3
          ) {
            bad("the peeking sidebar's tab rows touch its edges", {
              panel: peek.sidebar,
              tab: peek.tab,
            });
          }
          await run(
            m,
            `document.documentElement.removeAttribute("hune-sidebar-peek"); gBrowser.selectedBrowser.focus(); return true;`,
          );
          await sleep(600);
        }
      }
      const back = await layout();
      if (
        !near(back.tab?.l, first.tab?.l) ||
        !near(back.card?.l, first.card?.l) ||
        !near(back.card?.t, first.card?.t) || back.motion ||
        back.margin !== first.margin
      ) {
        bad("after a full Ctrl+B cycle the layout is not where it was", {
          first,
          back,
        });
      }
    }
  });
}

/** B15. */
export async function checkIconsOnlyReturn(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "icons-only-return",
        what,
        JSON.stringify(got),
        "visible bug",
        `${THEME}/narrow.ts`,
      ),
    );
  const ICONS =
    `const t = document.getElementById("tabbrowser-tabs"); return t.getAttribute("orient") === "vertical" && !t.hasAttribute("expanded");`;
  await withHune(bin, {}, async ({ m }) => {
    d.start = await run<boolean>(m, ICONS);
    // Narrow, then wide again: the sidebar is full at the end.
    for (const width of [640, 900, 1440]) {
      await m.send("WebDriver:SetWindowRect", { width, height: 900 });
      await sleep(900);
      d[`icons at ${width}`] = await run<boolean>(m, ICONS);
    }
    if (d["icons at 1440"]) {
      bad("the sidebar stays icons only after a narrow window", d);
    }
    // The engine collapses it in the middle of a resize: it comes back.
    await m.send("WebDriver:SetWindowRect", { width: 900, height: 900 });
    await sleep(600);
    await run(
      m,
      `window.dispatchEvent(new Event("resize"));
       const s = SidebarController.getUIState();
       return SidebarController.updateUIState({ ...s, launcherExpanded: false }).then(() => true);`,
    );
    await sleep(600);
    d.collapsed = await run<boolean>(m, ICONS);
    d.auto = await run<boolean>(
      m,
      `return document.documentElement.hasAttribute("hune-icons-only-auto");`,
    );
    await m.send("WebDriver:SetWindowRect", { width: 1440, height: 900 });
    const back = await poll(
      () => run<boolean>(m, ICONS),
      (v) => v === false,
      5,
    );
    d.afterGrow = back;
    if (d.collapsed && back) {
      bad("icons only from a resize does not go back when the window grows", d);
    }
    // One the user asked for (no resize around it) stays.
    await sleep(1200);
    await run(
      m,
      `const s = SidebarController.getUIState();
       return SidebarController.updateUIState({ ...s, launcherExpanded: false }).then(() => true);`,
    );
    await sleep(400);
    await m.send("WebDriver:SetWindowRect", { width: 1500, height: 900 });
    await sleep(900);
    d.userChoice = await run<boolean>(m, ICONS);
    if (!d.userChoice) {
      bad("icons only chosen by the user is undone by a resize", d);
    }
  });
}

/** C1. */
export async function checkCompactTopbar(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "compact-topbar",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  await withHune(
    bin,
    // RC14 (U4): the floating look; pushing is checked by compact-margins
    // and topbar-push.
    {
      "hune.compact.enabled": true,
      "hune.compact.mode": "full",
      "hune.compact.sidebarMode": "float",
    },
    async ({ m }) => {
      await sleep(1000);
      const before = await run<Layout>(m, LAYOUT);
      await run(
        m,
        `document.documentElement.setAttribute("hune-topbar-peek", ""); return true;`,
      );
      await sleep(900);
      const peek = await run<Layout>(m, LAYOUT);
      // Each corner of the visible bar: its own radius, and no child painting
      // a square corner over it (a child with a background reaching the
      // corner and no radius of its own).
      const style = await run<{
        radii: number[];
        bg: string;
        squareKids: string[];
        under: { content: string; top: string; height: string; bg: string };
      }>(
        m,
        `const t = document.getElementById("navigator-toolbox"); const cs = getComputedStyle(t);
         const radii = ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"]
           .map((k) => parseFloat(cs[k]) || 0);
         const tb = t.getBoundingClientRect();
         const squareKids = [...t.querySelectorAll("*")].filter((e) => {
           const c = getComputedStyle(e);
           if (c.display === "none" || c.visibility === "hidden") return false;
           const painted = !/rgba\\(0, 0, 0, 0\\)|transparent/.test(c.backgroundColor) || c.backgroundImage !== "none";
           if (!painted) return false;
           const b = e.getBoundingClientRect();
           const corner = (b.left <= tb.left + 1 || b.right >= tb.right - 1) && (b.top <= tb.top + 1 || b.bottom >= tb.bottom - 1);
           return corner && b.width > 0 && b.height > 0 && (parseFloat(c.borderTopLeftRadius) || 0) < 4 && (parseFloat(c.borderBottomRightRadius) || 0) < 4;
         }).map((e) => e.id || e.localName);
         const a = getComputedStyle(t, "::after");
         const under = { content: a.content, top: a.top, height: a.height, bg: a.backgroundImage };
         return { radii, bg: cs.backgroundColor, squareKids, under };`,
      );
      d.before = before;
      d.peek = peek;
      d.style = style;
      // RC11 (B2, 2026-12-09): the bar's rounded bottom corners cut the page
      // with a notch. Its top corners stay round, its bottom is straight and
      // the page gets rounded top corners instead: two inverse corners of
      // 16 px hang under the bar (compact.css). Replaces RC10's "16 px on
      // all four corners".
      const [tl, tr, br, bl] = style.radii;
      if (style.radii.length !== 4 || tl < 16 || tr < 16 || br || bl) {
        bad(
          "the peeking top bar is not rounded at 16 px on top and straight at the bottom",
          style.radii,
        );
      }
      const u = style.under;
      if (
        !u || u.content === "none" || parseFloat(u.height) < 16 ||
        !/radial-gradient[\s\S]*radial-gradient/.test(u.bg) ||
        (!!peek.toolbox && Math.abs(parseFloat(u.top) - peek.toolbox.h) > 1)
      ) {
        bad(
          "no inverse corners under the peeking top bar: the page's top corners are square",
          u,
        );
      }
      if (style.squareKids.length) {
        bad(
          "something in the peeking top bar paints a square corner over its rounding",
          style.squareKids,
        );
      }
      // RC10 (C1): not a pill floating inside the page card any more: it
      // comes out of the window's top edge as the peeking sidebar comes out
      // of its side edge, the same inset from that edge and from the
      // window's sides as the sidebar has from the window's side.
      const tb = peek.toolbox;
      await run(
        m,
        `document.documentElement.setAttribute("hune-sidebar-peek", ""); return true;`,
      );
      await sleep(900);
      const side = await run<Layout>(m, LAYOUT);
      await run(
        m,
        `document.documentElement.removeAttribute("hune-sidebar-peek"); return true;`,
      );
      const inset = side.sidebar?.l;
      d.edges = tb
        ? { top: tb.t, left: tb.l, right: peek.win - tb.r, sidebar: inset }
        : null;
      if (!tb || inset === undefined) {
        bad("no top bar or peeking sidebar to measure", { peek, side });
      } else if (
        !near(tb.t, inset) || !near(tb.l, inset) ||
        !near(peek.win - tb.r, inset)
      ) {
        bad(
          "the peeking top bar does not come out of the window's edge as the sidebar does (same inset from the top and both sides)",
          d.edges,
        );
      }
      if (
        !peek.toolbox || peek.toolbox.l < 2 || peek.toolbox.r > peek.win - 2
      ) {
        bad("the peeking top bar touches the window's sides", peek.toolbox);
      }
      if (
        !near(before.card?.t, peek.card?.t) ||
        !near(before.card?.l, peek.card?.l)
      ) {
        bad("the page card moves when the top bar peeks", {
          before: before.card,
          peek: peek.card,
        });
      }
      if (!peek.toolbox || peek.toolbox.t < 0) {
        bad("the peeking top bar is not wholly in the window", peek.toolbox);
      }
    },
  );
}

/** C2, C3. */
export async function checkSidebarUrlbar(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (
    what: string,
    got: unknown,
    where = "hune/chrome/theme/topbar.css",
  ) =>
    f.push(
      finding(
        "sidebar-urlbar",
        what,
        JSON.stringify(got),
        "visible bug",
        where,
      ),
    );
  await withHune(
    bin,
    {
      "hune.urlbar.position": "sidebar",
      "browser.toolbars.bookmarks.visibility": "always",
    },
    async ({ m }) => {
      await run(
        m,
        `const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
         return PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/", title: "Example" }).then(() => true);`,
      );
      for (const side of [true, false]) {
        await run(
          m,
          `Services.prefs.setBoolPref("sidebar.position_start", arguments[0]); return true;`,
          [side],
        );
        await sleep(1500);
        const g = await run<Record<string, Box | boolean | null>>(
          m,
          `const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
           return {
             nav: r(document.getElementById("nav-bar")),
             marks: r(document.getElementById("PersonalToolbar")),
             head: r(document.getElementById("hune-sidebar-head")),
             field: r(document.querySelector("#hune-sidebar-urlbar #urlbar")),
             tab: r(document.querySelector("#vertical-tabs .tabbrowser-tab:not([hidden]) .tab-background")),
             rises: document.documentElement.hasAttribute("hune-sidebar-rises"),
           };`,
        );
        const name = side ? "left" : "right";
        d[name] = g;
        const nav = g.nav as Box | null;
        const head = g.head as Box | null;
        const field = g.field as Box | null;
        const tab = g.tab as Box | null;
        const marks = g.marks as Box | null;
        if (!head || !field || !tab || !nav) {
          bad(`${name}: the sidebar's address field is not measurable`, g);
          continue;
        }
        // C2: the head starts where the bookmarks row starts, not under it.
        if (marks && marks.h > 4 && head.t - nav.b > 4) {
          bad(
            `${name}: an empty band of ${
              Math.round(head.t - nav.b)
            } px above the address field`,
            g,
            `${THEME}/topbar.ts`,
          );
        }
        // C3: the field is a tab row: same edges, same height.
        if (!near(field.l, tab.l) || !near(field.r, tab.r)) {
          bad(`${name}: the address field's edges are not the tab rows'`, {
            field,
            tab,
          });
        }
        if (!near(field.h, tab.h)) {
          bad(`${name}: the address field is not a tab row's height`, {
            field,
            tab,
          });
        }
      }
    },
  );
}

/** C4. */
export async function checkWindowDefault(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    const size = await run<string>(
      m,
      `return Services.prefs.getStringPref("hune.window.firstSize", "");`,
    );
    const screen = await run<{ w: number; h: number }>(
      m,
      `return { w: screen.availWidth, h: screen.availHeight };`,
    );
    d.size = size;
    d.screen = screen;
    let parsed: { width?: number; maximized?: boolean } = {};
    try {
      parsed = JSON.parse(size);
    } catch { /* empty: not seeded */ }
    const ok = parsed.maximized ||
      (parsed.width ?? 0) >= Math.min(1080, screen.w);
    if (!ok) {
      f.push(
        finding(
          "window-default",
          "the first window is narrower than 1080 px",
          JSON.stringify({ size, screen }),
          "visible bug",
          `${THEME}/early.ts`,
        ),
      );
    }
  });
}

/** C5. */
export async function checkResizeGaps(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async ({ m }) => {
    await run(m, `gBrowser.addTrustedTab("about:blank"); return true;`);
    for (const width of [1700, 1000, 1280, 1700]) {
      await m.send("WebDriver:SetWindowRect", { width, height: 900 });
      await sleep(1000);
      const g = await run<Layout>(m, LAYOUT);
      d[`width ${width}`] = g;
      // RC11 (B4): the step between two tab rows (their pills 2 px apart).
      const rows = await run<number[]>(
        m,
        `return [...document.querySelectorAll("#vertical-tabs .tabbrowser-tab:not([hidden]) .tab-background")]
           .slice(0, 2).map((e) => { const b = e.getBoundingClientRect(); return [b.top, b.bottom]; }).flat();`,
      );
      d[`rows ${width}`] = rows;
      if (rows.length === 4 && rows[2] - rows[1] < 1) {
        f.push(
          finding(
            "resize-gaps",
            `at ${width} px two tab rows touch (gap ${
              (rows[2] - rows[1]).toFixed(1)
            } px)`,
            JSON.stringify(rows),
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ),
        );
      }
      if (!g.tab || !g.card || !g.sidebar) continue;
      const rtl = g.sidebar.l > g.card.l;
      const between = rtl ? g.tab.l - g.card.r : g.card.l - g.tab.r;
      const edge = rtl ? g.card.l : g.win - g.card.r;
      if (between < 3 || edge < 6 || edge > 10) {
        f.push(
          finding(
            "resize-gaps",
            `at ${width} px the gaps are lost (tab to card ${
              between.toFixed(1)
            } px, card to edge ${edge.toFixed(1)} px)`,
            JSON.stringify(g),
            "visible bug",
            "hune/chrome/theme/frame.css",
          ),
        );
      }
    }
  });
}

/** E3. */
export async function checkRdmClose(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "rdm-close",
        what,
        JSON.stringify(got),
        "visible bug",
        `${THEME}/devtools.ts`,
      ),
    );
  await withHune(bin, {}, async ({ m }) => {
    await run(
      m,
      `gBrowser.selectedTab = gBrowser.addTrustedTab("data:text/html,<p>rdm</p>"); return true;`,
    );
    await sleep(2000);
    const opened = await run<string>(
      m,
      `const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
       const RDM = require("devtools/client/responsive/manager");
       const tab = gBrowser.selectedTab;
       return RDM.openIfNeeded(window, tab, { trigger: "menu" }).then(async () => {
         const nbox = gBrowser.getNotificationBox(tab.linkedBrowser);
         await nbox.appendNotification("devtools-responsive", { label: "QA notice", priority: nbox.PRIORITY_INFO_MEDIUM });
         return "open";
       }).catch((e) => "error: " + e);`,
    );
    d.opened = opened;
    if (opened !== "open") {
      bad("responsive design mode does not open", opened);
      return;
    }
    await sleep(1500);
    await run(
      m,
      `const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
       const RDM = require("devtools/client/responsive/manager");
       return RDM.closeIfNeeded(window, gBrowser.selectedTab, { reason: "qa" }).then(() => true);`,
    );
    await sleep(1500);
    const after = await run<
      { notices: string[]; browser: number; area: number; rdm: boolean }
    >(
      m,
      `const b = gBrowser.selectedBrowser;
       const box = gBrowser.getNotificationBox(b);
       const c = b.closest(".browserContainer");
       return {
         notices: [...(box.allNotifications ?? [])].map((n) => n.getAttribute("value")),
         browser: b.getBoundingClientRect().height,
         area: c.getBoundingClientRect().height,
         rdm: c.classList.contains("responsive-mode") || !!c.querySelector(".rdm-toolbar"),
       };`,
    );
    d.after = after;
    if (
      after.notices.some((v) => String(v).startsWith("devtools-responsive"))
    ) {
      bad("a responsive design mode notice stays over the page", after);
    }
    if (after.rdm) bad("responsive design mode's toolbar stays", after);
    if (after.browser < after.area * 0.9) {
      bad(
        "the page does not take its area back after responsive design mode",
        after,
      );
    }
  });
}

/** Contrast ratio of two sRGB colours (WCAG). */
export function contrast(a: number[], b: number[]): number {
  const lum = (c: number[]) => {
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** D1. */
export async function checkNewtabIconPlate(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, { "hune.theme.mode": "night" }, async ({ m }) => {
    await run(
      m,
      `gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab"); return true;`,
    );
    await sleep(3000);
    const handles: string[] = await m.send("WebDriver:GetWindowHandles");
    await m.send("WebDriver:SwitchToWindow", {
      handle: handles[handles.length - 1],
    });
    await m.setContext("content");
    let read: { bg: string; theme: string | null } | null = null;
    try {
      read = await run<{ bg: string; theme: string | null }>(
        m,
        `const ul = document.createElement("ul"); ul.className = "sites";
         const li = document.createElement("li"); const a = document.createElement("a");
         const img = document.createElement("img");
         // RC10 (E4): the page marks a dark icon (newtab.js); only it has the plate.
         img.setAttribute("hune-dark-icon", "");
         img.src = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><rect width='16' height='16' fill='black'/></svg>");
         a.append(img); li.append(a); ul.append(li); document.body.append(ul);
         return { bg: getComputedStyle(img).backgroundColor, theme: document.documentElement.getAttribute("hune-theme") };`,
      );
    } finally {
      await m.setContext("chrome");
    }
    d.read = read;
    // Evidence for the pull request: night, then day (no plate by day).
    for (const mode of ["night", "day"]) {
      await run(
        m,
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [mode],
      );
      await sleep(1200);
      try {
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        await Deno.writeFile(
          path.join(OUT, "shots", `newtab-icon-plate-${mode}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch (e) {
        // A shot is evidence, not the check: said, not failed.
        console.warn(`[qa] shot newtab-icon-plate-${mode} not written: ${e}`);
      }
    }
    const rgb = (read?.bg.match(/[\d.]+/g) ?? []).map(Number);
    const alpha = rgb.length > 3 ? rgb[3] : rgb.length === 3 ? 1 : 0;
    const ratio = rgb.length >= 3 && alpha > 0.9
      ? contrast(rgb.slice(0, 3), [0, 0, 0])
      : 1;
    d.ratio = ratio;
    if (ratio < 4.5) {
      f.push(
        finding(
          "newtab-icon-plate",
          `a black site icon reads at ${
            ratio.toFixed(2)
          }:1 on the night new tab`,
          JSON.stringify(read),
          "visible bug",
          "hune/chrome/theme/pages.css",
        ),
      );
    }
  });
}

/** D2. */
export async function checkFaviconsAuto(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  // A 16x16 PNG, one colour (bytes built by hand: header, one IDAT, CRCs).
  const png = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAG0lEQVR4nGNQ6jjznxLMMGrAqAGjBvwfJgYAAIlUdR9HhkXhAAAAAElFTkSuQmCC",
    ),
    (c) => c.charCodeAt(0),
  );
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const url = new URL(req.url);
      if (url.pathname === "/favicon.ico") {
        return new Response(png, { headers: { "content-type": "image/png" } });
      }
      return new Response(
        "<!doctype html><title>page</title><p>no icon declared</p>",
        {
          headers: { "content-type": "text/html" },
        },
      );
    },
  );
  const port = (server.addr as Deno.NetAddr).port;
  const pages = [`http://127.0.0.1:${port}/a`, `http://localhost:${port}/b`];
  // A site in the history only: the background pass must not ask it.
  let historyHits = 0;
  const historyServer = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    () => {
      historyHits++;
      return new Response(png, { headers: { "content-type": "image/png" } });
    },
  );
  const historyPage = `http://127.0.0.1:${
    (historyServer.addr as Deno.NetAddr).port
  }/h`;
  try {
    await withHune(
      bin,
      { "hune.test.allowLocalIcons": true, "hune.favicons.auto": true },
      async ({ m }) => {
        const result = await run<
          {
            before: string[];
            after: string[];
            run: {
              done?: number;
              saved?: number;
              errors?: number;
              errorNames?: string[];
            } | null;
          }
        >(
          m,
          `const [pages, historyPage] = arguments;
           const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
           const mod = ChromeUtils.importESModule("resource://hune-modules/HuneFavicons.sys.mjs");
           const ours = (list) => list.map((s) => s.url).filter((u) => pages.some((p) => p.startsWith(new URL(u).origin)));
           return (async () => {
             for (const url of pages) {
               await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.unfiledGuid, url, title: "fixture" });
             }
             await PlacesUtils.history.insert({ url: historyPage, visits: [{ date: new Date() }] });
             const before = ours(await mod.missing());
             const run = await mod.autoFetch({ force: true });
             const after = ours(await mod.missing());
             return { before, after, run };
           })();`,
          [pages, historyPage],
        );
        d.result = result;
        d.historyHits = historyHits;
        if (historyHits) {
          f.push(
            finding(
              "favicons-auto",
              "the background pass asked a site known from the history only",
              JSON.stringify({ historyHits }),
              "blocks daily use",
              "hune/chrome/modules/HuneFavicons.sys.mjs",
            ),
          );
        }
        if (result.before.length !== pages.length) {
          f.push(
            finding(
              "favicons-auto",
              "the fixture sites did not start without an icon",
              JSON.stringify(result),
              "visible bug",
              "hune/qa-rc6layout.ts",
            ),
          );
        } else if (result.after.length) {
          f.push(
            finding(
              "favicons-auto",
              `${result.after.length} site(s) still have no icon after the background pass`,
              JSON.stringify(result),
              "visible bug",
              "hune/chrome/modules/HuneFavicons.sys.mjs",
            ),
          );
        }
        // Both fixture sites serve an icon: the pass must say it saved both,
        // with no error (RC6 verification: "saved: 0" passed before).
        const verdict = faviconsAutoVerdict(result.run, pages.length);
        if (verdict) {
          f.push(
            finding(
              "favicons-auto",
              verdict,
              JSON.stringify(result),
              "visible bug",
              "hune/chrome/modules/HuneFavicons.sys.mjs",
            ),
          );
        }
      },
    );
  } finally {
    await server.shutdown();
    await historyServer.shutdown();
  }
}

/**
 * What is wrong with a background pass over `sites` fixture sites that all
 * serve an icon, or null: it must have asked each, saved each, and kept no
 * error.
 */
export function faviconsAutoVerdict(
  run:
    | { done?: number; saved?: number; errors?: number; errorNames?: string[] }
    | null,
  sites: number,
): string | null {
  if (!run) return "the background pass did not run";
  if (run.done !== sites) {
    return `the background pass asked ${run.done ?? 0} of ${sites} sites`;
  }
  if (run.errors) {
    return `the background pass could not keep ${run.errors} icon(s) (${
      (run.errorNames ?? []).join(", ")
    })`;
  }
  if (run.saved !== sites) {
    return `the background pass saved ${run.saved ?? 0} of ${sites} icons`;
  }
  return null;
}

/** O5. */
export async function checkPopupHover(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (
    what: string,
    got: unknown,
    where = "hune/chrome/theme/overlays.css",
  ) =>
    f.push(
      finding("popup-hover", what, JSON.stringify(got), "visible bug", where),
    );
  await withHune(bin, {}, async ({ m }) => {
    await run(
      m,
      `gBrowser.addTrustedTab("about:blank"); gBrowser.addTrustedTab("about:blank"); return true;`,
    );
    await sleep(1000);
    // The hover colour is a transition (150 ms): read it once it has run.
    const HOVER = `
      return (async () => {
        const tab = [...gBrowser.tabs].find((t) => !t.selected && !t.hidden);
        const bg = tab.querySelector(".tab-background");
        // The third argument is the locked state: false locked the tab out
        // of :hover and the check read no hover at all.
        InspectorUtils.addPseudoClassLock(tab, ":hover", true);
        await new Promise((r) => setTimeout(r, 600));
        const c = getComputedStyle(bg).backgroundColor;
        InspectorUtils.removePseudoClassLock(tab, ":hover");
        return { bg: c, open: document.documentElement.hasAttribute("hune-popup-open") };
      })();`;
    const closed = await run<{ bg: string; open: boolean }>(m, HOVER);
    await run(
      m,
      `const menu = document.getElementById("hune-layout-menu");
       return new Promise((res) => { menu.addEventListener("popupshown", () => res(true), { once: true }); menu.openPopupAtScreen(200, 200, true); });`,
    );
    await sleep(300);
    const open = await run<{ bg: string; open: boolean }>(m, HOVER);
    await run(
      m,
      `document.getElementById("hune-layout-menu").hidePopup(); return true;`,
    );
    await sleep(500);
    const after = await run<{ bg: string; open: boolean }>(m, HOVER);
    const layers = await run<{ toast: number; overlay: number; tip: number }>(
      m,
      `const cs = getComputedStyle(document.documentElement);
       const n = (v) => parseFloat(cs.getPropertyValue(v)) || 0;
       return { toast: n("--z-toast"), overlay: n("--z-overlay"), tip: n("--z-tip") };`,
    );
    d.closed = closed;
    d.open = open;
    d.after = after;
    d.layers = layers;
    const clear = (c: string) => /rgba\(.*,\s*0\)|transparent/.test(c);
    if (!open.open) {
      bad("an open menu does not mark the window", open, `${THEME}/popups.ts`);
    }
    if (!clear(open.bg)) {
      bad("a tab under an open menu still shows its hover", open);
    }
    if (after.open) {
      bad(
        "the window stays marked after the menu closed",
        after,
        `${THEME}/popups.ts`,
      );
    }
    if (clear(closed.bg)) {
      bad(
        "the tab hover is gone with no menu open (the check reads nothing)",
        closed,
      );
    }
    if (!(layers.toast > layers.overlay && layers.overlay > layers.tip)) {
      bad(
        "the toast layer is not the top one",
        layers,
        "hune/chrome/theme/tokens.css",
      );
    }
  });
}

/** G1. */
export async function checkSitesTheme(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, { "hune.theme.mode": "night" }, async ({ m }) => {
    const read = () =>
      run<number>(
        m,
        `return Services.prefs.getIntPref("browser.theme.content-theme", -1);`,
      );
    d.follow = await read();
    await run(
      m,
      `Services.prefs.setBoolPref("hune.theme.sitesFollow", false); return true;`,
    );
    await sleep(500);
    d.off = await read();
    await run(
      m,
      `Services.prefs.setBoolPref("hune.theme.sitesFollow", true); return true;`,
    );
    await sleep(500);
    d.on = await read();
    if (d.follow !== 0 || d.off !== 2 || d.on !== 0) {
      f.push(
        finding(
          "sites-theme",
          "web pages do not follow Hune's night (or the setting does not hand them back)",
          JSON.stringify(d),
          "visible bug",
          `${THEME}/index.ts`,
        ),
      );
    }
  });
}
