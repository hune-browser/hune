// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `sleeping-tabs` (#203). A session of sleeping
// (lazy) tabs restores without a content process per tab (hune-pages once read
// every tab's linkedBrowser, which builds the browser and starts a process),
// and the hune:// hook it serves still attaches: to a sleeping tab once it
// wakes, and to a normal new tab.

import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "browser.startup.page": 3,
  "browser.shell.checkDefaultBrowser": false,
};

const TABS = 12;
/** Hune with 12 sleeping tabs holds about 6 processes; one per tab gave 16. */
const MAX_PROCESSES = 9;

async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

const SEED = `
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  for (let i = 1; i <= arguments[0]; i++) {
    gBrowser.addTrustedTab("https://site" + i + ".example/t/" + i, {
      inBackground: true, createLazyBrowser: true, title: "Tab " + i, triggeringPrincipal: system,
    });
  }
  return gBrowser.tabs.length;
`;

const STATE = `
  return {
    processes: ChromeUtils.getAllDOMProcesses().length,
    tabs: gBrowser.tabs.length,
    sleeping: [...gBrowser.tabs].filter((t) => t.hasAttribute("pending")).length,
  };
`;

/** hune://config through the tab's own loader, as the command line or a bookmark does. */
const HUNE_LOAD = `
  const b = arguments[0] === "wake" ? gBrowser.tabs[5].linkedBrowser : gBrowser.selectedBrowser;
  const system = Services.scriptSecurityManager.getSystemPrincipal();
  b.fixupAndLoadURIString("hune://config", { triggeringPrincipal: system });
  return true;
`;

export async function checkSleepingTabs(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(finding("sleeping-tabs", what, JSON.stringify(got), "visible bug"));
  let s: Session = await start(bin, { prefs: PREFS });
  const profile = s.profile;
  try {
    await chrome(s.m, SEED, [TABS]);
    await sleep(2000);
    await quit(s);
    s = await start(bin, { profile, prefs: PREFS });
    await sleep(5000);
    const m = s.m;
    const state = await chrome<
      { processes: number; tabs: number; sleeping: number }
    >(m, STATE);
    d.restored = state;
    if (state.tabs !== TABS + 1 || state.sleeping < TABS) {
      fail("the session did not restore its sleeping tabs", state);
      return;
    }
    if (state.processes > MAX_PROCESSES) {
      fail(
        `${state.sleeping} sleeping tabs started ${state.processes} processes (at most ${MAX_PROCESSES})`,
        state,
      );
    }

    // The hook on a tab that wakes: selecting it inserts its browser.
    await chrome(m, "gBrowser.selectedTab = gBrowser.tabs[5]; return true;");
    await sleep(1500);
    await chrome(m, HUNE_LOAD, ["wake"]);
    const woke = await poll(
      () =>
        chrome<string>(
          m,
          "return gBrowser.tabs[5].linkedBrowser.currentURI?.spec ?? '';",
        ),
      (v: string) => v.startsWith("about:config"),
      10,
    );
    d.woke = woke;
    if (!String(woke).startsWith("about:config")) {
      fail("a woken tab does not turn hune://config into its page", woke);
    }

    // And a normal new tab.
    await chrome(
      m,
      `gBrowser.selectedTab = gBrowser.addTrustedTab("about:blank"); return true;`,
    );
    await sleep(1000);
    await chrome(m, HUNE_LOAD, ["new"]);
    const fresh = await poll(
      () =>
        chrome<string>(
          m,
          "return gBrowser.selectedBrowser.currentURI?.spec ?? '';",
        ),
      (v: string) => v.startsWith("about:config"),
      10,
    );
    d.fresh = fresh;
    if (!String(fresh).startsWith("about:config")) {
      fail("a new tab does not turn hune://config into its page", fresh);
    }
  } finally {
    await quit(s);
  }
}
