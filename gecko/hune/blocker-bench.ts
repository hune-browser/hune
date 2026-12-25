// SPDX-License-Identifier: MPL-2.0
//
// Hune's blocker against uBlock Origin (#407, docs/blocker.md): nothing,
// uBlock Origin alone, both on (Hune's then steps aside), Hune's alone, in turn and in
// alternating order, on throwaway profiles. Made-up pages for the launch and
// the cost of a request; public sites and YouTube for what still shows.
//   deno run -A hune/blocker-bench.ts --exe <hune.exe> --out <folder>
//     --xpi <ublock.xpi> [--mode start,latency,memory,sites,broken,youtube]
//     [--variants none,ublock,both,hune] [--rounds 3] [--sites a,b]
import * as path from "@std/path";
import { endGuard, launchHune, startGuard } from "./qa-sandbox.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

const arg = (n: string, f = "") => {
  const i = Deno.args.indexOf(n);
  return i >= 0 ? Deno.args[i + 1] : f;
};
const exe = path.resolve(arg("--exe"));
const out = path.resolve(arg("--out", "_dist/study"));
const xpi = path.resolve(arg("--xpi"));
const get = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.text()).replaceAll("\r", "");
};
/** Known ad servers (Peter Lowe's list), to count what gets out. */
const adHosts = new Set(
  (await get(
    "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=nohtml&showintro=0&mimetype=plaintext",
  )).split("\n").map((l) => l.trim()).filter(Boolean),
);
/** What the lists name as ads on a page, to count what still shows. */
const full = (await Promise.all([
  "https://easylist.to/easylist/easylist.txt",
  "https://ublockorigin.github.io/uAssets/filters/filters.min.txt",
].map(get))).join("\n");
const headed = Deno.args.includes("--headed");
const modes = arg("--mode", "start,latency,memory,sites,youtube").split(",");
const rounds = Number(arg("--rounds", "3"));
Deno.mkdirSync(out, { recursive: true });
const port = 2950 + Math.floor(Math.random() * 40);
const http = 8700 + Math.floor(Math.random() * 90);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Variant = "none" | "ublock" | "both" | "hune";
const VARIANTS = arg("--variants", "none,ublock,both,hune").split(
  ",",
) as Variant[];
const perVariant = <T>() =>
  Object.fromEntries(VARIANTS.map((v) => [v, []])) as unknown as Record<
    Variant,
    T[]
  >;

// A real ad host of the lists, resolved to this machine.
const AD = "adsterra.com";
let hits: { host: string; path: string; t: number }[] = [];
const server = Deno.serve(
  { hostname: "127.0.0.1", port: http, onListen() {} },
  (req) => {
    const u = new URL(req.url);
    hits.push({ host: u.hostname, path: u.pathname, t: Date.now() });
    const h = {
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "timing-allow-origin": "*",
    };
    if (u.pathname === "/first.html") {
      return new Response(
        `<!doctype html><title>first</title><body><div id="box" class="ad-banner-container">ad</div>${
          Array.from(
            { length: 5 },
            (_, i) => `<script src="http://${AD}:${http}/ad${i}.js"></script>`,
          ).join("")
        }<script>document.title='done';let i=0;const p=setInterval(()=>{if(++i>60)clearInterval(p);fetch("http://${AD}:${http}/poll"+i).catch(()=>0)},100)</script>`,
        { headers: { ...h, "content-type": "text/html" } },
      );
    }
    if (u.pathname === "/latency.html") {
      return new Response("<!doctype html><title>l</title>", {
        headers: { ...h, "content-type": "text/html" },
      });
    }
    return new Response("1", {
      headers: {
        ...h,
        "content-type": u.pathname.endsWith(".js")
          ? "text/javascript"
          : "text/plain",
      },
    });
  },
);

function newProfile(prefs: Record<string, unknown>): string {
  const dir = Deno.makeTempDirSync({ prefix: "hune-study-" });
  Deno.writeTextFileSync(
    path.join(dir, "user.js"),
    Object.entries({
      ...NEUTRAL_PREFS,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "marionette.port": port,
      "dom.security.https_only_mode": false,
      "network.dns.localDomains": [
        "site.example",
        AD,
        ...Array.from({ length: 10 }, (_, i) => `third${i}.example`),
      ].join(","),
      "media.autoplay.default": 0,
      ...prefs,
    }).map(([k, v]) => `user_pref("${k}", ${JSON.stringify(v)});\n`).join(""),
  );
  return dir;
}

interface B {
  child: Deno.ChildProcess;
  m: MarionetteClient;
  t0: number;
}
async function start(profile: string, url?: string): Promise<B> {
  const t0 = Date.now();
  const { child } = launchHune(exe, {
    args: [
      ...(headed ? [] : ["--headless"]),
      "--marionette",
      "--no-remote",
      "-profile",
      profile,
      ...(url ? [url] : []),
    ],
    env: {
      MOZ_CRASHREPORTER_DISABLE: "1",
      MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
      ...(headed ? {} : {
        MOZ_HEADLESS: "1",
        MOZ_HEADLESS_WIDTH: "1440",
        MOZ_HEADLESS_HEIGHT: "1000",
      }),
    },
  });
  for (let i = 0; i < 300; i++) {
    try {
      (await Deno.connect({ hostname: "127.0.0.1", port })).close();
      const m = await MarionetteClient.connect(port);
      await m.setContext("chrome");
      return { child, m, t0 };
    } catch {
      await sleep(200);
    }
  }
  throw new Error("no marionette");
}
async function quit(b: B) {
  try {
    await b.m.send("Marionette:Quit", { flags: ["eForceQuit"] });
  } catch { /* closes */ }
  await Promise.race([b.child.status, sleep(20000)]);
  await sleep(1500);
}

const results: Record<string, unknown> = {};
const save = () =>
  Deno.writeTextFileSync(
    path.join(out, "results.json"),
    JSON.stringify(results, null, 1),
  );
const guard = await startGuard();

// ----------------------------------------------------------- warm profiles
const BLOCKER =
  `ChromeUtils.importESModule("resource://hune-modules/HuneBlocker.sys.mjs").HuneBlocker`;
const profiles = {} as Record<Variant, string>;
for (const v of VARIANTS) {
  const hune = v === "hune" || v === "both";
  profiles[v] = newProfile({ "hune.blocker.enabled": hune });
  // Twice: a second start reads what the first one kept.
  for (let i = 0; i < 2; i++) {
    const b = await start(profiles[v]);
    if (i === 0) {
      if (hune) {
        for (let k = 0; k < 120; k++) {
          if (await b.m.executeScript(`return ${BLOCKER}.state() === "on";`)) {
            break;
          }
          await sleep(500);
        }
        results.lists = await b.m.executeScript(
          'return Services.prefs.getIntPref("hune.blocker.build");',
        );
        if (!results.lists) throw new Error("no lists");
      }
      if (v === "ublock" || v === "both") {
        await b.m.send("Addon:Install", { path: xpi, temporary: false });
        await sleep(60000);
      }
    }
    await sleep(20000);
    await b.m.executeScript(
      "const t = gBrowser.addTrustedTab('about:blank'); gBrowser.selectedTab = t; for (const o of [...gBrowser.tabs]) if (o !== t) gBrowser.removeTab(o);",
    );
    if (hune) {
      console.log(
        v,
        await b.m.executeScript(
          `return [${BLOCKER}.state(), Services.prefs.getStringPref("hune.blocker.windows")];`,
        ),
      );
    }
    await quit(b);
  }
}
const order = (r: number) => r % 2 ? [...VARIANTS].reverse() : VARIANTS;

// ----------------------------------------------------------------- start
// A page of the command line, with five ad scripts: how long until it is
// done, and how many of the ads left before the blocker was ready.
if (modes.includes("start")) {
  const rows: Record<
    Variant,
    {
      pageDoneMs: number | null;
      firstRequestMs: number | null;
      adsOut: number;
      lastPollMs: number | null;
      adsOutReload: number;
      boxShown: unknown;
    }[]
  > = perVariant();
  for (let r = 0; r < rounds; r++) {
    for (const v of order(r)) {
      hits = [];
      const b = await start(
        profiles[v],
        `http://site.example:${http}/first.html`,
      );
      let done: number | null = null;
      for (let i = 0; i < 100 && done === null; i++) {
        done = await b.m.executeScript(
          "const t = gBrowser.tabs.find((t) => t.label === 'done'); return t && !t.hasAttribute('busy') ? Date.now() : null;",
        ) as number | null;
        if (done === null) await sleep(50);
      }
      await sleep(8000);
      const adsOut = hits.filter((h) =>
        h.host === AD && h.path.startsWith("/ad")
      ).length;
      const poll = hits.filter((h) =>
        h.host === AD && h.path.startsWith("/poll")
      ).at(-1);
      const page = hits.find((h) => h.path === "/first.html");
      // Its ad box: is it hidden on the very first page too?
      await b.m.setContext("content");
      const boxShown = await b.m.executeScript(
        `const w = arguments[0]; return location.pathname === "/first.html" ? getComputedStyle(document.getElementById("box")).display !== "none" : "other tab";`,
        [0],
      ).catch((e) => String(e).slice(0, 80));
      await b.m.setContext("chrome");
      hits = [];
      await b.m.executeScript(
        "const t = gBrowser.tabs.find((t) => t.label === 'done'); if (t) gBrowser.reloadTab(t);",
      );
      await sleep(2500);
      rows[v].push({
        pageDoneMs: done && done - b.t0,
        firstRequestMs: page ? page.t - b.t0 : null,
        adsOut,
        lastPollMs: poll ? poll.t - b.t0 : null,
        boxShown,
        adsOutReload: hits.filter((h) =>
          h.host === AD && h.path.startsWith("/ad")
        ).length,
      });
      await quit(b);
    }
  }
  results.start = rows;
  for (const v of VARIANTS) console.log("start", v, JSON.stringify(rows[v]));
  save();
}

// --------------------------------------------------------------- latency
// 400 small third-party requests that no rule blocks: the cost of the check.
if (modes.includes("latency")) {
  const rows = perVariant<number>();
  const busy = perVariant<unknown>();
  for (let r = 0; r < rounds; r++) {
    for (const v of order(r)) {
      const b = await start(profiles[v]);
      await sleep(8000);
      await b.m.setContext("content");
      await b.m.navigate(`http://site.example:${http}/latency.html`);
      for (let k = 0; k < 4; k++) {
        const ms = await b.m.executeScript(
          `const [port, k] = arguments; return (async () => { const t = performance.now();
            for (let i = 0; i < 40; i++) await Promise.all(Array.from({ length: 10 }, (_, j) => fetch("http://third" + j + ".example:" + port + "/static/js/module-" + i + "-" + k + ".js?v=" + j).then((r) => r.text())));
            return performance.now() - t; })();`,
          [http, k],
        ) as number;
        if (k) rows[v].push(Math.round(ms));
      }
      // A busy page: 20,000 elements of 4,000 classes, added 200 at a time.
      busy[v].push(
        await b.m.executeScript(
          `return (async () => {
            const gaps = []; let last = performance.now(), on = true;
            const tick = () => { const n = performance.now(); gaps.push(n - last); last = n; if (on) requestAnimationFrame(tick); };
            requestAnimationFrame(tick);
            const t = performance.now();
            for (let i = 0; i < 100; i++) {
              const f = document.createElement("div");
              for (let j = 0; j < 200; j++) { const e = document.createElement("p"); e.className = "row c" + (i * 40 + j % 40) + (j % 50 ? "" : " ad-slot-" + j); e.id = "r" + i + "-" + j; e.textContent = "x"; f.append(e); }
              document.body.append(f); await new Promise((r) => requestAnimationFrame(r));
            }
            const ms = performance.now() - t;
            await new Promise((r) => setTimeout(r, 600)); on = false; gaps.sort((a, b) => b - a);
            return { ms: Math.round(ms), worstFrame: Math.round(gaps[0]), over50: gaps.filter((g) => g > 50).length };
          })();`,
        ),
      );
      await b.m.setContext("chrome");
      await quit(b);
    }
  }
  results.latency = rows;
  results.busy = busy;
  console.log("busy", JSON.stringify(busy));
  console.log("latency", JSON.stringify(rows));
  save();
}

// ---------------------------------------------------------------- memory
// Ten made-up pages with ads, open and shown once each: every process.
if (modes.includes("memory")) {
  const rows = perVariant<{ idle: unknown; ten: unknown }>();
  const MEMORY = `return ChromeUtils.requestProcInfo().then((i) => {
    const mb = (n) => Math.round(n / 1e6);
    const by = {}; for (const c of i.children) by[c.type] = (by[c.type] || 0) + c.memory;
    return { total: mb(i.memory + i.children.reduce((s, c) => s + c.memory, 0)), parent: mb(i.memory), extension: mb(by.extension || 0), web: mb((by.web || 0) + (by.webIsolated || 0)) }; });`;
  for (let r = 0; r < rounds; r++) {
    for (const v of order(r)) {
      const b = await start(profiles[v]);
      await sleep(25000);
      const idle = await b.m.executeScript(MEMORY);
      for (let i = 0; i < 10; i++) {
        await b.m.executeScript(
          "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);",
          [`http://third${i}.example:${http}/first.html`],
        );
        await sleep(1000);
      }
      await sleep(15000);
      rows[v].push({ idle, ten: await b.m.executeScript(MEMORY) });
      await quit(b);
    }
  }
  results.memory = rows;
  for (const v of VARIANTS) console.log("memory", v, JSON.stringify(rows[v]));
  save();
}

// ----------------------------------------------------------------- sites
const SITES = arg(
  "--sites",
  [
    "https://www.theverge.com/",
    "https://www.dailymail.co.uk/home/index.html",
    "https://www.forbes.com/",
    "https://weather.com/",
    "https://www.speedtest.net/",
    "https://www.allrecipes.com/",
    "https://www.lemonde.fr/",
    "https://www.foxnews.com/",
    "https://www.merriam-webster.com/dictionary/dune",
    "https://www.w3schools.com/html/",
    "https://www.reddit.com/",
    "https://www.marmiton.org/",
  ].join(","),
).split(",");
const selectors = (host: string): string[] => {
  const s: string[] = [];
  for (const l of full.split("\n")) {
    const i = l.indexOf("##");
    if (
      i < 0 || l.startsWith("!") || l.startsWith("##+") ||
      l.includes("##+js") || l.includes("##^")
    ) continue;
    const domains = l.slice(0, i);
    if (domains) {
      const ds = domains.split(",");
      if (
        !ds.some((d) =>
          !d.startsWith("~") && (host === d || host.endsWith("." + d))
        )
      ) continue;
    }
    const sel = l.slice(i + 2);
    if (
      /:(has-text|upward|matches-|xpath|style|remove|-abp-|min-text|others|watch)/
        .test(sel)
    ) continue;
    s.push(sel);
  }
  return s;
};
const WATCH = `
  if (!window.__net) {
    window.__net = [];
    const d = Cc["@mozilla.org/network/http-activity-distributor;1"].getService(Ci.nsIHttpActivityDistributor);
    window.__obs = { observeActivity(c, t, s, ts, size) {
      if (t !== 2) return;
      try { c.QueryInterface(Ci.nsIHttpChannel);
        if (s === 0x5001) window.__net.push([c.channelId, c.URI.host, 0]);
        else if (s === 0x5005) { const e = window.__net.findLast((e) => e[0] === c.channelId); if (e) e[2] += size; }
      } catch (e) {} } };
    d.addObserver(window.__obs);
  }
  window.__net.length = 0; return true;`;

if (modes.includes("sites")) {
  const rows: Record<string, unknown>[] = [];
  const n = Number(arg("--site-rounds", "2"));
  for (let r = 0; r < n; r++) {
    for (const v of order(r)) {
      const b = await start(profiles[v]);
      await sleep(6000);
      for (const url of SITES) {
        const host = new URL(url).hostname;
        await b.m.setContext("chrome");
        await b.m.executeScript(WATCH);
        await b.m.setContext("content");
        let error = "";
        try {
          await b.m.sendWithTimeout("WebDriver:Navigate", { url }, 45000);
        } catch (e) {
          error = String(e).slice(0, 120);
        }
        try {
          await sleep(5000);
          for (let y = 1; y <= 4; y++) {
            await b.m.executeScript(
              "window.scrollTo(0, arguments[0]); return 1;",
              [y * 900],
            );
            await sleep(1200);
          }
          await b.m.executeScript("window.scrollTo(0, 0); return 1;");
          await sleep(1500);
          const dom = await b.m.executeScript(
            `const sels = arguments[0]; const seen = new Set();
             const big = (e) => { const q = e.getBoundingClientRect(); return q.width * q.height >= 5000 && getComputedStyle(e).visibility !== "hidden"; };
             for (let i = 0; i < sels.length; i += 200) {
               let list = []; const c = sels.slice(i, i + 200);
               try { list = [...document.querySelectorAll(c.join(","))]; } catch { for (const s of c) try { list.push(...document.querySelectorAll(s)); } catch {} }
               for (const e of list) if (big(e)) seen.add(e);
             }
             const top = [...seen].filter((e) => { for (let p = e.parentElement; p; p = p.parentElement) if (seen.has(p)) return false; return true; });
             const filled = top.filter((e) => [e, ...e.querySelectorAll("iframe,img,video,canvas")].some((x) => /^(IFRAME|IMG|VIDEO|CANVAS)$/.test(x.tagName) && big(x)));
             const n = performance.getEntriesByType("navigation")[0];
             return { title: document.title.slice(0, 60), loadMs: n && n.loadEventEnd ? Math.round(n.loadEventEnd) : null, dclMs: n ? Math.round(n.domContentLoadedEventEnd) : null, adBoxes: top.length, adFilled: filled.length, wall: /ad.?block|allow ads|disable your/i.test(document.body.innerText), text: document.body.innerText.length };`,
            [selectors(host)],
          ) as Record<string, unknown>;
          if (r === 0) {
            const shot = await b.m.send("WebDriver:TakeScreenshot", {
              full: false,
              hash: false,
            }) as { value?: string } | string;
            const data = typeof shot === "string" ? shot : shot.value!;
            Deno.writeFileSync(
              path.join(out, `${host}-${v}.png`),
              Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
            );
          }
          await b.m.setContext("chrome");
          const net = await b.m.executeScript(
            "return window.__net.slice();",
          ) as [number, string, number][];
          const isAd = (h: string) => {
            const p = h.split(".");
            return p.some((_, i) => adHosts.has(p.slice(i).join(".")));
          };
          const site = host.split(".").slice(-2).join(".");
          rows.push({
            round: r,
            variant: v,
            host,
            ...dom,
            error,
            requests: net.length,
            thirdParty: net.filter((e) => !e[1].endsWith(site)).length,
            adServers: net.filter((e) => isAd(e[1])).length,
            mb: Math.round(net.reduce((s, e) => s + e[2], 0) / 1e4) / 100,
          });
          console.log("site", JSON.stringify(rows.at(-1)));
        } catch (e) {
          rows.push({
            round: r,
            variant: v,
            host,
            error: error + " / " + String(e).slice(0, 160),
          });
          console.log("site", JSON.stringify(rows.at(-1)));
        }
        results.sites = rows;
        save();
      }
      await quit(b);
    }
  }
}

// ------------------------------------------------------- things that break
// Sign-in pages, demonstration payments, players, maps, captchas: is the
// part people come for there? Nothing is typed, no account is used.
const PARTS: [string, string, string][] = [
  ["Google sign-in", "https://accounts.google.com/", "input[type=email]"],
  ["GitHub sign-in", "https://github.com/login", "#login_field"],
  [
    "Microsoft sign-in",
    "https://login.live.com/",
    "input[type=email], input[name=loginfmt]",
  ],
  [
    "Le Monde sign-in",
    "https://secure.lemonde.fr/sfuser/connexion",
    "input[type=email], input[name=email]",
  ],
  [
    "Stripe payment (demo)",
    "https://checkout.stripe.dev/preview",
    "iframe, form, button",
  ],
  [
    "Stripe Elements",
    "https://docs.stripe.com/payments/elements",
    "iframe[src*='js.stripe.com'], main",
  ],
  [
    "PayPal buttons (demo)",
    "https://developer.paypal.com/demo/checkout/",
    "iframe[src*='paypal'], .paypal-buttons, main",
  ],
  [
    "reCAPTCHA demo",
    "https://www.google.com/recaptcha/api2/demo",
    "iframe[src*='recaptcha']",
  ],
  [
    "hCaptcha demo",
    "https://accounts.hcaptcha.com/demo",
    "iframe[src*='hcaptcha']",
  ],
  ["Vimeo", "https://vimeo.com/76979871", "video, iframe[src*='vimeo']"],
  [
    "Dailymotion",
    "https://www.dailymotion.com/video/x8jpp1h",
    "video, iframe[src*='dailymotion'], #player",
  ],
  ["Twitch", "https://www.twitch.tv/directory", "main a[href*='/directory/']"],
  [
    "France TV info video",
    "https://www.francetvinfo.fr/",
    "main article, article, main",
  ],
  ["OpenStreetMap", "https://www.openstreetmap.org/", "#map canvas, #map img"],
  [
    "Google Maps",
    "https://www.google.com/maps",
    "canvas, form[action*='consent']",
  ],
  ["Discourse", "https://meta.discourse.org/", ".topic-list-item"],
];
if (modes.includes("broken")) {
  const rows: Record<string, unknown>[] = [];
  for (const v of VARIANTS) {
    const b = await start(profiles[v]);
    await sleep(8000);
    for (const [name, url, part] of PARTS) {
      const row: Record<string, unknown> = { variant: v, name };
      try {
        await b.m.setContext("content");
        await b.m.sendWithTimeout("WebDriver:Navigate", { url }, 45000);
        for (let i = 0; i < 20; i++) {
          row.there = await b.m.executeScript(
            `return [...document.querySelectorAll(arguments[0])].some((e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 10 && getComputedStyle(e).visibility !== "hidden"; });`,
            [part],
          );
          if (row.there) break;
          await sleep(500);
        }
        await sleep(1500);
        row.text = await b.m.executeScript(
          "return document.body.innerText.length;",
        );
        const shot = await b.m.send("WebDriver:TakeScreenshot", {
          full: false,
          hash: false,
        }) as { value?: string } | string;
        Deno.writeFileSync(
          path.join(out, `part-${name.replace(/\W+/g, "-")}-${v}.png`),
          Uint8Array.from(
            atob(typeof shot === "string" ? shot : shot.value!),
            (c) => c.charCodeAt(0),
          ),
        );
      } catch (e) {
        row.error = String(e).slice(0, 160);
      }
      rows.push(row);
      console.log("part", JSON.stringify(row));
      results.broken = rows;
      save();
    }
    await b.m.setContext("chrome");
    await quit(b);
  }
}

// --------------------------------------------------------------- YouTube
/** Seconds of ad in the first 25 s of the video now open. */
async function watch(b: B) {
  const s: { ad: boolean; t: number; err: string }[] = [];
  for (let i = 0; i < 25; i++) {
    s.push(
      await b.m.executeScript(
        `const p = document.querySelector("#movie_player"); const v = document.querySelector("video");
         if (v && v.paused && !p?.classList.contains("ad-showing")) v.play().catch(() => 0);
         return { ad: !!p?.classList.contains("ad-showing"), t: v ? Math.round(v.currentTime) : -1, err: (document.querySelector(".ytp-error, yt-playability-error-supported-renderers, ytd-enforcement-message-view-model")?.innerText || "").slice(0, 140) };`,
      ) as { ad: boolean; t: number; err: string },
    );
    await sleep(1000);
  }
  return {
    secondsOfAd: s.filter((x) => x.ad).length,
    videoAt: s.filter((x) => !x.ad).at(-1)?.t ?? null,
    adSlots: await b.m.executeScript(
      `return [...document.querySelectorAll("ytd-ad-slot-renderer, #player-ads, ytd-companion-slot-renderer, #masthead-ad")].filter((e) => e.offsetWidth * e.offsetHeight > 5000).length;`,
    ),
    message: s.at(-1)!.err,
  };
}
const VIDEOS = arg(
  "--videos",
  "9bZkp7q19f0,kJQP7kiw5Fk,JGwWNGJdvx8,RgKAFK5djSk",
).split(",");
/** Refuses YouTube's cookies: the page asks once per profile. */
async function refuse(b: B) {
  const c = await b.m.executeScript(
    `if (!location.host.startsWith("consent.")) return location.host;
     const b = [...document.querySelectorAll("button")].find((b) => /reject all|tout refuser/i.test(b.innerText + b.ariaLabel)); b?.click(); return "consent " + !!b;`,
  );
  if (String(c).startsWith("consent")) await sleep(8000);
  await b.m.executeScript(
    `const x = [...document.querySelectorAll("ytd-consent-bump-v2-lightbox button")].find((b) => /reject|refuser/i.test(b.innerText + b.ariaLabel)); x?.click(); return !!x;`,
  );
}

if (modes.includes("youtube")) {
  const rows: Record<string, unknown>[] = [];
  const open = async (b: B, id: string) => {
    await b.m.sendWithTimeout("WebDriver:Navigate", {
      url: `https://www.youtube.com/watch?v=${id}`,
    }, 45000);
    await sleep(3000);
    await refuse(b);
  };
  // In a browser already up, then each video opened with the browser, as
  // from a link or a restored session.
  for (const launch of [false, true]) {
    for (let r = 0; r < Number(arg("--youtube-rounds", "1")); r++) {
      for (const v of order(r)) {
        let b: B | null = null;
        for (const id of VIDEOS) {
          try {
            if (launch) {
              b = await start(
                profiles[v],
                `https://www.youtube.com/watch?v=${id}`,
              );
              await sleep(3000);
              await b.m.setContext("content");
            } else {
              if (!b) {
                b = await start(profiles[v]);
                await sleep(20000);
                await b.m.setContext("content");
              }
              await open(b, id);
            }
            rows.push({ variant: v, launch, id, ...await watch(b) });
          } catch (e) {
            rows.push({
              variant: v,
              launch,
              id,
              error: String(e).slice(0, 200),
            });
          }
          console.log("youtube", JSON.stringify(rows.at(-1)));
          results.youtube = rows;
          save();
          if (launch && b) {
            await b.m.setContext("chrome");
            await quit(b);
            b = null;
          }
        }
        if (b) {
          await b.m.setContext("chrome");
          await quit(b);
        }
      }
    }
  }
}

for (const p of Object.values(profiles)) {
  Deno.removeSync(p, { recursive: true });
}
await server.shutdown().catch(() => 0);
save();
await endGuard(guard);
Deno.exit(0);
