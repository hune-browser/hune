/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Hune's own pages (G9): `hune://settings`, `hune://config` and the others
// typed in the address bar open their about: page, and the address bar
// shows their hune:// address while they are open (routes in url.ts).
// "Settings" in the menu opens Hune's settings (about:settings) instead of
// Firefox's. Firefox's full preferences stay at about:preferences ("All
// settings") until the redesign's T4 redirects them (url.ts). History and
// bookmarks (shortcuts, menus, Library) open Hune's pages, about:history
// and about:bookmarks, instead of Firefox's sidebar panels and Library.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import {
  HUNE_ROUTES,
  huneToAbout,
  pageFor,
  panelPage,
  settingsSection,
  shownAddress,
  trustedHuneTarget,
} from "./url.ts";
import { takeKeyCommands } from "../hune-theme/keys.ts";

type OpenPreferences = (pane?: string, extra?: unknown) => void;

type ShowOrganizer = (item?: string | string[]) => void;

interface UrlbarResult {
  heuristic?: boolean;
  payload?: { url?: unknown; query?: unknown; suggestion?: unknown };
}

interface LoadRequest {
  name?: string;
  originalURI?: { spec: string };
  cancel?(status: number): void;
  loadInfo?: { triggeringPrincipal?: { isSystemPrincipal?: boolean } };
}

interface LoadParams {
  triggeringPrincipal?: { isSystemPrincipal?: boolean };
}

interface XULBrowserLike {
  fixupAndLoadURIString?(url: string, params?: LoadParams): void;
  loadURI?(uri: { spec: string } | null, params?: LoadParams): void;
}

/** A tab, as far as these hooks go: reading `linkedBrowser` of a sleeping (pending) tab builds its browser and starts its process. */
interface SleepingTabLike {
  hasAttribute(name: string): boolean;
  linkedBrowser?: XULBrowserLike;
}

type SidebarShow = (id?: string, node?: unknown) => Promise<boolean>;

interface SidebarControllerLike {
  show?: SidebarShow;
  toggle?: SidebarShow;
  showInitially?: (id?: string) => unknown;
  hide?: () => void;
  isOpen?: boolean;
  currentID?: string | null;
}

type TabsListener = Record<string, (...args: never[]) => void>;

interface BrowserWindow {
  SidebarController?: SidebarControllerLike;
  PlacesCommandHook?: { showPlacesOrganizer?: ShowOrganizer };
  gURLBar?: {
    inputField?: HTMLInputElement;
    value: string;
    valueIsTyped?: boolean;
    untrimmedValue?: string;
    view?: { close(): void };
    // deno-lint-ignore no-explicit-any
    handleNavigation?: (args: any) => unknown;
    // deno-lint-ignore no-explicit-any
    pickResult?: (args: any) => unknown;
  };
  openPreferences?: OpenPreferences;
  switchToTabHavingURI?: (url: string, open: boolean) => void;
  openTrustedLinkIn?: (url: string, where: string) => void;
  setTimeout?: (fn: () => void, ms: number) => number;
  gBrowser?: {
    selectedBrowser?: { focus(): void };
    tabs?: SleepingTabLike[];
    addTabsProgressListener?(listener: TabsListener): void;
    removeTabsProgressListener?(listener: TabsListener): void;
  };
}

@noraComponent(import.meta.hot)
export default class HunePages extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as BrowserWindow;

    // hune:// in the address bar opens Hune's page. The bar acts on the
    // result it computed while typing (a search, for an unknown scheme), not
    // on its text, so every way it can go is caught (RC6 G3: only Enter
    // was, and a click on the first row or "Paste and go" searched it):
    // - Enter, "Paste and go" and a drop on the bar all end in
    //   handleNavigation();
    // - a click on a row of the list goes to pickResult();
    // - an address from elsewhere (the command line, a bookmark, another
    //   app) loads in a tab: caught where the tab's browser is asked to
    //   load it (hookBrowser below).
    const open = (target: string, event?: Event | null) => {
      const e = event as (MouseEvent & KeyboardEvent) | null | undefined;
      const where = e && (e.altKey || e.metaKey || e.ctrlKey || e.button === 1)
        ? "tab"
        : "current";
      win.openTrustedLinkIn?.(target, where);
      const bar = win.gURLBar;
      if (!bar) return;
      bar.view?.close();
      bar.value = shownAddress(target) ?? target;
      bar.inputField?.blur();
      win.gBrowser?.selectedBrowser?.focus();
    };
    /** The hune:// page a picked row stands for, if any. */
    const rowTarget = (result: UrlbarResult | null | undefined) => {
      if (!result) return null;
      const p = result.payload ?? {};
      if (result.heuristic && win.gURLBar) {
        const typed = huneToAbout(win.gURLBar.value);
        if (typed) return typed;
      }
      for (const text of [p.url, p.query, p.suggestion]) {
        const target = typeof text === "string" ? huneToAbout(text) : null;
        if (target) return target;
      }
      return null;
    };
    const restoreBar: (() => void)[] = [];
    const hookBar = () => {
      const bar = win.gURLBar;
      if (!bar?.handleNavigation || !bar.pickResult || restoreBar.length) {
        return;
      }
      const navigate = bar.handleNavigation;
      const pick = bar.pickResult;
      bar.handleNavigation = function (
        this: typeof bar,
        args: { event?: Event | null; oneOffParams?: unknown },
      ) {
        const target = args?.oneOffParams ? null : huneToAbout(bar.value);
        if (target) return open(target, args?.event);
        return navigate.call(this, args);
      };
      bar.pickResult = function (
        this: typeof bar,
        args: {
          result?: UrlbarResult;
          event?: Event | null;
          element?: HTMLElement | null;
        },
      ) {
        const element = args?.element;
        const menu = element?.classList.contains("urlbarView-button-menu") ||
          !!element?.dataset?.command;
        const target = menu ? null : rowTarget(args?.result);
        if (target) return open(target, args?.event);
        return pick.call(this, args);
      };
      restoreBar.push(() => {
        bar.handleNavigation = navigate;
        bar.pickResult = pick;
      });
    };
    hookBar();
    // The bar may not be built yet when this feature starts.
    const onFocus = (e: Event) => {
      if (e.target === win.gURLBar?.inputField) hookBar();
    };
    globalThis.addEventListener("focus", onFocus, true);

    // A hune:// address loaded in a tab by anything else. Gecko knows no
    // hune: scheme, so the address is swapped for its page where the
    // browser itself asks a tab to load it: the command line, a bookmark,
    // another app, session restore and the urlbar all end in the tab
    // browser's loadURI() / fixupAndLoadURIString(), with the system
    // principal. A web page's link or window.open() never does (its own
    // principal), so it cannot reach about:config through hune://config.
    // (RC6 G4: the progress listener below sees a remote tab's request as
    // RemoteWebProgressRequest, which has no loadInfo, so trusted() was
    // always false there and hune://memory from the command line stayed on
    // the unknown-scheme error page.)
    // Tabbrowser gives each tab browser its own loadURI and
    // fixupAndLoadURIString when the browser is inserted (Firefox 161,
    // Tabbrowser.sys.mjs #insertBrowser), then fires TabBrowserInserted,
    // before TabOpen and before the tab's first load.
    const HOOKED = Symbol("hunePagesHooked");
    type Hooks = {
      fixup: XULBrowserLike["fixupAndLoadURIString"];
      load: XULBrowserLike["loadURI"];
      wasFixup: XULBrowserLike["fixupAndLoadURIString"];
      wasLoad: XULBrowserLike["loadURI"];
    };
    type Hookable = XULBrowserLike & { [HOOKED]?: Hooks };
    const hookBrowser = (browser: Hookable | null | undefined) => {
      const fixup = browser?.fixupAndLoadURIString;
      const load = browser?.loadURI;
      if (!browser || !fixup || !load) return;
      const mine = browser[HOOKED];
      if (mine && mine.fixup === fixup && mine.load === load) return;
      const hookedFixup = (url: string, params?: LoadParams) => {
        const target = trustedHuneTarget(url, params?.triggeringPrincipal);
        return fixup.call(browser, target ?? url, params);
      };
      const hookedLoad = (
        uri: { spec: string } | null,
        params?: LoadParams,
      ) => {
        const target = trustedHuneTarget(
          uri?.spec,
          params?.triggeringPrincipal,
        );
        return load.call(
          browser,
          target ? Services.io.newURI(target) : uri,
          params,
        );
      };
      browser.fixupAndLoadURIString = hookedFixup;
      browser.loadURI = hookedLoad;
      browser[HOOKED] = {
        fixup: hookedFixup,
        load: hookedLoad,
        wasFixup: fixup,
        wasLoad: load,
      };
    };
    // A sleeping tab is hooked when its browser is inserted (TabBrowserInserted,
    // below), not here: reading its linkedBrowser would build the browser and
    // start a content process for every tab the session restores (#203).
    for (const tab of win.gBrowser?.tabs ?? []) {
      if (!tab.hasAttribute("pending")) hookBrowser(tab.linkedBrowser);
    }
    const onBrowserInserted = (e: Event) => {
      const tab = e.target as
        | { hasAttribute?(name: string): boolean; linkedBrowser?: Hookable }
        | null;
      if (e.type === "TabOpen" && tab?.hasAttribute?.("pending")) return;
      hookBrowser(tab?.linkedBrowser);
    };
    // Both bubble from the tab, wherever it sits (a folder, a split view).
    globalThis.addEventListener("TabBrowserInserted", onBrowserInserted, true);
    globalThis.addEventListener("TabOpen", onBrowserInserted, true);

    // Loads that report their principal to this window (a browser in this
    // process): stopped and replaced by the page. Kept for those; a remote
    // tab's loads are caught by hookBrowser above.
    const STATE_START = 0x1;
    const STATE_IS_DOCUMENT = 0x20000;
    const NS_BINDING_ABORTED = 0x804b0002;
    /** Browsers already sent to a page, so a stop and its error page do
     *  not load it twice. */
    const sent = new WeakMap<XULBrowserLike, number>();
    // Only loads the browser itself asked for (command line, the bar, a
    // bookmark): a web page's link to hune://config must not reach a page
    // it could not open as about:config (trustedHuneTarget).
    const tabsListener = {
      onStateChange(
        browser: XULBrowserLike,
        _progress: unknown,
        request: LoadRequest | null,
        flags: number,
      ) {
        if (!(flags & STATE_START) || !(flags & STATE_IS_DOCUMENT)) return;
        // about:rights leads to Firefox's Terms of Use, which are not Hune's:
        // the licences instead (#412).
        if (request?.originalURI?.spec === "about:rights") {
          try {
            request.cancel?.(NS_BINDING_ABORTED);
          } catch { /* already done */ }
          loadIn(browser, "about:license");
          return;
        }
        const target = trustedHuneTarget(
          request?.name,
          request?.loadInfo?.triggeringPrincipal,
        );
        if (!target) return;
        try {
          request?.cancel?.(NS_BINDING_ABORTED);
        } catch { /* already done */ }
        loadIn(browser, target);
      },
      onLocationChange(
        browser: XULBrowserLike,
        progress: { isTopLevel?: boolean },
        request: LoadRequest | null,
        location: { spec: string },
      ) {
        // An unknown scheme ends on an error page that keeps the address.
        if (progress?.isTopLevel === false) return;
        const target = trustedHuneTarget(
          location?.spec,
          request?.loadInfo?.triggeringPrincipal,
        );
        if (target) loadIn(browser, target);
      },
    };
    const loadIn = (browser: XULBrowserLike, target: string) => {
      const now = Date.now();
      if (now - (sent.get(browser) ?? 0) < 1500) return;
      sent.set(browser, now);
      win.setTimeout?.(() => {
        try {
          browser.fixupAndLoadURIString?.(target, {
            triggeringPrincipal: Services.scriptSecurityManager
              .getSystemPrincipal(),
          });
        } catch (err) {
          console.error("[HunePages] hune:// load", err);
        }
      }, 0);
    };
    win.gBrowser?.addTabsProgressListener?.(tabsListener);

    // The address bar shows hune://<name>/<section>, not the about: page
    // under it. Firefox sends SetURI each time it writes the page's address
    // in the bar (load, tab switch, Escape); a typed text is left alone.
    const showHune = () => {
      const bar = win.gURLBar;
      if (!bar || bar.valueIsTyped) return;
      const shown = shownAddress(bar.untrimmedValue || bar.value);
      if (shown && shown !== bar.value) bar.value = shown;
    };
    const onSetURI = (e: Event) => {
      if (e.target === win.gURLBar?.inputField) showHune();
    };
    globalThis.addEventListener("SetURI", onSetURI, true);
    showHune();

    // Ctrl+H, Ctrl+Shift+H, Ctrl+Shift+O: Hune's pages.
    // Ctrl+H: Hune's history page, in place of the history sidebar. The
    // page has the key first (find and replace in editors; keys.ts).
    // Ctrl+Shift+H and Ctrl+Shift+O go through showPlacesOrganizer below.
    // Ctrl+J and Ctrl+Shift+F: the downloads and extensions pages. Ctrl+Alt+Z
    // (sidebar), the open tabs and the chatbot panels have no Hune page: off.
    // `hune.sidebar.upstreamPanels` gives every one of them back to Firefox (#281).
    const UPSTREAM_PREF = "hune.sidebar.upstreamPanels";
    const upstream = () => Services.prefs.getBoolPref(UPSTREAM_PREF, false);
    const openPage = (name: string) => () => {
      if (upstream()) return false;
      win.switchToTabHavingURI?.(pageFor(name), true);
    };
    const off = () => upstream() ? false : undefined;
    const keysBack = takeKeyCommands(globalThis as unknown as Window, {
      key_gotoHistory: openPage("history"),
      "hune-key-history": () => {
        win.switchToTabHavingURI?.(pageFor("history"), true);
      }, // changed in Settings (hune-theme/shortcuts.ts)
      key_openDownloads: openPage("downloads"),
      key_openAddons: openPage("extensions"),
      toggleSidebarKb: off,
      viewOpenTabsSidebarKb: off,
      viewGenaiChatSidebarKb: off,
    });

    // The side panels of History and Bookmarks (View menu, the sidebar
    // picker, the palette, a key Hune does not know, an extension calling
    // SidebarController): a tab on Hune's page instead, never both. Other
    // panels (extensions') go through. A panel restored at start (or left
    // open when the setting turns off) is shown by Firefox's own code, then
    // hidden, so its saved state (sidebarcommand, box) is cleared too.
    // SidebarController exists when features start (firefox-sidebar relies
    // on the same).
    const sidebar = win.SidebarController;
    const sidebarWas = sidebar
      ? {
        show: sidebar.show,
        toggle: sidebar.toggle,
        first: sidebar.showInitially,
      }
      : null;
    if (sidebar && sidebarWas) {
      const redirect = (
        was: SidebarShow | undefined,
      ): SidebarShow | undefined =>
        was && function (this: unknown, id, node) {
          const page = upstream() ? null : panelPage(id);
          if (!page) return was.call(this, id, node);
          // toggle() on a panel that is already open (the setting just
          // turned off): close it, the tab replaces it.
          if (sidebar.isOpen && panelPage(sidebar.currentID)) sidebar.hide?.();
          win.switchToTabHavingURI?.(page, true);
          return Promise.resolve(false);
        };
      sidebar.show = redirect(sidebarWas.show) ?? sidebar.show;
      sidebar.toggle = redirect(sidebarWas.toggle) ?? sidebar.toggle;
      const first = sidebarWas.first;
      if (first) {
        sidebar.showInitially = function (this: unknown, id?: string) {
          const shown = first.call(this, id);
          if (upstream() || !panelPage(id)) return shown;
          return Promise.resolve(shown).then(() => {
            if (panelPage(sidebar.currentID)) sidebar.hide?.();
          });
        };
      }
      if (!upstream() && sidebar.isOpen && panelPage(sidebar.currentID)) {
        sidebar.hide?.();
      }
    }

    // Menus that open the Library window ("Manage history", "Manage
    // bookmarks", "Show all downloads").
    const hook = win.PlacesCommandHook;
    const organizer = hook?.showPlacesOrganizer;
    if (hook && organizer) {
      hook.showPlacesOrganizer = (item?: string | string[]) => {
        const name = Array.isArray(item) ? item[0] : item;
        win.switchToTabHavingURI?.(
          pageFor(
            name === "History"
              ? "history"
              : name === "Downloads"
              ? "downloads"
              : "bookmarks",
          ),
          true,
        );
      };
    }

    // Menu > Settings (openPreferences() without a pane) opens Hune's page;
    // calls that ask for a precise pane keep Firefox's until url.ts
    // redirects about:preferences, then open the matching section.
    const original = win.openPreferences;
    if (original && win.switchToTabHavingURI) {
      win.openPreferences = (pane?: string, extra?: unknown) => {
        const redirected = HUNE_ROUTES.settings.redirects?.includes(
          "about:preferences",
        );
        if (!pane || pane === "paneGeneral" || redirected) {
          const section = pane && redirected ? settingsSection(pane) : "";
          win.switchToTabHavingURI?.(
            pageFor("settings") + (section ? `#${section}` : ""),
            true,
          );
        } else {
          original(pane, extra);
        }
      };
    }

    onCleanup(() => {
      globalThis.removeEventListener("focus", onFocus, true);
      for (const back of restoreBar.splice(0)) back();
      win.gBrowser?.removeTabsProgressListener?.(tabsListener);
      globalThis.removeEventListener(
        "TabBrowserInserted",
        onBrowserInserted,
        true,
      );
      globalThis.removeEventListener("TabOpen", onBrowserInserted, true);
      for (const tab of win.gBrowser?.tabs ?? []) {
        if (tab.hasAttribute("pending")) continue;
        const b = tab.linkedBrowser as Hookable | undefined;
        if (!b) continue;
        const mine = b[HOOKED];
        if (!mine) continue;
        if (b.fixupAndLoadURIString === mine.fixup) {
          b.fixupAndLoadURIString = mine.wasFixup;
        }
        if (b.loadURI === mine.load) b.loadURI = mine.wasLoad;
        delete b[HOOKED];
      }
      globalThis.removeEventListener("SetURI", onSetURI, true);
      keysBack();
      if (sidebar && sidebarWas) {
        sidebar.show = sidebarWas.show;
        sidebar.toggle = sidebarWas.toggle;
        sidebar.showInitially = sidebarWas.first;
      }
      if (hook && organizer) hook.showPlacesOrganizer = organizer;
      if (original) win.openPreferences = original;
    });
  }
}
