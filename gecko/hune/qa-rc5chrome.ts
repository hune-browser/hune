// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the browser chrome after the RC4 test (RC5).
//   layout-menu      the right-click layout menu is one list of radio items
//                    under headings, every word in French when the language
//                    is French, no segmented row.
//   frame-seamless   one background behind the window: the bars, the sidebar
//                    and the browser area paint nothing of their own, day and
//                    night, plain, tinted and with a space colour; hover
//                    tints stay under 5 %; popups follow a space colour.
//   startup-theme    the window's colour scheme prefs follow hune.theme.mode
//                    from the first window, whatever the system says; the
//                    native fill before any CSS is the frame's day and night.
//   bookmarks-layout the bookmarks bar never overlaps the page card or the
//                    sidebar, sidebar left or right, address on top or in the
//                    sidebar, top bar normal or reduced.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { type Finding, finding, poll, quit, sleep, start } from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

async function run<T>(
  m: { executeScript(s: string, a?: unknown[]): Promise<unknown> },
  script: string,
  args: unknown[] = [],
): Promise<T> {
  return await m.executeScript(script, args) as T;
}

/** The menu's items, read as the menu shows them. */
const MENU_READ = `
  const menu = document.getElementById("hune-layout-menu");
  menu.dispatchEvent(new Event("popupshowing"));
  return [...menu.querySelectorAll("menuitem, menu, menugroup")].map((el) => ({
    tag: el.localName, id: el.id, label: el.getAttribute("label") ?? "",
    type: el.getAttribute("type") ?? "", hidden: el.hidden,
    top: el.parentElement === menu,
  }));
`;

/** Rows of the panel menu's first level at most (RC6, B3): the rest waits in "Layout". */
const TOP_ROWS_MAX = 9;

export async function checkLayoutMenu(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "layout-menu",
        what,
        JSON.stringify(got),
        "visible bug",
        "browser-features/chrome/common/hune-theme/layout.ts",
      ),
    );
  const s = await start(bin, {
    prefs: {
      ...QUIET,
      "intl.locale.requested": "fr",
      "hune.urlbar.position": "sidebar",
    },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    const rows = await run<
      {
        tag: string;
        id: string;
        label: string;
        type: string;
        hidden: boolean;
        top: boolean;
      }[]
    >(s.m, MENU_READ);
    d.rows = rows;
    const top = rows.filter((r) => r.top && !r.hidden);
    d.topRows = top.length;
    if (top.length > TOP_ROWS_MAX) {
      fail(
        `the layout menu's first level has ${top.length} rows (over ${TOP_ROWS_MAX})`,
        top.map((r) => r.id || r.label),
      );
    }
    const sub = rows.find((r) => r.id === "hune-layout-sub");
    if (!sub?.top || sub.tag !== "menu") {
      fail('the layout menu has no "Layout" submenu', top.map((r) => r.id));
    }
    const notNested = rows.filter((r) =>
      r.top && /^hune-layout-(side|urlbar|topbar)-/.test(r.id)
    );
    if (notNested.length) {
      fail(
        "position, address bar or top bar choices are on the first level",
        notNested.map((r) => r.id),
      );
    }
    if (rows.some((r) => r.tag === "menugroup")) {
      fail("the layout menu still has a segmented row", rows);
    }
    for (
      const id of [
        "hune-layout-compact-off",
        "hune-layout-compact-icons",
        "hune-layout-compact-sidebar",
        "hune-layout-compact-all",
        "hune-layout-side-left",
        "hune-layout-side-right",
        "hune-layout-urlbar-top",
        "hune-layout-urlbar-sidebar",
        "hune-layout-topbar-normal",
        "hune-layout-topbar-reduced",
        "hune-layout-more",
      ]
    ) {
      const row = rows.find((r) => r.id === id);
      if (!row) fail(`the layout menu has no ${id}`, rows.map((r) => r.id));
      else if (row.hidden) {
        fail(`${id} is hidden with the address in the sidebar`, row);
      }
    }
    const english =
      /\b(Sidebar|Address|Top bar|Left|Right|On top|In the|Normal|Reduced|Compact|Off|Hide|Icons)\b/;
    const left = rows.filter((r) => english.test(r.label));
    if (left.length) fail("English words left in the French layout menu", left);
  } finally {
    await quit(s);
  }
}

const FRAME_READ = `
  const bg = (e) => { const c = getComputedStyle(e); return { color: c.backgroundColor, image: c.backgroundImage }; };
  const q = (s) => document.querySelector(s);
  const probe = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
  probe.style.cssText = "position:fixed;width:1px;height:1px;background:var(--hune-popup)";
  document.body.append(probe);
  const popup = getComputedStyle(probe).backgroundColor;
  probe.style.background = "var(--hune-panel)";
  const panel = getComputedStyle(probe).backgroundColor;
  probe.style.background = "var(--hune-hover)";
  const hover = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return { toolbox: bg(q("#navigator-toolbox")), browser: bg(q("#browser")),
    sidebar: bg(q("#sidebar-container")), main: bg(q("sidebar-main")),
    body: bg(document.body), popup, panel, hover,
    tinted: document.documentElement.getAttribute("hune-space-tinted") };
`;

interface Paint {
  color: string;
  image: string;
}

interface Frame {
  toolbox: Paint;
  browser: Paint;
  sidebar: Paint;
  main: Paint;
  body: Paint;
  popup: string;
  panel: string;
  hover: string;
  tinted: string | null;
}

const alphaOf = (c: string) => {
  const m = c.match(/\/\s*([\d.]+)\s*\)|rgba\([^)]*,\s*([\d.]+)\)/);
  return c === "transparent" ? 0 : m ? Number(m[1] ?? m[2]) : 1;
};

export async function checkFrameSeamless(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "frame-seamless",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/frame.css",
      ),
    );
  for (const theme of ["day", "night"]) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": theme },
    });
    try {
      await s.m.setContext("chrome");
      await sleep(3000);
      const states: Record<string, () => Promise<unknown>> = {
        plain: async () => {},
        tint: () =>
          run(
            s.m,
            `Services.prefs.setStringPref("hune.theme.tint", "#7A9ACD"); return true;`,
          ),
        space: async () => {
          const id = await run<string>(
            s.m,
            "return window.workspacesFuncs.getSelectedWorkspaceID();",
          );
          await run(
            s.m,
            `Services.prefs.setStringPref("hune.spaces.looks",
               JSON.stringify({ [arguments[0]]: { icon: "gust", color: "sky", purpose: "other" } })); return true;`,
            [id],
          );
        },
      };
      for (const [name, set] of Object.entries(states)) {
        await set();
        await sleep(1500);
        const r = await run<Frame>(s.m, FRAME_READ);
        d[`${theme}-${name}`] = r;
        for (const part of ["toolbox", "browser", "sidebar", "main"] as const) {
          if (alphaOf(r[part].color) > 0) {
            fail(`${theme}/${name}: ${part} paints its own colour`, r[part]);
          }
        }
        for (const part of ["toolbox", "browser", "main"] as const) {
          if (r[part].image !== "none") {
            fail(`${theme}/${name}: ${part} paints its own layers`, r[part]);
          }
        }
        if (alphaOf(r.hover) > 0.05) {
          fail(`${theme}/${name}: the hover tint is above 5 %`, r.hover);
        }
        if (name === "space" && r.tinted && r.popup === r.panel) {
          fail(`${theme}/space: popups ignore the space's colour`, r);
        }
      }
    } finally {
      await quit(s);
    }
  }
}

/**
 * What Gecko fills a new window with before any CSS: the system colour
 * Window, without stand-ins in a chrome document, in the window's scheme
 * (nsWindow::Show, ClearWindow), read in both schemes.
 */
const NATIVE_FILL_READ = `
  const probe = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
  probe.style.cssText = "position:fixed;width:1px;height:1px;background-color:Window;color-scheme:light";
  document.body.append(probe);
  const light = getComputedStyle(probe).backgroundColor;
  probe.style.colorScheme = "dark";
  const dark = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const ui = (n) => Services.prefs.prefHasUserValue(n) ? Services.prefs.getStringPref(n) : "";
  return { light, dark,
    contrast: !matchMedia("(prefers-contrast: no-preference)").matches,
    prefs: [ui("ui.window"), ui("ui.window.dark")] };
`;

interface NativeFill {
  light: string;
  dark: string;
  contrast: boolean;
  prefs: [string, string];
}

/** The frame's day and night (early.ts FIRST_PAINT_DAY, FIRST_PAINT_NIGHT). */
const NATIVE_FILL = { light: "rgb(241, 228, 209)", dark: "rgb(18, 16, 22)" };

const matchesFrame = (v: NativeFill | undefined) =>
  v?.light === NATIVE_FILL.light && v?.dark === NATIVE_FILL.dark;

export async function checkStartupTheme(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  for (
    const [mode, want] of [["day", 1], ["night", 0], ["system", 2]] as const
  ) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": mode },
    });
    try {
      await s.m.setContext("chrome");
      // The theme feature loads after session restore.
      await poll(
        () =>
          run<boolean>(
            s.m,
            `return document.documentElement.hasAttribute("hune-theme");`,
          ),
        Boolean,
        20,
      );
      const got = await run<
        {
          toolbar: number;
          content: number;
          skeleton: boolean;
          firstFrame: string;
          theme: string | null;
        }
      >(
        s.m,
        `const root = document.documentElement;
         const had = root.getAttribute("hune-theme");
         root.removeAttribute("hune-theme");
         const firstFrame = getComputedStyle(root).backgroundColor;
         if (had) root.setAttribute("hune-theme", had);
         return { toolbar: Services.prefs.getIntPref("browser.theme.toolbar-theme", 2),
          content: Services.prefs.getIntPref("browser.theme.content-theme", 2),
          skeleton: Services.prefs.getBoolPref("browser.startup.preXulSkeletonUI", true),
          firstFrame,
          theme: root.getAttribute("hune-theme") };`,
      );
      const wantFrame = mode === "day"
        ? "rgb(241, 228, 209)"
        : mode === "night"
        ? "rgb(18, 16, 22)"
        : null;
      if (got.skeleton) {
        f.push(
          finding(
            "startup-theme",
            "the Windows start-up skeleton is still on",
            JSON.stringify(got),
            "visible bug",
            "hune/prefs/hune.js",
          ),
        );
      }
      if (wantFrame && got.firstFrame !== wantFrame) {
        f.push(
          finding(
            "startup-theme",
            `hune.theme.mode=${mode}: the frame before the theme is ${got.firstFrame}, not ${wantFrame}`,
            JSON.stringify(got),
            "visible bug",
            "browser-features/chrome/common/hune-theme/early.ts",
          ),
        );
      }
      d[mode] = got;
      // RC6 O6: the native fill, before any CSS, is the frame's colour in
      // both schemes (a high contrast runner keeps its own). The theme
      // feature writes the prefs; the system colours follow a moment later.
      const fill = await poll(
        () => run<NativeFill>(s.m, NATIVE_FILL_READ),
        (v) => v?.contrast || matchesFrame(v),
        10,
      );
      d[`${mode}-nativeFill`] = fill;
      if (!fill?.contrast && !matchesFrame(fill)) {
        f.push(
          finding(
            "startup-theme",
            `hune.theme.mode=${mode}: a new window is filled with ${
              JSON.stringify(fill?.light)
            } (light) / ${
              JSON.stringify(fill?.dark)
            } (dark) before its first frame, not the frame's ${NATIVE_FILL.light} / ${NATIVE_FILL.dark}`,
            JSON.stringify(fill),
            "visible bug",
            "browser-features/chrome/common/hune-theme/early.ts",
          ),
        );
      }
      if (got.toolbar !== want || got.content !== want) {
        f.push(
          finding(
            "startup-theme",
            `hune.theme.mode=${mode}: the window's scheme prefs are not ${want} at start`,
            JSON.stringify(got),
            "visible bug",
            "browser-features/chrome/common/hune-theme/early.ts",
          ),
        );
      }
      if (mode !== "system" && got.theme !== mode) {
        f.push(
          finding(
            "startup-theme",
            `hune.theme.mode=${mode}: the root theme is ${got.theme}`,
            JSON.stringify(got),
            "visible bug",
          ),
        );
      }
    } finally {
      await quit(s);
    }
  }
}

const BOOKMARKS_READ = `
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? { l: b.left, r: b.right, t: b.top, b: b.bottom } : null; };
  const items = [...document.querySelectorAll("#PersonalToolbar .bookmark-item")].map(r).filter(Boolean);
  return { bar: r(document.getElementById("PersonalToolbar")), items, card: r(document.getElementById("tabbrowser-tabbox")),
    field: r(document.querySelector("#nav-bar #urlbar-container .urlbar-background")),
    sidebar: r(document.getElementById("sidebar-container")), w: innerWidth };
`;

interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

const overlap = (a: Box, b: Box) =>
  Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 &&
  Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2;

export async function checkBookmarksLayout(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      ...QUIET,
      "hune.theme.mode": "day",
      "browser.toolbars.bookmarks.visibility": "always",
    },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await run(
      s.m,
      `return (async () => {
         await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.com/", title: "Example" });
         await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/", title: "Other" });
         return true;
       })();`,
    );
    const combos: [boolean, string, string][] = [];
    for (const side of [true, false]) {
      combos.push([side, "top", "normal"]);
      for (const bar of ["normal", "reduced"]) {
        combos.push([side, "sidebar", bar]);
      }
    }
    for (const [onStart, url, bar] of combos) {
      const tag = `${onStart ? "left" : "right"}/${url}/${bar}`;
      await run(
        s.m,
        `Services.prefs.setBoolPref("sidebar.position_start", arguments[0]);
         Services.prefs.setStringPref("hune.urlbar.position", arguments[1]);
         Services.prefs.setStringPref("hune.topbar.mode", arguments[2]); return true;`,
        [onStart, url, bar],
      );
      await sleep(1800);
      const g = await run<{
        bar: Box | null;
        items: Box[];
        card: Box | null;
        field: Box | null;
        sidebar: Box | null;
        w: number;
      }>(s.m, BOOKMARKS_READ);
      d[tag] = g;
      const fail = (what: string) =>
        f.push(
          finding(
            "bookmarks-layout",
            `${tag}: ${what}`,
            JSON.stringify(g),
            "visible bug",
            "hune/chrome/theme/topbar.css",
          ),
        );
      if (!g.bar || !g.card || !g.items.length) {
        fail("the bookmarks bar is not measurable");
        continue;
      }
      if (g.bar.b > g.card.t + 1) {
        fail("the bookmarks bar runs into the page card");
      }
      // As much room under the bookmarks as over them: over them is the
      // address field, or the window's edge when they are in its row.
      const above = g.items[0].t - (g.field?.b ?? 0);
      const below = g.card.t - g.items[0].b;
      if (below < above - 0.5 || below > above + 2.5) {
        fail(`${above} px over the bookmarks, ${below} px under them`);
      }
      for (const item of g.items) {
        if (g.sidebar && overlap(item, g.sidebar)) {
          fail("a bookmark overlaps the sidebar");
          break;
        }
        if (item.l < -1 || item.r > g.w + 1) {
          fail("a bookmark is outside the window");
          break;
        }
        if (item.l < g.card.l - 1 || item.r > g.card.r + 1) {
          fail("a bookmark is outside the page card's span");
          break;
        }
      }
    }
  } finally {
    await quit(s);
  }
}
