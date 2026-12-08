// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import { choiceOf, layoutFor, remainingPanes } from "../panes.ts";
import {
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

function testRemainingPanes(): void {
  assertEquals(
    remainingPanes(["a", "b", "c", "d"], "b").join(),
    "a,c,d",
    "4 to 3",
  );
  assertEquals(remainingPanes(["a", "b", "c"], "c").join(), "a,b", "3 to 2");
  assertEquals(remainingPanes(["a", "b"], "a").length, 0, "2 to none");
  assertEquals(remainingPanes(["a", "b"], "z").join(), "a,b", "not in split");
}

function testLayouts(): void {
  assertEquals(layoutFor("columns", 2), "horizontal", "columns");
  assertEquals(layoutFor("rows", 3), "vertical", "rows");
  assertEquals(layoutFor("grid", 4), "grid-2x2", "grid of four");
  assertEquals(layoutFor("grid", 3), "grid-3pane-right-main", "grid of three");
  assertEquals(layoutFor("grid", 2), null, "no grid of two");
  assertEquals(choiceOf(null), "columns", "no attribute: side by side");
  assertEquals(choiceOf("vertical"), "rows", "stacked");
  assertEquals(choiceOf("grid-3pane-left-main"), "grid", "any grid");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "remaining panes", fn: testRemainingPanes },
    { name: "RC10 E2 : the layout chooser", fn: testLayouts },
  ];
  await runTests("huneSplit.test.ts", tests);
}
