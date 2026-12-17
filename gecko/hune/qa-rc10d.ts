// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for RC10, agent D (docs/prd-rc10.md, Thomas's
// test of RC9). Each check starts Hune headless on a fresh profile.
//   folder-tab-close    #217: the hover x of a tab in a folder keeps it asleep in
//                       the folder; Ctrl+W and the tab menu's Close Tab close
//                       it, Ctrl+Shift+T brings it back into the folder; the
//                       count follows and an emptied folder keeps a new tab.
//   folder-selected     D2: the selected tab in an open folder, day and
//                       night, with the space's tint on the selected pill:
//                       RC13 (B2) the normal selected pill, a small mark in
//                       the folder's hue at its start, the folder's row
//                       tinted (no plate on a plate).
//   split-layouts       E2: the split's pane tools hold columns, rows and
//                       grid; each sets the layout (panes side by side,
//                       stacked, 2 x 2 with four), the one in use is marked,
//                       a grid of two panes is off.
// D1 (the folder's tile a tab's pill in icons only) is measured by
// folder-corners (hune/qa-geometry.ts).

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  quit,
  type Session,
  type Severity,
  sleep,
  start,
} from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (m: MarionetteClient) => Promise<void>,
): Promise<void> {
  const s: Session = await start(bin, { prefs: { ...QUIET, ...prefs } });
  try {
    await sleep(3000);
    await fn(s.m);
  } finally {
    await quit(s);
  }
}

/** A folder "Keep" of three pages and a new tab, selected on its first. */
const MAKE = `return (async () => {
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const page = (n) => gBrowser.addTrustedTab("data:text/html,<title>Keep " + n + "</title>" + n);
  const tabs = [page(1), page(2), page(3), gBrowser.addTrustedTab(BROWSER_NEW_TAB_URL)];
  await wait(2000);
  const g = gBrowser.addTabGroup(tabs, { label: "Keep", insertBefore: tabs[0] });
  await wait(800);
  window.__qaKeep = { g, tabs };
  return !!g;
})();`;

/** Where each tab of the folder is, and the folder itself. */
const STATE = `const { g, tabs } = window.__qaKeep;
  return { folder: g.isConnected, count: g.isConnected ? g.tabs.length : 0,
    tabs: tabs.map((t) => ({ connected: t.isConnected, inFolder: t.group === g })) };`;

interface FolderState {
  folder: boolean;
  count: number;
  tabs: { connected: boolean; inFolder: boolean }[];
}

export async function checkFolderTabClose(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(
      finding(
        "folder-tab-close",
        what,
        JSON.stringify(got),
        sev,
        "browser-features/chrome/common/hune-tabs/index.ts",
      ),
    );
  const prefs = { "hune.theme.mode": "day", "intl.locale.requested": "en-US" };
  await withHune(bin, prefs, async (m) => {
    if (!await chrome<boolean>(m, MAKE)) {
      fail("no folder could be made", false, "blocks daily use");
      return;
    }
    const state = () => chrome<FolderState>(m, STATE);

    // The hover x keeps the tab, asleep, in its folder (4 tabs stay).
    await chrome(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const { tabs } = window.__qaKeep;
         gBrowser.selectedTab = tabs[1];
         await wait(600);
         tabs[1].querySelector(".tab-close-button").click();
         await wait(2500);
         return true;
       })();`,
    );
    const x = await state();
    const asleep = await chrome<boolean>(
      m,
      `const t = window.__qaKeep.tabs[1];
       return t.hasAttribute("pending") || t.hasAttribute("hune-closed");`,
    );
    d.closeButton = { x, asleep };
    if (!x.tabs[1].connected || !x.tabs[1].inFolder || x.count !== 4) {
      fail("the hover x of a folder tab took it out of its folder", x);
    } else if (!asleep) {
      fail("the hover x of a folder tab did not put it to sleep", x);
    }

    // Ctrl+W and the tab menu's Close Tab close it for good.
    const ways: [string, number, number, string][] = [
      [
        "Ctrl+W",
        0,
        3,
        `gBrowser.selectedTab = tabs[0];
         await wait(600);
         BrowserCommands.closeTabOrWindow();`,
      ],
      [
        "the tab menu's Close Tab",
        2,
        2,
        `gBrowser.selectedTab = tabs[2];
         await wait(600);
         TabContextMenu.contextTab = tabs[2];
         TabContextMenu.closeContextTabs();`,
      ],
    ];
    for (const [way, i, left, script] of ways) {
      await chrome(
        m,
        `return (async () => {
           const wait = (t) => new Promise((r) => setTimeout(r, t));
           const { tabs } = window.__qaKeep;
           ${script}
           await wait(2500);
           return true;
         })();`,
      );
      const now = await state();
      d[way] = now;
      if (now.tabs[i].connected) {
        fail(
          `a tab in a folder cannot be closed by ${way}`,
          now,
          "blocks daily use",
        );
      } else if (!now.folder || now.count !== left) {
        fail(`the folder's count is wrong after ${way}`, { now, left });
      }
    }

    // Ctrl+Shift+T brings the last one closed ("Keep 3") back into its folder.
    const back = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const { g } = window.__qaKeep;
         if (typeof SessionWindowUI !== "undefined") SessionWindowUI.undoCloseTab(window);
         else SessionStore.undoCloseTab(window, 0);
         await wait(3000);
         const names = g.tabs.map((t) => t.label);
         return { names, count: g.tabs.length,
           back: g.tabs.some((t) => /Keep 3/.test(t.label)) };
       })();`,
    );
    d.restore = back;
    if (!back.back || back.count !== 3) {
      fail("Ctrl+Shift+T did not bring the tab back into its folder", back);
    }

    // "Delete tab" in the tab menu and a close made in code close it too.
    const more = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const { g } = window.__qaKeep;
         const [a, b] = g.tabs.slice(1);
         gBrowser.clearMultiSelectedTabs?.();
         gBrowser.selectedTab = a;
         await wait(600);

         gBrowser.translateTabContextMenu?.();
         const menu = document.getElementById("tabContextMenu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         menu.openPopup(a, "after_start", 0, 0, true);
         await Promise.race([shown, wait(3000)]);
         const item = document.getElementById("hune-folder-tab-delete");
         const label = item?.getAttribute("label") ?? "";
         item?.doCommand();
         menu.hidePopup();
         await wait(1500);
         gBrowser.removeTab(b, { animate: false });
         const loose = gBrowser.addTrustedTab("data:text/html,<title>Loose</title>x");
         await wait(1500);
         gBrowser.selectedTab = loose;
         await wait(600);
         BrowserCommands.closeTabOrWindow();
         await wait(1500);
         return { label, deleted: !a.isConnected, code: !b.isConnected,
           loose: !loose.isConnected, folder: g.isConnected };
       })();`,
    );
    d.more = more;
    if (more.label !== "Delete tab") {
      fail('the tab menu has no "Delete tab"', more);
    }
    if (!more.folder) fail("closing folder tabs took the folder", more);
    if (!more.loose) fail("a loose tab no longer closes with Ctrl+W", more);
    if (!more.deleted) fail('"Delete tab" did not close a folder tab', more);
    if (!more.code) {
      fail("a close made in code did not close a folder tab", more);
    }

    // The last tab of the folder closed: it goes, the folder stays with a
    // new tab (a folder stays until it is deleted).
    const last = await chrome<Record<string, unknown>>(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const { g } = window.__qaKeep;
         for (const t of g.tabs.slice(1)) gBrowser.removeTab(t, { animate: false });
         await wait(1500);
         const only = g.tabs[0];
         gBrowser.selectedTab = only;
         await wait(600);
         BrowserCommands.closeTabOrWindow();
         await wait(2500);
         return { gone: !only.isConnected, folder: g.isConnected,
           count: g.isConnected ? g.tabs.length : 0 };
       })();`,
    );
    d.lastTab = last;
    if (!last.gone) {
      fail(
        "the last tab of a folder cannot be closed",
        last,
        "blocks daily use",
      );
    } else if (!last.folder || last.count !== 1) {
      fail("a folder emptied by a close lost its new tab or itself", last);
    }
  });
}

/** The colour of the selected tab's pill against its folder's wash. */
const SELECTED = `return (async () => {
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const tabs = [1, 2].map((n) => gBrowser.addTrustedTab("data:text/html,<title>In " + n + "</title>" + n));
  await wait(1500);
  const g = gBrowser.addTabGroup(tabs, { label: "Pink", insertBefore: tabs[0] });
  Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({ [g.id]: { color: "#b45aa0", icon: "star" } }));
  // A tinted space gives the selected pill its colour (sidebar.css): blue.
  document.documentElement.style.setProperty("--hune-tab-active", "#a9c1ea");
  gBrowser.selectedTab = tabs[0];
  g.collapsed = false;
  await wait(1500);
  const read = (x, y) => {
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d");
    ctx.drawWindow(window, Math.round(x), Math.round(y), 1, 1, "rgb(255,0,255)");
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const row = tabs[0].getBoundingClientRect();
  const pill = tabs[0].querySelector(".tab-background").getBoundingClientRect();
  // The folder's own row, tinted in its colour (RC12).
  const head = g.querySelector(".tab-group-label-container").getBoundingClientRect();
  const out = { row: [row.left, row.top, row.width, row.height].map(Math.round),
    pill: [pill.left, pill.top, pill.width, pill.height].map(Math.round),
    selected: read(pill.left + pill.width / 2, pill.top + 3),
    // RC13 (B2): the small mark at the pill's start, in the folder's colour.
    mark: read(pill.left + 4, pill.top + pill.height / 2),
    wash: read(head.left + 3, head.top + head.height / 2),
    side: read(head.left - 4, head.top + head.height / 2),
    expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded") };
  // The same pill for a tab outside any folder: the normal selected look.
  const loose = gBrowser.addTrustedTab("data:text/html,<title>Loose</title>x");
  await wait(800);
  gBrowser.selectedTab = loose;
  await wait(800);
  const lp = loose.querySelector(".tab-background").getBoundingClientRect();
  out.normal = read(lp.left + lp.width / 2, lp.top + 3);
  document.documentElement.style.removeProperty("--hune-tab-active");
  return out;
})();`;

/** Hue in degrees of an RGB colour, null when it is grey. */
export function hue([r, g, b]: number[]): number | null {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
  if (c < 6) return null;
  const h = max === r
    ? ((g - b) / c) % 6
    : max === g
    ? (b - r) / c + 2
    : (r - g) / c + 4;
  return (h * 60 + 360) % 360;
}

/** The angle between two hues. */
export function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * What is wrong with a selected tab in an open folder of hue `folder`
 * (RC13, B2): its pill is the normal selected pill (the one a tab outside
 * any folder gets), not a second plate of the folder's colour; a small mark
 * at its start is in the folder's hue; the folder's row is tinted in it.
 */
export function selectedFaults(
  x: {
    selected: number[];
    wash: number[];
    mark: number[];
    normal: number[];
    side?: number[];
  },
  folder: number,
): string[] {
  const out: string[] = [];
  const apart = (a: number[], b: number[]) =>
    a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0);
  if (apart(x.selected, x.normal) > 12) {
    out.push(
      `the selected pill ${x.selected} is not the normal selected pill ${x.normal}`,
    );
  }
  const h = hue(x.selected);
  if (
    h !== null && hueGap(h, folder) <= 20 && apart(x.selected, x.normal) > 12
  ) {
    out.push(
      `the selected pill ${x.selected} is a plate of the folder's colour`,
    );
  }
  const m = hue(x.mark);
  if (m === null || hueGap(m, folder) > 35) {
    out.push(`no mark in the folder's hue at the pill's start (${x.mark})`);
  }
  // A low tint over the sand leans to its warmth: near the folder's hue,
  // and apart from the sidebar beside the row.
  const w = hue(x.wash);
  if (
    w === null || hueGap(w, folder) > 60 ||
    (x.side && apart(x.wash, x.side) < 8)
  ) {
    out.push(
      `the folder's row is not tinted in its colour (${x.wash}, sidebar ${x.side})`,
    );
  }
  return out;
}

/** D2. */
export async function checkFolderSelected(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const folder = hue([0xb4, 0x5a, 0xa0]) ?? 0;
  for (const theme of ["day", "night"]) {
    await withHune(bin, { "hune.theme.mode": theme }, async (m) => {
      const x = await chrome<
        {
          selected: number[];
          wash: number[];
          mark: number[];
          normal: number[];
          expanded: boolean;
        }
      >(m, SELECTED);
      d[theme] = x;
      const faults = selectedFaults(x, folder);
      if (faults.length) {
        f.push(
          finding(
            "folder-selected",
            `${theme}: the selected tab in a folder`,
            JSON.stringify({ faults, x }),
            "visible bug",
            "hune/chrome/theme/folders.css",
          ),
        );
      }
    });
  }
}

/** The pane tools' layout buttons and where the panes are. */
const PANES = `
  const panels = document.getElementById("tabbrowser-tabpanels");
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const box = panels.querySelector(".split-view-panel[hune-active] > .hune-pane-tools");
  return {
    layout: panels.getAttribute("split-view-layout"),
    panes: [...panels.querySelectorAll(":scope > .split-view-panel")].filter((p) => p.getBoundingClientRect().width > 0).map(r),
    buttons: box ? [...box.querySelectorAll(".hune-pane-layout")].map((b) => ({ layout: b.dataset.layout,
      pressed: b.getAttribute("aria-pressed"), disabled: b.disabled, title: b.getAttribute("title") })) : null,
  };`;

interface Panes {
  layout: string | null;
  panes: { l: number; t: number; w: number; h: number }[];
  buttons: {
    layout: string;
    pressed: string;
    disabled: boolean;
    title: string;
  }[] | null;
}

/** How the panes stand: side by side, stacked, a 2 x 2 grid, or else. */
export function arrangement(panes: Panes["panes"]): string {
  const lefts = new Set(panes.map((p) => Math.round(p.l / 4)));
  const tops = new Set(panes.map((p) => Math.round(p.t / 4)));
  if (panes.length === 4 && lefts.size === 2 && tops.size === 2) return "grid";
  if (tops.size === 1 && lefts.size === panes.length) return "columns";
  if (lefts.size === 1 && tops.size === panes.length) return "rows";
  return "other";
}

/** E2. */
export async function checkSplitLayouts(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, sev: Severity = "visible bug") =>
    f.push(
      finding(
        "split-layouts",
        what,
        JSON.stringify(got),
        sev,
        "browser-features/chrome/common/hune-split/index.ts",
      ),
    );
  await withHune(bin, { "hune.theme.mode": "day" }, async (m) => {
    const split = await chrome<boolean>(
      m,
      `return (async () => {
         const page = (n) => gBrowser.addTrustedTab("data:text/html,<title>" + n + "</title>" + n);
         const tabs = ["A", "B", "C", "D"].map(page);
         window.__qaSplit = tabs;
         await new Promise((r) => setTimeout(r, 1500));
         gBrowser.addTabSplitView(tabs.slice(0, 2));
         gBrowser.selectedTab = tabs[0];
         await new Promise((r) => setTimeout(r, 1500));
         return !!gBrowser.activeSplitView;
       })();`,
    );
    if (!split) {
      fail("no split view could be made", split, "blocks daily use");
      return;
    }
    const panes = () => chrome<Panes>(m, PANES);
    const press = (layout: string) =>
      chrome(
        m,
        `return (async () => {
           document.querySelector('#tabbrowser-tabpanels .split-view-panel[hune-active] > .hune-pane-tools > [data-layout="' + arguments[0] + '"]')?.click();
           await new Promise((r) => setTimeout(r, 1200));
           return true;
         })();`,
        [layout],
      );

    const two = await panes();
    d.two = two;
    const names = two.buttons?.map((b) => b.layout).join(",");
    if (names !== "columns,rows,grid") {
      fail("the split's tools have no columns, rows, grid chooser", two);
      return;
    }
    if (!two.buttons!.find((b) => b.layout === "grid")!.disabled) {
      fail("a grid of two panes is offered", two);
    }
    for (const [choice, want] of [["rows", "rows"], ["columns", "columns"]]) {
      await press(choice);
      const x = await panes();
      d[`two ${choice}`] = x;
      const pressed = x.buttons?.find((b) => b.pressed === "true")?.layout;
      if (arrangement(x.panes) !== want || pressed !== choice) {
        fail(`"${choice}" does not lay two panes out as ${want}`, x);
      }
    }

    // Four panes: the grid.
    await chrome(
      m,
      `return (async () => {
         const tabs = window.__qaSplit;
         gBrowser.activeSplitView.addTabs(tabs.slice(2));
         gBrowser.selectedTab = tabs[0];
         await new Promise((r) => setTimeout(r, 1500));
         return true;
       })();`,
    );
    await press("grid");
    const grid = await panes();
    d.fourGrid = grid;
    if (grid.panes.length !== 4) {
      d.gridNote = "the split did not take four panes";
    } else {
      const pressed = grid.buttons?.find((b) => b.pressed === "true")?.layout;
      if (arrangement(grid.panes) !== "grid" || pressed !== "grid") {
        fail('"grid" does not lay four panes out 2 x 2', grid);
      }
      await press("rows");
      const rows = await panes();
      d.fourRows = rows;
      if (arrangement(rows.panes) !== "rows") {
        fail('"rows" does not stack four panes', rows);
      }
    }
  });
}
