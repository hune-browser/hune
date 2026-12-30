/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Full screen and the keys that ask for the interface (#137). While a page
// is in full screen the toolbars are collapsed: Ctrl+T (the launcher), Ctrl+L
// (the address field) and Ctrl+K (the palette) showed nothing. The window
// leaves full screen first, as other browsers do, and the key then does its
// usual work once the toolbars are back. Ctrl+L and F6 in the window's own
// full screen (F11) need nothing: Firefox shows the toolbox when the address
// field takes focus (`beforefocus`) and on F6 (`FullScreen._keyToggleCallback`).

export interface FullScreenDocument {
  fullscreenElement?: unknown;
  exitFullscreen?(): Promise<void> | void;
}

export interface FullScreenWindow {
  fullScreen?: boolean;
  gBrowser?: {
    selectedBrowser?: {
      contentDocument?: FullScreenDocument | null;
    } | null;
  };
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  setTimeout(handler: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** The longest the window waits for an exit that never reports back. */
export const EXIT_WAIT_MS = 600;

function pageDocument(win: FullScreenWindow): FullScreenDocument | null {
  try {
    return win.gBrowser?.selectedBrowser?.contentDocument ?? null;
  } catch {
    return null;
  }
}

/** Whether a page (requestFullscreen) is in full screen. */
export function inPageFullScreen(
  win: FullScreenWindow,
  doc: FullScreenDocument,
): boolean {
  return !!(pageDocument(win)?.fullscreenElement || doc.fullscreenElement);
}

/** Whether the window or a page is in full screen. */
export function inFullScreen(
  win: FullScreenWindow,
  doc: FullScreenDocument,
): boolean {
  return win.fullScreen === true || inPageFullScreen(win, doc);
}

function settled(
  win: FullScreenWindow,
  start: () => Promise<void> | void,
): Promise<void> {
  return new Promise((resolve) => {
    let timer = 0;
    const done = () => {
      win.clearTimeout(timer);
      resolve();
    };
    timer = win.setTimeout(done, EXIT_WAIT_MS);
    try {
      Promise.resolve(start()).then(done, done);
    } catch {
      done();
    }
  });
}

/**
 * Leaves full screen and resolves once the toolbars are back: the page's own
 * full screen first (its `exitFullscreen` promise), then the window's (the
 * `fullscreen` event, which Firefox handles first to bring its toolbars
 * back), each bounded by `EXIT_WAIT_MS`.
 */
export async function leaveFullScreen(
  win: FullScreenWindow,
  doc: FullScreenDocument,
): Promise<void> {
  const exits: FullScreenDocument[] = [];
  const content = pageDocument(win);
  if (content?.fullscreenElement) exits.push(content);
  if (doc.fullscreenElement) exits.push(doc);
  for (const d of exits) await settled(win, () => d.exitFullscreen?.());
  if (win.fullScreen !== true) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      win.removeEventListener("fullscreen", done);
      win.clearTimeout(timer);
      resolve();
    };
    const timer = win.setTimeout(done, EXIT_WAIT_MS);
    win.addEventListener("fullscreen", done);
    try {
      win.fullScreen = false;
    } catch {
      done();
    }
  });
}

export type PaletteKey = "open" | "leave-then-open" | "firefox";

/**
 * What Ctrl+K does: with the palette off the key is Firefox's, in any
 * window; with it on, the palette opens, after the window has left full
 * screen when it is in it.
 */
export function paletteKey(
  paletteEnabled: boolean,
  fullScreen: boolean,
): PaletteKey {
  if (!paletteEnabled) return "firefox";
  return fullScreen ? "leave-then-open" : "open";
}
