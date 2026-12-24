// SPDX-License-Identifier: MPL-2.0

export const COMMAND_PALETTE_TOGGLE_EVENT = "floorp-command-palette-toggle";

/**
 * Keyboard shortcut controllers can execute an action registered in another
 * window's realm. Route the request to the target instead of capturing a
 * service.
 */
export function requestPaletteToggle(win: Window): void {
  if (win.closed) return;
  win.dispatchEvent(new Event(COMMAND_PALETTE_TOGGLE_EVENT));
}
