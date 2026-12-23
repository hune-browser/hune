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

/**
 * "Delete this space…" on the current space, and the dialog answered. A job
 * left running in the window reads, draws (day, night) and answers it:
 * Marionette cuts a script short and dismisses a prompt it meets.
 */
const DELETE = `window.__deleted = undefined;
(async () => {
  const [tick, host, uc] = arguments;
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const draw = () => {
    const c = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    c.width = innerWidth; c.height = innerHeight;
    c.getContext("2d").drawWindow(window, 0, 0, c.width, c.height, "white");
    return c.toDataURL("image/png").split(",")[1];
  };
  const sw = document.querySelector(".hune-spaces-name");
  sw.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true,
    screenX: window.screenX + 80, screenY: window.screenY + 600 }));
  await wait(600);
  const item = document.getElementById("hune-spaces-delete");
  const menu = item.closest("menupopup");
  setTimeout(() => item.doCommand(), 0);
  menu.hidePopup();
  let doc = null;
  for (let i = 0; i < 40 && !doc?.getElementById("infoBody")?.textContent; i++) {
    await wait(100);
    doc = gDialogBox.dialog?._frame?.contentDocument ?? null;
  }
  if (!doc) return null;
  await wait(800);
  const box = doc.getElementById("checkbox");
  const shown = !!box && box.getBoundingClientRect().height > 0;
  const out = { text: doc.getElementById("infoBody").textContent, box: shown,
    checked: shown && box.checked, label: shown ? box.label : "" };
  out.day = draw();
  Services.prefs.setStringPref("hune.theme.mode", "night");
  await wait(1500);
  out.night = draw();
  Services.prefs.setStringPref("hune.theme.mode", "day");
  await wait(800);
  if (tick && shown) box.click();
  doc.querySelector("dialog").acceptDialog();
  await wait(2500);
  out.cookies = Services.cookies.getCookiesFromHost(host, { userContextId: uc }).length;
  return out;
})().then((v) => (window.__deleted = v), (e) => (window.__deleted = { error: String(e) }));
return true;`;

interface Deleted {
  text: string;
  box: boolean;
  checked: boolean;
  label: string;
  cookies: number;
  day?: string;
  night?: string;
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
  const remove = async (name: string, uc: number, tick: boolean) => {
    await run(DELETE, [tick, `${name.toLowerCase()}.example`, uc]);
    // No command while the dialog is open: Marionette would dismiss it.
    await sleep(12_000);
    const got = await run<Deleted | null>(`return window.__deleted ?? null;`);
    if (!got) {
      fail(`${name}: deleting asks nothing`, got);
      return null;
    }
    const { day, night, ...seen } = got;
    for (const [mode, png] of [["day", day], ["night", night]]) {
      Deno.writeFileSync(
        path.join(dir, `${name}-${mode}.png`),
        Uint8Array.from(atob(png!), (c) => c.charCodeAt(0)),
      );
    }
    d[name] = seen;
    return seen;
  };
  try {
    await run(`Services.prefs.setStringPref("hune.theme.mode", "day");`);
    await sleep(3000);
    const kept = await run<{ uc: number }>(MAKE, ["Kept"]);
    const first = await remove("Kept", kept.uc, false);
    if (first) {
      if (!first.box || first.checked) {
        fail("no unticked box to erase the space's data", first);
      }
      if (!/kept/i.test(first.text)) {
        fail("the dialog does not say the data is kept", first);
      }
      if (first.cookies !== 1) {
        fail("the cookies are gone with the box not ticked", first);
      }
    }
    const gone = await run<{ uc: number }>(MAKE, ["Gone"]);
    const second = await remove("Gone", gone.uc, true);
    if (second && second.cookies !== 0) {
      fail("the cookies stay with the box ticked", second);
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
      if (third.box) {
        fail(
          "a container another space uses is offered for erasing",
          third,
        );
      }
      if (!/kept/i.test(third.text)) {
        fail("the dialog does not say the data is kept", third);
      }
      if (third.cookies !== 1) {
        fail("a shared container lost its cookies", third);
      }
    }
  } finally {
    await quit(s);
  }
}
