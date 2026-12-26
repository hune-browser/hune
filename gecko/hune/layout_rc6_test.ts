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
  peekWidth,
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
  askFirstFonts,
  fontsSettled,
  opensLayoutMenu,
  parseUrlbarWidth,
  placeUrlbar,
  sidebarButtonOf,
  URLBAR_MAX,
} from "../browser-features/chrome/common/hune-theme/topbar.ts";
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
import {
  LAYOUT_PREF,
  LAYOUT_VERSION,
  LEAVING_ATTR,
  SPACES_BUTTON_PREF,
  SPACES_LEAVING_ATTR,
} from "../browser-features/chrome/common/hune-theme/types.ts";
import {
  type Eased,
  easing,
  type Frame,
  layoutShifts,
  leavers,
  overlaps,
  panelParts,
  recoloured,
  strayGrounds,
  unfinished,
} from "./qa-startframes.ts";
import { captionCombos } from "./qa-chrome.ts";
import { SCRIM_MIN, scrimAlpha } from "./qa-rc6sidebar.ts";

Deno.test("the top bar: only what a pending pass takes out is hidden (#372)", async () => {
  const g = globalThis as Record<string, unknown>;
  const saved = [g.ChromeUtils, g.Services];
  let prefs: Record<string, number | boolean> = {};
  g.ChromeUtils = {
    importESModule: () => ({
      CustomizableUI: {
        getPlacementOfWidget: () => null,
        removeWidgetFromArea() {},
        addWidgetToArea() {},
      },
    }),
  };
  g.Services = {
    prefs: {
      getIntPref: (p: string, d: number) => prefs[p] ?? d,
      getBoolPref: (p: string, d: boolean) => prefs[p] ?? d,
      setIntPref: (p: string, v: number) => prefs[p] = v,
      setBoolPref: (p: string, v: boolean) => prefs[p] = v,
    },
  };
  try {
    // Not a literal: the window code does not type-check against Deno's DOM.
    const layout = "../browser-features/chrome/common/hune-theme/layout.ts";
    const { clearTopBar } = await import(layout);
    const run = async (start: Record<string, number | boolean>) => {
      prefs = { ...start };
      const set: string[] = [];
      await clearTopBar(
        {
          setAttribute: (name: string) => set.push(name),
          removeAttribute() {},
        } as unknown as Element,
        () => Promise.resolve(),
      );
      return set;
    };
    assertEquals(await run({}), [LEAVING_ATTR, SPACES_LEAVING_ATTR]);
    // Spaces off: Floorp never places its button, at any start.
    assertEquals(await run({ [LAYOUT_PREF]: LAYOUT_VERSION }), [
      SPACES_LEAVING_ATTR,
    ]);
    assertEquals(
      await run({
        [LAYOUT_PREF]: LAYOUT_VERSION,
        [SPACES_BUTTON_PREF]: true,
      }),
      [],
    );
  } finally {
    [g.ChromeUtils, g.Services] = saved;
  }
});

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

Deno.test("the hidden sidebar peeks at the width of its present state", () => {
  // Autotest monkey (RC6): icons only measured (48), the full list opened
  // while compact mode hid the sidebar: it peeked as a 48 px card.
  const widths = { icons: 48, full: 251 };
  assertEquals(peekWidth(widths, false), 251);
  assertEquals(peekWidth(widths, true), 48);
  // A state never measured: the stylesheet's default.
  assertEquals(peekWidth({ icons: 48 }, false), null);
  assertEquals(peekWidth({}, true), null);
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

Deno.test("C1 (RC10): the floating compact top bar comes out of the window's top edge, rounded", () => {
  const compact = css("compact.css");
  // RC14 (U4): the card look is the floating one; pushing, the bar is flat.
  const rule = compact.match(
    /:not\(\[hune-compact-mode="left"\]\)\[hune-compact-sidebar="float"\] #navigator-toolbox \{[^}]*\}/g,
  )?.join("\n") ?? "";
  // border-radius as one value: the four corners alike.
  assert(/border-radius: var\(--hune-r-tile\) !important;/.test(rule), rule);
  // The peeking sidebar's inset from the window's sides, not a pill
  // floating inside the page card.
  assert(rule.includes("margin-inline: var(--hune-peek-inset)"), rule);
  // RC17: by its offset, not a transform (the field's results ignore
  // transforms).
  assert(
    compact.includes(
      "top: calc(var(--hune-toolbox-h, calc(var(--hune-bar) + var(--hune-bookmarks-h, 0px))) + var(--hune-peek-inset));",
    ),
    "the peek lands the peek inset under the window's top edge",
  );
  assert(!css("tokens.css").includes("--hune-float-inset"));
});

Deno.test("B3: position, address bar and top bar wait in a Layout submenu", () => {
  const src = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/layout.ts",
      import.meta.url,
    ),
  ).replaceAll("\r\n", "\n");
  const top = src.match(/ {2}popup\.append\(([^;]*)\);/)?.[1] ?? "";
  assert(top.includes("layout,"), top);
  for (
    const moved of [
      "sideItems",
      "urlbarItems",
      "topbarItems",
      "hune-layout-more",
    ]
  ) {
    assert(!top.includes(moved), `${moved} on the first level`);
  }
  const sub = src.match(/layoutPopup\.append\(([^;]*)\);/)?.[1] ?? "";
  for (
    const moved of [
      "sideItems",
      "urlbarItems",
      "topbarItems",
      "hune-layout-more",
    ]
  ) {
    assert(sub.includes(moved), `${moved} not in the submenu`);
  }
});

Deno.test("G1: the caption check walks every layout of the menu", () => {
  const combos = captionCombos();
  // Address on top: 2 sides x 4 compact; in the sidebar: 2 top bars more.
  assertEquals(combos.length, 8 + 16);
  assert(
    combos.some((c) =>
      c.urlbar === "sidebar" && c.topbar === "reduced" && c.compact === "off"
    ),
  );
});

Deno.test("G1: the space card's scrim covers most of the page", () => {
  assert(css("sidebar.css").includes("background: var(--hune-scrim);"));
  assert(
    css("tokens.css").includes(
      "--hune-scrim: rgb(from var(--hune-frame) r g b / 80%);",
    ),
  );
  assertEquals(scrimAlpha("rgba(18, 16, 22, 0.8)"), 0.8);
  assertEquals(scrimAlpha("color(srgb 0.07 0.06 0.09 / 0.8)"), 0.8);
  assertEquals(scrimAlpha("rgb(18 16 22 / 80%)"), 0.8);
  assertEquals(scrimAlpha("rgb(18, 16, 22)"), 1);
  assertEquals(scrimAlpha("transparent"), 0);
  assert(scrimAlpha("rgba(18, 16, 22, 0.35)") < SCRIM_MIN);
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
  // #226: the default zoom of Settings is the page's normal state.
  assertEquals(indicatorLabel(1, 2, 2), null, "nothing at the default 200 %");
  assertEquals(indicatorLabel(1, 1.9988, 2), null, "rounding noise");
  assertEquals(indicatorLabel(1, 2.4, 2), "240 %", "above the default");
  assertEquals(indicatorLabel(1, 1, 2), "100 %", "below the default");
  assertEquals(indicatorLabel(1.25, 2, 2), "250 %", "pinched at the default");
  assertEquals(indicatorLabel(1, 1.33, 1.33), null, "an odd default");
  assertEquals(indicatorLabel(1, 2, 1), "200 %", "default 100 % unchanged");
  assertEquals(indicatorLabel(1, 1, Number.NaN), null, "no usable default");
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
  // RC11 (D1): the hover previews are panels; counting them made the tab
  // preview hide itself (folders.css) half a second after it showed.
  assert(!holdsPointer({ localName: "panel", id: "tab-preview-panel" }));
  assert(!holdsPointer({ localName: "panel", id: "tabgroup-preview-panel" }));
  assert(
    /:root\[hune-popup-open\] :is\(#tab-preview-panel, #tabgroup-preview-panel\)/
      .test(css("folders.css")),
    "the previews still hide while another menu is open",
  );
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

Deno.test("RC11 B6: the reload button in the field draws Firefox's own reload image", () => {
  const top = css("topbar.css");
  const rule = top.slice(top.indexOf("#hune-urlbar-reload > .urlbar-icon {"));
  const body = rule.slice(0, rule.indexOf("}"));
  // The image #reload-button uses (toolbarbutton-icons.css); the old
  // chrome://browser/skin/reload.svg does not exist in the runtime.
  assert(
    body.includes('url("chrome://global/skin/icons/reload.svg")'),
    body,
  );
  assert(!/url\("chrome:\/\/browser\/skin\/reload\.svg"\)/.test(top));
});

Deno.test("RC11 B7: the address field is 1080 px wide by default", () => {
  assertEquals(URLBAR_MAX, 1080);
  assertEquals(parseUrlbarWidth(undefined), 1080);
  assertEquals(placeUrlbar({ left: 260, right: 1800 }, 100, 1700).width, 1080);
  const prefs = Deno.readTextFileSync(
    new URL("./prefs/topbar.js", import.meta.url),
  );
  assert(/^pref\("hune\.urlbar\.width", 1080\);/m.test(prefs));
  const settings = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.js", import.meta.url),
  );
  const row = settings.slice(settings.indexOf('pref: "hune.urlbar.width"'));
  assert(
    /^\s*type: "int",\s*fallback: 1080,/.test(row.slice(row.indexOf("\n"))),
  );
  // Before the field is placed: the same width, no jump once it is.
  assert(css("topbar.css").includes("min(1080px, 60vw)"));
});

const frame = (over: Partial<Frame>): Frame => ({
  t: 0,
  opacity: 1,
  sidebarOpacity: 1,
  bookmarks: 0,
  sidebar: 48,
  sbw: "",
  urlLeft: "",
  expanded: false,
  orient: "vertical",
  boxes: {},
  attrs: "hune-theme=day hune-urlbar-placed=true",
  ...over,
});

Deno.test("startup-frames: a visible frame in another layout than the settled one is a shift (#260)", () => {
  const settled = frame({ t: 900 });
  const hidden = frame({ opacity: 0, sidebarOpacity: 0, sidebar: 243 });
  assertEquals(layoutShifts([hidden, settled]).length, 0);
  assertEquals(layoutShifts([frame({ sidebar: 251 }), settled]).length, 1);
  assertEquals(layoutShifts([frame({ bookmarks: 32 }), settled]).length, 1);
});

Deno.test("a window waits for a font on its way, not for the set's own status (#357)", () => {
  // What a FontFaceSet looks like while it announces a face from the cache.
  const set = (...faces: string[]) =>
    Object.assign(faces.map((status) => ({ status })), { status: "loading" });
  assertEquals(fontsSettled(set("loaded", "loaded", "unloaded")), true);
  assertEquals(fontsSettled(set("loaded", "error")), true);
  assertEquals(fontsSettled(set("loaded", "loading")), false);
  const topbar = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/topbar.ts",
      import.meta.url,
    ),
  );
  assertEquals(/fonts\.status\b/.test(topbar), false);
});

Deno.test("startup-frames: the first visible frame has the texts and icons of the settled one (#357)", () => {
  const settled = frame({ content: "font loaded" });
  const bare = frame({ content: "font loading" });
  const hidden = { ...bare, opacity: 0, sidebarOpacity: 0 };
  assertEquals(unfinished([hidden, settled, settled], false), null);
  assertEquals(unfinished([bare, settled], false), bare);
  // Only a window with the bookmarks bar on waits for the tabs' icons.
  const iconless = frame({ content: "font loaded, icons loading" });
  const whole = frame({ content: "font loaded, icons loaded" });
  assertEquals(unfinished([iconless, whole], false), null);
  assertEquals(unfinished([iconless, whole], true), iconless);
});

Deno.test("startup-frames: a button that shows, then leaves, is caught (#372)", () => {
  const settled = frame({ t: 900, parts: ["urlbar-container"] });
  const early = frame({ t: 400, parts: ["urlbar-container", "spaces"] });
  const hidden = { ...early, t: 100, opacity: 0, sidebarOpacity: 0 };
  assertEquals(leavers([hidden, settled]), []);
  assertEquals(leavers([hidden, early, { ...early, t: 700 }, settled]), [
    "spaces 400-700 ms",
  ]);
});

Deno.test("startup-frames: the panel on the right in a visible frame is caught (#372)", () => {
  const off = frame({ t: 900, parts: ["tabbrowser-tabbox"] });
  const on = frame({ t: 400, parts: ["panel-sidebar-select-box"] });
  assertEquals(panelParts([{ ...on, opacity: 0, sidebarOpacity: 0 }, off]), []);
  assertEquals(panelParts([on, off]), ["panel-sidebar-select-box"]);
});

Deno.test("startup-frames: a colour that is not Hune's under the page is caught, before and after the theme (#372)", () => {
  const early = {
    t: 100,
    attrs: "hune-early-layout",
    frameColour: "rgb(241, 228, 209)",
    pageColour: "rgb(241, 228, 209)",
  };
  const settled = { t: 900, pageColour: "rgb(251, 246, 238)" };
  assertEquals(strayGrounds([frame(early), frame(settled)], "day"), []);
  const grey = { ...early, t: 200, pageColour: "rgb(249, 249, 251)" };
  assertEquals(
    strayGrounds([frame(early), frame(grey), frame(settled)], "day"),
    ["page area rgb(249, 249, 251) before the theme, 200-200 ms"],
  );
  // The first colour must not stay under the page once the theme is on.
  assertEquals(
    strayGrounds([frame({ ...settled, pageColour: early.pageColour })], "day"),
    ["page area rgb(241, 228, 209) with the theme, 900-900 ms"],
  );
  assertEquals(strayGrounds([frame(early)], "night").length, 2);
});

Deno.test("startup-frames: a colour still easing at the first visible frame, or on the new tab page, is caught (#372)", () => {
  const at = (
    t: number,
    type: string,
    page: string,
    what: string,
    el = what,
  ): Eased => ({
    t,
    type: `transition${type}`,
    page,
    what,
    el,
    property: "background-color",
  });
  const chrome = "chrome://browser/content/browser.xhtml";
  const frames = [frame({ t: 400 })];
  assertEquals(
    easing(frames, [
      at(200, "run", chrome, "done"),
      at(350, "end", chrome, "done"),
      at(200, "run", chrome, "urlbar-container::after"),
      at(800, "run", chrome, "later"),
    ]),
    [],
  );
  assertEquals(
    easing(frames, [
      at(300, "run", chrome, "sidebar-button"),
      at(450, "end", chrome, "sidebar-button"),
      at(460, "run", "about:home", "tune"),
      at(600, "end", "about:home", "tune"),
    ]),
    [
      "new tab page: tune background-color",
      "window: sidebar-button background-color",
    ],
  );
  // Two elements of one name: the second that ends does not hide the first.
  assertEquals(
    easing(frames, [
      at(200, "run", chrome, "tab.tab-background", "1"),
      at(210, "run", chrome, "tab.tab-background", "2"),
      at(350, "end", chrome, "tab.tab-background", "2"),
    ]),
    ["window: tab.tab-background background-color"],
  );
  // Only the field's loading line is meant to fade, no other pseudo-element.
  assertEquals(
    easing(frames, [
      at(200, "run", chrome, "urlbar-container::after"),
      at(200, "run", chrome, "sidebar-button::before"),
    ]),
    ["window: sidebar-button::before background-color"],
  );
});

Deno.test("startup-frames: a new tab page painted in another theme than the settled one is caught (#372)", () => {
  const look = (doc: number, t: number, theme: string, colour: string) => ({
    doc,
    t,
    theme,
    colour,
  });
  assertEquals(recoloured([look(1, 300, "night", "black")]), []);
  assertEquals(
    recoloured([
      look(1, 300, "day", "white"),
      look(2, 320, "night", "black"),
      look(1, 340, "night", "black"),
    ]),
    ["day white at 300 ms, then night black at 340 ms"],
  );
});

Deno.test("startup-frames: the field over Reload is an overlap, a folded button is not (#258)", () => {
  const box = (l: number, r: number): [number, number, number] => [l, r, 44];
  const boxes = (url: number) => ({
    "back-button": box(8, 8),
    "stop-reload-button": box(8, 44),
    "urlbar-container": box(url, 1000),
  });
  assertEquals(overlaps([frame({ boxes: boxes(8) })]).length, 1);
  assertEquals(overlaps([frame({ boxes: boxes(52) })]).length, 0);
  // Not placed yet: the unplaced layout is not measured.
  const unplaced = frame({ boxes: boxes(8), attrs: "hune-theme=day" });
  assertEquals(overlaps([unplaced]).length, 0);
});

Deno.test("topbar: a window asks its bars' faces before it shows (#357)", () => {
  const asked: string[] = [];
  askFirstFonts({
    load: (font) => Promise.resolve(void asked.push(font)),
  });
  assertEquals(asked, [
    '300 1em "Red Hat Display"',
    '500 1em "JetBrains Mono"',
  ]);
});

Deno.test("layout menu: a right click on the document or on text does not throw (#467)", () => {
  // What a Document and a Window are to closest: nothing to call.
  for (const target of [{ parentElement: null }, {}]) {
    assertEquals(sidebarButtonOf(target as never), null);
    assertEquals(opensLayoutMenu(target as never), false);
  }
  // A text node answers for the element that holds it.
  const bar = { closest: (s: string) => s.includes("#nav-bar") ? {} : null };
  assertEquals(opensLayoutMenu({ parentElement: bar } as never), true);
});
