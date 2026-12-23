// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for deleting a space (#100). Its cookies and site
// data are said to be kept, and are: a box, never ticked by itself and shown
// only for a container no other space uses, erases them. Each space is made
// with the "+" card and deleted from its menu, through the real dialog.

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

/** A space with its own cookies, from the "+" card, and one cookie in it. */
const MAKE = `return (async () => {
  const [name] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  document.querySelector(".hune-spaces-add").click();
  await wait(500);
  const card = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
  card.querySelector("input:not([type=checkbox])").value = name;
  card.querySelector(".hsc-own input").checked = true;
  card.requestSubmit();
  await wait(2000);
  const id = window.workspacesFuncs.getSelectedWorkspaceID();
  const store = new Map(JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store")).data);
  const uc = store.get(id)?.userContextId ?? 0;
  Services.cookies.add(name.toLowerCase() + ".example", "/", "qa", "1", false, false, false,
    Date.now() + 86400000, { userContextId: uc }, Ci.nsICookie.SAMESITE_UNSET,
    Ci.nsICookie.SCHEME_HTTPS);
  return { id, uc };
})();`;

/** "Delete this space…" on the current space; the dialog is left open. */
const ASK = `return (async () => {
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const sw = document.querySelector(".hune-spaces-name");
  sw.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
    screenX: window.screenX + 80, screenY: window.screenY + 600 }));
  await wait(600);
  const item = document.getElementById("hune-spaces-delete");
  const menu = item.closest("menupopup");
  setTimeout(() => item.doCommand(), 0);
  menu.hidePopup();
  await wait(1500);
  const doc = gDialogBox.dialog?._frame?.contentDocument;
  if (!doc) return null;
  const box = doc.getElementById("checkbox");
  const shown = !!box && box.getBoundingClientRect().height > 0;
  return { text: doc.getElementById("infoBody").textContent, box: shown,
    checked: shown && box.checked, label: shown ? box.label : "" };
})();`;

/** Answers the open dialog; what is left of the space and of its cookies. */
const ANSWER = `return (async () => {
  const [tick, host, uc] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const doc = gDialogBox.dialog._frame.contentDocument;
  if (tick) doc.getElementById("checkbox").click();
  doc.querySelector("dialog").acceptDialog();
  await wait(2500);
  return {
    cookies: Services.cookies.getCookiesFromHost(host, { userContextId: uc }).length,
    spaces: JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store")).order.length,
  };
})();`;

interface Asked {
  text: string;
  box: boolean;
  checked: boolean;
  label: string;
}

export async function checkSpaceDeleteData(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(finding(
      "space-delete-data",
      what,
      JSON.stringify(got),
      "visible bug",
      "browser-features/chrome/common/hune-spaces/index.ts",
    ));
  let s = await start(bin, { prefs: PREFS });
  const run = async <T>(script: string, args: unknown[] = []): Promise<T> => {
    await s.m.setContext("chrome");
    return await s.m.executeScript(script, args) as T;
  };
  const dir = path.join(OUT, "shots", "space-delete");
  Deno.mkdirSync(dir, { recursive: true });
  const shot = async (name: string) => {
    await s.m.setContext("chrome");
    await Deno.writeFile(
      path.join(dir, `${name}.png`),
      await s.m.takeScreenshot({ full: false }),
    );
  };
  /** Asks, shows the dialog day and night, answers. */
  const remove = async (name: string, uc: number, tick: boolean) => {
    const asked = await run<Asked | null>(ASK);
    d[`${name}: asked`] = asked;
    if (!asked) {
      fail(`${name}: deleting asks nothing`, asked);
      return null;
    }
    await shot(`${name}-day`);
    await run(`Services.prefs.setStringPref("hune.theme.mode", "night");`);
    await sleep(1500);
    await shot(`${name}-night`);
    await run(`Services.prefs.setStringPref("hune.theme.mode", "day");`);
    await sleep(800);
    const after = await run<{ cookies: number; spaces: number }>(ANSWER, [
      tick && asked.box,
      `${name.toLowerCase()}.example`,
      uc,
    ]);
    d[`${name}: after`] = after;
    return { asked, after };
  };
  try {
    await run(`Services.prefs.setStringPref("hune.theme.mode", "day");`);
    await sleep(3000);
    const kept = await run<{ uc: number }>(MAKE, ["Kept"]);
    const first = await remove("Kept", kept.uc, false);
    if (first) {
      if (!first.asked.box || first.asked.checked) {
        fail("no unticked box to erase the space's data", first.asked);
      }
      if (!/kept/i.test(first.asked.text)) {
        fail("the dialog does not say the data is kept", first.asked);
      }
      if (first.after.cookies !== 1) {
        fail("the cookies are gone with the box not ticked", first.after);
      }
    }
    const gone = await run<{ uc: number }>(MAKE, ["Gone"]);
    const second = await remove("Gone", gone.uc, true);
    if (second && second.after.cookies !== 0) {
      fail("the cookies stay with the box ticked", second.after);
    }
    // A container two spaces use: nothing is offered to erase. The second
    // space is given the first's container in the store, read at a start.
    const one = await run<{ id: string; uc: number }>(MAKE, ["One"]);
    const two = await run<{ id: string; uc: number }>(MAKE, ["Two"]);
    const store = await run<string>(
      `const [id, uc] = arguments;
       const raw = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store"));
       raw.data = raw.data.map(([k, v]) => [k, k === id ? { ...v, userContextId: uc } : v]);
       return JSON.stringify(raw);`,
      [two.id, one.uc],
    );
    await quit(s);
    s = await start(bin, {
      profile: s.profile,
      prefs: { ...PREFS, "hune.workspaces.v4.store": store },
    });
    await sleep(3000);
    await run(
      `window.workspacesFuncs.changeWorkspace(arguments[0]);`,
      [one.id],
    );
    await sleep(1500);
    const third = await remove("One", one.uc, false);
    if (third) {
      if (third.asked.box) {
        fail(
          "a container another space uses is offered for erasing",
          third.asked,
        );
      }
      if (!/kept/i.test(third.asked.text)) {
        fail("the dialog does not say the data is kept", third.asked);
      }
      if (third.after.cookies !== 1) {
        fail("a shared container lost its cookies", third.after);
      }
    }
  } finally {
    await quit(s);
  }
}
