/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The space card: a floating card over a blurred window, to create a space
// or edit one. It is the only editor of a space (RC6, B4): what the space is
// for (new space only; it suggests an icon and a colour), a name, an icon, a
// colour (a preset or a free "#RRGGBB"), the background of the window
// (none, plain, or a gradient of two or three colours at an angle; RC10,
// B1), the glow on its own switch, a preview of the result, and for a new
// space whether it keeps its own cookies and sign-ins.

import { tr } from "../hune-theme/locale.ts";
import {
  COLORS,
  colorValue,
  ICONS,
  lookForPurpose,
  PURPOSES,
  type SpaceLook,
} from "./looks.ts";
import {
  DIRECTIONS,
  fromFlat,
  MAX_STOPS,
  mix,
  resolve as resolveTheme,
} from "../hune-space-theme/model.ts";
import {
  addStop,
  angleAt,
  angleOf,
  freeColor,
  glowOf,
  gradientColors,
  removeStop,
  setAngle,
  setStop,
  THEME_KINDS,
  type ThemeKind,
  themeKind,
  wheelColor,
  wheelPoint,
  wheelValueOf,
  withBrightness,
  withTheme,
} from "./card.ts";
import { hexToHsv, hsvToHex } from "../hune-space-theme/model.ts";

export { freeColor, glowOf, THEME_KINDS, type ThemeKind, themeKind, withTheme };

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
  /** Editing: whether the space has its own cookies (said, not changed). */
  ownCookies?: boolean;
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
    let glowOn = glowOf(look);
    let hexOpen = false;
    /** The gradient colour the swatches edit; 0 is the space's own. */
    let stopIndex = 0;
    /** The hue and saturation of the colour edited, kept for a black. */
    let lastHue = { hue: 0, sat: 0 };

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

    // The theme (RC10, B1): plain, a gradient, or only the panel's
    // background tinted; the glow is its own switch in each.
    const themeLabel = h(doc, "p", "hsc-label", tr("Theme"));
    const themeRow = h(doc, "div", "hsc-theme");
    const kinds = h(doc, "div", "hsc-seg");
    kinds.setAttribute("role", "radiogroup");
    kinds.setAttribute("aria-label", tr("Theme"));
    const kindLabel: Record<ThemeKind, string> = {
      plain: "Plain",
      gradient: "Gradient",
      none: "Background",
    };
    for (const kind of THEME_KINDS) {
      const b = h(doc, "button", "", tr(kindLabel[kind]));
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.key = kind;
      b.addEventListener("click", () => {
        look = withTheme(look, kind, glowOn);
        if (kind !== "gradient") stopIndex = 0;
        paint();
      });
      kinds.append(b);
    }

    // A gradient's colours (RC14, P2): a colour wheel, hue around and
    // saturation from the centre, with one round dot per colour. Dragging a
    // dot recolours its colour; a press on the wheel brings the selected
    // dot there; the arrow keys move the focused dot. The swatches under the
    // wheel set the selected colour at once, "+" adds a colour, "Remove"
    // takes the selected one out.
    const stopNames = ["First colour", "Second colour", "Third colour"];
    const stopsRow = h(doc, "div", "hsc-stops");
    const wheel = h(doc, "div", "hsc-wheel");
    wheel.setAttribute("role", "group");
    wheel.setAttribute("aria-label", tr("Colour"));
    const pickStop = (i: number) => {
      if (stopIndex === i) return;
      stopIndex = i;
      hexOpen = false;
      paint();
    };
    const stopButtons = stopNames.map((text, i) => {
      const b = h(doc, "button", "hsc-stop");
      b.type = "button";
      b.title = tr(text);
      b.dataset.index = String(i);
      b.addEventListener("click", () => pickStop(i));
      b.addEventListener("focus", () => pickStop(i));
      b.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 0.01 : 0.05;
        const dx = e.key === "ArrowRight"
          ? step
          : e.key === "ArrowLeft"
          ? -step
          : 0;
        const dy = e.key === "ArrowDown"
          ? step
          : e.key === "ArrowUp"
          ? -step
          : 0;
        if (!dx && !dy) return;
        e.preventDefault();
        pickStop(i);
        const value = colorValue(gradientColors(look)[i] ?? look.color);
        const p = wheelPoint(value);
        hexOpen = true;
        setColor(wheelColor(p.x + dx, p.y + dy, wheelValueOf(value)));
      });
      return b;
    });
    wheel.append(...stopButtons);
    // Where a press on the wheel lands, in radii from its centre; a dot
    // taken off-centre keeps the pointer where it took it.
    let grab: { dx: number; dy: number } | null = null;
    const pointAt = (e: PointerEvent) => {
      const r = wheel.getBoundingClientRect();
      const radius = r.width / 2;
      return {
        x: (e.clientX + (grab?.dx ?? 0) - (r.left + radius)) / radius,
        y: (e.clientY + (grab?.dy ?? 0) - (r.top + radius)) / radius,
      };
    };
    wheel.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const dot = (e.target as Element).closest?.(".hsc-stop") as
        | HTMLElement
        | null;
      if (dot) {
        pickStop(Number(dot.dataset.index));
        const d = dot.getBoundingClientRect();
        grab = {
          dx: d.left + d.width / 2 - e.clientX,
          dy: d.top + d.height / 2 - e.clientY,
        };
      } else {
        grab = { dx: 0, dy: 0 };
        const p = pointAt(e);
        hexOpen = true;
        setColor(wheelColor(p.x, p.y, wheelValueOf(editingColor())));
      }
      stopButtons[stopIndex]?.focus();
      try {
        wheel.setPointerCapture(e.pointerId);
      } catch {
        // A synthetic pointer cannot be captured; the moves still come.
      }
    });
    wheel.addEventListener("pointermove", (e) => {
      if (!grab || !(e.buttons & 1)) return;
      const p = pointAt(e);
      setColor(wheelColor(p.x, p.y, wheelValueOf(editingColor())));
    });
    const drop = () => {
      grab = null;
    };
    wheel.addEventListener("pointerup", drop);
    wheel.addEventListener("lostpointercapture", drop);
    const addStopButton = h(doc, "button", "hsc-stop-add");
    addStopButton.type = "button";
    addStopButton.setAttribute("aria-label", tr("Add a colour"));
    addStopButton.title = tr("Add a colour");
    addStopButton.append(iconSvg(doc, "plus"));
    addStopButton.addEventListener("click", () => {
      look = addStop(look);
      stopIndex = gradientColors(look).length - 1;
      paint();
    });
    const removeStopButton = h(doc, "button", "hsc-stop-remove", tr("Remove"));
    removeStopButton.type = "button";
    removeStopButton.addEventListener("click", () => {
      look = removeStop(look, stopIndex);
      stopIndex = Math.min(stopIndex, gradientColors(look).length - 1);
      paint();
    });
    // RC17 (Thomas: "without knowing hex codes we cannot"): the wheel picks
    // the hue and the saturation at the colour's brightness, this slider
    // the brightness, so any colour is reached without typing it.
    const valueRow = h(doc, "label", "hsc-value-row");
    const valueInput = h(doc, "input", "hsc-value");
    valueInput.type = "range";
    valueInput.min = "0";
    valueInput.max = "100";
    valueInput.step = "1";
    valueInput.setAttribute("aria-label", tr("Brightness"));
    valueRow.append(
      h(doc, "span", "hsc-value-label", tr("Brightness")),
      valueInput,
    );
    valueInput.addEventListener("input", () => {
      hexOpen = true;
      setColor(
        withBrightness(editingColor(), Number(valueInput.value) / 100, lastHue),
      );
    });
    // Beside the wheel: add and remove (a gradient), the selected colour's
    // hex and its brightness.
    const side = h(doc, "div", "hsc-wheel-side");
    const stopTools = h(doc, "div", "hsc-stop-tools");
    stopTools.append(addStopButton, removeStopButton);
    side.append(stopTools, hexRow, valueRow);
    stopsRow.append(wheel, side);

    // The gradient's angle: a dial (drag, arrows) and eight directions.
    const angleLabel = h(doc, "p", "hsc-label", tr("Orientation"));
    const angleRow = h(doc, "div", "hsc-angle");
    const dial = h(doc, "span", "hsc-dial");
    dial.tabIndex = 0;
    dial.setAttribute("role", "slider");
    dial.setAttribute("aria-label", tr("Orientation"));
    dial.setAttribute("aria-valuemin", "0");
    dial.setAttribute("aria-valuemax", "359");
    const quick = h(doc, "div", "hsc-quick");
    quick.setAttribute("role", "radiogroup");
    quick.setAttribute("aria-label", tr("Orientation"));
    const angleValue = h(doc, "span", "hsc-angle-value");
    const turnTo = (deg: number) => {
      look = setAngle(look, deg);
      paint();
    };
    for (const deg of DIRECTIONS) {
      const b = h(doc, "button");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset.angle = String(deg);
      b.setAttribute("aria-label", `${tr("Orientation")} ${deg}°`);
      b.title = `${deg}°`;
      const arrow = iconSvg(doc, "plus");
      arrow.firstElementChild?.setAttribute("d", "M12 19V5M7 10l5-5 5 5");
      arrow.style.transform = `rotate(${deg}deg)`;
      b.append(arrow);
      b.addEventListener("click", () => turnTo(deg));
      quick.append(b);
    }
    const fromPointer = (e: PointerEvent) => {
      const r = dial.getBoundingClientRect();
      turnTo(
        angleAt(
          e.clientX - (r.left + r.width / 2),
          e.clientY - (r.top + r.height / 2),
        ),
      );
    };
    dial.addEventListener("pointerdown", (e) => {
      dial.setPointerCapture(e.pointerId);
      dial.focus();
      fromPointer(e);
    });
    dial.addEventListener("pointermove", (e) => {
      if (dial.hasPointerCapture(e.pointerId)) fromPointer(e);
    });
    dial.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 1 : 15;
      const now = angleOf(look);
      const next = e.key === "ArrowRight" || e.key === "ArrowUp"
        ? now + step
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
        ? now - step
        : e.key === "Home"
        ? 0
        : null;
      if (next === null) return;
      e.preventDefault();
      turnTo(next);
    });
    angleRow.append(dial, quick, angleValue);

    // What the window will look like: the frame, the sidebar's glow, the
    // selected tab in the controls' colour and the page card.
    const preview = h(doc, "div", "hsc-preview");
    preview.setAttribute("aria-hidden", "true");
    const pvSide = h(doc, "span", "hsc-pv-side");
    for (let i = 0; i < 3; i++) pvSide.append(h(doc, "i"));
    preview.append(pvSide, h(doc, "span", "hsc-pv-page"));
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
      false,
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

    // Editing (UX 14-5): the card says which cookies the space uses. A
    // space keeps the cookies it was made with: changing them would move
    // neither its cookies nor its tabs.
    const cookiesLine = h(doc, "div", "hsc-own hsc-own-read");
    cookiesLine.id = "hune-space-card-cookies";
    const cookiesText = h(doc, "span");
    cookiesText.append(
      h(
        doc,
        "strong",
        "",
        options.ownCookies
          ? tr("Its own cookies and sign-ins")
          : tr("Cookies and sign-ins shared"),
      ),
      h(
        doc,
        "span",
        "hsc-hint",
        options.ownCookies
          ? tr(
            "Sites in this space do not see the others' sessions. Chosen when the space was made.",
          )
          : tr(
            "Sites in this space see the sessions of the other spaces that share them. Chosen when the space was made.",
          ),
      ),
    );
    cookiesLine.append(cookiesText);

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
      themeLabel,
      themeRow,
      colorLabel,
      stopsRow,
      colors,
      angleLabel,
      angleRow,
      preview,
    );
    card.append(options.mode === "create" ? own : cookiesLine);
    card.append(actions);
    overlay.append(card);

    const radio = (b: Element, on: boolean) =>
      b.setAttribute("aria-checked", String(on));

    function paintPreview(kind: ThemeKind): void {
      const mode = doc.documentElement?.getAttribute("hune-theme") === "night"
        ? "night"
        : "day";
      const theme = fromFlat(look.theme);
      const r = theme ? resolveTheme(theme, mode) : null;
      // Background only: the light tint of the frame (sidebar.css, "the
      // window in the colour of its space").
      const own = colorValue(look.color);
      const tint = mode === "day"
        ? mix(own, "#FFFFFF", 0.24)
        : mix(own, "#121016", 0.09);
      const vars: Record<string, string> = {
        "--pv-g1": r?.g1 ?? tint,
        "--pv-gm": r?.gm ?? tint,
        "--pv-g2": r?.g2 ?? tint,
        "--pv-soft": r ? "58%" : "100%",
        "--pv-angle": `${r?.angle ?? 180}deg`,
        "--pv-spread": `${r?.spread ?? 50}%`,
        // Without a theme the selected tab takes the space's colour.
        "--pv-ink": r?.ink ?? own,
        "--pv-glow": glowOn ? (r?.ink ?? own) : "transparent",
      };
      for (const [k, v] of Object.entries(vars)) {
        preview.style.setProperty(k, v);
      }
      preview.dataset.kind = kind;
    }

    function paint(): void {
      const kind = themeKind(look);
      const colours = gradientColors(look);
      if (kind !== "gradient" || stopIndex >= colours.length) stopIndex = 0;
      const current = colours[stopIndex] ?? look.color;
      const color = colorValue(look.color);
      const editing = colorValue(current);
      card.style.setProperty("--hsc-color", color);
      badge.replaceChildren(iconSvg(doc, look.icon));
      for (const b of purposes.children) {
        radio(b, (b as HTMLElement).dataset.key === look.purpose);
      }
      for (const b of icons.children) {
        radio(b, (b as HTMLElement).dataset.key === look.icon);
      }
      // A swatch is the colour edited by its key or by its value (a second
      // stop in teal is kept as teal's own value, card.ts setStop).
      const swatch = (key: string) =>
        key === current || COLORS[key] === editing;
      const free = !Object.keys(COLORS).some(swatch);
      for (const b of colors.children) {
        const key = (b as HTMLElement).dataset.key;
        radio(b, key ? swatch(key) : free);
      }
      if (free) custom.style.setProperty("--swatch", editing);
      else custom.style.removeProperty("--swatch");
      // The picker (the wheel, the hex and the brightness) shows wherever
      // the hex field did: always for a gradient, above its swatches; for
      // one colour once the free swatch is chosen, under them (RC17).
      const gradient = kind === "gradient";
      const picking = gradient || free || hexOpen;
      if (gradient && stopsRow.nextElementSibling !== colors) {
        colors.before(stopsRow);
      }
      if (!gradient && colors.nextElementSibling !== stopsRow) {
        colors.after(stopsRow);
      }
      stopTools.hidden = !gradient;
      hexRow.style.setProperty("--swatch", editing);
      const [hue, sat, bright] = hexToHsv(editing);
      if (bright > 0.004) lastHue = { hue, sat };
      if (doc.activeElement !== valueInput) {
        valueInput.value = String(Math.round(bright * 100));
      }
      valueInput.setAttribute(
        "aria-valuetext",
        `${Math.round(bright * 100)} %`,
      );
      valueRow.style.setProperty(
        "--hsc-value-top",
        hsvToHex([lastHue.hue, lastHue.sat, 1]),
      );
      valueRow.style.setProperty("--swatch", editing);
      wheel.style.setProperty(
        "--hsc-dark",
        String(Math.round((1 - wheelValueOf(editing)) * 1000) / 1000),
      );
      if (doc.activeElement !== hexInput) {
        hexInput.value = editing;
        hexInput.removeAttribute("invalid");
      }
      for (const b of kinds.children) {
        radio(b, (b as HTMLElement).dataset.key === kind);
      }
      glow.setAttribute("aria-checked", String(glowOn));
      // The gradient's own rows.
      stopsRow.hidden = !picking;
      colorLabel.textContent = gradient
        ? tr(stopNames[stopIndex] ?? "Colour")
        : tr("Colour");
      angleLabel.hidden = !gradient;
      angleRow.hidden = !gradient;
      stopButtons.forEach((b, i) => {
        b.hidden = i >= colours.length;
        if (i < colours.length) {
          const value = colorValue(colours[i]);
          const p = wheelPoint(value);
          b.style.setProperty("--swatch", value);
          b.style.setProperty("--x", String(p.x));
          b.style.setProperty("--y", String(p.y));
          b.setAttribute(
            "aria-label",
            `${tr(gradient ? stopNames[i] : "Colour")}, ${value}`,
          );
        }
        b.setAttribute("aria-pressed", String(i === stopIndex));
      });
      addStopButton.hidden = !gradient || colours.length >= MAX_STOPS;
      removeStopButton.hidden = !gradient || stopIndex === 0 ||
        colours.length <= 2;
      const angle = angleOf(look);
      dial.style.setProperty("--hsc-angle", `${angle}deg`);
      dial.setAttribute("aria-valuenow", String(angle));
      dial.setAttribute("aria-valuetext", `${angle}°`);
      angleValue.textContent = `${angle}°`;
      for (const b of quick.children) {
        radio(b, Number((b as HTMLElement).dataset.angle) === angle);
      }
      paintPreview(kind);
    }

    function editingColor(): string {
      return colorValue(gradientColors(look)[stopIndex] ?? look.color);
    }

    function setColor(color: string): void {
      if (stopIndex === 0) colorTouched = true;
      look = setStop(look, stopIndex, color);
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
