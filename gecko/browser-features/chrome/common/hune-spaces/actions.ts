/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The sidebar's head: icon buttons other features add at the end of the
// "New tab" row (v0.9 P2, for P3's new folder button). Re-exported by
// api.ts; no browser global here, so it is tested under Deno.

/** The icon buttons at the end of the "New tab" row, the sidebar's head. */
export const SIDEBAR_ACTIONS_ID = "hune-sidebar-actions";

/** An icon button another feature puts in the sidebar's head (P3: folders). */
export interface SidebarAction {
  id: string;
  /** Its tooltip and accessible name, read each time the pointer comes. */
  label: () => string;
  /** Its icon, drawn in the button (an SVG of Hune's set, 16 px). */
  icon: Element;
  run: (e: Event) => void;
}

/**
 * Adds an icon button at the end of the "New tab" row, in the order the
 * calls come. The row is drawn by sidebar.css; with no action left it
 * takes no room. Works before or after the sidebar is built (the tab strip
 * exists when chrome features start). Returns the function that removes
 * the button.
 */
export function addSidebarAction(
  doc: Document,
  action: SidebarAction,
): () => void {
  const strip = doc.getElementById("tabbrowser-tabs");
  if (!strip) return () => {};
  let box = doc.getElementById(SIDEBAR_ACTIONS_ID);
  if (!box) {
    box = doc.createElement("div");
    box.id = SIDEBAR_ACTIONS_ID;
    // The tab strip opens a tab on a double click in its empty room and
    // starts a drag on a press: neither for these buttons.
    for (const type of ["mousedown", "click", "dblclick"]) {
      box.addEventListener(type, (e) => e.stopPropagation());
    }
    strip.prepend(box);
  }
  const button = doc.createElement("button");
  button.id = action.id;
  button.className = "hune-sidebar-action";
  const name = () => {
    const text = action.label();
    button.title = text;
    button.setAttribute("aria-label", text);
  };
  name();
  button.append(action.icon);
  button.addEventListener("mouseenter", name);
  button.addEventListener("click", action.run);
  box.append(button);
  return () => {
    button.remove();
    if (box && !box.childElementCount) box.remove();
  };
}
