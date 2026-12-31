// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for mods with two windows (#350): a mod turned off
// in one window stays off when the other, opened before, rebuilds its list,
// and after a quit with both open and a restart. Each window has its own loader, which used to write its own list.

import {
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const STATE = `
  const uri = Services.io.newURI(PathUtils.toFileURI(
    PathUtils.join(PathUtils.profileDir, "chrome", "CSS", "qa-off.css")));
  const sss = Cc["@mozilla.org/content/style-sheet-service;1"]
    .getService(Ci.nsIStyleSheetService);
  return {
    applied: sss.sheetRegistered(uri, sss.USER_SHEET),
    disabled: decodeURIComponent(
      Services.prefs.getStringPref("UserCSSLoader.disabled_list", "")),
  };`;

export async function checkModsTwoWindows(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  let s: Session = await start(bin, { prefs: PREFS });
  const profile = s.profile;
  const run = async <T>(script: string): Promise<T> => {
    await s.m.setContext("chrome");
    return await s.m.executeScript(script) as T;
  };
  const expectOff = async (when: string) => {
    const got = await run<{ applied: boolean; disabled: string }>(STATE);
    d[when] = got;
    if (got.applied || got.disabled !== "qa-off.css") {
      f.push(finding(
        "mods-two-windows",
        `a mod turned off is on again ${when}`,
        JSON.stringify(got),
        "visible bug",
      ));
    }
  };
  try {
    await sleep(3000);
    await run(`return (async () => {
      const dir = PathUtils.join(PathUtils.profileDir, "chrome", "CSS");
      await IOUtils.makeDirectory(dir, { createAncestors: true });
      await IOUtils.writeUTF8(PathUtils.join(dir, "qa-off.css"), "#qa-none { color: red }");
      window.dispatchEvent(new CustomEvent("hune-mods",
        { detail: JSON.stringify({ action: "rebuild" }) }));
    })();`);
    await sleep(1500);
    await run(`window.__second = OpenBrowserWindow();`);
    await sleep(6000);
    await run(`window.dispatchEvent(new CustomEvent("hune-mods",
      { detail: JSON.stringify({ action: "set", name: "qa-off.css", enabled: false }) }));`);
    await sleep(1500);
    await expectOff("once switched off");
    await run(
      `window.__second.dispatchEvent(new window.__second.CustomEvent("hune-mods",
      { detail: JSON.stringify({ action: "rebuild" }) }));`,
    );
    await sleep(1500);
    await expectOff("after the other window rebuilt its list");
    // Quit with both windows open, as the user did.
  } finally {
    await quit(s);
  }
  s = await start(bin, { profile, prefs: PREFS });
  try {
    await sleep(4000);
    await expectOff("after a restart");
    // A gallery mod that was off, its file removed, comes back on with Add.
    await run(`Services.prefs.setStringPref(
      "UserCSSLoader.disabled_list", "quiet-tabs.css");`);
    await openTab(s.m, "about:hune-extensions#mods");
    await poll(
      () =>
        s.m.executeScript(`
          const add = document.querySelector("#gallery .row button");
          add?.click();
          return !!add;`) as Promise<boolean>,
      Boolean,
      20,
    );
    const added = await poll(
      () =>
        run<{ applied: boolean; disabled: string }>(
          STATE.replace("qa-off.css", "quiet-tabs.css"),
        ),
      (v) => v.applied && v.disabled === "",
      10,
    );
    d.added = added;
    if (!added.applied || added.disabled !== "") {
      f.push(finding(
        "mods-two-windows",
        "a gallery mod added again stays off",
        JSON.stringify(added),
        "visible bug",
      ));
    }
  } finally {
    await quit(s);
  }
}
