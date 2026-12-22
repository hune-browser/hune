// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts (#267): the sidebar's glow at the edge of the
// icons-only column. The glow was sized by the full sidebar's width, so in
// the narrow column it was still strong where the column ends, and the strip
// under the page card (the plain frame) began with a hard vertical edge.
//   glow-edge  icons only, a coloured space: the screen's pixels at the
//              window's foot a few px inside the column and a few px past
//              it, day and night, the sidebar on the left and on the right,
//              must be the same colour (the glow has faded out by then).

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
import { decodePng } from "./visual-diff.ts";

type M = Session["m"];
type Px = number[];

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

export interface GlowRead {
  win: { w: number; h: number };
  dpr: number;
  sidebar: { l: number; t: number; r: number; b: number };
  card: { l: number; t: number; r: number; b: number };
  expanded: boolean;
}

const READ = `
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  return { win: { w: innerWidth, h: innerHeight }, dpr: devicePixelRatio,
    sidebar: r(document.getElementById("sidebar-container")),
    card: r(document.getElementById("tabbrowser-tabbox")),
    expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded") };`;

/** The most the two sides of the column's edge may differ, summed over R, G, B. */
export const EDGE_TOLERANCE = 6;

/** Distance from the column's edge of the two pixels, in CSS px. */
export const EDGE_DISTANCE = 3;

/** Where to read: one pixel inside the column's edge, one past it, in CSS px. */
export function edgePoints(
  x: GlowRead,
): { inside: number[]; outside: number[] } {
  const right = x.sidebar.l + x.sidebar.r > x.win.w;
  const edge = right ? x.sidebar.l : x.sidebar.r;
  const sign = right ? -1 : 1;
  const below = Math.max(x.card.b, x.sidebar.t);
  const y = Math.min(x.win.h - 2, Math.round((below + x.win.h) / 2));
  return {
    inside: [edge - sign * EDGE_DISTANCE, y],
    outside: [edge + sign * EDGE_DISTANCE, y],
  };
}

/** What is wrong with the pixels on both sides of the column's edge. */
export function glowEdgeFault(inside: Px, outside: Px): string | null {
  const gap = Math.abs(inside[0] - outside[0]) +
    Math.abs(inside[1] - outside[1]) + Math.abs(inside[2] - outside[2]);
  return gap > EDGE_TOLERANCE
    ? `the glow stops dead at the column's edge: ${inside} inside, ${outside} past it`
    : null;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `glow-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* evidence, not the check */ }
}

export async function checkGlowEdge(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const passes: [string, Record<string, string | boolean>][] = [
    ["day", { "hune.theme.mode": "day" }],
    ["night", { "hune.theme.mode": "night" }],
    ["day-right", {
      "hune.theme.mode": "day",
      "sidebar.position_start": false,
    }],
    [
      "night-right",
      { "hune.theme.mode": "night", "sidebar.position_start": false },
    ],
  ];
  for (const [pass, prefs] of passes) {
    const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
    try {
      const m = s.m;
      await m.setContext("chrome");
      await sleep(3000);
      await m.executeScript(
        `gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<body style='background:%23fff;margin:0'>page</body>"), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         const st = SidebarController.getUIState();
         const done = st.launcherExpanded ? SidebarController.updateUIState({ ...st, launcherExpanded: false }) : Promise.resolve();
         return done.then(() => {
           const root = document.documentElement;
           root.setAttribute("hune-space-tinted", "");
           root.style.setProperty("--hune-space", "rgb(20, 200, 90)");
           return true;
         });`,
        [],
      );
      await sleep(1800);
      const x = await m.executeScript(READ, []) as GlowRead;
      const img = await decodePng(await m.takeScreenshot({ full: false }));
      const at = ([px, py]: number[]): Px => {
        const i =
          (Math.floor(py * x.dpr) * img.width + Math.floor(px * x.dpr)) *
          4;
        return [img.data[i], img.data[i + 1], img.data[i + 2]];
      };
      const pts = edgePoints(x);
      const inside = at(pts.inside);
      const outside = at(pts.outside);
      await shot(m, pass);
      d[pass] = { x, pts, inside, outside };
      const fault = x.expanded
        ? "the sidebar is not icons only"
        : glowEdgeFault(inside, outside);
      if (fault) {
        f.push(
          finding(
            "glow-edge",
            `${pass}: ${fault}`,
            JSON.stringify(d[pass]).slice(0, 4000),
            "visible bug",
            "hune/chrome/theme/sidebar.css",
          ),
        );
      }
    } finally {
      await quit(s);
    }
  }
}
