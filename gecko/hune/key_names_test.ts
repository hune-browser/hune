// SPDX-License-Identifier: MPL-2.0
//
// Key names are localised in one place (v0.9 RC2 test, defect B): the
// shortcut page, the Appearance page, the main menu and the sentences that
// quote a key agree.
//
//   deno test -A hune/key_names_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  KEY_NAMES,
  KEY_TOKENS,
  keyName,
  localKeys,
} from "../browser-features/chrome/common/hune-theme/key-names.ts";
import { SHORTCUT_LIST } from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";
import {
  LANG_CODES,
  tr,
} from "../browser-features/chrome/common/hune-theme/locale.ts";
import {
  COLORS,
  ICONS,
} from "../browser-features/chrome/common/hune-spaces/looks.ts";
import { DATA_FILE } from "./shortcut-page-data.ts";

const LOCALES = path.fromFileUrl(
  new URL("./chrome/pages/locales", import.meta.url),
);

Deno.test("every language names every key word", () => {
  assertEquals(Object.keys(KEY_NAMES).sort(), [...LANG_CODES].sort());
  for (const [lang, names] of Object.entries(KEY_NAMES)) {
    for (const t of KEY_TOKENS) {
      assert(names[t], `${lang} has no name for ${t}`);
    }
  }
});

Deno.test("French key names are French (RC2 test: Maj, Échap, Origine)", () => {
  assertEquals(localKeys("Ctrl+Shift+P", "fr"), "Ctrl+Maj+P");
  assertEquals(localKeys("Alt+Home", "fr"), "Alt+Origine");
  assertEquals(localKeys("Shift+Esc", "fr"), "Maj+Échap");
  assertEquals(localKeys("Ctrl+Shift+Space", "fr"), "Ctrl+Maj+Espace");
  assertEquals(localKeys("Ctrl+Shift+Delete", "fr"), "Ctrl+Maj+Suppr");
  assertEquals(localKeys("Ctrl+Shift+A", "de", " + "), "Strg + Umschalt + A");
  assertEquals(keyName("F3", "fr"), "F3");
  assertEquals(keyName("]", "fr"), "]");
  assertEquals(localKeys("Ctrl+J", "en"), "Ctrl+J");
});

Deno.test("every key word of the shortcut list is in the table", () => {
  const words = new Set<string>();
  for (const e of SHORTCUT_LIST) {
    for (const k of e.keys.split("+")) {
      if (k.length > 1 && !/^F\d+$/.test(k)) words.add(k);
    }
  }
  for (const w of words) {
    assert(
      (KEY_TOKENS as readonly string[]).includes(w),
      `no key name for ${w}`,
    );
  }
});

Deno.test("the page's table is the menus' table", async () => {
  const g = globalThis as unknown as { HuneKeyNames?: unknown };
  await import(`file:///${DATA_FILE.replaceAll("\\", "/")}`);
  assertEquals(g.HuneKeyNames, KEY_NAMES);
});

Deno.test("the pages and the menu read the one function", () => {
  const settings = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.js", import.meta.url),
  );
  assert(settings.includes("globalThis.HuneKeyNames"));
  assert(settings.includes("kbd.textContent = keyName(k)"));
  assert(
    !/kbd\.textContent = [^;]*\bt\(/.test(settings),
    "key caps go through t()",
  );
  assert(
    !/comboParts\([a-z]+\)\.join\("\+"\)/.test(settings),
    "a combo is joined unlocalised",
  );
  const menu = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-theme/appmenu.ts",
      import.meta.url,
    ),
  );
  assert(menu.includes('from "./key-names.ts"'));
  assert(
    !menu.includes("platformKeys"),
    "the menu has its own key names again",
  );
  const html = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.html", import.meta.url),
  );
  assert(html.indexOf("shortcut-data.js") < html.indexOf("settings.js"));
});

Deno.test("sentences that quote a key use the language's names", () => {
  for (const lang of LANG_CODES.filter((l) => l !== "en")) {
    const text = Deno.readTextFileSync(path.join(LOCALES, `${lang}.js`));
    const names = KEY_NAMES[lang];
    for (const t of ["Ctrl", "Shift", "Alt", "Esc"] as const) {
      if (names[t] === t) continue;
      const bad = new RegExp(String.raw`(\+${t}\b|\b${t}\+)`);
      for (const line of text.split("\n")) {
        const quoted = line.replace(/^\s*"[^"]*":\s*/, "");
        if (bad.test(quoted)) {
          throw new Error(
            `${lang}: ${t} should be ${names[t]} in: ${line.trim()}`,
          );
        }
      }
    }
  }
});

Deno.test("the icon and colour buttons of the editors have names in every language (issue #62)", () => {
  const cap = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);
  const names = [...Object.keys(ICONS), ...Object.keys(COLORS)].map(cap);
  // Words spelled the same in that language.
  const same: Record<string, string[]> = {
    fr: ["Code", "Rose", "Violet"],
    de: ["Code", "Chat"],
    es: ["Chat"],
    it: ["Chat"],
    pt: ["Chat"],
  };
  for (const lang of LANG_CODES.filter((l) => l !== "en")) {
    for (const n of names) {
      assert(
        tr(n, lang) !== n || (same[lang] ?? []).includes(n),
        `${lang}: no name for ${n}`,
      );
    }
  }
});
