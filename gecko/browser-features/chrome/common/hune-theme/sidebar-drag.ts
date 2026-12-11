/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The sidebar's edge, dragged (RC15, Thomas: dragging it narrower broke the
// layout instead of switching to icons only, and icons only then could not
// be left).
//
// Firefox folds its launcher while the edge is dragged under 100 px. Hune's
// icons-only column then took the sidebar's width and hid the edge's
// splitter in the middle of its drag: the splitter never saw the button go
// up, so Firefox's drag never ended (launcherDragActive stayed true, the
// splitter "dragging"), and from then on every resize of the sidebar folded
// it again under 100 px: the sidebar button could not bring the full list
// back. Between 100 and 140 px the rows' words were cut.
//
// The full sidebar is never narrower than SIDEBAR_MIN_PX (sidebar.css). The
// icons-only column keeps its edge: pulled ICONS_PULL_PX out, the full
// sidebar comes back at its last width. A drag that never ended (its button
// went up elsewhere) is ended when the button goes up.
//
// RC16 (Thomas: the sidebar stopped at its least width and folded only on
// release, so nothing showed the fold was coming): the full sidebar's edge
// is Hune's to drag, not Firefox's splitter. With the button still down,
// the pointer under SIDEBAR_MIN_PX folds the sidebar to icons only at once
// (the usual slide), and back out past the pull distance opens it again at
// the pointer's width (controller.ts liveDragSwitch). Firefox's own drag
// would fold and unfold the launcher by itself as its width crosses 100 px
// in the slide, so it never starts. The release only ends the drag: the
// full sidebar keeps the width it ends at; folded, the width it had before.

import { isIconsOnly, setIconsOnly } from "./layout.ts";
import {
  dragWidth,
  iconsPullOpens,
  liveDragSwitch,
  SIDEBAR_MIN_PX,
} from "./controller.ts";

/** Set on the root while Hune drags the sidebar's edge (sidebar.css). */
export const EDGE_DRAG_ATTR = "hune-sidebar-edge-drag";

interface SidebarStateLike {
  launcherDragActive?: boolean;
  launcherExpanded: boolean;
  expandedLauncherWidth: number;
}

interface SidebarLike {
  getUIState(): Record<string, unknown> | null;
  updateUIState(state: Record<string, unknown>): Promise<void>;
  updatePinnedTabsHeightOnResize?(): void;
  _state?: SidebarStateLike;
}

/** Starts watching the sidebar's edge; returns the function that stops it. */
export function sidebarEdgeDrag(
  win: Window,
  compactHides: () => boolean,
): () => void {
  const doc = win.document;
  const root = doc.documentElement;
  const splitter = doc.getElementById("sidebar-launcher-splitter");
  const box = doc.getElementById("sidebar-container");
  const sidebar = (win as unknown as { SidebarController?: SidebarLike })
    .SidebarController;
  if (!splitter || !box || !sidebar || !root) return () => {};

  const onRight = () => {
    const b = box.getBoundingClientRect();
    return b.left + b.width / 2 > win.innerWidth / 2;
  };
  let stop = () => {};

  const track = (
    move: (e: MouseEvent) => boolean | void,
    up: () => void,
  ) => {
    stop();
    const end = () => {
      stop();
      up();
    };
    const onMove = (e: MouseEvent) => {
      // The button went up where no event told us.
      if (!(e.buttons & 1)) end();
      else if (move(e)) stop();
    };
    win.addEventListener("mousemove", onMove, true);
    win.addEventListener("mouseup", end, true);
    stop = () => {
      win.removeEventListener("mousemove", onMove, true);
      win.removeEventListener("mouseup", end, true);
      stop = () => {};
    };
  };

  const onDown = (e: MouseEvent) => {
    if (
      e.button !== 0 || !splitter.contains(e.target as Node) || compactHides()
    ) return;
    const right = onRight();
    if (isIconsOnly(doc)) {
      // The column does not resize: the pull is Hune's alone.
      e.preventDefault();
      e.stopPropagation();
      const iconsWidth = box.getBoundingClientRect().width;
      track(
        (m) => {
          if (
            !iconsPullOpens(
              dragWidth(box.getBoundingClientRect(), m.clientX, right),
              iconsWidth,
            )
          ) return false;
          setIconsOnly(win, false).catch((err) =>
            console.error("[HuneTheme] sidebar edge", err)
          );
          return true;
        },
        () => {},
      );
      return;
    }
    const state = sidebar._state;
    if (!state) return;
    e.preventDefault();
    e.stopPropagation();
    const start = box.getBoundingClientRect();
    const before = Math.max(SIDEBAR_MIN_PX, Math.round(start.width));
    const x0 = e.clientX;
    root.setAttribute(EDGE_DRAG_ATTR, "");
    track(
      (m) => {
        const width = Math.round(
          start.width + (right ? x0 - m.clientX : m.clientX - x0),
        );
        const folded = isIconsOnly(doc);
        const next = liveDragSwitch(folded, width);
        if (next === "icons") {
          state.launcherExpanded = false;
          state.expandedLauncherWidth = before;
        } else if (next === "full") {
          state.expandedLauncherWidth = width;
          state.launcherExpanded = true;
        } else if (!folded) {
          state.expandedLauncherWidth = Math.max(SIDEBAR_MIN_PX, width);
        }
      },
      () => {
        root.removeAttribute(EDGE_DRAG_ATTR);
        // What the sidebar shows is what it keeps (its stylesheet caps it).
        if (!isIconsOnly(doc)) {
          state.expandedLauncherWidth = Math.round(
            box.getBoundingClientRect().width,
          );
        }
        sidebar.updatePinnedTabsHeightOnResize?.();
      },
    );
  };

  // A drag whose end the splitter missed would leave Firefox folding the
  // sidebar at every resize: end it once the button is up.
  const onAnyUp = () => {
    win.setTimeout(() => {
      const st = sidebar._state;
      const stuck = splitter.getAttribute("state") === "dragging";
      if (stuck) splitter.removeAttribute("state");
      if ((stuck || st?.launcherDragActive) && st) {
        st.launcherDragActive = false;
      }
    }, 0);
  };

  win.addEventListener("mousedown", onDown, true);
  win.addEventListener("mouseup", onAnyUp, true);
  return () => {
    stop();
    root.removeAttribute(EDGE_DRAG_ATTR);
    win.removeEventListener("mousedown", onDown, true);
    win.removeEventListener("mouseup", onAnyUp, true);
  };
}
