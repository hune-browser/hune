// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts (#267, v1.0.3): the strip under the page card and
// the card's bottom corner next to the sidebar. Thomas saw, in compact mode
// with the sidebar icons only, a dark wedge behind the card's rounded corner
// and a dark band under the page, that the non-compact layout does not have.
//   corner-strip  the real screen (CopyFromScreen, the compositor's output,
//                 not drawWindow) read around the card's bottom-left corner
//                 and along its foot, in the icons-only layout and then in
//                 compact "full" and "left", with and without the peek, on a
//                 white page and on Hune's settings, one tab and three,
//                 window normal and maximised, day and night, 100 and 175 %.
//                 Each compact state must read as the layout does at the
//                 same offsets from the card's corner.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { realPointer } from "./qa-sidebar.ts";
import { activate, screenPng } from "./qa-rc14.ts";
import { decodePng } from "./visual-diff.ts";

type M = Session["m"];
type Px = number[];

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

export interface CornerRead {
  win: { w: number; h: number };
  dpr: number;
  screen: { x: number; y: number };
  card: { l: number; t: number; r: number; b: number };
  sidebar: { l: number; t: number; r: number; b: number };
  frame: string;
  sizemode: string | null;
}

const READ = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  return { win: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
    screen: { x: window.mozInnerScreenX, y: window.mozInnerScreenY },
    card: r(document.getElementById("tabbrowser-tabbox")),
    sidebar: r(document.getElementById("sidebar-container")),
    frame: getComputedStyle(document.body).backgroundColor,
    sizemode: document.documentElement.getAttribute("sizemode") };`;

/** Offsets from the card's bottom-left corner (CSS px), read on screen. */
export const DX = [-40, -20, -10, -4, 0, 3, 8, 20, 120, 400];
export const DY = [-12, -4, 1, 3, 5, 7];

export function cornerPoints(x: CornerRead): number[][] {
  const out: number[][] = [];
  for (const dy of DY) {
    for (const dx of DX) out.push([x.card.l + dx, x.card.b + dy]);
  }
  // the window's foot and its left edge, whatever the card does
  for (const px of [1, 4, 20, 200]) out.push([px, x.win.h - 1]);
  for (const py of [20, 200, x.win.h - 30]) out.push([1, py]);
  return out;
}

export function apart(a: Px, b: Px): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

/** The most a compact state may differ from the layout at the same offsets. */
export const CORNER_TOLERANCE = 40;

/**
 * What differs between the layout's pixels and a compact state's, point by
 * point (`base`, `now` from cornerPoints of each, the same offsets).
 */
export function cornerFaults(
  base: Px[],
  now: Px[],
  tol = CORNER_TOLERANCE,
): string[] {
  const out: string[] = [];
  const n = DX.length * DY.length;
  for (let i = 0; i < Math.min(base.length, now.length); i++) {
    if (apart(base[i], now[i]) <= tol) continue;
    const label = i < n
      ? `corner dx=${DX[i % DX.length]} dy=${DY[Math.floor(i / DX.length)]}`
      : `edge point ${i - n}`;
    out.push(`${label}: layout ${base[i]} compact ${now[i]}`);
  }
  return out;
}

async function readScreen(x: CornerRead): Promise<Px[]> {
  const sx = Math.floor(x.screen.x * x.dpr);
  const sy = Math.floor(x.screen.y * x.dpr);
  const file = await screenPng(
    sx,
    sy,
    Math.ceil(x.win.w * x.dpr),
    Math.ceil(x.win.h * x.dpr),
  );
  const img = await decodePng(await Deno.readFile(file));
  const pts = cornerPoints(x).map(([px, py]) => {
    const cx = Math.min(img.width - 1, Math.max(0, Math.floor(px * x.dpr)));
    const cy = Math.min(img.height - 1, Math.max(0, Math.floor(py * x.dpr)));
    const i = (cy * img.width + cx) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  });
  await Deno.remove(file).catch(() => {});
  return pts;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `corner-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* evidence, not the check */ }
}

const PAGES: [string, string][] = [
  [
    "white",
    "data:text/html,<body style='background:%23fff;margin:0;font:16px sans-serif'>white page</body>",
  ],
  ["settings", "about:settings"],
];

const STATES: [string, string][] = [
  [
    "layout",
    `Services.prefs.setBoolPref("hune.compact.enabled", false); document.documentElement.removeAttribute("hune-sidebar-peek");`,
  ],
  [
    "full",
    `Services.prefs.setStringPref("hune.compact.mode", "full"); Services.prefs.setBoolPref("hune.compact.enabled", true); document.documentElement.removeAttribute("hune-sidebar-peek");`,
  ],
  [
    "full+peek",
    `document.documentElement.setAttribute("hune-sidebar-peek", "");`,
  ],
  [
    "left",
    `document.documentElement.removeAttribute("hune-sidebar-peek"); Services.prefs.setStringPref("hune.compact.mode", "left");`,
  ],
  [
    "left+peek",
    `document.documentElement.setAttribute("hune-sidebar-peek", "");`,
  ],
];

export async function checkCornerStrip(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const why = realPointer();
  if (why) {
    d.skipped = why;
    return;
  }
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "corner-strip",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "hune/chrome/theme/compact.css",
      ),
    );
  const scales = (Deno.env.get("HUNE_QA_CORNER_SCALES") ?? "1,1.75").split(",");
  for (const theme of ["day", "night"]) {
    for (const sc of scales) {
      for (const maximised of [false, true]) {
        const tag = `${theme}-${sc}-${maximised ? "max" : "win"}`;
        const s = await start(bin, {
          headed: true,
          prefs: {
            ...QUIET,
            "hune.theme.mode": theme,
            "layout.css.devPixelsPerPx": sc,
          },
        });
        try {
          const m = s.m;
          await m.setContext("chrome");
          await sleep(3000);
          await activate();
          // The runner's screen is small: a normal window is put inside it.
          await run(
            m,
            maximised
              ? `window.maximize(); return true;`
              : `window.moveTo(24, 24); window.resizeTo(Math.min(900, screen.availWidth - 80), Math.min(600, screen.availHeight - 80)); return true;`,
          );
          await sleep(1200);
          await run(
            m,
            `return (async () => { const st = SidebarController.getUIState();
              if (st.launcherExpanded) await SidebarController.updateUIState({ ...st, launcherExpanded: false });
              return true; })();`,
          );
          for (const [pageName, url] of PAGES) {
            for (const tabs of [1, 3]) {
              await run(
                m,
                `while (gBrowser.tabs.length > 1) gBrowser.removeTab(gBrowser.tabs[gBrowser.tabs.length - 1]);
                 for (let i = 1; i < ${tabs}; i++) gBrowser.addTab("about:blank", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
                 gBrowser.selectedTab = gBrowser.tabs[0];
                 gBrowser.selectedBrowser.loadURI(Services.io.newURI(${
                  JSON.stringify(url)
                }), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); return true;`,
              );
              await sleep(2500);
              const key = `${tag} ${pageName} ${tabs}t`;
              let base: Px[] = [];
              const rec: Record<string, unknown> = {};
              for (const [state, script] of STATES) {
                await run(m, script + " return true;");
                await sleep(1400);
                const x = await run<CornerRead>(m, READ);
                const px = await readScreen(x);
                if (state === "layout") base = px;
                await shot(
                  m,
                  `${key.replaceAll(" ", "_")}-${state.replace("+", "_")}`,
                );
                const faults = state === "layout" ? [] : cornerFaults(base, px);
                rec[state] = {
                  x,
                  px: state === "layout" ? undefined : px,
                  faults,
                };
                if (faults.length) {
                  bad(
                    `${key}, compact ${state}: ${
                      faults.slice(0, 6).join("; ")
                    }`,
                    { x, base, px },
                  );
                }
              }
              rec.layoutPx = base;
              d[key] = rec;
              await run(
                m,
                `Services.prefs.setBoolPref("hune.compact.enabled", false); document.documentElement.removeAttribute("hune-sidebar-peek"); return true;`,
              );
              await sleep(800);
            }
          }
        } finally {
          await quit(s);
        }
      }
    }
  }
}
