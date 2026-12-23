/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Icons only, in and out (RC10, C2): the sidebar's width slides from the
// full list to the icon column (or back) instead of jumping, as long as
// hune.ui.animationMs says. compact.css pins #sidebar-container to
// --hune-icons-w while hune-icons-motion is set: "start" pins it where it
// was with no transition, "run" lets it slide to where it goes. Nothing
// moves with a 0 ms setting, reduced motion, or the sidebar hidden by
// compact mode (it peeks at its new width instead). The words stay drawn
// all along (RC14, U1): the rows keep the full width under the moving edge.

export const ICONS_MOTION_ATTR = "hune-icons-motion";

/** How long past the motion the attribute may stay when no frame comes. */
export const MOTION_SLACK_MS = 160;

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
  // Read by the observer below once the first layout is done, not here: a
  // read now laid the whole window out early, during start (#270, 26 ms
  // in a start profile). Until then a switch does not slide (from <= 0).
  let last = 0;
  let timer = 0;
  let frame = 0;
  // The width the slide in flight is heading to.
  let target = 0;
  const end = () => {
    win.clearTimeout(timer);
    win.cancelAnimationFrame(frame);
    root.removeAttribute(ICONS_MOTION_ATTR);
    root.style.removeProperty("--hune-icons-w");
    root.style.removeProperty("--hune-icons-full");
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
    // #260: the session gives a new window its saved icons-only state in
    // the frame the window first shows; sliding there from Firefox's full
    // width looked like a wide sidebar collapsing at every launch. A window
    // starting (no hune-fades yet, index.ts) takes the width at once.
    if (
      hidden() || duration <= 0 || reduce || from <= 0 || to <= 0 ||
      Math.abs(to - from) < 2 || !root.hasAttribute("hune-fades")
    ) {
      last = to;
      return;
    }
    const finish = () => {
      end();
      last = width();
      settled(last);
    };
    target = to;
    root.style.setProperty("--hune-icons-w", `${from}px`);
    // RC14 (U1): the rows keep the full width while the edge slides over
    // them (compact.css), so the words are never hidden.
    root.style.setProperty("--hune-icons-full", `${Math.max(from, to)}px`);
    root.setAttribute(ICONS_MOTION_ATTR, "start");
    box.getBoundingClientRect();
    // RC13 (B1): the end never waits on a frame alone. A window that paints
    // no frame (hidden, busy) still loses the attribute, and with it the
    // hidden words, once the motion's time is over.
    timer = win.setTimeout(finish, duration + MOTION_SLACK_MS);
    frame = win.requestAnimationFrame(() => {
      root.setAttribute(ICONS_MOTION_ATTR, "run");
      root.style.setProperty("--hune-icons-w", `${to}px`);
      win.clearTimeout(timer);
      timer = win.setTimeout(finish, duration + 40);
    });
  });
  switched.observe(tabs, { attributes: true, attributeFilter: ["expanded"] });
  // RC13 (B1): compact mode going on or off, or changing what it hides,
  // ends a slide at once: the sidebar's place changes under it. #216: the
  // sidebar is then out of the layout and cannot be measured, so the width
  // it was heading to is the one settled on (otherwise --hune-sb-w keeps the
  // width it had before the slide and the peeking sidebar overlaps the page).
  const modes = new win.MutationObserver(() => {
    if (!root.hasAttribute(ICONS_MOTION_ATTR)) return;
    const to = target;
    end();
    last = width();
    if (to > 0) settled(to);
  });
  modes.observe(root, {
    attributes: true,
    attributeFilter: ["hune-compact", "hune-compact-mode"],
  });
  return () => {
    sizes.disconnect();
    switched.disconnect();
    modes.disconnect();
    end();
  };
}
