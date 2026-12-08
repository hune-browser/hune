/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Icons only, in and out (RC10, C2): the sidebar's width slides from the
// full list to the icon column (or back) instead of jumping, as long as
// hune.ui.animationMs says. compact.css pins #sidebar-container to
// --hune-icons-w while hune-icons-motion is set: "start" pins it where it
// was with no transition, "run" lets it slide to where it goes. Nothing
// moves with a 0 ms setting, reduced motion, or the sidebar hidden by
// compact mode (it peeks at its new width instead).

export const ICONS_MOTION_ATTR = "hune-icons-motion";

/**
 * Starts watching the icons-only switch. `ms` gives the motion's length,
 * `hidden` whether compact mode hides the sidebar, `settled` the width the
 * sidebar ends at. Returns the function that stops it.
 */
export function iconsOnlyMotion(
  doc: Document,
  ms: () => number,
  hidden: () => boolean,
  settled: (width: number) => void,
): () => void {
  const win = doc.defaultView as Window;
  const root = doc.documentElement as Element & { style: CSSStyleDeclaration };
  const box = doc.getElementById("sidebar-container");
  const tabs = doc.getElementById("tabbrowser-tabs");
  if (!box || !tabs) return () => {};
  const width = () => Math.round(box.getBoundingClientRect().width);
  let last = width();
  let timer = 0;
  let frame = 0;
  const end = () => {
    win.clearTimeout(timer);
    win.cancelAnimationFrame(frame);
    root.removeAttribute(ICONS_MOTION_ATTR);
    root.style.removeProperty("--hune-icons-w");
  };
  const sizes = new win.ResizeObserver(() => {
    if (!root.hasAttribute(ICONS_MOTION_ATTR)) last = width();
  });
  sizes.observe(box);
  const switched = new win.MutationObserver(() => {
    // The observer runs before the next paint: `last` is still the width
    // the eye sees, and the box already has its new one.
    const from = last;
    end();
    const to = width();
    const duration = ms();
    const reduce = !!win.matchMedia("(prefers-reduced-motion: reduce)")
      ?.matches;
    if (
      hidden() || duration <= 0 || reduce || from <= 0 || to <= 0 ||
      Math.abs(to - from) < 2
    ) {
      last = to;
      return;
    }
    root.style.setProperty("--hune-icons-w", `${from}px`);
    root.setAttribute(ICONS_MOTION_ATTR, "start");
    box.getBoundingClientRect();
    frame = win.requestAnimationFrame(() => {
      root.setAttribute(ICONS_MOTION_ATTR, "run");
      root.style.setProperty("--hune-icons-w", `${to}px`);
      timer = win.setTimeout(() => {
        end();
        last = width();
        settled(last);
      }, duration + 40);
    });
  });
  switched.observe(tabs, { attributes: true, attributeFilter: ["expanded"] });
  return () => {
    sizes.disconnect();
    switched.disconnect();
    end();
  };
}
