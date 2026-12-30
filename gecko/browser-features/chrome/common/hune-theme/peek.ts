/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Compact mode's reveal (#57, v0.9 P2, CA-20). A zone of EDGE_ZONE_PX
// along the sidebar's edge of the window, and another along the top while
// the top bar hides, each its own element over the page: the pointer that
// rests there EDGE_DWELL_MS brings the bar back over the page card
// (hune-sidebar-peek, hune-topbar-peek on the root; compact.css draws
// them); leaving the zone first cancels it. The bar goes PEEK_LINGER_MS
// after the pointer leaves both the zone and the bar, not while a menu
// opened from that bar is open (UX 04-4: a menu of the page or another bar
// does not keep it). UX 04-5: Escape or a click in the page puts it away at
// once, and after a click on a tab it goes as soon as the pointer leaves.
// UX 04-6: the keyboard's focus entering the sidebar brings it, leaving it
// takes it away.

import {
  EDGE_DWELL_MS,
  EDGE_TOP_PX,
  EDGE_ZONE_PX,
  hiddenBars,
  PEEK_LINGER_MS,
} from "./controller.ts";
import { LAUNCHER_ATTR } from "../hune-launcher/types.ts";

export const SIDEBAR_PEEK = "hune-sidebar-peek";
export const TOPBAR_PEEK = "hune-topbar-peek";
export const SIDE_ZONE_ID = "hune-edge-side";
export const TOP_ZONE_ID = "hune-edge-top";

type Popup = Element & {
  state?: string;
  anchorNode?: Element | null;
  triggerNode?: Element | null;
};

/**
 * Whether a popup was opened from `surface`: its anchor or the element it
 * was opened for is inside it, directly or through the menus it opened
 * from (a submenu).
 */
function openedFrom(popup: Popup, surface: Element): boolean {
  let node: Element | null | undefined = popup.anchorNode ?? popup.triggerNode;
  for (let i = 0; node && i < 6; i++) {
    if (surface.contains(node)) return true;
    const up = node.closest?.("menupopup, panel") as Popup | null;
    if (!up) return false;
    node = up.anchorNode ?? up.triggerNode;
  }
  return false;
}

/** Starts the reveal; returns the function that stops it. */
export function compactPeek(
  doc: Document,
  compact: () => { enabled: boolean; mode: string },
): () => void {
  const win = doc.defaultView!;
  const root = doc.documentElement!;
  const browser = doc.getElementById("browser");
  if (!browser) return () => {};
  root.style.setProperty("--hune-edge", `${EDGE_ZONE_PX}px`);
  root.style.setProperty("--hune-edge-top", `${EDGE_TOP_PX}px`);

  // A menu opened from a bar keeps it out until the menu closes.
  const menuOpen = (surface: Element | null) =>
    !!surface &&
    [...doc.querySelectorAll("menupopup, panel")].some((p) =>
      (p as Popup).state === "open" && openedFrom(p as Popup, surface)
    );

  const stops: (() => void)[] = [];
  const bar = (
    attr: string,
    zoneId: string,
    surface: Element | null,
    hides: () => boolean,
    sidebar: boolean,
  ) => {
    const zone = doc.createElement("div");
    zone.id = zoneId;
    zone.setAttribute("aria-hidden", "true");
    browser.append(zone);
    let dwell = 0;
    let linger = 0;
    // A tab was clicked: the bar goes as soon as the pointer leaves it.
    let picked = false;
    const hideNow = () => {
      win.clearTimeout(linger);
      win.clearTimeout(dwell);
      picked = false;
      root.removeAttribute(attr);
    };
    const hideSoon = () => {
      win.clearTimeout(linger);
      const hide = () => {
        if (menuOpen(surface)) linger = win.setTimeout(hide, PEEK_LINGER_MS);
        else hideNow();
      };
      linger = win.setTimeout(hide, PEEK_LINGER_MS);
    };
    const onZoneEnter = () => {
      win.clearTimeout(linger);
      if (root.hasAttribute(attr) || !hides()) return;
      win.clearTimeout(dwell);
      dwell = win.setTimeout(() => {
        if (hides()) root.setAttribute(attr, "");
      }, EDGE_DWELL_MS);
    };
    const onZoneLeave = () => {
      win.clearTimeout(dwell);
      if (root.hasAttribute(attr)) hideSoon();
    };
    const onSurfaceEnter = () => {
      win.clearTimeout(linger);
      picked = false;
    };
    const onSurfaceLeave = () => {
      if (!root.hasAttribute(attr)) return;
      if (picked && !menuOpen(surface)) hideNow();
      else hideSoon();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !root.hasAttribute(attr)) return;
      if (menuOpen(surface)) return;
      hideNow();
      // The focus in the bar would hold it out (compact.css :focus-within).
      if (surface?.contains(doc.activeElement)) {
        (win as unknown as { gBrowser?: { selectedBrowser?: HTMLElement } })
          .gBrowser?.selectedBrowser?.focus();
      }
    };
    const inPage = (target: EventTarget | null) =>
      !!(target as Element | null)?.closest?.("#tabbrowser-tabpanels");
    const onPagePress = (e: Event) => {
      if (root.hasAttribute(attr) && inPage(e.target) && !menuOpen(surface)) {
        hideNow();
      }
    };
    const onClick = (e: Event) => {
      if ((e.target as Element | null)?.closest?.(".tabbrowser-tab")) {
        picked = true;
      }
    };
    const onFocusIn = () => {
      win.clearTimeout(linger);
      // #391: the launcher's field sits in the bar but floats over the page:
      // bringing the bar out would push the page behind the launcher.
      if (root.hasAttribute(LAUNCHER_ATTR)) return;
      if (!root.hasAttribute(attr) && hides()) root.setAttribute(attr, "");
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (!root.hasAttribute(attr) || (next && surface?.contains(next))) return;
      if (surface?.matches(":hover") || menuOpen(surface)) return;
      hideNow();
    };
    zone.addEventListener("mouseenter", onZoneEnter);
    zone.addEventListener("mouseleave", onZoneLeave);
    surface?.addEventListener("mouseenter", onSurfaceEnter);
    surface?.addEventListener("mouseleave", onSurfaceLeave);
    win.addEventListener("keydown", onKey, true);
    win.addEventListener("mousedown", onPagePress, true);
    if (sidebar) {
      surface?.addEventListener("click", onClick, true);
      surface?.addEventListener("focusin", onFocusIn);
      surface?.addEventListener("focusout", onFocusOut as EventListener);
    }
    stops.push(() => {
      win.clearTimeout(dwell);
      win.clearTimeout(linger);
      surface?.removeEventListener("mouseenter", onSurfaceEnter);
      surface?.removeEventListener("mouseleave", onSurfaceLeave);
      win.removeEventListener("keydown", onKey, true);
      win.removeEventListener("mousedown", onPagePress, true);
      surface?.removeEventListener("click", onClick, true);
      surface?.removeEventListener("focusin", onFocusIn);
      surface?.removeEventListener("focusout", onFocusOut as EventListener);
      zone.remove();
      root.removeAttribute(attr);
    });
  };

  const bars = () => {
    const c = compact();
    return hiddenBars(c.enabled, c.mode);
  };
  bar(
    SIDEBAR_PEEK,
    SIDE_ZONE_ID,
    doc.getElementById("sidebar-container"),
    () => bars().sidebar,
    true,
  );
  bar(
    TOPBAR_PEEK,
    TOP_ZONE_ID,
    doc.getElementById("navigator-toolbox"),
    () => bars().topbar,
    false,
  );

  return () => {
    for (const stop of stops) stop();
    root.style.removeProperty("--hune-edge");
    root.style.removeProperty("--hune-edge-top");
  };
}
