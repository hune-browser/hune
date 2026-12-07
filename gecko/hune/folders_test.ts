// SPDX-License-Identifier: MPL-2.0
//
// Tab folders (v0.9 P3, docs/plans/v0.9.md CA-32): the word "group" never
// shows. Hune's folder strings say "folder" in every language, and every
// Firefox tab menu entry that says "group" is hidden by folders.css.
//
//   deno test -A hune/folders_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import { FIREFOX_GROUP_ITEMS } from "../browser-features/chrome/common/hune-tabs/menus.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const TABS = path.join(ROOT, "browser-features/chrome/common/hune-tabs");
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));

/** "Group" in the languages Hune speaks (and its forms). */
const GROUP =
  /group|groupe|grupo|gruppe|gruppo|групп|分组|群组|グループ|그룹|समूह|مجموع/i;

/** The English strings the folder feature passes to tr(). */
function folderStrings(): string[] {
  const out = new Set<string>();
  for (const e of Deno.readDirSync(TABS)) {
    if (!e.isFile || !e.name.endsWith(".ts")) continue;
    const source = Deno.readTextFileSync(path.join(TABS, e.name));
    for (const m of source.matchAll(/\btr\(\s*"([^"\\]+)"/g)) out.add(m[1]);
  }
  return [...out];
}

/** Each language's translation of `en`, read from hune-theme/locale.ts. */
function translations(en: string): Record<string, string> {
  const source = read("browser-features/chrome/common/hune-theme/locale.ts");
  const out: Record<string, string> = {};
  for (const block of source.matchAll(/^ {2}(\w+): \{([\s\S]*?)^ {2}\},?$/gm)) {
    const key = JSON.stringify(en).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`^ {4}${key}:\\s*("(?:[^"\\\\\\n]|\\\\.)*")`, "m")
      .exec(block[2]);
    if (m) out[block[1]] = JSON.parse(m[1]);
  }
  return out;
}

Deno.test("CA-32 : the folder feature says folder, never group, in every language", () => {
  const strings = folderStrings();
  assert(strings.includes("New folder"), "the folder strings are read");
  const found: string[] = [];
  for (const en of strings) {
    if (GROUP.test(en)) found.push(`en: ${en}`);
    for (const [lang, text] of Object.entries(translations(en))) {
      if (GROUP.test(text)) found.push(`${lang}: ${text}`);
    }
  }
  assertEquals(found, []);
});

Deno.test("CA-32 : every new folder string is translated in the 11 languages", () => {
  const missing: string[] = [];
  for (const en of folderStrings()) {
    const t = translations(en);
    if (Object.keys(t).length !== 11) {
      missing.push(`${en}: ${Object.keys(t).length} languages`);
    }
  }
  assertEquals(missing, []);
});

Deno.test("CA-32 : Firefox's group entries of the tab menu are hidden", () => {
  const css = read("hune/chrome/theme/folders.css");
  const rule =
    /#tabContextMenu > :is\(([^)]*)\)\s*\{\s*display: none !important;/
      .exec(css);
  assert(rule, "folders.css hides tab menu entries");
  const hidden = rule[1].split(",").map((s) => s.trim().replace(/^#/, ""));
  assertEquals(
    FIREFOX_GROUP_ITEMS.filter((id) => !hidden.includes(id)),
    [],
  );
  assert(
    read("hune/chrome/theme/hune.css").includes('@import url("folders.css");'),
    "hune.css loads folders.css",
  );
});
