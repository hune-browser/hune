// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, check `settings-dialogs`: the buttons of
// hune://settings that open a dialog do open it, on a throwaway profile with
// an invented password.
//   primary password  "Set…" sets it (Gecko's own token says so), a saved
//                     login stays readable, a wrong current password is
//                     refused, "Change…" changes it, "Remove" removes it.
//   saved passwords   the row says how many there are.
//   certificates      "Show" opens the certificate manager.
// Shots of each state go to shots/ for the pull request.

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

type M = MarionetteClient;

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "intl.locale.requested": "en-US",
};

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function content<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("content");
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    await m.setContext("chrome");
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `settings-dialogs-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/** The row of Settings whose title is arguments[0]. */
const ROW = `
  const row = [...document.querySelectorAll("#sections .srow")]
    .find((r) => r.querySelector(".t")?.textContent === arguments[0]);
`;

/** Clicks the row's button whose text starts with arguments[1]. */
async function click(m: M, title: string, label: string): Promise<boolean> {
  return await content<boolean>(
    m,
    `${ROW}
     row?.scrollIntoView({ block: "center" });
     const b = [...(row?.querySelectorAll("button") ?? [])]
       .find((x) => x.textContent.startsWith(arguments[1]));
     b?.click();
     return !!b;`,
    [title, label],
  );
}

const DIALOG = `const d = document.querySelector("dialog.set-dialog[open]");`;

/** Types into the open dialog, field by field, and sends it. */
const SEND = `${DIALOG}
  const fields = [...d.querySelectorAll("input")];
  arguments[0].forEach((v, i) => { fields[i].value = v; });
  d.querySelector("button[type=submit]").click();
  return fields.length;`;

/** Gecko's own word on the primary password, and on the saved login. */
const TOKEN = `return (async () => {
  const token = Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(Ci.nsIPKCS11Token);
  const read = async () => (await Services.logins.getAllLogins()).map((l) => l.password).join();
  return { set: token.hasPassword, login: token.hasPassword && !token.isLoggedIn ? "locked" : await read() };
})();`;

interface Token {
  set: boolean;
  login: string;
}

export async function checkSettingsDialogs(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "settings-dialogs",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/pages/settings.js",
      ),
    );
  const s = await start(bin, { prefs: PREFS });
  const m = s.m;
  const isOpen = () => content<boolean>(m, `${DIALOG} return !!d;`);
  const open = async (label: string) => {
    const found = await click(m, "Primary password", label);
    return found && await poll(isOpen, Boolean, 10);
  };
  const send = async (values: string[]) => {
    const n = await content<number>(m, SEND, [values]);
    if (n !== values.length) fail("fields of the dialog", { n, values });
  };
  const closed = () => poll(isOpen, (v) => v === false, 15);
  const token = () => chrome<Token>(m, TOKEN);
  try {
    await sleep(3000);
    await chrome(
      m,
      `const o = "https://qa.example.org";
       const i = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
       i.init(o, o, null, "qa-user", "qa-pass", "", "");
       return Services.logins.addLoginAsync(i).then(() => true);`,
    );
    await openTab(m, "about:settings#passwords");
    await poll(
      () =>
        content<boolean>(m, `${ROW} return !!row?.querySelector("button");`, [
          "Primary password",
        ]),
      Boolean,
      20,
    );
    await sleep(500);

    const count = await poll(
      () =>
        content<string>(
          m,
          `return document.querySelector("#passwords").textContent.match(/(\\d+) saved passwords?/)?.[1] ?? "";`,
        ),
      (n) => n === "1",
      10,
    );
    d.count = count;
    if (count !== "1") fail("one login saved, the row counts", count);

    // ---- set
    const label = await content<string>(
      m,
      `${ROW} return row.querySelector("button").textContent;`,
      ["Primary password"],
    );
    d.button = label;
    if (!await open(label)) {
      await shot(m, "primary-nothing");
      fail(`"${label}" of the primary password opens nothing`, label);
    } else {
      await shot(m, "primary-set");
      await send(["qa-first", "qa-other"]);
      await sleep(500);
      const mismatch = await content<string>(
        m,
        `${DIALOG} return d?.querySelector("[role=alert]")?.textContent ?? "";`,
      );
      if (!mismatch || (await token()).set) {
        fail("two different passwords are accepted", mismatch);
      }
      await send(["qa-first", "qa-first"]);
      await closed();
      const set = await token();
      d.set = set;
      await shot(m, "primary-is-set");
      if (!set.set || set.login !== "qa-pass") {
        fail("the primary password is not set, or the login is lost", set);
      }

      // ---- change: a wrong current password, then the right one
      if (!await open("Change")) fail(`"Change…" opens nothing`, set);
      else {
        await send(["qa-wrong", "qa-second", "qa-second"]);
        const refused = await poll(
          () =>
            content<string>(
              m,
              `${DIALOG} return d?.querySelector("[role=alert]")?.textContent ?? "";`,
            ),
          Boolean,
          10,
        );
        d.refused = refused;
        await shot(m, "primary-wrong");
        if (!refused) fail("a wrong current password is not refused", refused);
        await send(["qa-first", "qa-second", "qa-second"]);
        await closed();
        const opens = await chrome<{ first: boolean; second: boolean }>(
          m,
          `const token = Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(Ci.nsIPKCS11Token);
           const opens = (pw) => token.changePassword(pw, pw).then(() => true, () => false);
           return (async () => ({ first: await opens("qa-first"), second: await opens("qa-second") }))();`,
        );
        d.changed = opens;
        if (opens.first || !opens.second) {
          fail("the primary password is not changed", opens);
        }
      }

      // ---- remove
      if (!await open("Remove")) fail(`"Remove" opens nothing`, d.changed);
      else {
        await shot(m, "primary-remove");
        await send(["qa-second"]);
        await closed();
        const gone = await token();
        d.removed = gone;
        if (gone.set || gone.login !== "qa-pass") {
          fail(
            "the primary password is not removed, or the login is lost",
            gone,
          );
        }
      }
      const night = await open("Set");
      if (night) {
        await chrome(
          m,
          `Services.prefs.setStringPref("hune.theme.mode", "night"); return true;`,
        );
        await content(m, "location.reload(); return true;");
        await sleep(1500);
        await open("Set");
        await sleep(400);
        await shot(m, "primary-set-night");
        await content(
          m,
          `${DIALOG} d?.querySelector("button:not([type=submit])").click(); return true;`,
        );
        if (await closed()) fail("Cancel leaves the dialog open", night);
        if ((await token()).set) fail("Cancel sets a password", night);
      }
    }

    // ---- certificates
    await click(m, "Certificates", "Show");
    const CERTS = `
      const url = "chrome://pippki/content/certManager.xhtml";
      const inWindow = [...Services.wm.getEnumerator(null)].some((w) => w.location.href === url);
      const frames = [...document.querySelectorAll("browser.dialogFrame, .dialogFrame")];
      return inWindow || frames.some((b) => b.contentWindow?.location.href === url &&
        b.contentDocument?.querySelector("#certmanager")?.getClientRects().length > 0);`;
    const certs = await poll(() => chrome<boolean>(m, CERTS), Boolean, 10);
    d.certificates = certs;
    await sleep(800);
    await shot(m, "certificates");
    if (!certs) fail(`"Show" of the certificates opens nothing`, certs);
  } finally {
    await quit(s);
  }
}
