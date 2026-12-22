// SPDX-License-Identifier: MPL-2.0
import { assert, assertEquals } from "@std/assert";
import {
  contrast,
  contrastFaults,
  type ContrastRead,
  iconsFaults,
  type IconsRead,
  parseColor,
  targetFaults,
} from "./qa-uxside.ts";
import { unreadBadge } from "../browser-features/chrome/common/hune-tabs/unread.ts";

Deno.test("unreadBadge: a leading count only", () => {
  assertEquals(unreadBadge("(3) Inbox"), "3");
  assertEquals(unreadBadge("(12) Chat"), "9+");
  assertEquals(unreadBadge("(0) Inbox"), null);
  assertEquals(unreadBadge("(2026) Photos"), null);
  assertEquals(unreadBadge("Inbox (3)"), null);
  assertEquals(unreadBadge("(3)Inbox"), null);
});

Deno.test("parseColor and contrast", () => {
  assertEquals(parseColor("rgb(106, 91, 75)"), [106, 91, 75, 1]);
  assertEquals(parseColor("rgba(0, 0, 0, 0)"), [0, 0, 0, 0]);
  assertEquals(parseColor("color(srgb 1 0.5 0 / 0.5)"), [255, 127.5, 0, 0.5]);
  assertEquals(Math.round(contrast([0, 0, 0], [255, 255, 255])), 21);
  // The day's muted text on the plain sand frame.
  assert(contrast([106, 91, 75], [241, 228, 209]) > 4.5);
  assert(contrast([122, 106, 88], [241, 228, 209]) < 4.5);
});

const box = (l: number, t: number, r: number, b: number) => ({ l, t, r, b });

const icons: IconsRead = {
  expanded: false,
  unread: { content: '"3"', right: "-6px", bottom: "-6px" },
  unreadFront: "none",
  keptUnread: { content: '"2"', dot: false },
  folded: {
    shown: true,
    text: "4",
    box: box(28, 28, 42, 42),
    tile: box(12, 12, 44, 44),
    column: box(8, 0, 56, 600),
  },
  openCount: false,
  chipHit: true,
  neverSleep: "linear-gradient(rgb(184, 86, 31), rgb(184, 86, 31))",
  // Ochre mixed with ink, on the ochre-tinted frame.
  mark: {
    color: "rgb(153, 112, 38)",
    frame: "rgb(244, 234, 213)",
    tinted: "ochre",
  },
  asleepLabel: 0.8,
};

Deno.test("iconsFaults: the new column passes, today's does not", () => {
  assertEquals(iconsFaults(icons), []);
  const old: IconsRead = {
    ...icons,
    unread: { content: "none", right: "auto", bottom: "auto" },
    keptUnread: { content: "none", dot: true },
    folded: { ...icons.folded, shown: false, text: "4" },
    chipHit: false,
    neverSleep: "linear-gradient(rgb(224, 118, 58), rgb(224, 118, 58))",
    mark: { ...icons.mark, color: "rgb(200, 150, 44)" },
    asleepLabel: 0.62,
  };
  assertEquals(iconsFaults(old).length, 8);
});

const ok: ContrastRead = {
  muted: "rgb(106, 91, 75)",
  ring: "rgb(184, 86, 31)",
  ctrlTab: {
    ring: "rgb(184, 86, 31)",
    tile: "rgb(214, 205, 196)",
    panel: "rgb(255, 250, 243)",
    weight: 700,
  },
  folder: {
    rest: "linear-gradient(a)",
    hover: "linear-gradient(b)",
    hoverColor: "rgba(0, 0, 0, 0)",
  },
  newTab: { rest: "0", hover: "1", content: '"Ctrl+T"', moved: false },
};

Deno.test("contrastFaults: the new colours pass, today's do not", () => {
  assertEquals(contrastFaults(ok), []);
  const old: ContrastRead = {
    muted: "rgb(122, 106, 88)",
    ring: "rgb(224, 118, 58)",
    ctrlTab: {
      ...ok.ctrlTab,
      ring: "rgb(224, 118, 58)",
      tile: "rgb(230, 225, 218)",
      weight: 500,
    },
    folder: { rest: "x", hover: "x", hoverColor: "rgba(43, 33, 24, 0.045)" },
    newTab: { rest: "1", hover: "1", content: "none", moved: false },
  };
  assertEquals(contrastFaults(old).length, 8);
});

Deno.test("targetFaults: a small button outside the budget is named once", () => {
  const t = { key: "button.x", w: 13, h: 13, where: "icons only" };
  assertEquals(targetFaults([t, t]).length, 1);
});
