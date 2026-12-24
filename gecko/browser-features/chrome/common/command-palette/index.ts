// SPDX-License-Identifier: MPL-2.0

import { getOwner, onCleanup, runWithOwner } from "solid-js";
import {
  noraComponent,
  NoraComponentBase,
} from "#features-chrome/utils/base.ts";
import { gestureActions } from "../mouse-gesture/utils/gestures.ts";
import { isEnabled } from "./config.ts";
import {
  COMMAND_PALETTE_TOGGLE_EVENT,
  requestPaletteToggle,
} from "./toggle.ts";

/**
 * Hune: a window starts with the palette's key alone. The palette, half a
 * megabyte of script with its word splitters, loads the first time it is
 * asked for (#357).
 */
@noraComponent(import.meta.hot)
export default class CommandPalette extends NoraComponentBase {
  init(): void {
    gestureActions.registerAction({
      name: "floorp-toggle-command-palette",
      fn: requestPaletteToggle,
    });

    const owner = getOwner();
    const stop = () =>
      window.removeEventListener(COMMAND_PALETTE_TOGGLE_EVENT, load);
    const load = async () => {
      if (!isEnabled()) return;
      // From here on the service listens to the event itself.
      stop();
      try {
        const { startCommandPalette } = await import("./start.ts");
        if (window.closed) return;
        runWithOwner(owner, startCommandPalette);
        requestPaletteToggle(window);
      } catch (error) {
        console.error("[command-palette] not loaded", error);
        window.addEventListener(COMMAND_PALETTE_TOGGLE_EVENT, load);
      }
    };
    window.addEventListener(COMMAND_PALETTE_TOGGLE_EVENT, load);
    onCleanup(stop);
  }
}
