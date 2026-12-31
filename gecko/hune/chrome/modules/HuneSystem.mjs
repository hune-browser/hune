// SPDX-License-Identifier: MPL-2.0
//
// The one place where the interface's words depend on the system (#140, #155):
// the Mac's key symbols, and the neutral text shown on Linux and macOS where
// Windows names itself. Windows gets every string back untouched. No browser
// global at load: tested under Deno (hune/system_text_test.ts).

/** "WINNT", "Darwin" or "Linux". */
export function systemName() {
  return /** @type {any} */ (globalThis).Services?.appinfo?.OS ?? "WINNT";
}

/** The modifiers as the lists and the 12 languages spell them; Ctrl is accel. */
/** @type {Record<string, string>} */
const MODIFIERS = {
  Control: "⌃",
  Alt: "⌥",
  Option: "⌥",
  Shift: "⇧",
  Maj: "⇧",
  Umschalt: "⇧",
  "Mayús": "⇧",
  Maiusc: "⇧",
  Ctrl: "⌘",
  Strg: "⌘",
  Cmd: "⌘",
};
const ORDER = "⌃⌥⇧⌘";
const MOD = `(?:${Object.keys(MODIFIERS).join("|")})`;
const DELETE = ["Delete", "Suppr", "Supr", "Canc", "Entf"];
const ARROWS = [
  ["←", ["Left", "Gauche", "Links", "Izquierda", "Sinistra", "Esquerda"]],
  ["→", ["Right", "Droite", "Rechts", "Derecha", "Destra", "Direita"]],
];
/** "click" and "wheel" in each language: Apple writes "⌥-click". */
const MOUSE = [
  "click",
  "clic",
  "clique",
  "Klick",
  "wheel",
  "molette",
  "Mausrad",
  "rueda",
  "rotellina",
  "roda",
  "щелчок",
  "колесо",
  "クリック",
  "ホイール",
  "클릭",
  "휠",
  "点击",
  "滚轮",
  "क्लिक",
  "व्हील",
  "نقرة",
  "عجلة",
];
const COMBO = new RegExp(
  `((?:${MOD} ?\\+ ?)+)(${
    ["Tab", ...DELETE, ...ARROWS.flatMap(([, w]) => w), ...MOUSE].join("|")
  }|F\\d{1,2}(?!\\d)|[A-Z\\]](?![A-Za-z]))?`,
  "g",
);

/**
 * Keys Firefox binds differently on the Mac (read from a Mac window's <key>
 * elements): Cmd+H hides the app, so History is Shift+Cmd+H, and so on.
 */
/** @type {Record<string, string>} */
const MAC_BINDINGS = {
  "⌘H": "⇧⌘H",
  "⇧⌘H": "⌘Y",
  "⇧⌘F": "⇧⌘E",
  "⌘E": "⌥⌘F",
  "⌘M": "⌃M",
  "⇧⌘Q": "⌘Q",
  "⇧⌘]": "⌥⇧⌘]",
  "⇧⌘I": "⌥⌘I",
  "⌥←": "⌘←",
  "⌥→": "⌘→",
};

/**
 * The lines of the shortcut list a system writes otherwise, or does not have
 * (null). The space keys are those of hune-theme/shortcuts.ts.
 * @type {Record<string, Record<string, string | null>>}
 */
const LIST_BY_SYSTEM = {
  Darwin: {
    "Alt+D": null,
    "Ctrl+F5": null,
    "F11": "Ctrl+Control+F",
    "Ctrl+Alt+Right": "Ctrl+Control+Right",
    "Ctrl+Alt+Left": "Ctrl+Control+Left",
  },
  Linux: {
    "Ctrl+Alt+Right": "Ctrl+Alt+PageDown",
    "Ctrl+Alt+Left": "Ctrl+Alt+PageUp",
  },
};

/**
 * The keys of one line of the shortcut list on this system, or null.
 * @param {string} combo as the list spells it
 * @param {string} [os]
 * @returns {string | null}
 */
export function listCombo(combo, os = systemName()) {
  const other = LIST_BY_SYSTEM[os]?.[combo];
  return other === undefined ? combo : other;
}

/**
 * Every key combination of a text, in the Mac's symbols: "Ctrl+Shift+P" is
 * "⇧⌘P". A text that says Cmd or Control holds the Mac's real keys already
 * (a <key> of the window); the others are spelled as on Windows, with Ctrl
 * for Firefox's accel.
 * @param {string} text
 */
export function macKeys(text) {
  return text.replace(COMBO, (_, chain, /** @type {string} */ key) => {
    const names = String(chain).split("+").map((/** @type {string} */ m) =>
      m.trim()
    ).filter(Boolean);
    const mods = names.map((m) => MODIFIERS[m])
      .map((m) => key === "Tab" && m === "⌘" ? "⌃" : m)
      .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
      .join("");
    if (!key) return mods;
    const arrow = ARROWS.find(([, words]) => words.includes(key));
    const combo = key === "Tab"
      ? `${mods}⇥`
      : DELETE.includes(key)
      ? `${mods}⌫`
      : arrow
      ? mods + arrow[0]
      : MOUSE.includes(key)
      ? `${mods}-${key}`
      : mods + key;
    const real = names.some((m) => m === "Cmd" || m === "Control");
    return real ? combo : MAC_BINDINGS[combo] ?? combo;
  });
}

/**
 * A text with its key combinations as this system writes them.
 * @param {string} text
 * @param {string} [os]
 */
export function keysFor(text, os = systemName()) {
  return os === "Darwin" ? macKeys(text) : text;
}

/**
 * English key of a page string that names Windows -> the Linux and Mac one.
 * @type {Record<string, string>}
 */
export const NEUTRAL_TEXT = {
  "Hune is not your default browser yet. The button opens Windows' Default apps.":
    "Hune is not your default browser yet. Use the button to choose it.",
  // After "Make default": macOS asks first, Linux just does it.
  "Pick Hune in Windows' default apps.":
    "Confirm Hune as your default browser if your system asks.",
  // "Make default" cannot do it here (a Flatpak).
  "Use the installed version for this.":
    "Pick Hune as your default browser in your system's settings.",
  "Like Windows": "System",
  "Follows Windows' mode": "Follows the system's mode",
  "Sites that have a dark look show it at night in Hune. Off: they follow Windows' mode.":
    "Sites that have a dark look show it at night in Hune. Off: they follow the system's mode.",
  "Use Windows' settings": "Use the system's settings",
  "Blur, the see-through window frame and wide shadows. On is lighter for the graphics card and smoother when you move the window. Automatic follows Windows' transparency effects.":
    "Blur, the see-through window frame and wide shadows. On is lighter for the graphics card and smoother when you move the window. Automatic follows the system's transparency effects.",
  "A fixed size ignores the Windows scale and also scales pages. Like Windows follows the display scaling.":
    "A fixed size ignores the system's scale and also scales pages. System follows the display scaling.",
  "This size is well below the Windows scale ({w} %): the interface may look too small.":
    "This size is well below the system's scale ({w} %): the interface may look too small.",
  "This size is well above the Windows scale ({w} %): the interface may look too big.":
    "This size is well above the system's scale ({w} %): the interface may look too big.",
  "Together with the default zoom, pages come out much smaller than at the Windows scale ({w} %).":
    "Together with the default zoom, pages come out much smaller than at the system's scale ({w} %).",
  "Together with the default zoom, pages come out much larger than at the Windows scale ({w} %).":
    "Together with the default zoom, pages come out much larger than at the system's scale ({w} %).",
  "With previews, like Alt+Tab in Windows.": "With previews of your tabs.",
  "The figure is the private memory of each Hune process, added up: the same as in Windows Task Manager.":
    "The figure is the private memory of each Hune process, added up.",
};

/**
 * The Mac only: a sentence that names keys without joining them.
 * @type {Record<string, string>}
 */
export const MAC_TEXT = {
  "Use Ctrl, Alt or Cmd with a letter or a digit, or a function key.":
    "Use ⌘, ⌥ or ⌃ with a letter or a digit, or a function key.",
};

/**
 * What a page shows for the English key `en`: its translation by `lookup`
 * (the key itself in English), in this system's words and keys.
 * @param {string} en
 * @param {(key: string) => string} lookup
 * @param {string} [os]
 */
export function systemText(en, lookup, os = systemName()) {
  if (os === "WINNT") return lookup(en);
  const key = (os === "Darwin" && MAC_TEXT[en]) || NEUTRAL_TEXT[en] || en;
  const text = lookup(key);
  return keysFor(text, os);
}
