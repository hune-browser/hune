/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// What the space card (dialog.ts) decides without a window: the theme it
// sets and the free colour it reads (RC6, B4), the colours of a gradient
// and its angle (RC10, B1). Tested under Deno.

import { COLORS, colorValue, isLookColor, type SpaceLook } from "./looks.ts";
import {
  customColor,
  defaultTheme,
  fromFlat,
  hexToHsv,
  hsvToHex,
  lookOfStop,
  MAX_STOPS,
  normalizeAngle,
  stopOfLook,
  toFlat,
} from "../hune-space-theme/model.ts";
import type { SpaceTheme } from "../hune-space-theme/types.ts";

/**
 * The theme choices of the card, in Thomas's order (RC10, B1): plain (the
 * frame in one colour), gradient (two or three colours at an angle), and
 * "none", shown as Background: only a light tint of the panel's background
 * in the space's colour. The glow is a switch of its own in every mode.
 */
export const THEME_KINDS = ["plain", "gradient", "none"] as const;
export type ThemeKind = typeof THEME_KINDS[number];

/** The colour a gradient's second stop starts from, then its third. */
const NEXT_STOPS = ["lavender", "rose"];

/** Which kind of theme a look has. */
export function themeKind(look: SpaceLook): ThemeKind {
  const theme = fromFlat(look.theme);
  return theme ? theme.fill : "none";
}

function bare(look: SpaceLook): SpaceLook {
  return { icon: look.icon, color: look.color, purpose: look.purpose };
}

function withFlat(look: SpaceLook, theme: SpaceTheme): SpaceLook {
  return { ...bare(look), theme: toFlat(theme) };
}

/**
 * The look with its theme set to `kind`, its first colour the look's. The
 * other settings of an existing theme (angle, blur, transparency, controls)
 * are kept, and the other colours of a gradient when there were some.
 */
export function withTheme(
  look: SpaceLook,
  kind: ThemeKind,
  glow: boolean,
): SpaceLook {
  // Background only: no theme, the glow kept off when asked (glowOf).
  if (kind === "none") {
    return glow ? bare(look) : { ...bare(look), theme: { glow: false } };
  }
  const before = fromFlat(look.theme);
  const base = before ?? defaultTheme(look.color);
  const first = stopOfLook(look.color);
  const rest = before?.fill === "gradient"
    ? before.stops.slice(1, MAX_STOPS)
    : [NEXT_STOPS[0]];
  const stops = kind === "gradient" ? [first, ...rest] : [first, first];
  return withFlat(look, { ...base, fill: kind, stops, glow });
}

/** Whether a look shows the sidebar's glow (with or without a theme). */
export function glowOf(look: SpaceLook): boolean {
  return look.theme?.glow !== false;
}

/** The look colours of a look's gradient, first the look's own. */
export function gradientColors(look: SpaceLook): string[] {
  const theme = fromFlat(look.theme);
  if (theme?.fill !== "gradient") return [look.color];
  return [look.color, ...theme.stops.slice(1, MAX_STOPS).map(lookOfStop)];
}

/**
 * The look with stop `index` of its gradient set to a look colour. The
 * first stop is the space's own colour: setting it sets the look's.
 */
export function setStop(
  look: SpaceLook,
  index: number,
  color: string,
): SpaceLook {
  if (!isLookColor(color)) return look;
  const theme = fromFlat(look.theme);
  if (index === 0 || theme?.fill !== "gradient") {
    const next = { ...look, color };
    const kind = themeKind(look);
    return kind === "none" ? next : withTheme(next, kind, theme?.glow ?? true);
  }
  if (index >= theme.stops.length || index >= MAX_STOPS) return look;
  const stops = [...theme.stops];
  // Two look colours share a preset (teal and sky, ochre and ink): the
  // one picked is kept as its own colour, so the card shows it again.
  const preset = stopOfLook(color);
  stops[index] = lookOfStop(preset) === color
    ? preset
    : customColor(colorValue(color), "day");
  return withFlat(look, { ...theme, stops });
}

/** The look with one more colour in its gradient (three at most). */
export function addStop(look: SpaceLook): SpaceLook {
  const theme = fromFlat(look.theme);
  if (theme?.fill !== "gradient" || theme.stops.length >= MAX_STOPS) {
    return look;
  }
  const used = new Set(theme.stops.map(String));
  const next = NEXT_STOPS.find((s) => !used.has(s)) ?? "sky";
  return withFlat(look, { ...theme, stops: [...theme.stops, next] });
}

/** The look without stop `index` of its gradient (two colours at least). */
export function removeStop(look: SpaceLook, index: number): SpaceLook {
  const theme = fromFlat(look.theme);
  if (
    theme?.fill !== "gradient" || index < 1 || theme.stops.length <= 2 ||
    index >= theme.stops.length
  ) {
    return look;
  }
  return withFlat(look, {
    ...theme,
    stops: theme.stops.filter((_, i) => i !== index),
  });
}

/** The look with its gradient turned to `deg` (0 towards the top). */
export function setAngle(look: SpaceLook, deg: number): SpaceLook {
  const theme = fromFlat(look.theme);
  if (!theme) return look;
  return withFlat(look, { ...theme, angle: normalizeAngle(deg) });
}

/** The gradient's angle, or the default one. */
export function angleOf(look: SpaceLook): number {
  return (fromFlat(look.theme) ?? defaultTheme()).angle;
}

/** The angle a point gives around a centre: 0 above, clockwise, whole degrees. */
export function angleAt(dx: number, dy: number): number {
  return normalizeAngle(Math.atan2(dx, -dy) * 180 / Math.PI);
}

/**
 * The brightness of the card's colour wheel (RC14, P2): the wheel holds
 * every hue around and every saturation from its centre to its rim, at the
 * brightness of the preset colours, so a dot dragged on it gives a colour
 * of the same family as the swatches under it.
 */
export const WHEEL_VALUE = 0.88;

/**
 * Where a colour sits on the wheel, in radii from its centre: x to the
 * right, y down. Its hue is the angle (red at the top, then clockwise, as
 * angleAt reads it), its saturation the distance.
 */
export function wheelPoint(hex: string): { x: number; y: number } {
  const [h, s] = hexToHsv(hex);
  const a = h * Math.PI / 180;
  const round = (n: number) => Math.round(n * 1000) / 1000 || 0;
  return { x: round(s * Math.sin(a)), y: round(-s * Math.cos(a)) };
}

/**
 * The colour at a point of the wheel (radii from its centre; outside, its
 * rim), at brightness `value` (RC17: the card's brightness slider).
 */
export function wheelColor(x: number, y: number, value = WHEEL_VALUE): string {
  const s = Math.min(1, Math.hypot(x, y));
  return hsvToHex([s ? angleAt(x, y) : 0, s, value]);
}

/** A colour's brightness (HSV value), 0 to 1. */
export function brightnessOf(hex: string): number {
  return hexToHsv(hex)[2];
}

/**
 * The brightness the wheel is drawn and picked at for a colour: its own,
 * or the presets' when it is too dark to show a hue (RC17).
 */
export function wheelValueOf(hex: string): number {
  const v = brightnessOf(hex);
  return v < 0.08 ? WHEEL_VALUE : v;
}

/**
 * `hex` at brightness `value` (0 to 1). A black has no hue left: `hue` and
 * `sat`, the last ones seen, give it back.
 */
export function withBrightness(
  hex: string,
  value: number,
  last: { hue: number; sat: number } = { hue: 0, sat: 0 },
): string {
  const [h, s, v] = hexToHsv(hex);
  const keep = v > 0.004 ? { hue: h, sat: s } : last;
  return hsvToHex([keep.hue, keep.sat, Math.max(0, Math.min(1, value))]);
}

/** A free colour typed in the card, "#RRGGBB", or null. */
export function freeColor(text: string): string | null {
  const t = text.trim().replace(/^#?/, "#").toUpperCase();
  return isLookColor(t) && !(t in COLORS) ? t : null;
}
