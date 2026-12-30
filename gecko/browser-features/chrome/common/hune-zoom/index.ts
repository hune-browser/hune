/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Zoom like a touchpad pinch (RC6, E1): Ctrl+wheel enlarges the page into
// the point under the pointer, smoothly, without laying it out again (a
// touchpad pinch does the same, Gecko handles it); "Zoom here" in the
// page's context menu doubles it where the menu was opened. The work is
// done in the page by HuneZoomChild. While a page is zoomed (pinch or
// Ctrl +/-), the address field shows the level; a click on it, Escape or
// Ctrl+0 goes back to the default zoom of Settings (Appearance, 100 % unless
// the user chose another: that level is the page's normal state, so nothing
// shows there), and the main menu has no zoom row any more. A change the
// user makes (keys, wheel, pinch) also says its level in Hune's message
// place at the bottom of the page, "125 % - Reset", for 2 s (UX 09-5).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import {
  ACTOR_CHILD,
  ACTOR_NAME,
  ACTOR_PARENT,
  announcesZoom,
  defaultZoom,
  GESTURE_MS,
  INDICATOR_ID,
  indicatorLabel,
  MENU_ITEM_ID,
  SCALE_EVENT,
} from "./types.ts";
import { accelKey } from "../hune-theme/accel.ts";
import { tr } from "../hune-theme/locale.ts";
import { showToast, TOAST_BRIEF_MS } from "../hune-theme/toast.ts";

const XHTML = "http://www.w3.org/1999/xhtml";
/** The pill's fade (misc.css, "motion"). */
const FADE_MS = 140;

interface ZoomActor {
  reset(): void;
  here(): void;
  full(zoom: number, base: number): void;
}
type ContentBrowser = XULElement & {
  browsingContext?: {
    currentWindowGlobal?: { getActor(name: string): ZoomActor } | null;
  } | null;
};

interface BrowserWindow {
  gBrowser?: {
    selectedBrowser: ContentBrowser;
    tabContainer: EventTarget;
  };
  ZoomManager?: { zoom: number };
  FullZoom?: { reset(): void };
}

function registerActor(): void {
  try {
    ChromeUtils.registerWindowActor(ACTOR_NAME, {
      parent: { esModuleURI: ACTOR_PARENT },
      child: {
        esModuleURI: ACTOR_CHILD,
        events: {
          // After the page's own handlers (bubble phase): a site that takes
          // the gesture (preventDefault: a design tool, a map, a canvas with
          // its own zoom) keeps it, Hune zooms only where the page does
          // nothing (#172).
          wheel: {},
          keydown: {},
          // Capture: only the point is read, so a page that stops the
          // event cannot leave a stale one for "Zoom here".
          contextmenu: { capture: true },
          // After the page's own handlers: a page that takes the press
          // (a map, a canvas) keeps it; otherwise a held press pans an
          // enlarged page.
          mousedown: { mozSystemGroup: true },
          pageshow: {},
        },
      },
      // Web pages need this since Firefox 154. The child only reports the
      // zoom level; the parent only asks it to zoom or reset.
      safeForUntrustedWebProcess: true,
    });
  } catch (e) {
    if ((e as { name?: string }).name !== "NotSupportedError") {
      console.error("[HuneZoom] actor", e);
    }
  }
}

function actorOf(browser: ContentBrowser | undefined): ZoomActor | null {
  try {
    return browser?.browsingContext?.currentWindowGlobal?.getActor(
      ACTOR_NAME,
    ) ?? null;
  } catch (_) {
    return null;
  }
}

@noraComponent(import.meta.hot)
export default class HuneZoom extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as BrowserWindow & Window;
    const doc = document;
    registerActor();

    const scales = new WeakMap<Element, number>();
    // The default zoom of Settings (browser.content.full-zoom), read from
    // the same place Firefox's own reset reads it.
    const { ZoomUI } = ChromeUtils.importESModule(
      "resource:///modules/ZoomUI.sys.mjs",
    ) as { ZoomUI: { getGlobalValue(): Promise<number> } };
    let base = 1;

    // The level, at the end of the address field, beside its other icons.
    const indicator = doc.createElementNS(XHTML, "button") as HTMLButtonElement;
    indicator.id = INDICATOR_ID;
    indicator.hidden = true;
    indicator.setAttribute("type", "button");
    const label = doc.createElementNS(XHTML, "span");
    const resetMark = doc.createElementNS(XHTML, "span");
    resetMark.className = "hune-zoom-reset";
    indicator.append(label, resetMark);
    const place = () => {
      const box = doc.getElementById("page-action-buttons") ??
        doc.getElementById("urlbar-input-container");
      if (box && indicator.parentNode !== box) box.prepend(indicator);
    };
    place();

    // A tab with nothing loaded yet is at 100 % until the default zoom lands.
    const blank = () => {
      const b = win.gBrowser?.selectedBrowser as unknown as {
        currentURI?: { spec: string };
        contentPrincipal?: { isNullPrincipal: boolean };
      } | undefined;
      return b?.currentURI?.spec === "about:blank" &&
        (!b.contentPrincipal || b.contentPrincipal.isNullPrincipal);
    };

    // RC17: the pill fades out before its box goes (misc.css, "motion");
    // Gecko cannot hold a display change for a transition.
    let leaving = 0;
    // The last level said, and when the user last pressed a zoom key or
    // the page changed under the zoom (a tab, a navigation).
    let lastLevel: string | null = null;
    let keyAt = 0;
    let quietAt = 0;
    const byKey = () => Date.now() - keyAt < GESTURE_MS;
    const quiet = () => Date.now() - quietAt < GESTURE_MS;
    const say = (level: string) => {
      showToast(doc, {
        message: level,
        action: { label: tr("Reset"), run: reset },
        ms: TOAST_BRIEF_MS,
      });
    };
    const show = (byUser = false) => {
      place();
      const browser = win.gBrowser?.selectedBrowser;
      const visual = browser ? scales.get(browser) ?? 1 : 1;
      const text = blank()
        ? null
        : indicatorLabel(visual, win.ZoomManager?.zoom ?? 1, base);
      const announce = announcesZoom(lastLevel, text, byUser);
      lastLevel = text;
      if (announce && text) say(text);
      if (!text) {
        if (indicator.hidden || leaving) return;
        if (win.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          indicator.hidden = true;
          return;
        }
        indicator.setAttribute("hune-leaving", "");
        leaving = win.setTimeout(() => {
          leaving = 0;
          indicator.removeAttribute("hune-leaving");
          indicator.hidden = true;
        }, FADE_MS);
        return;
      }
      if (leaving) {
        win.clearTimeout(leaving);
        leaving = 0;
        indicator.removeAttribute("hune-leaving");
      }
      label.textContent = text;
      const hint = tr("Back to 100 % (Escape)").replace(
        "100",
        String(Math.round(base * 100)),
      );
      indicator.title = hint;
      indicator.setAttribute("aria-label", `${text}. ${hint}`);
      indicator.hidden = false;
    };

    const onScale = (e: Event) => {
      const { scale, browser } = (e as CustomEvent).detail ?? {};
      if (!browser) return;
      scales.set(browser, scale);
      show(!quiet());
    };
    // Back to the default of Settings, not to 100 % (#226).
    const reset = () => {
      actorOf(win.gBrowser?.selectedBrowser)?.reset();
      if (Math.abs((win.ZoomManager?.zoom ?? 1) - base) >= 0.005) {
        win.FullZoom?.reset();
      }
    };
    // The default is read again whenever the window's zoom is: a change in
    // Settings reaches the pill with the next one.
    const readBase = () => {
      ZoomUI.getGlobalValue().then((value) => {
        const next = defaultZoom(value);
        if (next === base) return;
        base = next;
        show();
        actorOf(win.gBrowser?.selectedBrowser)?.full(
          win.ZoomManager?.zoom ?? 1,
          base,
        );
      }, () => {});
    };
    readBase();
    const onClick = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      reset();
    };
    // The field takes the pointer before its buttons: no edit starts
    // under the click.
    const onDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    // The page's zoom has been applied (the default, or the site's own):
    // before that, a new page reads 100 % and would flash the pill.
    const located = {
      observe(subject: unknown) {
        if (subject === win.gBrowser?.selectedBrowser) {
          readBase();
          quietAt = Date.now();
          show();
          // A new document has a new actor: it learns the default here.
          actorOf(win.gBrowser?.selectedBrowser)?.full(
            win.ZoomManager?.zoom ?? 1,
            base,
          );
        }
      },
    };
    // The page decides between the visual zoom and the window's zoom by the
    // window's level: it is told each time that level changes.
    const onFullZoom = (e?: Event) => {
      readBase();
      const user = byKey() && e?.type === "FullZoomChange";
      if (!user) quietAt = Date.now();
      show(user);
      actorOf(win.gBrowser?.selectedBrowser)?.full(
        win.ZoomManager?.zoom ?? 1,
        base,
      );
    };
    const onKey = (e: KeyboardEvent) => {
      if (!accelKey(e) || e.altKey) return;
      if (["+", "=", "-", "_", "0"].includes(e.key)) keyAt = Date.now();
    };
    win.addEventListener("keydown", onKey, true);
    win.addEventListener(SCALE_EVENT, onScale);
    win.addEventListener("FullZoomChange", onFullZoom);
    win.gBrowser?.tabContainer.addEventListener("TabSelect", onFullZoom);
    Services.obs.addObserver(located, "browser-fullZoom:location-change");
    indicator.addEventListener("click", onClick);
    indicator.addEventListener("mousedown", onDown);
    win.addEventListener("aftercustomization", show);

    // "Zoom here" in the page's context menu: twice the level, centred on
    // where the menu was opened.
    const menu = doc.getElementById("contentAreaContextMenu");
    const item = doc.createXULElement("menuitem");
    item.id = MENU_ITEM_ID;
    item.setAttribute("label", tr("Zoom here"));
    item.addEventListener("command", () => {
      actorOf(win.gBrowser?.selectedBrowser)?.here();
    });
    const anchor = doc.getElementById("context-sep-selectall") ??
      doc.getElementById("inspect-separator");
    if (anchor) anchor.before(item);
    else menu?.append(item);
    // Only on the page itself: not on a link, an image, a field or a
    // selection, whose menus are long enough.
    const onShowing = (e: Event) => {
      if (e.target !== menu) return;
      const ctx = (win as unknown as {
        gContextMenu?: {
          onLink?: boolean;
          onImage?: boolean;
          onVideo?: boolean;
          onTextInput?: boolean;
          isContentSelected?: boolean;
        };
      }).gContextMenu;
      item.hidden = !!(ctx?.onLink || ctx?.onImage || ctx?.onVideo ||
        ctx?.onTextInput || ctx?.isContentSelected);
    };
    menu?.addEventListener("popupshowing", onShowing);

    onCleanup(() => {
      win.removeEventListener("keydown", onKey, true);
      win.removeEventListener(SCALE_EVENT, onScale);
      win.removeEventListener("FullZoomChange", onFullZoom);
      win.gBrowser?.tabContainer.removeEventListener("TabSelect", onFullZoom);
      Services.obs.removeObserver(located, "browser-fullZoom:location-change");
      win.removeEventListener("aftercustomization", show);
      menu?.removeEventListener("popupshowing", onShowing);
      if (leaving) win.clearTimeout(leaving);
      item.remove();
      indicator.remove();
    });
  }
}
