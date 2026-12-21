// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts (#267, v1.0.3): the strip under the page card and
// the card's bottom corner next to the sidebar. Thomas saw, in compact mode
// with the sidebar icons only, a dark wedge behind the card's rounded corner
// and a dark band under the page, that the non-compact layout does not have.
//   corner-strip  Not a detector of Thomas's black: the CI compositor never showed
//                 it. The pixel part is a guard (no dark pixel outside the
//                 card), the style part asserts the defensive paint of
//                 compact.css. The real screen (CopyFromScreen, the compositor's output,
//                 not drawWindow) read around the card's bottom-left corner
//                 and along its foot, in the icons-only layout and then in
//                 compact "full" and "left", with and without the peek, on a
//                 white page and on Hune's settings, one tab and three,
//                 window normal and maximised, day and night, 100, 175 and 200 %.
//                 No pixel outside the card may be near black or darker than
//                 the frame by more than its own soft shadow can make it.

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
  mica: boolean;
  spaceTheme: string | null;
  rootBg: string;
  browserBg: string;
}

const READ = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  return { win: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
    screen: { x: window.mozInnerScreenX, y: window.mozInnerScreenY },
    card: r(document.getElementById("tabbrowser-tabbox")),
    sidebar: r(document.getElementById("sidebar-container")),
    frame: getComputedStyle(document.body).backgroundColor,
    sizemode: document.documentElement.getAttribute("sizemode"),
    mica: matchMedia("(-moz-windows-mica)").matches,
    spaceTheme: document.documentElement.getAttribute("hune-space-theme"),
    rootBg: getComputedStyle(document.documentElement).backgroundColor,
    browserBg: getComputedStyle(document.getElementById("browser")).backgroundColor };`;

/** Offsets from the card's bottom-left corner (CSS px), read on screen. */
export const DX = [-40, -20, -10, -4, 0, 3, 8, 20, 120, 400];
export const DY = [1, 3, 5, 7];
/** The wedge behind the rounded corner: inside the card's box, outside its arc. */
export const WEDGE = [[1, -1], [2, -2], [3, -3]];

export function cornerPoints(x: CornerRead): number[][] {
  const out: number[][] = [];
  for (const dy of DY) {
    for (const dx of DX) out.push([x.card.l + dx, x.card.b + dy]);
  }
  for (const [dx, dy] of WEDGE) out.push([x.card.l + dx, x.card.b + dy]);
  // the window's foot and its left edge, whatever the card does
  for (const px of [1, 4, 20, 200]) out.push([px, x.win.h - 1]);
  for (const py of [20, 200, x.win.h - 30]) out.push([1, py]);
  return out;
}

export function parseRgb(css: string): Px {
  const m = /rgba?\(([^)]+)\)/.exec(css);
  return m ? m[1].split(",").slice(0, 3).map(Number) : [0, 0, 0];
}

/** Darker than this share of the frame's channel is darker than any shadow. */
export const SHADOW_FLOOR = 0.7;
/** The sum of channels under which a pixel is black, whatever the frame. */
export const NEAR_BLACK = 24;

/**
 * Pixels outside the card (under it, left of it, behind its rounded corner)
 * that are darker than the frame colour by more than its own soft shadow
 * can make them, or near black.
 */
export function cornerFaults(px: Px[], frame: Px): string[] {
  const out: string[] = [];
  const n = DX.length * DY.length;
  const label = (i: number) =>
    i < n
      ? `dx=${DX[i % DX.length]} dy=${DY[Math.floor(i / DX.length)]}`
      : i < n + WEDGE.length
      ? `wedge ${WEDGE[i - n]}`
      : `edge point ${i - n - WEDGE.length}`;
  px.forEach((p, i) => {
    const dark = p.some((c, k) => c < frame[k] * SHADOW_FLOOR - 1) &&
      p[0] + p[1] + p[2] < frame[0] + frame[1] + frame[2];
    const black = p[0] + p[1] + p[2] < NEAR_BLACK &&
      frame[0] + frame[1] + frame[2] >= NEAR_BLACK;
    if (dark || black) out.push(`${label(i)}: ${p} on frame ${frame}`);
  });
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
  // a temp screenshot that stays is harmless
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
  const scales = (Deno.env.get("HUNE_QA_CORNER_SCALES") ?? "1,1.75,2").split(
    ",",
  );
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
              const rec: Record<string, unknown> = {};
              for (const [state, script] of STATES) {
                await run(m, script + " return true;");
                await sleep(1400);
                const x = await run<CornerRead>(m, READ);
                const px = await readScreen(x);
                await shot(
                  m,
                  `${key.replaceAll(" ", "_")}-${state.replace("+", "_")}`,
                );
                const faults = cornerFaults(px, parseRgb(x.frame));
                // #267: compact + icons only, #browser paints the frame
                // itself (compact.css), not only the body behind it.
                if (
                  state !== "layout" && x.spaceTheme !== "on" &&
                  x.browserBg !== x.frame
                ) {
                  faults.push(
                    `#browser paints ${x.browserBg}, the frame is ${x.frame}`,
                  );
                }
                rec[state] = {
                  x,
                  px,
                  faults,
                };
                if (faults.length) {
                  bad(
                    `${key}, compact ${state}: ${
                      faults.slice(0, 6).join("; ")
                    }`,
                    { x, px },
                  );
                }
              }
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
