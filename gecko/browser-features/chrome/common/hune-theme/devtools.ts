/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Responsive design mode leaves nothing behind (RC6, E3): its notices
// ("devtools-responsive": reload needed, remote only, screenshot warnings)
// go in the tab's notification box above the page and stayed there once
// the mode closed, a band of the engine's own words over the page. When a
// tab's page area leaves responsive mode, its notices go too.

/** The value Firefox's responsive design mode gives its notices. */
export const RESPONSIVE_NOTICE = "devtools-responsive";

/** Whether a notice of the tab's notification box belongs to the mode. */
export function isResponsiveNotice(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(RESPONSIVE_NOTICE);
}

interface NotificationBox {
  allNotifications?: ArrayLike<{ getAttribute(n: string): string | null }>;
  removeNotification(n: unknown, skipAnimation?: boolean): void;
}

type Tabbrowser = {
  tabpanels?: Element;
  getBrowserContainer?(browser?: Element): Element;
  getNotificationBox?(browser?: Element): NotificationBox | null;
  browsers?: Element[];
};

function clearNotices(gb: Tabbrowser, container: Element): void {
  const browser = container.querySelector("browser");
  if (!browser) return;
  let box: NotificationBox | null | undefined;
  try {
    box = gb.getNotificationBox?.(browser);
  } catch {
    return;
  }
  for (const n of Array.from(box?.allNotifications ?? [])) {
    if (isResponsiveNotice(n.getAttribute("value"))) {
      box!.removeNotification(n, true);
    }
  }
}

/** Starts watching the page areas; returns the function that stops it. */
export function responsiveModeCleanup(win: Window): () => void {
  const gb = (win as unknown as { gBrowser?: Tabbrowser }).gBrowser;
  const panels = gb?.tabpanels ??
    win.document?.getElementById("tabbrowser-tabpanels");
  if (!gb || !panels) return () => {};
  const timers = new Set<number>();
  const observer = new win.MutationObserver((records: MutationRecord[]) => {
    for (const r of records) {
      const el = r.target as Element;
      if (!el.classList?.contains("browserContainer")) continue;
      const was = (r.oldValue ?? "").split(/\s+/).includes("responsive-mode");
      if (!was || el.classList.contains("responsive-mode")) continue;
      clearNotices(gb, el);
      // A notice can still be on its way (an async append): look again.
      const t = win.setTimeout(() => {
        timers.delete(t);
        clearNotices(gb, el);
      }, 600);
      timers.add(t);
    }
  });
  observer.observe(panels, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class"],
    attributeOldValue: true,
  });
  return () => {
    observer.disconnect();
    for (const t of timers) win.clearTimeout(t);
  };
}
