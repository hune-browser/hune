// SPDX-License-Identifier: MPL-2.0
//
// RC10 (E4): one rule for favicons at night. The new tab's shortcuts
// (hune/chrome/pages/newtab.js, a plain script) repeat the tabs' formula and
// threshold (hune-tabs/icons.ts, also used by the bookmarks bar): they must
// say the same for the same icon, and every surface lays its plate only under
// a dark icon.
//
//   deno test -A --unstable-sloppy-imports hune/icon_plate_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assert, assertEquals } from "@std/assert";
import {
  DARK_ICON,
  iconLightness,
} from "../browser-features/chrome/common/hune-tabs/icons.ts";

const here = (p: string) => new URL(p, import.meta.url);
const newtab = Deno.readTextFileSync(here("./chrome/pages/newtab.js"));

/** newtab.js's own iconLightness and DARK_ICON, run as written. */
function pageRule(): {
  lightness: (d: number[]) => number | null;
  dark: number;
} {
  const start = newtab.indexOf("const DARK_ICON");
  const end = newtab.indexOf("async function markDark");
  assert(start > 0 && end > start, "newtab.js lost its icon rule");
  return new Function(
    `${
      newtab.slice(start, end)
    }; return { lightness: iconLightness, dark: DARK_ICON };`,
  )();
}

function pixels(rgba: [number, number, number, number], n = 256): number[] {
  return Array.from({ length: n }, () => rgba).flat();
}

Deno.test("E4: the new tab reads an icon as the tabs and the bookmarks do", () => {
  const page = pageRule();
  assertEquals(page.dark, DARK_ICON);
  const samples = [
    pixels([0, 0, 0, 255]),
    pixels([255, 255, 255, 255]),
    pixels([24, 23, 21, 255]),
    pixels([200, 30, 30, 255]),
    pixels([0, 0, 0, 10]),
    [...pixels([0, 0, 0, 255], 128), ...pixels([255, 255, 255, 255], 128)],
  ];
  for (const s of samples) assertEquals(page.lightness(s), iconLightness(s));
});

Deno.test("E4: the plate goes under dark icons only, on every surface", () => {
  const css = (p: string) => Deno.readTextFileSync(here(p));
  const pages = css("./chrome/theme/pages.css");
  assert(
    pages.includes(`:root[hune-theme="night"] .sites img[hune-dark-icon]`),
  );
  assert(!/\[hune-theme="night"\] \.sites img \{/.test(pages));
  assert(
    css("./chrome/theme/topbar.css").includes(
      `bookmark-item[hune-dark-icon] > .toolbarbutton-icon`,
    ),
  );
  assert(
    css("./chrome/theme/folders.css").includes(
      `.tabbrowser-tab[hune-dark-icon] .tab-icon-image`,
    ),
  );
});
