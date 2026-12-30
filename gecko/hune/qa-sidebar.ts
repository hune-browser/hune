// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for v0.9 P2 (docs/plans/v0.9.md, CA-20 to
// CA-26): compact mode's edge reveal, icons only, the sidebar resized, the
// tab menu by context, the "New tab" row, the space menu and the menu rows'
// hover. Each check starts Hune on a fresh profile in the sandbox of
// qa-sandbox.ts. What needs a real pointer (compact-reveal, menu-hover)
// moves the Windows cursor in a real window, so it runs on the Windows CI
// only and says why it is skipped elsewhere.

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  pickLang,
  tr,
} from "../browser-features/chrome/common/hune-theme/locale.ts";
import {
  CONTENT_MORE_ID,
  CONTENT_MORE_ITEMS,
  TAB_MENU_GROUPS,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
import {
  type Finding,
  finding,
  IS_WINDOWS,
  openTab,
  poll,
  quit,
  type Session,
  type Severity,
  sleep,
  start,
} from "./qa-core.ts";

const QUIET_START = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

/** A real window and a real cursor: the Windows CI runner only. */
export function realPointer(): string | null {
  if (!IS_WINDOWS) return "needs Windows (the cursor is moved with user32)";
  if (!Deno.env.get("GITHUB_ACTIONS")) {
    return "moves the real cursor: runs on the CI runner only, never on a PC in use";
  }
  return null;
}

/**
 * Brings the Hune window to the front (CI only), before a check moves the
 * real cursor. After a check that typed or clicked, Windows may open the next
 * window behind the runner's own terminal, which then gets the clicks; and
 * window.focus() does not raise it. It presses Alt: a check that must not
 * open the menu bar sets ui.key.menuAccessKeyFocuses to false.
 */
export async function activate(): Promise<void> {
  const script = [
    `Add-Type -Namespace HuneQa14 -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, System.IntPtr e);'`,
    `$w = Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1`,
    `if ($w) { [HuneQa14.Win]::keybd_event(0x12, 0, 0, [System.IntPtr]::Zero); [void][HuneQa14.Win]::SetForegroundWindow($w.MainWindowHandle); [HuneQa14.Win]::keybd_event(0x12, 0, 2, [System.IntPtr]::Zero) }`,
  ].join("; ");
  await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "null",
    stderr: "null",
  }).output();
  await sleep(400);
}

/** Moves the Windows cursor to a point of the screen, in device pixels. */
export async function moveCursor(x: number, y: number): Promise<void> {
  const script =
    `Add-Type -Namespace HuneQa -Name Cursor -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);'; ` +
    `[void][HuneQa.Cursor]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})`;
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "null",
    stderr: "piped",
  }).output();
  if (!out.success) {
    throw new Error(new TextDecoder().decode(out.stderr));
  }
}

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** Moves the cursor to a point of the window, in CSS pixels. */
async function pointAt(m: MarionetteClient, x: number, y: number) {
  const [sx, sy, dpr] = await chrome<[number, number, number]>(
    m,
    "window.focus(); return [mozInnerScreenX, mozInnerScreenY, devicePixelRatio];",
  );
  await moveCursor((sx + x) * dpr, (sy + y) * dpr);
}

const setPref = (
  m: MarionetteClient,
  name: string,
  value: string | number | boolean,
) =>
  chrome(
    m,
    `const p = Services.prefs, [n, v] = arguments;
     if (typeof v === "boolean") p.setBoolPref(n, v);
     else if (typeof v === "number") p.setIntPref(n, v);
     else p.setStringPref(n, v);`,
    [name, value],
  );

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

/** Records when the pointer enters a zone and when its bar comes. */
const WATCH_PEEK = `
  const [zoneId, attr] = arguments;
  const root = document.documentElement;
  const w = window.__huneQaPeek = { enter: 0, shown: 0 };
  document.getElementById(zoneId)?.addEventListener("mouseenter",
    () => { if (!w.enter) w.enter = performance.now(); });
  const mo = new MutationObserver(() => {
    if (root.hasAttribute(attr) && !w.shown) w.shown = performance.now();
  });
  mo.observe(root, { attributes: true, attributeFilter: [attr] });
  w.stop = () => mo.disconnect();
`;

const RECT = `
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect();
    return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
`;

/**
 * CA-20: in compact mode "left" and "full", the cursor resting within 12 px
 * of the window's edge brings the sidebar back within 80 ms, and in "full"
 * the top bar comes back from a 12 px zone at the top, over the page (the
 * page card does not move). Real window, real cursor.
 */
export async function checkCompactReveal(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  const skip = realPointer();
  if (skip) return skip;
  const s = await start(bin, {
    headed: true,
    // activate() presses Alt: no menu bar.
    prefs: { ...QUIET_START, "ui.key.menuAccessKeyFocuses": false },
  });
  const { m } = s;
  const fail = (what: string, got: unknown, severity: Severity) =>
    f.push(finding("compact-reveal", what, JSON.stringify(got), severity));
  try {
    await sleep(2500);
    await activate();
    for (const mode of ["left", "full"]) {
      await setPref(m, "hune.compact.mode", mode);
      await setPref(m, "hune.compact.enabled", true);
      await sleep(1200);
      const geo = await chrome<{ zone: Box | null; browser: Box; card: Box }>(
        m,
        `${RECT} return { zone: r(document.getElementById("hune-edge-side")),
           browser: r(document.getElementById("browser")),
           card: r(document.getElementById("tabbrowser-tabbox")) };`,
      );
      const result: Record<string, unknown> = { geo };
      d[mode] = result;
      if (
        !geo.zone || geo.zone.width < 24 ||
        Math.abs(geo.zone.height - geo.browser.height) > 0.5
      ) {
        fail(
          `${mode}: the sidebar's edge zone is under 24 px wide or not full height`,
          geo.zone,
          "visible bug",
        );
      }
      // Away from the edge first, then into the zone.
      await pointAt(m, geo.card.left + geo.card.width / 2, geo.card.top + 200);
      await sleep(600);
      await chrome(m, WATCH_PEEK, ["hune-edge-side", "hune-sidebar-peek"]);
      await pointAt(m, 6, geo.card.top + geo.card.height / 2);
      const seen = await poll(
        () =>
          chrome<{ enter: number; shown: number }>(
            m,
            "const w = window.__huneQaPeek; return { enter: w.enter, shown: w.shown };",
          ),
        (w) => w.shown > 0,
        3,
      );
      result.dwellMs = seen.shown && seen.enter
        ? Math.round(seen.shown - seen.enter)
        : null;
      if (!seen.shown) {
        fail(
          `${mode}: the cursor at the window's edge does not bring the sidebar`,
          seen,
          "blocks daily use",
        );
      } else if (seen.shown - seen.enter > 80) {
        fail(
          `${mode}: the sidebar takes more than 80 ms of rest at the edge`,
          result.dwellMs,
          "visible bug",
        );
      }
      await sleep(500);
      const peek = await chrome<{ sidebar: Box; card: Box; opacity: string }>(
        m,
        `${RECT} const sb = document.getElementById("sidebar-container");
         return { sidebar: r(sb), card: r(document.getElementById("tabbrowser-tabbox")),
           opacity: getComputedStyle(sb).opacity };`,
      );
      result.peek = peek;
      if (
        Math.abs(peek.sidebar.top - peek.card.top) > 1 ||
        Math.abs(peek.sidebar.bottom - peek.card.bottom) > 1 ||
        peek.opacity !== "1"
      ) {
        fail(
          `${mode}: the peeking sidebar is not shown with the card's top and bottom`,
          peek,
          "visible bug",
        );
      }
      await chrome(m, "window.__huneQaPeek.stop();");
      // Away again: it goes.
      await pointAt(m, geo.card.left + geo.card.width / 2, geo.card.top + 200);
      const gone = await poll(
        () =>
          chrome<boolean>(
            m,
            `return !document.documentElement.hasAttribute("hune-sidebar-peek");`,
          ),
        Boolean,
        3,
      );
      if (!gone) {
        fail(
          `${mode}: the sidebar stays after the cursor leaves`,
          gone,
          "visible bug",
        );
      }
      if (mode !== "full") continue;

      const top = await chrome<{ zone: Box | null; card: Box; width: number }>(
        m,
        `${RECT} return { zone: r(document.getElementById("hune-edge-top")),
           card: r(document.getElementById("tabbrowser-tabbox")), width: innerWidth };`,
      );
      result.top = top;
      if (!top.zone || top.zone.height < 16) {
        fail(
          "full: the top edge zone is under 16 px high",
          top.zone,
          "visible bug",
        );
      }
      await chrome(m, WATCH_PEEK, ["hune-edge-top", "hune-topbar-peek"]);
      // Below Windows' resize border, still in the zone.
      await pointAt(m, top.width / 2, (top.zone?.height ?? 12) - 2);
      const topSeen = await poll(
        () =>
          chrome<{ enter: number; shown: number }>(
            m,
            "const w = window.__huneQaPeek; return { enter: w.enter, shown: w.shown };",
          ),
        (w) => w.shown > 0,
        3,
      );
      result.topDwellMs = topSeen.shown && topSeen.enter
        ? Math.round(topSeen.shown - topSeen.enter)
        : null;
      if (!topSeen.shown) {
        fail(
          "full: the cursor at the top edge does not bring the top bar",
          topSeen,
          "blocks daily use",
        );
      } else if (topSeen.shown - topSeen.enter > 80) {
        fail(
          "full: the top bar takes more than 80 ms of rest at the top",
          result.topDwellMs,
          "visible bug",
        );
      }
      await sleep(600);
      const bar = await chrome<
        { toolbox: Box; card: Box; opacity: string; inset: number }
      >(
        m,
        `${RECT} const tb = document.getElementById("navigator-toolbox");
         const css = getComputedStyle(document.documentElement);
         const card = r(document.getElementById("tabbrowser-tabbox"));
         const inset = parseFloat(css.getPropertyValue("--hune-peek-inset")) || 0;
         return { toolbox: r(tb), card, opacity: getComputedStyle(tb).opacity, inset };`,
      );
      result.bar = bar;
      // RC14 (U4): by default the bar pushes the page card, flush with the
      // window's top as the full layout's top bar, the card 4 px under it
      // (the floating card of RC10 is hune.compact.sidebarMode "float",
      // checked by compact-topbar and topbar-push).
      if (bar.opacity !== "1" || Math.abs(bar.toolbox.top) > 1) {
        fail(
          "full: the top bar is not shown at the top of the window",
          bar,
          "blocks daily use",
        );
      }
      if (Math.abs(bar.card.top - bar.toolbox.bottom - 4) > 1) {
        fail("full: the top bar does not push the page card 4 px under it", {
          before: top.card.top,
          after: bar.card.top,
          bar: bar.toolbox.bottom,
        }, "visible bug");
      }
      await chrome(m, "window.__huneQaPeek.stop();");
      await pointAt(m, top.width / 2, top.card.top + 300);
      const barGone = await poll(
        () =>
          chrome<boolean>(
            m,
            `return !document.documentElement.hasAttribute("hune-topbar-peek");`,
          ),
        Boolean,
        3,
      );
      if (!barGone) {
        fail(
          "full: the top bar stays after the cursor leaves",
          barGone,
          "visible bug",
        );
      }
    }
  } finally {
    await quit(s);
  }
}

/** Picks a compact choice of the layout menu, as a click on it would. */
const pickLayout = (m: MarionetteClient, choice: string) =>
  chrome(
    m,
    `document.getElementById("hune-layout-compact-" + arguments[0])?.doCommand();`,
    [choice],
  );

/**
 * CA-21: "Icons only" is a compact choice of the layout menu, and in it
 * every icon is in the middle of its row, the rows in the middle of the
 * room between the window's edge and the page card.
 */
export async function checkIconsOnly(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  const fail = (what: string, got: unknown, severity: Severity) =>
    f.push(finding("icons-only-geometry", what, JSON.stringify(got), severity));
  try {
    await sleep(2500);
    await chrome(
      m,
      `for (const u of ["about:blank", "about:robots"]) gBrowser.addTrustedTab(u);`,
    );
    const offered = await chrome<boolean>(
      m,
      `return !!document.querySelector("#hune-layout-menu #hune-layout-compact-icons");`,
    );
    d.offered = offered;
    if (!offered) {
      fail(
        'the layout menu has no "Icons only" choice',
        offered,
        "visible bug",
      );
      return;
    }
    await pickLayout(m, "icons");
    const collapsed = await poll(
      () =>
        chrome<boolean>(
          m,
          `return !document.getElementById("tabbrowser-tabs").hasAttribute("expanded");`,
        ),
      Boolean,
      5,
    );
    d.collapsed = collapsed;
    if (!collapsed) {
      fail(
        '"Icons only" does not narrow the sidebar to its icons',
        collapsed,
        "visible bug",
      );
      return;
    }
    await sleep(800);
    const geo = await chrome<{
      card: Box;
      rows: { what: string; pill: Box; icon: Box }[];
      mark: Box | null;
      checked: boolean;
    }>(
      m,
      `${RECT}
       const rows = [];
       const nt = document.getElementById("vertical-tabs-newtab-button");
       if (nt) rows.push({ what: "new tab", pill: r(nt), icon: r(nt.querySelector(".toolbarbutton-icon")) });
       for (const [i, t] of gBrowser.visibleTabs.filter((t) => !t.pinned).entries()) {
         rows.push({ what: "tab " + (i + 1), pill: r(t.querySelector(".tab-background")),
           icon: r(t.querySelector(".tab-icon-stack")) });
       }
       document.getElementById("hune-layout-menu").dispatchEvent(new Event("popupshowing"));
       return { card: r(document.getElementById("tabbrowser-tabbox")), rows,
         mark: r(document.querySelector("#hune-spaces .hune-spaces-mark")),
         checked: document.getElementById("hune-layout-compact-icons").getAttribute("checked") === "true" };`,
    );
    d.geometry = geo;
    // #468: a column that can scroll sideways is left scrolled in right to left.
    const scrolled = await chrome<number>(
      m,
      `const v = document.getElementById("vertical-tabs");
       const rtl = getComputedStyle(v).direction === "rtl";
       v.scrollLeft = rtl ? -100 : 100;
       const got = v.scrollLeft;
       v.scrollLeft = 0;
       return got;`,
    );
    d.scrolled = scrolled;
    if (scrolled) {
      fail("the tab list can be scrolled sideways", scrolled, "visible bug");
    }
    if (!geo.checked) {
      fail(
        'the layout menu does not show "Icons only" as chosen',
        geo.checked,
        "cosmetic",
      );
    }
    for (const row of geo.rows) {
      const iconMid = row.icon.left + row.icon.width / 2;
      const pillMid = row.pill.left + row.pill.width / 2;
      if (Math.abs(iconMid - pillMid) > 1) {
        fail(
          `${row.what}: its icon is off the middle of its row by ${
            (iconMid - pillMid).toFixed(1)
          } px`,
          row,
          "visible bug",
        );
      }
      const before = row.pill.left;
      const after = geo.card.left - row.pill.right;
      if (Math.abs(before - after) > 1) {
        fail(
          `${row.what}: ${before.toFixed(1)} px from the window's edge but ${
            after.toFixed(1)
          } px from the page`,
          row,
          "visible bug",
        );
      }
    }
    const pill = geo.rows[0]?.pill;
    if (geo.mark && pill) {
      const off = geo.mark.left + geo.mark.width / 2 -
        (pill.left + pill.width / 2);
      if (Math.abs(off) > 1) {
        fail(
          `the space mark is off the icons' column by ${off.toFixed(1)} px`,
          geo.mark,
          "visible bug",
        );
      }
    }
    await pickLayout(m, "off");
    const expanded = await poll(
      () =>
        chrome<boolean>(
          m,
          `return document.getElementById("tabbrowser-tabs").hasAttribute("expanded");`,
        ),
      Boolean,
      5,
    );
    d.backToFull = expanded;
    if (!expanded) {
      fail(
        '"Off" does not bring the full sidebar back',
        expanded,
        "visible bug",
      );
    }
  } finally {
    await quit(s);
  }
}

/** Pixels of a part of the window, to compare (chrome only, no content). */
const PATCH = `
  const [x, y, w, h] = arguments;
  const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawWindow(window, x, y, w, h, "rgb(255,0,255)");
  return Array.from(ctx.getImageData(0, 0, w, h).data);
`;

/**
 * CA-22: the sidebar dragged from 200 to 480 px keeps the page card at the
 * same distance from it, and the frame's background under the sidebar does
 * not move (a patch at the bottom left stays the same, pixel for pixel).
 */
export async function checkSidebarResize(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  const fail = (what: string, got: unknown, severity: Severity) =>
    f.push(finding("sidebar-resize", what, JSON.stringify(got), severity));
  try {
    await sleep(2500);
    const steps: Record<string, unknown>[] = [];
    d.steps = steps;
    let firstPatch: number[] | null = null;
    let firstGap: number | null = null;
    for (const target of [200, 280, 360, 420, 480]) {
      const before = await chrome<{ sidebar: Box; splitter: Box }>(
        m,
        `${RECT} return { sidebar: r(document.getElementById("sidebar-container")),
           splitter: r(document.getElementById("sidebar-launcher-splitter")) };`,
      );
      const x = before.splitter.left + before.splitter.width / 2;
      const y = before.splitter.top + before.splitter.height / 2;
      const dx = Math.round(target - before.sidebar.width);
      await m.send("WebDriver:PerformActions", {
        actions: [{
          type: "pointer",
          id: "mouse",
          parameters: { pointerType: "mouse" },
          actions: [
            {
              type: "pointerMove",
              x: Math.round(x),
              y: Math.round(y),
              origin: "viewport",
            },
            { type: "pointerDown", button: 0 },
            {
              type: "pointerMove",
              x: Math.round(x + dx / 2),
              y: Math.round(y),
              origin: "viewport",
              duration: 100,
            },
            {
              type: "pointerMove",
              x: Math.round(x + dx),
              y: Math.round(y),
              origin: "viewport",
              duration: 100,
            },
            { type: "pointerUp", button: 0 },
          ],
        }],
      });
      await m.send("WebDriver:ReleaseActions", {});
      await sleep(500);
      const after = await chrome<{ sidebar: Box; card: Box; height: number }>(
        m,
        `${RECT} return { sidebar: r(document.getElementById("sidebar-container")),
           card: r(document.getElementById("tabbrowser-tabbox")), height: innerHeight };`,
      );
      const gap = after.card.left - after.sidebar.right;
      const patch = await chrome<number[]>(m, PATCH, [
        1,
        after.height - 160,
        6,
        90,
      ]);
      const same = firstPatch === null ||
        patch.every((v, i) => v === firstPatch![i]);
      firstPatch ??= patch;
      firstGap ??= gap;
      steps.push({
        target,
        width: after.sidebar.width,
        gap,
        sameBackground: same,
      });
      if (Math.abs(gap - firstGap) > 0.5) {
        fail(
          `at ${Math.round(after.sidebar.width)} px the page card sits ${
            gap.toFixed(1)
          } px from the sidebar, not ${firstGap.toFixed(1)}`,
          after,
          "visible bug",
        );
      }
      if (!same) {
        fail(
          `at ${
            Math.round(after.sidebar.width)
          } px the frame's background under the sidebar moved`,
          target,
          "visible bug",
        );
      }
    }
    const widths = steps.map((x) => x.width as number);
    if (Math.max(...widths) - Math.min(...widths) < 100) {
      fail(
        "dragging the sidebar's edge does not resize it",
        widths,
        "visible bug",
      );
    }
  } finally {
    await quit(s);
  }
}

/** The tab menu's shown items, opened on the selected tab. */
async function tabMenuShown(s: Session): Promise<string[]> {
  const { m } = s;
  await chrome(m, "gBrowser.translateTabContextMenu();");
  await sleep(300);
  await chrome(
    m,
    `const menu = document.getElementById("tabContextMenu");
     window.__huneQaMenu = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
     menu.openPopup(gBrowser.selectedTab, "after_start", 0, 0, true);`,
  );
  await chrome(m, "return window.__huneQaMenu.then(() => true);");
  const ids = await chrome<string[]>(
    m,
    `const menu = document.getElementById("tabContextMenu");
     const shown = [...menu.children].filter((el) => el.id && !el.hidden &&
       getComputedStyle(el).display !== "none").map((el) => el.id);
     menu.hidePopup();
     return shown;`,
  );
  await sleep(300);
  return ids;
}

/**
 * CA-23: the tab menu in four states. One space and one tab: no space
 * entry, nothing that needs two tabs, no "reopen"; then a second tab, a
 * closed tab and a second space each bring their entries back.
 */
export async function checkTabMenuContext(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  const fail = (what: string, got: unknown) =>
    f.push(
      finding("tab-menu-context", what, JSON.stringify(got), "visible bug"),
    );
  const has = (ids: string[], id: string) => ids.includes(id);
  try {
    await sleep(3000);
    await chrome(
      m,
      `for (const t of [...gBrowser.tabs]) if (t !== gBrowser.selectedTab) gBrowser.removeTab(t, { animate: false });`,
    );
    await sleep(500);
    await chrome(
      m,
      `while (SessionStore.getClosedTabCountForWindow(window)) SessionStore.forgetClosedTab(window, 0);`,
    );
    const one = await tabMenuShown(s);
    d.oneSpaceOneTab = one;
    for (
      const id of [
        "context_MoveTabToOtherWorkspace",
        "context_closeTabOptions",
        "context_moveTabToSplitView",
        "context_undoCloseTab",
        "context_closeDuplicateTabs",
      ]
    ) {
      if (has(one, id)) fail(`one space, one tab: ${id} is shown`, one);
    }
    if (!has(one, "context_closeTab")) fail('the menu lost "Close tab"', one);

    await chrome(m, `gBrowser.addTrustedTab("about:robots");`);
    await sleep(800);
    const two = await tabMenuShown(s);
    d.twoTabs = two;
    if (!has(two, "context_closeTabOptions")) {
      fail('two tabs: "Close multiple tabs" is not shown', two);
    }
    if (has(two, "context_undoCloseTab")) {
      fail('two tabs, none closed: "Reopen" is shown', two);
    }

    await chrome(m, `gBrowser.addTrustedTab("about:license");`);
    await sleep(1500);
    await chrome(
      m,
      `gBrowser.removeTab(gBrowser.tabs[gBrowser.tabs.length - 1], { animate: false });`,
    );
    await sleep(800);
    const closed = await tabMenuShown(s);
    d.closedTab = closed;
    if (!has(closed, "context_undoCloseTab")) {
      fail('a closed tab: "Reopen" is not shown', closed);
    }

    await chrome(
      m,
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup",
         { detail: JSON.stringify(["Work", "Home"]) }));`,
    );
    await sleep(2500);
    // On a page that can sleep: "Put to sleep" is not for Hune's own pages.
    await chrome(
      m,
      `gBrowser.selectedTab = [...gBrowser.tabs].find((t) =>
         t.linkedBrowser.currentURI.spec === "about:robots");`,
    );
    await sleep(500);
    const spaces = await tabMenuShown(s);
    d.twoSpaces = spaces;
    if (!has(spaces, "context_MoveTabToOtherWorkspace")) {
      fail('two spaces: "Move to another space" is not shown', spaces);
    }

    // #104: four groups in the approved order, every other entry hidden by
    // default and back when the user turns it on.
    const grouped = TAB_MENU_GROUPS.flat();
    const entries = spaces.filter((id) => !id.startsWith("hune-tab-sep-"));
    d.entries = entries;
    for (const id of entries) {
      if (!grouped.includes(id)) {
        fail(`the tab menu shows ${id}, in no group`, entries);
      }
    }
    for (
      const id of [
        "context_reloadTab",
        "context_toggleMuteTab",
        "context_duplicateTab",
        "hune-tab-copy-link",
        "context_pinTab",
        "hune-folder-tab-new",
        "hune-tab-sleep",
        "hune-tab-never-sleep",
        "context_closeTab",
        "context_closeTabOptions",
        "context_undoCloseTab",
      ]
    ) {
      if (!has(entries, id)) fail(`the tab menu lost ${id}`, entries);
    }
    const rank = entries.map((id) => grouped.indexOf(id));
    if (rank.some((r, i) => i > 0 && r < rank[i - 1])) {
      fail("the tab menu is not in the approved order", entries);
    }
    const lines = spaces.filter((id) => id.startsWith("hune-tab-sep-")).length;
    if (lines !== 3) {
      fail("the four groups are not set apart by three lines", spaces);
    }
    await setPref(m, "hune.menus.hidden", "");
    const all = await tabMenuShown(s);
    for (
      const id of [
        "context_bookmarkTab",
        "context_selectAllTabs",
        "context_openANewTab",
      ]
    ) {
      if (!has(all, id)) fail(`${id} does not come back once shown again`, all);
    }

    // #104: the layout menu opens from the sidebar button, for the mouse and
    // for the menu key, hung under the button.
    for (const kind of ["mouse", "key"]) {
      const opened = await chrome<
        { prevented: boolean; state: string; anchored: boolean }
      >(
        m,
        `return (async () => {
           const wait = (t) => new Promise((r) => setTimeout(r, t));
           const button = document.getElementById("sidebar-button");
           const menu = document.getElementById("hune-layout-menu");
           const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
           const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: ${
          kind === "mouse" ? 2 : 0
        } });
           button.dispatchEvent(ev);
           await Promise.race([shown, wait(3000)]);
           const out = { prevented: ev.defaultPrevented, state: menu.state, anchored: menu.anchorNode === button };
           menu.hidePopup();
           await wait(300);
           return out;
         })();`,
      );
      d[`layoutMenu-${kind}`] = opened;
      if (!opened.prevented || opened.state !== "open" || !opened.anchored) {
        fail(
          `the layout menu does not open from the sidebar button (${kind})`,
          opened,
        );
      }
    }

    // #104: Copy link puts the tab's address on the clipboard without the
    // user name and password written in it, and keeps a blank tab's
    // address. Nothing listens on port 9: the error page keeps the address.
    await setPref(m, "network.http.phishy-userpass-length", 255);
    const copied: Record<string, string | null> = {};
    for (
      const [name, url] of [
        ["credentials", "http://qa:secret@127.0.0.1:9/dune"],
        ["blank", "about:blank"],
      ]
    ) {
      await chrome(
        m,
        `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`,
        [url],
      );
      await sleep(2500);
      copied[name] = await chrome<string | null>(
        m,
        `const menu = document.getElementById("tabContextMenu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         menu.openPopup(gBrowser.selectedTab, "after_start", 0, 0, true);
         return shown.then(() => {
           const entry = document.getElementById("hune-tab-copy-link");
           if (!entry || entry.hidden) { menu.hidePopup(); return null; }
           Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString("-");
           entry.doCommand();
           menu.hidePopup();
           const t = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
           t.init(null);
           t.addDataFlavor("text/plain");
           Services.clipboard.getData(t, Ci.nsIClipboard.kGlobalClipboard, window.browsingContext.currentWindowContext);
           const out = {};
           t.getTransferData("text/plain", out);
           return out.value.QueryInterface(Ci.nsISupportsString).data;
         });`,
      );
    }
    d.copyLink = copied;
    if (
      !copied.credentials?.startsWith("http://127.0.0.1:9/dune") ||
      /qa|secret/.test(copied.credentials)
    ) {
      fail(
        "Copy link does not give the address without its credentials",
        copied,
      );
    }
    if (copied.blank !== "about:blank") {
      fail("Copy link does not give a blank tab's address", copied);
    }
  } finally {
    await quit(s);
  }
}

/**
 * CA-24: the "New tab" row and a tab row have the same pill (height, left,
 * width), the icon in the same column and the words starting at the same x.
 */
export async function checkNewTabRow(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  try {
    await sleep(2500);
    await chrome(m, `gBrowser.addTrustedTab("about:robots");`);
    await sleep(1500);
    const geo = await chrome<Record<string, Box | null>>(
      m,
      `${RECT}
       const nt = document.getElementById("vertical-tabs-newtab-button");
       const tab = gBrowser.visibleTabs.find((t) => !t.pinned && !t.selected) ?? gBrowser.selectedTab;
       return { newTab: r(nt), newTabIcon: r(nt?.querySelector(".toolbarbutton-icon")),
         newTabText: r(nt?.querySelector(".toolbarbutton-text")),
         tabRow: r(tab), tab: r(tab.querySelector(".tab-background")),
         tabIcon: r(tab.querySelector(".tab-icon-stack")),
         tabText: r(tab.querySelector(".tab-label-container")) };`,
    );
    d.geometry = geo;
    const nt = geo.newTab, tab = geo.tab;
    if (!nt || !tab || !geo.newTabIcon || !geo.tabIcon) {
      f.push(
        finding(
          "newtab-row",
          "the rows are not there",
          JSON.stringify(geo),
          "visible bug",
        ),
      );
      return;
    }
    const pairs: [string, number, number][] = [
      ["height", nt.height, tab.height],
      ["left edge", nt.left, tab.left],
      ["width", nt.width, tab.width],
      ["icon column", geo.newTabIcon.left, geo.tabIcon.left],
      ["icon size", geo.newTabIcon.width, 16],
      ["words start", geo.newTabText?.left ?? -1, geo.tabText?.left ?? -1],
    ];
    for (const [what, a, b] of pairs) {
      if (Math.abs(a - b) > 1) {
        f.push(finding(
          "newtab-row",
          `"New tab" and a tab differ in ${what}: ${a.toFixed(1)} against ${
            b.toFixed(1)
          }`,
          JSON.stringify(geo),
          "visible bug",
        ));
      }
    }
  } finally {
    await quit(s);
  }
}

/**
 * CA-25: a click on the space's name opens its menu (rename, icon, theme,
 * snapshot; delete with two spaces), and the space bar is a surface of its
 * own.
 */
export async function checkSpaceMenu(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  const fail = (
    what: string,
    got: unknown,
    severity: Severity = "visible bug",
  ) => f.push(finding("space-menu", what, JSON.stringify(got), severity));
  const openByClick = () =>
    chrome<{ state: string; items: string[] }>(
      m,
      `return (async () => {
         const menu = document.getElementById("hune-spaces-menu");
         const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
         document.querySelector("#hune-spaces .hune-spaces-name").click();
         await Promise.race([shown, new Promise((ok) => setTimeout(ok, 3000))]);
         const items = [...menu.children].filter((el) => !el.hidden && el.localName === "menuitem")
           .map((el) => el.id || el.getAttribute("label"));
         const state = menu.state;
         menu.hidePopup();
         return { state, items };
       })();`,
    );
  try {
    await sleep(3000);
    const one = await openByClick();
    d.oneSpace = one;
    if (one.state !== "open") {
      fail(
        "a click on the space's name opens no menu",
        one,
        "blocks daily use",
      );
    }
    for (const id of ["hune-spaces-edit"]) {
      if (!one.items.includes(id)) {
        fail(`the space menu has no ${id}`, one.items);
      }
    }
    if (one.items.includes("hune-spaces-delete")) {
      fail("one space: the menu offers to delete it", one.items);
    }
    await chrome(
      m,
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup",
         { detail: JSON.stringify(["Work", "Home"]) }));`,
    );
    await sleep(2500);
    const two = await openByClick();
    d.twoSpaces = two;
    if (!two.items.includes("hune-spaces-delete")) {
      fail(
        "two spaces: the menu does not offer to delete the space",
        two.items,
      );
    }
    const surface = await chrome<{ bar: string; column: string; ring: string }>(
      m,
      `return { bar: getComputedStyle(document.getElementById("hune-spaces")).backgroundColor, ring: getComputedStyle(document.getElementById("hune-spaces")).boxShadow,
         column: getComputedStyle(document.getElementById("sidebar-container")).backgroundColor };`,
    );
    d.surface = surface;
    if (surface.bar !== "rgba(0, 0, 0, 0)" || surface.ring !== "none") {
      fail(
        "the space bar is not discreet: it has a background or a ring",
        surface,
        "cosmetic",
      );
    }
    if (one.items.includes("hune-spaces-icon")) {
      fail("the space menu still has a separate Icon entry", one.items);
    }
    // Ctrl+Shift+Space (its <key>'s command): the new space card.
    const card = await chrome<boolean>(
      m,
      `document.getElementById("hune-key-space-new")?.doCommand();
       return new Promise((ok) => setTimeout(() => {
         const card = document.getElementById("hune-space-card");
         card?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
         ok(!!card);
       }, 1500));`,
    );
    d.newSpaceKey = card;
    if (!card) fail("Ctrl+Shift+Space does not open the new space card", card);
  } finally {
    await quit(s);
  }
}

/**
 * The extensions panel with no extension shows Hune's words, not
 * Firefox's (layout.ts extensionsEmptyState); its visible text is kept.
 */
export async function checkExtensionsEmpty(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  try {
    await sleep(3000);
    const seen = await chrome<
      { locale: string; heading: string; text: string; all: string }
    >(
      m,
      `return (async () => {
         const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
         for (const a of await AddonManager.getAddonsByTypes(["extension"])) {
           if (!a.isBuiltin && !a.isSystem) await a.uninstall();
         }
         await gUnifiedExtensions.togglePanel();
         await new Promise((ok) => setTimeout(ok, 2500));
         const view = document.getElementById("unified-extensions-view");
         const box = document.getElementById("unified-extensions-empty-state");
         const out = { locale: Services.locale.appLocaleAsBCP47,
           heading: box?.querySelector("h2")?.textContent ?? "",
           text: box?.querySelector("description")?.textContent ?? "",
           all: (view?.innerText ?? view?.textContent ?? "").replace(/\\s+/g, " ").trim() };
         await gUnifiedExtensions.togglePanel();
         return out;
       })();`,
    );
    d.seen = seen;
    // Ads are named only with a blocker installed and on (#404).
    const blocker = Deno.makeTempDirSync({ prefix: "hune-qa-blocker-" });
    Deno.writeTextFileSync(
      `${blocker}/manifest.json`,
      JSON.stringify({
        manifest_version: 2,
        name: "qa blocker",
        version: "1",
        browser_specific_settings: {
          gecko: { id: "uBlock0@raymondhill.net" },
        },
      }),
    );
    const blocked = await chrome<string>(
      m,
      `return (async () => {
         const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
         const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
         const addon = await AddonManager.installTemporaryAddon(new FileUtils.File(${
        JSON.stringify(blocker)
      }));
         await gUnifiedExtensions.togglePanel();
         await new Promise((ok) => setTimeout(ok, 2500));
         const text = document.getElementById("unified-extensions-empty-state")
           ?.querySelector("description")?.textContent ?? "";
         await gUnifiedExtensions.togglePanel();
         await addon.uninstall();
         return text;
       })();`,
    );
    Deno.removeSync(blocker, { recursive: true });
    d.blocked = blocked;
    const lang = pickLang(seen.locale);
    const more = " Add more from Manage extensions.";
    if (
      seen.text !== tr("Hune blocks trackers." + more, lang) ||
      blocked !== tr("Hune already blocks ads and trackers." + more, lang)
    ) {
      f.push(
        finding(
          "extensions-empty",
          "the extensions panel names ads without a blocker, or not with one",
          JSON.stringify({ without: seen.text, with: blocked }),
          "visible bug",
          "browser-features/chrome/common/hune-theme/layout.ts",
        ),
      );
    }
    // Hune's heading in the window's language ("Aucune extension" in French).
    if (seen.heading !== tr("No extensions yet", pickLang(seen.locale))) {
      f.push(
        finding(
          "extensions-empty",
          "the empty extensions panel does not show Hune's heading",
          JSON.stringify(seen),
          "visible bug",
          "browser-features/chrome/common/hune-theme/layout.ts",
        ),
      );
    }
    if (/Firefox|Mozilla|Some extensions/.test(seen.all)) {
      f.push(
        finding(
          "extensions-empty",
          "the extensions panel shows Firefox's text",
          JSON.stringify(seen),
          "visible bug",
        ),
      );
    }
  } finally {
    await quit(s);
  }
}

/** sRGB relative luminance of [r, g, b] in 0..255. */
export function luminance([r, g, b]: number[]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio of two opaque colours. */
export function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A colour with alpha laid over an opaque one. */
export function over(top: number[], under: number[]): number[] {
  const a = (top[3] ?? 255) / 255;
  return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));
}

/** The menu row under the cursor and the menu's surface, as RGBA. */
const ROW_COLOURS = `
  const [rowSel, surfaceSel] = arguments;
  const px = (colour) => {
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = c.height = 1;
    const ctx = c.getContext("2d");
    ctx.fillStyle = colour; ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  };
  const row = document.querySelector("[data-hune-qa-row]");
  const surface = document.querySelector(surfaceSel);
  return { active: row?.matches(":hover, [_moz-menuactive]") ?? false,
    row: px(getComputedStyle(row).backgroundColor),
    surface: px(getComputedStyle(surface).getPropertyValue("--hune-panel").trim()) };
`;

/**
 * Screen point (CSS px) of the first shown row of an open popup; the row
 * is marked data-hune-qa-row for ROW_COLOURS.
 */
const POPUP_POINT = `
  const [popupSel, rowSel] = arguments;
  const popup = document.querySelector(popupSel);
  for (const el of document.querySelectorAll("[data-hune-qa-row]")) el.removeAttribute("data-hune-qa-row");
  const row = [...document.querySelectorAll(rowSel)].find((el) => {
    const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0;
  });
  row.setAttribute("data-hune-qa-row", "");
  const screen = popup.getOuterScreenRect();
  const pr = popup.getBoundingClientRect(), rr = row.getBoundingClientRect();
  return [screen.left + rr.left - pr.left + rr.width / 2, screen.top + rr.top - pr.top + rr.height / 2, devicePixelRatio];
`;

/**
 * CA-26: under the real cursor, a row of the main menu's History submenu
 * and a row of a context menu have a fill at least 1.15:1 against the
 * menu's surface, by day and at night.
 */
export async function checkMenuHover(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  const skip = realPointer();
  if (skip) return skip;
  const s = await start(bin, { headed: true, prefs: QUIET_START });
  const { m } = s;
  const measure = async (
    what: string,
    popupSel: string,
    rowSel: string,
    theme: string,
  ) => {
    const [x, y, dpr] = await chrome<[number, number, number]>(
      m,
      POPUP_POINT,
      [popupSel, rowSel],
    );
    // From elsewhere: a cursor already on the spot sends no move.
    await moveCursor(x * dpr + 200, y * dpr + 200);
    await sleep(300);
    await moveCursor(x * dpr, y * dpr);
    await sleep(500);
    const c = await chrome<
      { active: boolean; row: number[]; surface: number[] }
    >(
      m,
      ROW_COLOURS,
      [rowSel, popupSel],
    );
    const ratio = contrast(over(c.row, c.surface), c.surface);
    d[`${what}-${theme}`] = { ...c, ratio: Number(ratio.toFixed(3)) };
    if (!c.active) {
      f.push(
        finding(
          "menu-hover",
          `${what} (${theme}): the row under the cursor is not active`,
          JSON.stringify(c),
          "visible bug",
        ),
      );
    } else if (ratio < 1.15) {
      f.push(
        finding(
          "menu-hover",
          `${what} (${theme}): the hover fill is ${
            ratio.toFixed(2)
          }:1 against the menu, under 1.15:1`,
          JSON.stringify(c),
          "visible bug",
        ),
      );
    }
  };
  try {
    await sleep(2500);
    await chrome(m, `gBrowser.addTrustedTab("about:robots");`);
    for (const theme of ["day", "night"]) {
      await setPref(m, "hune.theme.mode", theme);
      await sleep(800);
      await chrome(m, "window.focus(); PanelUI.show();");
      await sleep(1200);
      await chrome(
        m,
        `PanelUI.showSubView("hune-appmenu-historyView", document.getElementById("hune-appmenu-history"));`,
      );
      await sleep(1200);
      await measure(
        "history submenu",
        "#appMenu-popup",
        "#hune-appmenu-historyView .subviewbutton:not([disabled])",
        theme,
      );
      await chrome(m, "PanelUI.hide();");
      await sleep(600);
      await chrome(m, "gBrowser.translateTabContextMenu();");
      await chrome(
        m,
        `document.getElementById("tabContextMenu").openPopup(gBrowser.selectedTab, "after_start", 0, 0, true);`,
      );
      await sleep(1000);
      await measure(
        "tab menu",
        "#tabContextMenu",
        "#tabContextMenu > menuitem:not([hidden], [disabled])",
        theme,
      );
      await chrome(m, `document.getElementById("tabContextMenu").hidePopup();`);
      await sleep(400);
    }
  } finally {
    await quit(s);
  }
}

/** A page with a link and a free area, right-clicked at a point of the page. */
const MENU_PAGE = encodeURI(
  `data:text/html,<title>Menu</title><body style="margin:0;height:900px"><a href="https://example.com/" style="position:absolute;left:60px;top:60px;font:30px sans-serif">a link</a>`,
);

const OPEN_CONTENT_MENU = `
  const [x, y] = arguments;
  const b = gBrowser.selectedBrowser.getBoundingClientRect();
  return (async () => {
    const menu = document.getElementById("contentAreaContextMenu");
    const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
    window.synthesizeMouseEvent("contextmenu", b.left + x, b.top + y,
      { button: 2, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
    await Promise.race([shown, new Promise((ok) => setTimeout(ok, 4000))]);
    const visible = (el) => !el.hidden && getComputedStyle(el).display !== "none";
    const more = document.getElementById("${CONTENT_MORE_ID}");
    const out = {
      state: menu.state,
      shown: [...menu.children].filter(visible).map((el) => el.id || el.localName),
      moreLabel: more?.getAttribute("label") ?? null,
      moreShown: !!more && visible(more),
      inMore: ${JSON.stringify(CONTENT_MORE_ITEMS)}.filter((id) =>
        document.getElementById(id)?.parentElement?.id === "${CONTENT_MORE_ID}-popup"),
      moreKids: [...(more?.querySelector("menupopup")?.children ?? [])].filter(visible).length,
      keys: Object.fromEntries(["context-savepage", "context-selectall", "context-take-screenshot", "context-viewsource"]
        .map((id) => [id, document.getElementById(id)?.getAttribute("key") ?? null])),
    };
    menu.hidePopup();
    await new Promise((ok) => setTimeout(ok, 300));
    return out;
  })();`;

interface ContentMenu {
  state: string;
  shown: string[];
  moreLabel: string | null;
  moreShown: boolean;
  inMore: string[];
  moreKids: number;
  keys: Record<string, string | null>;
}

/**
 * #104: the page and link right-click menus. A link: open entries, then
 * copy, save, bookmark in that order, the rare actions under "More". The
 * page: the shortcuts next to Save, Select all, Screenshot and Page source,
 * "More tools" only when it holds something, and no line first, last or
 * doubled.
 */
export async function checkContentMenu(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_START });
  const { m } = s;
  const fail = (what: string, got: unknown) =>
    f.push(finding("content-menu", what, JSON.stringify(got), "visible bug"));
  const lines = (shown: string[]) => {
    for (let i = 0; i < shown.length; i++) {
      const sep = /sep/.test(shown[i]) || shown[i] === "menuseparator";
      if (
        sep && (i === 0 || i === shown.length - 1 || /sep/.test(shown[i - 1]))
      ) {
        return false;
      }
    }
    return true;
  };
  try {
    await sleep(3000);
    await openTab(m, MENU_PAGE);
    await m.setContext("chrome");
    await sleep(2500);
    const link = await chrome<ContentMenu>(m, OPEN_CONTENT_MENU, [80, 80]);
    d.link = link;
    if (link.state !== "open") fail("the link menu did not open", link);
    const at = (id: string) => link.shown.indexOf(id);
    for (
      const id of [
        "context-openlinkintab",
        "context-copylink",
        "context-savelink",
        "context-bookmarklink",
      ]
    ) {
      if (at(id) < 0) fail(`the link menu lost ${id}`, link.shown);
    }
    if (
      !(at("context-openlinkintab") < at("context-copylink") &&
        at("context-copylink") < at("context-savelink") &&
        at("context-savelink") < at("context-bookmarklink"))
    ) {
      fail("the link menu is not open, copy, save, bookmark", link.shown);
    }
    if (!lines(link.shown)) {
      fail("a line is first, last or doubled on a link", link.shown);
    }
    if (link.moreShown !== link.moreKids > 0) {
      fail("More is shown with nothing in it, or hidden with something", link);
    }
    if (
      link.moreShown &&
      link.moreLabel !==
        tr(
          "More",
          pickLang(
            await chrome<string>(m, "return Services.locale.appLocaleAsBCP47;"),
          ),
        )
    ) {
      fail("More has the wrong label on a link", link);
    }
    const page = await chrome<ContentMenu>(m, OPEN_CONTENT_MENU, [400, 500]);
    d.page = page;
    if (page.state !== "open") fail("the page menu did not open", page);
    for (const id of ["context-savepage", "context-selectall"]) {
      if (!page.shown.includes(id)) {
        fail(`the page menu lost ${id}`, page.shown);
      }
    }
    if (
      page.shown.includes("context-viewsource") ||
      page.shown.includes("context-inspect")
    ) {
      fail("Page source or Inspect is still at the first level", page.shown);
    }
    for (const id of CONTENT_MORE_ITEMS) {
      if (!page.inMore.includes(id)) {
        fail(`${id} is not under More tools`, page.inMore);
      }
    }
    if (
      page.keys["context-savepage"] !== "key_savePage" ||
      page.keys["context-selectall"] !== "key_selectAll"
    ) {
      fail("Save and Select all show no shortcut", page.keys);
    }
    if (page.moreShown !== page.moreKids > 0) {
      fail(
        "More tools is shown with nothing in it, or hidden with something",
        page,
      );
    }
    if (!lines(page.shown)) {
      fail("a line is first, last or doubled on the page", page.shown);
    }
  } finally {
    await quit(s);
  }
}
