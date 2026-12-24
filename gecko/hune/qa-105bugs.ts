// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for two 1.0.5 bugs. link-start (#405): after every
// tab was closed, a start by a link holds the link's tab alone; real and
// pinned tabs come back; a start with no link shows the New Tab page; a link
// that is only a download leaves Hune open with it, and the file complete.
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

/** The download served: its bytes come over about three seconds. */
const CHUNK = 64 * 1024;
const CHUNKS = 6;

function download(): Response {
  let sent = 0;
  return new Response(
    new ReadableStream({
      async pull(c) {
        await sleep(500);
        c.enqueue(new Uint8Array(CHUNK));
        if (++sent === CHUNKS) c.close();
      },
    }),
    {
      headers: {
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="qa.zip"',
        "content-length": String(CHUNK * CHUNKS),
      },
    },
  );
}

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
    (req) =>
      new URL(req.url).pathname.endsWith(".zip")
        ? download()
        : new Response("<!doctype html><title>qa</title><p>link start qa</p>", {
          headers: { "content-type": "text/html" },
        }),
  );
  const downloads = Deno.makeTempDirSync({ prefix: "hune-qa-downloads-" });
  const prefs = {
    ...PREFS,
    "browser.download.folderList": 2,
    "browser.download.dir": downloads,
    "browser.download.useDownloadDir": true,
    "browser.download.always_ask_before_handling_new_types": false,
  };
  const at = (p: string) => `http://127.0.0.1:${server.addr.port}/${p}`;
  let s: Session | null = null;
  let profile: string | undefined;
  const launch = async (args: string[] = []) => {
    s = await start(bin, { prefs, profile, args });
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
  /** After a link that was only a download: the New Tab is still there, beside
   * at most the empty tab Firefox may keep for the download. */
  const expectKept = async (name: string) => {
    const got = await chrome<string[]>(s!.m, TABS);
    d[name] = got;
    if (
      !got.includes("about:newtab") ||
      got.some((u) => u !== "about:newtab" && u !== "about:blank")
    ) {
      f.push(finding(
        "link-start",
        `${name}: unexpected tabs`,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
  };
  /** The session's downloads, once done: Hune must still answer. */
  const downloaded = async (name: string) => {
    const got = await poll(
      () =>
        chrome<{ done: boolean; size: number }[]>(
          s!.m,
          `return (async () => {
             const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
             const list = await (await Downloads.getList(Downloads.ALL)).getAll();
             return list.map((d) => ({ done: d.succeeded, size: d.target.size }));
           })();`,
        ),
      (v) => v.length > 0 && v.every((x) => x.done),
      30,
    ).catch((e) => String(e));
    d[name] = got;
    if (
      !Array.isArray(got) || got.length !== 1 || !got[0].done ||
      got[0].size !== CHUNK * CHUNKS
    ) {
      f.push(finding(
        "link-start",
        `${name}: the download did not complete`,
        JSON.stringify(got),
        "blocks daily use",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
    await sleep(2000);
  };
  /** What a second launch does: Hune's command-line handler, then the
   * browser's own way of opening an external link. */
  const openRunning = (url: string) =>
    chrome(
      s!.m,
      `const args = ["-url", "${url}"];
       try {
         ChromeUtils.importESModule("resource://hune-modules/HuneLinkStart.sys.mjs")
           .onLinkCommandLine({ length: args.length, getArgument: (i) => args[i],
             state: Ci.nsICommandLine.STATE_REMOTE_AUTO });
       } catch (e) { /* a build without the fix */ }
       window.browserDOMWindow.openURI(Services.io.newURI(args[1]), null,
         Ci.nsIBrowserDOMWindow.OPEN_NEWTAB, Ci.nsIBrowserDOMWindow.OPEN_EXTERNAL,
         Services.scriptSecurityManager.getSystemPrincipal());`,
    );
  const onlyNewTab = () =>
    chrome(
      s!.m,
      `const old = [...gBrowser.tabs];
       gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab");
       for (const t of old) gBrowser.removeTab(t);`,
    );
  try {
    await launch();
    await expect("first start", ["about:newtab"]);
    await stop();

    await launch();
    await expect("start with no link", ["about:newtab"]);
    await stop();

    let m = await launch(["-url", at("one")]);
    await expect("link after everything was closed", [at("one")]);
    await onlyNewTab();
    await sleep(2000);
    await stop();

    // A link that is only a download, at start, then the next link.
    await launch(["-url", at("start.zip")]);
    await downloaded("download at start");
    await expectKept("after a download at start");
    await stop();
    m = await launch(["-url", at("after")]);
    const after = await chrome<string[]>(m, TABS);
    d["link after a download"] = after;
    if (after.some((u) => u !== at("after") && u !== "about:blank")) {
      f.push(finding(
        "link-start",
        "link after a download: a New Tab is left",
        JSON.stringify(after),
        "visible bug",
        "hune/chrome/modules/HuneLinkStart.sys.mjs",
      ));
    }
    await onlyNewTab();
    await sleep(2000);

    // Running, with one empty tab in the window.
    await onlyNewTab();
    await sleep(2000);
    await openRunning(at("running.zip"));
    await downloaded("download into an empty window");
    await expectKept("after a download into an empty window");
    await onlyNewTab();
    await sleep(2000);
    await openRunning(at("two"));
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
    await Deno.remove(downloads, { recursive: true }).catch(() => {});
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
