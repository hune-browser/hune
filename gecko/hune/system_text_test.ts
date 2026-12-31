// SPDX-License-Identifier: MPL-2.0
//
// Linux and macOS read as Windows does (#140, #155): the Mac's keys, neutral
// words where Windows names itself, and a Mac menu bar of Hune's own.
// Windows strings stay as they were.
//
//   deno test -A hune/system_text_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import {
  keysFor,
  listCombo,
  MAC_TEXT,
  macKeys,
  NEUTRAL_TEXT,
  systemText,
} from "./chrome/modules/HuneSystem.mjs";
import {
  applyMacMenu,
  HIDDEN_ITEMS,
  pageOf,
} from "./chrome/modules/HuneMacMenu.sys.mjs";
import {
  KEY_NAMES,
  localKeys,
} from "../browser-features/chrome/common/hune-theme/key-names.ts";
import { SHORTCUT_LIST } from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";

const read = (p: string) =>
  Deno.readTextFileSync(new URL(p, import.meta.url)).replaceAll("\r\n", "\n");

const same = (s: string) => s;

/** localKeys() as the browser of a system runs it. */
function keysOn(os: string, combo: string, lang: string): string {
  const g = globalThis as Record<string, unknown>;
  g.ChromeUtils = {
    importESModule: () => ({ keysFor: (s: string) => keysFor(s, os) }),
  };
  try {
    return localKeys(combo, lang);
  } finally {
    delete g.ChromeUtils;
  }
}

Deno.test("Windows gets every string and every key back untouched", () => {
  for (const en of [...Object.keys(NEUTRAL_TEXT), ...Object.keys(MAC_TEXT)]) {
    assertEquals(systemText(en, same, "WINNT"), en);
  }
  for (const os of ["WINNT", "Linux"]) {
    assertEquals(keysFor("Ctrl+Shift+P", os), "Ctrl+Shift+P");
    assertEquals(keysOn(os, "Ctrl+H", "fr"), "Ctrl+H");
  }
});

Deno.test("Mac keys: the symbols, in Apple's order", () => {
  assertEquals(keysOn("Darwin", "Ctrl+Shift+P", "fr"), "⇧⌘P");
  assertEquals(macKeys("Ctrl+1 to 9"), "⌘1 to 9");
  assertEquals(macKeys("Ctrl+Tab"), "⌃⇥");
  assertEquals(macKeys("Alt+click"), "⌥-click");
  assertEquals(macKeys("F5 und Strg+R laden"), "F5 und ⌘R laden");
});

Deno.test("Mac keys: where Firefox binds another key on the Mac", () => {
  // Read from the <key> elements of a macOS window (Hune 1.0.6 package).
  assertEquals(macKeys("Ctrl+H"), "⇧⌘H", "History: Cmd+H hides the app");
  assertEquals(macKeys("Ctrl+Shift+H"), "⌘Y");
  assertEquals(macKeys("Ctrl+Shift+F"), "⇧⌘E", "Extensions");
  assertEquals(macKeys("Ctrl+M"), "⌃M", "Mute: Cmd+M minimises");
  assertEquals(macKeys("Ctrl+Shift+Q"), "⌘Q");
  assertEquals(macKeys("Alt+Left"), "⌘←");
  // A key read from the window is already the Mac's.
  assertEquals(macKeys("Cmd+Shift+H"), "⇧⌘H");
  assertEquals(macKeys("Control+M"), "⌃M");
});

Deno.test("the space keys of the list are those each system binds", () => {
  assertEquals(listCombo("Ctrl+Alt+Right", "WINNT"), "Ctrl+Alt+Right");
  assertEquals(listCombo("Ctrl+Alt+Left", "Linux"), "Ctrl+Alt+PageUp");
  assertEquals(macKeys(listCombo("Ctrl+Alt+Right", "Darwin")!), "⌃⌘→");
  assertEquals(listCombo("Alt+D", "Darwin"), null);
});

Deno.test("no line of the shortcut list names a Windows key on a Mac", () => {
  for (const lang of Object.keys(KEY_NAMES)) {
    for (const e of SHORTCUT_LIST) {
      const combo = listCombo(e.keys, "Darwin");
      if (combo === null) continue;
      const shown = keysOn("Darwin", combo, lang);
      assert(
        !/Ctrl|Strg|Alt|Shift|Maj|Umschalt|Mayús|Maiusc|Control/.test(shown),
        `${lang} ${e.keys}: ${shown}`,
      );
    }
  }
});

const PAGES = ["settings.js", "welcome.html", "welcome.js", "memory.html"];

Deno.test("every page string that names Windows has a neutral one, in every language", () => {
  const shown = PAGES.flatMap((p) =>
    [
      ...read(`./chrome/pages/${p}`).matchAll(
        /(?:"|>)([^"<>\n]*(?:Windows|Alt\+Tab)[^"<>\n]*)(?:"|<)/g,
      ),
    ].map((m) => m[1].trim())
  )
    // Hidden outside Windows, a code path, or a search word list.
    .filter((s) => !/taskbar|\\|^default browser windows$/.test(s));
  assert(shown.length > 10, "the pages still name Windows");
  for (const s of shown) {
    assert(s in NEUTRAL_TEXT, `no neutral text for: ${s}`);
  }
  const texts = [
    ...Object.values(NEUTRAL_TEXT),
    ...Object.values(MAC_TEXT),
  ] as string[];
  for (const t of texts) assert(!t.includes("Windows"), t);
  const g = globalThis as { HuneLocales?: Record<string, object> };
  const dir = path.fromFileUrl(
    new URL("./chrome/pages/locales", import.meta.url),
  );
  for (const file of Deno.readDirSync(dir)) {
    g.HuneLocales = {};
    new Function(Deno.readTextFileSync(path.join(dir, file.name)))();
    const strings = g.HuneLocales[file.name.slice(0, -3)];
    for (const t of texts) assert(t in strings, `${file.name}: ${t}`);
  }
  delete g.HuneLocales;
});

Deno.test("t() of the pages reads the system's words and keys", () => {
  const g = globalThis as Record<string, unknown>;
  const load = (os: string) => {
    const stubs = {
      Services: {
        appinfo: { OS: os },
        locale: { appLocaleAsBCP47: "en-US" },
      },
      ChromeUtils: {
        importESModule: () => ({
          systemText: (en: string, f: (s: string) => string) =>
            systemText(en, f, os),
        }),
      },
      document: {
        title: "",
        body: { querySelectorAll: () => [] },
        documentElement: {},
        createTreeWalker: () => ({ nextNode: () => false }),
      },
      NodeFilter: { SHOW_TEXT: 4 },
    };
    Object.assign(g, stubs);
    new Function(read("./chrome/pages/i18n.js"))();
    const { t } = g.HuneI18n as { t(s: string): string };
    for (const name of [...Object.keys(stubs), "HuneI18n"]) delete g[name];
    return t;
  };
  assertEquals(load("WINNT")("Like Windows"), "Like Windows");
  assertEquals(load("Linux")("Like Windows"), "System");
  assertEquals(load("Linux")("Ctrl+D"), "Ctrl+D");
  assertEquals(load("Darwin")("Ctrl+D"), "⌘D");
});

Deno.test("the settings and what's new pages use the one helper", () => {
  const settings = read("./chrome/pages/settings.js");
  assert(!settings.includes("`Ctrl+${"), "space keys");
  assert(settings.includes("System.keysFor("));
  assert(settings.includes("System.listCombo("));
  assert(read("./chrome/pages/whatsnew.js").includes("keysFor(line.text)"));
});

Deno.test("Mac menu bar: Firefox's and Floorp's entries go, Hune's pages open", () => {
  const items = new Map<string, Record<string, unknown>>(
    HIDDEN_ITEMS.map((id) => [id, { hidden: false }]),
  );
  let disabled = true;
  const feedback = {
    hasAttribute: () => disabled,
    removeAttribute: () => disabled = false,
  };
  let command: (e: unknown) => void = () => {};
  const opened: string[] = [];
  const g = globalThis as Record<string, unknown>;
  g.Services = { prefs: { getStringPref: (_: string, d: string) => d } };
  applyMacMenu({
    getElementById: (id: string) =>
      id === "feedbackPage" ? feedback : items.get(id) ?? null,
    defaultView: {
      addEventListener: (_: string, f: (e: unknown) => void) => command = f,
    },
  }, (url: string) => opened.push(url));
  for (const [id, item] of items) assert(item.hidden, id);
  assert(!disabled, "Hune's feedback entry can be chosen");
  let stopped = 0;
  const event = (id: string) => ({
    target: { id },
    preventDefault() {},
    stopImmediatePropagation: () => stopped++,
  });
  command(event("aboutName"));
  command(event("menu_preferences"));
  command({ ...event(""), sourceEvent: { target: { id: "menu_openHelp" } } });
  command(event("menu_newNavigator"));
  assertEquals(opened.slice(0, 2), ["about:settings#about", "about:settings"]);
  assert(opened[2].includes("hune-browser/hune"), "Hune's help page");
  assertEquals([opened.length, stopped], [3, 3], "other commands go through");
  assertEquals(pageOf(event("toString")), "");
  delete g.Services;
  assert(read("./chrome/hune.manifest").includes("HuneMacMenu.initWindow"));
});

Deno.test("on a Mac the top bar keeps room at its far end too", () => {
  assert(
    /@media \(-moz-platform: macos\) \{\s*:root\[hune-theme\] #nav-bar \{\s*padding-inline: var\(--s-2\) !important;/
      .test(read("./chrome/theme/frame.css")),
  );
});

/** A click on Settings' "Make default" with this system and this module. */
async function makeDefault(os: string, browser: Record<string, unknown>) {
  const settings = read("./chrome/pages/settings.js");
  const from = settings.indexOf("  function renderDefaultBrowser(");
  const source = settings.slice(from, settings.indexOf("\n  }\n", from) + 4);
  const hint = { textContent: "" };
  let click: () => unknown = () => {};
  const button = {
    hidden: false,
    addEventListener: (_: string, f: () => unknown) => click = f,
  };
  const render = new Function(
    "hintOf",
    "button",
    "t",
    "chromeWindow",
    "ChromeUtils",
    "System",
    `${source}; return renderDefaultBrowser;`,
  )(
    () => hint,
    () => button,
    (en: string) => systemText(en, same, os),
    () => null,
    { importESModule: () => ({ HuneDefaultBrowser: browser }) },
    { systemName: () => os },
  );
  render({ append() {} }, {});
  await click();
  return { text: hint.textContent, hidden: button.hidden };
}

Deno.test("Make default says how it went off Windows", async () => {
  const pick = "Pick Hune as your default browser in your system's settings.";
  const texts = {
    done: "Hune is your default browser",
    asked: "Confirm Hune as your default browser if your system asks.",
    failed: pick,
    impossible: pick,
  };
  for (const [result, text] of Object.entries(texts)) {
    const got = await makeDefault("Linux", {
      makeDefault: () => Promise.resolve(result),
    });
    assertEquals(got, { text, hidden: result === "done" }, result);
  }
  // Windows keeps openSettings() and its words.
  const windows = await makeDefault("WINNT", {
    openSettings() {},
    makeDefault: () => Promise.reject(new Error("not on Windows")),
  });
  assertEquals(windows.text, "Pick Hune in Windows' default apps.");
  // Before makeDefault() exists, a copy that cannot says where to pick Hune.
  const old = await makeDefault("Linux", {
    openSettings() {
      throw new Error("no registration");
    },
  });
  assertEquals(old.text, pick);
});
