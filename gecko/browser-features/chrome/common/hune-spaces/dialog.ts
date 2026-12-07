/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The space card: a floating card over a blurred window, to create a space
// or edit one. It is the only editor of a space (RC6, B4): what the space is
// for (new space only; it suggests an icon and a colour), a name, an icon, a
// colour (a preset or a free "#RRGGBB"), the theme (a tint only, plain or
// gradient, with or without the glow), and for a new space whether it keeps
// its own cookies and sign-ins.

import { tr } from "../hune-theme/locale.ts";
import {
  COLORS,
  colorValue,
  ICONS,
  lookForPurpose,
  PURPOSES,
  type SpaceLook,
} from "./looks.ts";
import { fromFlat } from "../hune-space-theme/model.ts";
import {
  freeColor,
  THEME_KINDS,
  type ThemeKind,
  themeKind,
  withTheme,
} from "./card.ts";

export { freeColor, THEME_KINDS, type ThemeKind, themeKind, withTheme };

const XHTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";
/** Icons of the switcher itself, not offered for a space. */
const UI_ICONS: Record<string, string> = {
  plus: "M12 6v12M6 12h12",
  // Two stacked sheets: "spaces", before the space bar's name.
  layers: "M12 3.75l9 4.5-9 4.5-9-4.5zM3 12.75l9 4.5 9-4.5",
};
export const DIALOG_ID = "hune-space-card";

let closeOpenCard: (() => void) | null = null;

const label = (key: string) => tr(key.charAt(0).toUpperCase() + key.slice(1));

export interface SpaceCardResult {
  name: string;
  look: SpaceLook;
  ownCookies: boolean;
}

export interface SpaceCardOptions {
  mode: "create" | "edit";
  name: string;
  look: SpaceLook;
  /** What has the focus when the card opens: the name (default) or the icons. */
  focus?: "name" | "icon";
}

/** An SVG of one of Hune's icons. */
export function iconSvg(doc: Document, key: string): SVGSVGElement {
  const svg = doc.createElementNS(SVG, "svg") as SVGSVGElement;
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(SVG, "path");
  path.setAttribute("d", ICONS[key] ?? UI_ICONS[key] ?? ICONS.gust);
  svg.append(path);
  return svg;
}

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

/** Opens the card; resolves with the choices, or null when cancelled. */
export function openSpaceCard(
  doc: Document,
  options: SpaceCardOptions,
): Promise<SpaceCardResult | null> {
  // One card at a time: an open one is cancelled.
  closeOpenCard?.();
  const opener = doc.activeElement as HTMLElement | null;
  return new Promise((resolve) => {
    let look: SpaceLook = { ...options.look };
    // Until the user picks an icon or a colour, the purpose chooses them.
    let iconTouched = options.mode === "edit";
    let colorTouched = options.mode === "edit";
    let glowOn = fromFlat(look.theme)?.glow ?? true;
    let hexOpen = false;

    const overlay = h(doc, "div");
    overlay.id = DIALOG_ID;
    const card = h(doc, "form", "hsc-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("autocomplete", "off");

    const head = h(doc, "div", "hsc-head");
    const badge = h(doc, "span", "hsc-badge");
    const title = h(
      doc,
      "h2",
      "hsc-title",
      options.mode === "create" ? tr("New space") : tr("Edit space"),
    );
    title.id = "hsc-title";
    card.setAttribute("aria-labelledby", title.id);
    head.append(badge, title);

    const nameInput = h(doc, "input", "hsc-name");
    nameInput.type = "text";
    nameInput.maxLength = 40;
    nameInput.value = options.name;
    nameInput.placeholder = tr("Name");
    nameInput.setAttribute("aria-label", tr("Name"));

    const purposeLabel = h(doc, "p", "hsc-label", tr("What is it for?"));
    const purposes = h(doc, "div", "hsc-purposes");
    purposes.setAttribute("role", "radiogroup");
    purposes.setAttribute("aria-label", tr("What is it for?"));

    const iconLabel = h(doc, "p", "hsc-label", tr("Icon"));
    const icons = h(doc, "div", "hsc-icons");
    icons.setAttribute("role", "radiogroup");
    icons.setAttribute("aria-label", tr("Icon"));

    const colorLabel = h(doc, "p", "hsc-label", tr("Colour"));
    const colors = h(doc, "div", "hsc-colors");
    colors.setAttribute("role", "radiogroup");
    colors.setAttribute("aria-label", tr("Colour"));

    // A free colour: the last swatch opens a field for "#RRGGBB".
    const custom = h(doc, "button", "hsc-color hsc-color-custom");
    custom.type = "button";
    custom.setAttribute("role", "radio");
    custom.setAttribute("aria-label", tr("Custom colour"));
    custom.title = tr("Custom colour");
    const hexRow = h(doc, "label", "hsc-hex-row");
    const hexDot = h(doc, "span", "hsc-hex-dot");
    const hexInput = h(doc, "input", "hsc-hex");
    hexInput.type = "text";
    hexInput.maxLength = 7;
    hexInput.spellcheck = false;
    hexInput.placeholder = "#E0763A";
    hexInput.setAttribute("aria-label", tr("Hex colour"));
    hexRow.append(hexDot, hexInput);

    const themeLabel = h(doc, "p", "hsc-label", tr("Theme"));
    const themeRow = h(doc, "div", "hsc-theme");
    const kinds = h(doc, "div", "hsc-seg");
    kinds.setAttribute("role", "radiogroup");
    kinds.setAttribute("aria-label", tr("Theme"));
    const kindLabel: Record<ThemeKind, string> = {
      none: "Tint",
      plain: "Plain",
      gradient: "Gradient",
    };
    for (const kind of THEME_KINDS) {
      const b = h(doc, "button", "", tr(kindLabel[kind]));
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.key = kind;
      b.addEventListener("click", () => {
        look = withTheme(look, kind, glowOn);
        paint();
      });
      kinds.append(b);
    }
    const glow = h(doc, "button", "hsc-switch");
    glow.type = "button";
    glow.setAttribute("role", "switch");
    glow.append(h(doc, "span", "", tr("Glow")), h(doc, "i"));
    glow.addEventListener("click", () => {
      glowOn = !glowOn;
      look = withTheme(look, themeKind(look), glowOn);
      paint();
    });
    themeRow.append(kinds, glow);

    const own = h(doc, "label", "hsc-own");
    const ownBox = h(doc, "input");
    ownBox.type = "checkbox";
    ownBox.checked = Services.prefs.getBoolPref(
      "hune.spaces.ownContainer",
      true,
    );
    const ownText = h(doc, "span");
    ownText.append(
      h(doc, "strong", "", tr("Its own cookies and sign-ins")),
      h(
        doc,
        "span",
        "hsc-hint",
        tr("Sites in this space do not see the others' sessions."),
      ),
    );
    own.append(ownBox, ownText);

    const actions = h(doc, "div", "hsc-actions");
    const cancel = h(doc, "button", "hsc-cancel", tr("Cancel"));
    cancel.type = "button";
    const ok = h(
      doc,
      "button",
      "hsc-ok",
      options.mode === "create" ? tr("Create") : tr("Save"),
    );
    ok.type = "submit";
    actions.append(cancel, ok);

    card.append(head, nameInput);
    // What a space is for only helps to start one.
    if (options.mode === "create") card.append(purposeLabel, purposes);
    card.append(
      iconLabel,
      icons,
      colorLabel,
      colors,
      hexRow,
      themeLabel,
      themeRow,
    );
    if (options.mode === "create") card.append(own);
    card.append(actions);
    overlay.append(card);

    const radio = (b: Element, on: boolean) =>
      b.setAttribute("aria-checked", String(on));

    function paint(): void {
      const color = colorValue(look.color);
      card.style.setProperty("--hsc-color", color);
      badge.replaceChildren(iconSvg(doc, look.icon));
      for (const b of purposes.children) {
        radio(b, (b as HTMLElement).dataset.key === look.purpose);
      }
      for (const b of icons.children) {
        radio(b, (b as HTMLElement).dataset.key === look.icon);
      }
      const free = !(look.color in COLORS);
      for (const b of colors.children) {
        const key = (b as HTMLElement).dataset.key;
        radio(b, key ? key === look.color : free);
      }
      if (free) custom.style.setProperty("--swatch", color);
      else custom.style.removeProperty("--swatch");
      hexRow.hidden = !free && !hexOpen;
      hexRow.style.setProperty("--swatch", color);
      if (doc.activeElement !== hexInput) {
        hexInput.value = color;
        hexInput.removeAttribute("invalid");
      }
      const kind = themeKind(look);
      for (const b of kinds.children) {
        radio(b, (b as HTMLElement).dataset.key === kind);
      }
      glow.setAttribute("aria-checked", String(glowOn));
      glow.hidden = kind === "none";
    }

    function setColor(color: string): void {
      colorTouched = true;
      look = { ...look, color };
      // A theme follows the colour.
      const kind = themeKind(look);
      if (kind !== "none") look = withTheme(look, kind, glowOn);
      paint();
    }

    for (const [key, text] of PURPOSES) {
      const b = h(doc, "button", "hsc-chip", tr(text));
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.key = key;
      b.addEventListener("click", () => {
        const suggested = lookForPurpose(key);
        look = {
          ...look,
          purpose: key,
          icon: iconTouched ? look.icon : suggested.icon,
          color: colorTouched ? look.color : suggested.color,
        };
        if (!nameInput.value.trim() || nameInput.dataset.suggested === "true") {
          nameInput.value = key === "other" ? "" : tr(text);
          nameInput.dataset.suggested = "true";
        }
        paint();
      });
      purposes.append(b);
    }
    for (const key of Object.keys(ICONS)) {
      const b = h(doc, "button", "hsc-icon");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", label(key));
      b.title = label(key);
      b.dataset.key = key;
      b.append(iconSvg(doc, key));
      b.addEventListener("click", () => {
        iconTouched = true;
        look = { ...look, icon: key };
        paint();
      });
      icons.append(b);
    }
    for (const [key, value] of Object.entries(COLORS)) {
      const b = h(doc, "button", "hsc-color");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", label(key));
      b.title = label(key);
      b.dataset.key = key;
      b.style.setProperty("--swatch", value);
      b.addEventListener("click", () => {
        hexOpen = false;
        setColor(key);
      });
      colors.append(b);
    }
    colors.append(custom);
    custom.addEventListener("click", () => {
      hexOpen = true;
      paint();
      hexInput.focus();
      hexInput.select();
    });
    hexInput.addEventListener("input", () => {
      const hex = freeColor(hexInput.value);
      hexInput.toggleAttribute("invalid", !hex);
      if (hex) setColor(hex);
    });
    nameInput.addEventListener("input", () => {
      nameInput.dataset.suggested = "false";
    });

    let closed = false;
    const close = (result: SpaceCardResult | null) => {
      if (closed) return;
      closed = true;
      closeOpenCard = null;
      doc.removeEventListener("keydown", onKey, true);
      overlay.classList.add("closing");
      doc.defaultView?.setTimeout(() => overlay.remove(), 160);
      if (opener?.isConnected) opener.focus();
      resolve(result);
    };
    closeOpenCard = () => close(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(null);
        return;
      }
      // The card is modal: Tab stays inside it.
      if (e.key === "Tab") {
        const items = [...card.querySelectorAll<HTMLElement>(
          "input, button",
        )].filter((x) => !x.hidden && x.getClientRects().length);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = doc.activeElement;
        if (e.shiftKey && (active === first || !card.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !card.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    doc.addEventListener("keydown", onKey, true);
    cancel.addEventListener("click", () => close(null));
    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) close(null);
    });
    card.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = nameInput.value.trim() ||
        tr(PURPOSES.find(([k]) => k === look.purpose)?.[1] ?? "New space");
      close({ name, look, ownCookies: ownBox.checked });
    });

    paint();
    (doc.body ?? doc.documentElement)?.append(overlay);
    const chosenIcon = icons.querySelector<HTMLElement>(
      "[aria-checked='true']",
    );
    if (options.focus === "icon" && chosenIcon) chosenIcon.focus();
    else {
      nameInput.focus();
      nameInput.select();
    }
  });
}
