// SPDX-License-Identifier: MPL-2.0
//
// The first frame of a browser window (hune-theme/early.ts): Hune's frame
// colour before the theme feature runs, no Windows start-up skeleton.
//
//   deno test -A hune/first_paint_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  applyEarlyLayout,
  EARLY_PRIVATE_ATTR,
  FIRST_PAINT_DAY,
  FIRST_PAINT_NIGHT,
  firstPaintCss,
  migrateTopbarMode,
  NATIVE_FILL_PREFS,
  registerFirstPaint,
  REVEAL_MS,
  syncNativeFill,
  watchEarlyLayout,
} from "../browser-features/chrome/common/hune-theme/early.ts";
import { STARTUP_FRAMES_PREF } from "../browser-features/chrome/common/hune-theme/startup-frames.ts";
import {
  FIRST_FONTS,
  LEAVING_ATTR,
  READY_ATTR,
  SPACES_BUTTON,
  SPACES_LEAVING_ATTR,
} from "../browser-features/chrome/common/hune-theme/types.ts";
import { huneprefs } from "./apply.ts";

Deno.test("first paint: the frame colours are the theme's own", () => {
  const frame = Deno.readTextFileSync(
    new URL("./chrome/theme/frame.css", import.meta.url),
  );
  assert(frame.includes(`--hune-frame: ${FIRST_PAINT_DAY};`));
  assert(frame.includes(`--hune-frame: ${FIRST_PAINT_NIGHT};`));
});

Deno.test("first paint: day first, night only under a dark scheme, browser windows only", () => {
  const css = firstPaintCss();
  assert(
    css.indexOf(FIRST_PAINT_DAY) < css.indexOf("prefers-color-scheme:dark"),
  );
  assert(
    css.indexOf("prefers-color-scheme:dark") < css.indexOf(FIRST_PAINT_NIGHT),
  );
  for (const rule of css.match(/:root[^{]*/g) ?? []) {
    assert(rule.includes('[windowtype="navigator:browser"]'), rule);
    assert(
      rule.includes(":not([hune-theme])") ||
        rule.includes(":not([hune-ready])"),
      rule,
    );
  }
});

Deno.test("first paint: one user sheet, replaced when the mode changes (#372)", () => {
  const sheets: unknown[] = [];
  let loads = 0;
  const sss = {
    USER_SHEET: 1,
    sheetRegistered: (uri: unknown) => sheets.includes(uri),
    loadAndRegisterSheet: (uri: unknown, type: number) => {
      assertEquals(type, 1);
      loads++;
      sheets.push(uri);
    },
    unregisterSheet: (uri: unknown, type: number) => {
      assertEquals(type, 1);
      sheets.splice(sheets.indexOf(uri), 1);
    },
  };
  const uriOf = (mode: string) =>
    `data:text/css,${encodeURIComponent(firstPaintCss(mode))}`;
  registerFirstPaint(sss, (s) => s, "day");
  registerFirstPaint(sss, (s) => s, "day");
  assertEquals(loads, 1);
  assertEquals(sheets, [uriOf("day")]);
  registerFirstPaint(sss, (s) => s, "night");
  assertEquals(sheets, [uriOf("night")]);
});

Deno.test("first paint: the page area's own variable is the frame's colour, until the theme is on (#372)", () => {
  for (
    const [mode, colour] of [["day", FIRST_PAINT_DAY], [
      "night",
      FIRST_PAINT_NIGHT,
    ]]
  ) {
    const rules = firstPaintCss(mode).split("}").filter((r) =>
      r.includes("--tabpanel-background-color")
    );
    assert(rules[0].includes(`--tabpanel-background-color:${colour}`), mode);
    for (const rule of rules) {
      for (const selector of rule.split("{").at(-2)!.split(/,(?=:root)/)) {
        assert(selector.includes(":not([hune-theme])"), selector);
      }
    }
  }
});

Deno.test("first paint: the startup module registers the sheet", () => {
  const startup = Deno.readTextFileSync(
    new URL(
      "../browser-features/modules/modules/NoranekoStartup.sys.mts",
      import.meta.url,
    ),
  );
  assert(/registerFirstPaint\(\s*Cc\[/.test(startup));
  assert(startup.includes('addObserver("hune.theme.mode", firstPaint)'));
});

function fakePrefs(user: Record<string, string> = {}) {
  const values = { ...user };
  return {
    values,
    getStringPref: (n: string, f: string) => values[n] ?? f,
    setStringPref: (n: string, v: string) => {
      values[n] = v;
    },
    prefHasUserValue: (n: string) => n in values,
    clearUserPref: (n: string) => {
      delete values[n];
    },
  };
}

Deno.test("native fill: the window's system colour is the frame's, day and night", () => {
  assertEquals(NATIVE_FILL_PREFS, {
    "ui.window": FIRST_PAINT_DAY,
    "ui.window.dark": FIRST_PAINT_NIGHT,
  });
  const p = fakePrefs();
  syncNativeFill(p, false);
  assertEquals(p.values, {
    "ui.window": FIRST_PAINT_DAY,
    "ui.window.dark": FIRST_PAINT_NIGHT,
  });
  syncNativeFill(p, false);
  assertEquals(Object.keys(p.values).length, 2);
});

Deno.test("native fill: a high contrast theme gets its own colours back", () => {
  const p = fakePrefs({
    "ui.window": FIRST_PAINT_DAY,
    "ui.window.dark": FIRST_PAINT_NIGHT,
  });
  syncNativeFill(p, true);
  assertEquals(p.values, {});
  syncNativeFill(p, true);
  assertEquals(p.values, {});
});

Deno.test("native fill: a colour the user set is never touched", () => {
  const p = fakePrefs({ "ui.window": "#000000" });
  syncNativeFill(p, false);
  assertEquals(p.values["ui.window"], "#000000");
  assertEquals(p.values["ui.window.dark"], FIRST_PAINT_NIGHT);
  syncNativeFill(p, true);
  assertEquals(p.values, { "ui.window": "#000000" });
});

Deno.test("native fill: browser windows keep it in step, private ones do not write it", () => {
  const index = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/index.ts",
      import.meta.url,
    ),
  );
  assert(/syncNativeFill\(Services\.prefs, !contrast\.matches\)/.test(index));
  assert(index.includes('"(prefers-contrast: no-preference)"'));
  assert(/isPrivate\s*\?\s*null/.test(index));
});

Deno.test("private windows: night asked of the window, not of an attribute Firefox sets later", () => {
  const index = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/index.ts",
      import.meta.url,
    ),
  );
  assert(/PrivateBrowsingUtils\.isWindowPrivate\(win\)/.test(index));
  assert(/const isPrivate = isWindowPrivate\(win\);/.test(index));
  assert(!index.includes('getAttribute("privatebrowsingmode")'));
});

Deno.test("first paint: the start-up skeleton is off", () => {
  assert(
    /pref\("browser\.startup\.preXulSkeletonUI", false\);/.test(huneprefs()),
  );
});

Deno.test("first paint: a compact window has no sidebar before the theme runs (#125)", () => {
  const css = firstPaintCss("day");
  assert(
    css.includes(
      `[hune-compact="true"]:not([hune-compact-mode="top"]) #sidebar-container{display:none!important}`,
    ),
  );
  const root = new Map<string, string>();
  applyEarlyLayout(
    { setAttribute: (k, v) => root.set(k, v) },
    {
      getBoolPref: (name) => name === "hune.compact.enabled",
      getStringPref: () => "full",
    },
  );
  assertEquals(root.get("hune-compact"), "true");
  assertEquals(root.get("hune-compact-mode"), "full");
});

Deno.test("first paint: Firefox's own bars are hidden, and never for good (#125)", () => {
  const css = firstPaintCss("night");
  assert(css.includes("#navigator-toolbox"));
  assert(css.includes("opacity:0;"));
  assert(css.includes('chromehidden~="toolbar"'));
  // Long after a slow start (#372).
  assert(css.includes("animation:hune-reveal 0s 30s forwards"));
  const attrs = new Map<string, string>();
  applyEarlyLayout(
    { setAttribute: (k, v) => attrs.set(k, v) },
    {
      getBoolPref: () => false,
      getStringPref: (name) =>
        ({
          "hune.urlbar.position": "sidebar",
          "hune.topbar.mode": "reduced",
          "hune.compact.sidebarMode": "float",
        })[name] ?? "left",
    },
  );
  assertEquals(attrs.get("hune-urlbar-position"), "sidebar");
  assertEquals(attrs.get("hune-topbar-mode"), "reduced");
  assertEquals(attrs.get("hune-compact-sidebar"), "float");
  assertEquals(attrs.get("sidebar-positionend"), "true");
  assertEquals(attrs.has("hune-early-layout"), true);
});

Deno.test("first paint: the compact sidebar comes back after 4 s without the theme (#125)", () => {
  assert(
    firstPaintCss("night").includes(
      `:not([hune-early-expired])[hune-compact="true"]`,
    ),
  );
  const run = (themed: boolean, hidden = false) => {
    const attrs = new Map<string, string>([[
      "windowtype",
      "navigator:browser",
    ]]);
    if (themed) attrs.set("hune-theme", "night");
    const root = {
      getAttribute: (k: string) => attrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      hasAttribute: (k: string) => attrs.has(k),
    };
    let loaded = () => {};
    let timer: (() => void) | null = null;
    let waited = 0;
    const fetched: string[] = [];
    const win = {
      document: { documentElement: root, fonts: { add: () => {} } },
      FontFace: class {
        constructor(family: string) {
          fetched.push(family);
        }
        load = () => Promise.resolve();
      },
      Image: class {
        set src(src: string) {
          fetched.push(src);
        }
      },
      addEventListener: (_: string, fn: () => void) => (loaded = fn),
      setTimeout: (fn: () => void, ms: number) => {
        timer = fn;
        waited = ms;
      },
    };
    let observer: { observe(s: unknown, t: string): void } | null = null;
    watchEarlyLayout(
      { registerNotification: (o) => (observer = o) },
      // Every switch on but the QA recorder (hune/qa-startframes.ts).
      {
        getBoolPref: (k: string) => k !== STARTUP_FRAMES_PREF,
        getStringPref: () => "left",
      },
      () => hidden,
    );
    observer!.observe(win, "domwindowopened");
    loaded();
    assertEquals(attrs.has("hune-early-expired"), false);
    assertEquals(attrs.has(EARLY_PRIVATE_ATTR), hidden);
    // What the first visible frame draws is asked for by then (#357).
    assertEquals(fetched.length, FIRST_FONTS.length + 2);
    observer!.observe(win, "domwindowopened");
    loaded();
    assertEquals(fetched.length, FIRST_FONTS.length + 2);
    // One step at a time: stuck for 5 s, the window counts one of eight.
    for (let i = 1; i < REVEAL_MS / waited; i++) {
      timer!();
      assertEquals(attrs.has(READY_ATTR), false, `step ${i}`);
    }
    timer!();
    assertEquals(attrs.has(READY_ATTR), true, "the bars show");
    return attrs.has("hune-early-expired");
  };
  assertEquals(run(false), true);
  assertEquals(run(true), false);
  // A private window starts in the night's colour, whatever the mode (#372).
  assertEquals(run(true, true), false);
  assert(
    firstPaintCss("day").includes(
      `:is([privatebrowsingmode],[${EARLY_PRIVATE_ATTR}])`,
    ),
  );
});

Deno.test("the fonts fetched as a window opens are faces of the theme (#357)", () => {
  const css = ["frame.css", "tokens.css"].map((f) =>
    Deno.readTextFileSync(new URL(`./chrome/theme/${f}`, import.meta.url))
  ).join("\n");
  const faces = (css.match(/@font-face \{[^}]*\}/g) ?? []).map((face) =>
    [
      /font-family: "(.*?)"/.exec(face)?.[1],
      /hune-fonts\/content\/(.*?)"/.exec(face)?.[1],
      /font-weight: (.*?);/.exec(face)?.[1],
    ].join(" | ")
  );
  for (const font of FIRST_FONTS) {
    assert(faces.includes(font.join(" | ")), font.join(" | "));
    // A FontFace made by a script always has a width: a face of a sheet that
    // leaves it out is another font to Gecko's cache, loaded a second time.
    const face = css.match(/@font-face \{[^}]*\}/g)!
      .find((f) => f.includes(font[1]))!;
    assert(face.includes("font-stretch: normal;"), `${font[1]}: width`);
  }
});

Deno.test("the buttons Hune takes out of the top bar are hidden until it has (#372)", () => {
  const read = (p: string) =>
    Deno.readTextFileSync(new URL(p, import.meta.url)).replaceAll("\r\n", "\n");
  const theme = "../browser-features/chrome/common/hune-theme/";
  const layout = read(theme + "layout.ts");
  const removed = [
    ...layout.matchAll(/const REMOVED_\w+ = \[([^\]]+)\]/g),
  ].flatMap((
    m,
  ) => [...m[1].matchAll(/^\s*"([\w-]+)"|(?<=, )"([\w-]+)"|^"([\w-]+)"/gm)])
    .map((m) => m[1] ?? m[2] ?? m[3]);
  const css = read("./chrome/theme/topbar.css");
  assert(
    css.includes(`[${SPACES_LEAVING_ATTR}] #${SPACES_BUTTON} {`),
  );
  const rule = css.slice(css.indexOf(`[${LEAVING_ATTR}] :is(`)).split(")")[0];
  assertEquals(
    [...rule.matchAll(/#([\w-]+)/g)].map((m) => m[1]).sort(),
    [...new Set(removed)].sort(),
  );
});

Deno.test("a hidden top bar saved by 1.0.3 becomes reduced, the other modes stay", () => {
  for (
    const [saved, want] of [
      ["hidden", "reduced"],
      ["reduced", "reduced"],
      ["normal", "normal"],
    ]
  ) {
    let value = saved;
    migrateTopbarMode({
      getStringPref: () => value,
      setStringPref: (name, v) => {
        assertEquals(name, "hune.topbar.mode");
        value = v;
      },
    });
    assertEquals(value, want, saved);
  }
});
