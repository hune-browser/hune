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

import { isIconsOnly, setIconsOnly } from "./layout.ts";
import { collapseFromResize, shouldExpandAgain } from "./controller.ts";

/** Starts watching; returns the function that stops it. */
export function iconsOnlyAfterResize(win: Window): () => void {
  const doc = win.document;
  const tabs = doc.getElementById("tabbrowser-tabs");
  if (!tabs) return () => {};
  let lastResize = 0;
  let collapsedAt: number | null = null;
  let iconsOnly = isIconsOnly(doc);

  const onMutation = () => {
    const now = isIconsOnly(doc);
    if (now === iconsOnly) return;
    iconsOnly = now;
    if (now) {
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

  const onResize = () => {
    lastResize = Date.now();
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
