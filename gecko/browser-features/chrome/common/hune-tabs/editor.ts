/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The folder editor (design/refonte/09-folders.html): a popover beside the
// folder it edits, with its name, its colour (nine presets, or any colour
// from a hue strip and a hex field, with no system dialog) and its icon
// (the space set). Enter saves, Escape cancels. Each change is shown at
// once through `preview`.

import { tr } from "../hune-theme/locale.ts";
import { iconSvg } from "../hune-spaces/dialog.ts";
import { editorPlace } from "./folders.ts";
import {
  FOLDER_COLORS,
  FOLDER_ICONS,
  type FolderLook,
  hexHue,
  hueHex,
  NO_ICON,
  normalHex,
} from "./looks.ts";

const XHTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";
export const EDITOR_ID = "hune-folder-editor";

/** Hune's icons for folders that are not in the space set (24 px grid). */
export const FOLDER_PATH =
  "M3.5 7A2 2 0 0 1 5.5 5h3.9l2.1 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z";
export const FOLDER_PLUS_PATH = `${FOLDER_PATH}M12 10.2v5.6M9.2 13h5.6`;
export const CLOSE_PATH = "M7 7l10 10M17 7 7 17";
/** "No icon": a circle crossed out. */
export const NO_ICON_PATH =
  "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.3 17.7 17.7 6.3";

/** An SVG of one path, drawn with the stroke of the space icons. */
export function pathSvg(doc: Document, d: string): SVGSVGElement {
  const svg = doc.createElementNS(SVG, "svg") as SVGSVGElement;
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}

export interface FolderDraft {
  name: string;
  look: FolderLook;
}

export interface EditorOptions {
  mode: "create" | "edit";
  draft: FolderDraft;
  /** The row the popover opens beside (a folder, or a tab for a new one). */
  anchor: Element | null;
  /** A click outside keeps the choices (a folder that already exists). */
  outsideSaves?: boolean;
  /** Called on every change, to show it on the folder. */
  preview?: (draft: FolderDraft) => void;
}

let closeOpen: (() => void) | null = null;

function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(doc: Document, cls: string, text?: string) {
  const b = h(doc, "button", cls, text);
  b.type = "button";
  return b;
}

/** Opens the editor; resolves with the choices, or null when cancelled. */
export function openFolderEditor(
  doc: Document,
  options: EditorOptions,
): Promise<FolderDraft | null> {
  closeOpen?.();
  const win = doc.defaultView!;
  const opener = doc.activeElement as HTMLElement | null;
  return new Promise((resolve) => {
    let look: FolderLook = { ...options.draft.look };
    let custom = !FOLDER_COLORS.includes(look.color);

    const overlay = h(doc, "div");
    overlay.id = EDITOR_ID;
    const card = h(doc, "form", "hfe-card");
    card.style.setProperty(
      "--hfe-wheel",
      `conic-gradient(from 90deg, ${[...FOLDER_COLORS, FOLDER_COLORS[0]]})`,
    );
    card.style.setProperty(
      "--hfe-hues",
      `linear-gradient(90deg, ${[0, 60, 120, 180, 240, 300, 359].map(hueHex)})`,
    );
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("autocomplete", "off");

    const head = h(doc, "div", "hfe-head");
    const badge = h(doc, "span", "hfe-badge");
    const title = h(
      doc,
      "h2",
      "hfe-title",
      options.mode === "create" ? tr("New folder") : tr("Edit folder"),
    );
    title.id = "hfe-title";
    card.setAttribute("aria-labelledby", title.id);
    const close = button(doc, "hfe-close");
    close.title = tr("Close");
    close.setAttribute("aria-label", tr("Close"));
    close.append(pathSvg(doc, CLOSE_PATH));
    head.append(badge, title, close);

    const nameInput = h(doc, "input", "hfe-name");
    nameInput.type = "text";
    nameInput.maxLength = 60;
    nameInput.value = options.draft.name;
    nameInput.placeholder = tr("Name");
    nameInput.setAttribute("aria-label", tr("Name"));

    const colorLabel = h(doc, "p", "hfe-label", tr("Colour"));
    const colors = h(doc, "div", "hfe-colors");
    colors.setAttribute("role", "radiogroup");
    colors.setAttribute("aria-label", tr("Colour"));
    const customBox = h(doc, "div", "hfe-custom");
    const hue = h(doc, "input", "hfe-hue");
    hue.type = "range";
    hue.min = "0";
    hue.max = "359";
    hue.setAttribute("aria-label", tr("Hue"));
    const hex = h(doc, "input", "hfe-hex");
    hex.type = "text";
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.setAttribute("aria-label", tr("Colour code"));
    customBox.append(hue, hex);

    const iconLabel = h(doc, "p", "hfe-label", tr("Icon"));
    const icons = h(doc, "div", "hfe-icons");
    icons.setAttribute("role", "radiogroup");
    icons.setAttribute("aria-label", tr("Icon"));

    const actions = h(doc, "div", "hfe-actions");
    const cancel = button(doc, "hfe-cancel", tr("Cancel"));
    const ok = h(
      doc,
      "button",
      "hfe-ok",
      options.mode === "create" ? tr("Create") : tr("Save"),
    );
    ok.type = "submit";
    actions.append(cancel, ok);

    card.append(
      head,
      nameInput,
      colorLabel,
      colors,
      customBox,
      iconLabel,
      icons,
      actions,
    );
    overlay.append(card);

    const draft = (): FolderDraft => ({
      name: nameInput.value.trim() || tr("New folder"),
      look,
    });
    const radio = (b: Element, on: boolean) =>
      b.setAttribute("aria-checked", String(on));

    const paint = (fromHex = false) => {
      card.style.setProperty("--hune-folder", look.color);
      badge.replaceChildren(
        look.icon === NO_ICON
          ? pathSvg(doc, FOLDER_PATH)
          : iconSvg(doc, look.icon),
      );
      for (const b of colors.children) {
        const key = (b as HTMLElement).dataset.color;
        radio(b, key === "custom" ? custom : !custom && key === look.color);
      }
      customBox.hidden = !custom;
      hue.value = String(hexHue(look.color));
      if (!fromHex) hex.value = look.color.toUpperCase();
      for (const b of icons.children) {
        radio(b, (b as HTMLElement).dataset.icon === look.icon);
      }
      options.preview?.(draft());
    };

    for (const color of FOLDER_COLORS) {
      const b = button(doc, "hfe-color");
      b.setAttribute("role", "radio");
      b.dataset.color = color;
      b.title = color.toUpperCase();
      b.setAttribute("aria-label", color.toUpperCase());
      b.style.setProperty("--swatch", color);
      b.addEventListener("click", () => {
        custom = false;
        look = { ...look, color };
        paint();
      });
      colors.append(b);
    }
    const other = button(doc, "hfe-color hfe-color-custom");
    other.setAttribute("role", "radio");
    other.dataset.color = "custom";
    other.title = tr("Other colour");
    other.setAttribute("aria-label", tr("Other colour"));
    other.addEventListener("click", () => {
      custom = true;
      paint();
      hue.focus();
    });
    colors.append(other);

    hue.addEventListener("input", () => {
      look = { ...look, color: hueHex(Number(hue.value)) };
      paint();
    });
    hex.addEventListener("input", () => {
      const color = normalHex(hex.value);
      hex.toggleAttribute("invalid", !color);
      if (!color) return;
      look = { ...look, color };
      paint(true);
    });

    for (const key of [NO_ICON, ...FOLDER_ICONS]) {
      const b = button(doc, "hfe-icon");
      b.setAttribute("role", "radio");
      b.dataset.icon = key;
      b.title = key === NO_ICON
        ? tr("No icon")
        : tr(key.charAt(0).toUpperCase() + key.slice(1));
      b.setAttribute("aria-label", b.title);
      b.append(
        key === NO_ICON ? pathSvg(doc, NO_ICON_PATH) : iconSvg(doc, key),
      );
      b.addEventListener("click", () => {
        look = { ...look, icon: key };
        paint();
      });
      icons.append(b);
    }
    nameInput.addEventListener("input", () => options.preview?.(draft()));

    let closed = false;
    const finish = (result: FolderDraft | null) => {
      if (closed) return;
      closed = true;
      closeOpen = null;
      doc.removeEventListener("keydown", onKey, true);
      win.removeEventListener("resize", onOutside);
      overlay.classList.add("closing");
      win.setTimeout(() => overlay.remove(), 160);
      if (opener?.isConnected) opener.focus();
      resolve(result);
    };
    closeOpen = () => finish(null);
    const onOutside = () => finish(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
        return;
      }
      if (e.key === "Tab") {
        const items = [...card.querySelectorAll<HTMLElement>("input, button")]
          .filter((x) => x.getClientRects().length);
        const first = items[0], last = items[items.length - 1];
        const active = doc.activeElement;
        if (e.shiftKey && (active === first || !card.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey && (active === last || !card.contains(active))
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    doc.addEventListener("keydown", onKey, true);
    win.addEventListener("resize", onOutside);
    cancel.addEventListener("click", () => finish(null));
    close.addEventListener("click", () => finish(null));
    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) finish(options.outsideSaves ? draft() : null);
    });
    card.addEventListener("submit", (e) => {
      e.preventDefault();
      finish(draft());
    });

    paint();
    (doc.body ?? doc.documentElement)?.append(overlay);
    const box = card.getBoundingClientRect();
    const place = editorPlace(
      options.anchor?.getBoundingClientRect() ??
        { left: 0, right: 0, top: 0, width: 0 },
      { width: box.width, height: box.height },
      { width: win.innerWidth, height: win.innerHeight },
    );
    card.style.left = `${place.left}px`;
    card.style.top = `${place.top}px`;
    nameInput.focus();
    nameInput.select();
  });
}

/** Closes an open editor, as a cancel. */
export function closeFolderEditor(): void {
  closeOpen?.();
}
