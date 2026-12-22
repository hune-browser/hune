// SPDX-License-Identifier: MPL-2.0
import { assertEquals } from "@std/assert";
import {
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
    box: box(60, 580, 180, 606),
    mark: box(8, 578, 40, 610),
  },
  flashLater: false,
  wheel: { moved: 1, flash: true },
  menu: {
    first: "hune-spaces-new",
    picks: 3,
    checked: 1,
    keys: ["Ctrl+1", "Ctrl+2", "Ctrl+3"],
    picked: true,
  },
  drag: { tray: 3, accepted: true, moved: true, after: false },
};

Deno.test("spacesFaults: the new space bar passes, today's does not", () => {
  assertEquals(spacesFaults(spaces), []);
  const old: SpacesRead = {
    ...spaces,
    flash: { shown: false, text: "", box: null, mark: null },
    wheel: { moved: 1, flash: false },
    menu: {
      first: "hune-spaces-edit",
      picks: 0,
      checked: 0,
      keys: [],
      picked: false,
    },
    drag: { tray: 0, accepted: false, moved: false, after: false },
  };
  assertEquals(spacesFaults(old).length, 10);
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
