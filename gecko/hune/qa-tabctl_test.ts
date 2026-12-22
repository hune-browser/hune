// SPDX-License-Identifier: MPL-2.0
import { assertEquals } from "@std/assert";
import { tabControlFaults, type TabControls } from "./qa-tabctl.ts";

const ok: TabControls = {
  expanded: true,
  front: { w: 22, h: 22, inset: 8 },
  other: { w: 22, h: 22, inset: 8 },
  hoverBg: [200, 85, 61, 0.22],
  moon: { atRest: "absolute 0px", hovered: "absolute 0px", atRowEnd: false },
};

Deno.test("tabControlFaults: one family is fine", () => {
  assertEquals(tabControlFaults(ok), []);
});

Deno.test("tabControlFaults: the old look is found", () => {
  const old: TabControls = {
    ...ok,
    front: { w: 18, h: 18, inset: 12 },
    other: { w: 18, h: 18, inset: 6 },
    hoverBg: [200, 85, 61, 1],
    moon: { atRest: "static", hovered: "static 4px", atRowEnd: true },
  };
  assertEquals(tabControlFaults(old).length, 6);
});
