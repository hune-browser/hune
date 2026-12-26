// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for #174, sign-ins made in Hune itself.
//   signin-kept  sites made up here, over HTTPS, with every default of Hune
//                in place (strict protection, HTTPS only, query stripping):
//                a sign-in at the site and one through another site (a
//                redirect there and back, a pop-up) work, and what each kind
//                of site keeps of it is still there when its tab wakes up
//                from sleep, after a restart, after a crash and after bounce
//                tracking protection has run. And once the user clears a
//                site, or every site, its sleeping tab gives nothing back.
//
// Local test sites and temporary profiles only; no real site, no account.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { makeCertificate } from "./qa-stream-upload.ts";

type M = Session["m"];

const CHECK = "signin-kept";
/** Keeps its own sign-in, in every way a site can. */
const APP = "qa-app.test";
/** Signs in through PROVIDER, by a redirect. */
const SHOP = "qa-shop.test";
/** Signs in through PROVIDER, in a pop-up. */
const CLUB = "qa-club.test";
const PROVIDER = "qa-provider.test";
const MONTH = 30 * 86400;

const PREFS = {
  "network.dns.localDomains": [APP, SHOP, CLUB, PROVIDER].join(","),
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

/** What the sign-ins of the web hand over in an address. */
const PARAMS = {
  code: "4/0AbCdEf-_x",
  state: "st.1-2_3",
  session_state: "a1b2",
  iss: "https://issuer.example",
  scope: "openid email",
  authuser: "0",
  prompt: "none",
  id_token: "eyJhbGciOi.J9.x",
  access_token: "ya29.x",
  oauth_token: "tok",
  oauth_verifier: "ver",
  ticket: "ST-1",
  RelayState: "/home",
  token_hash: "pkce_1",
  client_id: "c1",
  redirect_uri: "https://x.example/cb",
  code_challenge: "abc",
  nonce: "n1",
  login_hint: "a@b.example",
  hd: "b.example",
};

/** Kept by the page itself; the lengths are those of a flag, a small token, a
 *  signed token with its claims, and an app's whole session. */
const SIZES = { flag: 8, small: 1500, token: 4000, app: 60000 };

const HOME =
  `<!doctype html><title>home</title><textarea id=t></textarea><script>
const sizes = ${JSON.stringify(SIZES)};
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open("auth", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const q = new URLSearchParams(location.search);
(async () => {
  if (q.has("fresh")) {
    localStorage.token = "ls";
    for (const [k, n] of Object.entries(sizes)) if (!q.has("only") || q.get("only") === k) sessionStorage[k] = k + "x".repeat(n - k.length);
    const tx = (await db()).transaction("kv", "readwrite");
    tx.objectStore("kv").put("idb", "token");
    await new Promise((ok) => { tx.oncomplete = ok; });
    history.replaceState(null, "", "/home");
  }
  const idb = await new Promise(async (ok) => {
    const g = (await db()).transaction("kv").objectStore("kv").get("token");
    g.onsuccess = () => ok(g.result ?? null);
  });
  const session = Object.fromEntries(Object.entries(sizes).map(([k, n]) => [k, sessionStorage[k]?.length === n]));
  await fetch("/report", { method: "POST", body: JSON.stringify({ ls: localStorage.token ?? null, idb, session }) });
  document.title = "reported";
})().catch((e) => { document.title = "failed: " + e; });
</script>`;

const CLUB_PAGE = `<!doctype html><title>club</title>
<button style="position:fixed;inset:0;width:100%;height:100%" onclick="go()">Sign in</button><script>
function go() {
  window.pop = open("https://${PROVIDER}:" + location.port + "/popup?origin=" + encodeURIComponent(location.origin), "signin", "width=480,height=560");
}
addEventListener("message", async (e) => {
  await fetch("/exchange?ticket=" + e.data);
  document.title = "club in";
});
</script>`;

interface Hit {
  host: string;
  path: string;
  cookies: string[];
  body?: {
    ls: string | null;
    idb: string | null;
    session: Record<string, boolean>;
  };
  query: Record<string, string>;
}

function sites(dir: string) {
  const hits: Hit[] = [];
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    {
      hostname: "127.0.0.1",
      port: 0,
      onListen: () => {},
      ...makeCertificate(dir),
    },
    async (req): Promise<Response> => {
      const url = new URL(req.url);
      const host = url.hostname;
      const port = server.addr.port;
      const cookies = (req.headers.get("cookie") ?? "").split("; ")
        .map((c) => c.split("=")[0]).filter(Boolean).sort();
      hits.push({
        host,
        path: url.pathname,
        cookies,
        query: Object.fromEntries(url.searchParams),
        ...(url.pathname === "/report"
          ? { body: await req.json() as unknown as Hit["body"] }
          : {}),
      });
      const cookie = (...list: string[]) =>
        list.map((c) =>
          ["set-cookie", `${c}; Path=/; Secure`] as [string, string]
        );
      const signedIn = cookie(
        `sid=1; Max-Age=${MONTH}; HttpOnly; SameSite=Lax`,
        `__Host-token=1; Max-Age=${MONTH}; HttpOnly; SameSite=Strict`,
        `ses=1; HttpOnly; SameSite=Lax`,
      );
      const html = ["content-type", "text/html; charset=utf-8"] as [
        string,
        string,
      ];
      const page = (body: string, headers: [string, string][] = []) =>
        new Response(body, { headers: [html, ...headers] });
      const to = (location: string, headers: [string, string][] = []) =>
        new Response(null, {
          status: 302,
          headers: [["location", location], ...headers],
        });
      const button = (title: string, href: string) =>
        page(
          `<!doctype html><title>${title}</title><form method="post" action="${href}"><button style="position:fixed;inset:0;width:100%;height:100%">Go</button></form>`,
        );
      switch (url.pathname) {
        case "/login":
          return host === SHOP
            ? button("login", "/start")
            : button("login", "/in");
        case "/in":
          return to(
            "/home?fresh" + (url.search ? "&" + url.search.slice(1) : ""),
            signedIn,
          );
        case "/home":
          return page(HOME);
        case "/start":
          return to(
            `https://${PROVIDER}:${port}/authorize?${new URLSearchParams(
              PARAMS,
            )}`,
            cookie("state=1; HttpOnly; SameSite=Lax"),
          );
        case "/authorize":
          // Already signed in there: straight back, no click.
          return cookies.includes("sid")
            ? to(
              `https://${SHOP}:${port}/callback?${new URLSearchParams(PARAMS)}`,
            )
            : button("provider", "/authorized");
        case "/authorized":
          return to(
            `https://${SHOP}:${port}/callback?${new URLSearchParams(PARAMS)}`,
            signedIn,
          );
        case "/callback":
          return cookies.includes("state")
            ? to("/home?fresh", signedIn)
            : page("<!doctype html><title>no state cookie</title>");
        case "/popup":
          return page(
            `<!doctype html><title>popup</title><button style="position:fixed;inset:0;width:100%;height:100%" onclick="opener.postMessage('T1', '${
              url.searchParams.get("origin")
            }'); window.close()">Allow</button>`,
          );
        case "/exchange":
          return new Response("ok", { headers: signedIn });
        case "/club":
          return page(CLUB_PAGE);
        default:
          return page("<!doctype html><title>ok</title>");
      }
    },
  );
  return { port: server.addr.port, hits, close: () => server.shutdown() };
}

const TRUST = `
  Cc["@mozilla.org/security/certoverride;1"].getService(Ci.nsICertOverrideService)
    .setDisableAllSecurityChecksAndLetAttackersInterceptMyData(true);
  return true;`;

/** A click in the middle of the page in front, as the mouse makes it. */
const CLICK = `
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  const b = win.gBrowser.selectedBrowser.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  for (const type of ["mousemove", "mousedown", "mouseup"]) {
    win.synthesizeMouseEvent(type, x, y, { button: 0, buttons: type === "mousedown" ? 1 : 0, clickCount: type === "mousemove" ? 0 : 1 },
      { toWindow: true, isAsyncEnabled: false });
  }
  return win.gBrowser.selectedBrowser.currentURI.spec;`;

const WINDOW =
  `const win = Services.wm.getMostRecentWindow("navigator:browser");`;
const TITLE = `${WINDOW} return win.gBrowser.selectedBrowser.contentTitle;`;
/** The tab of a site goes to sleep behind another one, then is shown again (unless `stay`). */
const SLEEP = `
  const [host, stay] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const tab = stay ? gBrowser.selectedTab : gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.asciiHost === host);
    (window.__asleep ??= {})[host] = tab;
    gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank");
    await wait(1000);
    await gBrowser.prepareDiscardBrowser(tab);
    gBrowser.discardBrowser(tab);
    const slept = tab.hasAttribute("pending");
    await wait(300);
    if (!stay) gBrowser.selectedTab = tab;
    return slept;
  })();`;
/** "Forget this site" (hune-privacy/forget.ts), without its question. */
const FORGET = `
  return ChromeUtils.importESModule("moz-src:///toolkit/components/forgetaboutsite/ForgetAboutSite.sys.mjs")
    .ForgetAboutSite.removeDataFromBaseDomain(arguments[0]).then(() => true);`;
/** Settings, "Clear cookies and site data" (settings.js, renderClearSiteData). */
const CLEAR = `
  return new Promise((ok) => Services.clearData.deleteData(
    Ci.nsIClearDataService.CLEAR_COOKIES | Ci.nsIClearDataService.CLEAR_DOM_STORAGES,
    { onDataDeleted: () => ok(true) }));`;
const SHOW = `
  const [host] = arguments;
  const tab = gBrowser.tabs.find((t) => SessionStore.getTabState(t).includes("//" + host + ":"));
  gBrowser.selectedTab = tab;
  return !!tab;`;
/** What takes a site for a tracker once an hour, now. */
const PURGE = `
  return Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection)
    .testRunPurgeBounceTrackers().then((sites) => sites.map(String));`;

export async function checkSigninKept(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        CHECK,
        what,
        JSON.stringify(got),
        "blocks daily use",
        "hune/prefs/hune.js",
      ),
    );
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-signin-" });
  const web = sites(dir);
  const at = (host: string, page: string) =>
    `https://${host}:${web.port}${page}`;
  let s: Session | undefined;
  const run = async (profile?: string, prefs = {}) => {
    s = await start(bin, { profile, prefs: { ...PREFS, ...prefs } });
    await s.m.setContext("chrome");
    await sleep(2000);
    await s.m.executeScript(TRUST);
    return s.m;
  };
  const title = async (m: M, want: string) => {
    const got = await poll(
      () => m.executeScript(TITLE) as Promise<string>,
      (t) => t === want,
      15,
    );
    if (got !== want) throw new Error(`the page says "${got}", not "${want}"`);
  };
  const open = async (m: M, url: string, want: string) => {
    await m.executeScript(
      `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;`,
      [url],
    );
    await title(m, want);
  };
  /** The mouse on the page's button, until the page moves on. */
  const click = async (m: M, want: string) => {
    // A new page takes no click before its first paint.
    await sleep(600);
    await m.executeScript(CLICK);
    await title(m, want);
  };
  /** What a site finds of its sign-in at its next report. */
  const kept = async (
    when: string,
    host: string,
    load: () => Promise<unknown>,
  ) => {
    const from = web.hits.length;
    const did = await load();
    const hit = await poll(
      () =>
        Promise.resolve(
          web.hits.slice(from).find((h) =>
            h.host === host && h.path === "/report"
          ) ?? null,
        ),
      (h) => h !== null,
      15,
    );
    const lost = [
      ...["__Host-token", "ses", "sid"].filter((c) => !hit?.cookies.includes(c))
        .map((c) => `cookie ${c}`),
      ...(hit?.body?.ls ? [] : ["local storage"]),
      ...(hit?.body?.idb ? [] : ["IndexedDB"]),
    ];
    const tab = Object.entries(hit?.body?.session ?? {}).filter(([, ok]) => !ok)
      .map(([k]) => `session storage "${k}"`);
    d[`${when}, ${host}`] = { did, lost, tab };
    return { did, lost, tab };
  };
  try {
    let m = await run();
    await open(m, at(APP, "/login"), "login");
    await click(m, "reported");
    await open(m, at(SHOP, "/login"), "login");
    await click(m, "provider");
    await click(m, "reported");
    const last = (host: string, page: string) =>
      web.hits.filter((h) => h.host === host && h.path === page).at(-1);
    const params = {
      there: last(PROVIDER, "/authorize")?.query,
      back: last(SHOP, "/callback")?.query,
    };
    for (const [way, query] of Object.entries(params)) {
      const lost = Object.entries(PARAMS).filter(([k, v]) => query?.[k] !== v)
        .map(([k]) => k);
      if (lost.length) {
        bad(
          `the way ${way} of a sign-in through another site lost parts`,
          lost,
        );
      }
    }
    // Signed in at the provider already: there and back with no click.
    await open(m, at(SHOP, "/start"), "reported");
    // In a pop-up, which hands the answer over and closes itself.
    await open(m, at(CLUB, "/club"), "club");
    await click(m, "popup");
    await click(m, "club in");
    // This page keeps cookies only.
    const cookies = (got: { lost: string[] }) =>
      got.lost.filter((x) => x.startsWith("cookie"));
    const club = async (when: string) => {
      const got = await kept(
        when,
        CLUB,
        () => open(m, at(CLUB, "/home"), "reported"),
      );
      if (cookies(got).length) {
        bad(`${CLUB}: signed in through a pop-up, lost ${when}`, got);
      }
    };
    await club("at once");
    for (const host of [APP, SHOP]) {
      const got = await kept(
        "awake again",
        host,
        () => m.executeScript(SLEEP, [host]),
      );
      if (!got.did) bad(`${host}: its tab did not sleep`, got);
      if (got.lost.length || got.tab.length) {
        bad(`${host}: a tab back from sleep has lost the sign-in`, got);
      }
    }
    // The page restored in front would load before TRUST.
    await m.executeScript(
      `gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank"); return true;`,
    );
    await sleep(1000);
    const { profile } = s!;
    await quit(s!);
    m = await run(profile, {
      "privacy.bounceTrackingProtection.bounceTrackingGracePeriodSec": 0,
    });
    for (const host of [APP, SHOP]) {
      const got = await kept(
        "restarted",
        host,
        () => m.executeScript(SHOW, [host]),
      );
      if (got.lost.length || got.tab.length) {
        bad(`${host}: the sign-in is lost after a restart`, got);
      }
    }
    await open(m, at(SHOP, "/start"), "reported");
    d.purged = await m.executeScript(PURGE);
    for (const host of [APP, SHOP]) {
      const got = await kept(
        "after the trackers' purge",
        host,
        () => open(m, at(host, "/home"), "reported"),
      );
      if (got.lost.length) {
        bad(`${host}: bounce tracking protection took the sign-in`, got);
      }
    }
    await club("after the trackers' purge");
    // A new sign-in, and Hune gone three seconds later without closing.
    await m.executeScript(`Services.cookies.removeAll(); return true;`);
    await open(m, at(APP, "/login"), "login");
    await click(m, "reported");
    await sleep(3000);
    s!.child.kill();
    await s!.child.status;
    m = await run(profile);
    const got = await kept(
      "after a crash",
      APP,
      () => open(m, at(APP, "/home"), "reported"),
    );
    // A cookie with no expiry date is saved with the session, once a minute.
    const lost = got.lost.filter((x) => x !== "cookie ses");
    if (lost.length) bad(`${APP}: the sign-in is lost after a crash`, got);
    // Cleared by the user while their tabs sleep.
    const wake = async (when: string, host: string) => {
      const got = await kept(
        when,
        host,
        () =>
          m.executeScript(
            `gBrowser.selectedTab = window.__asleep[arguments[0]]; return true;`,
            [host],
          ),
      );
      return { ...got, all: got.tab.length === Object.keys(SIZES).length };
    };
    const asleep = async (host: string) => {
      await open(m, at(host, "/home?fresh"), "reported");
      await sleep(1500);
      if (!await m.executeScript(SLEEP, [host, true])) {
        bad(`${host}: its tab did not sleep`, {});
      }
    };
    for (const host of [APP, SHOP]) await asleep(host);
    await m.executeScript(FORGET, [SHOP]);
    const forgotten = await wake("forgotten asleep", SHOP);
    if (!forgotten.all) {
      bad(`${SHOP}: forgotten, its sleeping tab gave its data back`, forgotten);
    }
    const other = await wake("another site forgotten", APP);
    if (other.tab.length) {
      bad(`${APP}: another site was forgotten, this one lost data`, other);
    }
    await asleep(APP);
    await m.executeScript(CLEAR);
    const cleared = await wake("everything cleared asleep", APP);
    if (!cleared.all) {
      bad(`${APP}: site data cleared, its sleeping tab gave it back`, cleared);
    }
  } finally {
    if (s) await quit(s);
    await web.close();
    Deno.removeSync(dir, { recursive: true });
  }
}
