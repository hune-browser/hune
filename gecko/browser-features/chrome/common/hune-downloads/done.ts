/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export interface DownloadState {
  succeeded: boolean;
  /** The file's path on disk; empty when the download has none. */
  path: string;
  /** The download was made in a private window. */
  isPrivate: boolean;
}

export interface Context {
  /** Firefox's downloads panel is open: it shows the end itself. */
  panelOpen: boolean;
  /** This window is the one the user is in. */
  active: boolean;
  /** This window is a private one. */
  privateWindow: boolean;
}

/**
 * True the first time a download is seen finished, and records it. A
 * download that was finished when the list was read (the ones of an earlier
 * session) is recorded by `known.add` when it is added, so a later change of
 * one of its properties (its size, "file exists") never counts as an end.
 */
export function firstFinish(
  known: WeakSet<object>,
  self: object,
  succeeded: boolean,
): boolean {
  if (!succeeded || known.has(self)) return false;
  known.add(self);
  return true;
}

/**
 * A download that just finished gets a message ("report.pdf downloaded -
 * Open") only in the window the user is in, never between a private download
 * and a normal window, and never while the downloads panel is open (the
 * panel already shows it done).
 */
export function announces(d: DownloadState, c: Context): boolean {
  return d.succeeded && d.path !== "" && !c.panelOpen && c.active &&
    d.isPrivate === c.privateWindow;
}

/** The file's name, from its path (either separator). */
export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
