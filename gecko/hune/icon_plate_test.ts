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
  darkIcon,
  iconLightness,
  lightIcon,
} from "../browser-features/chrome/common/hune-tabs/icons.ts";

const here = (p: string) => new URL(p, import.meta.url);
const newtab = Deno.readTextFileSync(here("./chrome/pages/newtab.js"));

/** newtab.js's own iconLightness and DARK_ICON, run as written. */
function pageRule(): {
  lightness: (d: number[]) => number | null;
  dark: number;
  isDark: (d: number[]) => boolean;
  isLight: (d: number[]) => boolean;
} {
  const start = newtab.indexOf("const DARK_ICON");
  const end = newtab.indexOf("async function markDark");
  assert(start > 0 && end > start, "newtab.js lost its icon rule");
  return new Function(
    `${
      newtab.slice(start, end)
    }; return { lightness: iconLightness, dark: DARK_ICON, isDark: darkIcon, isLight: lightIcon };`,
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
    // One grey on each side of the light threshold (0.8).
    pixels([200, 200, 200, 255]),
    pixels([210, 210, 210, 255]),
    pixels([0, 0, 0, 10]),
    [...pixels([0, 0, 0, 255], 128), ...pixels([255, 255, 255, 255], 128)],
  ];
  for (const s of samples) assertEquals(page.lightness(s), iconLightness(s));
  // #159: a dark disc with a light glyph (a quarter of it white here) and a
  // plain dark icon get the same answer on the page as on the tabs.
  const disc = [
    ...pixels([0, 0, 0, 255], 192),
    ...pixels([255, 255, 255, 255], 64),
  ];
  assertEquals(darkIcon(disc), false);
  for (const s of [...samples, disc]) {
    assertEquals(page.isDark(s), darkIcon(s));
    assertEquals(page.isLight(s), lightIcon(s));
  }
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

/** A 16 px favicon drawn by hand: a disc, and a glyph (a triangle) on it. */
function drawn(
  disc: number[] | null,
  glyph: number[] | null,
): number[] {
  const px: number[] = [];
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const inDisc = (x - 7.5) ** 2 + (y - 7.5) ** 2 <= 7.5 ** 2;
      const inGlyph = y >= 5 && y <= 10 &&
        Math.abs(x - 7.5) <= (y - 5) / 3 + 0.5;
      px.push(
        ...(inGlyph && glyph ? glyph : inDisc && disc ? disc : [0, 0, 0, 0]),
      );
    }
  }
  return px;
}

Deno.test("#159: a light glyph on a dark disc gets no plate, a dark glyph keeps it", () => {
  const black = [0, 0, 0, 255];
  const white = [255, 255, 255, 255];
  // vercel.com: a black disc, a white triangle. Dark on average (CA-01).
  const vercel = drawn(black, white);
  assert((iconLightness(vercel) ?? 1) < DARK_ICON, "dark on average");
  assertEquals(darkIcon(vercel), false, "its triangle reads on its own");
  // GitHub's cat: a dark glyph on nothing, and a black square (CA-02).
  assertEquals(darkIcon(drawn(null, black)), true);
  assertEquals(darkIcon(drawn(black, black)), true);
  // A light icon, and no icon at all, never get a plate.
  assertEquals(darkIcon(drawn(null, white)), false);
  assertEquals(darkIcon([255, 255, 255, 0]), false);
  // The new tab says the same of the same pixels.
  const page = pageRule();
  for (const s of [vercel, drawn(null, black), drawn(black, black)]) {
    assertEquals(page.isDark(s), darkIcon(s));
  }
});

Deno.test("#159: the plate is drawn without padding or margin, so the icon box stays put", () => {
  const css = (p: string) => Deno.readTextFileSync(here(p));
  const rule = (file: string, selector: string) => {
    const text = css(file).replace(/\r\n/g, "\n");
    const at = text.indexOf(selector);
    assert(at > 0, `${selector} is in ${file}`);
    return text.slice(text.indexOf("{", at), text.indexOf("}", at));
  };
  for (
    const [file, selector] of [
      [
        "./chrome/theme/folders.css",
        `.tabbrowser-tab[hune-dark-icon] .tab-icon-image {`,
      ],
      [
        "./chrome/theme/topbar.css",
        `bookmark-item[hune-dark-icon] > .toolbarbutton-icon {`,
      ],
      [
        "./chrome/theme/pages.css",
        `.sites img[hune-dark-icon] {`,
      ],
    ]
  ) {
    const body = rule(file, selector);
    assert(body.includes("box-shadow: 0 0 0 var(--icon-plate-pad"), selector);
    assert(body.includes("background-color: var(--icon-plate"), selector);
    assert(!/\b(padding|margin)/.test(body), `${selector} moves the layout`);
  }
});

Deno.test("the globe of a page with no icon is not drawn black at night", () => {
  const read = (p: string) =>
    Deno.readTextFileSync(new URL(p, import.meta.url)).replaceAll("\r\n", "\n");
  for (
    const [file, selector] of [
      ["./chrome/pages/memory.html", ".row .fav img {"],
      [
        "./chrome/theme/menus.css",
        ".hune-appmenu-page .toolbarbutton-icon {",
      ],
    ]
  ) {
    const rule = read(file).split(selector)[1]?.split("}")[0] ?? "";
    assert(rule.includes("-moz-context-properties: fill;"), file);
    assert(rule.includes("fill: currentColor;"), file);
  }
});
