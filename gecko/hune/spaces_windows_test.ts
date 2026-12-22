// SPDX-License-Identifier: MPL-2.0
//
// Spaces across windows (#303): which closed windows the window in front
// takes in, and the state that adds their tabs to it. The browser side is
// the spaces-windows QA check (hune/qa-spaces.ts).
//   deno test -A --unstable-sloppy-imports hune/spaces_windows_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assertEquals } from "@std/assert";
import {
  type ClosedWindow,
  stateToAdd,
  windowsToTake,
} from "../browser-features/chrome/common/hune-spaces/windows.ts";

const tab = (space?: string, hidden = false) => ({
  entries: [{ url: "https://a.example/" }],
  index: 1,
  hidden,
  ...(space ? { floorpWorkspaceId: space } : {}),
});

Deno.test("spaces windows: only normal windows closed since this window watches", () => {
  const closed: ClosedWindow[] = [
    { closedId: 1, closedAt: 200, tabs: [tab("w")] },
    { closedId: 2, closedAt: 50, tabs: [tab("w")] },
    { closedId: 3, closedAt: 300, isPopup: true, tabs: [tab()] },
    { closedId: 4, closedAt: 300, isPrivate: true, tabs: [tab()] },
    { closedId: 5, closedAt: 300, isTaskbarTab: true, tabs: [tab()] },
    { closedId: 6, closedAt: 300, tabs: [] },
    { closedId: 7, closedAt: 100, tabs: [tab("p")] },
  ];
  assertEquals(windowsToTake(closed, 100).map((w) => w.closedId), [1, 7]);
});

Deno.test("spaces windows: tabs shown in the space in front, hidden in the others", () => {
  const win: ClosedWindow = {
    closedId: 1,
    closedAt: 1,
    tabs: [tab("work"), tab("personal", true), tab(undefined, true)],
    groups: [{ id: "g" }],
  };
  const state = stateToAdd(win, "personal");
  assertEquals(state.windows.length, 1);
  const [w] = state.windows;
  assertEquals(w.tabs.map((t) => t.hidden), [true, false, true]);
  assertEquals(w.tabs[0].floorpWorkspaceId, "work", "the space is kept");
  assertEquals(w.groups, [{ id: "g" }]);
  assertEquals(w.splitViews, []);
  assertEquals(Object.keys(w).sort(), ["groups", "splitViews", "tabs"]);
});

Deno.test("spaces windows: with spaces off every space tab is shown", () => {
  const win: ClosedWindow = {
    closedId: 1,
    closedAt: 1,
    tabs: [tab("work", true), tab("personal")],
  };
  assertEquals(
    stateToAdd(win, null).windows[0].tabs.map((t) => t.hidden),
    [false, false],
  );
});
