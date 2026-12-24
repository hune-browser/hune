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
//
// Local test sites and temporary profiles only.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { copy } from "@std/fs";
import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  start,
} from "./qa-core.ts";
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
const MONTH = 30 * 86400;

const PREFS = {
  ...SIGNIN_PREFS,
  "network.dns.localDomains": [APP, PROVIDER, TRACKER].join(","),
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
    cookies: arguments[0].filter((h) => Services.cookies.getCookiesFromHost(h, {}).length),
  };`;

const PURGE = `
  return Cc["@mozilla.org/bounce-tracking-protection;1"].getService(Ci.nsIBounceTrackingProtection)
    .testRunPurgeBounceTrackers().then(() => true);`;

/** Sites taken for trackers, sites the user used, and who has cookies. */
interface State {
  taken: string[];
  used: string[];
  cookies: string[];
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
    let m = old.m;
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
    const before = await m.executeScript(STATE, [
      [PROVIDER, TRACKER],
    ]) as State;
    d.old = { clicked, ...before };
    if (!before.used.includes(PROVIDER) || before.used.includes(TRACKER)) {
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
    hune = await start(bin, {
      prefs: { ...PREFS, "hune.import.defaultBrowser": "zen" },
    });
    m = hune.m;
    await m.setContext("chrome");
    await m.executeScript(POINT_APPDATA, [work]);
    await importSignins(m);
    await m.setContext("chrome");
    const imported = await m.executeScript(STATE, [
      [PROVIDER, TRACKER],
    ]) as State;
    for (const site of [PROVIDER, TRACKER]) await cross(m, web.port, site);
    const crossed = await m.executeScript(STATE, [
      [PROVIDER, TRACKER],
    ]) as State;
    await m.executeScript(PURGE);
    const purged = await m.executeScript(STATE, [
      [PROVIDER, TRACKER],
    ]) as State;
    d.hune = { imported, crossed, purged };
    if (imported.cookies.length !== 2) {
      bad("the cookies did not come with the import", imported);
    }
    if (!purged.cookies.includes(PROVIDER)) {
      bad("the provider's sign-in was deleted, with no click in Hune", d.hune);
    }
    if (purged.cookies.includes(TRACKER)) {
      bad("a site never clicked was not deleted: too much came in", d.hune);
    }
  } finally {
    if (hune) await quit(hune);
    if (old) await quit(old).catch(() => false);
    await web.close();
    try {
      Deno.removeSync(work, { recursive: true });
    } catch { /* removed with the run's sandbox */ }
  }
}
