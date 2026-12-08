// SPDX-License-Identifier: MPL-2.0
//
// The shortcut list of the window (v0.9 plan, P5, CA-56): docs/shortcuts.md
// is generated from it, the bookmarks bar toggle and the other usual keys
// are in it, and no combination is listed twice for different actions.
//
//   deno test -A --unstable-sloppy-imports hune/shortcuts_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { DOC, renderDoc } from "./shortcuts.ts";
import {
  knownKeyIds,
  SHORTCUT_LIST,
  UNLISTED,
} from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";

Deno.test("CA-56: docs/shortcuts.md equals the generated list", () => {
  const doc = Deno.readTextFileSync(DOC).replaceAll("\r\n", "\n");
  if (renderDoc(doc) !== doc) {
    throw new Error("run: deno run -A hune/shortcuts.ts");
  }
});

Deno.test("CA-56: the usual shortcuts are listed", () => {
  const keys = new Set(SHORTCUT_LIST.map((e) => e.keys));
  for (
    const k of [
      "Ctrl+Shift+B",
      "Ctrl+D",
      "Ctrl+J",
      "Ctrl+Shift+Delete",
      "F11",
      "Ctrl+Shift+P",
      "Ctrl+Shift+N",
      "Ctrl+Shift+O",
      "Ctrl+H",
      "Ctrl+F",
      "Ctrl+0",
    ]
  ) {
    if (!keys.has(k)) throw new Error(`${k} is not listed`);
  }
  const bar = SHORTCUT_LIST.find((e) => e.keys === "Ctrl+Shift+B");
  if (!bar?.ids.includes("viewBookmarksToolbarKb")) {
    throw new Error("Ctrl+Shift+B must run viewBookmarksToolbarKb");
  }
});

Deno.test("CA-56: a combination is listed once, and ids are not both listed and unlisted", () => {
  const seen = new Map<string, string>();
  for (const e of SHORTCUT_LIST) {
    const before = seen.get(e.keys);
    if (before && before !== e.action && !e.keys.startsWith("Ctrl+Shift+")) {
      // Firefox's own pairs (Ctrl+R and F5) have two combinations, not
      // one combination with two meanings.
      throw new Error(`${e.keys} is listed for "${before}" and "${e.action}"`);
    }
    seen.set(e.keys, e.action);
  }
  for (const e of SHORTCUT_LIST) {
    for (const id of e.ids) {
      if (id in UNLISTED) throw new Error(`${id} is listed and unlisted`);
    }
  }
  if (knownKeyIds().size < 60) throw new Error("the list lost keys");
});

Deno.test("#32: compact mode is Ctrl+B and Ctrl+Shift+S is the screenshot", () => {
  const compact = SHORTCUT_LIST.filter((e) =>
    e.ids.includes("hune-key-compact")
  );
  if (compact.length !== 1 || compact[0].keys !== "Ctrl+B") {
    throw new Error("compact mode must be listed once, on Ctrl+B");
  }
  const shot = SHORTCUT_LIST.find((e) => e.keys === "Ctrl+Shift+S");
  if (shot?.action !== "Screenshot") {
    throw new Error("Ctrl+Shift+S must be the screenshot");
  }
  const doc = Deno.readTextFileSync(DOC);
  if (/compact[^\n|]*Ctrl\+Shift\+S|Ctrl\+Shift\+S[^\n|]*compact/i.test(doc)) {
    throw new Error("docs/shortcuts.md ties compact mode to Ctrl+Shift+S");
  }
});
