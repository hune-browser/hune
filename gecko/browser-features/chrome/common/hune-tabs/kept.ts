/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Kept folders (RC5, Thomas's test of the RC4): a folder the user chose to
// keep stays in the sidebar when its tabs or its window are closed, and
// opens again with the tabs it had. Firefox's tab groups vanish with their
// last tab, so Hune keeps a copy of each kept folder (name, look, the
// address and title of each tab) in a pref, keyed by the group id, and
// draws the ones that are not open as rows. No browser global here: tested
// under Deno.

import { FOLDER_ICONS, NO_ICON, normalHex } from "./looks.ts";

export interface KeptTab {
  url: string;
  title: string;
}

export interface KeptFolder {
  name: string;
  color: string;
  icon: string;
  /** The space the folder was kept in; null: shown in every space. */
  space: string | null;
  tabs: KeptTab[];
}

/** Folders kept at most, and tabs kept in each. */
export const MAX_KEPT = 50;
export const MAX_KEPT_TABS = 100;

/** Pages that say nothing worth reopening. */
const EMPTY = new Set(["about:blank", "about:newtab", "about:home", ""]);

/** True for a tab address that is kept with its folder. */
export function keepableUrl(url: string | null | undefined): boolean {
  return !!url && !EMPTY.has(url) && !url.startsWith("about:welcome") &&
    url.length < 4096;
}

/** Reads the pref; anything malformed is dropped. */
export function parseKept(text: string): Record<string, KeptFolder> {
  const out: Record<string, KeptFolder> = {};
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
    if (!color || !icon || typeof v.name !== "string") continue;
    const tabs = Array.isArray(v.tabs)
      ? v.tabs.flatMap((t: unknown) => {
        const tab = t as Record<string, unknown> | null;
        return tab && typeof tab.url === "string" && keepableUrl(tab.url)
          ? [{
            url: tab.url,
            title: typeof tab.title === "string" ? tab.title : "",
          }]
          : [];
      }).slice(0, MAX_KEPT_TABS)
      : [];
    out[id] = {
      name: v.name.slice(0, 60),
      color,
      icon,
      space: typeof v.space === "string" ? v.space : null,
      tabs,
    };
  }
  return Object.fromEntries(Object.entries(out).slice(-MAX_KEPT));
}

/** The kept folders with one set (moved to the end). */
export function withKept(
  kept: Record<string, KeptFolder>,
  id: string,
  folder: KeptFolder,
): Record<string, KeptFolder> {
  const entries = Object.entries(kept).filter(([k]) => k !== id);
  entries.push([id, folder]);
  return Object.fromEntries(entries.slice(-MAX_KEPT));
}

/** The kept folders without one. */
export function withoutKept(
  kept: Record<string, KeptFolder>,
  id: string,
): Record<string, KeptFolder> {
  return Object.fromEntries(Object.entries(kept).filter(([k]) => k !== id));
}

/** The kept folders to draw as closed rows: not open, in this space. */
export function closedKept(
  kept: Record<string, KeptFolder>,
  open: ReadonlySet<string>,
  space: string | null,
): { id: string; folder: KeptFolder }[] {
  return Object.entries(kept)
    .filter(([id, f]) =>
      !open.has(id) && (f.space === null || f.space === space)
    )
    .map(([id, folder]) => ({ id, folder }));
}
