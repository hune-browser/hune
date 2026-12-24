// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for two 1.0.5 bugs. link-start (#405): after every
// tab was closed, a start by a link holds the link's tab alone; real and
// pinned tabs come back; a start with no link shows the New Tab page.
// settings-spaces (#403): Settings lists the spaces the sidebar shows.

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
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
  "browser.startup.page": 3,
};

async function chrome<T>(m: MarionetteClient, script: string): Promise<T> {
  await m.setContext("chrome");
  return await m.executeScript(script) as T;
}

/** Each tab as its address, "pinned:" before a pinned one. */
const TABS = `return [...gBrowser.tabs].map((t) =>
  (t.pinned ? "pinned:" : "") + (JSON.parse(ChromeUtils.importESModule(
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  ).SessionStore.getTabState(t)).entries?.at(-1)?.url ??
    t.linkedBrowser.currentURI.spec)).map((u) => u.replace("about:home", "about:newtab")).sort();`;

export async function checkLinkStart(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    () =>
      new Response("<!doctype html><title>qa</title><p>link start qa</p>", {
        headers: { "content-type": "text/html" },
      }),
  );
  const at = (p: string) => `http://127.0.0.1:${server.addr.port}/${p}`;
  let s: Session | null = null;
  let profile: string | undefined;
  const launch = async (args: string[] = []) => {
    s = await start(bin, { prefs: PREFS, profile, args });
    profile = s.profile;
    await sleep(4000);
    return s.m;
  };
  const stop = async () => {
    await quit(s!);
    s = null;
  };
  const expect = async (name: string, want: string[]) => {
    const sorted = [...want].sort();
    const got = await poll(
      () => chrome<string[]>(s!.m, TABS),
      (v) => JSON.stringify(v) === JSON.stringify(sorted),
      10,
    ).catch(() => chrome<string[]>(s!.m, TABS));
    d[name] = got;
    if (JSON.stringify(got) !== JSON.stringify(sorted)) {
      f.push(finding(
        "link-start",
        `${name}: unexpected tabs`,
        JSON.stringify({ got, want: sorted }),
        "visible bug",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
  };
  try {
    await launch();
    await expect("first start", ["about:newtab"]);
    await stop();

    await launch();
    await expect("start with no link", ["about:newtab"]);
    await stop();

    let m = await launch(["-url", at("one")]);
    await expect("link after everything was closed", [at("one")]);

    // Running, with one empty tab in the window: the link takes its place.
    await chrome(
      m,
      `const old = gBrowser.selectedTab;
       gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab");
       gBrowser.removeTab(old);`,
    );
    await sleep(2000);
    // What a second launch does: Hune's command-line handler, then the
    // browser's own way of opening an external link.
    await chrome(
      m,
      `const args = ["-url", "${at("two")}"];
       ChromeUtils.importESModule("resource://hune-modules/HuneLinkStart.sys.mjs")
         .onLinkCommandLine({ length: args.length, getArgument: (i) => args[i],
           state: Ci.nsICommandLine.STATE_REMOTE_AUTO });
       window.browserDOMWindow.openURI(Services.io.newURI(args[1]), null,
         Ci.nsIBrowserDOMWindow.OPEN_NEWTAB, Ci.nsIBrowserDOMWindow.OPEN_EXTERNAL,
         Services.scriptSecurityManager.getSystemPrincipal());`,
    );
    await expect("link into an empty window", [at("two")]);

    await chrome(
      m,
      `gBrowser.pinTab(gBrowser.addTrustedTab("${at("pinned")}"));
       gBrowser.addTrustedTab("about:newtab");`,
    );
    await sleep(3000);
    await stop();

    m = await launch(["-url", at("three")]);
    await expect("link beside real and pinned tabs", [
      "about:newtab",
      at("two"),
      at("three"),
      `pinned:${at("pinned")}`,
    ]);
    await stop();
  } finally {
    if (s) await quit(s);
    await server.shutdown();
  }
}

export async function checkSettingsSpaces(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: PREFS });
  const { m } = s;
  try {
    await sleep(3000);
    await chrome(
      m,
      `gBrowser.selectedTab = gBrowser.addTrustedTab("about:settings#tabs");`,
    );
    const seen = await poll(
      () =>
        chrome<{ listed: string[]; spaces: string[] }>(
          m,
          `const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
           const doc = gBrowser.selectedBrowser.contentWindow?.document;
           return {
             listed: [...doc?.querySelectorAll(".space-name") ?? []].map((e) => e.textContent),
             spaces: (store.data ?? []).map(([, space]) => space.name),
           };`,
        ),
      (v) => v.listed.length > 0,
      10,
    ).catch(() => ({ listed: [], spaces: [] }));
    d.seen = seen;
    // Pictures for the pull request, day and night.
    const shots = path.join(OUT, "shots", "settings-spaces");
    Deno.mkdirSync(shots, { recursive: true });
    for (const mode of ["day", "night"]) {
      await chrome(
        m,
        `Services.prefs.setStringPref("hune.theme.mode", "${mode}");
         gBrowser.selectedBrowser.contentWindow.document
           .querySelector(".space-name")?.scrollIntoView({ block: "center" });`,
      );
      await sleep(1500);
      await Deno.writeFile(
        path.join(shots, `${mode}.png`),
        await m.takeScreenshot({ full: false }),
      );
    }
    if (
      !seen.listed.length ||
      JSON.stringify(seen.listed) !== JSON.stringify(seen.spaces)
    ) {
      f.push(finding(
        "settings-spaces",
        "Settings does not list the spaces of the sidebar",
        JSON.stringify(seen),
        "visible bug",
        "hune/chrome/pages/settings.js",
      ));
    }
  } finally {
    await quit(s);
  }
}
