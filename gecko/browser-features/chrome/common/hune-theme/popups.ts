/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// While a menu or a panel is open the chrome under it shows no hover
// (RC6, O5): the root carries hune-popup-open and overlays.css drops the
// hover look of the rows and buttons, so nothing seems to answer the
// pointer but the menu. Tooltips do not count, nor the hover previews of a
// tab or a folder: they are panels, and counting them made the tab preview
// hide itself (folders.css hides the previews while a popup is open) half a
// second after it showed, for as long as it stayed open (RC11, D1).

export const POPUP_OPEN_ATTR = "hune-popup-open";

/** Firefox's hover previews: panels that follow the pointer, not hold it. */
export const HOVER_PREVIEWS = ["tab-preview-panel", "tabgroup-preview-panel"];

/** Whether an opened element is a menu or panel that holds the pointer. */
export function holdsPointer(
  el: { localName?: string; id?: string } | null,
): boolean {
  const name = el?.localName ?? "";
  if (HOVER_PREVIEWS.includes(el?.id ?? "")) return false;
  return name === "menupopup" || name === "panel";
}

/** Starts following; returns the function that stops it. */
export function popupOpenMark(doc: Document): () => void {
  const open = new Set<EventTarget>();
  const sync = () =>
    doc.documentElement?.toggleAttribute(POPUP_OPEN_ATTR, open.size > 0);
  const onShown = (e: Event) => {
    const t = (e as Event & { composedTarget?: EventTarget }).composedTarget ??
      e.target;
    if (!holdsPointer(t as Element)) return;
    open.add(t!);
    sync();
  };
  const onHidden = (e: Event) => {
    const t = (e as Event & { composedTarget?: EventTarget }).composedTarget ??
      e.target;
    if (!open.delete(t!)) return;
    sync();
  };
  doc.addEventListener("popupshown", onShown, true);
  doc.addEventListener("popuphidden", onHidden, true);
  return () => {
    doc.removeEventListener("popupshown", onShown, true);
    doc.removeEventListener("popuphidden", onHidden, true);
    doc.documentElement?.removeAttribute(POPUP_OPEN_ATTR);
  };
}
