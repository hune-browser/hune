// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the ads YouTube's videos bring as data (#407,
// docs/blocker.md), on a made-up page at YouTube's address and a made-up
// list, served by this machine only.
//   blocker-video   the ads are out of what the page writes, parses and
//                   receives (fetch, XMLHttpRequest), the rest is there; its
//                   own waits are left alone; the page asks for exactly the same
//                   things as without Hune; an embedded player too; left
//                   alone: another site (its process does not even read
//                   YouTube's part), a site turned off from the shield, the
//                   blocker off

import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const FILE = "hune/chrome/modules/HuneVideoRules.page.js";
const PLAYER = "www.youtube.com";
const OTHER = "site.example";

const LIST = `[Adblock Plus 2.0]
! Title: made up for hune/qa-blocker-video.ts
${"! ............................................\n".repeat(8)}
${PLAYER}##+js(set, qaInitial.adSlots, undefined)
youtube.com##+js(json-prune, adSlots)
${PLAYER}##+js(json-prune-fetch-response, adSlots [].adSlots, , propsToMatch, /\\/player(\\?|$)/)
${PLAYER}##+js(trusted-rpfr, '"playerAds"', '"none"', /watch?)
${PLAYER}##+js(json-prune-xhr-response, adSlots, , propsToMatch, /player)
${PLAYER}##+js(nano-stb, [native code], 17000, 0.001)
${OTHER},*,com##+js(json-prune, adSlots)
${PLAYER}##+js(set, qaTitle.text, 'changed')
${PLAYER}##+js(json-prune, context.client)
${PLAYER}##+js(json-prune-xhr-response, video, , propsToMatch, /player)
${PLAYER}##+js(rpnt, script, qa, document.title='code')
`;

const DATA = {
  video: "v",
  adSlots: ["ad"],
  playerAds: ["ad"],
  nested: { adSlots: 1 },
};

/** What the page saw, one line each. */
const PAGE = `<!doctype html><meta charset=utf-8><title>page</title>
<script>var qaInitial = ${
  JSON.stringify(DATA)
}; var qaTitle = { text: "own" };</script>
<script>
const seen = {};
const keys = (v) => Object.keys(v).join(" ");
seen.written = keys(qaInitial) + "|" + qaTitle.text;
seen.parsed = keys(JSON.parse('${JSON.stringify(DATA)}'));
const ask = (name, method) => new Promise((done) => {
  const x = new XMLHttpRequest();
  x.open(method, "/api/" + name + "?x");
  x.responseType = method === "PUT" ? "json" : "";
  x.onload = () => done(keys(typeof x.response === "string" ? parse(x.responseText) : x.response));
  x.send("body");
});
// The parser without Hune's rule: what the answer itself held.
const parse = (text) => { let v; eval("v = (" + text + ")"); return v; };
const text = async (r) => parse(await (await r).text());
Promise.all([
  text(fetch("/api/player?x", { method: "POST", body: "body", headers: { "x-qa": "1" } })),
  text(fetch(new Request("/api/player?y", { method: "POST", body: "body" }))),
  fetch("/api/player?z").then((r) => r.url.slice(-3) + r.status + r.headers.get("x-qa") + r.type),
  text(fetch("/api/watch?x")),
  // A copy made as pages do, then sent.
  text(fetch("/api/other?x", { method: "POST", body: JSON.stringify(JSON.parse(JSON.stringify({ context: { client: "kept" } }))) })),
  fetch("/api/text/player?x").then((r) => r.text()),
  ask("player", "POST"),
  ask("player", "PUT"),
  ask("other", "POST"),
]).then(([a, b, answer, c, d, e, f, g, h]) => {
  Object.assign(seen, { fetched: keys(a), request: keys(b), answer, renamed: keys(c), other: keys(d), plain: e, xhr: f, xhrJson: g, xhrOther: h });
  seen.done = true;
});
const at = performance.now();
seen.waited = false;
setTimeout(function () { seen.waited = performance.now() - at < 3000; }.bind(null), 17000);
setInterval(() => {
  document.documentElement.dataset.seen = JSON.stringify(seen);
  if (parent !== window) parent.postMessage(JSON.stringify(seen), "*");
}, 200);
</script>`;

const HOLDER = (port: number) =>
  `<!doctype html><title>holder</title><script>
onmessage = (e) => { document.documentElement.dataset.seen = e.data; };
</script><iframe src="http://${PLAYER}:${port}/embed/x" width=600 height=400></iframe>`;

function serve() {
  /** Every request of the page, as it reached the server. */
  const state = { asked: [] as string[] };
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/list.txt") return new Response(LIST);
      const html = {
        "content-type": "text/html",
        "cache-control": "no-store",
        // YouTube's pages have one: Hune's script does not depend on it.
        "content-security-policy":
          "script-src 'unsafe-inline' 'unsafe-eval'; object-src 'none'",
      };
      if (u.pathname === "/holder") {
        return new Response(HOLDER(server.addr.port), { headers: html });
      }
      if (!u.pathname.startsWith("/api/")) {
        return new Response(PAGE, { headers: html });
      }
      const headers = [...req.headers]
        .filter(([k]) => !/^(cookie|if-|referer|priority)/.test(k))
        .map(([k, v]) => k + "=" + v).sort().join(";");
      state.asked.push(
        [req.method, u.pathname + u.search, await req.text(), headers]
          .join(" "),
      );
      return new Response(
        u.pathname.includes("text/") ? "not JSON: ads" : JSON.stringify(DATA),
        { headers: { "content-type": "application/json", "x-qa": "kept" } },
      );
    },
  );
  return {
    state,
    port: server.addr.port,
    stop: () => server.shutdown().catch(() => {}),
  };
}

const ALL = "video adSlots playerAds nested";
const CLEAN = {
  written: "video playerAds nested|own",
  parsed: "video playerAds nested",
  waited: false,
  fetched: "video playerAds nested",
  request: "video playerAds nested",
  answer: "r?z200keptbasic",
  renamed: "video adSlots nested",
  other: ALL,
  plain: "not JSON: ads",
  xhr: "video playerAds nested",
  xhrJson: "video playerAds nested",
  xhrOther: ALL,
  done: true,
};
const OPEN = {
  ...CLEAN,
  written: ALL + "|own",
  parsed: ALL,
  fetched: ALL,
  request: ALL,
  renamed: ALL,
  xhr: ALL,
  xhrJson: ALL,
};

const chrome = async <T>(s: Session, script: string, args: unknown[] = []) => {
  await s.m.setContext("chrome");
  return await s.m.executeScript(script, args) as T;
};
const STATE =
  `return ChromeUtils.importESModule("resource://hune-modules/HuneBlocker.sys.mjs").HuneBlocker.state();`;
const settled = (s: Session, want: string) =>
  poll(() => chrome<string>(s, STATE), (v) => v === want, 40);
const ALLOW = (method: string) =>
  `ChromeUtils.importESModule("moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs").ContentBlockingAllowList.${method}(gBrowser.selectedBrowser);`;

/** Whether the shown page's process has read YouTube's part. */
const READ = `return new Promise((done) => {
  const { messageManager } = gBrowser.selectedBrowser;
  messageManager.addMessageListener("hune-qa:video", function got({ data }) {
    messageManager.removeMessageListener("hune-qa:video", got);
    done(data);
  });
  messageManager.loadFrameScript("data:," + encodeURIComponent(
    'sendAsyncMessage("hune-qa:video", Cu.isESModuleLoaded("resource://hune-actors/HuneVideoAds.sys.mjs"));'
  ), false);
});`;

export async function checkBlockerVideo(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
) {
  const web = serve();
  const is = (what: string, seen: unknown, want: unknown) => {
    const [a, b] = [seen, want].map((v) => JSON.stringify(v));
    if (a === b) return;
    f.push(
      finding(
        "blocker-video",
        `#407: ${what}`,
        `${a} instead of ${b}`,
        "blocks daily use",
        FILE,
      ),
    );
  };
  const s = await start(bin, {
    prefs: {
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.blocker.enabled": true,
      "hune.blocker.sources": `http://127.0.0.1:${web.port}/list.txt`,
      "dom.security.https_only_mode": false,
      // YouTube's address, over http, on this machine.
      "network.stricttransportsecurity.preloadlist": false,
      "network.dns.localDomains": [PLAYER, OTHER].join(","),
    },
  });
  const visit = async (host: string, page = "watch") => {
    web.state.asked = [];
    await s.m.setContext("content");
    await s.m.navigate(`http://${host}:${web.port}/${page}`);
    await sleep(3500);
    const seen = JSON.parse(
      await s.m.executeScript(
        `return document.documentElement.dataset.seen;`,
      ) as string,
    );
    // In the order of CLEAN, whatever the page finished first.
    const ordered = Object.fromEntries(
      Object.keys(CLEAN).map((k) => [k, seen[k]]),
    );
    return { seen: ordered, asked: web.state.asked.toSorted() };
  };
  try {
    is("the lists are not in place", await settled(s, "on"), "on");
    await visit(OTHER);
    is(
      "another site's process reads YouTube's part",
      d.readElsewhere = await chrome(s, READ),
      false,
    );
    const on = d.on = await visit(PLAYER);
    is("YouTube's part is not read there", await chrome(s, READ), true);
    is("a video's page keeps ads, or loses its own data", on.seen, CLEAN);
    // A second page: the script is already read.
    is("the next video's page", (d.again = await visit(PLAYER)).seen, CLEAN);
    is(
      "a player embedded in another site",
      (d.embedded = await visit(OTHER, "holder")).seen,
      CLEAN,
    );
    is(
      "another site is changed by a rule for YouTube, or by its own",
      (d.other = await visit(OTHER)).seen,
      OPEN,
    );
    await visit(PLAYER);
    await chrome(s, ALLOW("add"));
    is(
      "turned off from the shield",
      (d.siteOff = await visit(PLAYER)).seen,
      OPEN,
    );
    await chrome(s, ALLOW("remove"));
    is("turned on again", (d.siteOn = await visit(PLAYER)).seen, CLEAN);
    await chrome(
      s,
      `Services.prefs.setBoolPref("hune.blocker.enabled", false);`,
    );
    is("off in Settings: the state", await settled(s, "off"), "off");
    const off = d.off = await visit(PLAYER);
    is("off in Settings", off.seen, OPEN);
    is("Hune changes what the page asks for", on.asked, off.asked);
    is("nothing was asked", on.asked.length, 9);
  } finally {
    await quit(s);
    await web.stop();
  }
}
