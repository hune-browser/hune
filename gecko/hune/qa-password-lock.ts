// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts, check `password-lock`: the primary password is
// offered, and the saved passwords lock again, on a throwaway profile with
// invented passwords.
//   offer     hune://passwords offers one while there is none; "Set…" there
//             sets it and the offer goes.
//   lock      the computer left alone (the idle service's own signal): Gecko's
//             key store is locked, the page shows no login and says so.
//   unlock    "Unlock" asks for the primary password; the list comes back.
//   copy      the two files copied into another profile stay locked there.
//   nothing   without a primary password nothing is locked.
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
const PRIMARY = "qa-primary-1";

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
      path.join(OUT, "shots", `password-lock-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

const TOKEN = `const token = Cc["@mozilla.org/security/internalkeytoken;1"]
  .createInstance(Ci.nsIPKCS11Token);
  return { set: token.hasPassword, open: token.isLoggedIn };`;

const IDLE = `const { HunePasswordLock } = ChromeUtils.importESModule(
    "resource://hune-modules/HunePasswordLock.sys.mjs");
  HunePasswordLock.observe(null, "idle");
  return HunePasswordLock.seconds;`;

/** Types the primary password into Gecko's own question, once it opens. */
const ANSWER = `const type = (win) => {
    const { ui } = win.Dialog;
    if (!ui.password1Textbox) return;
    ui.password1Textbox.value = arguments[0];
    win.setTimeout(() => ui.button0.click(), 300);
  };
  Services.obs.addObserver(type, "common-dialog-loaded");
  return true;`;

const PAGE = `return {
  rows: document.querySelectorAll("#logins .row").length,
  card: document.querySelector("#lock-offer .fav-title")?.textContent ?? "",
  secret: document.body.textContent.includes("qa-user"),
};`;

interface Token {
  set: boolean;
  open: boolean;
}
interface Page {
  rows: number;
  card: string;
  secret: boolean;
}

const pressIn = (m: M, scope: string, label: string) =>
  content<boolean>(
    m,
    `const b = [...document.querySelectorAll(arguments[0] + " button")]
       .find((x) => x.textContent === arguments[1]);
     // Later: Gecko's own question would hold this script.
     setTimeout(() => b?.click(), 0);
     return !!b;`,
    [scope, label],
  );

export async function checkPasswordLock(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "password-lock",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/modules/HunePasswordLock.sys.mjs",
      ),
    );
  const s = await start(bin, { prefs: PREFS });
  const m = s.m;
  const page = (ok: (p: Page) => boolean) =>
    poll(() => content<Page>(m, PAGE), (p) => !!p && ok(p), 15);
  const token = () => chrome<Token>(m, TOKEN);
  try {
    await sleep(4000);
    await chrome(
      m,
      `const o = "https://qa.example.org";
       const i = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
       i.init(o, o, null, "qa-user", "qa-pass", "", "");
       return Services.logins.addLoginAsync(i).then(() => true);`,
    );

    // ---- nothing to lock without a primary password
    d.seconds = await chrome<number>(m, IDLE);
    await openTab(m, "about:hune-passwords");
    const offered = await page((p) => p.rows === 1 && !!p.card);
    d.offered = offered;
    await shot(m, "offer");
    if (d.seconds !== 900) {
      fail("not locked after 15 minutes by default", d.seconds);
    }
    if (offered?.rows !== 1) {
      fail("without a primary password the login must stay shown", offered);
    }
    if (offered?.card !== "Lock these passwords") {
      fail("the page does not offer a primary password", offered);
      return;
    }

    // ---- set it from the offer
    await pressIn(m, "#lock-offer", "Set…");
    await poll(
      () =>
        content<boolean>(
          m,
          `return !!document.querySelector("dialog.set-dialog[open]");`,
        ),
      Boolean,
      10,
    );
    await content(
      m,
      `const dialog = document.querySelector("dialog.set-dialog[open]");
       for (const i of dialog.querySelectorAll("input")) i.value = arguments[0];
       dialog.querySelector("button[type=submit]").click();
       return true;`,
      [PRIMARY],
    );
    const set = await poll(token, (t) => !!t?.set, 10);
    const quiet = await page((p) => p.card === "");
    d.set = { ...set, card: quiet?.card };
    if (!set?.set || quiet?.card) {
      fail("the offer does not set the primary password", d.set);
    }

    // ---- the computer is left alone
    await chrome(m, IDLE);
    const locked = await page((p) => p.rows === 0);
    d.locked = { ...await token(), ...locked };
    await shot(m, "locked");
    if ((d.locked as Token).open) {
      fail("Gecko's key store stays open after the idle time", d.locked);
    }
    if (locked?.rows || locked?.secret) {
      fail("the page still shows logins once locked", locked);
    }

    // ---- unlock
    await chrome(m, ANSWER, [PRIMARY]);
    await pressIn(m, "#lock-offer", "Unlock");
    // Any Marionette command would dismiss the question while it is open.
    await sleep(3000);
    const back = await page((p) => p.rows === 1);
    d.unlocked = { ...await token(), ...back };
    if (back?.rows !== 1) {
      fail("Unlock does not bring the logins back", d.unlocked);
    }
  } finally {
    await quit(s);
  }

  // ---- the files, copied to another profile
  const copy = Deno.makeTempDirSync({ prefix: "hune-qa-copy-" });
  for (const name of ["key4.db", "logins.json"]) {
    Deno.copyFileSync(path.join(s.profile, name), path.join(copy, name));
  }
  const other = await start(bin, { prefs: PREFS, profile: copy });
  try {
    const t = await chrome<Token>(other.m, TOKEN);
    d.copied = t;
    if (!t.set || t.open) fail("the copied files open without a password", t);
  } finally {
    await quit(other);
  }
}
