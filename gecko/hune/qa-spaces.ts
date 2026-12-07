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
