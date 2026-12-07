/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// How each folder looks: a colour of the user's choice and an icon of the
// space set (design/refonte/09-folders.html). Firefox's tab groups keep only
// a name and one of nine colour names, so Hune keeps the look beside them,
// in a pref keyed by the group id (FOLDERS_PREF), which the session keeps
// across restarts. No browser global here: tested under Deno.

import { COLORS, ICONS } from "../hune-spaces/looks.ts";

export interface FolderLook {
  /** "#rrggbb", any colour. */
  color: string;
  /** A key of the space icon set (hune-spaces/looks.ts ICONS). */
  icon: string;
}

/** The nine preset colours: the space colours, then slate. */
export const FOLDER_COLORS: string[] = [
  ...Object.values(COLORS),
  "#5E7387",
].map((c) => c.toLowerCase());

export const FOLDER_ICONS: string[] = Object.keys(ICONS);

/** A folder with no icon: its name and its colour say what it is. */
export const NO_ICON = "none";

/**
 * How many folder looks the pref keeps: the most recent ones. A look is
 * dropped when its folder is closed; the cap only bounds the ones left by
 * windows that closed unseen (about 55 bytes each, 55 KB at the cap).
 */
export const MAX_LOOKS = 1000;

/** "#rrggbb" in lower case, from "#RGB", "rrggbb" or "#RRGGBB"; else null. */
export function normalHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

/** The colour of a hue on the free colour strip (Hune's saturation). */
export function hueHex(hue: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = 0.55, l = 0.52;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  const byte = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0");
  return `#${byte(f(0))}${byte(f(8))}${byte(f(4))}`;
}

/** The hue of a colour, 0 to 359 (0 for a grey). */
export function hexHue(hex: string): number {
  const n = normalHex(hex);
  if (!n) return 0;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r
    ? ((g - b) / d) % 6
    : max === g
    ? (b - r) / d + 2
    : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}

/** Reads the pref; anything malformed is dropped. */
export function parseFolderLooks(text: string): Record<string, FolderLook> {
  const out: Record<string, FolderLook> = {};
  let raw: unknown;
  try {
    raw = JSON.parse(text || "{}");
  } catch {
    return out;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    const color = typeof v.color === "string" ? normalHex(v.color) : null;
    const icon = typeof v.icon === "string" &&
        (v.icon === NO_ICON || FOLDER_ICONS.includes(v.icon))
      ? v.icon
      : null;
    if (color && icon) out[id] = { color, icon };
  }
  return out;
}

/** The looks with one set (moved to the end), the oldest dropped past max. */
export function withLook(
  looks: Record<string, FolderLook>,
  id: string,
  look: FolderLook,
  max = MAX_LOOKS,
): Record<string, FolderLook> {
  const entries = Object.entries(looks).filter(([k]) => k !== id);
  entries.push([id, look]);
  return Object.fromEntries(entries.slice(-max));
}

/** The looks without one folder's. */
export function withoutLook(
  looks: Record<string, FolderLook>,
  id: string,
): Record<string, FolderLook> {
  return Object.fromEntries(Object.entries(looks).filter(([k]) => k !== id));
}

/**
 * The look a new folder starts with: the first preset colour no folder of
 * the window has yet (the first one when all are taken), and the folder
 * icon's stand-in, the star (no icon when `withIcon` is off).
 */
export function newFolderLook(
  used: readonly string[],
  withIcon = true,
): FolderLook {
  const taken = new Set(used.map((c) => normalHex(c)));
  const color = FOLDER_COLORS.find((c) => !taken.has(c)) ?? FOLDER_COLORS[0];
  return { color, icon: withIcon ? "star" : NO_ICON };
}

/** A folder's look: the kept one, or the default one. */
export function folderLookOf(
  looks: Record<string, FolderLook>,
  id: string,
): FolderLook {
  return looks[id] ?? { color: FOLDER_COLORS[0], icon: "star" };
}
