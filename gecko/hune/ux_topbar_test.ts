// SPDX-License-Identifier: MPL-2.0
//
// UX round of 2026-12-22 (design review, items 02-1, 02-3, 02-5, 02-6, 07-2
// to 07-5): the sizes round the page, the address at rest, the list of the
// launcher and the bookmarks-bar setting, read from the source. The pixels
// are measured on CI by the qa-chrome checks.
//
//   deno test -A --unstable-sloppy-imports hune/ux_topbar_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const read = (p: string) => Deno.readTextFileSync(path.join(ROOT, p));
const THEME = "hune/chrome/theme/";

Deno.test("07-4, 07-5: top bar 36 px, gaps 6 px, card 2 px under the bar", () => {
  const frame = read(THEME + "frame.css");
  assert(frame.includes("--hune-bar: 36px;"));
  assert(frame.includes("--hune-gap: 6px;"));
  assert(frame.includes("--hune-card-top: 2px;"));
});

// 1.0.5: 2 px came back under the pills, the page was too close (hand test of 1.0.4).
Deno.test("07-3: the bookmarks row is its 26 px pills and 2 px under them", () => {
  const css = read(THEME + "topbar.css");
  assert(css.includes("--hune-bookmarks-height: 28px;"));
  assert(css.includes("padding: 0 12px 2px !important;"));
  assert(!css.includes("padding: 0 12px 4px !important;"));
});

Deno.test("02-1, 02-6: the address at rest is drawn in every layout, http written in red", () => {
  const css = read(THEME + "topbar.css");
  assert(!/hune-urlbar-position="sidebar"\]\[hune-urlbar-domain\]/.test(css));
  assert(css.includes(".hune-urlbar-path {"));
  assert(/#hune-urlbar-domain > \.hune-urlbar-scheme,/.test(css));
  assert(css.includes("var(--danger)"));
});

Deno.test("02-3: the list has a light hover and a stronger, lined selection", () => {
  const css = read(THEME + "menus.css");
  assert(
    /\.urlbarView-row:hover:not\(\[selected\]\) > \.urlbarView-row-inner/.test(
      css,
    ),
  );
  assert(css.includes("box-shadow: inset 3px 0 0 var(--hune-dusk)"));
});

Deno.test("02-5: the launcher's keys line shows only with the launcher open, in 12 languages", () => {
  const css = read(THEME + "misc.css");
  assert(
    css.includes(
      ":root[hune-theme][hune-launcher] #urlbar[open] #hune-launcher-hint",
    ),
  );
  const locale = read("browser-features/chrome/common/hune-theme/locale.ts");
  assertEquals(
    locale.split('"↑ ↓ choose · Enter open · Esc close"').length - 1,
    11,
  );
  assert(
    read("browser-features/chrome/common/hune-launcher/index.ts").includes(
      'tr("↑ ↓ choose · Enter open · Esc close")',
    ),
  );
});

Deno.test("07-2: Settings offers the bookmarks bar as hidden (default), always or only on a new tab, in 12 languages", () => {
  const settings = read("hune/chrome/pages/settings.js");
  assert(settings.includes('pref: "browser.toolbars.bookmarks.visibility"'));
  assert(settings.includes('["newtab", "Only on a new tab"]'));
  assert(
    read("hune/prefs/sidebar.js").includes(
      'pref("browser.toolbars.bookmarks.visibility", "never");',
    ),
  );
  const dir = path.join(ROOT, "hune/chrome/pages/locales");
  let n = 0;
  for (const f of Deno.readDirSync(dir)) {
    const text = Deno.readTextFileSync(path.join(dir, f.name));
    for (
      const key of [
        "Always shown",
        "Only on a new tab",
        "The row of bookmarks under the address bar.",
      ]
    ) {
      assert(text.includes(`"${key}":`), `${f.name} has "${key}"`);
    }
    n++;
  }
  assertEquals(n, 11);
});
