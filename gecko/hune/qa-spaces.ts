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
