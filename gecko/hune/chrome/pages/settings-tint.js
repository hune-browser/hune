// SPDX-License-Identifier: MPL-2.0
//
// Settings > Appearance > Global tint (CA-43, #60, #57 point 4d): one colour
// for every space and the angle it fades along, laid under each space's own
// colour. Writes the prefs hune.theme.tint and hune.theme.tint.angle that
// hune-space-theme watches, so the window changes as the colour is dragged.
// "" is no tint. Same picker as the space theme panel (saturation and
// brightness, hue, hex; no system dialog). Runs with the system principal,
// in about:settings.

"use strict";

(() => {
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const prefs = Services.prefs;
  const COLOUR = "hune.theme.tint";
  const ANGLE = "hune.theme.tint.angle";
  const DEFAULT_ANGLE = 180;
  const DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315];

  const PRESETS = [
    ["Sand", "#D9B98A"],
    ["Rose", "#D98F85"],
    ["Sage", "#8FA37E"],
    ["Sky", "#6E9FBF"],
    ["Dusk", "#8B7BD0"],
  ];

  const HEX = /^#[0-9A-F]{6}$/;
  const parseHex = (text) => {
    const v = text.trim().replace(/^#?/, "#").toUpperCase();
    return HEX.test(v) ? v : null;
  };
  const clamp01 = (n) => Math.min(1, Math.max(0, n));
  const turn = (deg) => ((Math.round(deg) % 360) + 360) % 360;

  function hexToHsv(hex) {
    const [r, g, b] = [1, 3, 5].map((i) =>
      parseInt(hex.slice(i, i + 2), 16) / 255
    );
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d) {
      h = max === r
        ? ((g - b) / d + 6) % 6
        : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
    }
    return [h * 60, max ? d / max : 0, max];
  }

  function hsvToHex([h, s, v]) {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
    };
    return "#" +
      [f(5), f(3), f(1)].map((c) => c.toString(16).padStart(2, "0")).join("")
        .toUpperCase();
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  const ARROW =
    '<svg class="i s14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4"/></svg>';

  function mount(host) {
    const root = el("div", "wp tn");
    host.append(root);

    const read = () => ({
      color: parseHex(prefs.getStringPref(COLOUR, "")) ?? "",
      angle: turn(prefs.getIntPref(ANGLE, DEFAULT_ANGLE)),
    });
    const writeColour = (hex) => prefs.setStringPref(COLOUR, hex);
    const writeAngle = (deg) => prefs.setIntPref(ANGLE, turn(deg));

    // --- colour
    const tiles = el("div", "wp-tiles");
    tiles.setAttribute("role", "radiogroup");
    tiles.setAttribute("aria-label", t("Tint"));
    const tile = (label, swatchClass, onClick) => {
      const b = el("button", "wp-tile");
      b.type = "button";
      b.setAttribute("role", "radio");
      const swatch = el("span", "wp-swatch " + swatchClass);
      b.append(swatch, el("span", "", label));
      b.addEventListener("click", onClick);
      return { b, swatch };
    };
    const none = tile(t("None"), "tn-none", () => writeColour(""));
    tiles.append(none.b);
    const presetTiles = PRESETS.map(([name, hex]) => {
      const made = tile(t(name), "", () => {
        writeColour(hex);
        pickOpen = false;
      });
      made.swatch.style.background = hex;
      made.b.dataset.hex = hex;
      tiles.append(made.b);
      return made;
    });
    let pickOpen = false;
    const other = tile(t("Other colour"), "tn-other", () => {
      pickOpen = !pickOpen;
      if (pickOpen && !read().color) writeColour(hsvToHex(hsv));
      paint();
    });
    other.b.setAttribute("aria-expanded", "false");
    tiles.append(other.b);

    // --- the picked colour, drawn here (no system dialog)
    const pick = el("div", "tn-pick");
    pick.hidden = true;
    const sv = el("div", "tn-sv");
    const svDot = el("span", "tn-dot");
    sv.append(svDot);
    const hue = el("div", "tn-hue");
    const hueDot = el("span", "tn-dot tn-hue-dot");
    hue.append(hueDot);
    for (
      const [node, name, max] of [
        [sv, t("Saturation and brightness"), 100],
        [hue, t("Hue"), 359],
      ]
    ) {
      node.tabIndex = 0;
      node.setAttribute("role", "slider");
      node.setAttribute("aria-label", name);
      node.setAttribute("aria-valuemin", "0");
      node.setAttribute("aria-valuemax", String(max));
    }
    const hexField = el("label", "field tn-hex");
    const preview = el("span", "tn-preview");
    const hexInput = el("input");
    hexInput.type = "text";
    hexInput.maxLength = 7;
    hexInput.spellcheck = false;
    hexInput.autocomplete = "off";
    hexInput.setAttribute("aria-label", t("Hex colour"));
    hexField.append(preview, hexInput);
    pick.append(sv, hue, hexField);

    // The picker's own colour: kept apart so a grey does not lose its hue.
    let hsv = [30, 0.5, 0.85];
    let frame = 0;
    let next = null;
    const pickSoon = (value) => {
      hsv = value;
      next = hsvToHex(hsv);
      paint();
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (next) writeColour(next);
        next = null;
      });
    };
    const svAt = (e) => {
      const r = sv.getBoundingClientRect();
      return [
        hsv[0],
        clamp01((e.clientX - r.left) / r.width),
        1 - clamp01((e.clientY - r.top) / r.height),
      ];
    };
    const hueAt = (e) => {
      const r = hue.getBoundingClientRect();
      return [clamp01((e.clientX - r.left) / r.width) * 359, hsv[1], hsv[2]];
    };
    for (const [node, at] of [[sv, svAt], [hue, hueAt]]) {
      node.addEventListener("pointerdown", (e) => {
        node.setPointerCapture(e.pointerId);
        pickSoon(at(e));
      });
      node.addEventListener("pointermove", (e) => {
        if (node.hasPointerCapture(e.pointerId)) pickSoon(at(e));
      });
    }
    sv.addEventListener("keydown", (e) => {
      const d = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, 1],
        ArrowDown: [0, -1],
      }[
        e.key
      ];
      if (!d) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 2;
      pickSoon([
        hsv[0],
        clamp01(hsv[1] + (d[0] * step) / 100),
        clamp01(hsv[2] + (d[1] * step) / 100),
      ]);
    });
    hue.addEventListener("keydown", (e) => {
      const d =
        { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!d) return;
      e.preventDefault();
      pickSoon([
        (hsv[0] + d * (e.shiftKey ? 15 : 3) + 360) % 360,
        hsv[1],
        hsv[2],
      ]);
    });
    // Only what is typed here sets the tint. A restored session puts the
    // field's last text back and fires "input" without focusing it: that
    // stale text must not overwrite the tint chosen since (#60).
    hexInput.addEventListener("input", () => {
      if (document.activeElement !== hexInput) return;
      const hex = parseHex(hexInput.value);
      if (hex) pickSoon(hexToHsv(hex));
    });
    hexInput.addEventListener("change", () => paint());

    // --- orientation
    const orient = el("div", "tn-orient");
    const label = el("span", "tn-label", t("Orientation"));
    const degrees = el("span", "mono");
    label.append(" ", degrees);
    const dial = el("div", "tn-dial");
    dial.tabIndex = 0;
    dial.setAttribute("role", "slider");
    dial.setAttribute("aria-label", t("Orientation"));
    dial.setAttribute("aria-valuemin", "0");
    dial.setAttribute("aria-valuemax", "359");
    const quick = el("div", "tn-quick");
    for (const deg of DIRECTIONS) {
      const b = el("button");
      b.type = "button";
      b.dataset.deg = String(deg);
      b.setAttribute("aria-label", `${deg}°`);
      b.insertAdjacentHTML("beforeend", ARROW);
      b.firstChild.style.transform = `rotate(${deg}deg)`;
      b.addEventListener("click", () => writeAngle(deg));
      quick.append(b);
    }
    const angleAt = (e) => {
      const r = dial.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      return turn((Math.atan2(dx, -dy) * 180) / Math.PI);
    };
    dial.addEventListener("pointerdown", (e) => {
      dial.setPointerCapture(e.pointerId);
      writeAngle(angleAt(e));
    });
    dial.addEventListener("pointermove", (e) => {
      if (dial.hasPointerCapture(e.pointerId)) writeAngle(angleAt(e));
    });
    dial.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 45 : 5;
      const by = {
        ArrowRight: step,
        ArrowUp: step,
        ArrowLeft: -step,
        ArrowDown: -step,
      }[e.key];
      if (!by) return;
      e.preventDefault();
      writeAngle(read().angle + by);
    });
    orient.append(label, dial, quick);

    root.append(tiles, pick, orient);

    function paint() {
      const { color, angle } = read();
      const preset = presetTiles.find((p) => p.b.dataset.hex === color);
      none.b.setAttribute("aria-checked", String(!color));
      for (const p of presetTiles) {
        p.b.setAttribute("aria-checked", String(p === preset));
      }
      const custom = !!color && !preset;
      other.b.setAttribute("aria-checked", String(custom));
      other.b.setAttribute("aria-expanded", String(pickOpen));
      other.swatch.style.background = custom ? color : "";
      if (color && hsvToHex(hsv) !== color && !frame) hsv = hexToHsv(color);

      const shown = hsvToHex(hsv);
      pick.hidden = !pickOpen;
      pick.style.setProperty("--hue", hsvToHex([hsv[0], 1, 1]));
      pick.style.setProperty("--pick", shown);
      svDot.style.left = `${hsv[1] * 100}%`;
      svDot.style.top = `${(1 - hsv[2]) * 100}%`;
      hueDot.style.left = `${(hsv[0] / 359) * 100}%`;
      sv.setAttribute("aria-valuenow", String(Math.round(hsv[1] * 100)));
      hue.setAttribute("aria-valuenow", String(Math.round(hsv[0])));
      if (document.activeElement !== hexInput) hexInput.value = shown;

      orient.hidden = !color;
      orient.style.setProperty("--angle", `${angle}deg`);
      degrees.textContent = `${angle}°`;
      dial.setAttribute("aria-valuenow", String(angle));
      for (const b of quick.children) {
        b.setAttribute("aria-pressed", String(Number(b.dataset.deg) === angle));
      }
    }

    const observer = { observe: () => paint() };
    for (const p of [COLOUR, ANGLE]) prefs.addObserver(p, observer);
    addEventListener("unload", () => {
      for (const p of [COLOUR, ANGLE]) prefs.removeObserver(p, observer);
    }, { once: true });
    const first = read().color;
    if (first) hsv = hexToHsv(first);
    paint();
  }

  globalThis.HuneTintSettings = { mount };
})();
