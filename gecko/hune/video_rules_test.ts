// SPDX-License-Identifier: MPL-2.0
//
// Tests of what Hune takes out of YouTube's answers (#407): which rules of
// the lists are kept (HuneVideoRules.mjs), and the page's own script
// (HuneVideoRules.page.js) on a made-up page. Made-up rules only.
//
//   deno test -A hune/video_rules_test.ts

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  addressPattern,
  VIDEO_HOSTS,
  videoRule,
  videoTable,
} from "./chrome/modules/HuneVideoRules.mjs";

const table = (...lines: string[]) =>
  JSON.parse(videoTable([lines.join("\n")]));

Deno.test("video rules: the forms Hune applies, as data", () => {
  assertEquals(videoRule("+js(set, first.ads, undefined)"), {
    on: "name",
    name: "first",
    take: [["ads"]],
  });
  assertEquals(videoRule("+js(json-prune, a.ads list.[-].x.isAd)"), {
    on: "parse",
    take: [["a", "ads"], ["list", "[-]", "x", "isAd"]],
  });
  assertEquals(
    videoRule("+js(json-prune-fetch-response, ads, , propsToMatch, /player?)"),
    { on: "fetch", url: { text: "/player?" }, take: [["ads"]] },
  );
  assertEquals(
    videoRule(
      "+js(json-prune-xhr-response, ads, , propsToMatch, url:/\\/player(?:\\?.+)?$/)",
    ),
    { on: "xhr", url: { re: "\\/player(?:\\?.+)?$" }, take: [["ads"]] },
  );
  for (
    const [name, on] of [["rpfr", "fetch"], ["replace-xhr-response", "xhr"]]
  ) {
    assertEquals(
      videoRule(`+js(trusted-${name}, '"ads"', '"none"', player?)`),
      {
        on,
        url: { text: "player?" },
        key: "ads",
      },
    );
  }
});

Deno.test("video rules: a wait of the page, shortened", async () => {
  const rule = "+js(nano-stb, [native code], 17000, 0.001)";
  assertEquals(videoRule(rule), {
    on: "timer",
    text: "[native code]",
    delay: 17000,
    by: 0.001,
  });
  await inPage([rule], "", (page) => {
    const set = page.setTimeout as (...a: unknown[]) => unknown;
    const bound = (() => {}).bind(null);
    assertEquals(set(bound, 17000, "x"), [bound, 17, "x"]);
    assertEquals(set(bound, 16000), [bound, 16000]);
    const own = () => {};
    assertEquals(set(own, 17000), [own, 17000]);
    assertEquals(set("code", 17000), ["code", 17000]);
  });
});

Deno.test("video rules: a list can only take something out", () => {
  for (
    const rule of [
      // A value, code, or a change to what the page sends.
      "+js(set, a.b, true)",
      "+js(set, a.b, noopFunc)",
      "+js(trusted-set-constant, a.b, x)",
      "+js(rpnt, script, a, alert(1))",
      "+js(trusted-edit-inbound-object, JSON.stringify, 0, .a+={})",
      "+js(trusted-replace-outbound-text, JSON.stringify, a, b)",
      "+js(trusted-json-edit-fetch-request, .a+={}, /x)",
      "+js(trusted-rpfr, a, <script>, player?)",
      "+js(trusted-rpfr, /ads.*/, , player?)",
      "+js(trusted-rpfr, '\"ads\"', '{\"x\":1}', player?)",
      "+js(nano-stb, x, 17000, 20)",
      "+js(nano-stb, x, *, 0.001)",
      "+js(nano-stb, x, 10, 0.001)",
      "+js(nano-stb, , 17000, 0.001)",
      "+js(nano-stb)",
      // The page itself, or its prototypes.
      "+js(set, first, undefined)",
      "+js(set, Object.prototype.x, undefined)",
      "+js(json-prune, a.__proto__)",
      "+js(json-prune, a.constructor.b)",
      "+js(json-prune, a.[])",
      "+js(json-prune, [-])",
      // Everything of everything, again and again.
      "+js(json-prune, *.*.*.*.a)",
      // Conditions Hune does not read: the rule would do more than meant.
      "+js(json-prune, a.b, needle)",
      "+js(json-prune, a.b, , stack)",
      "+js(json-prune-fetch-response, a, needle, propsToMatch, /x)",
      "+js(json-prune-fetch-response, a)",
      "+js(json-prune-fetch-response, a, , propsToMatch, method:POST)",
      "+js()",
    ]
  ) assertEquals(videoRule(rule), null, rule);
});

Deno.test("video rules: an address pattern runs in a bounded time", () => {
  for (
    const good of ["player?", "/\\/player(\\?|$)/", "/^\\W+$/", "/a[+*]b.+/"]
  ) {
    assert(addressPattern(good), good);
  }
  for (
    const bad of [
      "",
      "/(a+)+$/",
      "/(a|b)*c/",
      "/(?:a){2,}/",
      "/a+b+/",
      "/a.*b{2,}/",
      "/(?=a)b/",
      "/(a)\\1/",
      "/" + "a?".repeat(20) + "a".repeat(20) + "$/",
      "/(a|a)(a|a)(a|a)(a|a)(a|a)$/",
      "/[/",
      "/" + "a".repeat(200) + "/",
    ]
  ) assertEquals(addressPattern(bad), null, bad);
});

Deno.test("video rules: YouTube's pages only, named in full", () => {
  const rule = "+js(json-prune, ads)";
  const kept = (domains: string) => Object.keys(table(domains + "##" + rule));
  assertEquals(kept("youtube.com"), VIDEO_HOSTS.slice(0, 3));
  assertEquals(kept("www.youtube.com,other.example"), ["www.youtube.com"]);
  assertEquals(kept("youtube-nocookie.com"), ["www.youtube-nocookie.com"]);
  for (
    const none of [
      "",
      "*",
      "com",
      "youtube.*",
      "notyoutube.com",
      "youtube.com.example",
      "/youtube/",
      "~youtube.com",
      "tv.youtube.com",
    ]
  ) assertEquals(kept(none), [], none);
});

Deno.test("video rules: exceptions, and a list with too many rules", () => {
  assertEquals(
    table(
      "youtube.com##+js(json-prune, a)",
      "youtube.com##+js(json-prune, b)",
      "youtube.com,~m.youtube.com##+js(json-prune, c)",
      "www.youtube.com#@#+js(json-prune, a)",
      "music.youtube.com#@#+js()",
    ),
    {
      "www.youtube.com": [
        { on: "parse", take: [["b"]] },
        { on: "parse", take: [["c"]] },
      ],
      "m.youtube.com": [
        { on: "parse", take: [["a"]] },
        { on: "parse", take: [["b"]] },
      ],
    },
  );
  const many = Array.from(
    { length: 500 },
    (_, i) => `m.youtube.com##+js(json-prune, a${i})`,
  );
  assertEquals(table(...many)["m.youtube.com"].length, 60);
});

// ------------------------------------------------------- the page's script
const SOURCE = Deno.readTextFileSync(
  path.join(
    path.dirname(path.fromFileUrl(import.meta.url)),
    "chrome/modules/HuneVideoRules.page.js",
  ),
);

interface Page extends Record<string, unknown> {
  fetch: typeof fetch;
}
/** Installs the script in a made-up page; `body`: what every answer holds. */
async function inPage(
  rules: string[],
  body: string,
  run: (page: Page, Xhr: new () => FakeXhr) => unknown,
) {
  class Xhr extends FakeXhr {
    constructor() {
      super(body);
    }
  }
  const page: Page = {
    fetch: () => Promise.resolve(new Response(body, { status: 200 })),
    setTimeout: (...args: unknown[]) => args,
  };
  const parse = JSON.parse;
  try {
    const install = new Function(
      "globalThis",
      "XMLHttpRequest",
      "return " + SOURCE.slice(SOURCE.indexOf("(function")),
    )(page, FakeXhr);
    install(rules.map(videoRule));
    await run(page, Xhr);
  } finally {
    JSON.parse = parse;
    Object.defineProperties(FakeXhr.prototype, FAKE);
  }
}
class FakeXhr {
  #body: string;
  responseType = "";
  constructor(body: string) {
    this.#body = body;
  }
  open(_method: string, _url: string) {}
  get readyState() {
    return 4;
  }
  get responseText() {
    return this.#body;
  }
  get response() {
    return this.#body;
  }
}
Object.defineProperty(FakeXhr.prototype, "responseType", {
  configurable: true,
  get: () => "",
  set() {},
});
const FAKE = Object.getOwnPropertyDescriptors(FakeXhr.prototype);

const ANSWER = JSON.stringify({
  video: "v",
  ads: [1],
  list: [{ x: { isAd: true } }, { x: { id: 2 } }],
  deep: { ads: 1, kept: 1 },
});

Deno.test("page: the names, JSON.parse", async () => {
  await inPage(
    [
      "+js(set, first.ads, undefined)",
      "+js(json-prune, ads list.[-].x.isAd *.gone)",
    ],
    ANSWER,
    (page) => {
      page.first = null;
      assertEquals(page.first, null);
      page.first = { ads: 1, video: "v" };
      assertEquals(page.first, { video: "v" });
      assertEquals(JSON.parse(ANSWER), {
        video: "v",
        list: [{ x: { id: 2 } }],
        deep: { ads: 1, kept: 1 },
      });
      assertEquals(JSON.parse('{"a":{"gone":1,"b":2}}'), { a: { b: 2 } });
      assertEquals(JSON.parse("[1,2]", (_, v) => v === 1 ? 5 : v), [5, 2]);
      assertEquals(JSON.parse("null"), null);
    },
  );
});

Deno.test("page: a value the page has locked does not break the page", async () => {
  await inPage(
    ["+js(set, first.ads, undefined)", "+js(json-prune, ads)"],
    ANSWER,
    (page) => {
      const locked = Object.freeze({ ads: 1, video: "v" });
      page.first = locked;
      assertEquals(page.first, locked);
      const lock = (_: string, v: unknown) => Object.freeze(v);
      assertEquals(JSON.parse('{"ads":1}', lock), { ads: 1 });
    },
  );
});

Deno.test("page: the answers to fetch and XMLHttpRequest, by address", async () => {
  const rules = [
    "+js(json-prune-fetch-response, ads, , propsToMatch, /player?)",
    "+js(trusted-rpfr, '\"ads\"', '\"none\"', /watch?)",
    "+js(json-prune-xhr-response, ads, , propsToMatch, /\\/player$/)",
  ];
  await inPage(rules, ANSWER, async (page, Xhr) => {
    const get = async (what: string | Request) =>
      JSON.parse(await (await page.fetch(what)).text());
    const without = JSON.parse(ANSWER);
    delete without.ads;
    assertEquals(await get("https://y.example/player?a"), without);
    assertEquals(await get(new Request("https://y.example/player?a")), without);
    assertEquals(await get("https://y.example/watch?v=1"), {
      ...without,
      deep: { kept: 1 },
    });
    assertEquals(await get("https://y.example/other"), JSON.parse(ANSWER));
    const xhr = new Xhr();
    xhr.open("GET", "https://y.example/player");
    assertEquals(JSON.parse(xhr.responseText), without);
    assertEquals(JSON.parse(xhr.response), without);
    xhr.open("GET", "https://y.example/other");
    assertEquals(xhr.responseText, ANSWER);
  });
  // Not JSON, or no ads: the very answer the page would have had.
  for (const body of ["<html>", '{"video":1}', ""]) {
    await inPage(rules, body, async (page) => {
      assertEquals(
        await (await page.fetch("https://y.example/player?")).text(),
        body,
      );
    });
  }
});
