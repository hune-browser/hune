/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// "Never sleep" (#223). A tab's mark is an attribute the session keeps
// (kept by SessionStore as a custom tab value); a folder's mark is its id in the
// AWAKE_FOLDERS_PREF list, drawn back on the folder as the same attribute so
// the sleep pass (tab-auto-unload) reads one thing on the tab or its folder.
// No browser global here: tested under Deno.

/** The folders marked "Never sleep", a JSON list of tab group ids. */
export const AWAKE_FOLDERS_PREF = "hune.tabs.awakeFolders";

/** The most ids the pref keeps: the latest ones. */
export const MAX_AWAKE = 1000;

/** Reads the pref; anything malformed is dropped. */
export function parseAwake(text: string): string[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text || "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((v): v is string => typeof v === "string"))];
}

/** The list with one folder marked or unmarked, the oldest dropped past max. */
export function withAwake(
  ids: readonly string[],
  id: string,
  on: boolean,
  max = MAX_AWAKE,
): string[] {
  const rest = ids.filter((i) => i !== id);
  if (on) rest.push(id);
  return rest.slice(-max);
}

/**
 * What the menu entry shows and does for the tabs it opened on: checked when
 * every tab that can be marked is (pinned tabs never sleep anyway and are
 * left out); a click then sets them all to the opposite. Null: nothing to mark.
 */
export function awakeEntry(
  tabs: readonly { pinned?: boolean; marked: boolean }[],
): { checked: boolean } | null {
  const markable = tabs.filter((t) => !t.pinned);
  if (!markable.length) return null;
  return { checked: markable.every((t) => t.marked) };
}
