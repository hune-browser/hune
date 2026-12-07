/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The space theme panel (design/refonte/07-space-theme.html): icon, plain
// colour or two-colour gradient with presets and a picked colour,
// orientation (dial and eight directions), frost (blur, transparency),
// the glow and controls that follow the colour. Every change is applied
// at once through `onChange`; the panel itself keeps no state on disk.
// Built from Hune's shared components (pages/ui.css, class="ui").

import { tr } from "../hune-theme/locale.ts";
import { ICONS } from "./spaces.ts";
import {
  customColor,
  DIRECTIONS,
  hexToHsv,
  type HSV,
  hsvToHex,
  LIMITS,
  normalizeAngle,
  parseHex,
  PRESETS,
  resolve,
  stopColor,
} from "./model.ts";
import type { Mode, SpaceTheme, Stop } from "./types.ts";

const XHTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";
export const PANEL_ID = "hune-space-theme";

/** The icons offered, as in the mock-up (the space's own one is added). */
const ICON_CHOICES = [
  "home",
  "briefcase",
  "book",
  "leaf",
  "music",
  "code",
  "heart",
  "gust",
];

const UI_PATHS: Record<string, string> = {
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 6v12M6 12h12",
  arrow: "M12 19V5M7 10l5-5 5 5",
};

export interface PanelOptions {
  name: string;
  icon: string;
  theme: SpaceTheme;
  mode: () => Mode;
  onChange: (theme: SpaceTheme) => void;
  onIcon: (icon: string) => void;
  onReset: () => SpaceTheme;
  onClose: () => void;
}

export interface Panel {
  element: HTMLElement;
  close: () => void;
}

function svg(doc: Document, d: string, size = 16): SVGSVGElement {
  const s = doc.createElementNS(SVG, "svg") as SVGSVGElement;
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("width", String(size));
  s.setAttribute("height", String(size));
  s.setAttribute("aria-hidden", "true");
  s.classList.add("hst-i");
  const p = doc.createElementNS(SVG, "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
}

function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls = "",
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(
  doc: Document,
  cls: string,
  label: string,
  text?: string,
): HTMLButtonElement {
  const b = h(doc, "button", cls, text);
  b.type = "button";
  if (text === undefined) {
    b.setAttribute("aria-label", label);
    b.title = label;
  }
  return b;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sameStop = (a: Stop, b: Stop) =>
  typeof a === "string" || typeof b === "string"
    ? a === b
    : a.day === b.day && a.night === b.night;

export function openPanel(doc: Document, o: PanelOptions): Panel {
  let theme: SpaceTheme = structuredClone(o.theme);
  let icon = o.icon;
  /** The stop the swatches change (the first in plain fill). */
  let editing = 0;

  const panel = h(doc, "div", "ui");
  panel.id = PANEL_ID;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", `${tr("Theme and background")}: ${o.name}`);

  // --- head
  const head = h(doc, "div", "hst-head");
  const badge = h(doc, "span", "hst-badge");
  const title = h(doc, "h3", "", o.name);
  const close = button(doc, "ib xs", tr("Close"));
  close.append(svg(doc, UI_PATHS.close, 14));
  head.append(badge, title, close);

  // --- icons
  const icons = h(doc, "div", "hst-icons");
  icons.setAttribute("role", "radiogroup");
  icons.setAttribute("aria-label", tr("Icon"));
  const choices = ICON_CHOICES.includes(icon) || !(icon in ICONS)
    ? ICON_CHOICES
    : [...ICON_CHOICES.slice(0, -1), icon];
  for (const key of choices) {
    const b = button(doc, "hst-icon", tr(capital(key)));
    b.setAttribute("role", "radio");
    b.dataset.key = key;
    b.append(svg(doc, ICONS[key]));
    b.addEventListener("click", () => {
      icon = key;
      o.onIcon(key);
      paint();
    });
    icons.append(b);
  }

  // --- background
  const label = (text: string) => {
    const l = h(doc, "div", "hst-label");
    l.append(h(doc, "span", "", text));
    return l;
  };
  const bgLabel = label(tr("Background"));
  const seg = h(doc, "span", "seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", tr("Background"));
  const plain = button(doc, "", tr("Plain"), tr("Plain"));
  const gradient = button(doc, "", tr("Gradient"), tr("Gradient"));
  for (const b of [plain, gradient]) b.setAttribute("role", "radio");
  seg.append(plain, gradient);
  bgLabel.append(seg);
  plain.addEventListener("click", () => update({ fill: "plain" }, 0));
  gradient.addEventListener("click", () => update({ fill: "gradient" }));

  const grad = h(doc, "div", "hst-grad");
  const stops = [0, 1].map((i) => {
    const b = button(
      doc,
      "hst-stop",
      i === 0 ? tr("First colour") : tr("Second colour"),
    );
    b.addEventListener("click", () => {
      editing = i;
      paint();
    });
    grad.append(b);
    return b;
  });

  const swatches = h(doc, "div", "hst-swatches");
  swatches.setAttribute("role", "radiogroup");
  swatches.setAttribute("aria-label", tr("Colour"));
  for (const p of PRESETS) {
    const b = button(doc, "hst-swatch", tr(capital(p.key)));
    b.setAttribute("role", "radio");
    b.dataset.key = p.key;
    b.addEventListener("click", () => setStop(p.key));
    swatches.append(b);
  }
  const add = button(doc, "hst-swatch hst-add", tr("Custom colour"));
  add.append(svg(doc, UI_PATHS.plus, 14));
  add.setAttribute("aria-expanded", "false");
  swatches.append(add);

  // --- the picked colour, drawn in the panel (no system dialog)
  const pick = h(doc, "div", "hst-pick");
  pick.hidden = true;
  const sv = h(doc, "div", "hst-sv");
  const svDot = h(doc, "span", "hst-sv-dot");
  sv.append(svDot);
  const hue = h(doc, "div", "hst-hue");
  const hueDot = h(doc, "span", "hst-hue-dot");
  hue.append(hueDot);
  for (
    const [el, name] of [[sv, tr("Saturation and brightness")], [
      hue,
      tr("Hue"),
    ]] as const
  ) {
    el.tabIndex = 0;
    el.setAttribute("role", "slider");
    el.setAttribute("aria-label", name);
  }
  hue.setAttribute("aria-valuemin", "0");
  hue.setAttribute("aria-valuemax", "359");
  sv.setAttribute("aria-valuemin", "0");
  sv.setAttribute("aria-valuemax", "100");
  const hexField = h(doc, "label", "field hst-hex");
  const preview = h(doc, "span", "hst-preview");
  const hexInput = h(doc, "input");
  hexInput.type = "text";
  hexInput.maxLength = 7;
  hexInput.spellcheck = false;
  hexInput.setAttribute("aria-label", tr("Hex colour"));
  hexField.append(preview, hexInput);
  pick.append(sv, hue, hexField);
  add.addEventListener("click", () => {
    pick.hidden = !pick.hidden;
    paint();
  });

  /** The picker's own colour: kept apart so a grey does not lose its hue. */
  let hsv: HSV = [0, 0, 1];
  let frame = 0;
  const pickNow = () => {
    frame = 0;
    setStop(customColor(hsvToHex(hsv), o.mode()));
  };
  const pickSoon = (next: HSV) => {
    hsv = next;
    paintPick();
    if (!frame) frame = doc.defaultView?.requestAnimationFrame(pickNow) ?? 0;
  };
  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
  const svAt = (e: PointerEvent): HSV => {
    const r = sv.getBoundingClientRect();
    return [
      hsv[0],
      clamp01((e.clientX - r.left) / r.width),
      1 - clamp01((e.clientY - r.top) / r.height),
    ];
  };
  const hueAt = (e: PointerEvent): HSV => {
    const r = hue.getBoundingClientRect();
    return [
      Math.min(359, clamp01((e.clientX - r.left) / r.width) * 360),
      hsv[1],
      hsv[2],
    ];
  };
  for (const [el, at] of [[sv, svAt], [hue, hueAt]] as const) {
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      el.focus();
      pickSoon(at(e));
    });
    el.addEventListener("pointermove", (e) => {
      if (el.hasPointerCapture(e.pointerId)) pickSoon(at(e));
    });
  }
  const arrows = (e: KeyboardEvent): [number, number] | null => {
    const step = e.shiftKey ? 10 : 1;
    const by: Record<string, [number, number]> = {
      ArrowRight: [step, 0],
      ArrowLeft: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    return by[e.key] ?? null;
  };
  sv.addEventListener("keydown", (e) => {
    const d = arrows(e);
    if (!d) return;
    e.preventDefault();
    pickSoon([
      hsv[0],
      clamp01(hsv[1] + d[0] / 100),
      clamp01(hsv[2] + d[1] / 100),
    ]);
  });
  hue.addEventListener("keydown", (e) => {
    const d = arrows(e);
    if (!d) return;
    e.preventDefault();
    pickSoon([(hsv[0] + d[0] + d[1] + 360) % 360, hsv[1], hsv[2]]);
  });
  hexInput.addEventListener("input", () => {
    const hex = parseHex(hexInput.value);
    if (hex) pickSoon(hexToHsv(hex));
  });
  hexInput.addEventListener("change", () => paintPick());

  // --- orientation
  const orientLabel = label(tr("Orientation"));
  const degrees = h(doc, "span", "mono");
  orientLabel.append(degrees);
  const orient = h(doc, "div", "hst-orient");
  const dial = h(doc, "div", "hst-dial");
  dial.tabIndex = 0;
  dial.setAttribute("role", "slider");
  dial.setAttribute("aria-label", tr("Orientation"));
  dial.setAttribute("aria-valuemin", "0");
  dial.setAttribute("aria-valuemax", "359");
  const quick = h(doc, "div", "hst-quick");
  for (const deg of DIRECTIONS) {
    const b = button(doc, "", `${deg}°`);
    b.dataset.deg = String(deg);
    const arrow = svg(doc, UI_PATHS.arrow, 14);
    arrow.style.transform = `rotate(${deg}deg)`;
    b.append(arrow);
    b.addEventListener("click", () => update({ angle: deg }));
    quick.append(b);
  }
  orient.append(dial, quick);
  const angleAt = (e: PointerEvent) => {
    const r = dial.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    return normalizeAngle((Math.atan2(dx, -dy) * 180) / Math.PI);
  };
  dial.addEventListener("pointerdown", (e) => {
    dial.setPointerCapture(e.pointerId);
    update({ angle: angleAt(e) });
  });
  dial.addEventListener("pointermove", (e) => {
    if (dial.hasPointerCapture(e.pointerId)) update({ angle: angleAt(e) });
  });
  dial.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 45 : 5;
    const by: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
    };
    if (!(e.key in by)) return;
    e.preventDefault();
    update({ angle: normalizeAngle(theme.angle + by[e.key]) });
  });

  // --- frost
  const range = (
    text: string,
    [min, max]: readonly [number, number],
    read: () => number,
    write: (v: number) => Partial<SpaceTheme>,
  ) => {
    const row = h(doc, "label", "hst-row");
    const input = h(doc, "input", "hst-range");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.addEventListener("input", () => update(write(Number(input.value))));
    row.append(h(doc, "span", "t", text), input);
    return {
      row,
      paint() {
        input.value = String(read());
        input.style.setProperty(
          "--v",
          `${((read() - min) / (max - min)) * 100}%`,
        );
      },
    };
  };
  const blur = range(
    tr("Blur"),
    LIMITS.blur,
    () => theme.blur,
    (v) => ({ blur: v }),
  );
  const transparency = range(
    tr("Transparency"),
    LIMITS.transparency,
    () => theme.transparency,
    (v) => ({ transparency: v }),
  );
  const frostLabel = label(tr("Frost"));
  // Only Windows 11's backdrop puts the desktop behind the frame: without
  // it there is nothing to see through, so no control (CA-41).
  transparency.row.hidden = !doc.defaultView?.matchMedia("(-moz-windows-mica)")
    ?.matches;

  // --- markers
  const toggle = (text: string, hint: string, key: "glow" | "follow") => {
    const row = h(doc, "div", "hst-row");
    const t = h(doc, "span", "t", text);
    t.append(h(doc, "small", "", hint));
    const sw = button(doc, "toggle", text);
    sw.setAttribute("role", "switch");
    sw.addEventListener("click", () => update({ [key]: !theme[key] }));
    row.append(t, sw);
    return {
      row,
      paint: () => sw.setAttribute("aria-checked", String(theme[key])),
    };
  };
  const glow = toggle(
    tr("Glow in the bottom-left corner"),
    tr("To know where you are without reading the name"),
    "glow",
  );
  const follow = toggle(
    tr("Controls follow the colour"),
    tr("Active tab, buttons, switches"),
    "follow",
  );

  // --- foot
  const foot = h(doc, "div", "hst-foot");
  const reset = button(doc, "btn quiet", tr("Reset"), tr("Reset"));
  const done = button(doc, "btn primary", tr("Done"), tr("Done"));
  foot.append(reset, done);

  panel.append(
    head,
    icons,
    bgLabel,
    grad,
    swatches,
    pick,
    orientLabel,
    orient,
    frostLabel,
    blur.row,
    transparency.row,
    label(tr("Markers")),
    glow.row,
    follow.row,
    foot,
  );

  function update(change: Partial<SpaceTheme>, edit?: number): void {
    theme = { ...theme, ...change };
    if (edit !== undefined) editing = edit;
    if (theme.fill === "plain") editing = 0;
    o.onChange(theme);
    paint();
  }

  function setStop(stop: Stop): void {
    const next: [Stop, Stop] = [...theme.stops];
    next[editing] = stop;
    // A plain colour is both ends, so a later gradient starts from it.
    if (theme.fill === "plain") next[1] = stop;
    update({ stops: next });
  }

  function paint(): void {
    const mode = o.mode();
    const r = resolve(theme, mode);
    panel.style.setProperty("--sp-ink", r.ink);
    panel.style.setProperty("--sp-on-ink", r.onInk);
    panel.style.setProperty("--g1", r.g1);
    panel.style.setProperty("--g2", r.g2);
    panel.style.setProperty("--angle", `${r.angle}deg`);
    badge.replaceChildren(svg(doc, ICONS[icon] ?? ICONS.gust));
    for (const b of icons.children as HTMLCollectionOf<HTMLElement>) {
      b.setAttribute("aria-checked", String(b.dataset.key === icon));
    }
    const isGradient = theme.fill === "gradient";
    plain.setAttribute("aria-checked", String(!isGradient));
    gradient.setAttribute("aria-checked", String(isGradient));
    stops.forEach((b, i) => {
      b.hidden = i === 1 && !isGradient;
      b.style.background = i === 0 ? r.g1 : r.g2;
      b.setAttribute("aria-pressed", String(isGradient && i === editing));
    });
    const current = theme.stops[editing];
    for (const b of swatches.children as HTMLCollectionOf<HTMLElement>) {
      const key = b.dataset.key;
      if (!key) continue;
      const p = PRESETS.find((x) => x.key === key);
      if (p) b.style.background = p[mode];
      b.setAttribute("aria-checked", String(sameStop(current, key)));
    }
    const custom = typeof current !== "string";
    add.classList.toggle("on", custom || !pick.hidden);
    add.setAttribute("aria-expanded", String(!pick.hidden));
    if (custom) add.style.background = current[mode];
    else add.style.removeProperty("background");
    const shown = stopColor(current, mode).toUpperCase();
    if (hsvToHex(hsv) !== shown) hsv = hexToHsv(shown);
    paintPick();
    for (const el of [orientLabel, orient]) el.hidden = !isGradient;
    // Blur softens the line between the two colours: a plain fill has none.
    blur.row.hidden = !isGradient;
    frostLabel.hidden = blur.row.hidden && transparency.row.hidden;
    degrees.textContent = `${r.angle}°`;
    dial.setAttribute("aria-valuenow", String(r.angle));
    for (const b of quick.children as HTMLCollectionOf<HTMLElement>) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.deg) === r.angle));
    }
    blur.paint();
    transparency.paint();
    glow.paint();
    follow.paint();
  }

  function paintPick(): void {
    const hex = hsvToHex(hsv);
    pick.style.setProperty("--pick", hex);
    pick.style.setProperty("--hue", hsvToHex([hsv[0], 1, 1]));
    svDot.style.left = `${hsv[1] * 100}%`;
    svDot.style.top = `${(1 - hsv[2]) * 100}%`;
    hueDot.style.left = `${(hsv[0] / 360) * 100}%`;
    sv.setAttribute(
      "aria-valuetext",
      `${Math.round(hsv[1] * 100)} %, ${Math.round(hsv[2] * 100)} %`,
    );
    sv.setAttribute("aria-valuenow", String(Math.round(hsv[1] * 100)));
    hue.setAttribute("aria-valuenow", String(Math.round(hsv[0])));
    if (doc.activeElement !== hexInput) hexInput.value = hex;
  }

  let closed = false;
  const opener = doc.activeElement as HTMLElement | null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !panel.contains(doc.activeElement)) return;
    e.preventDefault();
    e.stopPropagation();
    finish();
  };
  function finish(): void {
    if (closed) return;
    closed = true;
    if (frame) doc.defaultView?.cancelAnimationFrame(frame);
    frame = 0;
    doc.removeEventListener("keydown", onKey, true);
    panel.classList.add("closing");
    doc.defaultView?.setTimeout(() => panel.remove(), 160);
    if (opener?.isConnected) opener.focus();
    o.onClose();
  }
  doc.addEventListener("keydown", onKey, true);
  close.addEventListener("click", finish);
  done.addEventListener("click", finish);
  reset.addEventListener("click", () => {
    theme = o.onReset();
    editing = 0;
    paint();
  });

  paint();
  (doc.body ?? doc.documentElement)?.append(panel);
  // The panel takes the focus (Escape, Tab), without a ring on a control.
  panel.tabIndex = -1;
  panel.focus();
  return { element: panel, close: finish };
}
