/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The one place that names keys in a language (v0.9 RC2 test, defect B):
// Settings > Keyboard shortcuts, Appearance, the main menu and the sentences
// that quote a key all read it, so "Ctrl+Shift+P" is "Ctrl+Maj+P" everywhere
// in French. The modifier names are the ones Firefox prints beside its own
// menu items (platformKeys.properties), the other names the keycaps of a
// Windows keyboard in that language. Pages cannot import TypeScript:
// hune/shortcut-page-data.ts writes this table into
// hune/chrome/pages/shortcut-data.js (HuneKeyNames) and a test keeps the two
// equal.

/** The key words a combo can hold. A letter, a digit, F1 to F24 or a symbol is its own name. */
export const KEY_TOKENS = [
  "Ctrl",
  "Shift",
  "Alt",
  "Esc",
  "Space",
  "Tab",
  "Home",
  "End",
  "Delete",
  "Enter",
  "Left",
  "Right",
  "wheel",
  "click",
  "1 to 9",
] as const;

export type KeyToken = typeof KEY_TOKENS[number];
export type KeyNames = Record<KeyToken, string>;

const EN: KeyNames = {
  Ctrl: "Ctrl",
  Shift: "Shift",
  Alt: "Alt",
  Esc: "Esc",
  Space: "Space",
  Tab: "Tab",
  Home: "Home",
  End: "End",
  Delete: "Delete",
  Enter: "Enter",
  Left: "Left",
  Right: "Right",
  wheel: "wheel",
  click: "click",
  "1 to 9": "1 to 9",
};

/** Languages whose keycaps stay Latin (Ctrl, Shift, Home...) override only what differs. */
const LATIN_KEYCAPS = {
  Left: "←",
  Right: "→",
} as const;

export const KEY_NAMES: Record<string, KeyNames> = {
  en: EN,
  fr: {
    Ctrl: "Ctrl",
    Shift: "Maj",
    Alt: "Alt",
    Esc: "Échap",
    Space: "Espace",
    Tab: "Tab",
    Home: "Origine",
    End: "Fin",
    Delete: "Suppr",
    Enter: "Entrée",
    Left: "Gauche",
    Right: "Droite",
    wheel: "molette",
    click: "clic",
    "1 to 9": "1 à 9",
  },
  de: {
    Ctrl: "Strg",
    Shift: "Umschalt",
    Alt: "Alt",
    Esc: "Esc",
    Space: "Leertaste",
    Tab: "Tab",
    Home: "Pos1",
    End: "Ende",
    Delete: "Entf",
    Enter: "Eingabe",
    Left: "Links",
    Right: "Rechts",
    wheel: "Mausrad",
    click: "Klick",
    "1 to 9": "1 bis 9",
  },
  es: {
    Ctrl: "Ctrl",
    Shift: "Mayús",
    Alt: "Alt",
    Esc: "Esc",
    Space: "Espacio",
    Tab: "Tab",
    Home: "Inicio",
    End: "Fin",
    Delete: "Supr",
    Enter: "Intro",
    Left: "Izquierda",
    Right: "Derecha",
    wheel: "rueda",
    click: "clic",
    "1 to 9": "1 a 9",
  },
  it: {
    Ctrl: "Ctrl",
    Shift: "Maiusc",
    Alt: "Alt",
    Esc: "Esc",
    Space: "Spazio",
    Tab: "Tab",
    Home: "Home",
    End: "Fine",
    Delete: "Canc",
    Enter: "Invio",
    Left: "Sinistra",
    Right: "Destra",
    wheel: "rotellina",
    click: "clic",
    "1 to 9": "1 a 9",
  },
  pt: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "Espaço",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    Left: "Esquerda",
    Right: "Direita",
    wheel: "roda",
    click: "clique",
    "1 to 9": "1 a 9",
  },
  ru: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "Пробел",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    ...LATIN_KEYCAPS,
    wheel: "колесо",
    click: "щелчок",
    "1 to 9": "1–9",
  },
  ja: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "スペース",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    ...LATIN_KEYCAPS,
    wheel: "ホイール",
    click: "クリック",
    "1 to 9": "1～9",
  },
  ko: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "스페이스",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    ...LATIN_KEYCAPS,
    wheel: "휠",
    click: "클릭",
    "1 to 9": "1~9",
  },
  zh: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "空格",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    ...LATIN_KEYCAPS,
    wheel: "滚轮",
    click: "点击",
    "1 to 9": "1 到 9",
  },
  hi: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "स्पेस",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    ...LATIN_KEYCAPS,
    wheel: "व्हील",
    click: "क्लिक",
    "1 to 9": "1 से 9",
  },
  ar: {
    Ctrl: "Ctrl",
    Shift: "Shift",
    Alt: "Alt",
    Esc: "Esc",
    Space: "Space",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    Delete: "Delete",
    Enter: "Enter",
    ...LATIN_KEYCAPS,
    wheel: "عجلة الفأرة",
    click: "نقرة",
    "1 to 9": "1 إلى 9",
  },
};

/** One key word in a language ("Shift" is "Maj" in French); anything else is its own name. */
export function keyName(token: string, lang: string): string {
  const names = KEY_NAMES[lang] ?? EN;
  return (names as Record<string, string>)[token] ?? token;
}

/** hune/chrome/modules/HuneSystem.mjs, in the browser only (not under Deno). */
function system(): { keysFor(text: string): string } | undefined {
  return (globalThis as {
    ChromeUtils?: {
      importESModule(url: string): { keysFor(text: string): string };
    };
  }).ChromeUtils?.importESModule("resource://hune-modules/HuneSystem.mjs");
}

/** "Ctrl+Shift+P" in a language: "Ctrl+Maj+P" in French; "⇧⌘P" on a Mac. */
export function localKeys(
  combo: string,
  lang: string,
  separator = "+",
): string {
  const text = combo.split("+").map((k) => keyName(k, lang)).join(separator);
  return system()?.keysFor(text) ?? text;
}
