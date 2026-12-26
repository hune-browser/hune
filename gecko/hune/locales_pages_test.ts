// SPDX-License-Identifier: MPL-2.0

// Every key of the French pages strings (the English text itself is the key)
// must exist in every file of chrome/pages/locales/.

import { assertEquals, assertGreater } from "@std/assert";
import * as path from "@std/path";

const dir = path.fromFileUrl(
  new URL("./chrome/pages/locales/", import.meta.url),
);

function loadLocales(): Record<string, Record<string, string>> {
  const g = globalThis as { HuneLocales?: Record<string, unknown> };
  const locales: Record<string, Record<string, string>> = {};
  for (const entry of Deno.readDirSync(dir)) {
    if (!entry.name.endsWith(".js")) continue;
    const lang = entry.name.slice(0, -3);
    g.HuneLocales = {};
    new Function(Deno.readTextFileSync(path.join(dir, entry.name)))();
    locales[lang] = g.HuneLocales[lang] as Record<string, string>;
  }
  delete g.HuneLocales;
  return locales;
}

Deno.test("every page locale has every key of fr.js", () => {
  const locales = loadLocales();
  const source = Object.keys(locales.fr);
  assertGreater(source.length, 0);
  for (const [lang, strings] of Object.entries(locales)) {
    const missing = source.filter((key) => !(key in strings));
    assertEquals(missing, [], `${lang}.js lacks keys`);
  }
});

/**
 * The literal keys a page script passes to t() or fmt() (HuneI18n.t and the
 * pages' `fmt`, which translates its pattern first): t("..."), fmt('...',
 * ...). A key built at run time is not seen; a call split over lines is.
 */
export function literalKeys(src: string): string[] {
  const call =
    /(?<![\w$.])(?:t|fmt)\(\s*("(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*')\s*[,)]/g;
  return [...src.matchAll(call)].map((m) =>
    JSON.parse(
      m[1].startsWith("'")
        ? `"${m[1].slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`
        : m[1],
    )
  );
}

Deno.test("literalKeys reads t() and fmt() keys, not other calls", () => {
  assertEquals(
    literalKeys(
      `t("A"); fmt("{n} b", { n }); x.t("no"); edit("no"); t('it\\'s');\n` +
        `fmt(\n  "C {x}",\n  { x })`,
    ),
    ["A", "{n} b", "it's", "C {x}"],
  );
});

Deno.test("every literal key the pages translate is in fr.js (and so in every locale)", () => {
  const fr = loadLocales().fr;
  const pages = path.join(dir, "..");
  let seen = 0;
  for (const entry of Deno.readDirSync(pages)) {
    if (!entry.name.endsWith(".js")) continue;
    const keys = literalKeys(
      Deno.readTextFileSync(path.join(pages, entry.name)),
    );
    seen += keys.length;
    const missing = [...new Set(keys.filter((k) => !Object.hasOwn(fr, k)))];
    assertEquals(missing, [], `${entry.name}: untranslated keys`);
  }
  assertGreater(seen, 100);
});

/**
 * Every string literal between the parentheses of a t() call, so that a key
 * chosen by a ternary is seen too, and both English texts of a tn() count.
 */
export function calledKeys(src: string): string[] {
  const keys: string[] = [];
  for (const call of src.matchAll(/(?<![\w$])(t|tn)\(/g)) {
    let depth = 1;
    let i = call.index! + call[0].length;
    let code = "";
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === '"' || c === "`") {
        let j = i + 1;
        while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
        // A literal compared with is not shown.
        if (c === '"' && !/[=!]==\s*$/.test(code)) {
          keys.push(JSON.parse(src.slice(i, j + 1)));
        }
        code += '""';
        i = j + 1;
        continue;
      }
      if (c === "(") depth++;
      if (c === ")") depth--;
      code += c;
      i++;
    }
  }
  return keys;
}

Deno.test("#376 : no string a page script can pass to t() or tn() is untranslated", () => {
  const locales = loadLocales();
  const pages = path.join(dir, "..");
  const missing: string[] = [];
  for (const entry of Deno.readDirSync(pages)) {
    if (
      !entry.name.endsWith(".js") || entry.name === "i18n.js" ||
      entry.name.startsWith("hune-test")
    ) continue;
    const src = Deno.readTextFileSync(path.join(pages, entry.name));
    for (const key of new Set(calledKeys(src))) {
      for (const [lang, strings] of Object.entries(locales)) {
        if (!(key in strings)) missing.push(`${entry.name} ${lang}: ${key}`);
      }
    }
  }
  assertEquals(missing, []);
});

/** tn() of i18n.js in a language, outside the browser. */
function counter(lang: string) {
  const g = globalThis as Record<string, unknown>;
  const stubs = {
    Services: {
      locale: { appLocaleAsBCP47: lang },
      scriptloader: {
        loadSubScript() {},
      },
    },
    document: {
      title: "",
      body: { querySelectorAll: () => [] },
      documentElement: {},
      createTreeWalker: () => ({ nextNode: () => false }),
    },
    NodeFilter: { SHOW_TEXT: 4 },
    HuneLocales: { [lang]: loadLocales()[lang] },
  };
  Object.assign(g, stubs);
  new Function(
    Deno.readTextFileSync(path.join(dir, "..", "i18n.js")),
  )();
  const { tn } = g.HuneI18n as {
    tn(n: number, one: string, other: string): string;
  };
  for (const name of [...Object.keys(stubs), "HuneI18n"]) delete g[name];
  return tn;
}

Deno.test("#376 : the memory page's counts agree with their number", () => {
  const tabs = (lang: string, n: number) =>
    counter(lang)(n, "{n} tab", "{n} tabs");
  const spaces = (lang: string, n: number) =>
    counter(lang)(n, "your {n} space", "your {n} spaces");
  assertEquals(tabs("fr", 1), "1 onglet");
  assertEquals(tabs("fr", 4), "4 onglets");
  assertEquals(spaces("fr", 2), "vos 2 espaces");
  assertEquals(
    counter("fr")(1, "{n} tab, asleep", "{n} tabs, all asleep"),
    "1 onglet, en veille",
  );
  assertEquals([1, 2, 5, 21].map((n) => tabs("ru", n)), [
    "1 вкладка",
    "2 вкладки",
    "5 вкладок",
    "21 вкладка",
  ]);
  assertEquals(tabs("ar", 2), "لسانان");
});

Deno.test("the backup list's tab and space counts agree with their number", () => {
  const src = Deno.readTextFileSync(path.join(dir, "..", "settings.js"));
  for (const word of ["tab", "space"]) {
    assertEquals(
      src.includes(`t("{n} ${word}s")`),
      false,
      `${word}s: not tn()`,
    );
    assertEquals(src.includes(`"{n} ${word}", "{n} ${word}s"`), true, word);
  }
  const spaces = (lang: string, n: number) =>
    counter(lang)(n, "{n} space", "{n} spaces");
  assertEquals(spaces("fr", 1), "1 espace");
  assertEquals([1, 2, 5].map((n) => spaces("ru", n)), [
    "1 пространство",
    "2 пространства",
    "5 пространств",
  ]);
  assertEquals(spaces("ar", 2), "مساحتان");
});

Deno.test("CA-02 : a mouse word in a settings shortcut is translated", () => {
  const settings = Deno.readTextFileSync(
    path.join(dir, "..", "settings.js"),
  );
  // "Alt+click", "Ctrl+Alt+wheel": shown as a choice and as <kbd> keys.
  const combos = [
    ...settings.matchAll(/"((?:Ctrl|Alt|Shift)(?:\+[A-Za-z]+)+)"/g),
  ].map((m) => m[1]).filter((c) => /\+[a-z]+$/.test(c));
  assertGreater(combos.length, 0);
  const words = [...new Set(combos.flatMap((c) => c.split("+")))]
    .filter((w) => /^[a-z]+$/.test(w));
  const locales = loadLocales();
  for (const [lang, strings] of Object.entries(locales)) {
    const missing = words.filter((w) => !(w in strings));
    assertEquals(missing, [], `${lang}.js lacks ${missing}`);
  }
  for (
    const combo of [...settings.matchAll(/\["[\w-]+", "([^"]*\+[a-z]+)"\]/g)]
  ) {
    for (const [lang, strings] of Object.entries(locales)) {
      assertEquals(combo[1] in strings, true, `${lang}.js lacks ${combo[1]}`);
    }
  }
});

/** "Ctrl+Shift+O" gives "2+O": modifiers counted, the letter kept. */
function shortcuts(text: string): string[] {
  return [...text.matchAll(/(?:Ctrl|Strg)((?:\+[A-Za-zÀ-ÿ]+)+)/g)]
    .map((m) => m[1].split("+").filter(Boolean))
    .filter((parts) => /^[A-Z]$/.test(parts[parts.length - 1]))
    .map((parts) => `${parts.length - 1}+${parts[parts.length - 1]}`)
    .sort();
}

Deno.test("CA-02 : a translation names the same keyboard shortcut as the English text", () => {
  const locales = loadLocales();
  const wrong: string[] = [];
  for (const [lang, strings] of Object.entries(locales)) {
    for (const [english, translated] of Object.entries(strings)) {
      const want = shortcuts(english);
      if (!want.length) continue;
      if (want.join() !== shortcuts(translated).join()) {
        wrong.push(`${lang}: ${english} -> ${translated}`);
      }
    }
  }
  assertEquals(wrong, []);
});

const BRAND = new Set([
  "Hune",
  "Firefox",
  "Floorp",
  "LibreWolf",
  "Waterfox",
  "Zen",
  "Mozilla Public License 2.0",
  "hune://config",
  "Quad9",
  "Mullvad",
  "Alt",
  "Ctrl",
  "Cmd",
  "Meta",
  "Option",
  "ArrowLeft",
  "ArrowRight",
]);
const SHORTCUT = /^(Ctrl|Alt|Shift)(\+[A-Za-z0-9]+)+$/;
const unesc = (s: string) => s.replace(/\\"/g, '"');

/** Each string a Hune page or feature shows, with the files that use it. */
function sourceStrings(): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const add = (text: string, from: string) => {
    if (!found.has(text)) found.set(text, new Set());
    found.get(text)!.add(from);
  };
  const pages = path.fromFileUrl(new URL("./chrome/pages/", import.meta.url));
  for (const e of Deno.readDirSync(pages)) {
    if (!e.isFile || e.name === "i18n.js" || e.name.startsWith("hune-test")) {
      continue;
    }
    const text = Deno.readTextFileSync(path.join(pages, e.name));
    if (e.name.endsWith(".js")) {
      for (
        const m of text.matchAll(
          /\b(?:HuneI18n\.)?t\(\s*"((?:[^"\\\n]|\\.)*)"/g,
        )
      ) {
        add(unesc(m[1]), e.name);
      }
      const keyed =
        /\b(?:label|hint|lead|title|desc|caption|sub|name|text|empty|placeholder|tip)\s*:\s*"((?:[^"\\\n]|\\.)*)"/g;
      for (const m of text.matchAll(keyed)) {
        const s = unesc(m[1]);
        if (/[A-Za-z]/.test(s) && !/^[a-z0-9_.:-]+$/.test(s)) add(s, e.name);
      }
    } else if (e.name.endsWith(".html")) {
      const markup = text.replace(/<script[\s\S]*?<\/script>/g, "")
        .replace(/<!--[\s\S]*?-->/g, "");
      for (const m of markup.matchAll(/>([^<>]+)</g)) {
        const s = m[1].replace(/\s+/g, " ").trim();
        if (/[A-Za-z]/.test(s) && !/[{}$]/.test(s)) add(s, e.name);
      }
      for (
        const m of markup.matchAll(
          /\s(?:placeholder|aria-label|title)="([^"]+)"/g,
        )
      ) {
        if (!/[{}$]/.test(m[1])) add(m[1], e.name);
      }
    }
  }
  const features = path.fromFileUrl(
    new URL("../browser-features/chrome/common/", import.meta.url),
  );
  addBuiltStrings(found, pages, features);
  const walk = (dir: string) => {
    for (const e of Deno.readDirSync(dir)) {
      const p = path.join(dir, e.name);
      if (e.isDirectory) {
        if (e.name !== "test") walk(p);
      } else if (
        e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") &&
        e.name !== "locale.ts"
      ) {
        const text = Deno.readTextFileSync(p);
        for (
          const m of text.matchAll(
            /\b(?:tr|trCount)\(\s*"((?:[^"\\\n]|\\.)*)"/g,
          )
        ) add(unesc(m[1]), e.name);
        for (
          const m of text.matchAll(
            /\b(?:tr|trCount)\(\s*'((?:[^'\\\n]|\\.)*)'/g,
          )
        ) {
          add(m[1], e.name);
        }
      }
    }
  };
  for (const d of Deno.readDirSync(features)) {
    if (d.isDirectory && d.name.startsWith("hune-")) {
      walk(path.join(features, d.name));
    }
  }
  return found;
}

/**
 * Strings that never sit in a t() call: the label of a choice in an option
 * array (`["left", "On the left"]`, `[0, "Ask each site"]`), a note in a
 * table (`"Brave": "Independent index"`), a `label:` or `button:` field, and
 * a name passed to t() or tr() through a variable. The first version of this
 * test read only literal calls, so these were never checked.
 */
function addBuiltStrings(
  found: Map<string, Set<string>>,
  pages: string,
  features: string,
) {
  const add = (text: string, from: string) => {
    if (!found.has(text)) found.set(text, new Set());
    found.get(text)!.add(from);
  };
  const words = /^[A-Z][^"\\\n]*[a-z][^"\\\n]*$/;
  const pair =
    /\[\s*(?:"[a-z0-9-]*"|-?\d+)\s*,\s*"([A-Z][^"\\\n]*)"\s*(?:,\s*(?:true|false|"[^"\n]*")\s*)?\]/g;
  const fields =
    /\b(?:label|button|note|hint|desc|name)\s*:\s*"([A-Z][^"\\\n]*)"/g;
  const calls =
    /\b(?:ibtn|searchField|field|input|toggle|button)\(\s*(?:"[a-z-]+"\s*,\s*)?"([A-Z][^"\\\n]*)"/g;
  const ternary = /[?:]\s*"([A-Z][^"\\\n]*)"\s*(?=[:)])/g;
  const names = /\[\s*"([A-Z][a-z]+)"\s*,\s*"[a-z]+(?:\.[A-Za-z]+)+"/g;
  const defaults = /[(,]\s*\w+\s*=\s*"([A-Z][a-z]+)"/g;
  const rows = /^\s*"[A-Za-z() ]+":\s*"([A-Z][^"\\\n]*)",?$/gm;
  const tuple = /\[\s*"[A-Za-z ]+"\s*,\s*"#[0-9A-Fa-f]{6}"\s*,\s*"([^"\n]+)"/g;
  const first = /^\s*\["([A-Z][a-z]+)",\s*"#[0-9A-Fa-f]{6}"/gm;
  const scan = (file: string, name: string, kinds: RegExp[]) => {
    const source = Deno.readTextFileSync(file);
    for (const re of kinds) {
      for (const m of source.matchAll(re)) {
        if (words.test(m[1])) add(m[1], name);
      }
    }
  };
  for (const e of Deno.readDirSync(pages)) {
    if (
      !e.isFile || !e.name.endsWith(".js") || e.name === "i18n.js" ||
      e.name.startsWith("hune-test")
    ) continue;
    scan(path.join(pages, e.name), e.name, [
      pair,
      fields,
      tuple,
      first,
      calls,
      names,
      defaults,
      ternary,
    ]);
    if (e.name === "welcome.js") scan(path.join(pages, e.name), e.name, [rows]);
  }
  const walk = (dir: string) => {
    for (const e of Deno.readDirSync(dir)) {
      const p = path.join(dir, e.name);
      if (e.isDirectory) {
        if (e.name !== "test") walk(p);
      } else if (
        e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") &&
        e.name !== "locale.ts" && e.name !== "looks.ts"
      ) {
        scan(p, e.name, [pair, fields]);
        if (e.name === "types.ts") {
          scan(p, e.name, [/^\s+\w+: "([A-Z][^"\n]*)",$/gm]);
        }
      }
    }
  };
  for (const d of Deno.readDirSync(features)) {
    if (d.isDirectory && d.name.startsWith("hune-")) {
      walk(path.join(features, d.name));
    }
  }
}

/** The feature table of hune-theme/locale.ts, read from its source. */
function featureDictionaries(): Record<string, Set<string>> {
  const source = Deno.readTextFileSync(
    path.fromFileUrl(
      new URL(
        "../browser-features/chrome/common/hune-theme/locale.ts",
        import.meta.url,
      ),
    ),
  );
  const dicts: Record<string, Set<string>> = {};
  for (const block of source.matchAll(/^ {2}(\w+): \{([\s\S]*?)^ {2}\},?$/gm)) {
    dicts[block[1]] = new Set(
      [...block[2].matchAll(/^ {4}"((?:[^"\\\n]|\\.)*)":/gm)].map((m) =>
        unesc(m[1])
      ),
    );
  }
  return dicts;
}

Deno.test("CA-01 : every string a Hune page or feature shows has a translation in the 11 locales", () => {
  const locales = loadLocales();
  const dicts = featureDictionaries();
  const missing: string[] = [];
  for (const [text, files] of sourceStrings()) {
    if (BRAND.has(text) || SHORTCUT.test(text) || /^AND /.test(text)) continue;
    const kinds = [...files];
    if (kinds.some((f) => !f.endsWith(".ts"))) {
      for (const [lang, strings] of Object.entries(locales)) {
        if (!(text in strings)) missing.push(`pages ${lang}: ${text}`);
      }
    }
    if (kinds.some((f) => f.endsWith(".ts"))) {
      for (const [lang, strings] of Object.entries(dicts)) {
        if (!strings.has(text)) missing.push(`features ${lang}: ${text}`);
      }
    }
  }
  assertEquals(missing, []);
});

const UNIT = /^(\{n\} )?(B|KB|MB|GB)$/;

/**
 * English words a language spells the same (a loan word or a true cognate),
 * checked by hand. Anything else that equals its English key is a
 * placeholder nobody translated.
 */
const SAME_AS_ENGLISH: Record<string, string[]> = {
  de: [
    "Layout",
    "System",
    "Downloads",
    "Name",
    "Tabs",
    "Sand",
    "In {folder}",
    "Text",
    "Updates",
    "Chat",
    "Normal",
    "Details",
    "Zoom",
    "Link",
    "Screenshot",
  ],
  es: [
    "Personal",
    "General",
    "Chat",
    "Manual",
    "Normal",
    "Zoom",
    "Experimental.",
  ],
  it: [
    "In {folder}",
    "{n} password",
    "Chat",
    "Password",
    "Zoom",
    "Link",
    "Screenshot",
  ],
  pt: [
    "Layout",
    "Downloads",
    "Manual",
    "Normal",
    "Zoom",
    "Chat",
    "Experimental.",
    "Link",
  ],
};

function featureLocales(): Record<string, Record<string, string>> {
  const source = Deno.readTextFileSync(
    path.fromFileUrl(
      new URL(
        "../browser-features/chrome/common/hune-theme/locale.ts",
        import.meta.url,
      ),
    ),
  );
  const dicts: Record<string, Record<string, string>> = {};
  for (const block of source.matchAll(/^ {2}(\w+): \{([\s\S]*?)^ {2}\},?$/gm)) {
    dicts[block[1]] = new Function(`return {${block[2]}}`)();
  }
  return dicts;
}

/** Keys of `lang` that still hold the English text or nothing. */
function untranslated(
  lang: string,
  source: Record<string, string>,
  strings: Record<string, string>,
): { missing: string[]; placeholders: string[] } {
  const same = new Set(SAME_AS_ENGLISH[lang] ?? []);
  const missing: string[] = [];
  const placeholders: string[] = [];
  for (const key of Object.keys(source)) {
    if (!(key in strings)) missing.push(key);
    else if (
      strings[key] === key && source[key] !== key && !UNIT.test(key) &&
      !same.has(key)
    ) placeholders.push(key);
  }
  return { missing, placeholders };
}

Deno.test("P9 : no page string of the ten other languages is still English", () => {
  const locales = loadLocales();
  for (const [lang, strings] of Object.entries(locales)) {
    if (lang === "fr" || lang === "en") continue;
    const { missing, placeholders } = untranslated(
      lang,
      locales.fr,
      strings,
    );
    assertEquals([missing, placeholders], [[], []], `${lang}.js`);
  }
});

Deno.test("P9 : no window string of the ten other languages is still English", () => {
  const dicts = featureLocales();
  assertGreater(Object.keys(dicts.fr).length, 100);
  for (const [lang, strings] of Object.entries(dicts)) {
    if (lang === "fr") continue;
    const { missing, placeholders } = untranslated(lang, dicts.fr, strings);
    assertEquals([missing, placeholders], [[], []], `locale.ts ${lang}`);
  }
});

Deno.test("P9 : the list of words spelled like English only holds words that really are spelled like English", () => {
  const locales = loadLocales();
  const dicts = featureLocales();
  for (const [lang, words] of Object.entries(SAME_AS_ENGLISH)) {
    for (const word of words) {
      const used = locales[lang][word] === word || dicts[lang]?.[word] === word;
      assertEquals(used, true, `${lang}: "${word}" is translated, drop it`);
    }
  }
});

Deno.test("P9 : a translation keeps the {placeholders} of the English text", () => {
  const dicts = featureLocales();
  const sets = {
    pages: loadLocales(),
    window: dicts,
  };
  const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  const wrong: string[] = [];
  for (const [where, locales] of Object.entries(sets)) {
    for (const [lang, strings] of Object.entries(locales)) {
      for (const [english, translated] of Object.entries(strings)) {
        const want = names(english.split("|")[0]);
        // Arabic writes "one tab" and "two tabs" in words, without the number.
        const ok = lang === "ar"
          ? names(translated).split(",").every((n) => !n || want.includes(n))
          : want === names(translated);
        if (!ok) {
          wrong.push(`${where} ${lang}: ${english} -> ${translated}`);
        }
      }
    }
  }
  assertEquals(wrong, []);
});

Deno.test("v0.9 behaviour test : every word of the shortcuts page (sections, actions, buttons) is translated in the 11 locales", async () => {
  const { SHORTCUT_LIST, SHORTCUT_SECTIONS } = await import(
    "../browser-features/chrome/common/hune-theme/shortcut-list.ts"
  );
  const locales = loadLocales();
  const visible = new Set<string>([
    ...SHORTCUT_SECTIONS,
    ...SHORTCUT_LIST.map((e: { action: string }) => e.action),
    "Find a shortcut",
    "No shortcut matches.",
    "Clear…",
    "Click again to confirm",
  ]);
  const missing: string[] = [];
  for (const [lang, strings] of Object.entries(locales)) {
    for (const text of visible) {
      if (!(text in strings)) missing.push(`${lang}: ${text}`);
    }
  }
  assertEquals(missing, []);
});

Deno.test("v0.9 behaviour test : a button made by confirmButton() has its label and its question in the locales", () => {
  const settings = Deno.readTextFileSync(
    path.fromFileUrl(new URL("./chrome/pages/settings.js", import.meta.url)),
  );
  const locales = loadLocales();
  const missing: string[] = [];
  for (
    const m of settings.matchAll(
      /confirmButton\(\s*"((?:[^"\\\n]|\\.)*)"\s*,\s*"((?:[^"\\\n]|\\.)*)"/g,
    )
  ) {
    for (const text of [unesc(m[1]), unesc(m[2])]) {
      for (const [lang, strings] of Object.entries(locales)) {
        if (!(text in strings)) missing.push(`${lang}: ${text}`);
      }
    }
  }
  assertEquals(missing, []);
});
