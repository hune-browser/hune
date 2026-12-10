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
// Now the full sidebar is never narrower than SIDEBAR_MIN_PX (sidebar.css),
// so Firefox never folds it in a drag and its drag always ends. A drag that
// ends with the pointer under that width folds the sidebar to icons only,
// and the full sidebar keeps the width it had before the drag. The icons-only
// column keeps its edge: pulled ICONS_PULL_PX out, the full sidebar comes
// back at its last width. A drag that never ended (its button went up
// elsewhere) is ended when the button goes up.

import { isIconsOnly, setIconsOnly } from "./layout.ts";
import {
  dragWidth,
  fullDragEnd,
  iconsPullOpens,
  SIDEBAR_MIN_PX,
} from "./controller.ts";

interface SidebarLike {
  getUIState(): Record<string, unknown> | null;
  updateUIState(state: Record<string, unknown>): Promise<void>;
  _state?: { launcherDragActive?: boolean };
}

/** Starts watching the sidebar's edge; returns the function that stops it. */
export function sidebarEdgeDrag(
  win: Window,
  compactHides: () => boolean,
): () => void {
  const doc = win.document;
  const splitter = doc.getElementById("sidebar-launcher-splitter");
  const box = doc.getElementById("sidebar-container");
  const sidebar = (win as unknown as { SidebarController?: SidebarLike })
    .SidebarController;
  if (!splitter || !box || !sidebar) return () => {};

  const onRight = () => {
    const b = box.getBoundingClientRect();
    return b.left + b.width / 2 > win.innerWidth / 2;
  };
  let stop = () => {};

  const track = (
    move: (x: number) => boolean | void,
    up: (x: number) => void,
  ) => {
    stop();
    const onMove = (e: MouseEvent) => {
      if (move(e.clientX)) stop();
    };
    const onUp = (e: MouseEvent) => {
      stop();
      up(e.clientX);
    };
    win.addEventListener("mousemove", onMove, true);
    win.addEventListener("mouseup", onUp, true);
    stop = () => {
      win.removeEventListener("mousemove", onMove, true);
      win.removeEventListener("mouseup", onUp, true);
      stop = () => {};
    };
  };

  const fold = async (width: number) => {
    // After Firefox's own end of the drag (the splitter's command, fired on
    // the same mouseup): the full sidebar keeps its width from before.
    await new Promise((r) => win.setTimeout(r, 0));
    if (isIconsOnly(doc)) return;
    await sidebar.updateUIState({
      ...sidebar.getUIState(),
      expandedLauncherWidth: width,
      launcherExpanded: false,
    });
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
        (x) => {
          if (
            !iconsPullOpens(
              dragWidth(box.getBoundingClientRect(), x, right),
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
    const before = Math.max(
      SIDEBAR_MIN_PX,
      Math.round(box.getBoundingClientRect().width),
    );
    const start = box.getBoundingClientRect();
    let last = e.clientX;
    track(
      (x) => {
        last = x;
      },
      (x) => {
        if (
          fullDragEnd(dragWidth(start, Number.isFinite(x) ? x : last, right))
        ) {
          fold(before).catch((err) =>
            console.error("[HuneTheme] sidebar edge", err)
          );
        }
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
    win.removeEventListener("mousedown", onDown, true);
    win.removeEventListener("mouseup", onAnyUp, true);
  };
}
