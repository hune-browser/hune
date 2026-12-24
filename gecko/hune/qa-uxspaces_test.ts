// SPDX-License-Identifier: MPL-2.0
import { assertEquals } from "@std/assert";
import {
  MENU_ORDER,
  peekFaults,
  type PeekRead,
  spacesFaults,
  type SpacesRead,
} from "./qa-uxspaces.ts";

const box = (l: number, t: number, r: number, b: number) => ({ l, t, r, b });

const spaces: SpacesRead = {
  expanded: false,
  flash: {
    shown: true,
    text: "Work · 2 of 3 · Ctrl+2",
    box: box(60, 846, 180, 872),
    card: box(48, 44, 1432, 884),
  },
  flashLater: false,
  wheel: { moved: 1, flash: true },
  menu: {
    first: "hune-spaces-new",
    order: MENU_ORDER,
    picks: 3,
    checked: 1,
    keys: ["Ctrl+1", "Ctrl+2", "Ctrl+3"],
    picked: true,
    erased: 0,
    tips: [],
  },
  stack: false,
};

Deno.test("spacesFaults: the new space bar passes, today's does not", () => {
  assertEquals(spacesFaults(spaces), []);
  const old: SpacesRead = {
    ...spaces,
    flash: { shown: false, text: "", box: null, card: null },
    wheel: { moved: 1, flash: false },
    menu: {
      first: "hune-spaces-edit",
      order: ["hune-spaces-edit", "-", "item"],
      picks: 0,
      checked: 0,
      keys: [],
      picked: false,
      erased: 3,
      tips: ["Personal"],
    },
    stack: true,
  };
  assertEquals(spacesFaults(old).length, 11);
  // The first draft of #312: the name beside the mark, in the column.
  const beside = spacesFaults({
    ...spaces,
    flash: { ...spaces.flash, box: box(45, 860, 182, 888) },
  });
  assertEquals(beside, [
    "the name is not at the page card's bottom left, on the page",
  ]);
});

Deno.test("#371: no sheet replaces the text of a menu label", () => {
  // Firefox draws a label's value in its ::before (xul.css): a rule that
  // sets the content there erases the text.
  const theme = new URL("./chrome/theme/", import.meta.url);
  for (const e of Deno.readDirSync(theme)) {
    if (!e.name.endsWith(".css")) continue;
    const css = Deno.readTextFileSync(new URL(e.name, theme));
    assertEquals(css.match(/\.menu-(text|accel)::before/g), null, e.name);
  }
});

const peek: PeekRead = {
  peeked: true,
  outsideMenuKeeps: false,
  insideMenuKeeps: true,
  escape: true,
  tabClick: true,
  pageClick: true,
  focusIn: true,
  focusOut: true,
};

Deno.test("peekFaults: the new peek passes, today's does not", () => {
  assertEquals(peekFaults(peek), []);
  const old: PeekRead = {
    ...peek,
    outsideMenuKeeps: true,
    escape: false,
    tabClick: false,
    pageClick: false,
    focusIn: false,
    focusOut: false,
  };
  assertEquals(peekFaults(old).length, 6);
});
