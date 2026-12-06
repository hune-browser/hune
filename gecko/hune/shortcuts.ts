// SPDX-License-Identifier: MPL-2.0
//
// Writes the shortcut tables of docs/shortcuts.md from the list in
// browser-features/chrome/common/hune-theme/shortcut-list.ts.
//
//   deno run -A hune/shortcuts.ts           rewrite the block
//   deno run -A hune/shortcuts.ts --check   exit 1 when the file differs

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  SHORTCUTS_BEGIN,
  SHORTCUTS_END,
  shortcutsMarkdown,
} from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";

export const DOC = path.fromFileUrl(
  new URL("../docs/shortcuts.md", import.meta.url),
);

/** The doc with its generated block rewritten. */
export function renderDoc(doc: string): string {
  const a = doc.indexOf(SHORTCUTS_BEGIN);
  const b = doc.indexOf(SHORTCUTS_END);
  if (a < 0 || b < a) throw new Error("docs/shortcuts.md has no markers");
  return doc.slice(0, a + SHORTCUTS_BEGIN.length) + "\n\n" +
    shortcutsMarkdown() + doc.slice(b);
}

if (import.meta.main) {
  const doc = Deno.readTextFileSync(DOC).replaceAll("\r\n", "\n");
  const next = renderDoc(doc);
  if (Deno.args.includes("--check")) {
    Deno.exit(next === doc ? 0 : 1);
  }
  Deno.writeTextFileSync(DOC, next);
}
