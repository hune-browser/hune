// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `newtab-page`, what Hune's new tab page
// shows (P7): the three switches (clock and greeting, tasks button, recent
// links), at most five links from a hand-made history, no row at all when
// there is no link, and the desert picture chosen by the theme.

import {
  closeOtherTabs,
  type Finding,
  finding,
  openTab,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";

const PREFS = {
  clock: "hune.newtab.clock",
  links: "hune.newtab.frequent",
  tasks: "hune.newtab.tasks",
  glow: "hune.newtab.glow",
} as const;

// Seven made-up sites: more than the page may show.
const HOSTS = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf"]
  .map((n) => `https://${n}.example/start`);

const SEED = `return (async () => {
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const urls = arguments[0];
  const now = Date.now();
  await PlacesUtils.history.insertMany(urls.map((url, i) => ({
    url,
    title: "Site " + url.slice(8, url.indexOf(".")),
    visits: Array.from({ length: 4 }, (_, k) => ({
      date: new Date(now - (i * 60 + k * 5) * 60000),
      transition: PlacesUtils.history.TRANSITIONS.TYPED,
    })),
  })));
  for (const url of urls) {
    await PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.unfiledGuid, url, title: url });
  }
  return true;
})();`;

const FORGET = `return (async () => {
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const urls = arguments[0];
  for (const url of urls) {
    await PlacesUtils.bookmarks.remove(
      (await PlacesUtils.bookmarks.fetch({ url }))?.guid ?? "",
    ).catch(() => {});
    await PlacesUtils.history.remove(url);
  }
  return true;
})();`;

const STATE = `
  const shown = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
  const back = getComputedStyle(document.getElementById("backdrop")).backgroundImage;
  return {
    clock: shown(document.getElementById("clock-block")),
    time: document.getElementById("time")?.textContent ?? "",
    greeting: document.getElementById("greeting")?.textContent ?? "",
    tasks: shown(document.getElementById("tasks-chip")),
    linksBlock: shown(document.getElementById("frequent-block")),
    links: document.querySelectorAll("#sites a").length,
    search: shown(document.getElementById("search")),
    picture: (/desert-[a-z-]+\\.webp/.exec(back) ?? [""])[0],
    theme: document.documentElement.getAttribute("hune-theme"),
    closedStuff: !!document.getElementById("closed-chip") ||
      /recently closed/i.test(document.body.innerText),
  };
`;

interface State {
  clock: boolean;
  time: string;
  greeting: string;
  tasks: boolean;
  linksBlock: boolean;
  links: number;
  search: boolean;
  picture: string;
  theme: string;
  closedStuff: boolean;
}

async function state(m: MarionetteClient): Promise<State> {
  await m.setContext("content");
  return await m.executeScript(STATE);
}

async function setPref(
  m: MarionetteClient,
  name: string,
  value: boolean | string,
): Promise<void> {
  await m.setContext("chrome");
  await m.executeScript(
    typeof value === "boolean"
      ? "Services.prefs.setBoolPref(arguments[0], arguments[1]); return true;"
      : "Services.prefs.setStringPref(arguments[0], arguments[1]); return true;",
    [name, value],
  );
  await m.setContext("content");
}

async function reload(m: MarionetteClient): Promise<void> {
  await m.setContext("chrome");
  await m.executeScript(
    "gBrowser.selectedBrowser.reload(); return true;",
  );
  await sleep(1200);
  await m.setContext("content");
  await poll(
    () => m.executeScript("return !!document.getElementById('search');"),
    Boolean,
    15,
  );
}

export async function checkNewTabPage(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      "hune.onboarding.done": true,
      "hune.theme.mode": "day",
      "browser.shell.checkDefaultBrowser": false,
    },
  });
  const m = s.m;
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "newtab-page",
      what,
      JSON.stringify(got),
      "visible bug",
      "hune/chrome/pages/newtab.js",
    ));
  try {
    await m.setContext("chrome");
    await m.executeScript(SEED, [HOSTS]);
    await closeOtherTabs(m);
    await openTab(m, "about:newtab");
    // Frecency is computed after the insert: wait for the links.
    const first = await poll(
      async () => {
        await reload(m);
        return await state(m);
      },
      (v: State) => v?.links > 0,
      30,
    );
    d.defaults = first;

    // 1. Defaults: everything shows, at most five links, nothing "closed".
    if (!first.clock || !first.time || !first.greeting) {
      bad("clock and greeting do not show by default", first);
    }
    if (!first.tasks) bad("the tasks button does not show by default", first);
    if (!first.search) bad("the search field does not show", first);
    if (first.links < 1 || first.links > 5 || !first.linksBlock) {
      bad(
        `7 sites in history and bookmarks: the row shows ${first.links} links, expected 1 to 5`,
        first,
      );
    }
    if (first.closedStuff) {
      bad("the page still offers the recently closed tabs", first);
    }

    // 2. Each switch hides only its own part, and brings it back.
    const switches: Array<[keyof State, string, string]> = [
      ["clock", PREFS.clock, "clock and greeting"],
      ["tasks", PREFS.tasks, "tasks button"],
      ["linksBlock", PREFS.links, "recent links"],
    ];
    const toggles: Record<string, unknown> = {};
    for (const [key, pref, label] of switches) {
      await setPref(m, pref, false);
      const off = await poll(
        () => state(m),
        (v: State) => v && !v[key],
        10,
      );
      const others = switches.filter(([k]) => k !== key).filter(([k]) =>
        !off[k]
      ).map(([, , l]) => l);
      await setPref(m, pref, true);
      const on = await poll(
        () => state(m),
        (v: State) => v?.[key] === true,
        10,
      );
      toggles[label] = { off, on };
      if (off[key]) bad(`turning "${label}" off leaves it on the page`, off);
      if (others.length) {
        bad(`turning "${label}" off also hides ${others.join(", ")}`, off);
      }
      if (!on[key]) bad(`turning "${label}" back on does not show it`, on);
      if (!off.search) {
        bad(`turning "${label}" off hides the search field`, off);
      }
    }
    d.toggles = toggles;

    // 3. The picture follows the theme, and the glow switch.
    const pictures: Record<string, string> = {};
    for (
      const [theme, glow, want] of [
        ["day", true, "desert-day.webp"],
        ["night", true, "desert-night-glow.webp"],
        ["night", false, "desert-night.webp"],
      ] as const
    ) {
      await setPref(m, "hune.theme.mode", theme);
      await setPref(m, PREFS.glow, glow);
      const v = await poll(
        () => state(m),
        (x: State) => x?.picture === want,
        10,
      );
      pictures[`${theme}${glow ? "+glow" : ""}`] = v.picture;
      if (v.picture !== want) {
        bad(
          `${theme} with glow ${glow}: picture is "${v.picture}", expected ${want}`,
          v,
        );
      }
    }
    await setPref(m, "hune.theme.mode", "day");
    await setPref(m, PREFS.glow, true);
    d.pictures = pictures;

    // 4. 3, 1 and 0 links: the row follows, and with none it is not drawn.
    const counts: Record<number, State> = {};
    // Sites forgotten at each step, so 3, then 1, then 0 are left.
    const forget: Record<number, string[]> = {
      3: HOSTS.slice(3),
      1: HOSTS.slice(1, 3),
      0: HOSTS.slice(0, 1),
    };
    for (const keep of [3, 1, 0]) {
      await m.setContext("chrome");
      await m.executeScript(FORGET, [forget[keep]]);
      const v = await poll(
        async () => {
          await reload(m);
          return await state(m);
        },
        (x: State) => x?.links === keep,
        30,
      );
      counts[keep] = v;
      if (v.links !== keep) {
        bad(`${keep} site(s) left: the row shows ${v.links} link(s)`, v);
      }
      if (keep === 0 && v.linksBlock) {
        bad(
          "no site at all: the row (or a placeholder) is still on the page",
          v,
        );
      }
      if (keep > 0 && !v.linksBlock) {
        bad(`${keep} site(s): the row is hidden`, v);
      }
    }
    d.counts = counts;
  } finally {
    await quit(s);
  }
}

const BACKGROUND_STATE = `
  const root = document.documentElement;
  return {
    kind: root.getAttribute("hune-background") ?? "",
    colour: root.style.getPropertyValue("--wallpaper-colour").trim(),
    gradient: root.getAttribute("hune-gradient") ?? "",
  };
`;

const FREE_COLOUR = "#2a9d8f";

/**
 * Selects the first tab whose address starts with `prefix` and drives it:
 * the tab is selected in the window, then Marionette is switched to the
 * handle whose page has that address.
 */
async function selectTab(m: MarionetteClient, prefix: string): Promise<void> {
  await m.setContext("chrome");
  const found = await poll(
    () =>
      m.executeScript(
        `const t = gBrowser.tabs.find((t) => t.linkedBrowser.currentURI?.spec.startsWith(arguments[0]));
         if (!t) return false;
         gBrowser.selectedTab = t;
         return true;`,
        [prefix],
      ),
    Boolean,
    20,
  );
  if (!found) throw new Error(`no tab at ${prefix}`);
  await m.setContext("content");
  const handles: string[] = await m.send("WebDriver:GetWindowHandles");
  const seen: string[] = [];
  for (const handle of handles) {
    await m.send("WebDriver:SwitchToWindow", { handle });
    const url = String(
      await poll(
        () => m.executeScript("return document.location.href;"),
        (v: string) => !!v && v !== "about:blank",
        10,
      ),
    );
    if (url.startsWith(prefix)) return;
    seen.push(url);
  }
  throw new Error(`no window handle at ${prefix} (saw ${seen.join(", ")})`);
}

interface Background {
  kind: string;
  colour: string;
  gradient: string;
}

async function newTabBackground(
  m: MarionetteClient,
  want: (v: Background) => boolean,
): Promise<Background> {
  await openTab(m, "about:newtab");
  return await poll(
    () => m.executeScript(BACKGROUND_STATE),
    (v: Background) => !!v && want(v),
    15,
  );
}

/**
 * CA-73: the background chosen in Settings > Appearance > New tab changes
 * the new tab page at once and is the same after a restart.
 */
export async function checkNewTabBackground(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-profile-" });
  const prefs = {
    "hune.onboarding.done": true,
    "hune.theme.mode": "day",
    "browser.shell.checkDefaultBrowser": false,
    // The controls are found by their English names, whatever the system's.
    "intl.locale.requested": "en-US",
  };
  const bad = (what: string, got: unknown) =>
    f.push(finding(
      "newtab-background",
      what,
      JSON.stringify(got),
      "visible bug",
      "hune/chrome/pages/settings-wallpaper.js",
    ));
  const first = await start(bin, { profile, prefs });
  try {
    const m = first.m;
    await openTab(m, "about:settings#appearance");
    await poll(
      () =>
        m.executeScript(
          `return !!document.querySelector("#appearance .wp .wp-modes .wp-tile");`,
        ),
      Boolean,
      20,
    );
    // The controls, clicked as a person would: a mode, then one colour.
    await m.executeScript(`
      const tile = (text) => [...document.querySelectorAll("#appearance .wp:not(.tn) .wp-tile")]
        .find((t) => t.textContent.trim() === text);
      tile("Plain colour").click();
      return true;
    `);
    await sleep(400);
    // Any colour, picked in the colour input (focused, as the system picker
    // leaves it).
    await m.executeScript(`
      const input = document.querySelector("#appearance .wp:not(.tn) .wp-colour-input");
      input.focus();
      input.value = ${JSON.stringify(FREE_COLOUR)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.blur();
      return true;
    `);
    await sleep(400);
    const free = await newTabBackground(
      m,
      (v) => v.kind === "colour" && v.colour.toLowerCase() === FREE_COLOUR,
    );
    d.liveFree = free;
    if (free.kind !== "colour" || free.colour.toLowerCase() !== FREE_COLOUR) {
      bad("the new tab page does not follow the free colour", free);
    }
    // Then a named colour, in the same Settings tab: its colour input keeps
    // the free colour as form text.
    await selectTab(m, "about:settings");
    await m.executeScript(`
      [...document.querySelectorAll("#appearance .wp:not(.tn) .wp-tile")]
        .find((t) => t.textContent.trim() === "Honey").click();
      return true;
    `);
    await sleep(400);
    const live = await newTabBackground(
      m,
      (v) => v.kind === "colour" && v.colour.includes("honey"),
    );
    d.live = live;
    if (live.kind !== "colour" || !live.colour.includes("honey")) {
      bad("the new tab page does not follow the Settings control", live);
    }
    // Quit on the Settings tab, so the restart restores it with its form.
    await selectTab(m, "about:settings");
    await sleep(1500);
  } finally {
    await quit(first);
  }
  const again = await start(bin, { profile, prefs });
  try {
    const m = again.m;
    // The restored Settings tab loads first and gets its form text back (the
    // stale free colour): that must not write the background again.
    await selectTab(m, "about:settings");
    const restored = await poll(
      () =>
        m.executeScript(`
          const input = document.querySelector("#appearance .wp:not(.tn) .wp-colour-input");
          return input ? { value: input.value } : null;
        `),
      (v: { value: string } | null) => !!v,
      20,
    );
    await sleep(1500);
    await m.setContext("chrome");
    const settled = await m.executeScript(
      `return Services.prefs.getStringPref("hune.newtab.background.colour", "");`,
    );
    await m.setContext("content");
    d.restoredSettings = { form: restored, colourPref: settled };
    if (settled !== "honey") {
      bad("the restored Settings tab writes a stale colour back", {
        form: restored,
        colourPref: settled,
      });
    }
    const kept = await newTabBackground(
      m,
      (v) => v.kind === "colour" && v.colour.includes("honey"),
    );
    d.afterRestart = kept;
    if (kept.kind !== "colour" || !kept.colour.includes("honey")) {
      bad("the new tab background is not kept after a restart", kept);
    }
    await openTab(m, "about:settings#appearance");
    const shown = await poll(
      () =>
        m.executeScript(`
          const on = [...document.querySelectorAll("#appearance .wp:not(.tn) .wp-tile")]
            .filter((t) => t.getAttribute("aria-checked") === "true")
            .map((t) => t.textContent.trim());
          return on.length ? on : null;
        `),
      (v: string[] | null) => !!v,
      15,
    );
    d.controlAfterRestart = shown;
    if (!shown?.includes("Plain colour") || !shown.includes("Honey")) {
      bad("Settings does not show the background that was kept", shown);
    }
  } finally {
    await quit(again);
  }
}

// Five pages, each visited once as an ordinary link click, with a title and
// no bookmark: what a new profile holds after a first afternoon.
const SITES = [
  ["https://news.example/today", "News of the day"],
  ["https://shop.example/cart", "My cart"],
  ["https://wiki.example/dune", "Dune, the book"],
  ["https://maps.example/route", "Route to work"],
  ["http://127.0.0.1:8080/", "Local test page"],
];

const SEED_VISITED = `return (async () => {
  const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
  const now = Date.now();
  await PlacesUtils.history.insertMany(arguments[0].map(([url, title], i) => ({
    url, title,
    visits: [{ date: new Date(now - (i + 1) * 20 * 60000), transition: PlacesUtils.history.TRANSITIONS.LINK }],
  })));
  return true;
})();`;

const LINKS_SHOWN = `
  return { shown: !document.getElementById("frequent-block").hidden,
    names: [...document.querySelectorAll("#sites a .name")].map((e) => e.textContent) };
`;

/**
 * v0.9 RC2 test, defect G: "Recent links" was on and five pages were in the
 * history, yet no link showed. Firefox's cut-off for a top site is a page
 * visited seven times in thirty days, and a page visited a minute ago has no
 * frecency yet. Five hand-made pages, one real visit each, must all show.
 */
export async function checkNewTabLinks(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, {
    prefs: {
      "hune.onboarding.done": true,
      "hune.theme.mode": "day",
      "browser.shell.checkDefaultBrowser": false,
    },
  });
  const m = s.m;
  try {
    await m.setContext("chrome");
    await m.executeScript(SEED_VISITED, [SITES]);
    await closeOtherTabs(m);
    await openTab(m, "about:newtab");
    await m.setContext("content");
    const shown = await poll(
      async () => {
        await reload(m);
        return await m.executeScript(LINKS_SHOWN) as {
          shown: boolean;
          names: string[];
        };
      },
      (v: { shown: boolean; names: string[] }) => v?.shown,
      20,
    ).catch(() => null);
    const last = shown ??
      await m.executeScript(LINKS_SHOWN) as { shown: boolean; names: string[] };
    d.links = last;
    const want = SITES.map(([, title]) => title).sort();
    if (
      !last.shown ||
      JSON.stringify([...last.names].sort()) !== JSON.stringify(want)
    ) {
      f.push(finding(
        "newtab-links",
        "five pages visited once each do not all show under the search field",
        JSON.stringify({ want, got: last }),
        "visible bug",
        "hune/chrome/pages/newtab.js",
      ));
    }
  } finally {
    await quit(s);
  }
}
