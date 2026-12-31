// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, check `passwords-page`: hune://passwords does what
// its buttons say, against Gecko's real login manager, with invented logins
// on a throwaway profile. The test pref "hune.test.reauth" stands in for the
// Windows prompt; the page binds Gecko's real service first, so a build where
// that service moved fails here.
//   sign-in refused   the password stays hidden.
//   sign-in accepted  "Show" shows it, an edit is saved, "Delete" deletes it.
//   everywhere else   Firefox's own password sidebar asks for Windows too.

import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

type M = MarionetteClient;

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function content<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("content");
  return await m.executeScript(script, args) as T;
}

const SEED = `
  const add = (site, user, password) => {
    const o = "https://" + site;
    const i = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
    i.init(o, o, null, user, password, "", "");
    return Services.logins.addLoginAsync(i);
  };
  return (async () => {
    await add("a.example.org", "qa-a", "qa-pass-a");
    await add("b.example.org", "qa-b", "qa-pass-b");
    return true;
  })();`;

/** Every saved login, as Gecko reads it back: "user=password". */
const LOGINS = `return Services.logins.getAllLogins()
  .then((l) => l.map((x) => x.username + "=" + x.password).sort().join());`;

const press = (m: M, label: string) =>
  content<boolean>(
    m,
    `const b = document.querySelector('#detail button[aria-label="' + arguments[0] + '"]');
     // Later: a native question would hold this script.
     setTimeout(() => b?.click(), 0);
     return !!b;`,
    [label],
  );

const SHOWN =
  `return document.querySelector("#detail .mono")?.textContent ?? "";`;

export async function checkPasswordsPage(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "passwords-page",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/pages/passwords.js",
      ),
    );
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "intl.locale.requested": "en-US",
      "hune.test.reauth": "deny",
    },
  });
  const m = s.m;
  const saved = (want: string) =>
    poll(() => chrome<string>(m, LOGINS), (v) => v === want, 10);
  try {
    await sleep(3000);
    await chrome(m, SEED);
    await openTab(m, "about:hune-passwords");
    await poll(
      () =>
        content<boolean>(
          m,
          `return !!document.querySelector('#detail button[aria-label="Show"]');`,
        ),
      Boolean,
      20,
    );

    // The globe of a site with no icon: in the text colour, so seen at night.
    const globe = await content<string[]>(
      m,
      `const i = document.querySelector("#detail .fav img");
       const c = i && getComputedStyle(i);
       return c ? [c.fill, c.color, c.getPropertyValue("-moz-context-properties")] : [];`,
    );
    d.globe = globe;
    if (globe[0] !== globe[1] || globe[2] !== "fill") {
      fail("the globe of a site with no icon is not in the text colour", globe);
    }

    await press(m, "Show");
    await sleep(1000);
    const denied = await content<string>(m, SHOWN);
    d.denied = denied;
    if (denied.includes("qa-pass")) {
      fail("the password shows after a refused sign-in", denied);
    }

    await chrome(
      m,
      `Services.prefs.setStringPref("hune.test.reauth", "allow"); return true;`,
    );
    await press(m, "Show");
    const shown = await poll(
      () => content<string>(m, SHOWN),
      (v) => v === "qa-pass-a",
      10,
    );
    d.shown = shown;
    if (shown !== "qa-pass-a") {
      fail(`"Show" does not show the password after the sign-in`, shown);
    }

    await press(m, "Edit");
    const form = await poll(
      () =>
        content<string>(
          m,
          `return document.querySelector("#detail form input[type=password]")?.value ?? "";`,
        ),
      (v) => v === "qa-pass-a",
      10,
    );
    d.form = form;
    await content(
      m,
      `const form = document.querySelector("#detail form");
       if (!form) return false;
       form.querySelector("input[type=password]").value = "qa-changed";
       form.requestSubmit();
       return true;`,
    );
    const edited = await saved("qa-a=qa-changed,qa-b=qa-pass-b");
    d.edited = edited;
    if (edited !== "qa-a=qa-changed,qa-b=qa-pass-b") {
      fail("an edited password is not saved", edited);
    }

    await poll(() => press(m, "Delete"), Boolean, 10);
    const asked = await poll(
      () => m.send("WebDriver:AcceptAlert", {}).then(() => true, () => false),
      Boolean,
      10,
    );
    const deleted = await saved("qa-b=qa-pass-b");
    d.deleted = { asked, deleted };
    if (deleted !== "qa-b=qa-pass-b") {
      fail(`"Delete" does not delete the login`, d.deleted);
    }

    const sidebarAsks = await chrome<boolean>(
      m,
      `const { LoginHelper } = ChromeUtils.importESModule("resource://gre/modules/LoginHelper.sys.mjs");
       return LoginHelper.getOSAuthEnabled();`,
    );
    d.sidebarAsks = sidebarAsks;
    if (!sidebarAsks) {
      fail("Firefox's password sidebar shows passwords without asking", false);
    }
  } finally {
    await quit(s);
  }
}
