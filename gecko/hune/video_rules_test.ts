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
  assertEquals(videoRule("+js(set, first.adSlots, undefined)"), {
    on: "name",
    name: "first",
    take: [["adSlots"]],
  });
  assertEquals(videoRule("+js(json-prune, a.adSlots list.[-].x.isAd)"), {
    on: "parse",
    take: [["a", "adSlots"], ["list", "[-]", "x", "isAd"]],
  });
  assertEquals(
    videoRule(
      "+js(json-prune-fetch-response, adSlots, , propsToMatch, /player?)",
    ),
    { on: "fetch", url: { text: "/player?" }, take: [["adSlots"]] },
  );
  assertEquals(
    videoRule(
      "+js(json-prune-xhr-response, adSlots, , propsToMatch, url:/\\/player(?:\\?.+)?$/)",
    ),
    { on: "xhr", url: { re: "\\/player(?:\\?.+)?$" }, take: [["adSlots"]] },
  );
  for (
    const [name, on] of [["rpfr", "fetch"], ["replace-xhr-response", "xhr"]]
  ) {
    assertEquals(
      videoRule(`+js(trusted-${name}, '"adSlots"', '"none"', player?)`),
      {
        on,
        url: { text: "player?" },
        key: "adSlots",
      },
    );
  }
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
      "+js(trusted-rpfr, '\"adSlots\"', '{\"x\":1}', player?)",
      // One of the page's own waits.
      "+js(nano-stb, [native code], 17000, 0.001)",
      // The page itself, or its prototypes.
      "+js(set, first, undefined)",
      "+js(set, Object.prototype.x, undefined)",
      "+js(json-prune, a.__proto__)",
      "+js(json-prune, a.constructor.b)",
      "+js(json-prune, a.[])",
      "+js(json-prune, [-])",
      // Everything of everything, again and again.
      "+js(json-prune, [].[].adSlots)",
      "+js(json-prune, *.adSlots)",
      "+js(json-prune, {}.adSlots)",
      // Anything that is not an ad's name.
      "+js(json-prune, context.client.visitorData)",
      "+js(json-prune, adSlots videoDetails)",
      "+js(set, first.videoDetails, undefined)",
      "+js(json-prune-xhr-response, streamingData, , propsToMatch, /player)",
      "+js(trusted-rpfr, '\"streamingData\"', '\"none\"', player?)",
      "+js(json-prune, important)",
      // The whole answer, for the ads it holds.
      "+js(json-prune, [-].playerResponse.adSlots)",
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
    const good of [
      "player?",
      "/\\/player(\\?|$)/",
      "/^\\W+$/",
      "/\\/player(?:\\?.+)?$/",
    ]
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
      "/a?a?a?a?a{0,999}b/",
      "/a{0,999}b/",
      "/^x|a{0,999}b/",
    ]
  ) assertEquals(addressPattern(bad), null, bad);
});

Deno.test("video rules: YouTube's pages only, named in full", () => {
  const rule = "+js(json-prune, adSlots)";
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

Deno.test("video rules: the exceptions of the lists", () => {
  const [a, b, c] = ["playerAds", "adPlacements", "adSlots"]
    .map((name) => `+js(json-prune, ${name})`);
  assertEquals(
    table(
      "youtube.com##" + a,
      "youtube.com##" + b,
      "youtube.com,~m.youtube.com##" + c,
      "www.youtube.com#@#" + a,
      "music.youtube.com#@#+js()",
    ),
    {
      "www.youtube.com": [b, c].map(videoRule),
      "m.youtube.com": [a, b].map(videoRule),
    },
  );
  // Wider than a rule may be: every site, any ending.
  const left = (...exceptions: string[]) =>
    Object.keys(table("youtube.com##" + a, ...exceptions));
  for (const wide of ["", "*", "com", "youtube.*", "other.example,youtube.*"]) {
    assertEquals(left(wide + "#@#" + a), [], wide);
    assertEquals(left(wide + "#@#+js()"), [], wide);
    assertEquals(left(wide + "#@#" + b), VIDEO_HOSTS.slice(0, 3), wide);
  }
  assertEquals(left("m.youtube.*#@#" + a), [
    "www.youtube.com",
    "music.youtube.com",
  ]);
  assertEquals(left("~m.youtube.com#@#" + a), ["m.youtube.com"]);
  assertEquals(left("notyoutube.*,other.example#@#" + a).length, 3);
});

Deno.test("video rules: a list with too many rules, or too wide ones", () => {
  const count = (make: (i: number) => string) =>
    table(
      ...Array.from({ length: 500 }, (_, i) => "m.youtube.com##" + make(i)),
    )["m.youtube.com"].length;
  assertEquals(count((i) => `+js(json-prune, a${i}.adSlots)`), 60);
  const many = (i: number, step: string) =>
    Array.from({ length: 10 }, (_, k) => `${step}.a${i}x${k}.adSlots`).join(
      " ",
    );
  assertEquals(count((i) => `+js(json-prune, ${many(i, "b")})`), 12);
  const wide = (i: number) => `[].a${i}.adSlots [].b${i}.adSlots`;
  assertEquals(count((i) => `+js(json-prune, ${wide(i)})`), 2);
  assertEquals(
    count((i) =>
      `+js(json-prune-fetch-response, ${wide(i)}, , propsToMatch, /p)`
    ),
    10,
  );
  assertEquals(
    count((i) => `+js(trusted-rpfr, '"adSlots"', '"none"', player${i}?)`),
    20,
  );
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
    fetch: (what: URL | RequestInfo) =>
      Promise.resolve(Object.defineProperties(
        new Response(body, { status: 200 }),
        {
          url: { value: what instanceof Request ? what.url : `${what}` },
          type: { value: "basic" },
          redirected: { value: true },
        },
      )),
  };
  const parse = JSON.parse;
  try {
    const install = new Function(
      "globalThis",
      "XMLHttpRequest",
      "return " + SOURCE.slice(SOURCE.indexOf("(function")),
    )(page, FakeXhr);
    install(rules.map(videoRule).filter(Boolean));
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
  adSlots: [1],
  list: [{ x: { isAd: true } }, { x: { id: 2 } }],
  deep: { adSlots: 1, kept: 1 },
});

Deno.test("page: the names, JSON.parse", async () => {
  await inPage(
    [
      "+js(set, first.adSlots, undefined)",
      "+js(json-prune, adSlots list.[-].x.isAd [].playerAds)",
    ],
    ANSWER,
    (page) => {
      page.first = null;
      assertEquals(page.first, null);
      page.first = { adSlots: 1, video: "v" };
      assertEquals(page.first, { video: "v" });
      assertEquals(JSON.parse(ANSWER), {
        video: "v",
        list: [{ x: { id: 2 } }],
        deep: { adSlots: 1, kept: 1 },
      });
      assertEquals(JSON.parse('[{"playerAds":1,"b":2}]'), [{ b: 2 }]);
      // Marked, but not as an ad: the entry stays.
      const marks = [false, "false", 0, null, true, "true"];
      assertEquals(
        JSON.parse(
          JSON.stringify({ list: marks.map((isAd) => ({ x: { isAd } })) }),
        ),
        { list: marks.slice(0, 4).map((isAd) => ({ x: { isAd } })) },
      );
      assertEquals(JSON.parse("[1,2]", (_, v) => v === 1 ? 5 : v), [5, 2]);
      assertEquals(JSON.parse("null"), null);
    },
  );
});

Deno.test("page: what the page is about to send keeps all but ads", async () => {
  const body = {
    context: { client: { visitorData: "v" } },
    videoId: "x",
    playbackContext: { signature: 1 },
  };
  await inPage(
    [
      "+js(json-prune, context.client.visitorData)",
      "+js(json-prune, playbackContext)",
      "+js(json-prune, adSlots)",
    ],
    "",
    () => {
      assertEquals(JSON.parse(JSON.stringify(body)), body);
      assertEquals(JSON.parse(JSON.stringify({ ...body, adSlots: 1 })), body);
    },
  );
});

Deno.test("page: a cleaned answer and its copies say the same of themselves", async () => {
  const url = "https://y.example/player?a";
  await inPage(
    ["+js(json-prune-fetch-response, adSlots, , propsToMatch, /player?)"],
    ANSWER,
    async (page) => {
      const made = await page.fetch(url);
      const copy = made.clone();
      for (const r of [made, copy, copy.clone()]) {
        assertEquals([r.url, r.type, r.redirected, r.status], [
          url,
          "basic",
          true,
          200,
        ]);
        assertEquals("adSlots" in JSON.parse(await r.text()), false);
      }
    },
  );
});

Deno.test("page: a value the page has locked does not break the page", async () => {
  await inPage(
    ["+js(set, first.adSlots, undefined)", "+js(json-prune, adSlots)"],
    ANSWER,
    (page) => {
      const locked = Object.freeze({ adSlots: 1, video: "v" });
      page.first = locked;
      assertEquals(page.first, locked);
      const lock = (_: string, v: unknown) => Object.freeze(v);
      assertEquals(JSON.parse('{"adSlots":1}', lock), { adSlots: 1 });
    },
  );
});

Deno.test("page: the answers to fetch and XMLHttpRequest, by address", async () => {
  const rules = [
    "+js(json-prune-fetch-response, adSlots, , propsToMatch, /player?)",
    "+js(trusted-rpfr, '\"adSlots\"', '\"none\"', /watch?)",
    "+js(json-prune-xhr-response, adSlots, , propsToMatch, /\\/player$/)",
  ];
  await inPage(rules, ANSWER, async (page, Xhr) => {
    const get = async (what: string | Request) =>
      JSON.parse(await (await page.fetch(what)).text());
    const without = JSON.parse(ANSWER);
    delete without.adSlots;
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
