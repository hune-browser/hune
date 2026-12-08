/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The space theme without a browser: presets, the form kept in the space's
// look, working out the colours for day or night, contrast, and the CSS
// variables the window and Hune's pages read (design/refonte/PLAN.md, T12).

import type {
  CustomColor,
  Mode,
  Preset,
  ResolvedTheme,
  SpaceTheme,
  Stop,
} from "./types.ts";

/** Text on the frame (tokens.css --text). */
export const TEXT: Record<Mode, string> = { day: "#2B2118", night: "#F3EADF" };
/** Text on a control in the space's colour (tokens.css --on-accent). */
export const ON_INK: Record<Mode, string> = {
  day: "#FFFDF9",
  night: "#15121A",
};
/** The frame without a theme (tokens.css --frame). */
export const BASE: Record<Mode, string> = { day: "#F5ECDF", night: "#0E0C11" };

/** WCAG AA for text. */
export const MIN_TEXT_CONTRAST = 4.5;

/** The swatches of the panel, in its order (mock-up 07-space-theme). */
export const PRESETS: Preset[] = [
  {
    key: "sand",
    day: "#F2DCBC",
    night: "#2A2119",
    ink: { day: "#8A5E2E", night: "#D9B27E" },
    look: "ochre",
  },
  {
    key: "apricot",
    day: "#F8DCC0",
    night: "#3B2418",
    ink: { day: "#B8582A", night: "#E8A070" },
    look: "dusk",
  },
  {
    key: "sage",
    day: "#DCE5D0",
    night: "#17221B",
    ink: { day: "#4E6B4F", night: "#9CC0A0" },
    look: "sage",
  },
  {
    key: "rose",
    day: "#F4D3D0",
    night: "#2C1622",
    ink: { day: "#9A5446", night: "#E5A497" },
    look: "rose",
  },
  {
    key: "lavender",
    day: "#D6CBF2",
    night: "#17142F",
    ink: { day: "#7A58B4", night: "#B9A2EE" },
    look: "violet",
  },
  {
    key: "sky",
    day: "#CFE3EC",
    night: "#10202A",
    ink: { day: "#3A6A86", night: "#9CC4DA" },
    look: "sky",
  },
];

/** The preset a space's look colour suggests (hune-spaces/looks.ts COLORS). */
const PRESET_OF_LOOK: Record<string, string> = {
  dusk: "apricot",
  rose: "rose",
  ochre: "sand",
  sage: "sage",
  teal: "sky",
  sky: "sky",
  violet: "lavender",
  ink: "sand",
};

/** The eight quick directions of the panel. */
export const DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315];

/** A gradient has two or three colours (RC10, B1). */
export const MAX_STOPS = 3;

export const LIMITS = {
  blur: [0, 40],
  transparency: [0, 50],
} as const;

const HEX = /^#[0-9a-f]{6}$/i;

export function presetOf(key: string): Preset | undefined {
  return PRESETS.find((p) => p.key === key);
}

/** The theme a space starts from when the panel opens on it. */
export function defaultTheme(lookColor?: string): SpaceTheme {
  const stop = stopOfLook(lookColor);
  return {
    fill: "plain",
    stops: [stop, stop],
    angle: 135,
    blur: 24,
    transparency: 16,
    glow: true,
    follow: true,
  };
}

/**
 * The stop a look colour (hune-spaces/looks.ts COLORS key or a free
 * "#RRGGBB", RC6 B4) gives: its preset, or the free colour itself.
 */
export function stopOfLook(lookColor?: string): Stop {
  return lookColor && HEX.test(lookColor)
    ? customColor(lookColor, "day")
    : (lookColor && PRESET_OF_LOOK[lookColor]) || "sand";
}

/** The look colour a stop shows in the space card: a COLORS key or "#RRGGBB". */
export function lookOfStop(stop: Stop): string {
  if (typeof stop !== "string") return stop.day;
  return presetOf(stop)?.look ?? "dusk";
}

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

/** 0 to 359, whole degrees. */
export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 135;
  return ((Math.round(deg) % 360) + 360) % 360;
}

/**
 * How a theme is kept in the space's look (hune-spaces/api.ts, flat
 * values only): a stop is a preset key or "#DAY/#NIGHT" for a picked one.
 */
export type FlatTheme = Record<string, string | number | boolean>;

function stopToText(stop: Stop): string {
  return typeof stop === "string" ? stop : `${stop.day}/${stop.night}`;
}

function parseStop(v: unknown): Stop | null {
  if (typeof v !== "string") return null;
  if (presetOf(v)) return v;
  const [day, night] = v.split("/");
  return day && night && HEX.test(day) && HEX.test(night)
    ? { day: day.toUpperCase(), night: night.toUpperCase() }
    : null;
}

function num(v: unknown, fallback: number, lo: number, hi: number): number {
  return typeof v === "number" && Number.isFinite(v)
    ? clamp(Math.round(v), lo, hi)
    : fallback;
}

/** The theme as the space's look keeps it. */
export function toFlat(theme: SpaceTheme): FlatTheme {
  const [first, second, third] = theme.stops;
  return {
    fill: theme.fill,
    c1: stopToText(first),
    c2: stopToText(second ?? first),
    ...(third ? { c3: stopToText(third) } : {}),
    angle: normalizeAngle(theme.angle),
    blur: theme.blur,
    transparency: theme.transparency,
    glow: theme.glow,
    follow: theme.follow,
  };
}

/** A theme from the space's look; null when there is none or it is unreadable. */
export function fromFlat(v: unknown): SpaceTheme | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const t = v as Record<string, unknown>;
  const first = parseStop(t.c1);
  if (!first) return null;
  const d = defaultTheme();
  const third = parseStop(t.c3);
  return {
    fill: t.fill === "gradient" ? "gradient" : "plain",
    stops: [first, parseStop(t.c2) ?? first, ...(third ? [third] : [])],
    angle: typeof t.angle === "number" ? normalizeAngle(t.angle) : d.angle,
    blur: num(t.blur, d.blur, ...LIMITS.blur),
    transparency: num(t.transparency, d.transparency, ...LIMITS.transparency),
    glow: typeof t.glow === "boolean" ? t.glow : d.glow,
    follow: typeof t.follow === "boolean" ? t.follow : d.follow,
  };
}

// ---------------------------------------------------------------- colour

type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return "#" +
    [r, g, b].map((c) =>
      clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0")
    ).join("").toUpperCase();
}

/** `a` mixed into `b`: amount 1 is all `a`. */
export function mix(a: string, b: string, amount: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(
    [0, 1, 2].map((i) => x[i] * amount + y[i] * (1 - amount)) as RGB,
  );
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === x
    ? (y - z) / d + (y < z ? 6 : 0)
    : max === y
    ? (z - x) / d + 2
    : (x - y) / d + 4;
  return [h / 6, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  if (s === 0) return rgbToHex([l * 255, l * 255, l * 255]);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return rgbToHex([f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]);
}

/** Hue 0 to 360, saturation and value 0 to 1: the in-panel picker's space. */
export type HSV = [number, number, number];

export function hexToHsv(hex: string): HSV {
  const [r, g, b] = hexToRgb(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    h = max === r
      ? ((g - b) / d + 6) % 6
      : max === g
      ? (b - r) / d + 2
      : (r - g) / d + 4;
  }
  return [h * 60, max ? d / max : 0, max];
}

export function hsvToHex([h, s, v]: HSV): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return rgbToHex([f(5), f(3), f(1)]);
}

/** "#RRGGBB" from what a user types ("e0763a", "#E0763A"); null if it is not one. */
export function parseHex(text: string): string | null {
  const t = text.trim().replace(/^#?/, "#");
  return HEX.test(t) ? t.toUpperCase() : null;
}

/**
 * A frame colour text can be read on: moved towards the theme's base
 * (light by day, dark by night) until the text reaches 4.5:1.
 */
export function readableFrame(hex: string, mode: Mode): string {
  let c = hex;
  for (let i = 1; contrast(TEXT[mode], c) < MIN_TEXT_CONTRAST && i <= 20; i++) {
    c = mix(BASE[mode], hex, i / 20);
  }
  return c;
}

/**
 * A control colour from any colour: same hue, darker by day and lighter
 * by night, until the text on it reaches 4.5:1.
 */
export function inkFor(hex: string, mode: Mode): string {
  const [h, s0] = rgbToHsl(hexToRgb(hex));
  const s = Math.max(s0, 0.4);
  const step = mode === "day" ? -0.02 : 0.02;
  let l = mode === "day" ? 0.5 : 0.62;
  let c = hslToHex(h, s, l);
  while (contrast(ON_INK[mode], c) < MIN_TEXT_CONTRAST && l > 0 && l < 1) {
    l += step;
    c = hslToHex(h, s, l);
  }
  return c;
}

/** A picked colour, kept for the theme it was picked in, made for the other. */
export function customColor(hex: string, pickedIn: Mode): CustomColor {
  const c = hex.toUpperCase();
  return pickedIn === "day"
    ? { day: c, night: mix(c, BASE.night, 0.22) }
    : { day: mix(c, BASE.day, 0.3), night: c };
}

export function stopColor(stop: Stop, mode: Mode): string {
  if (typeof stop === "string") {
    const p = presetOf(stop) ?? PRESETS[0];
    return p[mode];
  }
  return stop[mode];
}

/**
 * The colour of the controls: the first stop's, the space's own colour
 * (RC10, B3: a gradient ending in sand gave a blue space orange controls,
 * the selected "New tab" row among them). A preset's ink, or one made
 * from a picked colour.
 */
export function inkOf(theme: SpaceTheme, mode: Mode): string {
  const first = theme.stops[0];
  const p = typeof first === "string" ? presetOf(first) : undefined;
  return p ? p.ink[mode] : inkFor(stopColor(first, mode), mode);
}

/** The look colour (hune-spaces/looks.ts COLORS) of the theme's first stop. */
export function lookColorOf(theme: SpaceTheme): string {
  const first = theme.stops[0];
  return (typeof first === "string" && presetOf(first)?.look) || "dusk";
}

export function resolve(theme: SpaceTheme, mode: Mode): ResolvedTheme {
  const colours =
    (theme.fill === "gradient" ? theme.stops : theme.stops.slice(0, 1))
      .slice(0, MAX_STOPS)
      .map((s) => readableFrame(stopColor(s, mode), mode));
  const g1 = colours[0];
  const g2 = colours[colours.length - 1];
  const gm = colours.length === 3 ? colours[1] : mix(g1, g2, 0.5);
  return {
    g1,
    gm,
    g2,
    angle: normalizeAngle(theme.angle),
    ink: inkOf(theme, mode),
    onInk: ON_INK[mode],
    glow: theme.glow,
    spread: Math.round(clamp(theme.blur, ...LIMITS.blur) * 1.25),
    opacity: 100 - clamp(theme.transparency, ...LIMITS.transparency),
  };
}

/** The variables set on the window's root (and on Hune's pages). */
export function cssVars(r: ResolvedTheme): Record<string, string> {
  return {
    "--g1": r.g1,
    "--gm": r.gm,
    "--g2": r.g2,
    "--angle": `${r.angle}deg`,
    "--sp-ink": r.ink,
    "--sp-on-ink": r.onInk,
    "--glow": r.glow ? r.ink : "transparent",
    "--frost-spread": `${r.spread}%`,
    "--frost-opacity": `${r.opacity}%`,
  };
}

/** The names cssVars sets, to clear them. */
export const CSS_VARS = Object.keys(cssVars(resolve(defaultTheme(), "day")));

/**
 * The global tint (Settings > Appearance): one colour for every space,
 * faded along its angle, under each space's own colour. "" is no tint.
 */
export const TINT_PREF = "hune.theme.tint";
export const TINT_ANGLE_PREF = "hune.theme.tint.angle";

/** The tint's variables, or null when there is none or it is unreadable. */
export function tintVars(
  color: string,
  angle: number,
  mode: Mode,
): Record<string, string> | null {
  const hex = parseHex(color);
  if (!hex) return null;
  return {
    "--tint": readableFrame(hex, mode),
    "--tint-angle": `${normalizeAngle(angle)}deg`,
  };
}

export const TINT_VARS = ["--tint", "--tint-angle"];
