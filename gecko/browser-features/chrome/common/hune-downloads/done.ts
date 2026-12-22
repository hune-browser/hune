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
  /** Downloads already announced (or finished before this window looked). */
  announced: ReadonlySet<unknown>;
  /** Firefox's downloads panel is open: it shows the end itself. */
  panelOpen: boolean;
  /** This window is the one the user is in. */
  active: boolean;
  /** This window is a private one. */
  privateWindow: boolean;
}

/**
 * A finished download gets a message ("report.pdf downloaded - Open") only
 * once, only in the window the user is in, never between a private download
 * and a normal window, and never while the downloads panel is open (the
 * panel already shows it done).
 */
export function announces(
  d: DownloadState,
  self: unknown,
  c: Context,
): boolean {
  return d.succeeded && d.path !== "" && !c.announced.has(self) &&
    !c.panelOpen && c.active && d.isPrivate === c.privateWindow;
}

/** The file's name, from its path (either separator). */
export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
