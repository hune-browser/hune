// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Hune's blocker (#407, docs/blocker.md) on
// made-up pages and a made-up list, served by this machine only. The proof
// of a blocked request is what reached the server.
//   blocker         requests, exceptions, frames, boxes (late ones too),
//                   the wall against ad blockers, what must stay, a site
//                   turned off, the setting off and on, private windows,
//                   Settings' row, the site panel's, and Firefox's own
//                   tracking protection still at work beside it
//   blocker-launch  a page opened with Hune: no ad request gets out
//   blocker-lists   no network, a page instead of a list, half a list, one
//                   far too long, one from another host, one that blocks or
//                   hides ordinary things, damaged files: the last good
//                   lists stay, untouched, and pages open; one bad list
//                   does not hold back the others, and one that ended Hune
//                   twice is left out; Hune closed while it reads them
//                   keeps them; a language's list comes and goes with it
//   blocker-tour    no list is asked for before the welcome tour's blocker
//                   step was seen, or the tour closed
//   blocker-ublock  uBlock Origin on (a stand-in with its id, that blocks
//                   nothing): Hune goes on while it installs, then steps
//                   aside, but not in private windows until it may run
//                   there, and comes back when it is removed; AdGuard too

import * as path from "@std/path";
import { zipSync } from "fflate";
import {
  type Finding,
  finding,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { screenPng } from "./qa-rc14.ts";
import { realPointer } from "./qa-sidebar.ts";
import { hash, rulesOf } from "./chrome/modules/HuneBlockerCore.mjs";

const FILE = "hune/chrome/modules/HuneBlocker.sys.mjs";
const UBLOCK_ID = "uBlock0@raymondhill.net";
const HOSTS = [
  "site.example",
  "calm.example",
  "ads.example",
  "pics.example",
  "partner.example",
  "strict.example",
];

export const LIST = (extra = "") =>
  `[Adblock Plus 2.0]
! Title: made up for hune/qa-blocker.ts
${"! ............................................\n".repeat(8)}||ads.example^
||pics.example^$image
@@||ads.example^*/allowed.js
||partner.example^*/half.js$script,redirect=noopjs
##.ad-box
###ad-id
##a[href^="http://ads.example"]
site.example##.site-ad
~site.example##.elsewhere
##.kept
site.example#@#.kept
site.example##+js(rmnt, script, qaWall)
site.example##+js(acs, qaMaker)
example##+js(rmnt, script, qaOther)
##:is(body)
##div:not(.zz)
@@||calm.example^$generichide
${extra}`;

const SECOND = (extra = "") =>
  "! Title: a second one, made up\n" + "! ........\n".repeat(40) + extra;

function serve() {
  const state = {
    list: (): Response => new Response(LIST(), { headers: { etag: '"1"' } }),
    /** A second list, for the checks that use two. */
    second: () => new Response(SECOND()),
    /** One line per list request: what it says of the browser. */
    asked: [] as string[],
    hits: [] as string[],
  };
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const u = new URL(req.url);
      if (/^\/(list|second)\.txt$/.test(u.pathname)) {
        state.asked.push(
          ["if-none-match", "if-modified-since", "cookie", "referer"]
            .filter((h) => req.headers.has(h)).join(),
        );
        return u.pathname === "/list.txt" ? state.list() : state.second();
      }
      const port = server.addr.port;
      state.hits.push(u.hostname + u.pathname);
      const headers = { "cache-control": "no-store" };
      if (u.pathname === "/slow") {
        // A wall whose script comes in two network packets.
        const parts = [
          "<!doctype html><title>slow</title><script>" +
          "/* ... */".repeat(2000),
          "document.write('<div id=wall>Turn off</div>'); /* qaWall */</script><p id=text>x</p>",
        ];
        return new Response(
          new ReadableStream<Uint8Array>({
            async pull(c) {
              const part = parts.shift();
              if (!part) return c.close();
              if (!parts.length) await sleep(800);
              c.enqueue(new TextEncoder().encode(part));
            },
          }),
          { headers: { ...headers, "content-type": "text/html" } },
        );
      }
      if (u.pathname === "/strict") {
        return new Response(
          ["strict", "partner"].map((h) =>
            `<script src="http://${h}.example:${port}/app.js"></script>`
          ).join(""),
          { headers: { ...headers, "content-type": "text/html" } },
        );
      }
      if (u.pathname === "/page") {
        const ads = `http://ads.example:${port}`;
        return new Response(
          `<!doctype html><meta charset=utf-8><title>page</title>
<div id=box class="ad-box">ad</div><div id="ad-id">ad</div>
<div id=site class="site-ad">ad</div><div id=elsewhere class=elsewhere>x</div>
<div id=kept class=kept>x</div><a id=link href="${ads}/x">ad</a>
<p id=text>The page's own words.</p>
<script src="${ads}/a.js"></script><script src="${ads}/allowed.js"></script>
<script src="http://partner.example:${port}/half.js"></script>
<script src="http://partner.example:${port}/app.js"></script>
<script>document.write('<div id=wall>Turn off your ad blocker</div>'); /* qaWall */</script>
<script>const before = document.createElement("div"); before.id = "before"; before.textContent = "x"; document.body.append(before);
window.qaMaker = 1; document.write('<div id=second>Turn off your ad blocker</div>');</script>
<script>window.qaOther = 1; document.write('<div id=other>x</div>');</script>
<iframe id=frame width=300 height=250 src="${ads}/frame"></iframe>
<iframe id=player width=300 height=250 src="http://partner.example:${port}/player"></iframe>
<img id=pic width=50 height=50 src="http://pics.example:${port}/i.png">
<script>
fetch("${ads}/data.json").catch(() => 0);
setTimeout(() => {
  const late = document.createElement("div");
  late.id = "late"; late.className = "x ad-box"; late.textContent = "ad";
  document.body.append(late);
  const turned = document.createElement("div");
  turned.id = "turned"; turned.textContent = "ad";
  document.body.append(turned);
  setTimeout(() => turned.classList.add("ad-box"), 200);
}, 300);
setTimeout(() => {
  document.title = ${
            JSON.stringify(IDS)
          }.filter((id) => document.getElementById(id)?.checkVisibility()).join();
}, 1500);
</script>`,
          { headers: { ...headers, "content-type": "text/html" } },
        );
      }
      return new Response("", {
        headers: {
          ...headers,
          "access-control-allow-origin": "*",
          "content-type": u.pathname.endsWith(".js")
            ? "text/javascript"
            : "text/html",
        },
      });
    },
  );
  return {
    state,
    port: server.addr.port,
    stop: () => server.shutdown().catch(() => {}),
  };
}

export const prefsFor = (port: number) => ({
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.blocker.enabled": true,
  "hune.blocker.sources": `http://127.0.0.1:${port}/list.txt`,
  "dom.security.https_only_mode": false,
  "network.dns.localDomains": HOSTS.join(","),
  "intl.locale.requested": "en-US",
  // The stand-in extension is built here, unsigned (the runtime allows it).
  "xpinstall.signatures.required": false,
  // One tracker of Firefox's own lists, on no list of Hune's blocker.
  "urlclassifier.trackingTable.testEntries": "strict.example",
});

const BLOCKER =
  `ChromeUtils.importESModule("resource://hune-modules/HuneBlocker.sys.mjs").HuneBlocker`;

async function chrome<T>(
  s: Session,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await s.m.setContext("chrome");
  return await s.m.executeScript(script, args) as T;
}
const stateOf = (s: Session) => chrome<string>(s, `return ${BLOCKER}.state();`);
const buildOf = (s: Session) =>
  chrome<number>(s, `return Services.prefs.getIntPref("hune.blocker.build");`);
export const settled = (s: Session, want = "on") =>
  poll(() => stateOf(s), (v) => v === want, 40);

const IDS = [
  "box",
  "ad-id",
  "site",
  "elsewhere",
  "kept",
  "link",
  "text",
  "frame",
  "player",
  "pic",
  "late",
  "turned",
  "wall",
  "before",
  "second",
  "other",
];

interface Seen {
  shown: string[];
  out: string[];
}

/** The addresses asked for outside the page's own site, each once: Gecko may ask for a picture twice. */
const left = (web: ReturnType<typeof serve>, own: RegExp) =>
  [...new Set(web.state.hits.filter((h) => !own.test(h)))].sort();

/** Opens the page in the current tab: what shows, what reached the server. */
async function visit(
  s: Session,
  web: ReturnType<typeof serve>,
  host = "site.example",
  page = "page",
): Promise<Seen> {
  web.state.hits = [];
  await s.m.setContext("content");
  await s.m.navigate(`http://${host}:${web.port}/${page}`);
  await sleep(1800);
  const shown = await s.m.executeScript(
    `return arguments[0].filter((id) => document.getElementById(id)?.checkVisibility());`,
    [IDS],
  ) as string[];
  await s.m.setContext("chrome");
  return {
    shown,
    out: left(web, /^(site|calm)\.example/),
  };
}

/** The same in a new private window: the page says what shows in its title. */
async function visitPrivate(
  s: Session,
  web: ReturnType<typeof serve>,
): Promise<Seen> {
  web.state.hits = [];
  const title = await chrome<string>(
    s,
    `return (async () => {
      const w = OpenBrowserWindow({ private: true });
      await new Promise((r) => Services.obs.addObserver(function o(x) { if (x === w) { Services.obs.removeObserver(o, "browser-delayed-startup-finished"); r(); } }, "browser-delayed-startup-finished"));
      const tab = w.gBrowser.addTrustedTab(arguments[0]); w.gBrowser.selectedTab = tab;
      for (let i = 0; i < 40 && !tab.label.includes("text"); i++) await new Promise((r) => w.setTimeout(r, 250));
      const shown = tab.linkedBrowser.contentTitle;
      w.close();
      return shown;
    })();`,
    [`http://site.example:${web.port}/page`],
  );
  return {
    shown: title.split(","),
    out: left(web, /^site\./),
  };
}

const CLEAN: Seen = {
  shown: ["elsewhere", "kept", "text", "player", "before", "other"],
  out: [
    "ads.example/allowed.js",
    "partner.example/app.js",
    "partner.example/half.js",
    "partner.example/player",
  ],
};
const OPEN: Seen = {
  shown: IDS,
  out: [
    "ads.example/a.js",
    "ads.example/allowed.js",
    "ads.example/data.json",
    "ads.example/frame",
    "partner.example/app.js",
    "partner.example/half.js",
    "partner.example/player",
    "pics.example/i.png",
  ],
};
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

type Check = (
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
) => Promise<void>;

const judge = (check: string, f: Finding[]) =>
(
  what: string,
  seen: unknown,
  want: unknown,
) => {
  if (same(seen, want)) return;
  f.push(finding(
    check,
    `#407: ${what}`,
    `${JSON.stringify(seen)} instead of ${JSON.stringify(want)}`,
    "blocks daily use",
    FILE,
  ));
};

/** The site panel's blocking row, as read; shot where the screen is real. */
async function panelRow(s: Session, name: string, real: boolean) {
  await chrome(
    s,
    `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);
     document.getElementById("hune-site-tools-button").dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true }));`,
    [name],
  );
  await sleep(1200);
  await chrome(
    s,
    `const b = document.querySelector("#hune-site-tools-panel .hune-tools-site"); if (b.getAttribute("aria-expanded") !== "true") b.click();`,
  );
  await sleep(600);
  const seen = await chrome<{ row: string; box: number[] }>(
    s,
    `const p = document.getElementById("hune-site-tools-panel"); const r = p.getOuterScreenRect();
     return { row: [...p.querySelectorAll(".hune-tools-protection .hune-tools-row-main > *")].map((e) => e.textContent).join("\\n") || p.state, box: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * devicePixelRatio)) };`,
  );
  if (real) {
    const [x, y, w, h] = seen.box;
    const file = await screenPng(
      Math.max(0, x - 20),
      Math.max(0, y - 60),
      w + 40,
      h + 80,
    );
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.rename(
      file,
      path.join(OUT, "shots", `blocker-panel-${name}.png`),
    );
  }
  await chrome(
    s,
    `document.getElementById("hune-site-tools-panel").hidePopup();`,
  );
  await sleep(400);
  return seen.row;
}

export const ALLOW = (method: string) =>
  `ChromeUtils.importESModule("moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs").ContentBlockingAllowList.${method}(gBrowser.selectedBrowser);`;

export const checkBlocker: Check = async (bin, d, f) => {
  const is = judge("blocker", f);
  const web = serve();
  const real = realPointer() === null;
  const s = await start(bin, { prefs: prefsFor(web.port), headed: real });
  try {
    is("the lists are not in place", d.state = await settled(s), "on");
    is(
      "a page keeps ads, or loses its own things",
      d.page = await visit(s, web),
      CLEAN,
    );

    is(
      "a wall whose script comes in two parts",
      d.slow = (await visit(s, web, "site.example", "slow")).shown,
      ["text"],
    );
    await visit(s, web);

    const panel = [
      await panelRow(s, "day", real),
      await panelRow(s, "night", real),
    ];
    const row = "Ads and trackers\nBlocked: 2";
    is("the site panel does not say what is blocked", d.panel = panel, [
      row,
      row,
    ]);

    const calm = d.calm = await visit(s, web, "calm.example");
    is(
      "a site the lists ask to hide less on",
      calm,
      {
        shown: IDS.filter((i) => i !== "frame" && i !== "pic"),
        out: CLEAN.out,
      },
    );

    await visit(s, web);
    await chrome(s, ALLOW("add"));
    is(
      "the site is turned off from the shield, and still filtered",
      d.siteOff = await visit(s, web),
      OPEN,
    );
    await chrome(s, ALLOW("remove"));
    is("turned on again", d.siteOn = await visit(s, web), CLEAN);

    is("a private window", d.private = await visitPrivate(s, web), CLEAN);

    // Firefox's strict protection goes on: its own lists still block, with
    // Hune's blocker on. Told to leave its place to Gecko's new classifier,
    // it lets the same request out: this check would see it.
    const strict = async () =>
      (await visit(s, web, "site.example", "strict")).out;
    is("Firefox's tracking protection", d.strict = await strict(), [
      "partner.example/app.js",
    ]);
    const replaced =
      "privacy.trackingprotection.urlclassifier.disable_for_channel_classifier";
    await chrome(s, `Services.prefs.setBoolPref("${replaced}", true);`);
    is("without Firefox's tracking protection", d.replaced = await strict(), [
      "partner.example/app.js",
      "strict.example/app.js",
    ]);
    await chrome(s, `Services.prefs.clearUserPref("${replaced}");`);

    // Settings: the row, off, then on again, without a restart.
    const settings = await chrome<Record<string, unknown>>(
      s,
      `return (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const tab = gBrowser.addTrustedTab("about:settings#privacy"); gBrowser.selectedTab = tab;
        let sw = null;
        for (let i = 0; i < 60 && !sw; i++) { await wait(200); sw = tab.linkedBrowser.contentDocument?.querySelector('[role=switch][aria-label="Block ads and trackers"]'); }
        if (!sw) return { error: "no row" };
        const before = sw.getAttribute("aria-checked");
        sw.scrollIntoView({ block: "center" }); await wait(300);
        window.__qaTab = tab; window.__qaSwitch = sw;
        return { before };
      })();`,
    );
    for (const theme of ["day", "night"]) {
      await chrome(
        s,
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);`,
        [theme],
      );
      await sleep(600);
      Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
      await Deno.writeFile(
        path.join(OUT, "shots", `blocker-settings-${theme}.png`),
        await s.m.takeScreenshot({ full: false }),
      );
    }
    const click =
      `return (async () => { __qaSwitch.click(); await new Promise((r) => setTimeout(r, 500)); return __qaSwitch.getAttribute("aria-checked"); })();`;
    settings.off = await chrome(s, click);
    await chrome(s, "gBrowser.selectedTab = gBrowser.tabs[0];");
    d.off = await visit(s, web);
    settings.on = await chrome(s, click);
    await settled(s);
    d.on = await visit(s, web);
    d.settings = settings;
    is("Settings' switch", settings, {
      before: "true",
      off: "false",
      on: "true",
    });
    is("off in Settings, and still filtered", d.off, OPEN);
    is("on again in Settings", d.on, CLEAN);

    // Firefox's own prefs are left as they were.
    is(
      "prefs of Gecko's classifier are kept in the profile",
      await chrome(
        s,
        `return Services.prefs.getChildList("privacy.trackingprotection.content.").filter((p) => Services.prefs.prefHasUserValue(p));`,
      ),
      [],
    );
  } finally {
    await quit(s);
    await web.stop();
  }
};

export const checkBlockerLaunch: Check = async (bin, d, f) => {
  const is = judge("blocker-launch", f);
  const web = serve();
  const prefs = prefsFor(web.port);
  let s = await start(bin, { prefs });
  const profile = s.profile;
  try {
    is("the lists are not in place", await settled(s), "on");
    await quit(s);
    const runs: unknown[] = [];
    for (let i = 0; i < 3; i++) {
      web.state.hits = [];
      s = await start(bin, {
        profile,
        prefs,
        args: [`http://site.example:${web.port}/page`],
      });
      await poll(
        () => Promise.resolve(web.state.hits.includes("site.example/page")),
        Boolean,
        30,
      );
      await sleep(3000);
      const out = web.state.hits.filter((h) => !h.startsWith("site.")).sort();
      runs.push(out);
      is(`start ${i + 1}: what left with the first page`, out, CLEAN.out);
      if (i < 2) await quit(s);
    }
    d.runs = runs;
  } finally {
    await quit(s);
    await web.stop();
  }
};

export const checkBlockerLists: Check = async (bin, d, f) => {
  const is = judge("blocker-lists", f);
  const web = serve();
  const prefs = prefsFor(web.port);
  const good = web.state.list;
  // First start without a network: pages open, nothing is blocked yet.
  web.state.list = () => new Response("", { status: 503 });
  let s = await start(bin, { prefs });
  const profile = s.profile;
  try {
    is(
      "no lists yet: the state",
      await settled(s, "failed"),
      "failed",
    );
    is("no lists yet: the page", d.none = await visit(s, web), OPEN);
    web.state.list = good;
    await chrome(s, `return ${BLOCKER}.update();`);
    is("the lists, once they answer", await settled(s), "on");
    const build = await buildOf(s);
    const dir = path.join(profile, "hune-blocker");
    const copy = () => Deno.readFileSync(path.join(dir, "source-0.txt.lz4"));
    const kept = copy();
    // Which lists Gecko blocks with, each time that changes.
    await chrome(
      s,
      `window.__qaUsed = 0; Services.prefs.addObserver("privacy.trackingprotection.content.protection.test_list_urls", () => window.__qaUsed++);`,
    );
    // Taken, any of these would block this script too.
    const wrong = "||partner.example^*/app.js\n";
    const bad: [string, () => Response][] = [
      ["no answer", () => new Response("", { status: 500 })],
      [
        "a page instead of a list",
        () => new Response("<!doctype html>" + "<p>wifi login</p>".repeat(99)),
      ],
      ["half a list", () => new Response(LIST().slice(0, 300))],
      [
        "a list three times as long",
        () => new Response(LIST(wrong + "! ...\n".repeat(LIST().length / 3))),
      ],
      [
        "an endless list",
        () => {
          const line = new TextEncoder().encode("! ...\n".repeat(1e5));
          let first = true;
          return new Response(
            new ReadableStream<Uint8Array>({
              pull(c) {
                c.enqueue(first ? new TextEncoder().encode(LIST(wrong)) : line);
                first = false;
              },
            }),
          );
        },
      ],
      [
        "a list from another host",
        () =>
          Response.redirect(`http://pics.example:${web.port}/second.txt`, 302),
      ],
      [
        "a list that blocks ordinary requests",
        () => new Response(LIST(wrong + "||jquery.com^\n")),
      ],
      [
        "a list that hides part of any page",
        () => new Response(LIST(wrong + "##.article\n")),
      ],
    ];
    const seen: Record<string, Seen> = {};
    web.state.second = () => new Response(LIST(wrong));
    for (const [name, answer] of bad) {
      web.state.list = answer;
      await chrome(s, `return ${BLOCKER}.update();`);
      is(`${name}: the state`, await settled(s), "on");
      is(`${name}: the page`, seen[name] = await visit(s, web), CLEAN);
    }
    d.bad = seen;
    is("the good lists are still the ones in use", await buildOf(s), build);
    is(
      "refused lists were in use for a moment",
      await chrome(s, "return window.__qaUsed;"),
      0,
    );
    is("the last good copy was changed", same([...copy()], [...kept]), true);
    is(
      "a list request says something of the browser",
      d.asked = [...new Set(web.state.asked)],
      [""],
    );
    const names = () =>
      [...Deno.readDirSync(dir)].map((e) => e.name).sort().filter((n) =>
        /^(network|hiding|reading)/.test(n)
      );
    is("files of refused lists stay", names(), [
      `hiding-${build}.txt`,
      `network-${build}.txt`,
    ]);
    // The host only a build blocks: a page must not be able to guess it.
    const hostOf = (n: number) =>
      /^\|\|(.+)\^$/m.exec(
        Deno.readTextFileSync(path.join(dir, `network-${n}.txt`)),
      )![1];
    const first = hostOf(build);
    is("the build's own host", /^[a-z0-9]{16,}\.invalid$/.test(first), true);

    // The same length refused for 30 days: the list has really changed.
    const statePath = path.join(dir, "state.json");
    const state = JSON.parse(Deno.readTextFileSync(statePath));
    state.lists["source-0"].kept -= 31 * 24 * 3600 * 1000;
    Deno.writeTextFileSync(statePath, JSON.stringify(state));
    web.state.list = () =>
      new Response(LIST("! ...\n".repeat(LIST().length / 3)));
    await chrome(s, `return ${BLOCKER}.update();`);
    is("a longer list after 30 days", await buildOf(s) > build, true);
    // Back to its length a month later: taken in the same way.
    const later = JSON.parse(Deno.readTextFileSync(statePath));
    later.lists["source-0"].kept -= 31 * 24 * 3600 * 1000;
    Deno.writeTextFileSync(statePath, JSON.stringify(later));

    // Two lists, one of them bad: the other one is used all the same.
    web.state.list = () => new Response(LIST("||partner.example^*/player\n"));
    web.state.second = () => new Response(SECOND("||jquery.com^\n"));
    await chrome(
      s,
      `Services.prefs.setStringPref("hune.blocker.sources", arguments[0]); return ${BLOCKER}.update();`,
      [
        ["list", "second"].map((n) => `http://127.0.0.1:${web.port}/${n}.txt`)
          .join("|"),
      ],
    );
    d.oneBad = await visit(s, web);
    is("one bad list of two: the page", (d.oneBad as Seen).out, [
      "ads.example/allowed.js",
      "partner.example/app.js",
      "partner.example/half.js",
    ]);
    is("the next build's own host", hostOf(await buildOf(s)) !== first, true);
    web.state.list = good;
    await chrome(
      s,
      `Services.prefs.setStringPref("hune.blocker.sources", arguments[0]); return ${BLOCKER}.update();`,
      [`http://127.0.0.1:${web.port}/list.txt`],
    );
    is("the good list again", d.again = await visit(s, web), CLEAN);
    // The refused lists do not come back at the next start.
    await quit(s);
    web.state.list = () => new Response("", { status: 503 });
    s = await start(bin, { profile, prefs });
    is("after a restart, offline: the state", await settled(s), "on");
    is("after a restart, offline", d.offline = await visit(s, web), CLEAN);
    await quit(s);
    // Hune closed while Gecko reads the lists: not a crash. (Without the
    // line Hune waits for, the reading lasts 20 s.)
    const network = path.join(dir, names().find((n) => n[0] === "n")!);
    const text = Deno.readTextFileSync(network);
    const hiding = network.replace("network-", "hiding-");
    const hidden = Deno.readTextFileSync(hiding);
    const n = Number(/-(\d+)\.txt$/.exec(network)![1]);
    // A start that did not end its reading leaves that build for a new one:
    // the build is put back before each of them.
    const again = async (lists: string) => {
      Deno.writeTextFileSync(network, lists);
      Deno.writeTextFileSync(hiding, hidden);
      return await start(bin, {
        profile,
        prefs: { ...prefs, "hune.blocker.build": n },
      });
    };
    const slow = text.replace(/^\|\|[a-z0-9-]+\.invalid\^\n/m, "");
    is("the lists to read slowly", slow !== text, true);
    s = await again(slow);
    const reads = () => names().some((n) => n.startsWith("reading"));
    is(
      "the lists are being read",
      await poll(() => Promise.resolve(reads()), Boolean, 10),
      true,
    );
    await quit(s);
    is("closing Hune meanwhile counts as a crash", reads(), false);
    is(
      "closing Hune meanwhile: the build it forgets",
      /"hune\.blocker\.build", (\d+)/.exec(
        Deno.readTextFileSync(path.join(profile, "prefs.js")),
      )?.[1],
      String(n),
    );
    // Lists that ended Hune twice while Gecko read them: not read again
    // until one of them changes.
    const counted = path.join(dir, "reading.json");
    for (const times of [1, 2]) {
      s = await again(slow);
      const count = () =>
        Promise.resolve(
          Object.values(JSON.parse(Deno.readTextFileSync(counted))),
        );
      is(
        `Hune ended while reading, ${times}: the count`,
        await poll(count, (v) => same(v, [times]), 10),
        [times],
      );
      is(
        `Hune ended while reading, ${times}: the state`,
        await stateOf(s),
        "loading",
      );
      s.child.kill();
      await s.child.status;
    }
    s = await again(text);
    is(
      "lists that ended Hune: the state",
      await settled(s, "failed"),
      "failed",
    );
    is("lists that ended Hune", d.ended = await visit(s, web), OPEN);
    web.state.list = () => new Response(LIST("||new.example^\n"));
    await chrome(s, `return ${BLOCKER}.update();`);
    is("one of them changed: the state", await settled(s), "on");
    is("one of them changed", d.changed = await visit(s, web), CLEAN);
    await quit(s);
    // A new list that ended Hune twice: left out, start after start, and the
    // ones in use go on.
    const ending = LIST(wrong);
    const mark = hash([...rulesOf(ending)].join("\n")).toString(36);
    Deno.writeTextFileSync(counted, JSON.stringify({ [mark]: 2 }));
    web.state.list = () => new Response(ending);
    for (const times of [1, 2]) {
      s = await start(bin, { profile, prefs });
      await chrome(s, `return ${BLOCKER}.update();`);
      is(
        `a new list that ended Hune, start ${times}`,
        await visit(s, web),
        CLEAN,
      );
      await quit(s);
    }
    // Files damaged on disk: made again from the network, pages still open.
    for (const e of Deno.readDirSync(dir)) {
      Deno.writeTextFileSync(path.join(dir, e.name), "\u0000damaged");
    }
    web.state.list = good;
    s = await start(bin, { profile, prefs });
    is("damaged files: the state", await settled(s), "on");
    is("damaged files", d.damaged = await visit(s, web), CLEAN);

    // A list for who reads French.
    let asked = 0;
    web.state.second = () => {
      asked++;
      return new Response(
        SECOND(
          "||partner.example^*/player\n" +
            "site.example###text:style(margin-top: 42px !important;)\n",
        ),
      );
    };
    const url = `http://127.0.0.1:${web.port}`;
    await chrome(
      s,
      `Services.prefs.setStringPref("hune.blocker.sources", arguments[0]); return ${BLOCKER}.update();`,
      [`${url}/list.txt|${url}/second.txt fr`],
    );
    is("a list for French, in English", d.english = await visit(s, web), CLEAN);
    is("a list for French, asked for in English", asked, 0);
    const FRENCH = {
      shown: CLEAN.shown.filter((id) => id !== "player"),
      out: CLEAN.out.filter((h) => !h.endsWith("/player")),
    };
    const margin = async () => {
      await s.m.setContext("content");
      return await s.m.executeScript(
        `return getComputedStyle(document.getElementById("text")).marginTop;`,
      );
    };
    const locale = (l: string) =>
      `Services.locale.requestedLocales = ["${l}"];`;
    const pages = (l: string) =>
      `Services.prefs.setStringPref("intl.accept_languages", "${l}");`;
    for (
      const [what, act, want] of [
        ["Hune in French", locale("fr"), FRENCH],
        ["Hune back in English", locale("en-US"), CLEAN],
        ["pages in French too", pages("en-US, fr-CA"), FRENCH],
        ["pages in English only", pages("en-US, en"), CLEAN],
      ] as const
    ) {
      const before = await buildOf(s);
      await chrome(s, act);
      await poll(() => buildOf(s), (v) => v !== before, 20);
      is(`${what}: the state`, await settled(s), "on");
      is(what, await visit(s, web), want);
      is(
        `${what}: the room left above`,
        await margin(),
        want === FRENCH ? "42px" : "16px",
      );
      is(
        `${what}: the copy kept`,
        [...Deno.readDirSync(dir)].some((e) => e.name.startsWith("source-1")),
        want === FRENCH,
      );
    }
  } finally {
    await quit(s);
    await web.stop();
  }
};

export const checkBlockerTour: Check = async (bin, d, f) => {
  const is = judge("blocker-tour", f);
  const web = serve();
  const prefs = {
    ...prefsFor(web.port),
    "hune.onboarding.done": false,
    "hune.onboarding.shown": false,
  };
  /** The tour's step now, after `act` on its page. */
  const tour = (s: Session, act = "") =>
    chrome<string>(
      s,
      `const tab = gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.spec.startsWith("about:welcome"));
       const doc = tab?.linkedBrowser.contentDocument; if (!doc?.querySelector(".step:not([hidden])")) return "";
       ${act} return doc.querySelector(".step:not([hidden])")?.dataset.step ?? "";`,
    );
  try {
    for (const how of ["step seen", "tour closed"]) {
      web.state.asked = [];
      const s = await start(bin, { prefs });
      try {
        await poll(() => tour(s), Boolean, 30);
        await sleep(15000);
        is(`${how}: lists asked for during the tour`, web.state.asked, []);
        if (how === "step seen") {
          const skip = `doc.getElementById("skip").click();`;
          for (let i = 0; i < 8 && await tour(s) !== "adblock"; i++) {
            await tour(s, skip);
            await sleep(300);
          }
          is("the blocker's step", d.step = await tour(s), "adblock");
          await sleep(2000);
          is("lists asked for before the answer", web.state.asked, []);
          await tour(s, skip);
        } else {await tour(
            s,
            "gBrowser.addTrustedTab('about:blank'); gBrowser.removeTab(tab); return '';",
          );}
        is(`${how}: the state`, await settled(s), "on");
        // Closed, the tour takes this session's tab with it.
        if (how === "step seen") is("the page", await visit(s, web), CLEAN);
      } finally {
        await quit(s);
      }
    }
  } finally {
    await web.stop();
  }
};

/** Has another blocker's id and does nothing. */
const STAND_IN = (id: string) =>
  zipSync({
    "manifest.json": new TextEncoder().encode(JSON.stringify({
      manifest_version: 2,
      name: "Hune QA blocker stand-in",
      version: "1.0",
      browser_specific_settings: { gecko: { id } },
    })),
  });

export const checkBlockerUblock: Check = async (bin, d, f) => {
  const is = judge("blocker-ublock", f);
  const web = serve();
  const prefs = prefsFor(web.port);
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-407-" });
  let s = await start(bin, { prefs });
  const profile = s.profile;
  /** Where Gecko blocks with Hune's lists: "", "private" or "all". */
  const native = () =>
    chrome<string>(
      s,
      `const p = "privacy.trackingprotection.content.protection."; const on = (n) => Services.prefs.getCharPref(p + n) === "test_block";
       return !Services.prefs.getBoolPref(p + "enabled") ? "" : on("engines") ? "all" : on("engines.pbmode") ? "private" : "";`,
    );
  const install = async (id: string) => {
    const xpi = path.join(dir, "stand-in.xpi");
    Deno.writeFileSync(xpi, STAND_IN(id));
    await chrome(
      s,
      `return (async () => {
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
        await (await AddonManager.getInstallForFile(new FileUtils.File(arguments[0]))).install();
      })();`,
      [xpi],
    );
  };
  const uninstall = (id: string) =>
    chrome(
      s,
      `return ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager.getAddonByID(arguments[0]).then((a) => a.uninstall());`,
      [id],
    );
  try {
    is("the lists are not in place", await settled(s), "on");
    await install(UBLOCK_ID);
    is(
      "uBlock Origin installed: the state",
      await settled(s, "aside"),
      "aside",
    );
    is(
      "while uBlock Origin gets ready: the page",
      d.installed = await visit(s, web),
      CLEAN,
    );
    is(
      "Hune does not step aside",
      await poll(native, (v) => v !== "all", 40),
      "private",
    );
    is("Hune aside: the page", d.aside = await visit(s, web), OPEN);
    is(
      "uBlock Origin may not run in private windows: a private one",
      d.private = await visitPrivate(s, web),
      CLEAN,
    );
    await quit(s);

    s = await start(bin, {
      profile,
      prefs,
      args: [`http://site.example:${web.port}/page`],
    });
    await sleep(4000);
    is("the next start: the state", await stateOf(s), "aside");
    is("the next start: the page", d.next = await visit(s, web), OPEN);
    is(
      "the next start: a private window",
      d.nextPrivate = await visitPrivate(s, web),
      CLEAN,
    );

    // "Run in Private Windows" ticked, as about:addons does it.
    await chrome(
      s,
      `return (async () => {
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
        const addon = await AddonManager.getAddonByID(arguments[0]);
        await ExtensionPermissions.add(addon.id, { permissions: ["internal:privateBrowsingAllowed"], origins: [] }, WebExtensionPolicy.getByID(addon.id)?.extension);
        await addon.reload();
      })();`,
      [UBLOCK_ID],
    );
    is(
      "uBlock Origin allowed in private windows: Hune is still there",
      await poll(native, (v) => v === "", 60),
      "",
    );
    is(
      "uBlock Origin allowed there: a private window",
      d.allowed = await visitPrivate(s, web),
      OPEN,
    );
    await uninstall(UBLOCK_ID);
    is("uBlock Origin removed: the state", await settled(s), "on");
    is(
      "uBlock Origin removed: the page",
      d.removed = await visit(s, web),
      CLEAN,
    );

    await install("adguardadblocker@adguard.com");
    is("AdGuard installed: the state", await settled(s, "aside"), "aside");
    is(
      "AdGuard installed: Hune does not step aside",
      await poll(native, (v) => v !== "all", 40),
      "private",
    );
    is("AdGuard installed: the page", d.adguard = await visit(s, web), OPEN);
  } finally {
    await quit(s);
    await web.stop();
    Deno.removeSync(dir, { recursive: true });
  }
};
