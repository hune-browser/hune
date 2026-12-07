/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Compact mode's reveal (#57, v0.9 P2, CA-20). A zone of EDGE_ZONE_PX
// along the sidebar's edge of the window, and another along the top while
// the top bar hides, each its own element over the page: the pointer that
// rests there EDGE_DWELL_MS brings the bar back over the page card
// (hune-sidebar-peek, hune-topbar-peek on the root; compact.css draws
// them). The bar goes PEEK_LINGER_MS after the pointer leaves both the
// zone and the bar, not while one of its menus is open.

import {
  EDGE_DWELL_MS,
  EDGE_TOP_PX,
  EDGE_ZONE_PX,
  hiddenBars,
  PEEK_LINGER_MS,
} from "./controller.ts";

export const SIDEBAR_PEEK = "hune-sidebar-peek";
export const TOPBAR_PEEK = "hune-topbar-peek";
export const SIDE_ZONE_ID = "hune-edge-side";
export const TOP_ZONE_ID = "hune-edge-top";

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
  const menuOpen = () =>
    [...doc.querySelectorAll("menupopup, panel")].some((p) =>
      (p as Element & { state?: string }).state === "open"
    );

  const stops: (() => void)[] = [];
  const bar = (
    attr: string,
    zoneId: string,
    surface: Element | null,
    hides: () => boolean,
  ) => {
    const zone = doc.createElement("div");
    zone.id = zoneId;
    zone.setAttribute("aria-hidden", "true");
    browser.append(zone);
    let dwell = 0;
    let linger = 0;
    const hideSoon = () => {
      win.clearTimeout(linger);
      const hide = () => {
        if (menuOpen()) linger = win.setTimeout(hide, PEEK_LINGER_MS);
        else root.removeAttribute(attr);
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
    const onSurfaceEnter = () => win.clearTimeout(linger);
    const onSurfaceLeave = () => {
      if (root.hasAttribute(attr)) hideSoon();
    };
    zone.addEventListener("mouseenter", onZoneEnter);
    zone.addEventListener("mouseleave", onZoneLeave);
    surface?.addEventListener("mouseenter", onSurfaceEnter);
    surface?.addEventListener("mouseleave", onSurfaceLeave);
    stops.push(() => {
      win.clearTimeout(dwell);
      win.clearTimeout(linger);
      surface?.removeEventListener("mouseenter", onSurfaceEnter);
      surface?.removeEventListener("mouseleave", onSurfaceLeave);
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
  );
  bar(
    TOPBAR_PEEK,
    TOP_ZONE_ID,
    doc.getElementById("navigator-toolbox"),
    () => bars().topbar,
  );

  return () => {
    for (const stop of stops) stop();
    root.style.removeProperty("--hune-edge");
    root.style.removeProperty("--hune-edge-top");
  };
}
