// SPDX-License-Identifier: MPL-2.0
//
// After a session restore, split view selects each pane's tab in turn so it
// loads, then gives the selection back.
//
//   deno test -A --no-check --unstable-sloppy-imports hune/split_select_test.ts

import { assertEquals } from "@std/assert";
import { scheduleSequentialSplitTabSelectionForLoad } from "../browser-features/chrome/common/split-view/patches/activate-split-pane-browsers.ts";

Deno.test("split view: a cycle stopped by a hidden window gives the selected tab back", async () => {
  const win = { document: { hidden: false } };
  const tab = (id: string) => ({ linkedPanel: id, documentGlobal: win });
  const saved = tab("c");
  const tabs = [tab("a"), tab("b"), saved];
  const selected: string[] = [];
  let current = saved;
  const gb = {
    tabs,
    tabpanels: { splitViewPanels: ["a", "b"] },
    get selectedTab() {
      return current;
    },
    set selectedTab(t) {
      current = t;
      selected.push(t.linkedPanel);
      // The window is minimised right after the first pane was selected.
      win.document.hidden = true;
    },
  };
  Object.assign(globalThis, {
    gBrowser: gb,
    document: { getElementById: () => ({ hasAttribute: () => true }) },
  });
  try {
    scheduleSequentialSplitTabSelectionForLoad(
      { debug() {} } as unknown as ConsoleInstance,
      1,
    );
    await new Promise((r) => setTimeout(r, 100));
    assertEquals(selected, ["a", "c"]);
  } finally {
    delete (globalThis as Record<string, unknown>).gBrowser;
    delete (globalThis as Record<string, unknown>).document;
  }
});
