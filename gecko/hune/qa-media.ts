// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the pictures of the README and the site.
//   docs-media  runs only with --only docs-media (not in the default list).
//               Starts the real browser, day and night, on a few pages of
//               its own (a local server, no network), and saves
//                 shots/docs-media/<scene>-<theme>.png   full-size stills
//                 shots/docs-media/<scene>-<theme>-NNN.jpg  frames of a motion
//                 qa-docs-media.json   each frame's time, so a GIF keeps the
//                                      real pace of the motion
//               Scenes: hero, folders (fold, unfold), spaces (to Work and
//               back), compact (on, off), theme (day to night, day only),
//               burst (a screenshot loop, to know the frame rate).
//               Frames are drawn by the window itself (drawWindow) at half
//               size; a still taken the usual way (takeScreenshot) ends each
//               scene, to tell whether the page's pixels are in the frames.
//               Nothing here judges the browser: it never fails a run.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

type M = Session["m"];

export const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "ui.key.menuAccessKeyFocuses": false,
};

export const DIR = path.join(OUT, "shots", "docs-media");

const PALETTE = ["#d9733b", "#6d7f4a", "#4a6a99", "#b45a72", "#8a6a3c"];

const CSS = `
:root{color-scheme:light dark;--bg:#fbf6ee;--ink:#2b2118;--mu:#7a6a58;--card:#f3e7d6;--ln:#e8d9c4;--ac:#d9733b}
@media(prefers-color-scheme:dark){:root{--bg:#0e0c11;--ink:#f3eadf;--mu:#b3a69a;--card:#1a1720;--ln:#2a2530;--ac:#a99be6}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:64px 28px}h1{font-size:38px;line-height:1.15;margin:0 0 8px;font-weight:600}
.k{color:var(--ac);font:500 13px/1 ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;margin:0 0 18px}
p{color:var(--mu);margin:0 0 18px}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:28px}
.c{background:var(--card);border:1px solid var(--ln);border-radius:16px;padding:18px}.c b{display:block;color:var(--ink)}
table{width:100%;border-collapse:collapse}td,th{padding:10px 0;border-bottom:1px solid var(--ln);text-align:left}th{color:var(--mu);font-weight:500}
`;

/** Five pages with their own title and icon, written for this check. */
const PAGES: Array<
  { path: string; title: string; kicker: string; h: string; body: string }
> = [
  {
    path: "/field-notes",
    title: "Field notes",
    kicker: "Journal, day 12",
    h: "Wind moves a dune a hand's width a day",
    body:
      `<p>The ridge held its line all morning. By the afternoon the crest had slid toward the east, and the shadow on the lee side was a shade deeper.</p><p>Nothing here is hurried. The sand only follows the air.</p><div class="g"><div class="c"><b>Dawn</b>Cold, still</div><div class="c"><b>Noon</b>Bright, dry</div><div class="c"><b>Dusk</b>Wind from the west</div></div>`,
  },
  {
    path: "/tide-table",
    title: "Tide table",
    kicker: "Harbour",
    h: "Tide times this week",
    body:
      `<table><tr><th>Day</th><th>High</th><th>Low</th></tr><tr><td>Mon</td><td>06:12</td><td>12:31</td></tr><tr><td>Tue</td><td>06:58</td><td>13:17</td></tr><tr><td>Wed</td><td>07:44</td><td>14:03</td></tr><tr><td>Thu</td><td>08:29</td><td>14:49</td></tr></table>`,
  },
  {
    path: "/recipes",
    title: "Recipes",
    kicker: "Kitchen",
    h: "Three things to cook on a slow evening",
    body:
      `<div class="g"><div class="c"><b>Lentil soup</b>40 min</div><div class="c"><b>Flatbread</b>25 min</div><div class="c"><b>Roast squash</b>50 min</div></div><p style="margin-top:28px">Each one fits in a single pan and keeps for two days.</p>`,
  },
  {
    path: "/reading-list",
    title: "Reading list",
    kicker: "To read",
    h: "Ten pages saved for the weekend",
    body:
      `<table><tr><td>How wind shapes a desert</td><td>8 min</td></tr><tr><td>A short history of the sextant</td><td>12 min</td></tr><tr><td>Why bread goes stale</td><td>5 min</td></tr><tr><td>The quiet craft of map-making</td><td>9 min</td></tr></table>`,
  },
  {
    path: "/trail-map",
    title: "Trail map",
    kicker: "Route",
    h: "Ridge loop, 14 km",
    body:
      `<svg viewBox="0 0 600 220" width="100%" role="img" aria-label="A winding trail"><path d="M10 190 C120 40 220 210 320 110 S520 30 590 80" fill="none" stroke="var(--ac)" stroke-width="5" stroke-linecap="round"/><circle cx="10" cy="190" r="9" fill="var(--ink)"/><circle cx="590" cy="80" r="9" fill="var(--ink)"/></svg><p>Start at the lower gate, finish at the old well.</p>`,
  },
];

export function handler(): Deno.ServeHandler {
  return (req) => {
    const u = new URL(req.url);
    const icon = u.pathname.match(/^\/icon-(\d)\.svg$/);
    if (icon) {
      const c = PALETTE[Number(icon[1]) % PALETTE.length];
      return new Response(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="${c}"/><circle cx="16" cy="16" r="6" fill="#fff" opacity=".9"/></svg>`,
        { headers: { "content-type": "image/svg+xml" } },
      );
    }
    const i = PAGES.findIndex((p) => p.path === u.pathname);
    const p = PAGES[i < 0 ? 0 : i];
    return new Response(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${p.title}</title><link rel="icon" href="/icon-${
        i < 0 ? 0 : i
      }.svg"><style>${CSS}</style><main><p class="k">${p.kicker}</p><h1>${p.h}</h1>${p.body}</main>`,
      { headers: { "content-type": "text/html; charset=utf-8" } },
    );
  };
}

export function serve(): Deno.HttpServer {
  return Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    handler(),
  );
}

/**
 * The demo pages on http://localhost, port 80 when it can be had (so the
 * address reads localhost/field-notes, with no port and no "Not Secure":
 * localhost counts as secure). On the runner IIS (http.sys) may hold port
 * 80: it is stopped once, then 8080 and 8181 are the fallbacks. The stills
 * (docs-matrix) and the loops (docs-video) use the same.
 */
export async function demoServer(
  d: Record<string, unknown>,
): Promise<{ server: Deno.HttpServer; base: string }> {
  const bind = (port: number) =>
    Deno.serve({ hostname: "127.0.0.1", port, onListen() {} }, handler());
  const tries: string[] = [];
  for (const port of [80, 80, 8080, 8181]) {
    try {
      const server = bind(port);
      d.demoBase = port === 80
        ? "http://localhost"
        : `http://localhost:${port}`;
      d.demoTries = tries;
      return { server, base: d.demoBase as string };
    } catch (e) {
      tries.push(`${port}: ${e instanceof Error ? e.message : e}`);
      if (port === 80 && tries.length === 1 && Deno.build.os === "windows") {
        const ns = await new Deno.Command("netstat", {
          args: ["-ano", "-p", "tcp"],
          stdout: "piped",
          stderr: "null",
        }).output().catch(() => null);
        d.port80 = ns
          ? new TextDecoder().decode(ns.stdout).split(/\r?\n/)
            .filter((l) => /:80\s/.test(l)).join(" | ").slice(0, 600)
          : "";
        for (const svc of ["W3SVC", "WAS"]) {
          await new Deno.Command("net", {
            args: ["stop", svc, "/y"],
            stdout: "null",
            stderr: "null",
          }).output().catch(() => {});
        }
      }
    }
  }
  const server = serve();
  d.demoTries = tries;
  d.demoBase = `http://localhost:${(server.addr as Deno.NetAddr).port}`;
  return { server, base: d.demoBase as string };
}

/** The three spaces of the stills and the loops, with their tabs. */
export const DEMO_SPACES = ["Personal", "Work", "Studies"];
export const DEMO_TABS = [
  ["/field-notes", "/reading-list", "/trail-map"],
  ["/trail-map", "/tide-table"],
  ["/field-notes", "/reading-list", "/recipes"],
];

/** Opens `arguments[0]` (paths on `arguments[1]`) as the space's only tabs. */
export const TABS_SETUP = `return (async () => {
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  const made = arguments[0].map((p) => gBrowser.addTrustedTab(arguments[1] + p));
  gBrowser.selectedTab = made[0];
  const ws = window.workspacesFuncs.getSelectedWorkspaceID(); gBrowser.removeTabs(gBrowser.tabs.filter((t) => !made.includes(t) && !t.pinned && t.getAttribute("floorpWorkspaceId") === ws));
  await wait(2500);
  return gBrowser.tabs.length;
})();`;

/** Opens the space card ("Edit space") of the current space. */
export const OPEN_CARD = `return (async () => {
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
  await wait(700);
  let c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
  if (!c) {
    const menu = document.getElementById("hune-spaces-menu");
    const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
    document.querySelector("#hune-spaces .hune-spaces-name")?.click();
    await Promise.race([shown, wait(3000)]);
    document.getElementById("hune-spaces-edit")?.doCommand();
    menu.hidePopup();
    await wait(700);
  }
  return true;
})();`;

export async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function still(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(DIR, { recursive: true });
    await Deno.writeFile(
      path.join(DIR, `${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a picture is evidence, not a check */ }
}

interface Frame {
  t: number;
  file: string;
}

/** The tabs: one loose and selected, a folder of two, one loose after it. */
const SETUP = `
  const [base] = arguments;
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work"]) }));
    await wait(3000);
    const keep = gBrowser.selectedTab;
    const add = (p) => gBrowser.addTrustedTab(base + p);
    const a = add("/field-notes"), b = add("/reading-list"), c = add("/recipes"), d = add("/trail-map"), e = add("/tide-table");
    gBrowser.removeTab(keep);
    await wait(2500);
    const g = gBrowser.addTabGroup([b, c], { label: "Reading", insertBefore: b });
    Services.prefs.setStringPref("hune.tabs.folders", JSON.stringify({ [g.id]: { color: "#6d7f4a", icon: "star" } }));
    g.collapsed = false;
    gBrowser.selectedTab = a;
    await wait(1500);
    window.__media = { g, a };
    return { w: window.innerWidth, h: window.innerHeight, tabs: gBrowser.tabs.length };
  })();`;

/**
 * Screenshots in a loop, as the usual way gives them (about 13 a second):
 * `steps` fire at their time (ms from the start) between two frames.
 */
async function motion(
  m: M,
  scene: string,
  ms: number,
  steps: Array<[number, () => Promise<void>]>,
  d: Record<string, unknown>,
): Promise<void> {
  Deno.mkdirSync(DIR, { recursive: true });
  const frames: Frame[] = [];
  const todo = [...steps];
  const t0 = Date.now();
  for (let i = 0; Date.now() - t0 < ms; i++) {
    while (todo.length && Date.now() - t0 >= todo[0][0]) {
      await todo.shift()![1]();
    }
    const t = Date.now() - t0;
    const file = `${scene}-${String(i).padStart(3, "0")}.png`;
    Deno.writeFileSync(
      path.join(DIR, file),
      await m.takeScreenshot({ full: false }),
    );
    frames.push({ t, file });
  }
  d[scene] = { frames };
}

export async function checkDocsMedia(
  _bin: string,
  _d: Record<string, unknown>,
  _f: Finding[],
): Promise<void> {
  const bin = _bin;
  const d = _d;
  const server = serve();
  const base = `http://127.0.0.1:${(server.addr as Deno.NetAddr).port}`;
  const dots = (i: number) =>
    `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[${i}].click(); return true;`;
  const g = (code: string) => () => chrome(m0(), code).then(() => {});
  let cur: M | null = null;
  const m0 = () => cur!;
  try {
    for (const theme of ["day", "night"]) {
      const s = await start(bin, {
        prefs: {
          ...QUIET,
          "hune.theme.mode": theme,
          "intl.locale.requested": "en-US",
        },
      });
      const { m } = s;
      cur = m;
      try {
        await sleep(3000);
        d[`setup-${theme}`] = await chrome(m, SETUP, [base]);
        await still(m, `hero-${theme}`);

        await motion(m, `folders-${theme}`, 4200, [
          [400, g(`window.__media.g.collapsed = true; return true;`)],
          [2200, g(`window.__media.g.collapsed = false; return true;`)],
        ], d);

        await motion(m, `spaces-${theme}`, 5000, [
          [400, g(dots(1))],
          [2600, g(dots(0))],
        ], d);

        await motion(m, `compact-${theme}`, 4600, [
          [
            400,
            g(
              `Services.prefs.setStringPref("hune.compact.mode", "full"); Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
            ),
          ],
          [
            2500,
            g(
              `Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
            ),
          ],
        ], d);

        await motion(m, `icons-${theme}`, 4200, [
          [
            400,
            g(
              `return (async () => { const st = SidebarController.getUIState(); await SidebarController.updateUIState({ ...st, launcherExpanded: false }); return true; })();`,
            ),
          ],
          [
            2400,
            g(
              `return (async () => { const st = SidebarController.getUIState(); await SidebarController.updateUIState({ ...st, launcherExpanded: true }); return true; })();`,
            ),
          ],
        ], d);

        if (theme === "day") {
          await motion(m, "theme-day", 3600, [
            [
              400,
              g(
                `Services.prefs.setStringPref("hune.theme.mode", "night"); return true;`,
              ),
            ],
          ], d);
        }
      } finally {
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}

// ---------------------------------------------------------------- matrix

interface Hot {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  to: string;
}

/** Rectangles, in CSS px of the window, of what a click on the site goes through. */
const RECTS = `
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width < 2 ? null : { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const tabs = gBrowser.tabs.filter((t) => !t.hidden && !t.closing).map((t) => ({ r: R(t), x: R(t.querySelector(".tab-close-button")), sel: t.selected }));
  return {
    w: window.innerWidth, h: window.innerHeight, tabs,
    newTab: R(document.getElementById("vertical-tabs-newtab-button")),
    dots: [...document.querySelectorAll("#hune-spaces .hune-spaces-dot")].map(R),
    toggle: R(document.getElementById("sidebar-button")),
    colours: Object.fromEntries([...document.querySelectorAll("#hune-space-card .hsc-colors .hsc-color[data-key]")].map((b) => [b.dataset.key, R(b)])),
  };`;

type Rects = {
  w: number;
  h: number;
  tabs: Array<{ r: Hot | null; x: Hot | null; sel: boolean }>;
  newTab: Hot | null;
  dots: Array<Hot | null>;
  toggle: Hot | null;
  colours: Record<string, Hot | null>;
};

const COLOURS: Array<[string, string]> = [
  ["dusk", "Orange"],
  ["rose", "Rose"],
  ["sage", "Sage"],
  ["sky", "Blue"],
  ["violet", "Violet"],
];

/**
 * docs-matrix (only with --only docs-matrix): a matrix of real states of the
 * window, day and night, as stills with the rectangles of what is clickable,
 * for the site's feature stages: tabs (each of three selected, one closed, one
 * new), spaces (each of three), the sidebar (full, icons only, compact) and
 * five space colours. Pages are served on localhost (demoServer), as for the
 * loops of docs-video, so the address is the same in both.
 */
export async function checkDocsMatrix(
  bin: string,
  d: Record<string, unknown>,
  _f: Finding[],
): Promise<void> {
  const { server, base } = await demoServer(d);
  d.base = base;
  const matrix: Record<string, Record<string, unknown>> = {};
  d.matrix = matrix;
  try {
    for (const theme of ["day", "night"]) {
      const out: Record<string, unknown> = {};
      matrix[theme] = out;
      const s = await start(bin, {
        prefs: {
          ...QUIET,
          "hune.theme.mode": theme,
          "intl.locale.requested": "en-US",
          "dom.security.https_only_mode": false,
        },
      });
      const { m } = s;
      const snap = async (name: string) => {
        const rects = await chrome<Rects>(m, RECTS);
        Deno.mkdirSync(DIR, { recursive: true });
        const file = `m-${theme}-${name}.png`;
        Deno.writeFileSync(
          path.join(DIR, file),
          await m.takeScreenshot({ full: false }),
        );
        out[name] = { file, rects };
      };
      const setup = async (pages: string[]) => {
        await chrome(m, TABS_SETUP, [pages, base]);
        await sleep(1500);
      };
      const select = async (i: number) => {
        await chrome(
          m,
          `gBrowser.selectedTab = gBrowser.tabs.filter((t) => !t.hidden)[arguments[0]]; return true;`,
          [i],
        );
        await sleep(900);
      };
      try {
        await sleep(3000);
        await chrome(
          m,
          `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(arguments[0]) })); return true;`,
          [DEMO_SPACES],
        );
        await sleep(3500);
        const P = DEMO_TABS[0];
        // Tabs
        await setup(P);
        for (let i = 0; i < 3; i++) {
          await select(i);
          await snap(`tabs-${i}`);
        }
        await select(1);
        await chrome(
          m,
          `gBrowser.removeTab(gBrowser.selectedTab); return true;`,
        );
        await sleep(1200);
        await snap("tabs-closed");
        await setup(P);
        await chrome(
          m,
          `gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab"); return true;`,
        );
        await sleep(2000);
        await snap("tabs-new");
        // Sidebar
        await setup(P);
        await select(0);
        await snap("side-full");
        const lx = (on: boolean) =>
          `return (async () => { const st = SidebarController.getUIState(); await SidebarController.updateUIState({ ...st, launcherExpanded: ${on} }); return true; })();`;
        await chrome(m, lx(false));
        await sleep(1200);
        await snap("side-icons");
        await chrome(m, lx(true));
        await sleep(900);
        await chrome(
          m,
          `Services.prefs.setStringPref("hune.compact.mode", "full"); Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
        );
        await sleep(1500);
        await snap("side-compact");
        await chrome(
          m,
          `Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
        );
        await sleep(1200);
        // Colours: the real space card ("Edit space"), each colour picked
        await chrome(m, OPEN_CARD);
        await sleep(800);
        for (const [c] of COLOURS) {
          await chrome(
            m,
            `document.querySelector('#hune-space-card .hsc-colors .hsc-color[data-key="' + arguments[0] + '"]').click(); return true;`,
            [c],
          );
          await sleep(1600);
          await snap(`edit-${c}`);
        }
        await chrome(
          m,
          `document.querySelector("#hune-space-card .hsc-cancel")?.click(); return true;`,
        );
        await sleep(600);
        await chrome(
          m,
          `Services.prefs.clearUserPref("hune.spaces.looks"); return true;`,
        );
        await sleep(1000);
        // Spaces: tabs in each of the three
        const dots = (i: number) =>
          `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[${i}].click(); return true;`;
        const sets = DEMO_TABS;
        for (let i = 0; i < 3; i++) {
          await chrome(m, dots(i));
          await sleep(4500);
          await setup(sets[i]);
        }
        for (let i = 0; i < 3; i++) {
          await chrome(m, dots(i));
          await sleep(2200);
          await snap(`space-${i}`);
        }
      } finally {
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}
