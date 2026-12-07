// SPDX-License-Identifier: MPL-2.0
//
// Layout and system after the RC5 test (RC6, agent L, docs/prd-rc6.md):
// the logic and the stylesheet promises that need no running window. The
// behaviour itself is proved by hune/qa-rc6layout.ts on CI.
//
//   deno test -A --unstable-sloppy-imports hune/layout_rc6_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  collapseFromResize,
  nextCompactStep,
  shouldExpandAgain,
  sitesScheme,
} from "../browser-features/chrome/common/hune-theme/controller.ts";
import {
  CONTENT_THEME_PREF,
  defaultWindowSize,
  FIRST_PAINT_DAY,
  FIRST_PAINT_NIGHT,
  firstPaintCss,
  MIN_DEFAULT_WIDTH,
  seedWindowSize,
  syncChromeScheme,
  TOOLBAR_THEME_PREF,
} from "../browser-features/chrome/common/hune-theme/early.ts";
import { isResponsiveNotice } from "../browser-features/chrome/common/hune-theme/devtools.ts";
import { holdsPointer } from "../browser-features/chrome/common/hune-theme/popups.ts";
import {
  indicatorLabel,
  zoomLabel,
} from "../browser-features/chrome/common/hune-zoom/types.ts";
import { MENU_ORDER } from "../browser-features/chrome/common/hune-theme/appmenu.ts";
import {
  AUTO_INTERVAL_MS,
  autoRunDue,
} from "./chrome/modules/HuneFaviconsCore.mjs";
import { shouldMinify } from "./minify.ts";
import { contrast } from "./qa-rc6layout.ts";

const css = (f: string) =>
  Deno.readTextFileSync(new URL(`./chrome/theme/${f}`, import.meta.url))
    .replaceAll("\r\n", "\n");

Deno.test("B14: Ctrl+B walks shown, sidebar hidden, both hidden, shown", () => {
  let state = { enabled: false, mode: "full" as string };
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    state = nextCompactStep(state.enabled, state.mode);
    seen.push(state.enabled ? state.mode : "off");
  }
  assertEquals(seen, ["left", "full", "off", "left", "full", "off"]);
  // A top-only mode set from the menu goes back to shown.
  assertEquals(nextCompactStep(true, "top"), { enabled: false, mode: "full" });
});

Deno.test("B14: the peeking sidebar keeps the rows where they are", () => {
  const compact = css("compact.css");
  assert(compact.includes("--hune-peek-inset"), "peek inset used");
  assert(
    /#sidebar-container :is\(sidebar-main, #hune-sidebar-head\) \{\n {2}padding-inline: var\(--hune-peek-inset\) !important;/
      .test(compact),
    "the peek card pads half a gap each side",
  );
  assert(css("tokens.css").includes("--hune-peek-inset: 4px;"));
});

Deno.test("B15: a collapse from a resize is undone once the window grows", () => {
  assert(collapseFromResize(1000, 1500), "0.5 s after a resize");
  assert(!collapseFromResize(1000, 3000), "2 s after: the user's");
  assert(!collapseFromResize(0, 3000), "no resize at all");
  assert(!shouldExpandAgain(null, 2000), "the user's collapse stays");
  assert(!shouldExpandAgain(900, 920), "not yet wider");
  assert(shouldExpandAgain(900, 960), "clearly wider");
});

Deno.test("C1: the compact top bar is a rounded card, half a gap in", () => {
  const compact = css("compact.css");
  const rule = compact.match(
    /:not\(\[hune-compact-mode="left"\]\) #navigator-toolbox \{[^}]*\}/g,
  )?.join("\n") ?? "";
  assert(rule.includes("border-radius: var(--hune-r-tile)"), rule);
  assert(rule.includes("margin-inline: var(--hune-peek-inset)"), rule);
});

Deno.test("C2, C3: the sidebar's address field is a tab row", () => {
  const top = css("topbar.css");
  assert(top.includes(":root[hune-theme][hune-sidebar-rises]"), "rises");
  assert(
    /#hune-sidebar-urlbar #urlbar:not\(\[breakout-extend\]\) \{\n {2}height: var\(--h-md\)/
      .test(top),
    "a tab row's height",
  );
  assert(
    /\[hune-urlbar-position="sidebar"\] #hune-sidebar-head \{[^}]*padding-inline: 8px 0 !important;/
      .test(top),
    "the rows' inline edges",
  );
  const src = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/topbar.ts",
      import.meta.url,
    ),
  );
  assert(src.includes("root.toggleAttribute(RISES_ATTR, marksH > 0)"));
});

Deno.test("C4: the first window is 1080 px wide or more, centred", () => {
  const laptop = defaultWindowSize({ x: 0, y: 0, width: 1152, height: 700 });
  assertEquals(laptop.width, 1080);
  assertEquals(laptop.screenX, 36);
  assertEquals(laptop.maximized, false);
  const big = defaultWindowSize({ x: 0, y: 0, width: 2560, height: 1400 });
  assertEquals(big.width, 1280);
  assertEquals(big.height, 1040);
  const small = defaultWindowSize({ x: 0, y: 0, width: 1000, height: 700 });
  assertEquals(small.width, 1000);
  assert(small.maximized);
  assert(MIN_DEFAULT_WIDTH >= 1080);
});

Deno.test("C4: only a profile with no saved size is seeded", () => {
  const values = new Map<string, string>();
  const store = {
    hasValue: (_d: string, _i: string, a: string) => values.has(a),
    setValue: (_d: string, _i: string, a: string, v: string) => {
      values.set(a, v);
    },
  };
  const avail = { x: 0, y: 0, width: 1366, height: 728 };
  const first = seedWindowSize(store, avail);
  assert(first && first.width >= 1080);
  assertEquals(values.get("width"), String(first!.width));
  values.set("width", "900");
  assertEquals(seedWindowSize(store, avail), null, "the user's size stays");
  assertEquals(values.get("width"), "900");
  assertEquals(seedWindowSize({ ...store, hasValue: () => false }, null), null);
});

Deno.test("C5: the sidebar never shrinks, the card does", () => {
  const frame = css("frame.css");
  assert(/#sidebar-container \{\n {2}flex-shrink: 0 !important;/.test(frame));
  assert(/#tabbrowser-tabbox \{\n {2}min-width: 0 !important;/.test(frame));
});

Deno.test("D1: dark icons sit on a light plate at night on the new tab", () => {
  const pages = css("pages.css");
  assert(pages.includes(':root[hune-theme="night"] .sites img'));
  assert(css("tokens.css").includes("--icon-plate: #F5ECDF;"));
  const ratio = contrast([0xF5, 0xEC, 0xDF], [0, 0, 0]);
  assert(ratio >= 4.5, `plate contrast ${ratio}`);
});

Deno.test("D2: the background icon pass runs once a day, only when on", () => {
  const now = 10 * AUTO_INTERVAL_MS;
  assert(autoRunDue(true, 0, now), "never ran");
  assert(!autoRunDue(false, 0, now), "off");
  assert(!autoRunDue(true, now - 1000, now), "ran a second ago");
  assert(autoRunDue(true, now - AUTO_INTERVAL_MS, now), "a day ago");
  assert(autoRunDue(true, now + 5000, now), "clock put back");
  const prefs = Deno.readTextFileSync(
    new URL("./prefs/hune.js", import.meta.url),
  );
  assert(prefs.includes('pref("hune.favicons.auto", true);'));
});

Deno.test("E1: Ctrl+wheel pinches, the field shows the level, no menu row", () => {
  assertEquals(indicatorLabel(1, 1), null, "nothing at 100 %");
  assertEquals(indicatorLabel(1.0004, 1), null, "rounding noise");
  assertEquals(indicatorLabel(2, 1), "200 %");
  assertEquals(indicatorLabel(1, 1.1), "110 %");
  assertEquals(indicatorLabel(Number.NaN, 0), null);
  assertEquals(zoomLabel(1.5), "150 %");
  assert(!MENU_ORDER.includes("appMenu-zoom-controls"), "no zoom row");
  const child = Deno.readTextFileSync(
    new URL("./chrome/actors/HuneZoomChild.sys.mjs", import.meta.url),
  );
  assert(
    child.includes("if (!e.ctrlKey || e.shiftKey || e.metaKey) return;"),
    "Ctrl+wheel, Alt or not",
  );
  assert(!css("menus.css").includes("#appMenu-zoom-controls, #appMenu-find"));
});

Deno.test("E3: responsive mode's notices are its own", () => {
  assert(isResponsiveNotice("devtools-responsive"));
  assert(!isResponsiveNotice("addon-install-blocked"));
  assert(!isResponsiveNotice(null));
  assert(
    /\.browserContainer > \.notificationbox-stack \{\n {2}flex: none !important;/
      .test(css("frame.css")),
  );
});

Deno.test("F1: Floorp's and Hune's folders are stored without comments", () => {
  assert(shouldMinify("noraneko/content/assets/js/index18.js"));
  assert(shouldMinify("hune/modules/HuneFavicons.sys.mjs"));
  assert(!shouldMinify("distribution/foo.js"));
});

Deno.test("O5: menus and panels mark the window, tooltips do not", () => {
  assert(holdsPointer({ localName: "menupopup" }));
  assert(holdsPointer({ localName: "panel" }));
  assert(!holdsPointer({ localName: "tooltip" }));
  assert(!holdsPointer(null));
  const tokens = css("tokens.css");
  const z = (n: string) =>
    Number(tokens.match(new RegExp(`--z-${n}: (\\d+)`))?.[1]);
  assert(z("toast") > z("overlay") && z("overlay") > z("tip"), "toast on top");
  assert(css("overlays.css").includes("[hune-popup-open]"));
});

Deno.test("O6: the first frame paints the mode's colour, private windows night", () => {
  const day = firstPaintCss("day");
  assert(
    day.startsWith(`:root[windowtype="navigator:browser"]:not([hune-theme])`),
  );
  assert(
    !day.includes("prefers-color-scheme"),
    "a fixed mode ignores the system",
  );
  assert(day.includes(FIRST_PAINT_DAY));
  assert(
    day.includes(`[privatebrowsingmode]`) && day.includes(FIRST_PAINT_NIGHT),
  );
  assert(day.includes("#tabbrowser-tabpanels"), "the page area too");
  const night = firstPaintCss("night");
  assert(!night.includes(FIRST_PAINT_DAY));
  assert(firstPaintCss().includes("prefers-color-scheme:dark"));
});

Deno.test("G1: pages follow the theme unless the setting is off", () => {
  assertEquals(sitesScheme("night", true), 0);
  assertEquals(sitesScheme("day", true), 1);
  assertEquals(sitesScheme("system", true), 2);
  assertEquals(sitesScheme("night", false), 2);
  const ints = new Map<string, number>();
  const prefs = {
    getStringPref: () => "night",
    getIntPref: (n: string, f: number) => ints.get(n) ?? f,
    setIntPref: (n: string, v: number) => {
      ints.set(n, v);
    },
    getBoolPref: () => false,
  };
  syncChromeScheme(prefs);
  assertEquals(ints.get(TOOLBAR_THEME_PREF), 0, "the window is night");
  assertEquals(ints.get(CONTENT_THEME_PREF) ?? 2, 2, "pages follow Windows");
});
