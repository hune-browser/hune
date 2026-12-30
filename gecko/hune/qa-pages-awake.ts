// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `pages-awake`. The new tab page and Hune's own
// pages never look asleep. They live in the main process: Firefox never
// unloads one (checked here), so a moon on them only ever came from a
// restored session, where a tab stays unloaded until it is opened, or from
// the x of a tab in a folder.
//   - a session of a new tab, Settings, History and a site is restored: the
//     site wears the moon and the quieter icon, Hune's pages do not, in the
//     full list and in icons only; a page opened then left still does not
//   - a tab restored on the new tab page that went to a site, once asleep,
//     wears the moon
//   - "Put to sleep" is offered on a site, not on Hune's pages
//   - the x of a new tab in a folder closes it; a site there still sleeps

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

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.theme.mode": "day",
  "intl.locale.requested": "en-US",
  "browser.startup.page": 3,
  "browser.shell.checkDefaultBrowser": false,
};

const HUNE_PAGES = ["about:newtab", "about:settings", "about:history"];

/** How each tab is drawn, by address. */
const LOOKS = `
  const at = (t) => {
    if (!t.hasAttribute("pending")) return t.linkedBrowser.currentURI.spec;
    const s = JSON.parse(SessionStore.getTabState(t));
    return s.entries?.[(s.index ?? s.entries.length) - 1]?.url ?? "";
  };
  return [...gBrowser.tabs].map((t) => {
    const icon = t.querySelector(".tab-icon-image"), cs = getComputedStyle(icon);
    return {
      url: at(t),
      unloaded: t.hasAttribute("pending"),
      selected: t.selected,
      moon: getComputedStyle(t.querySelector(".tab-icon-stack"), "::after").content !== "none",
      icon: cs.display !== "none" && cs.visibility === "visible" && icon.getBoundingClientRect().width > 9,
      quiet: Number(cs.opacity) < 1 || cs.filter !== "none",
      label: Number(getComputedStyle(t.querySelector(".tab-label")).opacity),
    };
  });`;

interface Look {
  url: string;
  unloaded: boolean;
  selected: boolean;
  moon: boolean;
  icon: boolean;
  quiet: boolean;
  label: number;
}

export async function checkPagesAwake(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(finding(
      "pages-awake",
      what,
      JSON.stringify(got),
      "visible bug",
      "browser-features/chrome/common/hune-theme/sleeping-titles.ts",
    ));
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(
        `<!doctype html><title>Site ${new URL(req.url).pathname}</title>`,
        { headers: { "content-type": "text/html" } },
      ),
  );
  const site = `http://127.0.0.1:${server.addr.port}/a`;
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-profile-" });
  let s: Session = await start(bin, { profile, prefs: PREFS });
  const run = async <T>(script: string, args: unknown[] = []) => {
    await s.m.setContext("chrome");
    return await s.m.executeScript(script, args) as T;
  };
  const open = (urls: string[]) =>
    run(
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         for (const url of arguments[0]) {
           const t = gBrowser.addTrustedTab(url);
           gBrowser.selectedTab = t;
           for (let i = 0; i < 40 && t.linkedBrowser.currentURI.spec !== url; i++) await wait(250);
           await wait(300);
         }
         return true;
       }).apply(null, arguments);`,
      [urls],
    );
  const judge = (where: string, looks: Look[]) => {
    d[where] = looks;
    for (const l of looks) {
      const page = HUNE_PAGES.includes(l.url);
      if (page && (l.moon || l.quiet || l.label < 1)) {
        fail(`${where}: ${l.url} looks asleep`, l);
      }
      if (page && !l.icon) fail(`${where}: ${l.url} shows no icon`, l);
      if (!page && l.url === site && l.unloaded && !(l.moon && l.quiet)) {
        fail(`${where}: a sleeping site does not look asleep`, l);
      }
    }
  };
  try {
    await sleep(2500);
    await open([...HUNE_PAGES, site, `${site}/front`]);
    // Firefox itself refuses to unload them, whoever asks.
    d.unload = await run(
      `return (async () => {
         const pages = [...gBrowser.tabs].filter((t) => arguments[0].includes(t.linkedBrowser.currentURI.spec));
         try { await gBrowser.explicitUnloadTabs(pages); } catch (_) {}
         for (const t of pages) gBrowser.discardBrowser(t, true);
         return pages.filter((t) => t.hasAttribute("pending")).length;
       }).apply(null, arguments);`,
      [HUNE_PAGES],
    );
    if (d.unload !== 0) fail("one of Hune's pages was put to sleep", d.unload);
    await sleep(1500);
    await quit(s);

    s = await start(bin, { profile, prefs: PREFS });
    const restored = await poll(
      () => run<Look[]>(LOOKS),
      (v) =>
        HUNE_PAGES.every((p) => v?.some((l) => l.url === p && l.unloaded)) &&
        v.some((l) => l.url === site && l.unloaded),
      20,
    );
    await sleep(1000);
    if (
      !HUNE_PAGES.every((p) => restored.some((l) => l.url === p && l.unloaded))
    ) {
      fail("harness: the session did not come back unloaded", restored);
      return;
    }
    judge("restored", await run<Look[]>(LOOKS));
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    for (const theme of ["day", "night"]) {
      await run(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [theme],
      );
      await sleep(600);
      await Deno.writeFile(
        path.join(OUT, "shots", `pages-awake-${theme}.png`),
        await s.m.takeScreenshot({ full: false }),
      );
    }
    await run(
      `document.getElementById("hune-layout-compact-icons")?.doCommand(); return true;`,
    );
    await sleep(1500);
    d.expanded = await run<boolean>(
      `return document.getElementById("tabbrowser-tabs").hasAttribute("expanded");`,
    );
    if (d.expanded) fail("harness: icons only was not reached", d.expanded);
    judge("icons only", await run<Look[]>(LOOKS));

    // The restored new tab goes to a site, which then sleeps.
    d.moved = await run<Look>(
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const [url] = arguments;
         const front = gBrowser.selectedTab;
         const t = [...gBrowser.tabs].find((x) => x.hasAttribute("pending") && JSON.parse(SessionStore.getTabState(x)).entries?.at(-1)?.url === "about:newtab");
         gBrowser.selectedTab = t;
         await wait(1500);
         t.linkedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         for (let i = 0; i < 40 && t.linkedBrowser.currentURI.spec !== url; i++) await wait(250);
         await wait(800);
         gBrowser.selectedTab = front;
         await wait(1200);
         try { await gBrowser.explicitUnloadTabs([t]); } catch (_) {}
         if (!t.hasAttribute("pending")) gBrowser.discardBrowser(t, true);
         await wait(500);
         return { unloaded: t.hasAttribute("pending"),
           moon: getComputedStyle(t.querySelector(".tab-icon-stack"), "::after").content !== "none" };
       }).apply(null, arguments);`,
      [`${site}/moved`],
    );
    const moved = d.moved as Look;
    if (!moved.unloaded || !moved.moon) {
      fail("a site asleep in a tab that held a new tab has no moon", moved);
    }

    // The menu, then the x of a folder's tabs.
    d.folder = await run(
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         const [url] = arguments;
         const page = gBrowser.addTrustedTab(BROWSER_NEW_TAB_URL);
         const web = gBrowser.addTrustedTab(url), keep = gBrowser.addTrustedTab(url + "/keep");
         await wait(2500);
         const menu = document.getElementById("tabContextMenu");
         // A real right click: the menu then knows its tab.
         const offered = async (t) => {
           t.scrollIntoView({ block: "nearest" });
           await wait(200);
           const r = t.getBoundingClientRect();
           const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
           for (const [type, buttons] of [["mousedown", 2], ["contextmenu", 2], ["mouseup", 0]]) {
             window.synthesizeMouseEvent(type, r.left + r.width / 2, r.top + r.height / 2,
               { button: 2, buttons, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
           }
           await Promise.race([shown, wait(3000)]);
           const on = TabContextMenu.contextTab === t && !document.getElementById("hune-tab-sleep").hidden;
           menu.hidePopup();
           await wait(400);
           return on;
         };
         const sleepOffered = { page: await offered(page), site: await offered(web) };
         gBrowser.addTabGroup([page, web, keep], { label: "QA", insertBefore: page });
         await wait(800);
         gBrowser.selectedTab = keep;
         await wait(800);
         for (const t of [page, web]) t.querySelector(".tab-close-button").click();
         await wait(2500);
         return { sleepOffered, pageOpen: page.isConnected, siteOpen: web.isConnected,
           siteAsleep: web.hasAttribute("pending") };
       }).apply(null, arguments);`,
      [`${site}/folder`],
    );
    const folder = d.folder as {
      sleepOffered: { page: boolean; site: boolean };
      pageOpen: boolean;
      siteOpen: boolean;
      siteAsleep: boolean;
    };
    if (folder.sleepOffered.page || !folder.sleepOffered.site) {
      fail(
        '"Put to sleep" is offered on the new tab page, or not on a site',
        folder,
      );
    }
    if (folder.pageOpen) {
      fail("the x of a new tab in a folder does not close it", folder);
    }
    if (!folder.siteOpen || !folder.siteAsleep) {
      fail("the x of a site in a folder does not put it to sleep", folder);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
