/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Icons only that the window chose, not the user (RC6, B15): squeezing the
// window can leave Firefox's sidebar in icons only, and nothing brought it
// back when the window grew again. A collapse that comes while the window
// is being resized is remembered with the width it happened at; once the
// window is wider than that again, the full sidebar comes back.
//
// RC13 (B4, Thomas: a wide sidebar in a narrow window clipped its rows):
// under NARROW_WINDOW_PX the full sidebar goes to icons only by itself, and
// comes back once the window is EXPAND_MARGIN_PX wider than that. Compact
// mode, which already takes the sidebar out of the way, is left alone.
//
// RC15 (Thomas: icons only came on by itself and would not go): the rule is
// an overlay on the user's choice, never the choice itself. It folds the
// sidebar once as the window becomes narrow, not on every resize event, so
// the sidebar button, Ctrl+B and the layout menu always bring the full
// sidebar back, and it stays until the window has been wide again. What
// Firefox keeps of the sidebar (the window's session, the backup state for
// the next window) is the user's choice: while the rule holds icons only,
// SidebarController.getUIState() reports the full sidebar.

import { isIconsOnly, setIconsOnly } from "./layout.ts";
import {
  collapseFromResize,
  NARROW_START,
  narrowOnResize,
  narrowOnSwitch,
  type NarrowState,
} from "./controller.ts";

/** Set on the root while icons only is the window's doing. */
export const ICONS_AUTO_ATTR = "hune-icons-only-auto";

interface SidebarLike {
  getUIState(): { launcherExpanded?: boolean } | null;
  promiseInitialized?: Promise<void>;
}

/** Starts watching; returns the function that stops it. */
export function iconsOnlyAfterResize(win: Window): () => void {
  const doc = win.document;
  const tabs = doc.getElementById("tabbrowser-tabs");
  if (!tabs) return () => {};
  const root = doc.documentElement;
  let lastResize = 0;
  let state: NarrowState = NARROW_START;
  let iconsOnly = isIconsOnly(doc);
  /** The rule's own switch is under way: its mutation is not the user's. */
  let switching = 0;
  const compactHides = () =>
    root?.getAttribute("hune-compact") === "true" &&
    root.getAttribute("hune-compact-mode") !== "top";
  const mark = () =>
    root?.toggleAttribute(ICONS_AUTO_ATTR, state.expandAt !== null);

  const sidebar = (win as unknown as { SidebarController?: SidebarLike })
    .SidebarController;
  const getUIState = sidebar?.getUIState;
  if (sidebar && getUIState) {
    sidebar.getUIState = function () {
      const s = getUIState.call(this);
      return s && state.expandAt !== null && s.launcherExpanded === false
        ? { ...s, launcherExpanded: true }
        : s;
    };
  }

  const onMutation = () => {
    const now = isIconsOnly(doc);
    if (now === iconsOnly) return;
    iconsOnly = now;
    if (switching) return;
    state = narrowOnSwitch(
      state,
      now,
      win.innerWidth,
      now && collapseFromResize(lastResize, Date.now()),
    );
    mark();
  };
  const observer = new win.MutationObserver(onMutation);
  observer.observe(tabs, {
    attributes: true,
    attributeFilter: ["expanded", "orient"],
  });

  const apply = () => {
    const next = narrowOnResize(
      state,
      win.innerWidth,
      isIconsOnly(doc),
      compactHides(),
    );
    state = next.state;
    mark();
    if (!next.act) return;
    switching++;
    setIconsOnly(win, next.act === "collapse")
      .catch((e) => console.error("[HuneTheme] icons only, narrow window", e))
      .finally(() => {
        switching--;
        iconsOnly = isIconsOnly(doc);
      });
  };
  // A window that opens narrow: once the sidebar has its restored state.
  (sidebar?.promiseInitialized ??
    (win as Window & { delayedStartupPromise?: Promise<void> })
      .delayedStartupPromise)?.then(() => {
      iconsOnly = isIconsOnly(doc);
      apply();
    });

  const onResize = () => {
    lastResize = Date.now();
    apply();
  };
  win.addEventListener("resize", onResize);

  return () => {
    observer.disconnect();
    win.removeEventListener("resize", onResize);
    if (sidebar && getUIState) sidebar.getUIState = getUIState;
    root?.removeAttribute(ICONS_AUTO_ATTR);
  };
}
