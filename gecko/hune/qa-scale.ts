// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: issue #225, the interface on 2K and 4K screens.
//   interface-scale  a matrix of window sizes (HD, 2K, 3K, 4K; 16:9, 16:10,
//                  3:2, 21:9) and display scales (100 to 200 %, what Windows
//                  sets and what Settings > Appearance > Interface size
//                  adds on top), night and day. The scale is
//                  layout.css.devPixelsPerPx, the window is MOZ_HEADLESS_*
//                  device pixels. Per pass: the device pixel ratio is the
//                  scale; the sidebar, the address bar, the card's radius,
//                  the card's gap to the window's right and bottom edges
//                  keep their CSS size (so they keep the same apparent size
//                  on every screen at the same scale); the smallest type of
//                  the sidebar stays readable; the card's four edges sit on
//                  whole device pixels (no blurred or uneven edge at 125 or
//                  175 %). A real shot per pass, and a live pref change in
//                  an open window.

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

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const PREF = "layout.css.devPixelsPerPx";

export interface Config {
  name: string;
  w: number;
  h: number;
  scale: number;
}

/** Window in device pixels, display scale. The first is the baseline. */
export const MATRIX: Config[] = [
  { name: "hd-100", w: 1920, h: 1080, scale: 1 },
  { name: "hd-125", w: 1920, h: 1080, scale: 1.25 },
  { name: "hd-150", w: 1920, h: 1080, scale: 1.5 },
  { name: "2k-100", w: 2560, h: 1440, scale: 1 },
  { name: "2k-150", w: 2560, h: 1440, scale: 1.5 },
  { name: "16x10-175", w: 2880, h: 1800, scale: 1.75 },
  { name: "3x2-150", w: 2256, h: 1504, scale: 1.5 },
  { name: "3x2-200", w: 3000, h: 2000, scale: 2 },
  { name: "21x9-100", w: 3440, h: 1440, scale: 1 },
  { name: "4k-150", w: 3840, h: 2160, scale: 1.5 },
  { name: "4k-200", w: 3840, h: 2160, scale: 2 },
];

export interface Sizes {
  dpr: number;
  innerW: number;
  innerH: number;
  /** CSS px. */
  sidebar: number | null;
  urlbar: number | null;
  radius: number | null;
  gapRight: number | null;
  gapBottom: number | null;
  minType: number | null;
  /** Device px distance of the card's four edges to a whole pixel. */
  edgeOff: number | null;
}

const MEASURE = `
  const dpr = window.devicePixelRatio;
  const q = (s) => document.querySelector(s);
  const side = q("#sidebar-main") ?? q("#tabbrowser-tabs");
  const bar = q("#urlbar-background") ?? q("#urlbar");
  const card = q("#tabbrowser-tabbox");
  const cr = card?.getBoundingClientRect();
  const off = (v) => Math.abs(v * dpr - Math.round(v * dpr));
  const sizes = [...document.querySelectorAll("#tabbrowser-tabs .tab-label, #tabbrowser-tabs .tab-group-label")]
    .filter((e) => e.getBoundingClientRect().width > 0)
    .map((e) => parseFloat(getComputedStyle(e).fontSize));
  const r = card ? parseFloat(getComputedStyle(card).borderTopLeftRadius) : NaN;
  return {
    dpr,
    innerW: window.innerWidth,
    innerH: window.innerHeight,
    sidebar: side ? side.getBoundingClientRect().width : null,
    urlbar: bar ? bar.getBoundingClientRect().height : null,
    radius: Number.isFinite(r) ? r : null,
    gapRight: cr ? window.innerWidth - cr.right : null,
    gapBottom: cr ? window.innerHeight - cr.bottom : null,
    minType: sizes.length ? Math.min(...sizes) : null,
    edgeOff: cr ? Math.max(off(cr.left), off(cr.right), off(cr.top), off(cr.bottom)) : null,
  };
`;

async function measure(m: Session["m"]): Promise<Sizes> {
  return await m.executeScript(MEASURE) as Sizes;
}

const MIN_TYPE = 11;

/**
 * Faults of a pass. CSS sizes equal the baseline's (same apparent size at the
 * same scale on every screen), the ratio is the scale, edges on whole device
 * pixels, type readable.
 */
export function scaleFaults(cfg: Config, base: Sizes, got: Sizes): string[] {
  const out: string[] = [];
  if (Math.abs(got.dpr - cfg.scale) > 0.01) {
    out.push(`device pixel ratio ${got.dpr}, not ${cfg.scale}`);
  }
  const wantW = cfg.w / cfg.scale;
  if (Math.abs(got.innerW - wantW) > 2) {
    out.push(`window ${got.innerW} CSS px wide, expected ${wantW.toFixed(0)}`);
  }
  for (
    const k of ["sidebar", "urlbar", "radius", "gapRight", "gapBottom"] as const
  ) {
    const b = base[k];
    const g = got[k];
    if (b === null || g === null) {
      out.push(`${k} not found`);
      continue;
    }
    if (Math.abs(g - b) > 1) {
      out.push(`${k} ${g.toFixed(1)} CSS px, ${b.toFixed(1)} at the baseline`);
    }
  }
  if (got.minType !== null && got.minType < MIN_TYPE) {
    out.push(`smallest type ${got.minType} CSS px (under ${MIN_TYPE})`);
  }
  if (got.edgeOff !== null && got.edgeOff > 0.05) {
    out.push(
      `a card edge sits ${got.edgeOff.toFixed(2)} device px off the grid`,
    );
  }
  if (
    got.gapRight !== null && got.gapBottom !== null &&
    Math.abs(got.gapRight - got.gapBottom) > 1
  ) {
    out.push(`card gap ${got.gapRight} right, ${got.gapBottom} bottom`);
  }
  return out;
}

async function shot(m: Session["m"], name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `scale-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

export async function checkInterfaceScale(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding("interface-scale", what, JSON.stringify(got), "visible bug"),
    );
  for (const theme of ["night", "day"]) {
    let base: Sizes | null = null;
    for (const cfg of MATRIX) {
      const s = await start(bin, {
        prefs: {
          ...QUIET,
          "hune.theme.mode": theme,
          [PREF]: String(cfg.scale),
        },
        env: {
          MOZ_HEADLESS_WIDTH: String(cfg.w),
          MOZ_HEADLESS_HEIGHT: String(cfg.h),
        },
      });
      try {
        await s.m.setContext("chrome");
        await sleep(3000);
        const got = await measure(s.m);
        d[`${theme} ${cfg.name}`] = got;
        await shot(s.m, `${theme}-${cfg.name}`);
        if (!base) {
          base = got;
          continue;
        }
        const faults = scaleFaults(cfg, base, got);
        if (faults.length) {
          bad(`${theme}, ${cfg.name}: ${faults.join("; ")}`, got);
        }
        if (cfg.name === "2k-150" && theme === "night") {
          // The pref changed in a window that is open (Settings does this).
          await s.m.executeScript(
            `Services.prefs.setStringPref(arguments[0], "1.25"); return true;`,
            [PREF],
          );
          await sleep(1500);
          const live = await measure(s.m);
          d["live 1.5 to 1.25"] = live;
          if (Math.abs(live.dpr - 1.25) > 0.01) {
            bad("live change to 1.25 kept the old scale", live);
          } else if (
            live.sidebar !== null && base.sidebar !== null &&
            Math.abs(live.sidebar - base.sidebar) > 1
          ) {
            bad("live change: the sidebar changed its CSS size", live);
          }
        }
      } finally {
        await quit(s);
      }
    }
  }
}
