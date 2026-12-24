// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for #174, after an import.
//   import-providers  A sign-in provider the user clicked in the old browser
//                     and that a site only crosses in Hune (a redirect, no
//                     click there) keeps its cookies when bounce tracking
//                     protection deletes what it takes for trackers; a site
//                     crossed the same way that the user never clicked is
//                     deleted, import or not. The delay before a deletion
//                     (an hour) is set to 0 and the deletion run at once.
//                     From a Hune standing in for Zen, then from a Chrome
//                     profile made by hand, whose browser still runs (the
//                     clicks sit in DIPS-wal). A site clicked but with no
//                     sign-in that comes in brings nothing, a click made in
//                     Hune since stays, no date changes, none is in the
//                     future, and one over 45 days old lapses.
//
// Local test sites and temporary profiles only.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { copy } from "@std/fs";
import { DatabaseSync } from "node:sqlite";
import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  start,
} from "./qa-core.ts";
import { item, levelDbFiles } from "./leveldb-fixture.ts";
import {
  importSignins,
  LOCKS,
  POINT_APPDATA,
  PREFS as SIGNIN_PREFS,
} from "./qa-import-signins.ts";

type M = Session["m"];

const CHECK = "import-providers";
const APP = "qa-app.test";
const PROVIDER = "qa-provider.test";
const TRACKER = "qa-tracker.test";
/** Clicked in the old browser, no sign-in there. */
const NO_SIGNIN = "qa-nosignin.test";
/** Clicked in the old browser, then again in Hune before the import. */
const NEWER = "qa-newer.test";
/** Chrome only: signed in with a passkey, no click counted. */
const PASSKEY = "qa-passkey.test";
/** Chrome only: its sign-in is in local storage. */
const STORAGE = "qa-storage.test";
/** Chrome only: its cookie is app-bound, it stays behind. */
const LOCKED = "qa-locked.test";
const FUTURE = "qa-future.test";
const OLD = "qa-old.test";
const MONTH = 30 * 86400;
const DAY_MS = 864e5;

const PREFS = {
  ...SIGNIN_PREFS,
  "network.dns.localDomains": [
    APP,
    PROVIDER,
    TRACKER,
    NEWER,
  ].join(","),
  "privacy.bounceTrackingProtection.bounceTrackingGracePeriodSec": 0,
  // The end of a chain of redirects is seen after a second, not ten.
  "privacy.bounceTrackingProtection.clientBounceDetectionTimerPeriodMS": 1000,
};

function sites() {
  const server: Deno.HttpServer<Deno.NetAddr> = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen: () => {} },
    (req): Response => {
      const url = new URL(req.url);
      const html = { "content-type": "text/html; charset=utf-8" };
      const page = (body: string, headers = {}) =>
        new Response(`<!doctype html>${body}`, {
          headers: { ...html, ...headers },
        });
      const cookie = {
        "set-cookie": `sid=1; Max-Age=${MONTH}; Path=/; HttpOnly`,
      };
      if (url.pathname === "/login") {
        return page(
          `<title>login</title><button onclick="document.title = 'clicked'">Sign in</button>`,
          cookie,
        );
      }
      if (url.pathname === "/start") {
        const to = `http://${url.searchParams.get("via")}:${port}/authorize`;
        return page(
          `<title>start</title><script>setTimeout(() => { location.href = "${to}"; }, 300)</script>`,
        );
      }
      if (url.pathname === "/authorize") {
        return new Response(null, {
          status: 302,
          headers: { ...cookie, location: `http://${APP}:${port}/back` },
        });
      }
      return page(`<title>${url.pathname.slice(1)}</title>`);
    },
  );
  const port: number = server.addr.port;
  return { port, close: () => server.shutdown() };
}

/** Opens a page in a new tab and waits for its title. */
async function open(m: M, url: string, title: string): Promise<void> {
  await m.setContext("chrome");
  await m.executeScript(
    `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;`,
    [url],
  );
  await poll(
    () => m.executeScript(`return gBrowser.selectedBrowser.contentTitle;`),
    (t: string) => t === title,
    20,
  );
}

/** Crosses a site by a redirect, with no click on it. */
async function cross(m: M, port: number, via: string): Promise<void> {
  await open(m, `http://${APP}:${port}/start?via=${via}`, "back");
  await poll(
    () =>
      m.executeScript(
        `const s = Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection);
         return s.testGetBounceTrackerCandidateHosts({}).some((e) => e.siteHost === arguments[0]) ||
           s.testGetUserActivationHosts({}).some((e) => e.siteHost === arguments[0]);`,
        [via],
      ),
    Boolean,
    15,
  );
}

const STATE = `
  const s = Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection);
  const hosts = (list) => list.map((e) => e.siteHost).sort();
  return {
    taken: hosts(s.testGetBounceTrackerCandidateHosts({})),
    used: hosts(s.testGetUserActivationHosts({})),
    times: Object.fromEntries(s.testGetUserActivationHosts({}).map((e) => [e.siteHost, e.timeStamp])),
    cookies: arguments[0].filter((h) => Services.cookies.getCookiesFromHost(h, {}).length),
  };`;

const PURGE = `
  return Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection)
    .testRunPurgeBounceTrackers().then(() => true);`;

/** A click on each of these sites at `ms`, without opening them. */
const CLICKED = `
  const [sites, ms] = arguments;
  const s = Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection);
  for (const site of sites) s.testAddUserActivation({}, site, ms * 1000);
  return true;`;

/** Sites taken for trackers, sites the user used (and when, in
 *  microseconds), and who has cookies. */
interface State {
  taken: string[];
  used: string[];
  times: Record<string, number>;
  cookies: string[];
}

const same = (a: string[], b: string[]) =>
  JSON.stringify(a) === JSON.stringify([...b].sort());

/**
 * A Chrome profile made by hand, its browser still running: the sites the
 * user clicked are in DIPS (Chromium's btm_database.cc, version 12), which
 * Chromium keeps in WAL mode. Returns the open database, to be closed.
 */
function plantChrome(
  base: string,
  port: number,
  clicks: Record<string, number>,
): DatabaseSync {
  const userData = path.join(base, "Local", "Google", "Chrome", "User Data");
  const dir = path.join(userData, "Default");
  Deno.mkdirSync(path.join(dir, "Network"), { recursive: true });
  Deno.mkdirSync(path.join(base, "Roaming"), { recursive: true });
  Deno.writeTextFileSync(
    path.join(userData, "Local State"),
    JSON.stringify({
      profile: { info_cache: { Default: { name: "Fixture" } } },
    }),
  );
  // Chrome's migrator offers a profile only when it holds something.
  Deno.writeTextFileSync(
    path.join(dir, "Bookmarks"),
    JSON.stringify({
      roots: {
        bookmark_bar: {
          type: "folder",
          name: "Bar",
          children: [{ type: "url", name: "QA", url: "https://qa.example/" }],
        },
        other: { type: "folder", name: "Other", children: [] },
      },
      version: 1,
    }),
  );
  const time = (ms: number) => (BigInt(ms) + 11644473600000n) * 1000n;
  const cookies = new DatabaseSync(path.join(dir, "Network", "Cookies"));
  cookies.exec(`
    CREATE TABLE meta (key LONGVARCHAR PRIMARY KEY, value LONGVARCHAR);
    INSERT INTO meta VALUES ('version', '24');
    CREATE TABLE cookies (host_key TEXT, top_frame_site_key TEXT, name TEXT, value TEXT, encrypted_value BLOB,
      path TEXT, expires_utc INTEGER, is_secure INTEGER, is_httponly INTEGER, is_persistent INTEGER,
      samesite INTEGER, source_scheme INTEGER);`);
  const cookie = cookies.prepare(
    "INSERT INTO cookies VALUES (?, '', 'sid', ?, ?, '/', ?, 0, 1, 1, -1, 1)",
  );
  const until = time(Date.now() + MONTH * 1000);
  for (const h of [PROVIDER, TRACKER, NEWER, PASSKEY, FUTURE, OLD]) {
    cookie.run(h, "1", new Uint8Array(0), until);
  }
  cookie.run(
    LOCKED,
    "",
    new TextEncoder().encode("v20" + "x".repeat(40)),
    until,
  );
  cookies.close();
  const store = path.join(dir, "Local Storage", "leveldb");
  Deno.mkdirSync(store, { recursive: true });
  const token = [item(`http://${STORAGE}:${port}`, "token", "1")];
  for (
    const [name, bytes] of Object.entries(levelDbFiles(token, token, token))
  ) {
    Deno.writeFileSync(path.join(store, name), bytes);
  }
  const dips = new DatabaseSync(path.join(dir, "DIPS"));
  dips.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE bounces(site TEXT PRIMARY KEY NOT NULL,
      first_user_activation_time INTEGER, last_user_activation_time INTEGER,
      first_bounce_time INTEGER, last_bounce_time INTEGER,
      first_web_authn_assertion_time INTEGER, last_web_authn_assertion_time INTEGER);
    CREATE TABLE meta(key LONGVARCHAR NOT NULL UNIQUE PRIMARY KEY, value LONGVARCHAR);
    INSERT INTO meta VALUES ('version', '12'), ('last_compatible_version', '12');`);
  const row = dips.prepare("INSERT INTO bounces VALUES (?, ?, ?, ?, ?, ?, ?)");
  // The first click is older than the last one.
  for (const [site, ms] of Object.entries(clicks)) {
    const range = [time(ms - DAY_MS), time(ms)];
    const none = [null, null];
    if (site === PASSKEY) row.run(site, ...none, ...none, ...range);
    else row.run(site, ...range, ...none, ...none);
  }
  const bounced = time(Date.now() - DAY_MS);
  row.run(TRACKER, null, null, bounced, bounced, null, null);
  return dips;
}

export async function checkImportProviders(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      CHECK,
      what,
      JSON.stringify(got),
      "visible bug",
      "hune/chrome/pages/import.js",
    ));
  const web = sites();
  const work = Deno.makeTempDirSync({ prefix: "hune-qa-providers-" });
  let old: Session | undefined;
  let hune: Session | undefined;
  let dips: DatabaseSync | undefined;
  // Imports into a fresh Hune where the user already clicked on NEWER, then
  // crosses the provider and the tracker there and runs the deletion.
  const run = async (key: string, base: string) => {
    hune = await start(bin, {
      prefs: { ...PREFS, "hune.import.defaultBrowser": key },
    });
    const { m } = hune;
    await m.setContext("chrome");
    await m.executeScript(POINT_APPDATA, [base]);
    const clickedAt = Date.now();
    await m.executeScript(CLICKED, [[NEWER], clickedAt]);
    await importSignins(m);
    await m.setContext("chrome");
    const state = () =>
      m.executeScript(STATE, [[PROVIDER, TRACKER]]) as Promise<State>;
    const imported = await state();
    for (const site of [PROVIDER, TRACKER]) await cross(m, web.port, site);
    const crossed = await state();
    await m.executeScript(PURGE);
    const purged = await state();
    await quit(hune);
    hune = undefined;
    const got = { imported, crossed, purged };
    d[key] = got;
    if (imported.cookies.length !== 2) {
      bad(`${key}: the cookies did not come with the import`, imported);
    }
    if (!purged.cookies.includes(PROVIDER)) {
      bad(
        `${key}: the provider's sign-in was deleted, with no click in Hune`,
        got,
      );
    }
    if (purged.cookies.includes(TRACKER)) {
      bad(
        `${key}: a site never clicked was not deleted: too much came in`,
        got,
      );
    }
    if (imported.times[NEWER] !== clickedAt * 1000) {
      bad(`${key}: a click made in Hune since was replaced`, {
        got: imported.times[NEWER],
        want: clickedAt * 1000,
      });
    }
    return got;
  };
  try {
    // The old browser: a sign-in at the provider, with a click there, and a
    // site that only ever redirected.
    // The tour is done there: its tab would open over the page to click.
    old = await start(bin, {
      prefs: {
        ...PREFS,
        "hune.onboarding.done": true,
        "hune.onboarding.shown": true,
      },
    });
    const { m } = old;
    await open(m, `http://${PROVIDER}:${web.port}/login`, "login");
    const at = await m.executeScript(
      `const b = gBrowser.selectedBrowser.getBoundingClientRect();
       return [Math.round(b.left) + 30, Math.round(b.top) + 18];`,
    ) as number[];
    await m.send("WebDriver:PerformActions", {
      actions: [{
        type: "pointer",
        id: "mouse",
        parameters: { pointerType: "mouse" },
        actions: [
          { type: "pointerMove", duration: 0, x: at[0], y: at[1] },
          { type: "pointerDown", button: 0 },
          { type: "pointerUp", button: 0 },
        ],
      }],
    });
    const clicked = await poll(
      () => m.executeScript(`return gBrowser.selectedBrowser.contentTitle;`),
      (t: string) => t === "clicked",
      10,
    );
    await cross(m, web.port, TRACKER);
    await open(m, `http://${NEWER}:${web.port}/login`, "login");
    await m.executeScript(CLICKED, [
      [NEWER, NO_SIGNIN],
      Date.now() - DAY_MS,
    ]);
    const before = await m.executeScript(STATE, [
      [PROVIDER, TRACKER],
    ]) as State;
    d.old = { clicked, ...before };
    if (!same(before.used, [PROVIDER, NEWER, NO_SIGNIN])) {
      bad("the old browser: the test itself is broken", d.old);
    }
    await quit(old);

    const root = path.join(work, "Roaming", "zen");
    const dir = path.join(root, "Profiles", "qa.fixture");
    Deno.mkdirSync(dir, { recursive: true });
    Deno.mkdirSync(path.join(work, "Local"), { recursive: true });
    for (const e of Deno.readDirSync(old.profile)) {
      if (LOCKS.has(e.name)) continue;
      await copy(path.join(old.profile, e.name), path.join(dir, e.name));
    }
    Deno.writeTextFileSync(
      path.join(root, "profiles.ini"),
      "[Profile0]\nName=Fixture\nIsRelative=1\nPath=Profiles/qa.fixture\nDefault=1\n",
    );
    const zen = await run("zen", work);
    if (!same(zen.imported.used, [PROVIDER, NEWER])) {
      bad("zen: a site with no sign-in came in", zen.imported);
    }
    if (zen.imported.times[PROVIDER] !== before.times[PROVIDER]) {
      bad("zen: the date of the click changed", {
        got: zen.imported.times[PROVIDER],
        want: before.times[PROVIDER],
      });
    }

    const yesterday = Date.now() - DAY_MS;
    const base = path.join(work, "chrome");
    dips = plantChrome(base, web.port, {
      [PROVIDER]: yesterday,
      [NEWER]: yesterday,
      [NO_SIGNIN]: yesterday,
      [PASSKEY]: yesterday,
      [STORAGE]: yesterday,
      [LOCKED]: yesterday,
      [FUTURE]: Date.now() + DAY_MS,
      [OLD]: Date.now() - 50 * DAY_MS,
    });
    const chrome = await run("chrome", base);
    const kept = [PROVIDER, NEWER, PASSKEY, STORAGE];
    if (!same(chrome.imported.used, [...kept, OLD])) {
      bad("chrome: not the sites used there whose sign-in came", {
        got: chrome.imported.used,
        want: [...kept, OLD].sort(),
      });
    }
    for (const site of [PROVIDER, PASSKEY, STORAGE]) {
      if (chrome.imported.times[site] !== yesterday * 1000) {
        bad(`chrome: ${site}: the date of the click changed`, {
          got: chrome.imported.times[site],
          want: yesterday * 1000,
        });
      }
    }
    if (chrome.purged.used.includes(OLD)) {
      bad("chrome: a click over 45 days old did not lapse", chrome.purged);
    }
  } finally {
    dips?.close();
    if (hune) await quit(hune);
    if (old) await quit(old).catch(() => false);
    await web.close();
    try {
      Deno.removeSync(work, { recursive: true });
    } catch { /* removed with the run's sandbox */ }
  }
}
