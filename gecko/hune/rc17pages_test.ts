// SPDX-License-Identifier: MPL-2.0
//
// Unit tests of RC17 (pages): the judges of hune/qa-rc17pages.ts.

import { assert, assertEquals } from "@std/assert";
import {
  historyFaults,
  marksFaults,
  pickerFaults,
  syncFaults,
} from "./qa-rc17pages.ts";

const box = (t: number, h: number, l = 0, w = 100) => ({
  l,
  t,
  r: l + w,
  b: t + h,
  w,
  h,
});

const picker = (over: Record<string, unknown> = {}) => ({
  kind: "plain",
  wheel: box(300, 168, 40, 168),
  hexShown: true,
  hex: "#E00000",
  value: { v: 88, label: "Brightness", min: "0", max: "100" },
  dot: { x: 10, y: 10, swatch: "#E00000" },
  dots: 1,
  color: "#E00000",
  ink: "#E00000",
  customSwatch: "#E00000",
  customChecked: "true",
  card: box(40, 760, 490, 460),
  view: { w: 1440, h: 900 },
  scroll: { sh: 760, ch: 760, sw: 460, cw: 460 },
  focused: "",
  ...over,
});

Deno.test("pickerFaults: a wheel, the hex and a named slider in a card that fits", () => {
  assertEquals(pickerFaults("t", picker()), []);
  assert(
    pickerFaults("t", picker({ wheel: null }))[0].includes("no colour wheel"),
  );
  assert(
    pickerFaults("t", picker({ value: null }))[0].includes("no brightness"),
  );
  assert(
    pickerFaults(
      "t",
      picker({ scroll: { sh: 900, ch: 860, sw: 460, cw: 460 } }),
    )
      .some((x) => x.includes("scrolls")),
  );
  assert(
    pickerFaults("t", picker({ card: box(40, 900) })).some((x) =>
      x.includes("past the window")
    ),
  );
  assertEquals(pickerFaults("t", null), ["t: the card is not open"]);
});

Deno.test("syncFaults: hex, dot, swatch, card colour and slider agree", () => {
  assertEquals(syncFaults("t", picker()), []);
  assert(
    syncFaults("t", picker({ color: "#112233" }))[0].includes("card's colour"),
  );
  assert(
    syncFaults(
      "t",
      picker({ value: { v: 40, label: "B", min: "0", max: "100" } }),
    )[0].includes("slider"),
  );
  assert(syncFaults("t", picker({ hex: "E0" }))[0].includes("hex field holds"));
});

const history = (over: Record<string, unknown> = {}) => ({
  list: { t: 200, b: 456, h: 256 },
  footer: { t: 456, b: 500, h: 44 },
  view: { t: 0, b: 500, h: 500 },
  rows: 60,
  rowH: 32,
  restCut: 0,
  firstCut: 0,
  endLast: { t: 424, b: 456 },
  scroll: { sh: 1920, ch: 256, top: 1664 },
  gap: 0,
  screen: { x: 0, y: 0, w: 300, h: 500, dpr: 1 },
  avail: { h: 1040 },
  ...over,
});

Deno.test("historyFaults: the list down to the footer, whole rows", () => {
  assertEquals(historyFaults("t", history()), []);
  assert(
    historyFaults("t", history({ gap: 48 }))[0].includes("does not reach"),
  );
  assert(historyFaults("t", history({ restCut: 16 }))[0].includes("cut by 16"));
  assert(
    historyFaults("t", history({ endLast: { t: 430, b: 470 } }))[0].includes(
      "scroll's end",
    ),
  );
  assertEquals(historyFaults("t", null).length, 1);
});

Deno.test("marksFaults: nothing made by Hune, the user's kept, no Mozilla set", () => {
  const item = (url: string) => ({
    type: 1,
    title: "x",
    url,
    parent: "menu________",
  });
  const r = (urls: string[]) => ({
    items: urls.map(item),
    distFiles: [],
    allowed: false,
    prefs: {},
  });
  assertEquals(marksFaults("t", r([]), []), []);
  assertEquals(
    marksFaults("t", r(["https://a.example/"]), ["https://a.example/"]),
    [],
  );
  const made = marksFaults(
    "t",
    r(["https://support.mozilla.org/products/firefox"]),
    [],
  );
  assert(made.some((x) => x.includes("Hune made")));
  assert(made.some((x) => x.includes("Mozilla")));
  assert(marksFaults("t", r([]), ["https://a.example/"])[0].includes("gone"));
  assert(
    marksFaults("t", r(["https://a.example/", "https://a.example/"]), [
      "https://a.example/",
    ])[0].includes("doubled"),
  );
});

Deno.test("space card: the wheel at the colour's brightness, the slider keeps the hue", async () => {
  const {
    brightnessOf,
    WHEEL_VALUE,
    wheelColor,
    wheelPoint,
    wheelValueOf,
    withBrightness,
  } = await import("../browser-features/chrome/common/hune-spaces/card.ts");
  // Thomas's red is on the wheel at the presets' brightness.
  assertEquals(wheelColor(0, -1), "#E00000");
  assertEquals(wheelColor(0, -1, 1), "#FF0000");
  assertEquals(wheelColor(0, 0, 0.5), "#808080");
  // Darker, then back: the same hue and saturation.
  const dark = withBrightness("#E0763A", 0.3);
  assert(Math.abs(brightnessOf(dark) - 0.3) < 0.01);
  const p = wheelPoint("#E0763A"), q = wheelPoint(dark);
  assert(Math.hypot(p.x - q.x, p.y - q.y) < 0.03);
  // A black keeps the last hue it was given.
  assertEquals(withBrightness("#000000", 1, { hue: 0, sat: 1 }), "#FF0000");
  assertEquals(withBrightness("#000000", 0.5), "#808080");
  // The wheel is never drawn black: too dark a colour shows the presets' brightness.
  assertEquals(wheelValueOf("#000000"), WHEEL_VALUE);
  assert(Math.abs(wheelValueOf("#2A5DB0") - 0xB0 / 255) < 0.001);
});

Deno.test("import: Firefox's untouched default bookmarks stay behind, the user's come in", async () => {
  const { geckoBookmarkTree, isUntouchedFirefoxDefault } = await import(
    "./chrome/modules/HuneImportCore.mjs"
  );
  const { FIREFOX_DEFAULTS, USER_MOZILLA } = await import("./qa-rc17pages.ts");
  const t = 1_700_000_000_000_000;
  const node = (url: string, modified: number | null) => ({
    type: 1,
    url,
    added: t,
    modified,
  });
  for (const [, url] of FIREFOX_DEFAULTS) {
    assert(isUntouchedFirefoxDefault(node(url, t)), url);
    // Renamed or moved by the user: theirs.
    assert(!isUntouchedFirefoxDefault(node(url, t + 1)), url);
    // No lastModified in the source: nothing is skipped.
    assert(!isUntouchedFirefoxDefault(node(url, null)), url);
  }
  for (const [, url] of USER_MOZILLA) {
    assert(!isUntouchedFirefoxDefault(node(url, t + 5)), url);
  }
  for (
    const url of [
      "https://www.mozilla.org/en-US/firefox/central/",
      "https://support.mozilla.org/en-US/products/firefox",
      "https://www.mozilla.org/about/?utm_source=x&utm_medium=y",
    ]
  ) assert(isUntouchedFirefoxDefault(node(url, t)), url);
  for (
    const url of [
      "https://www.mozilla.org/about/manifesto/",
      "https://support.mozilla.org/kb/clear-cookies",
      "https://mozilla.org.evil.example/about/",
      "https://www.mozilla.org/about/?q=1",
    ]
  ) assert(!isUntouchedFirefoxDefault(node(url, t)), url);

  // A profile: the default folder disappears, the user's bookmarks stay.
  const rows = [
    { id: 1, type: 2, parent: 0, guid: "root________", added: t, modified: t },
    { id: 2, type: 2, parent: 1, guid: "menu________", added: t, modified: t },
    { id: 3, type: 2, parent: 1, guid: "toolbar_____", added: t, modified: t },
    {
      id: 10,
      type: 2,
      parent: 2,
      title: "Mozilla Firefox",
      added: t,
      modified: t + 9,
    },
    ...FIREFOX_DEFAULTS.map(([title, url], i) => ({
      id: 20 + i,
      type: 1,
      parent: 10,
      title,
      url,
      added: t,
      modified: t,
    })),
    {
      id: 30,
      type: 1,
      parent: 3,
      title: "Mine",
      url: "https://a.example/",
      added: t,
      modified: t,
    },
  ];
  const { roots, count } = geckoBookmarkTree(rows, new Set(), {
    bookmark: 1,
    folder: 2,
  });
  assertEquals(count, 1);
  assertEquals(roots.map((r: unknown[]) => r[0]), ["toolbar_____"]);
});

Deno.test("History submenu: the list's room in whole rows", async () => {
  const { recentRowHeight } = await import(
    "../browser-features/chrome/common/hune-theme/appmenu.ts"
  );
  // Shot 80's room: 298 px for 15 rows of 30 px: nine rows of 33.11 px.
  assertEquals(recentRowHeight(298, 30, 15), 33.11);
  // Every row fits: they keep their height.
  assertEquals(recentRowHeight(298, 30, 5), null);
  assertEquals(recentRowHeight(240, 30, 15), 30);
  assertEquals(recentRowHeight(0, 30, 15), null);
});
