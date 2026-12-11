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
