// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for UX page 14 (signing in when spaces keep
// separate cookies), on a fresh profile and a local sign-in page made up
// here (no real site, no real account):
//   - spaces share cookies by default (Thomas, 2026-12-22): the tour's
//     spaces share them, and the "+" card's "own cookies" box starts
//     unticked; ticked, the new space (Work) and its first tab get their
//     own (14-5)
//   - the space card says which cookies a space uses (14-5)
//   - a sign-in form sent in Work leaves a note "site, Work" and Work's
//     cookie only (14-2)
//   - in Personal, the list under the sign-in field offers "Signed in from
//     Work · Open there", which opens the page in Work's cookies (14-1), as
//     a load of the page itself
//   - the offer is reached with the arrow keys and opened with Enter, and the
//     list's own rows still follow it (#334)
//   - a sign-in form in a frame of another origin leaves a note for the
//     page's site (#334)
//   - the site panel says it too (14-4)
//   - a tab of Personal moved to Work: the menu says "Reopen in Work" and
//     the tab comes back in Work's cookies, the server sees Work's cookie
//     (14-6); the tab it replaces is not a closed tab: Ctrl+Shift+T brings
//     nothing of it back
//   - clearing the site's data clears its notes
//   - space-signin-clear: "Clear cookies, site data and history when Hune
//     closes" takes the notes and the ignored sites with it, once the
//     windows are gone, and at the next start after a crash
//   - space-signin-private: a form sent from a private window behind a normal
//     one that shows the same site leaves no note; the same form sent from
//     the normal window does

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

const LOGIN_PAGE = (signedIn: string | null) =>
  `<!doctype html><meta charset="utf-8"><title>${
    signedIn ? "in" : "out"
  }</title>
<h1>Comptoir des dunes</h1>
<form method="post" action="/login">
<input id="u" name="u" autocomplete="username">
<input id="p" name="p" type="password" autocomplete="current-password">
<button id="go">Sign in</button>
</form>`;

/**
 * Puts a part of a popup (the sign-in row, the site panel's section) in a
 * popup-like box in the window for a screenshot: a popup is not drawn
 * without a window. The part keeps its id, so its own rules style it.
 */
const SHOW_ALONE = `
  const [id, width] = arguments;
  const el = document.getElementById(id);
  if (!el) return false;
  const home = el.parentNode, next = el.nextSibling;
  const box = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
  box.id = "hune-qa-shot";
  box.style.cssText = "position:fixed;z-index:2147483647;top:96px;inset-inline-start:380px;width:" + width +
    "px;padding:4px;border-radius:12px;background:var(--hune-popup, var(--raised));box-shadow:var(--shadow-2);color:var(--hune-text);font:400 13px/20px var(--hune-font)";
  box.append(el);
  document.documentElement.append(box);
  window.__huneQaPutBack = () => { home.insertBefore(el, next); box.remove(); };
  return true;
`;

/** Presses a key in the window, as the keyboard does (it goes on to the page). */
const PRESS = `
  const [key, code, keyCode] = arguments;
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  tip.beginInputTransactionForTests(window);
  const ev = new window.KeyboardEvent("", { key, code, keyCode, bubbles: true });
  tip.keydown(ev);
  tip.keyup(ev);
  return true;
`;
const KEYS = { ArrowDown: 40, ArrowUp: 38, Enter: 13 };

/** What the list under the sign-in field has selected. */
const LIST_STATE = `
  const p = document.getElementById("PopupAutoComplete");
  return {
    open: p?.state === "open",
    offer: document.querySelector("#hune-signin-offer [selected]")?.className ?? "",
    row: p?.selectedIndex ?? -1,
  };
`;

interface SpaceRow {
  id: string;
  name: string;
  uc: number;
}

const SPACES = `
  const store = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store", "{}") || "{}");
  return (store.data ?? []).map(([id, ws]) => ({ id, name: ws.name, uc: ws.userContextId ?? 0 }));
`;

const TABS = `
  return [...gBrowser.tabs].map((t) => ({
    url: t.linkedBrowser.currentURI.spec,
    space: t.getAttribute("floorpWorkspaceId"),
    uc: t.userContextId ?? 0,
    selected: t.selected,
  }));
`;

/** Signing in across spaces with separate cookies (UX page 14). */
export async function checkSpaceSignin(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  /** Who asked for the sign-in page last (Sec-Fetch-Site). */
  let askedBy = "";
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const url = new URL(req.url);
      const sid = /(?:^|;\s*)sid=([^;]+)/.exec(
        req.headers.get("cookie") ?? "",
      )?.[1] ?? null;
      if (req.method === "POST" && url.pathname === "/login") {
        await req.text();
        return new Response(null, {
          status: 303,
          headers: {
            location: "/login",
            "set-cookie": "sid=qa-made-up; Path=/; Max-Age=3600",
          },
        });
      }
      if (url.pathname === "/echo") {
        return new Response(
          `<!doctype html><title>${sid ? "in" : "out"}</title><p>echo`,
          { headers: { "content-type": "text/html" } },
        );
      }
      if (url.pathname === "/framed") {
        // The page is on "localhost", its sign-in form on 127.0.0.1.
        return new Response(
          `<!doctype html><title>framed</title><p>Comptoir des dunes
<iframe src="http://127.0.0.1:${url.port}/login"></iframe>`,
          {
            headers: {
              "content-type": "text/html",
              "set-cookie": "page=qa-made-up; Path=/; Max-Age=3600",
            },
          },
        );
      }
      if (url.pathname === "/login") {
        askedBy = req.headers.get("sec-fetch-site") ?? "";
      }
      return new Response(LOGIN_PAGE(sid), {
        headers: { "content-type": "text/html" },
      });
    },
  );
  const origin = `http://127.0.0.1:${server.addr.port}`;
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "space-signin",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "browser-features/chrome/common/hune-spaces/signin-ui.ts",
      ),
    );
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "intl.locale.requested": "en-US",
      "signon.rememberSignons": true,
    },
  });
  const { m } = s;
  const run = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  /** Marionette's content commands go to the tab in front. */
  const toSelected = async () => {
    const ids = await run<string[]>(
      `const b = gBrowser.selectedBrowser;
       return [String(b.browserId ?? ""), String(b.browsingContext?.id ?? "")];`,
    );
    const got = await m.send("WebDriver:GetWindowHandles");
    const handles: string[] = Array.isArray(got) ? got : got?.value ?? [];
    const handle = ids.find((id) => handles.includes(id)) ??
      handles[handles.length - 1];
    await m.send("WebDriver:SwitchToWindow", { handle });
    await m.setContext("content");
  };
  const content = async <T>(script: string, args: unknown[] = []) => {
    await toSelected();
    return await m.executeScript(script, args) as T;
  };
  /** Waits, in the content context, for `selector`: a tab has its URL before its page is there. */
  const ready = (selector: string) =>
    poll(
      () =>
        m.executeScript(
          `return document.readyState === "complete" && !!document.querySelector(arguments[0]);`,
          [selector],
        ),
      (v) => v === true,
      20,
    );
  const title = () => run<string>("return gBrowser.selectedTab.label;");
  /** The window, day and night, in <out>/shots/space-signin-<name>-<theme>.png. */
  const shots = async (name: string) => {
    for (const theme of ["day", "night"]) {
      try {
        await run(
          `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
          [theme],
        );
        await sleep(600);
        await m.setContext("chrome");
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        await Deno.writeFile(
          path.join(OUT, "shots", `space-signin-${name}-${theme}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* a shot is evidence, not the check */ }
    }
  };
  const shotAlone = async (id: string, width: number, name: string) => {
    if (await run<boolean>(SHOW_ALONE, [id, width])) {
      await shots(name);
      await run(`window.__huneQaPutBack?.(); return true;`);
    }
  };
  const goToSpace = (id: string) =>
    run(
      `const dot = [...document.querySelectorAll("#hune-spaces .hune-spaces-dot")]
         .find((b) => b.getAttribute("aria-label") === arguments[0]);
       dot?.click(); return !!dot;`,
      [id],
    );
  /** Opens `url` in a tab of the current space, in the space's cookies, and waits for it. */
  const openHere = async (url: string, uc: number) => {
    await run(
      `const t = gBrowser.addTab(arguments[0], { userContextId: arguments[1],
         triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
       gBrowser.selectedTab = t; return true;`,
      [url, uc],
    );
    await poll(
      () => run<string>("return gBrowser.currentURI.spec;"),
      (v) => v === url,
      20,
    );
    await sleep(800);
  };
  try {
    await sleep(3000);
    // The tour's spaces share the cookies.
    await run(
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Music"]) })); return true;`,
    );
    const tour = await poll(
      () => run<SpaceRow[]>(SPACES),
      (v) => (v ?? []).length === 2,
      15,
    );
    await sleep(1500);
    d.tour = tour;
    const personal = tour.find((x) => x.name === "Personal");
    const music = tour.find((x) => x.name === "Music");
    if (!personal || !music) {
      fail("the tour did not make Personal and Music", tour);
      return;
    }
    if (personal.uc !== 0 || music.uc !== 0) {
      fail("a space made by the tour does not share the cookies", tour);
    }

    // The card of a shared space says so.
    const cardText = async (id: string) => {
      await run(
        `window.dispatchEvent(new CustomEvent("hune-space-theme-open", { detail: arguments[0] })); return true;`,
        [id],
      );
      const text = await poll(
        () =>
          run<string>(
            `return document.getElementById("hune-space-card-cookies")?.textContent ?? "";`,
          ),
        (v) => !!v,
        10,
      );
      return text;
    };
    const closeCard = async () => {
      await run(
        `document.querySelector("#hune-space-card .hsc-cancel")?.click(); return true;`,
      );
      await sleep(500);
    };
    d.cardMusic = await cardText(music.id);
    await shots("card-shared");
    if (!/shared/i.test(d.cardMusic as string)) {
      fail(
        "the card of a tour space does not say it shares the cookies",
        d.cardMusic,
      );
    }
    await closeCard();

    // "+": the box starts unticked; ticked, Work gets its own cookies.
    await run(
      `document.querySelector("#hune-spaces .hune-spaces-add")?.click(); return true;`,
    );
    const box = await poll(
      () =>
        run<boolean | null>(
          `const b = document.querySelector("#hune-space-card .hsc-own input");
           return b ? b.checked : null;`,
        ),
      (v) => v !== null,
      10,
    );
    d.boxTickedByDefault = box;
    await shots("create");
    if (box !== false) {
      fail('the "+" card ticks "Its own cookies and sign-ins" by default', box);
    }
    await run(
      `const card = document.getElementById("hune-space-card");
       const name = card.querySelector(".hsc-name");
       name.value = "Work"; name.dispatchEvent(new Event("input", { bubbles: true }));
       card.querySelector(".hsc-own input").click();
       card.querySelector(".hsc-ok").click(); return true;`,
    );
    const spaces = await poll(
      () => run<SpaceRow[]>(SPACES),
      (v) => (v ?? []).some((x) => x.name === "Work" && x.uc > 0),
      15,
    );
    await sleep(1000);
    d.spaces = spaces;
    const work = spaces.find((x) => x.name === "Work");
    if (!work || work.uc <= 0) {
      fail("Work, made with its box ticked, has no cookies of its own", spaces);
      return;
    }
    if ((spaces.find((x) => x.id === personal.id)?.uc ?? -1) !== 0) {
      fail("the first space's cookies changed", spaces);
    }
    const tabsAfter = await run<
      Array<{ url: string; space: string; uc: number }>
    >(TABS);
    d.tabsAfterCreate = tabsAfter;
    const workTabsWrong = tabsAfter.filter((t) =>
      t.space === work.id && t.uc !== work.uc
    );
    if (workTabsWrong.length) {
      fail("Work's first tab is not in Work's cookies", workTabsWrong);
    }
    d.card = await cardText(work.id);
    await shots("card");
    if (!/own cookies/i.test(d.card as string)) {
      fail("the card of Work does not say it has its own cookies", d.card);
    }
    await closeCard();

    // Sign in from Work.
    await openHere(`${origin}/login`, work.uc);
    await toSelected();
    await ready("#p");
    await content(
      `document.getElementById("u").value = "qa-user";
       document.getElementById("p").value = "made-up-secret";
       document.querySelector("form").requestSubmit(); return true;`,
    );
    await poll(() => title(), (v) => v === "in", 20);
    const notes = await poll(
      () =>
        run<string>(
          `return Services.prefs.getStringPref("hune.spaces.signinNotes", "[]");`,
        ),
      (v) => (v ?? "").includes(work.id),
      10,
    );
    d.notes = notes;
    const parsed = JSON.parse(notes || "[]") as Array<Record<string, unknown>>;
    if (
      !parsed.some((n) => n.site === "127.0.0.1" && n.space === work.id)
    ) {
      fail("no note of the sign-in sent from Work", notes);
    }
    if (
      parsed.some((n) =>
        Object.keys(n).some((k) => !["site", "space", "at"].includes(k))
      )
    ) {
      fail("a note keeps more than the site, the space and the time", notes);
    }
    if (notes.includes("qa-user") || notes.includes("made-up-secret")) {
      fail("a note keeps the account or the password", notes);
    }
    const jars = await run<{ work: number; personal: number }>(
      `const n = (uc) => Services.cookies.getCookiesFromHost("127.0.0.1", { userContextId: uc }).length;
       return { work: n(arguments[0]), personal: n(0) };`,
      [work.uc],
    );
    d.jars = jars;
    if (!jars.work || jars.personal) {
      fail("the sign-in's cookie is not in Work's cookies only", jars);
    }

    // A sign-in form in a frame: the note is for the page's site.
    const framed = `http://localhost:${server.addr.port}/framed`;
    await openHere(framed, work.uc);
    await toSelected();
    await ready("iframe");
    const frame = await m.send("WebDriver:FindElement", {
      using: "css selector",
      value: "iframe",
    });
    const frameRef = Object.values(frame.value ?? frame)[0];
    await m.send("WebDriver:SwitchToFrame", { element: frameRef });
    await ready("#p");
    d.framedSent = await m.executeScript(
      `document.getElementById("u").value = "qa-user";
       document.getElementById("p").value = "made-up-secret";
       document.querySelector("form").requestSubmit(); return location.href;`,
      [],
    );
    await m.send("WebDriver:SwitchToFrame", { id: null });
    d.framedNotes = await poll(
      () =>
        run<string>(
          `return Services.prefs.getStringPref("hune.spaces.signinNotes", "[]");`,
        ),
      (v) => (v ?? "").includes("localhost"),
      8,
    );
    if (
      !(JSON.parse(d.framedNotes as string) as Array<Record<string, unknown>>)
        .some((n) => n.site === "localhost" && n.space === work.id)
    ) {
      fail(
        "no note of the sign-in sent from a frame of Work's page",
        d.framedNotes,
      );
    }

    // Personal: the list under the sign-in field offers Work.
    await goToSpace(personal.name);
    await sleep(800);
    await run(
      `const login = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
       login.init(arguments[0], arguments[0], null, "qa-user", "made-up-secret", "u", "p");
       return Services.logins.addLoginAsync(login).then(() => true);`,
      [origin],
    );
    await openHere(`${origin}/login`, 0);
    if ((await title()) !== "out") {
      fail("Personal's tab sees Work's sign-in", await title());
    }
    const openList = async () => {
      await content(`document.activeElement?.blur(); return true;`);
      const field = await m.send("WebDriver:FindElement", {
        using: "css selector",
        value: "#u",
      });
      const ref = field.value ?? field;
      await m.send("WebDriver:ElementClick", { id: Object.values(ref)[0] });
      return await poll(
        () =>
          run<{ state: string; styles: string; text: string }>(
            `const p = document.getElementById("PopupAutoComplete");
             return { state: p?.state ?? "none", styles: p?.getAttribute("resultstyles") ?? "",
               text: document.getElementById("hune-signin-offer")?.textContent ?? "" };`,
          ),
        (v) => !!v?.text,
        10,
      );
    };
    const front = () =>
      run<{ url: string; space: string; uc: number }>(
        `const t = gBrowser.selectedTab;
         return { url: t.linkedBrowser.currentURI.spec, space: t.getAttribute("floorpWorkspaceId"), uc: t.userContextId ?? 0 };`,
      );

    // The keyboard: down through the offer to the list's first row, back up,
    // Enter.
    await openList();
    const press = async (key: keyof typeof KEYS) => {
      await run(PRESS, [key, key, KEYS[key]]);
      await sleep(250);
      return await run<{ open: boolean; offer: string; row: number }>(
        LIST_STATE,
      );
    };
    const walk = {
      down1: await press("ArrowDown"),
      down2: await press("ArrowDown"),
      down3: await press("ArrowDown"),
      up1: await press("ArrowUp"),
      up2: await press("ArrowUp"),
    };
    d.keys = walk;
    const at = (s: { offer: string; row: number }) => s.offer || s.row;
    const want = [
      "hune-signin-go",
      "hune-signin-never",
      0,
      "hune-signin-never",
      "hune-signin-go",
    ];
    if (JSON.stringify(Object.values(walk).map(at)) !== JSON.stringify(want)) {
      fail("the arrow keys do not walk through the offer and the list", walk);
    }
    await shotAlone("hune-signin-offer", 300, "offer-keys");
    await press("Enter");
    const byKeys = await poll(front, (v) => v?.space === work.id, 8);
    d.openedByKeys = byKeys;
    if (
      byKeys?.space !== work.id || byKeys.uc !== work.uc ||
      byKeys.url !== `${origin}/login`
    ) {
      fail("Enter on the offer did not open the page in Work", byKeys);
    }
    // The page the user came from: still there, its form not sent.
    await goToSpace(personal.name);
    await sleep(800);
    d.afterKeys = await front();
    if ((await title()) !== "out") {
      fail("Enter on the offer sent the form of the page", d.afterKeys);
    }

    const offer = await openList();
    d.offer = offer;
    await shotAlone("hune-signin-offer", 300, "offer");
    if (!/Signed in from Work/.test(offer?.text ?? "")) {
      fail(
        'the list under the sign-in field does not offer "Signed in from Work"',
        offer,
      );
    } else {
      await run(
        `document.querySelector("#hune-signin-offer .hune-signin-go").click(); return true;`,
      );
      const opened = await poll(
        () =>
          run<{ url: string; space: string; uc: number }>(
            `const t = gBrowser.selectedTab;
             return { url: t.linkedBrowser.currentURI.spec, space: t.getAttribute("floorpWorkspaceId"), uc: t.userContextId ?? 0 };`,
          ),
        (v) => v?.space === work.id && v.url === `${origin}/login`,
        10,
      );
      d.opened = opened;
      if (
        opened?.space !== work.id || opened.uc !== work.uc ||
        opened.url !== `${origin}/login`
      ) {
        fail('"Open there" did not open the page in Work\'s cookies', opened);
      }
      await poll(() => title(), (v) => v === "in", 15);
      if ((await title()) !== "in") {
        fail('the page opened by "Open there" is not signed in', await title());
      }
      // "none" is an address the user typed: this one came from the page.
      d.openedBy = askedBy;
      if (askedBy !== "same-origin") {
        fail('"Open there" does not load the page as the page itself', askedBy);
      }
      await goToSpace(personal.name);
      await sleep(800);
    }

    // The site panel says it too.
    await run(
      `const t = [...gBrowser.tabs].find((t) => t.linkedBrowser.currentURI.spec === arguments[0] && (t.userContextId ?? 0) === 0);
       if (t) gBrowser.selectedTab = t; return !!t;`,
      [`${origin}/login`],
    );
    await sleep(500);
    await run(`gTrustPanelHandler.showPopup({}); return true;`);
    const panel = await poll(
      () =>
        run<{ hidden: boolean; text: string }>(
          `const e = document.getElementById("hune-site-signin");
           return { hidden: !e || e.hidden || !!e.closest("[hidden]"), text: e?.textContent ?? "" };`,
        ),
      (v) => !!v && !v.hidden,
      10,
    );
    d.panel = panel;
    await shotAlone("hune-site-section", 340, "site-panel");
    if (!panel || panel.hidden || !/Work/.test(panel.text)) {
      fail(
        "the site panel does not say the site is signed in from Work",
        panel,
      );
    }
    await run(
      `document.getElementById("trustpanel-popup")?.hidePopup(); return true;`,
    );
    await sleep(400);

    // A tab of Personal moved to Work comes back in Work's cookies.
    await openHere(`${origin}/echo`, 0);
    if ((await title()) !== "out") {
      fail("Personal's echo page sees Work's cookie", await title());
    }
    const menu = await run<{ label: string; tooltip: string } | null>(
      `const id = arguments[0];
       return (async () => {
       const tab = gBrowser.selectedTab;
       // The tab menu's "Move tab to another space" submenu, filled for its
       // tab as when it opens (a menu opened from a script has no tab under
       // it, and a submenu does not open alone without a window).
       TabContextMenu.contextTab = tab;
       const popup = document.getElementById("WorkspacesTabContextMenu");
       popup.dispatchEvent(new Event("popupshowing", { bubbles: true }));
       await new Promise((r) => setTimeout(r, 200));
       const item = [...popup.children].find((i) => (i.getAttribute("data-floorp-context-menu-key") ?? "").endsWith(encodeURIComponent(id)));
       if (!item) return { label: "", tooltip: "", debug: { state: popup.state, keys: [...popup.children].map((i) => i.getAttribute("data-floorp-context-menu-key")) } };
       const out = { label: item.getAttribute("label"), tooltip: item.getAttribute("tooltiptext") ?? "" };
       item.doCommand();
       return out;
       })();`,
      [work.id],
    );
    d.menu = menu;
    if (!menu || !/^Reopen in Work$/.test(menu.label)) {
      fail('the tab menu does not say "Reopen in Work"', menu);
    }
    if (!menu || !/typed on it is lost/.test(menu.tooltip)) {
      fail("the tab menu does not say what is typed is lost", menu);
    }
    const moved = await poll(
      () => run<Array<{ url: string; space: string; uc: number }>>(TABS),
      (v) =>
        (v ?? []).some((t) =>
          t.url === `${origin}/echo` && t.space === work.id && t.uc === work.uc
        ),
      10,
    );
    d.moved = moved;
    const echoes = (moved ?? []).filter((t) => t.url === `${origin}/echo`);
    if (echoes.length !== 1 || echoes[0].uc !== work.uc) {
      fail(
        "the moved tab is not in Work's cookies (or is there twice)",
        echoes,
      );
    } else {
      await goToSpace(work.name);
      await sleep(600);
      await run(
        `const t = [...gBrowser.tabs].find((t) => t.linkedBrowser.currentURI.spec === arguments[0]);
         gBrowser.selectedTab = t; return true;`,
        [`${origin}/echo`],
      );
      const seen = await poll(() => title(), (v) => v === "in", 15);
      d.movedTitle = seen;
      if (seen !== "in") {
        fail("the moved tab does not send Work's cookie", seen);
      }
    }
    const closed = await run<string[]>(
      `return SessionStore.getClosedTabDataForWindow(window)
         .map((c) => c.state.entries.at(-1)?.url ?? "");`,
    );
    await run(
      `document.getElementById("History:UndoCloseTab").doCommand(); return true;`,
    );
    await sleep(1000);
    const undone = (await run<
      Array<{ url: string; space: string; uc: number }>
    >(TABS)).filter((t) => t.url === `${origin}/echo`);
    d.undone = { closed, undone };
    if (closed.includes(`${origin}/echo`) || undone.length !== 1) {
      fail("the tab a move replaced comes back as a closed tab", d.undone);
    }

    // Clearing the site's data (as "Forget this site" does) clears its
    // notes. (All of history is not cleared here: Gecko then clears things
    // outside the test's profile on Windows.)
    await run(
      `const N = Ci.nsIClearDataService;
       return new Promise((r) => Services.clearData.deleteDataFromSite("127.0.0.1", {}, true,
         N.CLEAR_COOKIES | N.CLEAR_DOM_STORAGES | N.CLEAR_HISTORY, () => r(true)));`,
    );
    await sleep(300);
    const cleared = await run<string>(
      `return Services.prefs.getStringPref("hune.spaces.signinNotes", "[]");`,
    );
    d.cleared = cleared;
    if (cleared.includes("127.0.0.1")) {
      fail("clearing the site's data keeps its sign-in notes", cleared);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}

const NOTES = "hune.spaces.signinNotes";
const IGNORED = "hune.spaces.signinIgnored";

/** The setting "Clear cookies, site data and history when Hune closes". */
export async function checkSpaceSigninClear(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-profile-" });
  const prefs = {
    "browser.aboutwelcome.enabled": false,
    "hune.onboarding.done": true,
    "hune.onboarding.shown": true,
    // The Windows jump list is outside the profile: not touched here.
    "browser.taskbar.lists.enabled": false,
  };
  /** A session with a note and an ignored site, the setting turned on. */
  const open = async () => {
    const s = await start(bin, { profile, prefs });
    await s.m.setContext("chrome");
    // Firefox watches the setting once it is up.
    await sleep(3000);
    await s.m.executeScript(
      `const [notes, ignored] = arguments;
       // A space that exists: the notes of the others go anyway.
       const space = JSON.parse(Services.prefs.getStringPref("hune.workspaces.v4.store")).data[0][0];
       Services.prefs.setStringPref(notes, JSON.stringify([{ site: "noted.example", space, at: Date.now() }]));
       Services.prefs.setStringPref(ignored, JSON.stringify(["ignored.example"]));
       // As Settings does (SHUTDOWN_PREFS in settings.js).
       Services.prefs.setBoolPref("privacy.sanitize.sanitizeOnShutdown", true);
       for (const k of ["cookiesAndStorage", "browsingHistoryAndDownloads", "formdata", "cache"])
         Services.prefs.setBoolPref("privacy.clearOnShutdown_v2." + k, true);
       Services.prefs.savePrefFile(null);
       return true;`,
      [NOTES, IGNORED],
    );
    return s;
  };
  // The file is written off the main thread: it is read until it is as
  // wanted, five seconds at most.
  const expect = async (when: string, want: boolean) => {
    const got = await poll(
      async () => {
        const text = await Deno.readTextFile(path.join(profile, "prefs.js"));
        return {
          notes: text.includes("noted.example"),
          ignored: text.includes("ignored.example"),
        };
      },
      (v) => v?.notes === want && v.ignored === want,
      5,
    );
    d[when] = got;
    if (got.notes === want && got.ignored === want) return;
    f.push(finding(
      "space-signin-clear",
      `${when}: the profile ${
        want ? "does not name the test's sites" : "still names the sites"
      }`,
      JSON.stringify(got),
      "blocks daily use",
      "hune/chrome/modules/HuneSigninNotes.sys.mjs",
    ));
  };

  const first = await open();
  await expect("before closing", true);
  await quit(first);
  await expect("after closing", false);

  // Closed by a crash: Firefox clears at the next start.
  const second = await open();
  await expect("before the crash", true);
  second.child.kill();
  await second.child.status;
  const third = await start(bin, { profile, prefs });
  await third.m.setContext("chrome");
  await poll(
    () =>
      third.m.executeScript(
        `return arguments[0].every((p) => !Services.prefs.prefHasUserValue(p));`,
        [[NOTES, IGNORED]],
      ),
    Boolean,
    20,
  );
  await third.m.executeScript(
    `Services.prefs.savePrefFile(null); return true;`,
  );
  await expect("at the start after a crash", false);
  await quit(third);
}

/** A sign-in form sent from a private window that is not in front. */
export async function checkSpaceSigninPrivate(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  // The page of /private and /normal sends its form when the server says so.
  let go = "";
  const sent: string[] = [];
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const page = new URL(req.url).pathname;
      const html = (body: string) =>
        new Response(body, { headers: { "content-type": "text/html" } });
      if (page === "/go") return new Response(go);
      if (req.method === "POST") {
        await req.text();
        sent.push(new URL(req.headers.get("referer") ?? req.url).pathname);
        return html("<!doctype html><title>in</title>");
      }
      if (page !== "/private" && page !== "/normal") {
        return html("<!doctype html><title>same site</title>");
      }
      return html(`${LOGIN_PAGE(null)}
<script>
const timer = setInterval(async () => {
  if (await (await fetch("/go")).text() !== location.pathname) return;
  clearInterval(timer);
  document.getElementById("u").value = "qa-user";
  document.getElementById("p").value = "made-up-secret";
  document.querySelector("form").requestSubmit();
}, 300);
</script>`);
    },
  );
  const origin = `http://127.0.0.1:${server.addr.port}`;
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "space-signin-private",
        what,
        JSON.stringify(got),
        "blocks daily use",
        "browser-features/chrome/common/hune-spaces/signin-ui.ts",
      ),
    );
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "signon.rememberSignons": true,
    },
  });
  const run = async <T>(script: string, args: unknown[] = []) => {
    await s.m.setContext("chrome");
    return await s.m.executeScript(script, args) as T;
  };
  /** Loads `url` in the tab in front of the window (the private one or not). */
  const load = async (url: string, inPrivate: boolean) => {
    const win = inPrivate ? "window.__qaPrivate" : "window";
    await run(
      `${win}.gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], {
         triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
       return true;`,
      [url],
    );
    await poll(
      () =>
        run<string>(
          `const b = ${win}.gBrowser.selectedBrowser;
           return b.webProgress.isLoadingDocument ? "" : b.currentURI.spec;`,
        ),
      (v) => v === url,
      20,
    );
    await sleep(1500);
  };
  /** Has `page` send its form; what the browser told and noted then. */
  const send = async (page: string) => {
    await run(`window.__qaTold = []; return true;`);
    go = page;
    await poll(
      () => run<string[]>(`return window.__qaTold;`),
      (v) => (v ?? []).length > 0 && sent.includes(page),
      15,
    );
    await sleep(1000);
    return await run<{ told: string[]; notes: string; front: boolean }>(
      `return { told: window.__qaTold,
         notes: Services.prefs.getStringPref(arguments[0], "[]"),
         front: Services.wm.getMostRecentBrowserWindow() === window };`,
      [NOTES],
    );
  };
  try {
    await sleep(3000);
    await run(
      `Services.obs.addObserver((_s, _t, origin) => window.__qaTold.push(origin),
         "passwordmgr-form-submission-detected");
       window.__qaPrivate = OpenBrowserWindow({ private: true });
       return true;`,
    );
    await poll(
      () =>
        run<boolean>(
          `const w = window.__qaPrivate;
           return w.document.readyState === "complete" && !!w.gBrowserInit?.delayedStartupFinished;`,
        ),
      Boolean,
      30,
    );
    await load(`${origin}/private`, true);
    await load(`${origin}/same-site`, false);
    await run(`window.focus(); return true;`);
    await poll(
      () =>
        run<boolean>(
          `return Services.wm.getMostRecentBrowserWindow() === window;`,
        ),
      Boolean,
      10,
    );
    const hidden = await send("/private");
    d.fromPrivate = hidden;
    if (!hidden.front || !hidden.told.includes(origin)) {
      fail("the form was not sent from a private window behind", hidden);
    }
    if (hidden.notes !== "[]") {
      fail("a sign-in in a private window leaves a note", hidden.notes);
    }

    await load(`${origin}/normal`, false);
    const shown = await send("/normal");
    d.fromNormal = shown;
    if (!shown.notes.includes("127.0.0.1")) {
      fail("no note of the sign-in sent from the normal window", shown);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
