/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// What the spaces bar does with a list of names sent by the welcome tour or
// by an import (hune/chrome/modules/HuneFirstRun.sys.mjs, event
// "hune-spaces-setup"), as plain data: index.ts applies the plan to the
// workspaces store. Kept free of Gecko and Solid so it is tested from Deno
// (hune/firstrun_test.ts).

/** The most spaces Hune shows (CA-14: the first one and five more). */
export const MAX_SPACES = 6;

export interface SpaceRef {
  id: string;
  name: string;
}

export interface SetupPlan {
  /** The existing space that takes the first name (the tour only). */
  rename: { id: string; name: string } | null;
  /** The names to create, in order. */
  create: string[];
  /** The space to select at the end, or null to leave the selection alone. */
  select: string | null;
}

const NONE: SetupPlan = { rename: null, create: [], select: null };

/**
 * The plan for `names` over the spaces that exist, in order.
 *
 * The tour's first spaces (`append` false): the first space is renamed with
 * the first name, the other names are created unless they already exist.
 *
 * Appended spaces (an import, `append` true): only the missing names are
 * created, up to MAX_SPACES; no space is renamed, their looks are left
 * alone, and the space selected before stays selected.
 */
export function planSpaces(
  names: string[],
  current: SpaceRef[],
  append: boolean,
  selectedId: string | null = null,
): SetupPlan {
  const list = names.filter(Boolean);
  if (!list.length) return NONE;
  const taken = new Set(current.map((s) => s.name));
  const create: string[] = [];
  if (append) {
    let count = current.length;
    for (const name of list) {
      if (taken.has(name) || count >= MAX_SPACES) continue;
      taken.add(name);
      count++;
      create.push(name);
    }
    // Creating switches to each new space; go back to the one in front.
    return {
      rename: null,
      create,
      select: create.length ? selectedId ?? current[0]?.id ?? null : null,
    };
  }
  const [first, ...rest] = list;
  const firstId = current[0]?.id ?? null;
  // The first space takes the first name: its old name is free again (the
  // tour can remove "Personal" and add it back after "Work").
  if (firstId) {
    taken.clear();
    for (const s of current.slice(1)) taken.add(s.name);
    taken.add(first);
  }
  let count = current.length;
  for (const name of rest) {
    if (taken.has(name) || count >= MAX_SPACES) continue;
    taken.add(name);
    count++;
    create.push(name);
  }
  return {
    rename: firstId ? { id: firstId, name: first } : null,
    create,
    // Floorp switches to each new space; start in the first one.
    select: firstId && create.length ? firstId : null,
  };
}

/** What applying a plan needs from the workspaces store (index.ts). */
export interface PlanStore<Look> {
  rename(id: string, name: string): void;
  /** Creates a space and returns its id. */
  create(name: string): string;
  select(id: string): void;
  /** The look a name matching a purpose gets, or null. */
  lookFor(name: string): Look | null;
  saveLook(id: string, look: Look): void;
}

/**
 * Applies a plan to the store, in order: the rename, the creations (each
 * with the look its name calls for), then the selection.
 */
export function applySpacesPlan<Look>(
  plan: SetupPlan,
  store: PlanStore<Look>,
): void {
  if (plan.rename) {
    const { id, name } = plan.rename;
    store.rename(id, name);
    const look = store.lookFor(name);
    if (look) store.saveLook(id, look);
  }
  for (const name of plan.create) {
    const id = store.create(name);
    const look = store.lookFor(name);
    if (look) store.saveLook(id, look);
  }
  if (plan.select) store.select(plan.select);
}

/**
 * The names and the mode of a "hune-spaces-setup" event: a plain list (the
 * tour's first spaces) or { append: true, names } (an import's spaces).
 * `jars`: the cookie jar (container) of the new spaces that have their own,
 * by name (#332). null for anything else.
 */
export function parseSetupEvent(
  detail: string,
):
  | { names: string[]; append: boolean; jars?: Record<string, number> }
  | null {
  let raw: unknown;
  try {
    raw = JSON.parse(detail);
  } catch {
    return null;
  }
  const record = Array.isArray(raw)
    ? null
    : raw as { append?: unknown; names?: unknown; jars?: unknown } | null;
  const list = Array.isArray(raw) ? raw : record?.names;
  if (!Array.isArray(list)) return null;
  const jars = Object.entries(record?.jars ?? {}).filter(([, j]) =>
    Number.isInteger(j) && j > 0
  );
  return {
    names: list.map(String).filter(Boolean).slice(0, MAX_SPACES),
    append: record?.append === true,
    ...(jars.length ? { jars: Object.fromEntries(jars) } : {}),
  };
}
