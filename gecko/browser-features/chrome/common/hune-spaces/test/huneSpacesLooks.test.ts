// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  COLORS,
  colorValue,
  ICONS,
  isLookColor,
  lookForPurpose,
  lookOf,
  mergeLook,
  parseLooks,
  PURPOSES,
} from "../looks.ts";
import {
  addStop,
  angleAt,
  freeColor,
  gradientColors,
  removeStop,
  setAngle,
  setStop,
  themeKind,
  WHEEL_VALUE,
  wheelColor,
  wheelPoint,
  withTheme,
} from "../card.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

function testPurposes(): void {
  for (const [key, , icon, color] of PURPOSES) {
    assert(icon in ICONS, `${key}: icon exists`);
    assert(color in COLORS, `${key}: colour exists`);
  }
  assertEquals(
    lookForPurpose("work").icon,
    "briefcase",
    "work suggests a briefcase",
  );
  assertEquals(lookForPurpose("nope").purpose, "other", "unknown purpose");
}

function testParse(): void {
  assertEquals(Object.keys(parseLooks("")).length, 0, "empty");
  assertEquals(Object.keys(parseLooks("[]")).length, 0, "array");
  assertEquals(Object.keys(parseLooks("broken")).length, 0, "broken");
  const looks = parseLooks(JSON.stringify({
    a: { icon: "book", color: "violet", purpose: "studies" },
    b: { icon: "nope", color: "violet" },
    c: { icon: "book", color: "violet", purpose: "nope" },
    d: "x",
  }));
  assertEquals(Object.keys(looks).sort().join(), "a,c", "valid looks only");
  assertEquals(looks.c.purpose, "other", "unknown purpose falls back");
  assertEquals(lookOf(looks, "a").color, "violet", "look of a space");
  assertEquals(lookOf(looks, "zz").icon, "gust", "default look");
  assertEquals(lookOf(looks, null).icon, "gust", "no space");
}

function testThemeKept(): void {
  const looks = parseLooks(JSON.stringify({
    a: {
      icon: "book",
      color: "violet",
      purpose: "studies",
      theme: { g1: "#E0763A", g2: "#8C7BD6", angle: 135, glow: true },
    },
    b: { icon: "book", color: "violet", theme: { "bad key": 1, ok: {} } },
    c: { icon: "book", color: "violet", theme: { long: "x".repeat(201) } },
  }));
  assertEquals(looks.a.theme?.angle, 135, "a number is kept");
  assertEquals(looks.a.theme?.glow, true, "a switch is kept");
  assertEquals(looks.a.theme?.g2, "#8C7BD6", "a colour is kept");
  assertEquals(looks.b.theme, undefined, "bad names and objects dropped");
  assertEquals(looks.c.theme, undefined, "an over-long text dropped");
}

function testMergeLook(): void {
  const base = { icon: "book", color: "violet", purpose: "studies" };
  const icon = mergeLook(base, { icon: "music" });
  assertEquals(icon.icon, "music", "the icon changes");
  assertEquals(icon.color, "violet", "the colour stays");
  assertEquals(mergeLook(base, { icon: "nope" }).icon, "book", "unknown icon");
  assertEquals(mergeLook(base, { color: "nope" }).color, "violet", "unknown");
  const themed = mergeLook(base, { theme: { angle: 90, g1: "#000000" } });
  assertEquals(themed.theme?.angle, 90, "a theme is written");
  assertEquals(mergeLook(themed, { icon: "leaf" }).theme?.angle, 90, "kept");
  assertEquals(mergeLook(themed, { theme: null }).theme, undefined, "removed");
  assertEquals(themed.purpose, "studies", "the purpose is not the caller's");
}

function testFreeColour(): void {
  assert(isLookColor("sky") && isLookColor("#2e86c1"), "a key or a hex");
  assert(!isLookColor("#2e86c") && !isLookColor("blue"), "nothing else");
  assertEquals(colorValue("sky"), COLORS.sky, "a key's value");
  assertEquals(colorValue("#2e86c1"), "#2E86C1", "a free colour");
  assertEquals(colorValue("nope"), COLORS.dusk, "unknown: dusk");
  const looks = parseLooks(JSON.stringify({
    a: { icon: "book", color: "#2e86c1" },
  }));
  assertEquals(looks.a.color, "#2E86C1", "a free colour is kept");
  const base = { icon: "book", color: "violet", purpose: "studies" };
  assertEquals(mergeLook(base, { color: "#123ABC" }).color, "#123ABC", "set");
  assertEquals(freeColor("2e86c1"), "#2E86C1", "typed without #");
  assertEquals(freeColor("#2E86"), null, "too short");
}

function testCardTheme(): void {
  const base = { icon: "book", color: "sky", purpose: "work" };
  assertEquals(themeKind(base), "none", "no theme");
  const plain = withTheme(base, "plain", true);
  assertEquals(themeKind(plain), "plain", "plain");
  assertEquals(plain.theme?.c1, "sky", "in the space's colour");
  const grad = withTheme({ ...plain, color: "#2E86C1" }, "gradient", false);
  assertEquals(themeKind(grad), "gradient", "gradient");
  assertEquals(grad.theme?.glow, false, "the glow switch");
  assert(String(grad.theme?.c1).startsWith("#2E86C1/"), "a free colour stop");
  assertEquals(grad.theme?.c2, "lavender", "a second colour");
  assertEquals(withTheme(grad, "none", true).theme, undefined, "tint only");
}

function testCardGradient(): void {
  const base = { icon: "book", color: "sky", purpose: "work" };
  let look = withTheme(base, "gradient", true);
  look = setStop(look, 1, "rose");
  look = addStop(look);
  look = setStop(look, 2, "#2E86C1");
  look = setAngle(look, 405);
  assertEquals(
    gradientColors(look).join(),
    "sky,rose,#2E86C1",
    "three colours, each its own",
  );
  assertEquals(look.theme?.angle, 45, "the angle wraps");
  assertEquals(addStop(look), look, "three at most");
  look = setStop(look, 0, "sage");
  assertEquals(look.color, "sage", "the first colour is the space's");
  assertEquals(gradientColors(look).join(), "sage,rose,#2E86C1", "rest kept");
  const two = removeStop(look, 1);
  assertEquals(gradientColors(two).join(), "sage,#2E86C1", "one removed");
  assertEquals(removeStop(two, 1), two, "two at least");
  assertEquals(
    gradientColors(withTheme(withTheme(look, "plain", true), "gradient", true))
      .join(),
    "sage,violet",
    "back from plain: a fresh second colour (the lavender preset)",
  );
  assertEquals(
    gradientColors(setStop(two, 1, "teal"))[1],
    COLORS.teal,
    "teal shares sky's preset: kept as its own colour",
  );
  assertEquals(angleAt(1, 0), 90, "right is 90");
  assertEquals(angleAt(0, 1), 180, "down is 180");
}

function testWheel(): void {
  assertEquals(wheelColor(0, -1), "#E00000", "red at the top, on the rim");
  assertEquals(wheelColor(1, 0), "#70E000", "a quarter turn: hue 90");
  assertEquals(wheelColor(0, 0), "#E0E0E0", "the centre: no saturation");
  assertEquals(wheelColor(0, -3), wheelColor(0, -1), "outside: the rim");
  assertEquals(WHEEL_VALUE, 0.88, "the presets' brightness");
  for (const hex of ["#E0763A", "#4C8CC4", "#8C7BD6", "#6F9A6B"]) {
    const p = wheelPoint(hex);
    assert(Math.hypot(p.x, p.y) <= 1, `${hex}: on the wheel`);
    const back = wheelPoint(wheelColor(p.x, p.y));
    assert(
      Math.hypot(back.x - p.x, back.y - p.y) < 0.02,
      `${hex}: its dot stays where it is once dragged`,
    );
  }
  const at = (hex: string) => JSON.stringify(wheelPoint(hex));
  assertEquals(at("#808080"), '{"x":0,"y":0}', "grey: the centre");
  assertEquals(at("#FF0000"), '{"x":0,"y":-1}', "red: top of the rim");
  assertEquals(at("#00FFFF"), '{"x":0,"y":1}', "cyan: bottom");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "purposes point to existing icons and colours", fn: testPurposes },
    { name: "looks are read safely", fn: testParse },
    {
      name: "CA-01 : each space keeps its icon and its look (theme)",
      fn: testThemeKept,
    },
    {
      name: "CA-01 : the space theme panel writes a look through mergeLook",
      fn: testMergeLook,
    },
    { name: "RC6 B4 : a free colour for a space", fn: testFreeColour },
    { name: "RC6 B4 : the card sets the theme", fn: testCardTheme },
    {
      name: "RC10 B1 : up to three colours and an angle",
      fn: testCardGradient,
    },
    { name: "RC14 P2 : the gradient's colour wheel", fn: testWheel },
  ];
  await runTests("huneSpacesLooks.test.ts", tests);
}
