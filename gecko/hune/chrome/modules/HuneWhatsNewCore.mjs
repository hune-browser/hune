// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/whats_new_test.ts
//
// What's new after an update (#182): the pure logic behind
// HuneWhatsNew.sys.mjs and pages/whatsnew.js. Deno's tests import this same
// file (hune/whats_new_test.ts).

import {
  CHANGE_TYPES,
  changesFor,
  compareVersions,
  notesFor,
  validChanges,
  validNotes,
} from "./HuneUpdateCore.mjs";

/** The Hune version whose What's new page was last shown or skipped. */
export const SEEN_PREF = "hune.whatsNew.seenVersion";
/** The signed notes saved by HuneUpdate when it offers a release, as
 * `{ "version": "1.0.2", "notes": { "en": [...], ... } }`. */
export const NOTES_PREF = "hune.update.notes";
/** The version the updater is about to restart into, written by HuneUpdate
 * right before it quits: the page opens at the start that runs that very
 * version, whatever the profile's age or the build it came from (#252). */
export const PENDING_PREF = "hune.update.pendingWhatsNew";
/** False turns the page off; the version is still recorded. */
export const ENABLED_PREF = "hune.whatsNew.enabled";

/**
 * Reads the stored notes object. Returns `{ version, notes }` (notes may
 * be undefined when the release had none), or null for anything else.
 */
export function parseStoredNotes(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    if (typeof value.version !== "string" || !value.version) return null;
    if (value.notes !== undefined && !validNotes(value.notes)) return null;
    if (value.changes !== undefined && !validChanges(value.changes)) {
      return null;
    }
    const date = typeof value.date === "string" &&
        !Number.isNaN(Date.parse(value.date))
      ? value.date
      : undefined;
    return {
      version: value.version,
      notes: value.notes,
      ...(value.changes ? { changes: value.changes } : {}),
      ...(date ? { date } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * What the launch should do: show the What's new page once after Hune moved
 * to a newer version.
 *
 * - A profile with no `seenVersion` yet just records the current version:
 *   no page. Unless it is an older profile (`existingProfile`: created
 *   before today) and this build carries its own notes (`buildNotes`): an
 *   update from a build before this page, which saved no notes, so the page
 *   opens once with the build's own notes. A fresh install never gets it.
 * - `pendingVersion` (the version the updater restarted into) equal to this
 *   one shows the page whatever the rules below say, unless already seen.
 * - Same version, or a downgrade: no page; the version is recorded.
 * - A newer version: show the page with the stored notes when they are for
 *   this very version (in the user's language, English fallback), else with
 *   no bullet lines. The version is recorded so the page never comes back.
 */
/**
 * @param {{ version: string, seenVersion?: string, storedText?: string,
 *   locale?: string, enabled?: boolean, existingProfile?: boolean,
 *   buildNotes?: boolean, pendingVersion?: string }} opts
 */
export function whatsNewPlan(opts) {
  const {
    version,
    seenVersion = "",
    storedText = "",
    locale = "en",
    enabled = true,
    existingProfile = false,
    buildNotes = false,
    pendingVersion = "",
  } = opts;
  const current = String(version ?? "");
  const seen = String(seenVersion ?? "");
  if (!enabled) {
    return {
      show: false,
      version: current,
      notes: [],
      seenVersion: current,
      updateSeen: true,
      clearNotes: true,
    };
  }
  const pending = String(pendingVersion ?? "");
  if (pending && pending === current && seen !== current) {
    return shown(current, storedText, locale);
  }
  if (!seen) {
    return {
      show: existingProfile && buildNotes,
      version: current,
      notes: [],
      seenVersion: current,
      updateSeen: true,
      clearNotes: false,
    };
  }
  if (seen === current) {
    return {
      show: false,
      version: current,
      notes: [],
      seenVersion: current,
      updateSeen: false,
      clearNotes: false,
    };
  }
  let newer = false;
  try {
    newer = compareVersions(current, seen) > 0;
  } catch {
    // A seenVersion nobody can compare (edited by hand): repair it with the
    // current version instead of failing at every launch.
  }
  if (!newer) {
    return {
      show: false,
      version: current,
      notes: [],
      seenVersion: current,
      updateSeen: true,
      clearNotes: true,
    };
  }
  return shown(current, storedText, locale);
}

function shown(current, storedText, locale) {
  const stored = parseStoredNotes(storedText);
  const notes = stored && stored.version === current && stored.notes
    ? notesFor(stored.notes, locale)
    : [];
  return {
    show: true,
    version: current,
    notes,
    seenVersion: current,
    updateSeen: true,
    clearNotes: true,
  };
}

const DEFAULT_REPO = "https://github.com/hune-browser/hune";

/**
 * What the release page draws for `version`, in the user's language: the
 * lines grouped by type (security, fixed, added, changed, removed; a plain
 * line of an older manifest is "changed"), the signed links, the date and
 * the address issue numbers point to. The signed notes the updater saved
 * win; `embedded` (HuneReleaseNotes.mjs: this build's own notes) fills in
 * when none were saved for this version.
 * @param {string} storedText
 * @param {string} version
 * @param {string} locale
 * @param {{ version?: string, date?: string, notes?: Record<string, string[]>,
 *   changes?: object }} [embedded]
 */
export function whatsNewPage(storedText, version, locale = "en", embedded) {
  const saved = parseStoredNotes(storedText);
  const own = saved && saved.version === version ? saved : null;
  const built = embedded && embedded.version === version
    ? parseStoredNotes(JSON.stringify(embedded))
    : null;
  const source = own && (own.changes || own.notes) ? own : built ?? own;
  const changes = source?.changes;
  /** @type {{ type: string, text: string, issue?: number }[]} */
  let lines = changesFor(changes, locale);
  if (!lines.length && source?.notes) {
    lines = notesFor(source.notes, locale).map((text) => ({
      type: "changed",
      text,
    }));
  }
  const links = { ...built?.changes?.links, ...changes?.links };
  const repo = links.release?.replace(/\/releases\/tag\/.*$/, "") ??
    DEFAULT_REPO;
  const groups = CHANGE_TYPES.map((type) => ({
    type,
    lines: lines.filter((l) => l.type === type),
  })).filter((g) => g.lines.length);
  return {
    groups,
    count: lines.length,
    links,
    repo,
    date: source?.date ?? built?.date,
  };
}
