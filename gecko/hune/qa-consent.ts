// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: cookie banners (docs/blocker.md, "Cookie banners")
// on made-up pages, served by this machine only.
//   consent  a hidden banner leaves no page locked, from the first page on, and
//            the page's sticky header still sticks; the
//            shield, turned off for the site, brings the banner back, and so
//            does the setting; the tag manager that loads a banner is let
//            through by Hune's blocker, the trackers it asks for are not

import {
  type Finding,
  finding,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { ALLOW, LIST, prefsFor, settled } from "./qa-blocker.ts";

const FILE = "hune/chrome/modules/HuneConsent.sys.mjs";
const TAGS = "www.googletagmanager.com";

/** The marks these tools leave on a page, and how they lock it. */
const TOOLS: Record<
  string,
  { lock: string; style?: string; banner: string }
> = {
  didomi: {
    lock: "didomi-popup-open",
    banner: '<div id="didomi-host"><div class="banner">Cookies?</div></div>',
  },
  commanders: {
    lock: "tc-modal-open",
    banner:
      `<div id="tc-privacy-wrapper"><div class="banner tc-privacy-banner">Cookies?</div></div>
<div class="tc-privacy-overlay banner" style="position:fixed;inset:0">x</div>`,
  },
  ketch: {
    lock: "",
    style: "top: 0px; position: fixed; width: 100%;",
    banner:
      `<div id="lanyard_root"><div class="banner" style="position:fixed;inset:0">Cookies?</div></div>
<div id="ketch-consent-overlay" class="banner" style="position:fixed;inset:0">x</div>`,
  },
  // Its banner is in a shadow tree.
  consentmanager: {
    lock: "",
    style: "overflow: hidden;",
    banner:
      '<div id="cmpwrapper"><template shadowrootmode="open"><div id="cmpbox" class="banner" style="position:fixed;inset:0">Cookies?</div></template></div>',
  },
  appconsent: {
    lock: "appconsent_noscroll",
    banner:
      '<div id="appconsent"><div class="banner" style="position:fixed;inset:0">Cookies?</div></div>',
  },
  orejime: {
    lock: "",
    banner:
      '<div class="orejime-Env"><div class="orejime-Notice banner" style="position:fixed;bottom:0">Cookies?</div></div>',
  },
  fides: {
    lock: "",
    style: "overflow: hidden;",
    banner:
      '<div id="fides-overlay" style="position:fixed;inset:0"><div class="banner">Cookies?</div></div>',
  },
};
/** The site's own margin: where a child placed at its left edge stands. */
const EDGE = 20;
/** Prisma Media's loader of Sourcepoint, and the site that needs it. */
const LOADER = "tra.scds.pmdstatic.net/sourcepoint/6/sourcepoint.esm.min.js";
const LOADED = "www.cuisineaz.com";

function serve() {
  const hits: string[] = [];
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const u = new URL(req.url);
      const html = (body: string) =>
        new Response("<!doctype html><meta charset=utf-8>" + body, {
          headers: { "content-type": "text/html", "cache-control": "no-store" },
        });
      if (u.pathname === "/list.txt") {
        return new Response(
          LIST(
            "/gtm.js\n||tracker.example^\n||tra.scds.pmdstatic.net/sourcepoint/\n",
          ),
        );
      }
      hits.push(u.hostname + u.pathname);
      // As Sourcepoint does: the page is pinned under its banner.
      if (u.pathname === "/pinned") {
        return html(`<html class="sp-message-open"><title>pinned</title>
<style>.sp-message-open body { position: fixed; overflow: hidden; width: 100% }</style>
<div id="sp_message_container_1" class="banner">Cookies?</div><p style="height:5000px">x</p>`);
      }
      // A tool's banner over a page with ways of its own: a header that
      // sticks to the top of the window, a body that children are placed in,
      // and what is too wide cut on the sides, on the body only.
      const tool = TOOLS[u.pathname.slice(1)];
      if (tool) {
        return html(`<html><title>tool</title>
<style>body { margin: 0 ${EDGE}px; position: relative; overflow-x: hidden }
.didomi-popup-open, .appconsent_noscroll { overflow: hidden }
.tc-modal-open { overflow: hidden; position: fixed; width: 100% }</style>
<body class="${tool.lock}" style="${
          tool.style ?? ""
        }"><header style="position:sticky;top:0;height:40px">Dune</header>
<i style="position:absolute;left:0">.</i>
<p style="height:5000px;width:3000px">x</p>${tool.banner}`);
      }
      if (u.pathname === "/loader") {
        return html(
          `<title>loader</title><p>x</p><script src="http://${LOADER}"></script>`,
        );
      }
      // As many shops do: the tag manager loads the banner, then trackers.
      if (u.pathname === "/tags") {
        return html(
          `<title>tags</title><p>x</p><script src="http://${TAGS}/gtm.js?id=GTM-QA"></script>`,
        );
      }
      if (u.pathname === "/gtm.js" || u.pathname.startsWith("/sourcepoint/")) {
        return new Response(
          `const b = document.createElement("div"); b.className = "banner"; b.textContent = "Cookies?"; document.body.append(b);
const s = document.createElement("script"); s.src = "http://tracker.example/t.js"; document.body.append(s);`,
          { headers: { "content-type": "text/javascript" } },
        );
      }
      return new Response("", {
        headers: { "content-type": "text/javascript" },
      });
    },
  );
  return {
    hits,
    port: server.addr.port,
    stop: () => server.shutdown().catch(() => {}),
  };
}

const LOOK = `const b = getComputedStyle(document.body);
  return { banner: !!document.querySelector(".banner")?.checkVisibility(),
    locked: b.position === "fixed" || b.overflowY === "hidden" };`;

/** Once the wheel has turned, down then sideways: what the user has. */
const PAGE = `return new Promise((done) => setTimeout(() => {
  const banners = [document, document.querySelector("#cmpwrapper")?.shadowRoot]
    .flatMap((root) => [...root?.querySelectorAll(".banner") ?? []]);
  done({
    banner: !banners.length || banners.some((e) => e.checkVisibility()),
    scrolls: scrollY > 0,
    sideways: scrollX > 0,
    headerAtTop: document.querySelector("header").getBoundingClientRect().top === 0,
    child: Math.round(document.querySelector("i").getBoundingClientRect().left + scrollX),
  });
}, 600));`;

export async function checkConsent(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const web = serve();
  const url = (page: string) => `http://site.example/${page}`;
  const prefs = {
    ...prefsFor(web.port),
    // Every host is this machine, without a port: the lists' rules name none.
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": web.port,
    // The browser knows Google's host as https only; here it is this machine.
    "network.stricttransportsecurity.preloadlist": false,
  };
  const s = await start(bin, { prefs, args: [url("pinned")] });
  const chrome = async (script: string) => {
    await s.m.setContext("chrome");
    return await s.m.executeScript(script);
  };
  const look = async (page: string) => {
    await s.m.setContext("content");
    await s.m.navigate(url(page));
    await sleep(1000);
    return await s.m.executeScript(LOOK);
  };
  const is = (what: string, seen: unknown, want: unknown) => {
    d[what] = seen;
    if (JSON.stringify(seen) === JSON.stringify(want)) return;
    f.push(finding(
      "consent",
      what,
      `${JSON.stringify(seen)} instead of ${JSON.stringify(want)}`,
      "blocks daily use",
      FILE,
    ));
  };
  const HIDDEN = { banner: false, locked: false };
  const SHOWN = { banner: true, locked: true };
  try {
    is("the first page, opened with Hune", await firstPage(s), HIDDEN);
    is("a hidden banner leaves the page locked", await look("pinned"), HIDDEN);
    await chrome(ALLOW("add"));
    is("the shield off: the banner shows", await look("pinned"), SHOWN);
    await chrome(ALLOW("remove"));
    is("the shield on again", await look("pinned"), HIDDEN);
    const wheel = (deltaX: number, deltaY: number) => ({
      type: "scroll",
      x: 300,
      y: 300,
      deltaX,
      deltaY,
    });
    const use = async (tool: string, width: number) => {
      await look(tool);
      await s.m.send("WebDriver:SetWindowRect", { width, height: 900 });
      d[`${tool}: page width`] = await s.m.executeScript("return innerWidth;");
      await s.m.send("WebDriver:PerformActions", {
        actions: [{
          type: "wheel",
          id: "wheel",
          actions: [
            wheel(0, 600),
            { type: "pause", duration: 300 },
            wheel(600, 0),
          ],
        }],
      });
      return await s.m.executeScript(PAGE);
    };
    const KEPT = {
      banner: false,
      scrolls: true,
      sideways: false,
      headerAtTop: true,
      child: EDGE,
    };
    for (const tool of Object.keys(TOOLS)) {
      is(
        `${tool}: hidden, the page as its site made it`,
        await use(tool, 1700),
        {
          ...KEPT,
          // These two pin the page: its body's own place is lost with the pin.
          ...(/commanders|ketch/.test(tool) ? { child: 0 } : {}),
        },
      );
    }
    is(
      "a narrow window: what is too wide can be reached",
      await use("fides", 900),
      {
        ...KEPT,
        sideways: true,
      },
    );
    const pref = (on: boolean) =>
      chrome(`Services.prefs.setBoolPref("hune.cookies.hideBanners", ${on});`);
    const now = async () => {
      await sleep(600);
      await s.m.setContext("content");
      return await s.m.executeScript(LOOK);
    };
    await pref(false);
    is("the setting off: the open page shows it", await now(), SHOWN);
    is("the setting off: the next page too", await look("pinned"), SHOWN);
    await pref(true);
    is("the setting on again, on the open page", await now(), HIDDEN);
    is("the setting on again, on the next page", await look("pinned"), HIDDEN);

    is("the lists are not in place", await settled(s), "on");
    web.hits.length = 0;
    is("a banner that a tag manager loads", await look("tags"), {
      banner: true,
      locked: false,
    });
    is(
      "what left for other sites",
      [...new Set(web.hits)].filter((h) => !h.startsWith("site.example/")),
      [`${TAGS}/gtm.js`],
    );
    // Prisma Media's loader: on the site that needs it, nowhere else.
    for (const host of [LOADED, "site.example"]) {
      web.hits.length = 0;
      await s.m.navigate(`http://${host}/loader`);
      await sleep(1000);
      is(
        `the consent loader on ${host}`,
        web.hits.includes(LOADER),
        host === LOADED,
      );
    }
  } finally {
    await quit(s);
    await web.stop();
  }
}

/** The page of the command line, in its own tab. */
async function firstPage(s: Session): Promise<unknown> {
  await s.m.setContext("chrome");
  const found = await s.m.executeScript(
    `return (async () => {
      for (let i = 0; i < 60; i++) {
        const tab = gBrowser.tabs.find((t) => t.label === "pinned" && !t.hasAttribute("busy"));
        if (tab) { gBrowser.selectedTab = tab; return true; }
        await new Promise((r) => setTimeout(r, 250));
      }
      return false;
    })();`,
  );
  if (!found) return "the page did not open";
  const { value } = await s.m.send("WebDriver:GetWindowHandles", {}).then((
    v,
  ) => ({ value: Array.isArray(v) ? v : (v as { value: string[] }).value }));
  await s.m.setContext("content");
  for (const handle of value as string[]) {
    await s.m.send("WebDriver:SwitchToWindow", { handle, focus: false });
    if (await s.m.executeScript("return document.title;") === "pinned") {
      return await s.m.executeScript(LOOK);
    }
  }
  return "no handle for the page";
}
