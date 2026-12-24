// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Hune's blocker (#407, docs/blocker.md) on
// made-up pages and a made-up list, served by this machine only. The proof
// of a blocked request is what reached the server.
//   blocker         requests, exceptions, frames, boxes (late ones too),
//                   what must stay, a site turned off, the setting off and
//                   on, private windows, Settings' row
//   blocker-launch  a page opened with Hune: no ad request gets out
//   blocker-lists   no network, a page instead of a list, half a list, a
//                   list that blocks everything, damaged files: the last
//                   good lists stay and pages open
//   blocker-ublock  with uBlock Origin on (a stand-in with its id): Hune
//                   covers the start, steps aside, and leaves its user's
//                   choice alone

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

const FILE = "hune/chrome/modules/HuneBlocker.sys.mjs";
const UBLOCK_ID = "uBlock0@raymondhill.net";
const HOSTS = [
  "site.example",
  "calm.example",
  "ads.example",
  "pics.example",
  "partner.example",
];

const LIST = (extra = "") =>
  `[Adblock Plus 2.0]
! Title: made up for hune/qa-blocker.ts
${"! ............................................\n".repeat(8)}||ads.example^
||pics.example^$image
@@||ads.example^*/allowed.js
||partner.example/half.js$script,redirect=noopjs
##.ad-box
###ad-id
##a[href^="http://ads.example"]
site.example##.site-ad
~site.example##.elsewhere
##.kept
site.example#@#.kept
@@||calm.example^$generichide
${extra}`;

function serve() {
  const state = {
    list: () => new Response(LIST(), { headers: { etag: '"1"' } }),
    hits: [] as string[],
    given: undefined as unknown,
  };
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/given") {
        state.given = await req.json();
        return new Response();
      }
      if (u.pathname === "/list.txt") return state.list();
      const port = server.addr.port;
      state.hits.push(u.hostname + u.pathname);
      const headers = { "cache-control": "no-store" };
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

const prefsFor = (port: number) => ({
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.blocker.enabled": true,
  "hune.blocker.sources": `http://127.0.0.1:${port}/list.txt`,
  "dom.security.https_only_mode": false,
  "network.dns.localDomains": HOSTS.join(","),
  "intl.locale.requested": "en-US",
  // The stand-in extension is built here, unsigned (the runtime allows it).
  "xpinstall.signatures.required": false,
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
const settled = (s: Session, want = "on") =>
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
];

interface Seen {
  shown: string[];
  out: string[];
}
/** Opens the page in the current tab: what shows, what reached the server. */
async function visit(
  s: Session,
  web: ReturnType<typeof serve>,
  host = "site.example",
): Promise<Seen> {
  web.state.hits = [];
  await s.m.setContext("content");
  await s.m.navigate(`http://${host}:${web.port}/page`);
  await sleep(1800);
  const shown = await s.m.executeScript(
    `return arguments[0].filter((id) => { const e = document.getElementById(id); return e && getComputedStyle(e).display !== "none"; });`,
    [IDS],
  ) as string[];
  await s.m.setContext("chrome");
  return {
    shown,
    out: web.state.hits.filter((h) => !/^(site|calm)\.example/.test(h)).sort(),
  };
}

const CLEAN: Seen = {
  shown: ["elsewhere", "kept", "text", "player"],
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

const ALLOW = (method: string) =>
  `ChromeUtils.importESModule("moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs").ContentBlockingAllowList.${method}(gBrowser.selectedBrowser);`;

export const checkBlocker: Check = async (bin, d, f) => {
  const is = judge("blocker", f);
  const web = serve();
  const s = await start(bin, { prefs: prefsFor(web.port) });
  try {
    is("the lists are not in place", d.state = await settled(s), "on");
    is(
      "a page keeps ads, or loses its own things",
      d.page = await visit(s, web),
      CLEAN,
    );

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

    web.state.hits = [];
    d.private = await chrome(
      s,
      `return (async () => {
        const w = OpenBrowserWindow({ private: true });
        await new Promise((r) => Services.obs.addObserver(function o(x) { if (x === w) { Services.obs.removeObserver(o, "browser-delayed-startup-finished"); r(); } }, "browser-delayed-startup-finished"));
        const tab = w.gBrowser.addTrustedTab(arguments[0]); w.gBrowser.selectedTab = tab;
        await new Promise((r) => w.setTimeout(r, 4000));
        const shown = tab.label;
        w.close();
        return shown;
      })();`,
      [`http://site.example:${web.port}/page`],
    );
    is(
      "a private window",
      web.state.hits.filter((h) => !h.startsWith("site.")).sort(),
      CLEAN.out,
    );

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
    const bad: [string, () => Response][] = [
      ["no answer", () => new Response("", { status: 500 })],
      [
        "a page instead of a list",
        () => new Response("<!doctype html>" + "<p>wifi login</p>".repeat(99)),
      ],
      ["half a list", () => new Response(LIST().slice(0, 300))],
      [
        "a list that blocks ordinary requests",
        () =>
          new Response(
            LIST("||jquery.com^\n||vimeo.com^\n||partner.example^\n"),
          ),
      ],
    ];
    const seen: Record<string, Seen> = {};
    for (const [name, answer] of bad) {
      web.state.list = answer;
      await chrome(s, `return ${BLOCKER}.update();`);
      is(`${name}: the state`, await settled(s), "on");
      is(`${name}: the page`, seen[name] = await visit(s, web), CLEAN);
    }
    d.bad = seen;
    is("the good lists are still the ones in use", await buildOf(s), build);
    // The refused lists do not come back at the next start.
    await quit(s);
    web.state.list = () => new Response("", { status: 503 });
    s = await start(bin, { profile, prefs });
    is("after a restart, offline: the state", await settled(s), "on");
    is("after a restart, offline", d.offline = await visit(s, web), CLEAN);
    await quit(s);
    // Files damaged on disk: made again from the network, pages still open.
    const dir = path.join(profile, "hune-blocker");
    for (const e of Deno.readDirSync(dir)) {
      Deno.writeTextFileSync(path.join(dir, e.name), "\u0000damaged");
    }
    web.state.list = good;
    s = await start(bin, { profile, prefs });
    is("damaged files: the state", await settled(s), "on");
    is("damaged files", d.damaged = await visit(s, web), CLEAN);
  } finally {
    await quit(s);
    await web.stop();
  }
};

/**
 * Tells the test's server what managed storage gives it, and listens to
 * requests so that the first page starts it, as uBlock Origin does.
 */
const STAND_IN = (id: string, port: number) =>
  zipSync({
    "manifest.json": new TextEncoder().encode(JSON.stringify({
      manifest_version: 2,
      name: "Hune QA blocker stand-in",
      version: "1.0",
      browser_specific_settings: { gecko: { id } },
      permissions: [
        "storage",
        "unlimitedStorage",
        "webRequest",
        "webRequestBlocking",
        "<all_urls>",
      ],
      background: { scripts: ["b.js"] },
    })),
    "b.js": new TextEncoder().encode(
      `browser.webRequest.onBeforeRequest.addListener(() => {}, { urls: ["<all_urls>"] }, ["blocking"]);
browser.storage.managed.get().catch(() => null).then((managed) => fetch("http://127.0.0.1:${port}/given", { method: "POST", body: JSON.stringify(managed) }));`,
    ),
  });

export const checkBlockerUblock: Check = async (bin, d, f) => {
  const is = judge("blocker-ublock", f);
  const web = serve();
  const prefs = prefsFor(web.port);
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-407-" });
  const xpi = path.join(dir, "ublock.xpi");
  Deno.writeFileSync(xpi, STAND_IN(UBLOCK_ID, web.port));
  const local = (s: Session, set?: Record<string, unknown>) =>
    chrome<Record<string, unknown>>(
      s,
      `return (async () => {
        const { ExtensionStorageIDB } = ChromeUtils.importESModule("resource://gre/modules/ExtensionStorageIDB.sys.mjs");
        for (let i = 0; i < 50 && !WebExtensionPolicy.getByID(arguments[0])?.extension; i++) await new Promise((r) => setTimeout(r, 200));
        const e = WebExtensionPolicy.getByID(arguments[0]).extension;
        const db = await ExtensionStorageIDB.open(ExtensionStorageIDB.getStoragePrincipal(e), true);
        if (arguments[1]) await db.set(arguments[1]);
        return JSON.parse(JSON.stringify(await db.get()));
      })();`,
      [UBLOCK_ID, set ?? null],
    );
  /** What the stand-in was given since the browser was last started. */
  const given = async () => {
    const seen = await poll(
      () => Promise.resolve(web.state.given),
      (v) => v !== undefined,
      40,
    );
    web.state.given = undefined;
    return seen === undefined ? "never started" : seen;
  };
  const HOLD_OFF = {
    userSettings: [["suspendUntilListsAreLoaded", "false"]],
  };
  let s = await start(bin, { prefs });
  const profile = s.profile;
  try {
    is("the lists are not in place", await settled(s), "on");
    await chrome(
      s,
      `return (async () => {
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
        await (await AddonManager.getInstallForFile(new FileUtils.File(arguments[0]))).install();
      })();`,
      [xpi],
    );
    is("uBlock Origin just installed", await settled(s, "ublock"), "ublock");
    // Hune's own work goes on until uBlock Origin has had time to load.
    is("just after: the page", d.installed = await visit(s, web), CLEAN);
    await quit(s);

    web.state.hits = [];
    web.state.given = undefined;
    s = await start(bin, {
      profile,
      prefs,
      args: [`http://site.example:${web.port}/page`],
    });
    await sleep(4000);
    is(
      "with uBlock Origin, what left with the first page",
      d.launch = web.state.hits.filter((h) => !h.startsWith("site.")).sort(),
      CLEAN.out,
    );
    is(
      "uBlock Origin is not told to let the first page through",
      d.managed = await given(),
      HOLD_OFF,
    );
    const native = () =>
      chrome<boolean>(
        s,
        `return Services.prefs.getBoolPref("privacy.trackingprotection.content.protection.enabled");`,
      );
    is(
      "Hune does not step aside",
      await poll(native, (v) => v === false, 40),
      false,
    );
    // The box ticked by hand in uBlock Origin wins from then on.
    await local(s, { suspendUntilListsAreLoaded: true });
    await quit(s);
    for (let i = 0; i < 2; i++) {
      s = await start(bin, {
        profile,
        prefs,
        args: [`http://site.example:${web.port}/page`],
      });
      d[`managed${i}`] = await given();
      await poll(
        () =>
          chrome<boolean>(
            s,
            `return Services.prefs.getBoolPref("hune.blocker.ublockHolds");`,
          ),
        Boolean,
      );
      if (i === 0) await quit(s);
    }
    is("the user's own choice in uBlock Origin is lost", d.managed1, null);
    await chrome(
      s,
      `return ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager.getAddonByID(arguments[0]).then((a) => a.uninstall());`,
      [UBLOCK_ID],
    );
    is("uBlock Origin removed: Hune's own", await settled(s), "on");
    is(
      "uBlock Origin removed: the page",
      d.removed = await visit(s, web),
      CLEAN,
    );
  } finally {
    await quit(s);
    await web.stop();
    Deno.removeSync(dir, { recursive: true });
  }
};
