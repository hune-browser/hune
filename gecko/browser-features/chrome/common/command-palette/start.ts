// SPDX-License-Identifier: MPL-2.0

import { onCleanup } from "@nora/solid-xul";
import { commandPaletteService } from "./service.ts";
import { mountCommandPalette } from "./mount.ts";
import style from "./style.css?inline";

/** The palette itself, in the owner of the feature (index.ts). */
export function startCommandPalette(): void {
  // Inject styles (idempotent)
  if (!document.getElementById("command-palette-style")) {
    const styleEl = document.createElement("style");
    styleEl.id = "command-palette-style";
    styleEl.textContent = style;
    document.head?.appendChild(styleEl);
  }

  // Attach before rendering, and release this controller on component HMR.
  commandPaletteService.attachToWindow(window);
  onCleanup(() => commandPaletteService.detachFromWindow(window));

  // Render the palette overlay
  const mainWindow = document.getElementById("main-window");
  if (mainWindow) {
    mountCommandPalette(mainWindow);
  }
}
