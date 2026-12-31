// SPDX-License-Identifier: MPL-2.0

// No interface text is missing, or left as the English one, in any of Hune's
// languages (#434). A text that is rightly the same as English (a name, a
// word the language borrows) is listed here. The texts of Hune's own pages
// and features are held to the same by hune/locales_pages_test.ts.

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import { existsSync } from "@std/fs";

const ROOT = path.fromFileUrl(new URL("../", import.meta.url));

const LANGS = {
  fr: "fr-FR",
  de: "de-DE",
  it: "it-IT",
  es: "es-ES",
  ar: "ar-SA",
  pt: "pt-BR",
  ru: "ru-RU",
  ja: "ja-JP",
  zh: "zh-CN",
  ko: "ko-KR",
  hi: "hi-IN",
};

/** Names, placeholders and addresses: the same in every language. */
const NAMES = new Set([
  "Hune",
  "Hune OS",
  "Hune Hub",
  "[Chrome]",
  "Nightly",
  "ESR",
  ".",
  "https://example.com",
  "@{{prefix}}",
  "@{{prefix}} {{args}}",
]);

/** English texts a language spells the same way. */
const SAME: Record<string, string[]> = {
  fr: [
    "A", // menu access key
    "Article",
    "Code",
    "Dollar",
    "Fruit",
    "Navigation",
    "Notes",
    "Page",
    "Photo",
    "Question",
    "Smartphone",
    "Style",
    "Support",
    "Version",
  ],
  de: [
    "Chat",
    "Code",
    "Container",
    "Dollar",
    "Downloads",
    "Name",
    "Navigation",
    "Smartphone",
    "Support",
    "Tabs",
    "Version",
    "Zoom",
    "Container: {{name}}",
  ],
  es: ["Error"],
  it: ["Chat", "Code", "Dollar", "Smartphone"],
  pt: ["Downloads", "Smartphone"],
  hi: ["A"],
};

/**
 * Words of an older English wording (en-US now says "Space"): a text that
 * still holds one was never translated, though it differs from today's.
 */
const OLD_ENGLISH = /workspace/i;

type Json = Record<string, unknown>;

function flat(node: Json, prefix = "", out: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(node)) {
    if (value && typeof value === "object") {
      flat(value as Json, `${prefix}${key}.`, out);
    } else out[prefix + key] = String(value);
  }
  return out;
}

const read = (file: string) => flat(JSON.parse(Deno.readTextFileSync(file)));

/** The i18next files Hune ships, by the folder that holds `<locale>`. */
const FILES: Record<string, (locale: string) => string> = {
  "browser-chrome.json": (l) => `i18n/${l}/browser-chrome.json`,
  "pages-aboutDialog": (l) =>
    `browser-features/pages-aboutDialog/src/lib/i18n/locales/${l}.json`,
};

for (const [name, file] of Object.entries(FILES)) {
  Deno.test(`${name}: no text missing or left in English`, () => {
    const english = read(path.join(ROOT, file("en-US")));
    const bad: string[] = [];
    for (const [lang, locale] of Object.entries(LANGS)) {
      const source = path.join(ROOT, file(locale));
      const strings = existsSync(source) ? read(source) : {};
      for (const [key, text] of Object.entries(english)) {
        if (!(key in strings)) bad.push(`${lang} missing ${key}`);
        else if (OLD_ENGLISH.test(strings[key])) {
          bad.push(`${lang} old English ${key}: ${strings[key]}`);
        } else if (
          strings[key] === text && !NAMES.has(text) &&
          !SAME[lang]?.includes(text) &&
          // hune/strings.ts writes this credit; checked there.
          !key.endsWith("aboutDialog.trademark")
        ) bad.push(`${lang} English ${key}: ${text}`);
        const marks = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();
        if (key in strings && `${marks(strings[key])}` !== `${marks(text)}`) {
          bad.push(`${lang} placeholders ${key}: ${strings[key]}`);
        }
      }
    }
    assertEquals(bad, []);
  });
}

/** Floorp pages with their own languages that the package leaves out. */
const NOT_PACKAGED = [
  "pages-newtab",
  "pages-notes",
  "pages-profile-manager",
  "pages-settings",
  "pages-welcome",
];

Deno.test("every packaged page with its own languages is checked", () => {
  const packaged = Deno.readTextFileSync(path.join(ROOT, "hune/package.ts"));
  for (const entry of Deno.readDirSync(path.join(ROOT, "browser-features"))) {
    const locales = path.join(
      ROOT,
      "browser-features",
      entry.name,
      "src/lib/i18n/locales",
    );
    if (!existsSync(locales) || entry.name in FILES) continue;
    assert(NOT_PACKAGED.includes(entry.name), `${entry.name}: not checked`);
    assert(
      !packaged.includes(`["${entry.name}"`),
      `${entry.name} is packaged: check its languages`,
    );
  }
});
