// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for v0.9 behaviour test, defect 4: after two hot
// language changes, a tab of the "Music" space (its own cookies, a
// userContextId) showed in the "Personal" space once. The cause was not
// found by reading (language changes only relabel; nothing re-filters the
// tabs), so this check holds the line: change the language twice, in each
// space, and every tab must still be shown only in its own space.

import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

interface TabView {
  url: string;
  space: string | null;
  uc: number;
  hidden: boolean;
}

/** Language changes in each of two spaces keep the tabs in their space. */
export async function checkSpacesLocale(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(
        `<!doctype html><title>qa ${
          new URL(req.url).pathname
        }</title><p>space qa</p>`,
        { headers: { "content-type": "text/html" } },
      ),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  const fail = (what: string, got: unknown) =>
    f.push(finding("spaces-locale", what, JSON.stringify(got), "visible bug"));
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.theme.mode": "day",
      "intl.locale.requested": "en-US",
    },
  });
  const { m } = s;
  const run = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  const view = () =>
    run<{ current: string; tabs: TabView[] }>(
      `return {
         current: window.workspacesFuncs.getSelectedWorkspaceID(),
         tabs: [...gBrowser.tabs].map((t) => ({
           url: t.linkedBrowser.currentURI.spec,
           space: t.getAttribute("floorpWorkspaceId"),
           uc: t.userContextId ?? 0,
           hidden: !!t.hidden })) };`,
    );
  /** Every tab is hidden unless it belongs to the space in front. */
  const wrong = (v: { current: string; tabs: TabView[] }) =>
    v.tabs.filter((t) => t.hidden !== (t.space !== v.current));
  const language = async (code: string) => {
    await run(
      `const want = arguments[0];
       const locale = Services.locale.availableLocales.find((l) => l.toLowerCase().split("-")[0] === want);
       Services.locale.requestedLocales = locale ? [locale] : [];`,
      [code],
    );
    await sleep(2000);
  };
  try {
    await sleep(3000);
    // Two spaces; Music has its own container.
    await run(
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup",
         { detail: JSON.stringify(["Personal", "Music"]) }));`,
    );
    await sleep(3000);
    const spaces = await run<{ id: string; name: string | null }[]>(
      `return [...document.querySelectorAll("#hune-spaces .hune-spaces-dot")].map((b, i) => ({ id: String(i), name: b.getAttribute("aria-label") }));`,
    );
    d.dots = spaces;
    if (spaces.length < 2) {
      fail("two spaces were not made", spaces);
      return;
    }
    // Space 1 (Personal) is selected: a tab in it; then Music's.
    const first = (await view()).current;
    await run(`gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`, [
      `${base}/personal`,
    ]);
    await sleep(1500);
    await run(
      `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[1].click();`,
    );
    await poll(
      async () => (await view()).current,
      (c) => c !== first,
      10,
    );
    await sleep(1500);
    const uc = await run<number>(
      `const { ContextualIdentityService } = ChromeUtils.importESModule("moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs");
       const all = ContextualIdentityService.getPublicIdentities();
       return all.length ? all[all.length - 1].userContextId : 0;`,
    );
    d.musicContainer = uc;
    await run(
      `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0], { userContextId: arguments[1] || undefined });`,
      [`${base}/music`, uc],
    );
    await sleep(2000);
    const second = (await view()).current;
    d.spaces = { first, second };
    const start0 = await view();
    d.start = start0;
    if (wrong(start0).length) {
      fail("before any language change, a tab is in the wrong space", start0);
      return;
    }

    // Two hot language changes in Music, then in Personal, each time back
    // and forth; after every change every tab is still in its own space.
    const steps: { where: string; language: string; wrong: TabView[] }[] = [];
    for (const dot of [1, 0]) {
      await run(
        `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[arguments[0]].click();`,
        [dot],
      );
      await sleep(1500);
      for (const code of ["fr", "en", "fr", "de", "en"]) {
        await language(code);
        const v = await view();
        const bad = wrong(v);
        steps.push({
          where: dot === 1 ? "Music" : "Personal",
          language: code,
          wrong: bad,
        });
        if (bad.length) {
          fail(
            `after a hot change to ${code} in ${
              dot === 1 ? "Music" : "Personal"
            }, a tab shows in the wrong space`,
            { view: v, bad },
          );
          return;
        }
      }
    }
    d.steps = steps.length;
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

/** Every tab of every open window: its page, its space's name, hidden or not. */
const WINDOWS_VIEW = `
  const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}"));
  const names = new Map(store.data || []);
  const urlOf = (t) => {
    try {
      const st = JSON.parse(SessionStore.getTabState(t));
      const e = st.entries?.[(st.index || st.entries.length) - 1];
      if (e?.url) return e.url;
    } catch { /* not tracked yet */ }
    return t.linkedBrowser.currentURI.spec;
  };
  return [...Services.wm.getEnumerator("navigator:browser")].filter((w) => !w.closed).map((w) => ({
    me: w === window,
    private: PrivateBrowsingUtils.isWindowPrivate(w),
    current: names.get(w.workspacesFuncs?.getSelectedWorkspaceID())?.name ?? null,
    tabs: [...w.gBrowser.tabs].map((t) => ({
      url: urlOf(t),
      space: names.get(t.getAttribute("floorpWorkspaceId"))?.name ?? null,
      hidden: !!t.hidden })) }));
`;

interface WindowView {
  me: boolean;
  private: boolean;
  current: string | null;
  tabs: { url: string; space: string | null; hidden: boolean }[];
}

type Run = <T>(script: string, args?: unknown[]) => Promise<T>;

/**
 * #483: a second window with a single tab, closed by its close button or by
 * Ctrl+W on that tab, gives nothing to the window that stays, and comes back
 * with "reopen closed window".
 */
async function checkOneTabWindow(
  run: Run,
  url: string,
  d: Record<string, unknown>,
  fail: (what: string, got: unknown) => void,
): Promise<void> {
  const views = () => run<WindowView[]>(WINDOWS_VIEW);
  const shape = (w?: WindowView) => w?.tabs.map((t) => [t.url, t.space]);
  const steps: unknown[] = d.oneTab = [];
  const before = await views();
  await run(
    `return (async () => {
      const w = OpenBrowserWindow();
      for (let i = 0; i < 100; i++) {
        if (w.delayedStartupPromise && w.workspacesFuncs?.getSelectedWorkspaceID()) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await w.delayedStartupPromise;
      w.gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
    })();`,
    [url],
  );
  const OTHER =
    `const other = [...Services.wm.getEnumerator("navigator:browser")].find((w) => w !== window);`;
  for (
    const [how, close] of [
      ["the window's close button", "other.close();"],
      [
        "Ctrl+W on its tab",
        `other.document.getElementById("cmd_close").doCommand();`,
      ],
    ]
  ) {
    const open = await poll(
      views,
      (v) => v.find((w) => !w.me)?.tabs.some((t) => t.url === url) ?? false,
      15,
    );
    await sleep(1500);
    const second = open.filter((w) => !w.me);
    if (second.length !== 1 || second[0].tabs.length !== 1) {
      fail(`${how}: the second window does not hold its single tab`, open);
      return;
    }
    await run(OTHER + close);
    await sleep(3000);
    const after = await views();
    const closed = await run<string[][]>(
      `return SessionStore.getClosedWindowData().map((w) => w.tabs.map((t) => t.entries[t.index - 1]?.url));`,
    );
    steps.push({ how, open, after, closed });
    if (
      after.length !== 1 ||
      JSON.stringify(shape(after[0])) !== JSON.stringify(shape(before[0]))
    ) {
      fail(`${how}: a window with a single tab changed the other one`, {
        before,
        after,
      });
    }
    if (JSON.stringify(closed) !== JSON.stringify([[url]])) {
      fail(`${how}: the closed window cannot be reopened`, closed);
      return;
    }
    await run(`SessionStore.undoCloseWindow(0);`);
  }
  const back = await poll(
    views,
    (v) => v.find((w) => !w.me)?.tabs.some((t) => t.url === url) ?? false,
    15,
  );
  steps.push({ back });
  if (back.length !== 2 || back.find((w) => !w.me)?.tabs.length !== 1) {
    fail("the reopened window does not hold its single tab", back);
  }
  await run(OTHER + "other.close();");
  await sleep(3000);
  await run(`SessionStore.forgetClosedWindow(0);`);
}

/**
 * #303: window 1 shows the Work space, window 2 the Personal space; closing
 * window 1 left Work empty in window 2 (its tabs were only in "reopen closed
 * window"). Closing a window while another stays open moves its tabs into
 * the one that stays, each in its own space; a window with a single tab
 * gives nothing (#483); a private window's tabs never move; after a quit with two windows both come back and every tab is
 * there once; closing the last window still brings everything back at the
 * next start.
 */
export async function checkSpacesWindows(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new Response(
        `<!doctype html><title>qa ${
          new URL(req.url).pathname
        }</title><p>windows qa</p>`,
        { headers: { "content-type": "text/html" } },
      ),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "spaces-windows",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "browser-features/chrome/common/hune-spaces/windows.ts",
      ),
    );
  const prefs = {
    "browser.aboutwelcome.enabled": false,
    "hune.onboarding.done": true,
    "hune.onboarding.shown": true,
    "hune.theme.mode": "day",
    "intl.locale.requested": "en-US",
  };
  const WORK = ["/work-1", "/work-2", "/work-3"].map((p) => base + p);
  const PERSONAL = base + "/personal";
  const PRIVATE = base + "/private";
  const SECOND = base + "/second";
  const ALL = [...WORK, PERSONAL, SECOND];
  /** The pages of `urls` found in the open windows, and how many times. */
  const count = (views: WindowView[], urls: string[]) =>
    Object.fromEntries(
      urls.map((u) => [
        u,
        views.flatMap((w) => w.tabs).filter((t) => t.url === u).length,
      ]),
    );
  let s: Session = await start(bin, { prefs });
  try {
    const run = async <T>(script: string, args: unknown[] = []) => {
      await s.m.setContext("chrome");
      return await s.m.executeScript(script, args) as T;
    };
    const views = () => run<WindowView[]>(WINDOWS_VIEW);
    await sleep(3000);
    await run(
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup",
         { detail: JSON.stringify(["Personal", "Work"]) }));`,
    );
    await sleep(3000);

    // Window 1: a page in Personal, then three in Work, which stays in front.
    await run(`gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`, [
      PERSONAL,
    ]);
    await sleep(1000);
    await run(
      `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[1].click();`,
    );
    await sleep(1500);
    for (const url of WORK) {
      await run(
        `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`,
        [url],
      );
    }
    await poll(
      async () => count(await views(), WORK),
      (c) => WORK.every((u) => c[u] === 1),
      15,
    );

    // Window 2 opens on Personal.
    await run(`return (async () => {
      const w = OpenBrowserWindow();
      for (let i = 0; i < 100; i++) {
        if (w.delayedStartupPromise && w.workspacesFuncs?.getSelectedWorkspaceID()) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await w.delayedStartupPromise;
    })();`);
    await sleep(2000);
    const before = await views();
    d.before = before;
    const w1 = before.find((w) => w.me);
    const w2 = before.find((w) => !w.me);
    if (!w1 || !w2 || w1.current !== "Work" || w2.current !== "Personal") {
      fail("the two windows are not on Work and Personal", before);
      return;
    }

    // Close window 1, as its close button does, then open Work in window 2.
    await run(`setTimeout(() => window.close(), 100);`);
    const handles: string[] = await poll(
      () => s.m.send("WebDriver:GetWindowHandles") as Promise<string[]>,
      (h) => h?.length === 1,
      15,
    );
    await s.m.send("WebDriver:SwitchToWindow", { handle: handles[0] });
    await sleep(3000);
    await run(
      `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[1].click();`,
    );
    await sleep(1500);
    const after = await views();
    const closedWindows = await run<number>(
      `return SessionStore.getClosedWindowCount();`,
    );
    d.after = after;
    d.closedWindows = closedWindows;
    d.closedWindowTabs = await run(
      `return SessionStore.getClosedWindowData().map((w) => w.tabs.map((t) =>
         [t.entries?.[t.index - 1]?.url, t.floorpWorkspaceId ?? null, !!t.hidden]));`,
    );
    const left = after[0];
    const work = left?.tabs.filter((t) => t.space === "Work") ?? [];
    if (
      !left || left.current !== "Work" ||
      !WORK.every((u) => work.some((t) => t.url === u && !t.hidden))
    ) {
      fail("after closing window 1, Work in window 2 lacks its tabs", after);
      return;
    }
    if (!left.tabs.some((t) => t.url === PERSONAL && t.space === "Personal")) {
      fail("window 1's Personal page did not come into window 2", after);
    }
    if (closedWindows !== 0) {
      fail(
        "the moved window is still in reopen closed window: reopening it would double its tabs",
        { closedWindows },
      );
    }

    // A private window's tab stays out of the normal window.
    await run(
      `return (async () => {
      const w = OpenBrowserWindow({ private: true });
      for (let i = 0; i < 100; i++) {
        if (w.delayedStartupPromise && w.gBrowser) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await w.delayedStartupPromise;
      w.gBrowser.selectedTab = w.gBrowser.addTrustedTab(arguments[0]);
      await new Promise((r) => setTimeout(r, 2000));
      w.close();
    })();`,
      [PRIVATE],
    );
    await sleep(3000);
    const afterPrivate = await views();
    d.afterPrivate = afterPrivate;
    if (count(afterPrivate, [PRIVATE])[PRIVATE] !== 0) {
      fail("a private window's tab came into the normal window", afterPrivate);
    }

    await checkOneTabWindow(run, base + "/one-tab", d, fail);

    // A quit with two windows open, then a start: both windows come back
    // and every page is there once (quitting moves nothing).
    await run(
      `return (async () => {
      const w = OpenBrowserWindow();
      for (let i = 0; i < 100; i++) {
        if (w.delayedStartupPromise && w.workspacesFuncs?.getSelectedWorkspaceID()) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      await w.delayedStartupPromise;
      w.gBrowser.selectedTab = w.gBrowser.addTrustedTab(arguments[0]);
      await new Promise((r) => setTimeout(r, 2000));
    })();`,
      [SECOND],
    );
    await quit(s);
    s = await start(bin, { prefs, profile: s.profile });
    await sleep(4000);
    const restarted = await views();
    d.restarted = restarted;
    const once = count(restarted, ALL);
    if (
      restarted.length !== 2 || Object.values(once).some((n) => n !== 1)
    ) {
      fail(
        "after a quit with two windows, a window or a page is missing or doubled",
        {
          windows: restarted.length,
          once,
        },
      );
    }

    // The other window closed: its page joins this one, once.
    await run(
      `[...Services.wm.getEnumerator("navigator:browser")].find((w) => w !== window)?.close();`,
    );
    await sleep(4000);
    const merged = await views();
    d.merged = merged;
    const mergedOnce = count(merged, ALL);
    if (
      merged.length !== 1 || Object.values(mergedOnce).some((n) => n !== 1)
    ) {
      fail(
        "after closing the restored second window, a page is missing or doubled",
        {
          windows: merged.length,
          mergedOnce,
        },
      );
    }

    // Closing the last window, as the window's close button does, then a
    // start: the tabs are back.
    await run(`setTimeout(() => window.close(), 0);`);
    const timer = setTimeout(() => {
      try {
        s.child.kill();
      } catch { /* gone */ }
    }, 30_000);
    await s.child.status;
    clearTimeout(timer);
    s = await start(bin, { prefs, profile: s.profile });
    await sleep(4000);
    const reopened = await views();
    d.lastWindowClosed = reopened;
    const back = count(reopened, ALL);
    if (Object.values(back).some((n) => n !== 1)) {
      fail("after closing the last window, a page is missing or doubled", back);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

const SWITCHER_MEASURE = `
  const sw = document.getElementById("hune-spaces");
  const L = sw.querySelector(".hune-spaces-label");
  const name = sw.querySelector(".hune-spaces-name");
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) }; };
  const cs = getComputedStyle(sw);
  return {
    count: sw.dataset.count, theme: document.documentElement.getAttribute("hune-theme"),
    content: Math.round(sw.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
    switcher: box(sw), labelShown: getComputedStyle(L).display !== "none",
    label: box(L), text: L.textContent, scroll: L.scrollWidth, client: L.clientWidth,
    title: name.title, dots: [...sw.querySelectorAll(".hune-spaces-dot")].map((d) => box(d)),
    add: box(sw.querySelector(".hune-spaces-add")),
  };
`;

/**
 * v0.9 RC2 test, defect C: with six spaces the open space's name was cut to
 * two letters ("Pe..."). For one, four and six spaces, in day and night, the
 * name is whole to at least 8 letters (or, when the sidebar is too narrow
 * for that, hidden with the name in the tooltip), and the dots and the add
 * button stay inside the switcher.
 */
export async function checkSpacesSwitcher(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "spaces-switcher",
        what,
        JSON.stringify(got),
        "visible bug",
        "hune/chrome/theme/sidebar.css",
      ),
    );
  const NAMES = [
    "Personnel",
    "Travail",
    "Musique",
    "Projets",
    "Voyages",
    "Lecture",
  ];
  type M = {
    count: string;
    content: number;
    switcher: { l: number; r: number; w: number };
    labelShown: boolean;
    label: { w: number };
    text: string;
    scroll: number;
    client: number;
    title: string;
    dots: { l: number; r: number }[];
    add: { l: number; r: number };
  };
  for (const n of [1, 4, 6]) {
    const s: Session = await start(bin, {
      prefs: {
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
        "hune.onboarding.shown": true,
        "hune.theme.mode": "day",
        "intl.locale.requested": "fr",
      },
    });
    try {
      const { m } = s;
      await m.setContext("chrome");
      await sleep(3000);
      await m.executeScript(
        `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(arguments[0]) })); return true;`,
        [NAMES.slice(0, n)],
      );
      await sleep(3500);
      for (const theme of ["day", "night"]) {
        await m.executeScript(
          `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
          [theme],
        );
        await sleep(1200);
        const r = await m.executeScript(SWITCHER_MEASURE) as M;
        d[`${n}-${theme}`] = r;
        const tag = `${n} spaces, ${theme}`;
        if (r.dots.length !== n || r.count !== String(n)) {
          fail(`${tag}: the switcher does not show ${n} spaces`, r);
          continue;
        }
        const ink = r.text.length;
        if (r.labelShown) {
          if (
            r.client < Math.min(r.scroll, 52) ||
            r.label.w < Math.min(52, ink * 6)
          ) {
            fail(`${tag}: the open space's name is cut short`, r);
          }
        } else if (r.title !== NAMES[0]) {
          fail(`${tag}: the name is hidden and has no tooltip`, r);
        } else if (r.content >= 222) {
          fail(`${tag}: the name is hidden though the sidebar has room`, r);
        }
        if (
          r.dots.some((x) => x.r > r.switcher.r) || r.add.r > r.switcher.r + 1
        ) {
          fail(`${tag}: the dots run out of the switcher`, r);
        }
      }
    } finally {
      await quit(s);
    }
  }
}

const BUTTON_SPACES = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Personnel",
    icon: "briefcase",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Musique",
    icon: "music",
  },
];

/** What the spaces button of window \`w\` says, and that window's space. */
const BUTTON_READ = `
  const read = (w) => {
    const b = w.document.getElementById("workspaces-toolbar-button");
    return {
      space: w.workspacesFuncs?.getSelectedWorkspaceID() ?? null,
      label: b?.getAttribute("label") ?? null,
      icon: b?.style.listStyleImage ?? "",
    };
  };
`;

/**
 * #425: the button's description is shared by every window. Put back in the
 * toolbar, it follows the space of the window it is in, name and icon, past
 * the 10 s during which each window looks for it: in the first window and in
 * one opened afterwards.
 */
export async function checkSpacesButton(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const store = JSON.stringify({
    defaultID: BUTTON_SPACES[0].id,
    data: BUTTON_SPACES.map(({ id, name, icon }) => [id, {
      name,
      icon: `floorp-icon:v1:${icon}`,
      userContextId: 0,
      isSelected: null,
      isDefault: null,
    }]),
    order: BUTTON_SPACES.map((s) => s.id),
  });
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.workspaces.v4.store": store,
    },
  });
  type Button = { space: string; label: string | null; icon: string };
  try {
    const { m } = s;
    await m.setContext("chrome");
    // Hune takes the button out of the toolbar once: put it back after that.
    await poll(
      () =>
        m.executeScript(
          `return Services.prefs.getBoolPref("hune.layout.spacesButtonRemoved", false);`,
        ),
      (v) => v === true,
      30,
    );
    await m.executeScript(
      `CustomizableUI.addWidgetToArea("workspaces-toolbar-button", "nav-bar"); return true;`,
    );
    await m.executeScript(
      "window.huneQaSecond = OpenBrowserWindow(); return true;",
    );
    await sleep(14_000);
    for (
      const [window, w] of [["second", "window.huneQaSecond"], [
        "first",
        "window",
      ]]
    ) {
      const read = async () =>
        await m.executeScript(
          `${BUTTON_READ} return read(${w});`,
        ) as Button;
      const before = await read();
      const target = BUTTON_SPACES.find((x) => x.id !== before.space)!;
      const open = BUTTON_SPACES.find((x) => x.id === before.space);
      await m.executeScript(
        `${w}.workspacesFuncs.changeWorkspace(arguments[0]); return true;`,
        [target.id],
      );
      await sleep(2500);
      const after = await read();
      d[window] = { before, after };
      if (
        !open || before.label !== open.name || after.label !== target.name ||
        !before.icon || !after.icon || after.icon === before.icon
      ) {
        f.push(
          finding(
            "spaces-button",
            `the spaces button does not follow the space of the ${window} window`,
            JSON.stringify({ before, after }),
            "visible bug",
            "hune/chrome/modules/HuneWidgets.sys.mjs",
          ),
        );
      }
    }
  } finally {
    await quit(s);
  }
}

/** The colour of the window's frame as the day theme paints it, read from a probe on `var(--hune-frame)`. */
const TINT_READ = `
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;width:1px;height:1px;background:var(--hune-frame)";
  document.body.append(probe);
  const text = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const nums = text.match(/[0-9.]+/g).slice(0, 3).map(Number);
  return { text, tinted: document.documentElement.getAttribute("hune-space-tinted"),
    rgb: text.startsWith("color(") ? nums.map((n) => Math.round(n * 255)) : nums };
`;

function hueOf([r, g, b]: number[]): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r
    ? ((g - b) / d) % 6
    : max === g
    ? (b - r) / d + 2
    : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/**
 * v0.9 RC2 test, defect "Work is nearly grey": by day, each space colour
 * tints the window frame so that the space is known by its colour. For all
 * eight colours the frame has a visible chroma (the channels differ by 10 or
 * more, 6 for the neutral ink) and the hue of the colour (within 35 degrees).
 */
export async function checkSpaceTint(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const COLORS: Record<string, string> = {
    dusk: "#E0763A",
    rose: "#D2697D",
    ochre: "#C8962C",
    sage: "#6F9A6B",
    teal: "#2F9A92",
    sky: "#4C8CC4",
    violet: "#8C7BD6",
    ink: "#7A6A58",
  };
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.theme.mode": "day",
    },
  });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    // The space's look is set the way the app sets it (the looks pref); the
    // window's frame then follows through the day rule of sidebar.css.
    const id = await s.m.executeScript(
      "return window.workspacesFuncs.getSelectedWorkspaceID();",
    ) as string;
    const tints: Record<string, unknown> = {};
    d.tints = tints;
    for (const name of Object.keys(COLORS)) {
      await s.m.executeScript(
        `Services.prefs.setStringPref("hune.spaces.looks",
           JSON.stringify({ [arguments[0]]: { icon: "gust", color: arguments[1], purpose: "other" } })); return true;`,
        [id, name],
      );
      let got = { rgb: [0, 0, 0], tinted: "" as string | null, text: "" };
      for (let i = 0; i < 20; i++) {
        await sleep(250);
        got = await s.m.executeScript(TINT_READ) as typeof got;
        if (got.tinted === name) break;
      }
      tints[name] = got;
      const rgb = got.rgb;
      const chroma = Math.max(...rgb) - Math.min(...rgb);
      const want = hueOf([
        parseInt(COLORS[name].slice(1, 3), 16),
        parseInt(COLORS[name].slice(3, 5), 16),
        parseInt(COLORS[name].slice(5, 7), 16),
      ]);
      const diff = Math.abs(((hueOf(rgb) - want + 540) % 360) - 180);
      if (
        got.tinted !== name || chroma < (name === "ink" ? 6 : 10) ||
        (name !== "ink" && diff > 35)
      ) {
        f.push(
          finding(
            "space-tint",
            `by day, the ${name} space's frame is grey or off its colour`,
            JSON.stringify({ got, chroma, hue: hueOf(rgb), want }),
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ),
        );
      }
    }
  } finally {
    await quit(s);
  }
}
