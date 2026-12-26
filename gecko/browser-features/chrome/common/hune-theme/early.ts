/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The colour scheme of the window's own chrome, set from hune.theme.mode
// before the first window opens (NoranekoStartup) and again whenever the
// mode changes (index.ts). Firefox paints the window's first frame, and
// saves the Windows start-up skeleton, from browser.theme.toolbar-theme: left
// on "system" it showed night on a dark system while Hune's own theme was day.

import {
  parseCompactMode,
  parseMode,
  parseTopbarMode,
  parseUrlbarPosition,
  SITES_FOLLOW_PREF,
  sitesScheme,
} from "./controller.ts";
import {
  COMPACT_ATTR,
  COMPACT_MODE_ATTR,
  COMPACT_MODE_PREF,
  COMPACT_PREF,
  COMPACT_SIDEBAR_ATTR,
  COMPACT_SIDEBAR_PREF,
  FIRST_FONTS,
  parseCompactSidebar,
  READY_ATTR,
  SIDEBAR_START_PREF,
  TOPBAR_MODE_PREF,
  URLBAR_POSITION_PREF,
} from "./types.ts";
import { recordStartupFrames, STARTUP_FRAMES_PREF } from "./startup-frames.ts";

export const TOOLBAR_THEME_PREF = "browser.theme.toolbar-theme";
export const CONTENT_THEME_PREF = "browser.theme.content-theme";

/** Firefox's value for a mode: 0 dark, 1 light, 2 follow the system. */
export function schemeValue(mode: unknown): 0 | 1 | 2 {
  const m = parseMode(mode);
  return m === "night" ? 0 : m === "day" ? 1 : 2;
}

/**
 * Writes the two prefs when they differ from the mode: the window's scheme
 * is the mode's; the pages' is too unless "sites follow the browser's
 * theme" is off (sitesScheme).
 */
export function syncChromeScheme(prefs: {
  getStringPref(name: string, fallback: string): string;
  getIntPref(name: string, fallback: number): number;
  setIntPref(name: string, value: number): void;
  getBoolPref?(name: string, fallback: boolean): boolean;
}): void {
  const mode = prefs.getStringPref("hune.theme.mode", "system");
  const follow = prefs.getBoolPref?.(SITES_FOLLOW_PREF, true) ?? true;
  const wants: [string, number][] = [
    [TOOLBAR_THEME_PREF, schemeValue(mode)],
    [CONTENT_THEME_PREF, sitesScheme(mode, follow)],
  ];
  for (const [name, want] of wants) {
    if (prefs.getIntPref(name, 2) !== want) prefs.setIntPref(name, want);
  }
}

/** Hune's frame colours, as the first frame needs them (the same as `--hune-frame` in frame.css). */
export const FIRST_PAINT_DAY = "#F1E4D1";
export const FIRST_PAINT_NIGHT = "#121016";

/** On a private window's root from its DOMContentLoaded on. */
export const EARLY_PRIVATE_ATTR = "hune-early-private";

/**
 * The only paint a browser window gets before the theme feature runs: the
 * frame's colour on the root and on the page area until `hune-theme` is
 * set. Without it the first frame is Firefox's own (a dark system showed a
 * dark window, then the day theme; the page area showed Firefox's dark
 * panel colour, RC6 O6). Firefox paints that panel colour again on the
 * containers inside the page area, from a variable: it is set too, or they
 * cover the frame's colour with Firefox's grey for 300 ms (#372). A fixed day or night mode paints that colour
 * whatever the system says; "system" follows the media query, which the
 * colour scheme prefs (`syncChromeScheme`, already set) drive. Private
 * windows are always night: Firefox's own attribute comes too late,
 * EARLY_PRIVATE_ATTR with the document (watchEarlyLayout).
 */
export function firstPaintCss(mode: unknown = "system"): string {
  const root = `:root[windowtype="navigator:browser"]:not([hune-theme])`;
  const paint = (colour: string, sel = root) =>
    `${sel},${sel} #tabbrowser-tabpanels{--tabpanel-background-color:${colour}!important;background-color:${colour}!important}`;
  const m = parseMode(mode);
  const priv = `${root}:is([privatebrowsingmode],[${EARLY_PRIVATE_ATTR}])`;
  const night = paint(FIRST_PAINT_NIGHT, priv);
  // Compact mode that hides the sidebar: the first frame has no sidebar
  // either (the attributes come from watchEarlyLayout), not Firefox's own
  // until the theme feature lays Hune's out (#125).
  // The default layout (Firefox's sidebar and toolbars) is never shown: the
  // first frames are the frame's colour, then Hune's layout in the saved
  // state. Transparent, not hidden: the address field keeps the focus Firefox
  // gives it at start (Ctrl+N). Pop-ups with no toolbar are left alone. A
  // window whose theme feature fails shows its bars after REVEAL_MS
  // (watchEarlyLayout). The animation is the last resort, for a window where
  // that did not run either: its clock goes on while the window is stuck, and
  // 4 s of it showed Firefox's bars at the end of a slow start (#372).
  const hide =
    `:root[windowtype="navigator:browser"]:not([${READY_ATTR}]):not([chromehidden~="toolbar"]) :is(#navigator-toolbox,#sidebar-container,#sidebar-launcher-splitter){opacity:0;animation:hune-reveal 0s 30s forwards}@keyframes hune-reveal{to{opacity:1}}`;
  const compact =
    `${root}:not([hune-early-expired])[${COMPACT_ATTR}="true"]:not([${COMPACT_MODE_ATTR}="top"]) #sidebar-container{display:none!important}`;
  if (m === "day") return paint(FIRST_PAINT_DAY) + night + compact + hide;
  if (m === "night") return paint(FIRST_PAINT_NIGHT) + compact + hide;
  return paint(FIRST_PAINT_DAY) +
    `@media (prefers-color-scheme:dark){${paint(FIRST_PAINT_NIGHT)}}` + night +
    compact + hide;
}

/**
 * Up to 1.0.3 the top bar could be "hidden"; that mode is gone and reduced
 * is the closest one left. Before the first window, so Settings, the layout
 * menu and the first frame all show it.
 */
export function migrateTopbarMode(prefs: {
  getStringPref(name: string, fallback: string): string;
  setStringPref(name: string, value: string): void;
}): void {
  if (prefs.getStringPref(TOPBAR_MODE_PREF, "normal") === "hidden") {
    prefs.setStringPref(TOPBAR_MODE_PREF, "reduced");
  }
}

/**
 * Writes the saved compact choice on a browser window's root as soon as its
 * document is parsed, before the theme feature (which sets the same
 * attributes again, with no motion on a window's first call) and before the
 * first frame.
 */
export function applyEarlyLayout(
  root: { setAttribute(name: string, value: string): void },
  prefs: {
    getBoolPref(name: string, fallback: boolean): boolean;
    getStringPref(name: string, fallback: string): string;
  },
): void {
  root.setAttribute(
    COMPACT_ATTR,
    String(prefs.getBoolPref(COMPACT_PREF, false)),
  );
  root.setAttribute(
    COMPACT_MODE_ATTR,
    parseCompactMode(prefs.getStringPref(COMPACT_MODE_PREF, "left")),
  );
  root.setAttribute(
    COMPACT_SIDEBAR_ATTR,
    parseCompactSidebar(prefs.getStringPref(COMPACT_SIDEBAR_PREF, "push")),
  );
  root.setAttribute(
    "hune-urlbar-position",
    parseUrlbarPosition(prefs.getStringPref(URLBAR_POSITION_PREF, "top")),
  );
  root.setAttribute(
    "hune-topbar-mode",
    parseTopbarMode(prefs.getStringPref(TOPBAR_MODE_PREF, "normal")),
  );
  // Firefox sets this itself once the sidebar starts; Hune's rules key on it.
  if (!prefs.getBoolPref(SIDEBAR_START_PREF, true)) {
    root.setAttribute("sidebar-positionend", "true");
  }
  // Proof that the early path ran on this window (the QA check reads it).
  root.setAttribute("hune-early-layout", "");
}

/** A browser window, for what its first visible frame draws. */
interface DrawingWindow {
  FontFace: new (family: string, source: string, descriptors: object) => {
    load(): Promise<unknown>;
  };
  Image: new () => { src: string };
  document: { fonts: { add(font: unknown): void } };
}

/**
 * Fetches the fonts and the tab list's icons as the first window opens. Asked
 * at their first use, the texts came after the first visible frame (#357).
 * A later window that does not find them in Gecko's cache waits for the font
 * (topbar.ts).
 */
export function fetchFirstFrame(win: DrawingWindow): void {
  for (const [family, file, weight] of FIRST_FONTS) {
    const font = new win.FontFace(
      family,
      `url("chrome://hune-fonts/content/${file}")`,
      { weight, style: "normal" },
    );
    win.document.fonts.add(font);
    font.load().catch(console.error);
  }
  for (
    const src of [
      "chrome://hune-pages/content/favicon.svg",
      "resource://content-accessible/close-12.svg",
    ]
  ) {
    new win.Image().src = src;
  }
}

/** How long the first-frame rules hold without the theme feature. */
export const REVEAL_MS = 4000;
/** Counted in steps, one at a time: a window stuck for seconds counts one. */
export const REVEAL_STEP_MS = 500;

/** Held for the session: the window watcher does not keep an observer alive. */
const watchers: unknown[] = [];

/** Starts the early layout for every browser window opened from now on. */
export function watchEarlyLayout(
  ww: {
    registerNotification(observer: {
      observe(subject: unknown, topic: string): void;
    }): void;
  },
  prefs: Parameters<typeof applyEarlyLayout>[1],
  isPrivate: (win: unknown) => boolean,
): void {
  let fetched = false;
  const observer = {
    observe(subject: unknown, topic: string) {
      if (topic !== "domwindowopened") return;
      const win = subject as {
        document: {
          documentElement: {
            getAttribute(name: string): string | null;
            setAttribute(name: string, value: string): void;
            hasAttribute(name: string): boolean;
          } | null;
        } | null;
        addEventListener(type: string, fn: () => void, opts: object): void;
        setTimeout(fn: () => void, ms: number): void;
      };
      win.addEventListener("DOMContentLoaded", () => {
        const root = win.document?.documentElement;
        if (root?.getAttribute("windowtype") !== "navigator:browser") return;
        // The theme feature never ran: the bars show, and the sidebar of a
        // compact window comes back.
        let steps = REVEAL_MS / REVEAL_STEP_MS;
        const step = () => {
          if (--steps) {
            win.setTimeout(step, REVEAL_STEP_MS);
            return;
          }
          if (!root.hasAttribute("hune-theme")) {
            root.setAttribute("hune-early-expired", "");
          }
          root.setAttribute(READY_ATTR, "");
        };
        win.setTimeout(step, REVEAL_STEP_MS);
        try {
          applyEarlyLayout(root, prefs);
          if (isPrivate(win)) root.setAttribute(EARLY_PRIVATE_ATTR, "");
        } catch (error) {
          console.error("[Hune] early layout not set:", error);
        }
        if (!fetched) {
          fetched = true;
          try {
            fetchFirstFrame(win as unknown as DrawingWindow);
          } catch (error) {
            console.error("[Hune] font and icons not fetched early:", error);
          }
        }
        if (prefs.getBoolPref(STARTUP_FRAMES_PREF, false)) {
          recordStartupFrames(
            win as unknown as Parameters<typeof recordStartupFrames>[0],
          );
        }
      }, { once: true });
    },
  };
  watchers.push(observer);
  ww.registerNotification(observer);
}

/**
 * Before any CSS, Gecko fills a new top-level window with the system colour
 * "Window" in the window's own scheme (widget/windows/nsWindow.cpp, Show:
 * ClearWindow, LookAndFeel Window, ColorSchemeForChrome, no stand-ins): white
 * on a light scheme, Gecko's grey on a dark one, then the frame. These two
 * prefs replace that colour (widget/nsXPLookAndFeel.cpp, "ui.window" and its
 * ".dark" variant), so the native fill is already the frame's day or night.
 * The scheme is the one browser.theme.toolbar-theme gives
 * (`syncChromeScheme`), saved with the profile: the next start fills with the
 * last session's day or night. Chrome documents without a background of
 * their own take the same colour (layout/style/PreferenceSheet.cpp).
 */
export const NATIVE_FILL_PREFS: Readonly<Record<string, string>> = {
  "ui.window": FIRST_PAINT_DAY,
  "ui.window.dark": FIRST_PAINT_NIGHT,
};

/**
 * Writes NATIVE_FILL_PREFS, or takes Hune's values back under a high
 * contrast theme: there "Window" is the background the user chose for pages
 * and dialogs, and must stay theirs. A value the user set is left alone.
 */
export function syncNativeFill(
  prefs: {
    getStringPref(name: string, fallback: string): string;
    setStringPref(name: string, value: string): void;
    prefHasUserValue(name: string): boolean;
    clearUserPref(name: string): void;
  },
  highContrast: boolean,
): void {
  for (const [name, colour] of Object.entries(NATIVE_FILL_PREFS)) {
    const current = prefs.prefHasUserValue(name)
      ? prefs.getStringPref(name, "")
      : null;
    if (highContrast) {
      if (current === colour) prefs.clearUserPref(name);
    } else if (current === null) {
      prefs.setStringPref(name, colour);
    }
  }
}

let firstPaint: unknown = null;

/**
 * Registers that sheet for every browser window, before the first one opens,
 * and again in place of the last one when the mode changes: a window opened
 * after that starts in the new mode's colour.
 */
export function registerFirstPaint(
  sss: {
    USER_SHEET: number;
    sheetRegistered(uri: unknown, type: number): boolean;
    loadAndRegisterSheet(uri: unknown, type: number): void;
    unregisterSheet(uri: unknown, type: number): void;
  },
  newURI: (spec: string) => unknown,
  mode: unknown = "system",
): void {
  const uri = newURI(
    `data:text/css,${encodeURIComponent(firstPaintCss(mode))}`,
  );
  if (sss.sheetRegistered(uri, sss.USER_SHEET)) return;
  if (firstPaint) sss.unregisterSheet(firstPaint, sss.USER_SHEET);
  sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
  firstPaint = uri;
}

/** Narrowest default window (RC6, C4): the sidebar, a page and its gaps. */
export const MIN_DEFAULT_WIDTH = 1080;

/**
 * The first window's size and place on a screen whose usable area is
 * `avail` (CSS px), for a profile that has none saved yet. Firefox's own
 * default is 90 % of the screen up to 1280 x 1040, which left Hune at
 * about 1000 px on a small laptop screen: at least MIN_DEFAULT_WIDTH, never
 * wider than the screen, centred. A screen narrower than that gets the
 * window maximised.
 */
export function defaultWindowSize(avail: {
  x: number;
  y: number;
  width: number;
  height: number;
}): {
  width: number;
  height: number;
  screenX: number;
  screenY: number;
  maximized: boolean;
} {
  const width = Math.round(
    Math.min(
      avail.width,
      Math.max(MIN_DEFAULT_WIDTH, Math.min(avail.width * 0.9, 1280)),
    ),
  );
  const height = Math.round(Math.min(avail.height * 0.9, 1040));
  return {
    width,
    height,
    screenX: Math.round(avail.x + (avail.width - width) / 2),
    screenY: Math.round(avail.y + (avail.height - height) / 2),
    maximized: avail.width < MIN_DEFAULT_WIDTH,
  };
}

/** What the first window is opened at, for the QA (`window-default`). */
export const FIRST_SIZE_PREF = "hune.window.firstSize";

/**
 * Saves that size as the main window's own (xulStore), before the first
 * window opens, when the profile has no saved size: Firefox then opens the
 * window at it. Returns what was saved, or null.
 */
export function seedWindowSize(
  store: {
    hasValue(doc: string, id: string, attr: string): boolean;
    setValue(doc: string, id: string, attr: string, value: string): void;
  },
  avail: { x: number; y: number; width: number; height: number } | null,
  chromeUrl = "chrome://browser/content/browser.xhtml",
): ReturnType<typeof defaultWindowSize> | null {
  if (!avail || avail.width <= 0 || avail.height <= 0) return null;
  if (store.hasValue(chromeUrl, "main-window", "width")) return null;
  const size = defaultWindowSize(avail);
  const set = (attr: string, value: string) =>
    store.setValue(chromeUrl, "main-window", attr, value);
  set("width", String(size.width));
  set("height", String(size.height));
  set("screenX", String(size.screenX));
  set("screenY", String(size.screenY));
  set("sizemode", size.maximized ? "maximized" : "normal");
  return size;
}
