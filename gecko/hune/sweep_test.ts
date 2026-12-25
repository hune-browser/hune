// SPDX-License-Identifier: MPL-2.0
//
// The deep sweep's rules and report (hune/sweep-rules.ts, sweep-report.ts):
// each rule finds the defect planted for it and nothing on a healthy screen.
// The same rules run on a real page with planted defects at the start of
// every tour (sweep.ts selfTest).
//
//   deno test -A hune/sweep_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  changes,
  cutText,
  dominant,
  type Item,
  judge,
  lowContrast,
  moving,
  outside,
  overlaps,
  type Screenful,
  untranslated,
} from "./sweep-rules.ts";
import {
  configPrefs,
  excepted,
  merge,
  monkeySeed,
  planShards,
  renderSweep,
  sameDefect,
  shard,
  SHARDS,
  summarize,
} from "./sweep-report.ts";
import {
  MENU_SKIP,
  PLANTED,
  PROBES,
  sitePage,
  skipReason,
  writeReport,
} from "./sweep.ts";
import { SHORTCUT_LIST } from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";
import { makeFinding } from "./autotest-core.ts";

const item = (over: Partial<Item> = {}): Item => ({
  key: "#ok",
  text: "Save",
  box: { l: 10, t: 10, r: 90, b: 40 },
  textBox: { l: 20, t: 16, r: 60, b: 34 },
  seen: { l: 10, t: 10, r: 90, b: 40 },
  control: true,
  disabled: false,
  layer: "",
  popup: false,
  veiled: false,
  scrolls: false,
  cut: "",
  color: "rgb(20, 20, 20)",
  background: "rgb(250, 250, 250)",
  fontPx: 14,
  covered: "",
  emptyL10n: false,
  user: false,
  ...over,
});

const screen = (
  items: Item[],
  over: Partial<Screenful> = {},
): Screenful => ({
  width: 800,
  height: 600,
  scrollWidth: 0,
  scope: "chrome",
  rtl: false,
  items,
  ...over,
});

const healthy = screen([
  item(),
  item({
    key: "#title",
    text: "A title",
    control: false,
    box: { l: 10, t: 60, r: 200, b: 80 },
    textBox: { l: 10, t: 60, r: 80, b: 80 },
    seen: { l: 10, t: 60, r: 200, b: 80 },
  }),
]);

Deno.test("a healthy screen: no rule says anything", () => {
  for (const lang of ["en-US", "de", "ru", "ar"]) {
    const s = lang === "ru"
      ? screen([item({ text: "Сохранить Hune" })])
      : lang === "ar"
      ? screen([item({ text: "حفظ Hune" })])
      : lang === "de"
      ? screen([item({ text: "Seite speichern" })])
      : healthy;
    assertEquals(judge([s, s, s], { lang }), []);
  }
});

Deno.test("cut text: ellipsis, hard cut and a label past its button", () => {
  const found = cutText(screen([
    item({ key: "#a", cut: "ellipsis" }),
    item({ key: "#b", cut: "clip" }),
    item({ key: "#c", textBox: { l: 20, t: 16, r: 130, b: 34 } }),
  ]));
  assertEquals(found.map((d) => [d.rule, d.key, d.severity]), [
    ["cut-text", "#a", "cosmetic"],
    ["cut-text", "#b", "visible bug"],
    ["text-spills", "#c", "visible bug"],
  ]);
  // A title of the user's is cut on purpose.
  assertEquals(
    cutText(screen([
      item({ cut: "ellipsis", user: true }),
      item({ cut: "ellipsis", text: "Seeded long page title" }),
      item({ cut: "ellipsis", text: "http://127.0.0.1:80/p" }),
    ])),
    [],
  );
});

Deno.test("untranslated: raw keys, missing strings, English left", () => {
  const rules = (i: Item, lang = "en-US") =>
    untranslated(screen([i]), lang).map((d) => d.rule);
  assertEquals(rules(item({ text: "hune-menu-missing-label" })), ["raw-text"]);
  assertEquals(rules(item({ text: "{ $count } tabs" })), ["raw-text"]);
  assertEquals(rules(item({ text: "undefined" })), ["raw-text"]);
  assertEquals(rules(item({ text: "", emptyL10n: true })), ["no-text"]);
  assertEquals(rules(item({ text: "Open the page" }), "ru"), ["untranslated"]);
  assertEquals(rules(item({ text: "Open the page" }), "ar"), ["untranslated"]);
  assertEquals(rules(item({ text: "Open the page with your keys" }), "de"), [
    "untranslated",
  ]);
  assertEquals(rules(item({ text: "Open the page" }), "en-US"), []);
  // Names that stay as they are.
  assertEquals(rules(item({ text: "uBlock Origin" }), "ru"), []);
  assertEquals(rules(item({ text: "Ctrl+Shift+T" }), "ar"), []);
  assertEquals(rules(item({ text: "Seite in neuem Tab" }), "de"), []);
});

Deno.test("off the window, cut by its box, page scrolling sideways", () => {
  assertEquals(
    outside(screen([
      item({ key: "#gone", box: { l: 760, t: 10, r: 860, b: 40 } }),
      item({ key: "#half", seen: { l: 10, t: 10, r: 40, b: 40 } }),
    ])).map((d) => [d.rule, d.key]),
    [["off-window", "#gone"], ["cut-control", "#half"]],
  );
  // A list that scrolls, a popup, and a page scrolling down are fine.
  assertEquals(
    outside(screen([
      item({ box: { l: 10, t: 590, r: 90, b: 640 }, scrolls: true }),
      item({ popup: true, box: { l: 760, t: 10, r: 860, b: 40 } }),
    ])),
    [],
  );
  assertEquals(
    outside(
      screen([item({ box: { l: 10, t: 580, r: 90, b: 640 } })], {
        scope: "content",
      }),
    ).filter((d) => d.rule === "off-window"),
    [],
  );
  assertEquals(
    outside(screen([], { scope: "content", scrollWidth: 1200 }))[0].rule,
    "scrolls-sideways",
  );
});

Deno.test("covered controls and texts over each other", () => {
  assertEquals(
    overlaps(screen([item({ covered: "#veil" })])).map((d) => d.rule),
    ["covered"],
  );
  const over = overlaps(screen([
    item({ key: "#a", textBox: { l: 20, t: 16, r: 60, b: 34 } }),
    item({
      key: "#b",
      box: { l: 40, t: 20, r: 120, b: 50 },
      textBox: { l: 30, t: 20, r: 70, b: 38 },
      seen: { l: 30, t: 20, r: 120, b: 50 },
    }),
  ]));
  assertEquals(over.map((d) => d.rule), ["text-over-text"]);
  // In two layers (a menu over the window) it is meant.
  assertEquals(
    overlaps(screen([item(), item({ key: "#b", layer: "panel#p" })])),
    [],
  );
});

const image = (w: number, h: number, rgb: number[]) => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
};

Deno.test("contrast: from the screenshot, or from the style in a popup", () => {
  const pale = item({ color: "rgb(220, 220, 220)" });
  assertEquals(lowContrast(screen([pale])).map((d) => d.rule), ["contrast"]);
  assertEquals(lowContrast(screen([item()])), []);
  assertEquals(lowContrast(screen([{ ...pale, disabled: true }])), []);
  // Under an open menu the screenshot shows the menu, not the text.
  assertEquals(lowContrast(screen([{ ...pale, veiled: true }])), []);
  // The pixels decide in the window: pale on black reads well.
  const dark = {
    img: image(200, 100, [10, 10, 10]),
    scale: 1,
    dx: 0,
    dy: 0,
  };
  assertEquals(lowContrast(screen([pale]), dark), []);
  assertEquals(lowContrast(screen([item()]), dark).length, 1);
  assertEquals(dominant(dark.img, { l: 0, t: 0, r: 50, b: 50 }), [10, 10, 10]);
  assertEquals(
    lowContrast(screen([{ ...pale, background: "", popup: true }]), dark),
    [],
  );
});

Deno.test("an element that moves or blinks on a still screen", () => {
  const at = (l: number) =>
    screen([item({ box: { l, t: 10, r: l + 80, b: 40 } })]);
  assertEquals(moving([at(10), at(10), at(10)]), []);
  assertEquals(moving([at(10), at(24), at(10)]).map((d) => d.rule), ["moves"]);
  assertEquals(
    moving([at(10), screen([]), at(10)]).map((d) => d.rule),
    ["flickers"],
  );
  const spinner = (l: number) =>
    screen([
      item({ key: "#load-spinner", box: { l, t: 0, r: l + 10, b: 9 } }),
    ]);
  assertEquals(moving([spinner(0), spinner(9)]), []);
});

Deno.test("an action that changes nothing", () => {
  assertEquals(changes({ a: [1], b: "x" }, { a: [1], b: "x" }), []);
  assertEquals(changes({ a: [1] }, { a: [2] }), ["a"]);
});

Deno.test("the self-test page plants one defect for each rule checked", () => {
  const html = sitePage("/defects", "");
  for (const bit of ["id=cut", "id=faint", "id=under", "id=out", "id=mover"]) {
    assert(html.includes(bit), bit);
  }
  assert(PLANTED.length >= 6);
});

Deno.test("every listed shortcut is pressed, or says why not", () => {
  const missing = SHORTCUT_LIST.filter((e) => !PROBES[e.keys]).map((e) =>
    e.keys
  );
  assertEquals(missing, []);
  const stale = Object.keys(PROBES).filter((k) =>
    !SHORTCUT_LIST.some((e) => e.keys === k)
  );
  assertEquals(stale, []);
});

Deno.test("menu entries left out each give a reason", () => {
  for (const [, reason] of MENU_SKIP) assert(reason.length > 10);
  assert(skipReason("app", "appMenu-quit-button2", "Exit"));
  assert(skipReason("page", "context-savepage", "Save Page As"));
  assert(skipReason("tab", "context_sendTabToDevice", "Send Tab"));
  assertEquals(skipReason("tab", "context_reloadTab", "Reload Tab"), "");
  assertEquals(skipReason("page", "context-viewsource", "View Source"), "");
});

Deno.test("shards: a known set, filtered by name or prefix", () => {
  assertEquals(new Set(SHARDS.map((s) => s.name)).size, SHARDS.length);
  assertEquals(planShards("").length, SHARDS.length);
  assertEquals(planShards("menus").map((s) => s.name), ["menus"]);
  assert(planShards("tour-*").every((s) => s.kind === "tour"));
  assertThrows(() => planShards("nope"));
  for (const lang of ["de", "ru", "ar"]) {
    assert(SHARDS.some((s) => s.config.lang === lang), lang);
  }
  for (const scale of [1, 1.25, 1.5, 2]) {
    assert(SHARDS.some((s) => s.config.scale === scale), String(scale));
  }
  assertEquals(
    configPrefs(shard("tour-night-ru-compact").config)["hune.compact.enabled"],
    true,
  );
  assertEquals(monkeySeed(7, "monkey-2"), 72);
});

const result = (
  shardName: string,
  findings: ReturnType<typeof makeFinding>[],
) => ({
  shard: shardName,
  results: [{
    phase: "sweep",
    ok: false,
    seconds: 60,
    findings,
    metrics: {},
  }],
});

Deno.test("one report: a defect seen in several places is one line", () => {
  const f = (what: string, action: string, severity = "cosmetic" as const) =>
    makeFinding("sweep", "console", what, severity, { action });
  const merged = merge([
    result("menus", [
      f('console error during "menu a": TypeError x', "menu a"),
    ]),
    result("shortcuts", [
      f('console error during "Ctrl+T": TypeError x', "shortcut Ctrl+T"),
    ]),
    result("tour-day-en", [
      makeFinding(
        "sweep",
        "moves",
        "#tabs moves on its own",
        "visible bug",
        { action: "window", screenshot: "/x/shots/window.png" },
      ),
      makeFinding("sweep", "contrast", "text hard to read in #a", "cosmetic"),
    ]),
  ], [{ check: "contrast", match: "#a", reason: "a logo" }]);
  assertEquals(merged.findings.map((x) => [x.check, x.shards.length]), [
    ["moves", 1],
    ["console", 2],
  ]);
  assertEquals(merged.excepted.map((x) => x.reason), ["a logo"]);
  assert(
    merged.findings[0].replay.includes("--shard tour-day-en"),
    merged.findings[0].replay,
  );
  const text = renderSweep(
    merged,
    summarize(["menus", "shortcuts", "tour-day-en", "monkey-1"], [
      result("menus", []),
    ]),
    { build: "1.0.4" },
  );
  assert(text.includes("monkey-1") && text.includes("not run"));
  assert(text.includes("#tabs moves on its own"));
});

Deno.test("the report is made from the shards' folders, screenshots copied", () => {
  const dir = Deno.makeTempDirSync();
  const out = Deno.makeTempDirSync();
  try {
    Deno.mkdirSync(`${dir}/sweep-menus/shots`, { recursive: true });
    Deno.writeTextFileSync(`${dir}/sweep-menus/shots/a.png`, "png");
    Deno.writeTextFileSync(
      `${dir}/sweep-menus/phase-menus.json`,
      JSON.stringify(
        result("menus", [
          makeFinding("sweep", "no-effect", "menu tab > x", "visible bug", {
            screenshot: "D:\\a\\shots\\a.png",
          }),
        ]).results[0],
      ),
    );
    const text = writeReport(dir, out, ["menus", "shortcuts"], {});
    assert(text.includes("![no-effect](shots/menus-a.png)"), text);
    assert(text.includes("not run"));
    assertEquals(Deno.readTextFileSync(`${out}/shots/menus-a.png`), "png");
  } finally {
    Deno.removeSync(dir, { recursive: true });
    Deno.removeSync(out, { recursive: true });
  }
});

Deno.test("the wording of the same defect", () => {
  assertEquals(
    sameDefect("layout", "at 900 px wide: #urlbar sticks out"),
    sameDefect("layout", "#urlbar sticks out"),
  );
  assertEquals(
    excepted({ check: "moves", what: "a" }, [
      { check: "contrast", match: "a", reason: "r" },
    ]),
    null,
  );
});
