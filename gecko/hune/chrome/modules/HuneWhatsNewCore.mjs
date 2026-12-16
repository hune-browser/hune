// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/whats_new_test.ts
//
// What's new after an update (#182): the pure logic behind
// HuneWhatsNew.sys.mjs and pages/whatsnew.js. Deno's tests import this same
// file (hune/whats_new_test.ts).

import { compareVersions, notesFor, validNotes } from "./HuneUpdateCore.mjs";

/** The Hune version whose What's new page was last shown or skipped. */
export const SEEN_PREF = "hune.whatsNew.seenVersion";
/** The signed notes saved by HuneUpdate when it offers a release, as
 * `{ "version": "1.0.2", "notes": { "en": [...], ... } }`. */
export const NOTES_PREF = "hune.update.notes";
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
    return { version: value.version, notes: value.notes };
  } catch {
    return null;
  }
}

/**
 * What the launch should do: show the What's new page once after Hune moved
 * to a newer version.
 *
 * - A profile with no `seenVersion` yet (a fresh install, or an update from
 *   a build before this page) just records the current version: no page.
 * - Same version, or a downgrade: no page; the version is recorded.
 * - A newer version: show the page with the stored notes when they are for
 *   this very version (in the user's language, English fallback), else with
 *   no bullet lines. The version is recorded so the page never comes back.
 */
/**
 * @param {{ version: string, seenVersion?: string, storedText?: string,
 *   locale?: string, enabled?: boolean }} opts
 */
export function whatsNewPlan(opts) {
  const {
    version,
    seenVersion = "",
    storedText = "",
    locale = "en",
    enabled = true,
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
  if (!seen) {
    return {
      show: false,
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

/**
 * Whether Continue may clear the saved notes: only the ones of this very
 * version. A newer offer that overwrote the pref meanwhile is left alone.
 */
export function mayClearNotes(storedText, version) {
  return parseStoredNotes(storedText)?.version === version;
}

/** The notes the page shows for `version`, in the user's language. */
export function whatsNewNotes(storedText, version, locale = "en") {
  const stored = parseStoredNotes(storedText);
  if (!stored || stored.version !== version || !stored.notes) return [];
  return notesFor(stored.notes, locale);
}
