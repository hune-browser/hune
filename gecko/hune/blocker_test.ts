// SPDX-License-Identifier: MPL-2.0
//
// Tests of Hune's blocker without Gecko (hune/chrome/modules/
// HuneBlockerCore.mjs, the very file the worker and pages load): what is
// kept of a filter list, what is left out, and what a page is told to hide.
// Made-up rules only: no list is copied here. At the end, the module that
// downloads and tries the lists, over several starts (hune/blocker-fake.ts).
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
  ORDINARY_PAGE,
  OWN,
  patternReach,
  readText,
  roomRule,
  rulesOf,
  safeSelector,
  scriptArguments,
  scriptRule,
  sheetOf,
  siteKeys,
  splitSelector,
} from "./chrome/modules/HuneBlockerCore.mjs";
import { launch, newProfile, TRIED, USED } from "./blocker-fake.ts";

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

Deno.test("an exception made for a stand-in script goes with it, in a language's list only", () => {
  const texts = [
    "||ads.example^\n",
    [
      "@@||ads.example/a.js$domain=one.example",
      "||ads.example/a.js$script,redirect=noop.js,important,domain=one.example",
      "@@||ads.example/b.gif",
      "||ads.example/b.gif$redirect=noop.txt,important,image",
      // Not the same sites, not `important`: the exception counts.
      "@@||ads.example/a.js$domain=two.example",
      "@@||ads.example/c.js$domain=one.example",
      "||ads.example/c.js$script,redirect=noop.js,domain=one.example",
      "",
    ].join("\n"),
  ];
  const kept = (langs: string[]) =>
    compile(texts, langs).network.split("\n")
      .filter((r: string) => r.includes("ads.example"));
  assertEquals(kept(["", "fr"]), [
    "||ads.example^",
    "@@||ads.example/a.js$domain=two.example",
    "@@||ads.example/c.js$domain=one.example",
  ]);
  // In a list for everyone, the exception stays.
  assertEquals(kept([]), [
    "||ads.example^",
    "@@||ads.example/a.js$domain=one.example",
    "@@||ads.example/b.gif",
    "@@||ads.example/a.js$domain=two.example",
    "@@||ads.example/c.js$domain=one.example",
  ]);
});

Deno.test("a rule that would block nearly everything is refused", () => {
  for (const rule of ["*", "||", "^", "*$script", "||a^", "|h", "/*$image"]) {
    assertEquals(networkRule(rule), null, rule);
  }
  // An exception that wide only blocks less.
  assertEquals(networkRule("@@*$image"), "@@*$image");
});

Deno.test("the tools that ask for consent are let through, whatever the lists say", () => {
  const { network } = compile(["/gtm.js\n||ads.example^\n"]);
  const rules = network.trim().split("\n");
  assertEquals(rules, ["/gtm.js", "||ads.example^", ...OWN]);
  for (const rule of OWN) {
    assert(rule.startsWith("@@||"), rule);
    assertEquals(networkRule(rule), rule);
  }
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
      ".ab)(",
      ".a), (.b",
      ".a[b)",
      ".a[b=(c]d)]",
      ".a:is(.b",
    ]
  ) assert(!safeSelector(bad), bad);
  // Class names with signs in them, as Tailwind's: for a site's own rules.
  for (
    const named of [
      ".h-\\[250px\\]",
      ".lg\\:w-billboard",
      ".group\\/ads > .a",
      '[data-context*="\\"promoted\\":true"]',
      '[data-context*="\\"promoted\\":\\"yes\\""]',
    ]
  ) {
    assert(safeSelector(named), named);
    assert(!safeSelector(named, true), named);
  }
  for (
    const bad of [
      ".a\\",
      ".a\\\n{color:red}",
      ".a\\7b",
      ".a\\}",
      ".a\\[}",
      ".a\\:x:has-text(Ad)",
      "body\\",
      '[a="\\"]',
      '.a[b="\\\\"}]',
      ".x\\:y, body",
      // An escape in the name of a pseudo-class: Gecko reads ":-moz-any(body)".
      ":\\-moz-any(body)",
      ":\\-webkit-any(html)",
      ".a :\\-moz-any(.b)",
      "::\\-moz-x",
      `[a='"'] :\\-moz-any(body)[b='"']`,
    ]
  ) assert(!safeSelector(bad), bad);
  assertEquals(splitSelector('.a, .b:is(.c, .d), [t="x,y"]'), [
    ".a",
    ".b:is(.c, .d)",
    '[t="x,y"]',
  ]);
});

Deno.test("a rule with its brackets in disorder is left out, the others stay", () => {
  const h = hider(
    "##.ab)(\n##.ad[x)\n##.ad\nsite.example##.b)(\nsite.example##.c",
  );
  assertEquals(h.forToken(".ab"), []);
  assertEquals(h.forToken(".ad"), [".ad"]);
  assertEquals(h.forHost("site.example", "example").selectors, [".c"]);
});

Deno.test("a selector for every site must single out what it hides", () => {
  for (
    const good of [
      ".ad",
      "#ad > div",
      "ad-slot",
      'a[href^="https://ads.example/"]',
      "[data-ad-slot]",
      '[data-block-type="ad"]',
      "div:has(> .ad)",
      ":is(.ad, #ad)",
      "div:not(.x) > .ad",
    ]
  ) assert(safeSelector(good, true), good);
  for (
    const page of [
      ":is(body)",
      ":where(html)",
      "div, :is(.ad, body)",
      ".site :is(main)",
      ":not(html)",
      ":not(.zz):not(.yy)",
    ]
  ) assert(!safeSelector(page), page);
  for (
    const wide of [
      "[class]",
      "[id]",
      '[class*="a"]',
      '[href^="/"]',
      '[lang="en"]',
      "[aria-label]",
      "div:not(.zz)",
      "div > p",
      "p:first-child",
      "div:has(.ad)",
      "div:has(> p)",
      ":is(.ad, p)",
    ]
  ) assert(!safeSelector(wide, true), wide);
  // One site may name its own things so.
  assert(safeSelector("div > p"));
  const h = hider("##:is(body)\n##[class]\nsite.example##div > p\n##.ad");
  assertEquals(h.always(), []);
  assertEquals(h.forHost("site.example", "example").selectors, ["div > p"]);
  assert(!/<script[^>]*>[^<]/.test(ORDINARY_PAGE));
});

Deno.test("a rule on scripts is for a site, never for a whole suffix", () => {
  assertEquals(siteKeys("a.b.co.uk", "co.uk"), [
    "a.b.co.uk",
    "a.b.*",
    "b.co.uk",
    "b.*",
  ]);
  assertEquals(siteKeys("localhost", ""), ["localhost"]);
  const h = hider([
    "com##+js(rmnt, script, /./)",
    "co.uk##+js(rmnt, script, /./)",
    "www.*##+js(rmnt, script, /./)",
    "shop.*##+js(rmnt, script, wall)",
    "news.co.uk##+js(rmnt, script, wall)",
  ].join("\n"));
  assertEquals(h.forHost("www.any.com", "com").stops, null);
  assertEquals(h.forHost("www.any.co.uk", "co.uk").stops, null);
  for (const site of ["www.shop.co.uk", "news.co.uk"]) {
    const { stops } = h.forHost(site, "co.uk");
    assert(stops!.empties("wall") && !stops!.empties("menu"), site);
  }
});

Deno.test("patterns that could keep a page busy are refused", () => {
  for (
    const [pattern, reach] of [
      ["adblock|wall(er)?", 0],
      ["ads?Block", 0],
      ["\\(async\\s*\\(\\)\\s*=>", 0],
      ["\\w{4,13}", 0],
      ["window\\['(?:\\\\x[0-9a-f]{2}){2}", 0],
      ["==undefined.*body", 1],
      ["pushState[\\s\\S]+popstate", 1],
      ["\\(async\\s*\\(\\)\\s*=>\\s*\\{\\s*try\\s*\\{\\s*(const|var)", 1],
      ["a(b|c|d)e(f|g)(h|i)", 0],
      ["ad(?:s|vert)?-(?:top|side)", 0],
    ] as const
  ) assertEquals(patternReach(pattern), reach, pattern);
  for (
    const bad of [
      "(a+)+$",
      "(a|a)*b",
      "(a*){2}",
      "(ab)\\1",
      "a.*b.*c",
      "\\s*\\s*x",
      "a?a?a?a?aaaa",
      "\\w+x",
      ".*",
      "(?:a|a)".repeat(40),
      "(?:a|a)".repeat(5),
      "(?:a|a){9}",
      "((ab?){9}){9}",
      "wall" + "\\s*\\n".repeat(9),
      "wall" + "\\s* ".repeat(9),
      "wall" + "\\s*\\B".repeat(9),
      "wall" + "\\s*\\x20".repeat(9),
      "wall" + "\\s*\\ ".repeat(6) + "z",
      "wall" + "\\s*\\\u00a0".repeat(6) + "z",
      "(?:\\s*x)",
      " \\s*x",
      "x".repeat(501),
    ]
  ) {
    assertEquals(patternReach(bad), null, bad);
    assertEquals(scriptRule(`+js(rmnt, script, /${bad}/)`), null, bad);
  }
  // A rule whose exception is refused is refused too.
  assertEquals(scriptRule("+js(rmnt, script, wall, excludes, /(a+)+/)"), null);
  assertEquals(scriptRule(`+js(rmnt, script, ${"x".repeat(501)})`), null);
  // Very long scripts are left alone, sooner for a pattern that looks far.
  const h = hider(
    "a.example##+js(rmnt, script, wall)\nb.example##+js(rmnt, script, /wall.*up/)",
  );
  const a = h.forHost("a.example", "example").stops!;
  const b = h.forHost("b.example", "example").stops!;
  const long = "wall up" + " ".repeat(100_000);
  assert(a.empties(long) && !b.empties(long) && b.empties("wall up"));
  assert(!a.empties("wall" + " ".repeat(1_000_000)));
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
  const { empties, names } = h.forHost("www.site.example", "example")
    .stops! as {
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
  assertEquals(h.forHost("calm.site.example", "example").stops, null);
  assertEquals(h.forHost("other.example", "example").stops, null);
  assert(!h.forHost("free.site.example", "example").stops!.empties("waller"));
});

Deno.test("an argument whose quote never closes is read at once", () => {
  const start = performance.now();
  scriptArguments('"' + "\\".repeat(40));
  const took = performance.now() - start;
  assert(took < 500, took + " ms");
  assertEquals(scriptArguments(`rmnt, "a\\"b, c", 'd'`), [
    "rmnt",
    'a\\"b, c',
    "d",
  ]);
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
  // Nor a list grown out of measure: the true one would then look cut.
  assert(!looksLikeList(good, good.length / 3));
  for (const known of [good.length / 1.9, good.length * 1.9]) {
    assert(looksLikeList(good, known), "a step back stays possible");
  }
  assert(!looksLikeList(good + " ".repeat(10_000_000)));
  // The two made for a time can lose most of their rules, not the others.
  const short = LISTS.filter((l: { shrinks?: boolean }) =>
    looksLikeList(good, good.length * 5, l.shrinks)
  );
  assertEquals(short.map((l: { id: string }) => l.id), [
    "ublock-unbreak",
    "ublock-quick-fixes",
  ]);
  assert(!looksLikeList("", good.length, true));
  assert(!looksLikeList(good, good.length / 3, true));
});

Deno.test("an answer is read up to a limit, not to its end", async () => {
  const text = (max?: number, times = 3) => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent++ === times) c.close();
        else c.enqueue(new TextEncoder().encode("é".repeat(500)));
      },
    }, { highWaterMark: 0 });
    return readText(new Response(body), max).then(
      (t: string) => [t.length, sent],
      (e: Error) => [e.message, sent],
    );
  };
  assertEquals(await text(), [1500, 4]);
  assertEquals(await text(2500, Infinity), ["too large", 3]);
});

Deno.test("the room above a page: two styles in pixels, on a named site only", () => {
  for (
    const [rule, want] of [
      [".main:style(margin-top: 10px!important;)", ["margin-top", "10px"]],
      ["#a > .b:style(padding-top:0 !important)", ["padding-top", "0"]],
      [".a:style(margin-top: 0px)", ["margin-top", "0px"]],
    ] as const
  ) {
    assertEquals(roomRule(rule), [rule.split(":style")[0], want.join(":")]);
  }
  for (
    const rule of [
      ".a:style(margin-top: -10px !important)",
      ".a:style(margin-top: 100px !important)",
      ".a:style(margin-top: 10vh !important)",
      ".a:style(margin-top: calc(1px))",
      ".a:style(margin-top: 10px; position: fixed)",
      ".a:style(margin-top: 10px} * {color: red)",
      ".a:style(margin: 10px)",
      ".a:style(height: 0px)",
      ".a:style(background: url(https://ads.example/))",
      ".a{}.b:style(margin-top: 10px)",
      ".a:has-text(x):style(margin-top: 10px)",
      "body:style(margin-top: 0px)",
      ".a",
    ]
  ) assertEquals(roomRule(rule), null, rule);
  const h = hider(
    "site.example##.a:style(margin-top: 10px !important;)\n" +
      "site.example##.b\n" +
      "sub.site.example#@#.a:style(margin-top: 10px !important;)\n" +
      "##.c:style(margin-top: 10px !important;)",
  );
  assertEquals(
    sheetOf(h.forHost("site.example", "example").selectors),
    ".a{margin-top:10px!important}\n.b{display:none!important}",
  );
  assertEquals(h.forHost("sub.site.example", "example").selectors, [".b"]);
  assertEquals(h.forToken(".c"), []);
});

Deno.test("the sheet keeps one rule per selector: a bad one drops alone", () => {
  assertEquals(
    sheetOf([".a", ".b:unknown()"]),
    ".a{display:none!important}\n.b:unknown(){display:none!important}",
  );
});

Deno.test("the lists come over https, from their authors", () => {
  for (const { url } of LISTS) {
    assert(
      /^https:\/\/(easylist\.to|ublockorigin\.github\.io|filters\.adtidy\.org)\//
        .test(url),
    );
  }
  assertEquals(new Set(LISTS.map((l: { id: string }) => l.id)).size, 8);
});

// ------------------------------------------------------ over several starts
const EASY = "easylist.txt";
const QUICK = "quick-fixes.min.txt";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const names = LISTS.map(({ url }: { url: string }) => url.split("/").at(-1)!);
const list = (rules: string, comments = 40) =>
  "! Title: made up\n" + "! ........\n".repeat(comments) + rules + "\n";
/** Every list, each with a host of its own, and `more`. */
const net = (more: Record<string, string> = {}) => ({
  ...Object.fromEntries(
    names.map((name: string, i: number) => [name, list(`||ads${i}.example^`)]),
  ),
  ...more,
});
/** The time of the next check has come for every list. */
function due({ files }: ReturnType<typeof newProfile>) {
  const state = JSON.parse(files.get("profile/hune-blocker/state.json")!);
  for (const one of Object.values(state.lists)) {
    (one as { checked: number }).checked = 0;
  }
  files.set("profile/hune-blocker/state.json", JSON.stringify(state));
}

for (
  const [when, host, known] of [
    ["on trial", "crash.example", true],
    ["on trial, in a new profile", "crash.example", false],
    ["once put to use", "crash-in-use.example", true],
  ] as const
) {
  Deno.test(`a new list that ends Hune ${when} does it twice, not more`, async () => {
    const profile = newProfile();
    if (known) {
      assertEquals(await (await launch(profile, net())).next(), 6 * HOUR);
      due(profile);
    }
    const bad = net({
      [EASY]: list(`||${host}^`),
      [QUICK]: list("||new.example^"),
    });
    const ends: unknown[] = [];
    let hune;
    for (let i = 0; i < 5; i++) {
      hune = await launch(profile, bad);
      ends.push(await hune.next());
    }
    assertEquals(ends, ["crash", "crash", 6 * HOUR, 6 * HOUR, 6 * HOUR]);
    assertEquals(hune!.state(), known || host === "crash.example" ? "on" : "");
    assert(!hune!.rules().includes(host));
    assertEquals(hune!.rules().includes("||ads0.example^"), known);
    // One at a time, the others came through.
    if (host === "crash.example") {
      assert(hune!.rules().includes("||new.example^"));
    }
    // Its authors mend it.
    if (profile.files.has("profile/hune-blocker/state.json")) due(profile);
    hune = await launch(
      profile,
      net({
        [EASY]: list("||mended.example^"),
        [QUICK]: list("||new.example^"),
      }),
    );
    assertEquals(await hune.next(), 6 * HOUR);
    assert(hune.rules().includes("||mended.example^"));
  });
}

Deno.test("turned off and on while bad lists are tried, the blocker stays on", async () => {
  const profile = newProfile();
  await (await launch(profile, net())).next();
  due(profile);
  const hune = await launch(profile, net({ [EASY]: list("||jquery.com^") }));
  const hold = (pref: string) => {
    const { promise, resolve } = Promise.withResolvers<void>();
    hune.gates.set(pref, promise);
    return resolve;
  };
  const trial = hold(TRIED);
  while (!hune.trying()) await new Promise((r) => setTimeout(r, 5));
  const restart = hold(USED);
  hune.set("hune.blocker.enabled", false);
  assertEquals(hune.rules(), "");
  hune.set("hune.blocker.enabled", true);
  await new Promise((r) => setTimeout(r, 50));
  assert(hune.rules().includes("||ads0.example^"), "started again");
  trial();
  await new Promise((r) => setTimeout(r, 50));
  assert(hune.rules().includes("||ads0.example^"), "the end of the trial");
  restart();
  await new Promise((r) => setTimeout(r, 50));
  assertEquals(hune.state(), "on");
});

Deno.test("a rule Gecko cannot look for holds back its list, not the others", async () => {
  const profile = newProfile();
  await (await launch(profile, net())).next();
  due(profile);
  const hune = await launch(
    profile,
    net({
      [EASY]: list("||new-easy.example^\n##.gecko-throws"),
      [QUICK]: list("||new-quick.example^"),
    }),
  );
  await hune.next();
  assertEquals(hune.state(), "on");
  assert(hune.rules().includes("||new-quick.example^"));
  assert(!hune.rules().includes("||new-easy.example^"));
  assert(hune.rules().includes("||ads0.example^"));
});

Deno.test("a list missing from the first download is asked for again soon", async () => {
  const profile = newProfile();
  const some: Record<string, string> = net();
  delete some[QUICK];
  const hune = await launch(profile, some);
  assertEquals(await hune.next(), 10 * MINUTE);
  assertEquals(hune.state(), "on");
  // Less and less often: its address may be gone for good.
  assertEquals(await hune.wait(), 20 * MINUTE);
  some[QUICK] = list("||late.example^");
  assertEquals(await hune.wait(), 6 * HOUR);
  assert(hune.rules().includes("||late.example^"));
  // Known already, a list that does not answer can wait.
  delete some[QUICK];
  due(profile);
  assertEquals(await hune.wait(), 6 * HOUR);
  assert(hune.rules().includes("||late.example^"));
});

Deno.test("quick fixes can lose most of their rules, EasyList cannot", async () => {
  const profile = newProfile();
  const long = (host: string) => list(`||${host}^`, 400);
  await (await launch(
    profile,
    net({
      [EASY]: long("old-easy.example"),
      [QUICK]: long("old-quick.example"),
    }),
  )).next();
  due(profile);
  const hune = await launch(
    profile,
    net({ [EASY]: list("||cut.example^"), [QUICK]: list("||short.example^") }),
  );
  await hune.next();
  assert(hune.rules().includes("||old-easy.example^"));
  assert(!hune.rules().includes("||cut.example^"));
  assert(hune.rules().includes("||short.example^"));
  assert(!hune.rules().includes("||old-quick.example^"));
});

Deno.test("closed while it reads its rules, Hune keeps them", async () => {
  const profile = newProfile();
  await (await launch(profile, net())).next();
  const hune = await launch(profile, {});
  const { promise, reject } = Promise.withResolvers<void>();
  hune.gates.set(USED, promise);
  await new Promise((r) => setTimeout(r, 50));
  hune.close();
  reject(new Error("the engine is shutting down"));
  await new Promise((r) => setTimeout(r, 50));
  assertEquals(profile.prefs.get("hune.blocker.build"), 1);
  const after = await launch(profile, {});
  await after.next();
  assertEquals(after.state(), "on");
  assert(after.rules().includes("||ads0.example^"));
});

const FRENCH = "16.txt";
const FRENCH_COPY = "profile/hune-blocker/adguard-french.txt.lz4";

Deno.test("a language's list: read in that language only, gone with it", async () => {
  const profile = newProfile();
  const standIn = (host: string) =>
    `@@||${host}/a.js\n||${host}/a.js$script,redirect=noop.js,important`;
  const lists = net({
    [EASY]: list("||ads0.example^\n" + standIn("every.example")),
    [FRENCH]: list("||pub.example^\n" + standIn("ads0.example")),
  });
  const hune = await launch(profile, lists);
  assertEquals(await hune.next(), 6 * HOUR);
  assert(!hune.asked.includes(FRENCH), "asked for in English");
  assert(!hune.rules().includes("||pub.example^"));
  const comes = async (change: Parameters<typeof hune.speak>[0]) => {
    hune.asked.length = 0;
    assertEquals(await hune.speak(change), 6 * HOUR);
    // It alone is downloaded: the others are not due.
    assertEquals(hune.asked, [FRENCH]);
    assert(hune.rules().includes("||pub.example^"));
    assert(hune.rules().includes("||ads0.example^"));
    assert(!hune.rules().includes("@@||ads0.example/a.js"));
    assert(hune.rules().includes("@@||every.example/a.js"));
    assert(profile.files.has(FRENCH_COPY));
  };
  const goes = async (change: Parameters<typeof hune.speak>[0]) => {
    hune.asked.length = 0;
    assertEquals(await hune.speak(change), 6 * HOUR);
    assertEquals(hune.asked, []);
    assert(!hune.rules().includes("||pub.example^"));
    assert(hune.rules().includes("||ads0.example^"));
    assert(!profile.files.has(FRENCH_COPY));
    assertEquals(hune.state(), "on");
  };
  /** A change that brings no list and takes none: no new build. */
  const same = async (change: Parameters<typeof hune.speak>[0]) => {
    const rules = hune.rules();
    assertEquals(await hune.speak(change), 6 * HOUR);
    assertEquals(hune.rules(), rules);
  };
  await comes({ appLocaleAsBCP47: "fr" });
  await goes({ appLocaleAsBCP47: "en-US" });
  await comes({ acceptLanguages: "en-US, fr-CA" });
  await same({ appLocaleAsBCP47: "de" });
  await goes({ acceptLanguages: "en-US, en" });
  await same({ appLocaleAsBCP47: "ar" });
});

Deno.test("a language changed during a check: its list comes after it", async () => {
  const profile = newProfile();
  const lists = net({ [FRENCH]: list("||pub.example^") });
  const hune = await launch(profile, lists);
  const { promise, resolve } = Promise.withResolvers<void>();
  hune.gates.set(TRIED, promise);
  while (!hune.trying()) await new Promise((r) => setTimeout(r, 5));
  hune.speak({ appLocaleAsBCP47: "fr" });
  resolve();
  await hune.next();
  while (!hune.rules().includes("||pub.example^")) {
    await new Promise((r) => setTimeout(r, 5));
  }
});

Deno.test("a language's list that fails holds back no other", async () => {
  for (const known of [true, false]) {
    for (
      const [bad, wait] of [
        ["", 10 * MINUTE],
        ["<!doctype html>" + "<p>wifi login</p>".repeat(99), 10 * MINUTE],
        [list("||jquery.com^"), 6 * HOUR],
        [list("##.gecko-throws"), 6 * HOUR],
      ] as const
    ) {
      const profile = newProfile();
      if (known) {
        // The lists a Hune without this one left.
        await (await launch(profile, net())).next();
        due(profile);
      }
      const hune = await launch(
        profile,
        net({ [EASY]: list("||new-easy.example^"), [FRENCH]: bad }),
        "fr",
      );
      assertEquals(await hune.next(), wait);
      assertEquals(hune.state(), "on");
      assert(hune.rules().includes("||new-easy.example^"));
      assert(hune.rules().includes("||ads6.example^"));
      assert(!hune.rules().includes("||jquery.com^"));
      assert(!profile.files.has(FRENCH_COPY));
    }
  }
});

Deno.test("an update from a Hune without a language's list: the others go on", async () => {
  const profile = newProfile();
  await (await launch(profile, net())).next();
  const hune = await launch(
    profile,
    net({ [FRENCH]: list("||pub.example^") }),
    "fr",
  );
  const { promise, resolve } = Promise.withResolvers<void>();
  hune.gates.set(TRIED, promise);
  while (!hune.trying()) await new Promise((r) => setTimeout(r, 5));
  assertEquals(hune.state(), "on");
  assert(hune.rules().includes("||ads0.example^"));
  assert(!hune.rules().includes("||pub.example^"));
  assertEquals(hune.asked, [FRENCH]);
  resolve();
  await hune.next();
  assert(hune.rules().includes("||pub.example^"));
  assert(hune.rules().includes("||ads0.example^"));
});
