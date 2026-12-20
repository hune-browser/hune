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
import { bandFaults, folderFaults } from "./qa-geometry.ts";
import { selectedFaults } from "./qa-rc10d.ts";
import { listMoved } from "./qa-rc10spaces.ts";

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

const box = (l: number, r: number, t = 0, b = 32) => ({ l, r, t, b });
const row = (
  pillL: number,
  bg = "rgba(0, 0, 0, 0)",
  guide = "none",
) => ({
  ...box(0, 200),
  radii: [0, 0, 0, 0],
  pill: box(pillL, 200),
  selected: false,
  bg,
  guide,
});

Deno.test("RC11 C1: an open folder is a header and its tabs a light step in, no plate, no guide", () => {
  const css = read("hune/chrome/theme/folders.css");
  for (
    const gone of [
      "--hune-folder-wash",
      "--hune-folder-guide",
      "--hune-io-wash",
      // RC13 (B2): the selected pill is no longer tinted in the folder.
      "--hune-folder-selected",
    ]
  ) {
    assert(!css.includes(gone), `${gone} is gone`);
  }
  assert(!/\.tab-stack::after \{\s*content: ""/.test(css), "no guide");

  const head = { ...box(0, 200), radii: [0, 0, 0, 0], bg: "rgba(0, 0, 0, 0)" };
  const good = {
    control: 12,
    head,
    tile: box(0, 200),
    tabs: [row(12), row(12)],
  };
  assertEquals(folderFaults(good), []);
  // RC10's look: a washed box, rows a step in from both sides, a guide.
  const old = {
    ...good,
    head: { ...head, bg: "rgba(224, 118, 58, 0.09)" },
    tabs: [row(6, "rgba(224, 118, 58, 0.09)", '""')],
  };
  assertEquals(folderFaults(old).length, 3);
});

Deno.test("RC13 B2: the selected tab in a folder is the normal pill with a mark in the folder's colour", () => {
  const pink = 313;
  const normal = [200, 200, 204];
  const wash = [236, 214, 232];
  const mark = [180, 90, 160];
  assertEquals(
    selectedFaults({ selected: normal, normal, mark, wash }, pink),
    [],
  );
  // RC12's look: the pill a pink plate on the pink row, no mark.
  assertEquals(
    selectedFaults(
      { selected: [222, 186, 214], normal, mark: [222, 186, 214], wash },
      pink,
    ).length,
    2,
  );
  assertEquals(
    selectedFaults({ selected: normal, normal, mark: normal, wash }, pink)
      .length,
    1,
  );
});

Deno.test("RC13 B3: icons only, an open folder's colour runs on under its tabs as a band", () => {
  const tile = { l: 8, r: 40, t: 4, b: 36 };
  const head = {
    l: 4,
    r: 44,
    t: 0,
    b: 40,
    radii: [12, 12, 0, 0],
    bg: "rgba(224, 118, 58, 0.11)",
  };
  const tab = (t: number) => ({
    ...row(8),
    l: 8,
    r: 40,
    t,
    b: t + 40,
    pill: { l: 8, r: 40, t: t + 4, b: t + 36 },
  });
  const band = { band: [236, 222, 210], out: [246, 240, 232] };
  const good = {
    control: 12,
    head,
    tile,
    tabs: [tab(40), tab(80)],
    beside: [band, band, band],
  };
  assertEquals(bandFaults(good), []);
  // RC11's look: no band under the tile or beside the pills.
  const flat = { band: [246, 240, 232], out: [246, 240, 232] };
  assertEquals(
    bandFaults({
      ...good,
      head: { ...head, bg: "rgba(0, 0, 0, 0)" },
      beside: [flat, flat, flat],
    }).length,
    2,
  );
  // A gap between two rows breaks the band.
  assertEquals(bandFaults({ ...good, tabs: [tab(40), tab(90)] }).length, 1);
  const css = read("hune/chrome/theme/folders.css");
  assert(
    /--hune-folder-band: color-mix\(in oklab, var\(--hune-folder-ink\) \d+%/
      .test(css),
    "a low tint",
  );
});

Deno.test("RC13 B5: a space switch moves nothing in the tab list", () => {
  const css = read("hune/chrome/theme/space-theme.css") +
    read("hune/chrome/theme/misc.css");
  assert(!/hune-space-switching|hune-space-slide/.test(css), "no slide CSS");
  const index = read("browser-features/chrome/common/hune-spaces/index.ts");
  assert(
    !/hune-space-switching|\.animate\(/.test(index),
    "no slide driven from hune-spaces",
  );
  assert(listMoved([{ t: 20, x: 10 }]));
  assert(listMoved([{ t: 20, x: 0, o: 0.4 }]));
  assert(!listMoved([{ t: 16, x: 0, o: 1 }, { t: 33, x: 0.4 }]));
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

Deno.test("#250: icons only, the tab in front has the corner close chip, no x over its favicon", () => {
  const css = read("hune/chrome/theme/folders.css");
  const closeRules = css.split("}").filter((r) =>
    r.includes(".tab-close-button") && r.includes("[selected]") &&
    r.includes(":not(tab-group > .tabbrowser-tab)")
  );
  assertEquals(closeRules, [], "no special close rule for the front tab");
  assert(
    !read("browser-features/chrome/common/hune-tabs/index.ts").includes(
      "tab.selected && tab.parentElement",
    ),
    "the click guard has no exemption for the front tab",
  );
  assert(
    !/\[selected\][^{]*\.tab-icon-stack > :is\(\.tab-icon-image/.test(css),
    "the front tab's favicon is never faded for the close button",
  );
});
