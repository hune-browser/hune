/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * A folder belongs to the space its tabs are in: it is away (not drawn)
 * when it has tabs and the space switcher hid every one of them.
 */
export function folderAway(hidden: readonly boolean[]): boolean {
  return hidden.length > 0 && hidden.every(Boolean);
}

/**
 * RC10 (D3): a close the user asked for (close button, middle click, Ctrl+W,
 * the tab menu), as Firefox marks it, not one a feature makes in code. Only
 * those keep a folder's tab, asleep, in its folder.
 */
export function closedByUser(
  options: {
    triggeringEvent?: unknown;
    metricsContext?: { isUserTriggered?: boolean };
  } | undefined,
): boolean {
  return !!(options?.triggeringEvent ||
    options?.metricsContext?.isUserTriggered);
}

/** Where an editor of `size` goes beside `anchor`, kept in the window. */
export function editorPlace(
  anchor: { left: number; right: number; top: number; width: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
  gap = 8,
): { left: number; top: number } {
  const clampTop = (top: number) =>
    Math.max(gap, Math.min(top, view.height - size.height - gap));
  if (anchor.width <= 0) {
    return {
      left: Math.round((view.width - size.width) / 2),
      top: clampTop(Math.round((view.height - size.height) / 2)),
    };
  }
  const after = anchor.right + gap;
  const left = after + size.width <= view.width - gap
    ? after
    : Math.max(gap, anchor.left - gap - size.width);
  return { left, top: clampTop(anchor.top) };
}
