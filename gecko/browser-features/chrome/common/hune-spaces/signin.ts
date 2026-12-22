/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// "Signed in in Work" (UX page 14): when a space has its own cookies, a site
// signed in in one space does not know the user in another. Hune keeps a
// small note, "this site, this space", each time a form with a password is
// sent; the list under a sign-in field, and the site panel, then offer to
// open the page in the space where the user signed in. The note holds a site
// and a space id only: no account, no address, no password. Plain data here,
// tested from Deno (hune/features_test.ts); signin-ui.ts wires it to Gecko.

export interface SigninNote {
  /** The site (its base domain, or its host when it has none). */
  site: string;
  /** The space the form was sent from. */
  space: string;
  /** When, in ms since the epoch. */
  at: number;
}

/** The most notes kept: the oldest go first. */
export const MAX_NOTES = 300;

export function parseNotes(text: string): SigninNote[] {
  try {
    const raw = JSON.parse(text || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((n) =>
      n && typeof n.site === "string" && n.site &&
      typeof n.space === "string" && n.space &&
      typeof n.at === "number"
    ).map((n) => ({ site: n.site, space: n.space, at: n.at }));
  } catch {
    return [];
  }
}

/** The notes with this site and space noted (again) at `at`. */
export function addNote(
  notes: readonly SigninNote[],
  site: string,
  space: string,
  at: number,
): SigninNote[] {
  const rest = notes.filter((n) => n.site !== site || n.space !== space);
  rest.push({ site, space, at });
  rest.sort((a, b) => a.at - b.at);
  return rest.slice(-MAX_NOTES);
}

/** The notes of the spaces that still exist. */
export function keepSpaces(
  notes: readonly SigninNote[],
  spaces: Iterable<string>,
): SigninNote[] {
  const alive = new Set(spaces);
  return notes.filter((n) => alive.has(n.space));
}

/** The notes without this site. */
export function dropSite(
  notes: readonly SigninNote[],
  site: string,
): SigninNote[] {
  return notes.filter((n) => n.site !== site);
}

/** The notes taken before `fromMs` (history cleared from then on). */
export function dropSince(
  notes: readonly SigninNote[],
  fromMs: number,
): SigninNote[] {
  return notes.filter((n) => n.at < fromMs);
}

/** The sites the user asked not to be offered again. */
export function parseIgnored(text: string): string[] {
  try {
    const raw = JSON.parse(text || "[]");
    return Array.isArray(raw)
      ? [...new Set(raw.filter((s) => typeof s === "string" && s))]
      : [];
  } catch {
    return [];
  }
}

export function setIgnored(
  list: readonly string[],
  site: string,
  ignored: boolean,
): string[] {
  const rest = list.filter((s) => s !== site);
  if (ignored) rest.push(site);
  return rest;
}

export interface OfferInput {
  site: string;
  /** The cookie jar (userContextId) of the tab the user is in. */
  here: number;
  notes: readonly SigninNote[];
  /** A space's cookie jar, or null for a space that no longer exists. */
  containerOf: (space: string) => number | null;
  /** Whether a cookie jar still holds cookies of the site. */
  hasCookies: (container: number) => boolean;
  ignored: readonly string[];
}

/**
 * The space to offer, or null. Never when the site is ignored; never when
 * the user signed in to the site from this cookie jar too (two accounts on
 * purpose, or already signed in here); otherwise the space of the latest
 * note in another cookie jar that still holds the site's cookies (a note
 * outlives a sign-out; the cookies, cleared, do not).
 */
export function offerFor(input: OfferInput): string | null {
  if (!input.site || input.ignored.includes(input.site)) return null;
  const elsewhere: Array<[SigninNote, number]> = [];
  for (const n of input.notes) {
    if (n.site !== input.site) continue;
    const c = input.containerOf(n.space);
    if (c === null) continue;
    if (c === input.here) return null;
    elsewhere.push([n, c]);
  }
  elsewhere.sort((a, b) => b[0].at - a[0].at);
  for (const [n, c] of elsewhere) {
    if (input.hasCookies(c)) return n.space;
  }
  return null;
}

/**
 * The space a note goes to for a tab in cookie jar `container`: the tab's
 * own space when it uses that jar, otherwise the first space that does
 * (a sign-in window has no space of its own). null when no space uses it.
 */
export function spaceForContainer(
  container: number,
  tabSpace: string | null,
  order: readonly string[],
  containerOf: (space: string) => number | null,
): string | null {
  if (tabSpace && containerOf(tabSpace) === container) return tabSpace;
  return order.find((id) => containerOf(id) === container) ?? null;
}
