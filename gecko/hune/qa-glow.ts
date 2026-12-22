// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts (#267): the sidebar's glow at the edge of the
// icons-only column. The glow was sized by the full sidebar's width, so in
// the narrow column it was still strong where the column ends, and the strip
// under the page card (the plain frame) began with a hard vertical edge.
//   glow-edge  icons only, a coloured space: the glow alone (the screen
//              with it less the screen with the space's glow off, so the
//              page card's shadow in the strip under the card cancels out)
//              at the window's foot a few px inside the column and a few px
//              past it, day and night, the sidebar on the left and on the
//              right, must be the same (the glow has faded out by then),
//              and the column's outer corner at that height must not be the
//              column's colour (the glow is there).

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

/** Distance from the window's side of the pixel where the glow is strongest, in CSS px. */
export const CORNER_DISTANCE = 4;

/**
 * Where to read, in CSS px, at the same height in the strip under the card:
 * one pixel inside the column's edge, one past it, and one in the column's
 * outer corner, where the glow starts.
 */
export function edgePoints(
  x: GlowRead,
): { inside: number[]; outside: number[]; corner: number[] } {
  const right = x.sidebar.l + x.sidebar.r > x.win.w;
  const edge = right ? x.sidebar.l : x.sidebar.r;
  const side = right ? x.sidebar.r : x.sidebar.l;
  const sign = right ? -1 : 1;
  const below = Math.max(x.card.b, x.sidebar.t);
  const y = Math.min(x.win.h - 2, Math.round((below + x.win.h) / 2));
  return {
    inside: [edge - sign * EDGE_DISTANCE, y],
    outside: [edge + sign * EDGE_DISTANCE, y],
    corner: [side + sign * CORNER_DISTANCE, y],
  };
}

function gap(a: Px, b: Px): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

/**
 * The glow alone at a pixel: the same screen with the glow and with the
 * space's glow switched off (hune-space-noglow, its tint kept), channel by
 * channel. The page card's shadow, which reaches into the strip under the
 * card past the column's edge, is in both and cancels out.
 */
export function glowOnly(on: Px, off: Px): Px {
  return [
    Math.abs(on[0] - off[0]),
    Math.abs(on[1] - off[1]),
    Math.abs(on[2] - off[2]),
  ];
}

/** What is wrong with the glow on both sides of the column's edge. */
export function glowEdgeFault(inside: Px, outside: Px): string | null {
  return gap(inside, outside) > EDGE_TOLERANCE
    ? `the glow stops dead at the column's edge: ${inside} of glow inside, ${outside} past it`
    : null;
}

/**
 * The least the column's corner must differ from the column at its edge,
 * summed over R, G, B, for a glow to be there. Measured on 2026-12-22,
 * headless, a green space: 40 to 83 with the glow, 3 to 6 without.
 */
export const GLOW_MIN = 20;

/** The column's corner is the column's own colour: there is no glow to fade. */
export function glowMissingFault(corner: Px, inside: Px): string | null {
  return gap(corner, inside) >= GLOW_MIN
    ? null
    : `no glow in the column's corner: ${corner} there, ${inside} at the column's edge`;
}

async function shot(m: M, name: string): Promise<string | null> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `glow-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
    return null;
  } catch (e) {
    // Evidence, not the check: the reason goes into the report.
    return String(e);
  }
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
      const at = (
        img: Awaited<ReturnType<typeof decodePng>>,
        [px, py]: number[],
      ): Px => {
        const i =
          (Math.floor(py * x.dpr) * img.width + Math.floor(px * x.dpr)) *
          4;
        return [img.data[i], img.data[i + 1], img.data[i + 2]];
      };
      const pts = edgePoints(x);
      const inside = at(img, pts.inside);
      const outside = at(img, pts.outside);
      const corner = at(img, pts.corner);
      const shotError = await shot(m, pass);
      // The same screen without the glow: what differs is the glow alone.
      await m.executeScript(
        `document.documentElement.setAttribute("hune-space-noglow", ""); return true;`,
        [],
      );
      await sleep(800);
      const off = await decodePng(await m.takeScreenshot({ full: false }));
      await m.executeScript(
        `document.documentElement.removeAttribute("hune-space-noglow"); return true;`,
        [],
      );
      const glowInside = glowOnly(inside, at(off, pts.inside));
      const glowOutside = glowOnly(outside, at(off, pts.outside));
      d[pass] = {
        x,
        pts,
        inside,
        outside,
        corner,
        glowInside,
        glowOutside,
        shotError,
      };
      const faults = x.expanded
        // The setup did not collapse the sidebar: nothing was measured.
        ? ["harness: the sidebar did not collapse to icons only"]
        : [
          glowEdgeFault(glowInside, glowOutside),
          glowMissingFault(corner, inside),
        ]
          .filter((v): v is string => !!v);
      for (const fault of faults) {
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
