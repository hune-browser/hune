/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Spaces across windows (#303). A space's tabs live in the window they were
// opened in; closing that window while another stays open sent them to
// "reopen closed window" only, so the space looked empty in the window that
// stayed. Now the window in front takes the closed window's tabs, each in
// its own space, asleep until opened, and the closed window is forgotten so
// reopening it cannot double them. A window closed with a single tab is not
// taken (#483): its user closes that tab, and "reopen closed window" keeps
// it. Closing the last window changes nothing (the session restores it);
// private windows give and take nothing.

import { WORKSPACE_TAB_ATTRIBUTION_ID } from "../workspaces/utils/workspaces-static-names.ts";

const CLOSED_TOPIC = "sessionstore-closed-objects-changed";

/** A tab's saved state: its space is under the name of the tab's space attribute. */
export interface ClosedTab {
  hidden?: boolean;
  [key: string]: unknown;
}

export interface ClosedWindow {
  closedId: number;
  closedAt: number;
  isPopup?: boolean;
  isPrivate?: boolean;
  isTaskbarTab?: boolean;
  tabs?: ClosedTab[];
  groups?: unknown[];
  splitViews?: unknown[];
}

/** The closed windows to take in: normal ones with several tabs, closed since `since`. */
export function windowsToTake(
  closed: ClosedWindow[],
  since: number,
): ClosedWindow[] {
  return closed.filter((w) =>
    w.closedAt >= since && !w.isPopup && !w.isPrivate && !w.isTaskbarTab &&
    (w.tabs?.length ?? 0) > 1
  );
}

/**
 * The state that adds a closed window's tabs to a window showing `space`:
 * only its tabs, groups and split views (not its size or place), each tab
 * shown when it is in that space and hidden when it is in another. With
 * spaces off (`space` null) every tab of a space is shown.
 */
export function stateToAdd(win: ClosedWindow, space: string | null) {
  const tabs = (win.tabs ?? []).map((t) => {
    const id = t[WORKSPACE_TAB_ATTRIBUTION_ID];
    return id ? { ...t, hidden: space !== null && id !== space } : t;
  });
  return {
    windows: [{
      tabs,
      groups: win.groups ?? [],
      splitViews: win.splitViews ?? [],
    }],
  };
}

interface SessionStoreAPI {
  getClosedWindowData(): ClosedWindow[];
  setWindowState(w: Window, state: string, overwrite: boolean): void;
  forgetClosedWindowById(id: number): void;
}

/** Makes this (normal) window take the tabs of the windows closed from now on. */
export function takeClosedWindows(
  win: Window,
  currentSpace: () => string | null,
): () => void {
  const since = Date.now();
  const { BrowserWindowTracker } = ChromeUtils.importESModule(
    "resource:///modules/BrowserWindowTracker.sys.mjs",
  ) as {
    BrowserWindowTracker: { getTopWindow(o: { private: boolean }): Window };
  };
  const store = (win as unknown as { SessionStore: SessionStoreAPI })
    .SessionStore;
  const observer = {
    observe() {
      if (
        win.closed ||
        BrowserWindowTracker.getTopWindow({ private: false }) !== win
      ) {
        return;
      }
      for (const closed of windowsToTake(store.getClosedWindowData(), since)) {
        try {
          store.setWindowState(
            win,
            JSON.stringify(stateToAdd(closed, currentSpace())),
            false,
          );
          store.forgetClosedWindowById(closed.closedId);
        } catch (e) {
          console.error("[HuneSpaces] taking a closed window's tabs", e);
        }
      }
    },
  };
  Services.obs.addObserver(observer, CLOSED_TOPIC);
  return () => Services.obs.removeObserver(observer, CLOSED_TOPIC);
}
