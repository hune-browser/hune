/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Full screen and the keys that ask for the interface (#137). While a page
// is in full screen the toolbars are collapsed: Ctrl+T (the launcher), Ctrl+L
// (the address field), Ctrl+K (the palette) and F6 showed nothing. The window
// leaves full screen when one of them is pressed, as other browsers do, and
// the key then does its usual work in the window that is back.

export interface FullScreenKey {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/**
 * Whether a key asks for the interface: Ctrl (Cmd on macOS) with T, L or K,
 * or F6 alone. Plain, with Alt or with Shift: no.
 */
export function asksForInterface(e: FullScreenKey, mac = false): boolean {
  if (e.altKey || e.shiftKey) return false;
  if (e.key === "F6") return true;
  const accel = mac ? e.metaKey === true : e.ctrlKey === true;
  if (!accel) return false;
  const key = String(e.key).toLowerCase();
  return key === "t" || key === "l" || key === "k";
}

export interface FullScreenWindow {
  fullScreen?: boolean;
  gBrowser?: {
    selectedBrowser?: {
      contentDocument?: Document & { fullscreenElement?: Element | null };
    } | null;
  };
}

/**
 * Leaves full screen: the page's own (requestFullscreen) first, then the
 * window's. Returns whether the window was in full screen at all.
 */
export function leaveFullScreen(win: FullScreenWindow, doc: Document): boolean {
  let was = win.fullScreen === true;
  try {
    const content = win.gBrowser?.selectedBrowser?.contentDocument;
    if (content?.fullscreenElement) {
      was = true;
      void content.exitFullscreen?.();
    }
  } catch { /* the page is going away */ }
  try {
    if (doc.fullscreenElement) {
      was = true;
      void doc.exitFullscreen?.();
    }
  } catch { /* not allowed */ }
  try {
    if (win.fullScreen) win.fullScreen = false;
  } catch { /* not allowed */ }
  return was;
}
