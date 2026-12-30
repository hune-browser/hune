/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Hune's look: loads hune/chrome/theme/hune.css into the browser window,
// sets hune-theme="day|night" from the hune.theme.mode pref and the system
// colour scheme, and toggles compact mode (hune-compact) with Ctrl+B:
// the sidebar, or the sidebar and the top bar (hune.compact.mode), hide;
// the sidebar slides back over the page card from the window edge (peek).
// Going in and out of compact mode is one motion, the sidebar's width, as
// long as hune.ui.animationMs says. Also the layout menu, the sidebar's
// head and Ctrl+1 to Ctrl+9 for spaces (redesign T2).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import Workspaces from "../workspaces/index.ts";
import { workspacesDataStore } from "../workspaces/data/data.ts";
import { enabled as spacesEnabled } from "../workspaces/data/config.ts";
import {
  clearTopBar,
  earlierFoldToggle,
  extensionsEmptyState,
  extensionsInUrlbar,
  hideSidebarTools,
  isIconsOnly,
  labelTabGroups,
  layoutMenu,
  plainPlaceholder,
  sidebarHeadLayout,
} from "./layout.ts";
import { tr } from "./locale.ts";
import { syncChromeScheme, syncNativeFill } from "./early.ts";
import { isUntouched } from "../hune-launcher/keys.ts";
import { sleepingTitles } from "./sleeping-titles.ts";
import { releaseClosingTabs } from "./closing-tabs.ts";
import { isEnabled as paletteEnabled } from "../command-palette/config.ts";
import { takeKeyCommands } from "./keys.ts";
import { applyShortcuts } from "./shortcuts.ts";
import { alignTopBar } from "./topbar.ts";
import { ICONS_MOTION_ATTR, iconsOnlyMotion } from "./icons-motion.ts";
import { reloadButton } from "./reload.ts";
import { darkBookmarkIcons } from "./bookmark-icons.ts";
import { urlbarIcons } from "./urlbar-icons.ts";
import {
  type FullScreenWindow,
  inFullScreen,
  inPageFullScreen,
  leaveFullScreen,
  paletteKey,
} from "./fullscreen.ts";
import { faviconBox } from "./favicon.ts";
import { iconsOnlyAfterResize } from "./narrow.ts";
import { sidebarEdgeDrag } from "./sidebar-drag.ts";
import { responsiveModeCleanup } from "./devtools.ts";
import { popupOpenMark } from "./popups.ts";
import { huneAppMenu } from "./appmenu.ts";
import { compactPeek, SIDEBAR_PEEK, TOPBAR_PEEK } from "./peek.ts";
import { contentMenuByContext } from "./content-menu.ts";
import { tabMenuByContext } from "./tab-menu.ts";
import { reduceTransparency } from "./transparency.ts";
import {
  ANIMATION_DEFAULT_MS,
  ANIMATION_MS_PREF,
  hiddenBars,
  nextCompactStep,
  parseAnimationMs,
  parseCompactMode,
  parseMode,
  peekWidth,
  resolveTheme,
  type SidebarWidths,
  SITES_FOLLOW_PREF,
  sitesScheme,
  SPACE_NUMBER_KEYS,
  spaceIndexForKey,
} from "./controller.ts";
import {
  COMPACT_ATTR,
  COMPACT_MODE_ATTR,
  COMPACT_MODE_PREF,
  COMPACT_PREF,
  COMPACT_SIDEBAR_ATTR,
  COMPACT_SIDEBAR_PREF,
  CONTENT_SCHEME_PREF,
  EARLIER_FOLDED_PREF,
  FOLD_EARLIER_PREF,
  ONBOARDING_DONE_PREF,
  ONBOARDING_SHOWN_PREF,
  PAGES_SHEET,
  PALETTE_TOGGLE_EVENT,
  parseCompactSidebar,
  THEME_ATTR,
  THEME_MODE_PREF,
  THEME_SHEET,
} from "./types.ts";

function isWindowPrivate(win: Window): boolean {
  const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };
  return PrivateBrowsingUtils.isWindowPrivate(win);
}

@noraComponent(import.meta.hot)
export default class HuneTheme extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as Window & {
      windowUtils?: nsIDOMWindowUtils;
    };
    const root = document.documentElement;
    if (!root) return;

    let sheetLoaded = false;
    try {
      const utils = win.windowUtils;
      if (utils) {
        utils.loadSheetUsingURIString(THEME_SHEET, utils.AUTHOR_SHEET ?? 2);
        sheetLoaded = true;
      }
    } catch (e) {
      console.error("[HuneTheme] could not load the theme sheet", e);
    }

    // RC17: icons that come and go fade in (misc.css, "motion"), never on
    // the window's first paint.
    // RC18: a window whose start promise was not there yet when the theme
    // started still gets its fades, on its load.
    const fades = () =>
      win.setTimeout(() => root.setAttribute("hune-fades", ""), 500);
    const started = (win as Window & { delayedStartupPromise?: Promise<void> })
      .delayedStartupPromise;
    if (started) started.then(fades);
    else if (document.readyState === "complete") fades();
    else win.addEventListener("load", fades, { once: true });

    // Floorp's pages (settings hub, welcome) in Hune's colours: one user
    // sheet for the whole app, registered by the first window.
    try {
      const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
        Ci.nsIStyleSheetService,
      );
      const uri = Services.io.newURI(PAGES_SHEET);
      if (!sss.sheetRegistered(uri, sss.USER_SHEET ?? 1)) {
        sss.loadAndRegisterSheet(uri, sss.USER_SHEET ?? 1);
      }
    } catch (e) {
      console.error("[HuneTheme] could not register the pages sheet", e);
    }

    const dark = win.matchMedia("(prefers-color-scheme: dark)");
    // Private windows are always night, with their own tint (private.css),
    // so they cannot be mistaken for normal ones. Asked of the window, not of
    // its privatebrowsingmode attribute: Firefox sets that after this runs,
    // and a private window by day was left on the day tokens (white address
    // field, find field and tab row on its dark frame).
    const isPrivate = isWindowPrivate(win);
    const applyTheme = () => {
      const mode = parseMode(
        Services.prefs.getStringPref(THEME_MODE_PREF, "system"),
      );
      const next = isPrivate
        ? "night"
        : resolveTheme(mode, dark?.matches ?? false);
      if (!isPrivate) syncChromeScheme(Services.prefs);
      const prev = root.getAttribute(THEME_ATTR);
      // Day and night cross-fade when one turns into the other; the first
      // paint is not animated.
      const doc = document as Document & {
        startViewTransition?: (
          update: () => void,
        ) => { ready?: Promise<unknown> } | undefined;
      };
      const reduce = !!win.matchMedia("(prefers-reduced-motion: reduce)")
        ?.matches;
      if (prev && prev !== next && doc.startViewTransition && !reduce) {
        try {
          // A change right after another skips the first cross-fade: the
          // theme is set all the same, and nothing is wrong (#426).
          doc.startViewTransition(() => root.setAttribute(THEME_ATTR, next))
            ?.ready?.catch(() => {});
        } catch {
          root.setAttribute(THEME_ATTR, next);
        }
      } else {
        root.setAttribute(THEME_ATTR, next);
      }
      if (isPrivate) return; // the content colour scheme pref is global
      // Web pages follow Hune's day and night (0 dark, 1 light, 2 system)
      // unless Settings turns it off (RC6, G1): then they follow Windows.
      const content = sitesScheme(
        mode,
        Services.prefs.getBoolPref(SITES_FOLLOW_PREF, true),
      );
      if (Services.prefs.getIntPref(CONTENT_SCHEME_PREF, 2) !== content) {
        Services.prefs.setIntPref(CONTENT_SCHEME_PREF, content);
      }
    };
    // Tabbrowser rasterizes a tab's icon at floor(16 x dpr) device px; a box
    // of exactly that size is drawn 1:1, never stretched (blurry at 90 %).
    const applyFaviconSize = () => {
      const dpr = win.devicePixelRatio;
      root.style.setProperty("--hune-favicon", faviconBox(dpr));
      // One listener at a time: it fires once, then the next call re-arms it
      // on the query for the new ratio.
      win.matchMedia(`(resolution: ${dpr}dppx)`)!.addEventListener(
        "change",
        applyFaviconSize,
        { once: true },
      );
    };
    applyFaviconSize();
    let animMs = ANIMATION_DEFAULT_MS;
    const applyAnimation = () => {
      let raw: number | undefined;
      try {
        raw = Services.prefs.getIntPref(
          ANIMATION_MS_PREF,
          ANIMATION_DEFAULT_MS,
        );
      } catch { /* not a number: the default */ }
      animMs = parseAnimationMs(raw);
      root.style.setProperty("--hune-anim", `${animMs}ms`);
    };

    // Compact mode, in and out: one motion only, the sidebar's width (its
    // margin slides it off the edge while the page card grows, compact.css
    // "layout motion"). The top bar, when it hides too, does not move with
    // it. Instant with a 0 ms setting or reduced motion.
    const MOTION = "hune-layout-motion";
    const SETTLING = "hune-layout-settling";
    let compactNow: string | null = null;
    let motionTimer = 0;
    let motionFrame = 0;
    const afterPaint = (run: () => void) => {
      motionFrame = win.requestAnimationFrame(() => {
        motionFrame = win.requestAnimationFrame(run);
      });
    };
    // Changes the layout with no transition, then lets transitions run again.
    const settle = (change: () => void) => {
      root.setAttribute(SETTLING, "");
      change();
      afterPaint(() => root.removeAttribute(SETTLING));
    };
    const hidesSidebar = (enabled: string | null, mode: string | null) =>
      enabled === "true" && mode !== "top";
    const applyCompact = () => {
      const enabled = String(Services.prefs.getBoolPref(COMPACT_PREF, false));
      const mode = parseCompactMode(
        Services.prefs.getStringPref(COMPACT_MODE_PREF, "left"),
      );
      const key = `${enabled}/${mode}`;
      if (key === compactNow) return;
      const change = () => {
        root.setAttribute(COMPACT_ATTR, enabled);
        root.setAttribute(COMPACT_MODE_ATTR, mode);
      };
      win.clearTimeout(motionTimer);
      win.cancelAnimationFrame(motionFrame);
      root.removeAttribute(MOTION);
      const before = hidesSidebar(
        root.getAttribute(COMPACT_ATTR),
        root.getAttribute(COMPACT_MODE_ATTR),
      );
      const after = hidesSidebar(enabled, mode);
      const reduce = !!win.matchMedia("(prefers-reduced-motion: reduce)")
        ?.matches;
      const first = compactNow === null;
      compactNow = key;
      if (!after) root.removeAttribute(SIDEBAR_PEEK);
      const hides = hiddenBars(enabled === "true", mode);
      if (!hides.topbar) {
        root.removeAttribute(TOPBAR_PEEK);
      }
      // #139: the focus left in a bar that goes (the address field in the
      // sidebar, then Ctrl+B) held it out with no pointer near it
      // (compact.css :focus-within): it goes back to the page.
      const active = document.activeElement;
      const holders = [
        hides.sidebar ? document.getElementById("sidebar-container") : null,
        hides.topbar ? document.getElementById("navigator-toolbox") : null,
      ];
      if (!first && active && holders.some((el) => el?.contains(active))) {
        (win as unknown as { gBrowser?: { selectedBrowser?: HTMLElement } })
          .gBrowser?.selectedBrowser?.focus();
      }
      if (first || before === after || animMs === 0 || reduce) {
        settle(change);
        return;
      }
      const sidebar = document.getElementById("sidebar-container");
      const width = sidebar?.getBoundingClientRect().width ?? 0;
      if (width > 0) {
        root.style.setProperty("--hune-sb-w", `${Math.round(width)}px`);
      }
      if (after) {
        // Out: the sidebar slides away, then compact mode takes over.
        root.setAttribute(MOTION, "out");
        motionTimer = win.setTimeout(() =>
          settle(() => {
            change();
            root.removeAttribute(MOTION);
          }), animMs);
      } else {
        // In: back in the layout, off the edge, then it slides in.
        settle(() => {
          change();
          root.setAttribute(MOTION, "in-start");
        });
        afterPaint(() => {
          root.setAttribute(MOTION, "in");
          motionTimer = win.setTimeout(
            () => root.removeAttribute(MOTION),
            animMs,
          );
        });
      }
    };
    // How the sidebar comes back in compact mode (RC13, B9): pushing the
    // page card (default) or floating over it (compact.css).
    const applyCompactSidebar = () => {
      root.setAttribute(
        COMPACT_SIDEBAR_ATTR,
        parseCompactSidebar(
          Services.prefs.getStringPref(COMPACT_SIDEBAR_PREF, "push"),
        ),
      );
    };
    applyAnimation();
    applyTheme();
    applyCompact();
    applyCompactSidebar();
    let transparencyBack = () => {};
    try {
      transparencyBack = reduceTransparency(win);
    } catch (e) {
      console.error("[HuneTheme] transparency", e);
    }

    const themeObserver = { observe: applyTheme };
    Services.prefs.addObserver(SITES_FOLLOW_PREF, themeObserver);
    const compactObserver = { observe: applyCompact };
    Services.prefs.addObserver(THEME_MODE_PREF, themeObserver);
    Services.prefs.addObserver(COMPACT_PREF, compactObserver);
    Services.prefs.addObserver(COMPACT_MODE_PREF, compactObserver);
    const compactSidebarObserver = { observe: applyCompactSidebar };
    Services.prefs.addObserver(COMPACT_SIDEBAR_PREF, compactSidebarObserver);
    const animationObserver = { observe: applyAnimation };
    Services.prefs.addObserver(ANIMATION_MS_PREF, animationObserver);
    dark?.addEventListener("change", applyTheme);

    // The native fill of the next windows and the next start (RC6 O6): the
    // frame's day and night colours, unless a high contrast theme is on (in
    // a chrome window any contrast preference means one).
    const contrast = isPrivate
      ? null
      : win.matchMedia("(prefers-contrast: no-preference)");
    const applyNativeFill = () => {
      try {
        if (contrast) syncNativeFill(Services.prefs, !contrast.matches);
      } catch (e) {
        console.error("[HuneTheme] native window fill not set", e);
      }
    };
    applyNativeFill();
    contrast?.addEventListener("change", applyNativeFill);

    // Peek: in compact mode, the pointer resting at the window's edge
    // brings the sidebar (or, at the top, the top bar) back over the page
    // card (peek.ts).
    const peekBack = compactPeek(document, () => ({
      enabled: root.getAttribute(COMPACT_ATTR) === "true",
      mode: root.getAttribute(COMPACT_MODE_ATTR) ?? "left",
    }));

    // The sidebar's width as it is (resized or icons only), for the
    // sidebar peeking in compact mode and the layout motion: compact mode
    // takes the sidebar out of the layout, so it is read while it is in.
    const sidebarBox = document.getElementById("sidebar-container");
    const sidebarWidths: SidebarWidths = {};
    const widthObserver = new ResizeObserver(() => {
      if (
        !sidebarBox ||
        hidesSidebar(
          root.getAttribute(COMPACT_ATTR),
          root.getAttribute(COMPACT_MODE_ATTR),
        ) || root.hasAttribute(MOTION) || root.hasAttribute(ICONS_MOTION_ATTR)
      ) return;
      recordWidth(Math.round(sidebarBox.getBoundingClientRect().width));
    });
    const recordWidth = (width: number) => {
      if (width > 0) {
        sidebarWidths[isIconsOnly(document) ? "icons" : "full"] = width;
        root.style.setProperty("--hune-sb-w", `${width}px`);
      }
    };
    if (sidebarBox) widthObserver.observe(sidebarBox);
    // Icons only in and out: a short slide of the sidebar's width (C2).
    const iconsMotionBack = iconsOnlyMotion(
      document,
      () => animMs,
      () =>
        hidesSidebar(
          root.getAttribute(COMPACT_ATTR),
          root.getAttribute(COMPACT_MODE_ATTR),
        ),
      recordWidth,
    );
    // The icons-only list opened or closed while compact mode hides the
    // sidebar (its button stays in the top bar): it peeks at the width of
    // its new state, which the hidden sidebar cannot measure.
    const tabsBox = document.getElementById("tabbrowser-tabs");
    const expandObserver = new MutationObserver(() => {
      if (
        !hidesSidebar(
          root.getAttribute(COMPACT_ATTR),
          root.getAttribute(COMPACT_MODE_ATTR),
        )
      ) return;
      const width = peekWidth(sidebarWidths, isIconsOnly(document));
      if (width) root.style.setProperty("--hune-sb-w", `${width}px`);
      else root.style.removeProperty("--hune-sb-w");
    });
    if (tabsBox) {
      expandObserver.observe(tabsBox, {
        attributes: true,
        attributeFilter: ["expanded"],
      });
    }

    // The tab menu shows only what applies.
    const tabMenuBack = tabMenuByContext(
      document,
      () => spacesEnabled() ? workspacesDataStore.order.length : 0,
    );
    // The page and link menus: ordered, with shortcuts, the rare actions under "More".
    const contentMenuBack = contentMenuByContext(document);

    // Ctrl+K: Floorp's command palette (also on F2), in place of
    // Firefox's "web search" (the address bar, which the palette covers);
    // with the palette off the key stays Firefox's.
    // Ctrl+B: compact mode, in place of the bookmarks sidebar. Pages have
    // the key first (keys.ts).
    // Both can be changed or turned off in Settings (shortcuts.ts).
    // In full screen the window comes back first, then the palette opens
    // (#137): Firefox's key handling gives a page its key first.
    const fsWin = win as unknown as FullScreenWindow;
    const togglePalette = () => {
      const open = () => win.dispatchEvent(new Event(PALETTE_TOGGLE_EVENT));
      // Palette off: nothing to open, the key is Firefox's.
      const what = paletteKey(
        paletteEnabled(),
        inFullScreen(fsWin, document),
      );
      if (what === "firefox") return false;
      if (what === "open") return open();
      void leaveFullScreen(fsWin, document).then(open);
    };
    // Ctrl+B: shown -> sidebar hidden -> sidebar and top bar hidden ->
    // shown (RC6, B14). The mode changes while compact mode is off, or
    // compact mode goes off before the mode is read: one layout change.
    const toggleCompact = () => {
      const next = nextCompactStep(
        Services.prefs.getBoolPref(COMPACT_PREF, false),
        Services.prefs.getStringPref(COMPACT_MODE_PREF, "left"),
      );
      if (next.enabled) {
        Services.prefs.setStringPref(COMPACT_MODE_PREF, next.mode);
        Services.prefs.setBoolPref(COMPACT_PREF, true);
      } else {
        Services.prefs.setBoolPref(COMPACT_PREF, false);
        Services.prefs.setStringPref(COMPACT_MODE_PREF, next.mode);
      }
    };
    // Ctrl+1 to Ctrl+9: the space of that number (hover a dot of the space
    // bar to see it). With one space, or no space of that number, the key
    // keeps Firefox's meaning (that tab).
    const toSpace = (keyId: string) => () => {
      const order = spacesEnabled() ? workspacesDataStore.order : [];
      const i = spaceIndexForKey(keyId, order.length);
      const ctx = Workspaces.getCtx(win);
      if (i < 0 || !ctx?.isWorkspaceID(order[i])) return false;
      ctx.changeWorkspace(order[i]);
      return true;
    };
    const focusFromPageFullScreen = () => {
      if (!inPageFullScreen(fsWin, document)) return false;
      void leaveFullScreen(fsWin, document).then(() =>
        (win as unknown as { openLocation(): void }).openLocation()
      );
    };
    const keysBack = takeKeyCommands(win, {
      // Ctrl+L and Alt+D: a page in full screen hides the toolbars; the
      // window's own full screen is Firefox's (it shows them when the field
      // takes focus).
      focusURLBar: focusFromPageFullScreen,
      focusURLBar2: focusFromPageFullScreen,
      key_search: togglePalette,
      "hune-key-palette": togglePalette,
      viewBookmarksSidebarKb: toggleCompact,
      "hune-key-compact": toggleCompact,
      "hune-key-space-next": () =>
        Workspaces.getCtx(win)?.changeWorkspaceToNext(),
      "hune-key-space-prev": () =>
        Workspaces.getCtx(win)?.changeWorkspaceToPrevious(),
      // The space bar's "+": the new space card (hune-spaces).
      "hune-key-space-new": () =>
        document.querySelector<HTMLElement>("#hune-spaces .hune-spaces-add")
          ?.click(),
      ...Object.fromEntries(
        Object.keys(SPACE_NUMBER_KEYS).map((id) => [id, toSpace(id)]),
      ),
    });
    const shortcutsBack = applyShortcuts(document);

    // Layout (G5): quiet top bar once per profile, day headings in the
    // tab list.
    const wait = (ms: number) =>
      new Promise<void>((resolve) => win.setTimeout(resolve, ms));
    clearTopBar(root, wait).catch((e) =>
      console.error("[HuneTheme] layout", e)
    );
    hideSidebarTools(document, wait).catch((e) =>
      console.error("[HuneTheme] sidebar tools", e)
    );
    const extensionsBack = extensionsInUrlbar(document);
    const emptyExtensionsBack = extensionsEmptyState(document);
    const placeholderBack = plainPlaceholder(document);
    const openPage = (url: string) => {
      (win as unknown as {
        switchToTabHavingURI?(u: string, open: boolean): void;
      }).switchToTabHavingURI?.(url, true);
    };
    const menuBack = huneAppMenu(document, openPage);
    const layoutMenuBack = layoutMenu(document, openPage);
    const headBack = sidebarHeadLayout(document);
    const topBarBack = alignTopBar(document);
    const reloadBack = reloadButton(document);
    const bookmarkIconsBack = darkBookmarkIcons(document);
    const urlbarIconsBack = urlbarIcons(document);
    const narrowBack = iconsOnlyAfterResize(win);
    const edgeBack = sidebarEdgeDrag(
      win,
      () =>
        hidesSidebar(
          root.getAttribute(COMPACT_ATTR),
          root.getAttribute(COMPACT_MODE_ATTR),
        ),
    );
    const responsiveBack = responsiveModeCleanup(win);
    const popupsBack = popupOpenMark(document);
    const gb = (globalThis as unknown as {
      gBrowser?: { tabs: Element[]; tabContainer: EventTarget };
    }).gBrowser;
    const relabel = () => {
      if (gb) {
        labelTabGroups(gb.tabs as Parameters<typeof labelTabGroups>[0]);
      }
    };
    const tabEvents = [
      "TabOpen",
      "TabClose",
      "TabSelect",
      "TabMove",
      "TabPinned",
      "TabUnpinned",
      "TabShow",
      "TabHide",
      "TabGrouped",
      "TabUngrouped",
      "TabBrowserDiscarded",
      "TabBrowserInserted",
    ];
    for (const ev of tabEvents) gb?.tabContainer.addEventListener(ev, relabel);
    relabel();
    const foldBack = gb
      ? earlierFoldToggle(gb.tabContainer as Element, relabel)
      : () => {};
    const foldPrefs = [FOLD_EARLIER_PREF, EARLIER_FOLDED_PREF];
    for (const p of foldPrefs) Services.prefs.addObserver(p, relabel);
    // A language change relabels the headings ("Today", "Earlier") now,
    // and sleeping tabs on Hune's pages take the new language's title.
    const localeObserver = { observe: relabel };
    Services.obs.addObserver(localeObserver, "intl:app-locales-changed");
    const titlesBack = gb
      ? sleepingTitles(gb as Parameters<typeof sleepingTitles>[0])
      : () => {};
    // A closed tab must not stay alive behind a transition (#203).
    const closingBack = gb ? releaseClosingTabs(gb.tabContainer) : () => {};
    // The same fold from the tab menu, for the keyboard (menu key).
    const tabMenu = document.getElementById("tabContextMenu");
    const foldItem = document.createXULElement("menuitem");
    foldItem.id = "hune-earlier-fold-item";
    foldItem.addEventListener("command", () => {
      Services.prefs.setBoolPref(
        EARLIER_FOLDED_PREF,
        !Services.prefs.getBoolPref(EARLIER_FOLDED_PREF, true),
      );
    });
    tabMenu?.append(foldItem);
    const onTabMenu = (e: Event) => {
      if (e.target !== tabMenu) return;
      const has = !!document.querySelector(".tabbrowser-tab[hune-group-fold]");
      foldItem.toggleAttribute("hidden", !has);
      const folded = Services.prefs.getBoolPref(EARLIER_FOLDED_PREF, true);
      foldItem.setAttribute(
        "label",
        folded
          ? tr("Show sleeping tabs from earlier")
          : tr("Fold sleeping tabs from earlier"),
      );
    };
    tabMenu?.addEventListener("popupshowing", onTabMenu);
    // A day can end while the window stays open.
    const dayTimer = win.setInterval(relabel, 10 * 60 * 1000);

    // Bookmarked sites with no icon get it in the background over https
    // (RC6, D2; never the history's sites), a minute after
    // the window opens; the module runs it once a day at most.
    const iconTimer = isPrivate ? 0 : win.setTimeout(() => {
      try {
        (ChromeUtils.importESModule(
          "resource://hune-modules/HuneFavicons.sys.mjs",
        ) as { autoFetch(): Promise<unknown> }).autoFetch().catch((e) =>
          console.error("[HuneTheme] icons", e)
        );
      } catch (e) {
        console.error("[HuneTheme] icons", e);
      }
    }, 60_000);

    // No extension pinned by default: every one lands in the extensions
    // panel (RC10, E1). Started once per session by the module.
    try {
      (ChromeUtils.importESModule(
        "resource://hune-modules/HuneAdblock.sys.mjs",
      ) as { HuneAdblock: { keepExtensionsUnpinned(): void } }).HuneAdblock
        .keepExtensionsUnpinned();
    } catch (e) {
      console.error("[HuneTheme] extensions unpinned", e);
    }

    // First run: the onboarding, once per profile, in the first window.
    if (
      !Services.prefs.getBoolPref(ONBOARDING_DONE_PREF, false) &&
      !Services.prefs.getBoolPref(ONBOARDING_SHOWN_PREF, false)
    ) {
      Services.prefs.setBoolPref(ONBOARDING_SHOWN_PREF, true);
      const openWelcome = (tries: number): void => {
        type FirstTab = {
          linkedBrowser?: {
            currentURI?: { spec: string };
            webProgress?: { isLoadingDocument: boolean };
            fixupAndLoadURIString: (url: string, opts: object) => void;
          };
        };
        const g = (globalThis as unknown as {
          gBrowser?: {
            tabs: FirstTab[];
            selectedTab: unknown;
            addTab: (url: string, opts: object) => unknown;
          };
        }).gBrowser;
        if (!g) return;
        const principal = Services.scriptSecurityManager.getSystemPrincipal();
        // The welcome tour opens in the empty first tab: one tab on first
        // run, not "New tab" and "Welcome" (bugs-coeur B3). The tab itself
        // stays (same tab, same handle for whatever holds it). A first tab
        // with a page, or one already loading somewhere (Hune opened from a
        // link), stays as it is and the tour gets its own tab.
        const first = g.tabs.length === 1 ? g.tabs[0] : null;
        const browser = first?.linkedBrowser;
        // Still loading its start page: look again a moment later.
        if (
          browser?.webProgress?.isLoadingDocument &&
          isUntouched(browser.currentURI?.spec) && tries < 10
        ) {
          win.setTimeout(() => openWelcome(tries + 1), 500);
          return;
        }
        if (
          browser && isUntouched(browser.currentURI?.spec) &&
          !browser.webProgress?.isLoadingDocument
        ) {
          g.selectedTab = first;
          browser.fixupAndLoadURIString("about:welcome", {
            triggeringPrincipal: principal,
          });
          return;
        }
        g.selectedTab = g.addTab("about:welcome", {
          triggeringPrincipal: principal,
        });
      };
      win.setTimeout(() => openWelcome(0), 1500);
    }

    onCleanup(() => {
      contrast?.removeEventListener("change", applyNativeFill);
      transparencyBack();
      extensionsBack();
      placeholderBack();
      menuBack();
      layoutMenuBack();
      headBack();
      peekBack();
      widthObserver.disconnect();
      iconsMotionBack();
      expandObserver.disconnect();
      tabMenuBack();
      contentMenuBack();
      win.clearTimeout(motionTimer);
      win.cancelAnimationFrame(motionFrame);
      root.removeAttribute(MOTION);
      root.removeAttribute(SETTLING);
      root.style.removeProperty("--hune-sb-w");
      emptyExtensionsBack();
      topBarBack();
      reloadBack();
      bookmarkIconsBack();
      urlbarIconsBack();
      narrowBack();
      edgeBack();
      responsiveBack();
      popupsBack();
      for (const ev of tabEvents) {
        gb?.tabContainer.removeEventListener(ev, relabel);
      }
      foldBack();
      foldItem.remove();
      tabMenu?.removeEventListener("popupshowing", onTabMenu);
      for (const p of foldPrefs) Services.prefs.removeObserver(p, relabel);
      Services.obs.removeObserver(localeObserver, "intl:app-locales-changed");
      titlesBack();
      closingBack();
      win.clearInterval(dayTimer);
      win.clearTimeout(iconTimer);
      Services.prefs.removeObserver(THEME_MODE_PREF, themeObserver);
      Services.prefs.removeObserver(SITES_FOLLOW_PREF, themeObserver);
      Services.prefs.removeObserver(COMPACT_PREF, compactObserver);
      Services.prefs.removeObserver(COMPACT_MODE_PREF, compactObserver);
      Services.prefs.removeObserver(
        COMPACT_SIDEBAR_PREF,
        compactSidebarObserver,
      );
      Services.prefs.removeObserver(ANIMATION_MS_PREF, animationObserver);
      root.style.removeProperty("--hune-anim");
      dark?.removeEventListener("change", applyTheme);
      keysBack();
      shortcutsBack();
      root.removeAttribute(THEME_ATTR);
      root.removeAttribute(COMPACT_ATTR);
      if (sheetLoaded) {
        try {
          win.windowUtils?.removeSheetUsingURIString(
            THEME_SHEET,
            win.windowUtils.AUTHOR_SHEET ?? 2,
          );
        } catch { /* already gone */ }
      }
    });
  }
}
