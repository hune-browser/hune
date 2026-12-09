/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Icons only that the window chose, not the user (RC6, B15): squeezing the
// window can leave Firefox's sidebar in icons only (its launcher drops
// under its least width and collapses), and nothing brought it back when
// the window grew again. A collapse that comes while the window is being
// resized is remembered with the width it happened at; once the window is
// wider than that again, the full sidebar comes back. A collapse the user
// asks for (the sidebar button, the layout menu) comes with no resize and
// stays.
//
// RC13 (B4, Thomas: a wide sidebar in a narrow window clipped its rows):
// under NARROW_WINDOW_PX the full sidebar goes to icons only by itself, and
// comes back once the window is EXPAND_MARGIN_PX wider than that. Compact
// mode, which already takes the sidebar out of the way, is left alone.

import { isIconsOnly, setIconsOnly } from "./layout.ts";
import {
  collapseFromResize,
  NARROW_WINDOW_PX,
  shouldExpandAgain,
  tooNarrow,
} from "./controller.ts";

/** Starts watching; returns the function that stops it. */
export function iconsOnlyAfterResize(win: Window): () => void {
  const doc = win.document;
  const tabs = doc.getElementById("tabbrowser-tabs");
  if (!tabs) return () => {};
  let lastResize = 0;
  let collapsedAt: number | null = null;
  let iconsOnly = isIconsOnly(doc);
  let narrowing = false;
  const root = doc.documentElement;
  const compactHides = () =>
    root?.getAttribute("hune-compact") === "true" &&
    root.getAttribute("hune-compact-mode") !== "top";

  const onMutation = () => {
    const now = isIconsOnly(doc);
    if (now === iconsOnly) return;
    iconsOnly = now;
    if (now && narrowing) {
      collapsedAt = Math.max(NARROW_WINDOW_PX, win.innerWidth);
    } else if (now) {
      collapsedAt = collapseFromResize(lastResize, Date.now())
        ? win.innerWidth
        : null;
    } else {
      collapsedAt = null;
    }
    doc.documentElement?.toggleAttribute(
      "hune-icons-only-auto",
      collapsedAt !== null,
    );
  };
  const observer = new win.MutationObserver(onMutation);
  observer.observe(tabs, {
    attributes: true,
    attributeFilter: ["expanded", "orient"],
  });

  const narrow = () => {
    if (!tooNarrow(win.innerWidth) || isIconsOnly(doc) || compactHides()) {
      return false;
    }
    narrowing = true;
    setIconsOnly(win, true)
      .catch((e) => console.error("[HuneTheme] icons only, narrow window", e))
      .finally(() => {
        narrowing = false;
      });
    return true;
  };
  // A window that opens narrow: once the sidebar is set up.
  (win as Window & { delayedStartupPromise?: Promise<void> })
    .delayedStartupPromise?.then(narrow);

  const onResize = () => {
    lastResize = Date.now();
    if (narrow()) return;
    if (!shouldExpandAgain(collapsedAt, win.innerWidth)) return;
    collapsedAt = null;
    doc.documentElement?.removeAttribute("hune-icons-only-auto");
    setIconsOnly(win, false).catch((e) =>
      console.error("[HuneTheme] icons only after resize", e)
    );
  };
  win.addEventListener("resize", onResize);

  return () => {
    observer.disconnect();
    win.removeEventListener("resize", onResize);
    doc.documentElement?.removeAttribute("hune-icons-only-auto");
  };
}
