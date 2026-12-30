// SPDX-License-Identifier: MPL-2.0
//
// The arithmetic of Hune's zoom on a spot (HuneZoomChild.sys.mjs), kept
// apart so it can be tested (hune/features_test.ts).

export const MIN_SCALE = 1;
export const MAX_SCALE = 8;

/**
 * Whether the page took the gesture for itself: it handled the wheel, key
 * or press before Hune's listener (bubble phase, system group) and called
 * preventDefault (a design tool, a map, a canvas with its own zoom). Hune
 * then leaves the gesture alone (#172).
 * @param {{ defaultPrevented?: boolean } | null | undefined} event
 * @returns {boolean}
 */
export function pageOwnsGesture(event) {
  return event?.defaultPrevented === true;
}

/**
 * Keeps a scale within the zoom's range (1 = not zoomed).
 * @param {number} scale
 * @returns {number}
 */
export function clampScale(scale) {
  if (!Number.isFinite(scale)) return MIN_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/**
 * The scale after one wheel event. A mouse notch zooms by a quarter; a
 * touchpad's small deltas zoom smoothly.
 * deltaMode: 0 pixels, 1 lines, 2 pages.
 * @param {number} scale
 * @param {number} deltaY
 * @param {number} [deltaMode]
 * @returns {number}
 */
export function wheelScale(
  scale,
  deltaY,
  deltaMode = 0,
  notch = 3,
  notchPx = NOTCH_PX,
) {
  const next = scale * wheelFactor(deltaY, deltaMode, notch, notchPx);
  // Close to 1 on the way out: snap back, so the page is not left at
  // 101 %. Never on the way in (RC18): a touchpad's or a fine wheel's small
  // steps from 100 % each stayed under the snap and the zoom never left
  // 100 %.
  if (deltaY > 0 && next < 1.02) return MIN_SCALE;
  return clampScale(next);
}

/**
 * What one wheel event multiplies the zoom by. Lines or pages: a mouse
 * notch zooms by a quarter; Gecko merges notches that come faster than the
 * page reads them into one event, so each notch of `notch` lines counts.
 * Pixels: a touchpad or smooth wheel, in proportion, a notch at most per
 * event.
 * @param {number} deltaY
 * @param {number} [deltaMode]
 * @param {number} [notch] the lines of one notch (the smallest step seen)
 * @returns {number}
 */
export function wheelFactor(
  deltaY,
  deltaMode = 0,
  notch = 3,
  notchPx = NOTCH_PX,
) {
  if (deltaMode !== 0 || Math.abs(deltaY) >= NOTCH_PX) {
    const size = deltaMode === 1
      ? (notch > 0 ? notch : 3)
      : deltaMode === 0
      ? (notchPx >= NOTCH_PX ? notchPx : NOTCH_PX)
      : 1;
    const n = Math.abs(deltaY) / size;
    // A high-resolution wheel's fraction of a notch zooms by its fraction.
    const notches = n >= 1 ? Math.round(n) : n;
    return Math.pow(1.25, deltaY < 0 ? notches : -notches);
  }
  return Math.exp(-deltaY * 0.0022);
}

/** A pixel step this big is a mouse notch, not a touchpad. */
export const NOTCH_PX = 50;

/**
 * The pixels of one wheel notch after an event (RC18): the smallest notch-
 * sized pixel step seen (a smooth wheel sends 100 to 120 px a notch; Gecko
 * merges faster notches into larger steps). Touchpad steps teach nothing.
 * @param {number} smallest the notch so far (Infinity: none seen)
 * @param {number} deltaY
 * @param {number} deltaMode
 * @returns {number}
 */
export function learnPixelNotch(smallest, deltaY, deltaMode) {
  const px = Math.abs(deltaY);
  if (deltaMode !== 0 || px < NOTCH_PX) return smallest;
  return Math.min(smallest, px);
}

/**
 * The lines of one wheel notch after an event: the smallest whole line step
 * seen (Windows' "lines to scroll"; merged notches are larger). A fraction
 * of a line (a high-resolution wheel, a touchpad) teaches nothing: taken as
 * a notch, it made every later notch count many times.
 * @param {number} smallest the notch so far (Infinity: none seen)
 * @param {number} deltaY
 * @param {number} deltaMode
 * @returns {number}
 */
export function learnNotch(smallest, deltaY, deltaMode) {
  const lines = Math.abs(deltaY);
  if (deltaMode !== 1 || lines < 1 || !Number.isInteger(lines)) return smallest;
  return Math.min(smallest, lines);
}

/** The lowest window zoom (toolkit.zoomManager.minPercent: 30 %). */
export const MIN_FULL = 0.3;
/** Below 100 % the window's zoom goes by tenths: 90, 80 ... 30 %. */
export const FULL_STEP = 0.1;
/**
 * How far a level read back may sit from its tenth and still be it: Gecko
 * reads 0.9988 for 1 and two decimals elsewhere, and the screen keeps whole
 * device pixels (0.9 lays out as 0.906 at 125 %).
 */
export const FULL_SNAP = 0.025;

/**
 * A window zoom read back, put on its tenth when it is that tenth give or
 * take the rounding (0.9988 is 1, 0.899 is 0.9); other levels (a site's
 * 67 % from Ctrl+-) are kept, to the thousandth.
 * @param {number} zoom
 * @returns {number}
 */
export function normalFull(zoom) {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1;
  const tenth = Math.round(zoom * 10) / 10;
  return Math.abs(zoom - tenth) < FULL_SNAP
    ? tenth
    : Math.round(zoom * 1000) / 1000;
}

/**
 * The window's zoom `steps` tenths away from `zoom`: positive out (smaller),
 * negative in. Always a tenth, from MIN_FULL; never past 100 % on the way in
 * from below (the visual zoom takes over there). From a level between
 * tenths (67 %), the first step goes to the next tenth (60 % or 70 %).
 * @param {number} zoom
 * @param {number} steps
 * @returns {number}
 */
export function fullStep(zoom, steps) {
  const from = normalFull(zoom);
  if (!steps) return from;
  if (steps > 0) {
    return Math.max(MIN_FULL, (Math.ceil(from * 10 - 1e-6) - steps) / 10);
  }
  return Math.min(
    Math.max(1, from),
    (Math.floor(from * 10 + 1e-6) - steps) / 10,
  );
}

/**
 * How many notches one wheel event is, signed (positive out): a line notch
 * is `notch` lines (merged notches count each), a pixel one NOTCH_PX, a page
 * one; a touchpad's small deltas are fractions.
 * @param {number} deltaY
 * @param {number} [deltaMode]
 * @param {number} [notch]
 * @returns {number}
 */
export function wheelNotches(
  deltaY,
  deltaMode = 0,
  notch = 3,
  notchPx = NOTCH_PX,
) {
  if (deltaMode === 2) return Math.sign(deltaY);
  if (deltaMode === 1) return deltaY / (notch > 0 ? notch : 3);
  return deltaY / (notchPx >= NOTCH_PX ? notchPx : NOTCH_PX);
}

/**
 * Adds one event's notches to what a gesture has gathered: the whole
 * notches are steps, the rest waits for more. Turning the other way starts
 * afresh.
 * @param {number} sum
 * @param {number} notches
 * @returns {{ steps: number, sum: number }}
 */
export function addNotches(sum, notches) {
  const total = Math.sign(sum) === Math.sign(notches) ? sum + notches : notches;
  const steps = Math.trunc(total + Math.sign(total) * 1e-9);
  return { steps, sum: total - steps };
}

/** Pixels the pointer moves, button held, before a press becomes a pan. */
export const PAN_THRESHOLD = 4;

/**
 * Whether a press has moved far enough to pan the page rather than click.
 * @param {number} dx
 * @param {number} dy
 * @returns {boolean}
 */
export function pastPanThreshold(dx, dy) {
  return Math.hypot(dx, dy) >= PAN_THRESHOLD;
}

/**
 * Where the visual viewport goes on one axis when the pointer, button held,
 * has moved `moved` screen px since the pan began at `start` (CSS px): the
 * page follows the hand, kept within [min, max].
 * @param {number} start
 * @param {number} moved
 * @param {number} scale
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function panOffset(start, moved, scale, min, max) {
  const to = start - moved / (scale > 0 ? scale : 1);
  return Math.min(Math.max(min, max), Math.max(min, to));
}

/**
 * Where the visual viewport goes so the point of the page under the
 * pointer stays under it. pageX/pageY: the point in page coordinates;
 * screenX/screenY: the pointer within the page's box (CSS px at scale 1).
 * @param {number} pageX
 * @param {number} pageY
 * @param {number} screenX
 * @param {number} screenY
 * @param {number} scale
 * @returns {{ x: number, y: number }}
 */
export function anchoredOffset(pageX, pageY, screenX, screenY, scale) {
  return { x: pageX - screenX / scale, y: pageY - screenY / scale };
}
