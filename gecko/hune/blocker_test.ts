// SPDX-License-Identifier: MPL-2.0
//
// Tests of Hune's blocker without Gecko (hune/chrome/modules/
// HuneBlockerCore.mjs, the very file the worker and pages load): what is
// kept of a filter list, what is left out, and what a page is told to hide.
// Made-up rules only: no list is copied here.
//
//   deno test -A hune/blocker_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  compile,
  Hider,
  hidingException,
  hostKeys,
  LISTS,
  looksLikeList,
  networkRule,
  NO_GENERIC,
  NO_SPECIFIC,
  rulesOf,
  safeSelector,
  scriptArguments,
  scriptRule,
  sheetOf,
  splitSelector,
} from "./chrome/modules/HuneBlockerCore.mjs";

const hider = (text: string) => {
  const made = compile([text]);
  const tables = new Map(made.tables as [string, string][]);
  return new Hider((name: string) => tables.get(name));
};

Deno.test("network rules: kept as written when Gecko's classifier can apply them", () => {
  for (
    const rule of [
      "||ads.example^",
      "||ads.example^$third-party",
      "@@||ads.example/ok.js$script,domain=site.example",
      "||ads.example^$~image,3p,important",
      "/banner/*/img^",
      "/^https?:\\/\\/ads[0-9]+\\./$script",
      "*$image,domain=site.example",
    ]
  ) assertEquals(networkRule(rule), rule);
  assertEquals(
    networkRule("||ads.example^$popup,third-party"),
    "||ads.example^$third-party",
  );
  assertEquals(
    networkRule("||ads.example^$xhr,from=a.example|b.example"),
    "||ads.example^$xhr,domain=a.example|b.example",
  );
});

Deno.test("network rules: left out when only half of them would apply", () => {
  for (
    const rule of [
      "||ads.example/a.js$script,redirect=noopjs",
      "||ads.example/a.js$script,redirect-rule=noopjs",
      "||site.example^$csp=script-src 'none'",
      "||site.example^$removeparam=utm",
      "||ads.example^$popup",
      "||ads.example^$replace=/a/b/",
      "||ads.example^$doc",
      "||ads.example^$something-new",
    ]
  ) assertEquals(networkRule(rule), null, rule);
});

Deno.test("a rule that would block nearly everything is refused", () => {
  for (const rule of ["*", "||", "^", "*$script", "||a^", "|h", "/*$image"]) {
    assertEquals(networkRule(rule), null, rule);
  }
  // An exception that wide only blocks less.
  assertEquals(networkRule("@@*$image"), "@@*$image");
});

Deno.test("hiding selectors: CSS only, never the page itself, never out of the sheet", () => {
  for (
    const good of [
      ".ad",
      "#ad > div",
      'a[href^="https://ads.example/"]',
      "div:has(> .ad)",
      "ad-slot",
      "body > .ad",
    ]
  ) assert(safeSelector(good), good);
  for (
    const bad of [
      "",
      "*",
      "html",
      "body",
      "body.site",
      "div",
      ".ad, body",
      ":root",
      ".wrap > *",
      ".a{color:red}",
      ".a}body{display:none",
      ".a/*",
      ".a:has-text(Ad)",
      ".a:upward(2)",
      ".a:style(color: red)",
      ".a:remove()",
      "+js(set-constant, a, true)",
      "^script:has-text(ad)",
      "@import",
      ".a\\{",
    ]
  ) assert(!safeSelector(bad), bad);
  assertEquals(splitSelector('.a, .b:is(.c, .d), [t="x,y"]'), [
    ".a",
    ".b:is(.c, .d)",
    '[t="x,y"]',
  ]);
});

Deno.test("!#if: the lines meant for Firefox, not for another browser", () => {
  const text = [
    "! comment",
    "[Adblock Plus 2.0]",
    "||always.example^",
    "!#if env_firefox",
    "||firefox.example^",
    "!#else",
    "||others.example^",
    "!#endif",
    "!#if env_chromium",
    "||chromium.example^",
    "!#if env_firefox",
    "||nested.example^",
    "!#endif",
    "!#endif",
    "!#if !cap_html_filtering",
    "||plain.example^",
    "!#endif",
    "!#if env_firefox && !env_mobile",
    "||desktop.example^",
    "!#endif",
  ].join("\n");
  assertEquals([...rulesOf(text)], [
    "||always.example^",
    "||firefox.example^",
    "||plain.example^",
    "||desktop.example^",
  ]);
});

Deno.test("a page is told its site's rules, its parents' and its entity's", () => {
  assertEquals(hostKeys("a.b.example"), [
    "a.b.example",
    "b.example",
    "example",
    "a.b.*",
    "b.*",
    "a.*",
  ]);
  const h = hider([
    "site.example##.one",
    "www.site.example,other.example##.two",
    "site.*##.three",
    "other.example##.four",
    "sub.www.site.example##.five",
    "site.example,~www.site.example##.six",
  ].join("\n"));
  assertEquals(
    h.forHost("www.site.example").selectors.sort(),
    [".one", ".three", ".two"],
  );
});

Deno.test("generic rules: found by class or id, minus the site's exceptions", () => {
  const h = hider([
    "##.ad",
    "##.ad > .inner",
    "###slot",
    "##.gone",
    "#@#.gone",
    "~calm.example##.loud",
    "site.example#@#.ad",
    "##ad-element",
    '##a[href^="https://ads.example/"]',
  ].join("\n"));
  assertEquals(h.forToken(".ad"), [".ad", ".ad > .inner"]);
  assertEquals(h.forToken("#slot"), ["#slot"]);
  assertEquals(h.forToken(".gone"), []);
  assertEquals(h.forToken(".unknown"), []);
  assertEquals(h.always(), ["ad-element", 'a[href^="https://ads.example/"]']);
  assertEquals([...h.forHost("site.example").except], [".ad"]);
  assertEquals([...h.forHost("calm.example").except], [".loud"]);
  assert(h.forHost("site.example").generic);
});

Deno.test("walls against ad blockers: which inline scripts are stopped, and where", () => {
  assertEquals(scriptArguments("rmnt, script, a\\,b, excludes, 'x, y'"), [
    "rmnt",
    "script",
    "a,b",
    "excludes",
    "x, y",
  ]);
  for (
    const kept of [
      "+js(set, a.b, true)",
      "+js(rmnt, style, wall)",
      "+js(rmnt, script)",
      "+js(rmnt, script, wall, condition, x)",
      "+js(acs, document.write)",
      "+js(acs, document.createElement, adblock)",
      "+js(acs, brickMaker, needle, /context/)",
      "+js()",
    ]
  ) assertEquals(scriptRule(kept), null, kept);
  const h = hider([
    "site.example,~free.site.example##+js(rmnt, script, /wall(er)?/i, excludes, keep)",
    "site.example##+js(acs, brickMaker)",
    "site.example##+js(acs, $, adblock)",
    "calm.site.example#@#+js()",
    "##+js(rmnt, script, everywhere)",
  ].join("\n"));
  const { empties, names } = h.forHost("www.site.example").stops! as {
    empties: (text: string) => boolean;
    names: [string, (text: string) => boolean][];
  };
  assert(empties("const x = 'WALLER';"));
  assert(!empties("const x = 'waller'; // keep"));
  assert(!empties("window.brickMaker = 1"), "stops by itself, is not emptied");
  assert(!empties("everywhere"));
  assertEquals(names.map(([n]) => n), ["brickMaker", "$"]);
  assert(names[0][1]("any text"));
  assert(names[1][1]("$('adblock')") && !names[1][1]("$('menu')"));
  assertEquals(h.forHost("calm.site.example").stops, null);
  assertEquals(h.forHost("other.example").stops, null);
  assert(!h.forHost("free.site.example").stops!.empties("waller"));
});

Deno.test("sites whose lists ask to hide less are left alone", () => {
  assertEquals(hidingException("@@||site.example^$generichide"), [
    NO_GENERIC,
    ["site.example"],
  ]);
  assertEquals(hidingException("@@||site.example/page$ehide"), [
    NO_GENERIC | NO_SPECIFIC,
    ["site.example"],
  ]);
  assertEquals(hidingException("@@*$ghide,domain=a.example|~b.example"), [
    NO_GENERIC,
    ["a.example"],
  ]);
  assertEquals(hidingException("@@||site.example^$script"), null);
  const h = hider(
    "@@||site.example^$ghide\nsite.example##.own\n@@||calm.example^$elemhide\ncalm.example##.own",
  );
  assertEquals(h.forHost("www.site.example").generic, false);
  assertEquals(h.forHost("www.site.example").selectors, [".own"]);
  assertEquals(h.forHost("calm.example").selectors, []);
});

Deno.test("a page that is not a list, or half of one, is refused", () => {
  const good = "[Adblock Plus 2.0]\n" + "||ads.example^\n".repeat(50);
  assert(looksLikeList(good));
  assert(looksLikeList("! Title: x\n" + good));
  assert(!looksLikeList(""));
  assert(!looksLikeList("<!doctype html>" + good));
  assert(!looksLikeList("Not found\n" + good));
  assert(!looksLikeList(good, good.length * 3));
});

Deno.test("the sheet keeps one rule per selector: a bad one drops alone", () => {
  assertEquals(
    sheetOf([".a", ".b:unknown()"]),
    ".a{display:none!important}\n.b:unknown(){display:none!important}",
  );
});

Deno.test("the lists come over https, from their authors", () => {
  for (const { url } of LISTS) {
    assert(/^https:\/\/(easylist\.to|ublockorigin\.github\.io)\//.test(url));
  }
  assertEquals(new Set(LISTS.map((l: { id: string }) => l.id)).size, 7);
});
