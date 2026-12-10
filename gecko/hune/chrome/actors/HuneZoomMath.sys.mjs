// SPDX-License-Identifier: MPL-2.0
//
// The arithmetic of Hune's zoom on a spot (HuneZoomChild.sys.mjs), kept
// apart so it can be tested (hune/features_test.ts).

export const MIN_SCALE = 1;
export const MAX_SCALE = 8;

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
export function wheelScale(scale, deltaY, deltaMode = 0) {
  // Lines or pages: a mouse notch, a quarter whatever its size. Pixels: a
  // touchpad or smooth wheel, in proportion, a notch at most per event.
  const next = deltaMode !== 0
    ? scale * (deltaY < 0 ? 1.25 : 1 / 1.25)
    : scale * Math.exp(-Math.max(-100, Math.min(100, deltaY)) * 0.0022);
  // Close to 1: snap back, so the page is not left at 101 %.
  return next < 1.02 ? MIN_SCALE : clampScale(next);
}

/** The lowest window zoom (toolkit.zoomManager.minPercent: 30 %). */
export const MIN_FULL = 0.3;

/**
 * The window's zoom after one wheel event, the zoom below 100 % (a visual
 * zoom cannot go under 1): the same amounts as wheelScale, at any level
 * from MIN_FULL, never past 100 % on the way in (the visual zoom takes over
 * there), never Firefox's fixed steps.
 * @param {number} zoom
 * @param {number} deltaY
 * @param {number} [deltaMode]
 * @returns {number}
 */
export function wheelFullZoom(zoom, deltaY, deltaMode = 0) {
  const from = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const next = deltaMode !== 0
    ? from * (deltaY < 0 ? 1.25 : 1 / 1.25)
    : from * Math.exp(-Math.max(-100, Math.min(100, deltaY)) * 0.0022);
  if (deltaY < 0) {
    // Close to 1 on the way in: 100 %, so the page is not left at 99 %.
    return next >= 0.98 ? Math.max(1, from) : Math.round(next * 1000) / 1000;
  }
  return Math.max(MIN_FULL, Math.round(next * 1000) / 1000);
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
