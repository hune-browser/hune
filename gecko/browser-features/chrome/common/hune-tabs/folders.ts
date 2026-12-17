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
 * #217: a close asked by a click on a tab's hover x (not Ctrl+W, the menu or
 * a middle click), as Firefox passes the click along.
 */
export function closedByButton(
  options: { triggeringEvent?: unknown } | undefined,
): boolean {
  const target = (options?.triggeringEvent as
    | { target?: { closest?: (s: string) => unknown } }
    | undefined)?.target;
  return !!target?.closest?.(".tab-close-button");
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
