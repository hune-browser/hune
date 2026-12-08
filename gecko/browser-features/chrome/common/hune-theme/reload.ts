/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Where the reload button sits (RC10, C3; Settings > Layout): on the left,
// always visible (default); in the address field, shown on hover; or
// hidden (F5 and Ctrl+R still reload). The root gets hune-reload and
// topbar.css shows or hides each button.

export const RELOAD_PREF = "hune.topbar.reload";
export const RELOAD_ATTR = "hune-reload";
export const URLBAR_RELOAD_ID = "hune-urlbar-reload";

export type ReloadPlace = "left" | "urlbar" | "hidden";

/** The reload button's place; anything unknown is the default, left. */
export function parseReloadPlace(value: unknown): ReloadPlace {
  return value === "urlbar" || value === "hidden" ? value : "left";
}

/** Starts following the setting; returns the function that stops it. */
export function reloadButton(doc: Document): () => void {
  const root = doc.documentElement as Element;
  const button = doc.createXULElement("hbox");
  button.id = URLBAR_RELOAD_ID;
  button.className = "urlbar-page-action";
  button.setAttribute("role", "button");
  const image = doc.createXULElement("image");
  image.className = "urlbar-icon";
  button.append(image);
  // Beside the page actions, not among them: Firefox hides those while
  // the field holds no page address (a new tab, an address being typed).
  doc.getElementById("page-action-buttons")?.before(button);
  const onReload = (e: Event) => {
    if (e.type === "mousedown" && (e as MouseEvent).button !== 0) return;
    if (e.type === "keypress") {
      const k = (e as KeyboardEvent).key;
      if (k !== "Enter" && k !== " ") return;
    }
    e.preventDefault();
    e.stopPropagation();
    (doc.getElementById("Browser:Reload") as
      | XULElement & {
        doCommand?: () => void;
      }
      | null)?.doCommand?.();
  };
  button.addEventListener("mousedown", onReload);
  button.addEventListener("keypress", onReload);
  // Firefox's own words for the button, in the window's language (read
  // when the pointer comes: Fluent fills them after the window opens).
  const label = () => {
    const words = doc.getElementById("reload-button")?.getAttribute(
      "tooltiptext",
    );
    if (words) button.setAttribute("tooltiptext", words);
  };
  button.addEventListener("mouseover", label);
  const apply = () => {
    root.setAttribute(
      RELOAD_ATTR,
      parseReloadPlace(Services.prefs.getStringPref(RELOAD_PREF, "left")),
    );
  };
  const observer = { observe: apply };
  Services.prefs.addObserver(RELOAD_PREF, observer);
  apply();
  return () => {
    Services.prefs.removeObserver(RELOAD_PREF, observer);
    button.remove();
    root.removeAttribute(RELOAD_ATTR);
  };
}
