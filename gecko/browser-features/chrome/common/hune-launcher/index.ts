/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Ctrl+T as a quick search: the window blurs and the address field floats
// in the middle, over the page you are on (RC5: no tab is opened). A
// destination chosen there (Enter, or a result clicked) opens in a new tab;
// Escape, a click outside or leaving the field without going anywhere just
// puts the window back. Ctrl+L is unchanged: it selects the address bar and
// what you validate there loads in the current tab. The "+" button and the
// menus open a plain new tab page, so an extension that replaces the new
// tab page keeps working. Pref hune.launcher.enabled = false brings back
// Firefox's Ctrl+T.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { isNewTabKey } from "./keys.ts";
import { launcherLinks } from "./links.ts";
import {
  type FullScreenWindow,
  inFullScreen,
  leaveFullScreen,
} from "../hune-theme/fullscreen.ts";
import { tr } from "../hune-theme/locale.ts";
import {
  BACKDROP_ID,
  FIELD_AWAY_ATTR,
  HERE,
  HINT_ID,
  LAUNCHER_ATTR,
  LAUNCHER_PREF,
} from "./types.ts";

interface UrlbarController {
  whereToOpen(event?: Event): string;
}

interface BrowserWindow {
  gBrowser?: {
    selectedBrowser: { focus(): void };
    tabs: unknown[];
    tabContainer: EventTarget;
  };
  gURLBar?: {
    focus(): void;
    select(): void;
    value: string;
    getAttribute(name: string): string | null;
    inputField?: HTMLInputElement;
    view?: { isOpen: boolean; close(): void };
    startQuery?(
      options: { searchString?: string; allowAutofill?: boolean },
    ): void;
    controller?: UrlbarController;
    handleRevert?(): void;
    setURI?(...args: unknown[]): void;
  };
}

@noraComponent(import.meta.hot)
export default class HuneLauncher extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as BrowserWindow & Window;
    const doc = document;
    const root = doc.documentElement;
    const mac = Services.appinfo.OS === "Darwin";

    let tabsBefore = 0;
    const links = launcherLinks();
    const isPrivate = () =>
      (ChromeUtils.importESModule(
        "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
      ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } })
        .PrivateBrowsingUtils.isWindowPrivate(win);

    const backdrop = doc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "div",
    ) as HTMLDivElement;
    backdrop.id = BACKDROP_ID;
    doc.body?.append(backdrop);

    const isOpen = () => root.hasAttribute(LAUNCHER_ATTR);
    /** Open over the page, the field emptied: not Ctrl+L's (HERE), which keeps the address. */
    const floating = () =>
      isOpen() && root.getAttribute(LAUNCHER_ATTR) !== HERE;
    // #436: a page loading behind would write its address in the floating
    // field: Firefox's own writing waits until the launcher ends.
    const urlbar = win.gURLBar;
    const setURI = urlbar?.setURI;
    if (urlbar && setURI) {
      urlbar.setURI = (...args: unknown[]) => {
        if (!floating()) setURI.apply(urlbar, args);
      };
    }
    /** Enter was pressed in the launcher; the address bar may defer it until its first result is ready. */
    let going = false;
    let goingTimer = 0;

    // #391: the floating field leaves its row, which would shrink and move
    // everything under it: the row keeps its height while the launcher is up.
    const row = () => doc.getElementById("urlbar-container");
    const up = (mode: string) => {
      const box = row();
      if (box) box.style.minHeight = `${box.getBoundingClientRect().height}px`;
      root.setAttribute(LAUNCHER_ATTR, mode);
    };

    // In compact mode the sidebar stands, unseen, where the field floats: it
    // goes back at once, or its contents would be seen sliding out (#391).
    let stillTimer = 0;
    const holdSidebar = () => {
      const side = doc.getElementById("sidebar-container");
      if (!side) return;
      side.style.transition = "none";
      win.clearTimeout(stillTimer);
      stillTimer = win.setTimeout(
        () => side.style.removeProperty("transition"),
        200,
      );
    };

    /** Ends the launcher; what was chosen in it is already going its way. */
    const finish = () => {
      going = false;
      win.clearTimeout(goingTimer);
      if (isOpen()) holdSidebar();
      const wasFloating = floating();
      root.removeAttribute(LAUNCHER_ATTR);
      row()?.style.removeProperty("min-height");
      if (wasFloating) win.gURLBar?.setURI?.();
    };

    // What the field validates opens in a new tab while the launcher is up
    // (or Enter was pressed in it): the address bar asks its controller
    // where to open, then the launcher ends.
    const controller = win.gURLBar?.controller;
    const askedWhere = controller?.whereToOpen?.bind(controller);
    if (controller && askedWhere) {
      controller.whereToOpen = (event?: Event) => {
        const where = askedWhere(event);
        if (!isOpen() && !going) return where;
        const here = root.getAttribute(LAUNCHER_ATTR) === HERE;
        win.setTimeout(finish, 0);
        return where === "current" && !here ? "tab" : where;
      };
    }

    /** Ends the launcher and puts the field and the page back. */
    const cancel = () => {
      if (!isOpen()) return;
      finish();
      const bar = win.gURLBar;
      try {
        bar?.view?.close();
        bar?.handleRevert?.();
      } catch (err) {
        console.error("[HuneLauncher] revert", err);
      }
      win.gBrowser?.selectedBrowser.focus();
    };

    /** The line of keys at the foot of the results, drawn only while the launcher is up (topbar.css hides it elsewhere). */
    const ensureHint = () => {
      const view = doc.querySelector("#urlbar .urlbarView");
      if (!view || doc.getElementById(HINT_ID)) return;
      const hint = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
      hint.id = HINT_ID;
      hint.textContent = tr("↑ ↓ choose · Enter open · Esc close");
      view.append(hint);
    };

    const show = () => {
      if (!win.gURLBar || !win.gBrowser) return;
      ensureHint();
      tabsBefore = win.gBrowser.tabs.length;
      up("true");
      win.gURLBar.value = "";
      win.gURLBar.focus();
      // Firefox opens the results on a focus only when the field was
      // clicked (focusedViaMousedown), and its list of links came from the
      // activity stream, which Hune does not run: the links showed only
      // sometimes (#190). They are read from the history now (links.ts) and
      // the empty query is asked for here, every time.
      if (isPrivate()) return;
      void links.refresh().then(() => {
        if (isOpen() && !win.gURLBar?.value) {
          win.gURLBar?.startQuery?.({ searchString: "", allowAutofill: false });
        }
      });
    };

    // In full screen the toolbars are collapsed and the field would not
    // show: the window comes back first, then the field takes focus (#137).
    const open = () => {
      const fsWin = win as unknown as FullScreenWindow;
      if (!inFullScreen(fsWin, document)) return show();
      void leaveFullScreen(fsWin, document).then(show);
    };

    const onKey = (e: KeyboardEvent) => {
      if (isOpen() && e.key === "Escape") {
        // Escape first closes the results list, then the launcher.
        if (win.gURLBar?.view?.isOpen && win.gURLBar.value) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
        return;
      }
      // Enter that confirms a word being composed (Japanese, Chinese,
      // Korean input) is not a go.
      if (isOpen() && e.key === "Enter" && !e.isComposing) {
        // Going somewhere: the launcher ends when the address bar asks
        // where to open (above), or after a while if it never does.
        going = true;
        win.clearTimeout(goingTimer);
        goingTimer = win.setTimeout(finish, 1500);
        return;
      }
      if (!isNewTabKey(e, mac)) return;
      if (!Services.prefs.getBoolPref(LAUNCHER_PREF, true)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (isOpen()) cancel();
      open();
    };
    win.addEventListener("keydown", onKey, true);

    backdrop.addEventListener("mousedown", (e) => {
      e.preventDefault();
      cancel();
    });

    // The field lost the focus to something else (another window, a menu):
    // decide a moment later, once a pick has had time to open its tab.
    const onBlur = () => {
      if (!isOpen()) return;
      win.setTimeout(() => {
        if (!isOpen()) return;
        if (doc.activeElement === win.gURLBar?.inputField) return;
        if ((win.gBrowser?.tabs.length ?? 0) > tabsBefore) return finish();
        cancel();
      }, 250);
    };
    const field = win.gURLBar?.inputField;
    field?.addEventListener("blur", onBlur);

    // UX page 15: with the address in the sidebar and the sidebar icons only
    // or hidden, the field is away (hune-theme/layout.ts). Ctrl+L or the
    // search button standing for it opens it centred, as Ctrl+T does, but
    // what is chosen there loads in this tab (Ctrl+L's meaning).
    const onFocus = () => {
      if (isOpen() || !root.hasAttribute(FIELD_AWAY_ATTR)) return;
      tabsBefore = win.gBrowser?.tabs.length ?? 0;
      up(HERE);
    };
    field?.addEventListener("focus", onFocus);

    // Another tab chosen (Ctrl+Tab, a click), or the one the pick opened.
    const onSelect = () => {
      if (!isOpen()) return;
      if ((win.gBrowser?.tabs.length ?? 0) > tabsBefore) finish();
      else cancel();
    };
    win.gBrowser?.tabContainer.addEventListener("TabSelect", onSelect);

    // The first click in an empty field lists the usual sites too, not only
    // after a Ctrl+T (#408's follow-up). Read on the click, never at
    // start-up; a private window reads nothing. A right click, or a click in
    // a field that already has the focus, opens no list.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || doc.activeElement === field) return;
      if (isOpen() || isPrivate()) return;
      void links.refresh().then((changed) => {
        const bar = win.gURLBar;
        if (!changed || isOpen() || !bar?.inputField) return;
        if (doc.activeElement !== bar.inputField) return;
        // Nothing typed: the field is empty or shows the page's address.
        if (bar.value && bar.getAttribute("pageproxystate") !== "valid") return;
        bar.startQuery?.({ searchString: "", allowAutofill: false });
      });
    };
    field?.addEventListener("mousedown", onClick);

    onCleanup(() => {
      finish();
      links.restore();
      if (urlbar && setURI) urlbar.setURI = setURI;
      if (controller && askedWhere) controller.whereToOpen = askedWhere;
      win.removeEventListener("keydown", onKey, true);
      field?.removeEventListener("blur", onBlur);
      field?.removeEventListener("focus", onFocus);
      field?.removeEventListener("mousedown", onClick);
      win.gBrowser?.tabContainer.removeEventListener("TabSelect", onSelect);
      doc.getElementById(HINT_ID)?.remove();
      backdrop.remove();
    });
  }
}
