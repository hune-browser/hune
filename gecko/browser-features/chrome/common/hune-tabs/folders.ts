/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** What the folder rule reads of a tab, in the tab strip's order. */
export interface StripTab {
  pinned: boolean;
  hidden: boolean;
  /** The folder (tab group) id, or null for a loose tab. */
  group: string | null;
}

/**
 * The sidebar lists folders above loose tabs (redesign T2). For a new
 * folder: the index of the first visible loose tab it should move before,
 * or -1 when it already sits above every loose tab (or there is none).
 */
export function folderTarget(tabs: StripTab[], folder: string): number {
  const visible = tabs
    .map((t, i) => ({ ...t, i }))
    .filter((t) => !t.pinned && !t.hidden);
  const firstLoose = visible.find((t) => t.group === null);
  const firstOwn = visible.find((t) => t.group === folder);
  if (!firstLoose || !firstOwn || firstOwn.i < firstLoose.i) return -1;
  return firstLoose.i;
}

/**
 * A folder belongs to the space its tabs are in: it is away (not drawn)
 * when it has tabs and the space switcher hid every one of them.
 */
export function folderAway(hidden: readonly boolean[]): boolean {
  return hidden.length > 0 && hidden.every(Boolean);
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
