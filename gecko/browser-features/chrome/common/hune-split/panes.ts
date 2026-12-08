/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import type { SplitViewLayout } from "../split-view/data/types.ts";

/**
 * What is left of a split once one tab leaves it: the other tabs in their
 * order, or nothing when a single tab would remain (a split of one is not a
 * split, so the last tab goes back to being a plain tab).
 */
export function remainingPanes<T>(tabs: readonly T[], leaving: T): T[] {
  const rest = tabs.filter((t) => t !== leaving);
  return rest.length >= 2 ? rest : [];
}

/** The three layouts of the pane tools' chooser (RC10, E2). */
export type PaneLayout = "columns" | "rows" | "grid";
export const PANE_LAYOUTS: readonly PaneLayout[] = ["columns", "rows", "grid"];

/**
 * The split view's layout for a choice: side by side, stacked, or a grid,
 * 2 x 2 with four panes and one large pane beside two with three (as a
 * third pane dropped on the page makes it). Null: no grid of two panes.
 */
export function layoutFor(
  choice: PaneLayout,
  panes: number,
): SplitViewLayout | null {
  if (choice === "columns") return "horizontal";
  if (choice === "rows") return "vertical";
  if (panes >= 4) return "grid-2x2";
  return panes === 3 ? "grid-3pane-right-main" : null;
}

/** The choice a split shows as, from its split-view-layout attribute. */
export function choiceOf(attribute: string | null): PaneLayout {
  if (!attribute || attribute === "horizontal") return "columns";
  return attribute === "vertical" ? "rows" : "grid";
}
