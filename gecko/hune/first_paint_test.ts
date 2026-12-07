// SPDX-License-Identifier: MPL-2.0
//
// The first frame of a browser window (hune-theme/early.ts): Hune's frame
// colour before the theme feature runs, no Windows start-up skeleton.
//
//   deno test -A hune/first_paint_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  FIRST_PAINT_DAY,
  FIRST_PAINT_NIGHT,
  firstPaintCss,
  registerFirstPaint,
} from "../browser-features/chrome/common/hune-theme/early.ts";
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
    assert(rule.includes(":not([hune-theme])"), rule);
  }
});

Deno.test("first paint: registered once as a user sheet", () => {
  const seen: string[] = [];
  let registered = false;
  const sss = {
    USER_SHEET: 1,
    sheetRegistered: () => registered,
    loadAndRegisterSheet: (uri: unknown, type: number) => {
      assertEquals(type, 1);
      seen.push(String(uri));
      registered = true;
    },
  };
  registerFirstPaint(sss, (s) => s);
  registerFirstPaint(sss, (s) => s);
  assertEquals(seen.length, 1);
  assert(seen[0].startsWith("data:text/css,"));
});

Deno.test("first paint: the startup module registers the sheet", () => {
  const startup = Deno.readTextFileSync(
    new URL(
      "../browser-features/modules/modules/NoranekoStartup.sys.mts",
      import.meta.url,
    ),
  );
  assert(/registerFirstPaint\(\s*Cc\[/.test(startup));
});

Deno.test("first paint: the start-up skeleton is off", () => {
  assert(
    /pref\("browser\.startup\.preXulSkeletonUI", false\);/.test(huneprefs()),
  );
});
