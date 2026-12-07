/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// What the space card (dialog.ts) decides without a window: the theme it
// sets and the free colour it reads (RC6, B4). Tested under Deno.

import { COLORS, isLookColor, type SpaceLook } from "./looks.ts";
import { defaultTheme, fromFlat, toFlat } from "../hune-space-theme/model.ts";

/** The theme choices of the card: a tint only, plain, gradient. */
export const THEME_KINDS = ["none", "plain", "gradient"] as const;
export type ThemeKind = typeof THEME_KINDS[number];

/** Which kind of theme a look has. */
export function themeKind(look: SpaceLook): ThemeKind {
  const theme = fromFlat(look.theme);
  return theme ? theme.fill : "none";
}

/**
 * The look with its theme set to `kind`, in the look's colour. The other
 * settings of an existing theme (angle, blur, transparency, controls) are
 * kept, and the second colour of a gradient when there was one.
 */
export function withTheme(
  look: SpaceLook,
  kind: ThemeKind,
  glow: boolean,
): SpaceLook {
  const rest: SpaceLook = {
    icon: look.icon,
    color: look.color,
    purpose: look.purpose,
  };
  if (kind === "none") return rest;
  const own = defaultTheme(look.color);
  const before = fromFlat(look.theme);
  const base = before ?? own;
  const first = own.stops[0];
  const second = kind === "gradient"
    ? (before?.fill === "gradient" ? before.stops[1] : "sand")
    : first;
  return {
    ...rest,
    theme: toFlat({ ...base, fill: kind, stops: [first, second], glow }),
  };
}

/** A free colour typed in the card, "#RRGGBB", or null. */
export function freeColor(text: string): string | null {
  const t = text.trim().replace(/^#?/, "#").toUpperCase();
  return isLookColor(t) && !(t in COLORS) ? t : null;
}
