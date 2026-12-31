// SPDX-License-Identifier: MPL-2.0
//
// RC6 G2 (page speed) and E2 (the translator for real users), on the pref
// files and the QA helpers that prove them (docs/light.md, "Page speed pass
// of RC6"; docs/prd-rc6.md). The live side is QA `budget`, QA
// `translations-name` and hune/prefcheck.ts.
//
//   deno test -A hune/speed_prefs_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";
import * as path from "@std/path";
import { huneprefs } from "./apply.ts";
import { parseVariant } from "./autotest-bench.ts";
import { workNotSkipped } from "./qa-budget.ts";
import { translationsOff } from "./qa-rc6pages.ts";

const HUNE_DIR = path.dirname(path.fromFileUrl(import.meta.url));

/** The value Firefox ends up with: the last definition of the name. */
function lastValue(name: string): string | undefined {
  const esc = name.replace(/\./g, "\\.");
  const all = [
    ...huneprefs().matchAll(new RegExp(`^pref\\("${esc}",\\s*(.+)\\);`, "gm")),
  ];
  return all.at(-1)?.[1].trim();
}

/** The comment lines right above the last definition of the name. */
function reasonOf(name: string): string {
  const lines = huneprefs().split("\n");
  const at = lines.findLastIndex((l) => l.startsWith(`pref("${name}",`));
  const out: string[] = [];
  for (let i = at - 1; i >= 0 && lines[i].startsWith("//"); i--) {
    out.unshift(lines[i]);
  }
  return out.join("\n");
}

Deno.test("E2 : Hune ships the translator's switch on, with its reason", () => {
  assertEquals(lastValue("browser.translations.enable"), "true");
  assert(/translat/i.test(reasonOf("browser.translations.enable")));
  // The local AI switch stays off; the translator does not depend on it.
  assertEquals(lastValue("browser.ml.enable"), "false");
});

Deno.test("E2 : no QA script forces the translator's switch on", () => {
  for (const e of Deno.readDirSync(HUNE_DIR)) {
    if (!/^(qa|autotest).*\.ts$/.test(e.name) || e.name.endsWith("_test.ts")) {
      continue;
    }
    const src = Deno.readTextFileSync(path.join(HUNE_DIR, e.name));
    assert(
      !/setBoolPref\(\s*["']browser\.translations\.enable["']\s*,\s*true/
        .test(src) &&
        !/["']browser\.translations\.enable["']\s*:\s*true/.test(src),
      `${e.name} forces browser.translations.enable`,
    );
  }
});

Deno.test("E2 : what turns the translator off for a user is named", () => {
  const on = {
    shipped: true,
    marionette: true,
    userValue: false,
    locked: false,
    enabled: true,
    aiControl: "default",
    aiDefault: "available",
    engineSupported: true,
  };
  assertEquals(translationsOff(on), []);
  assertEquals(translationsOff({ ...on, shipped: false, enabled: false }), [
    "the build ships browser.translations.enable off",
    "the switch reads off",
  ]);
  assertEquals(translationsOff({ ...on, shipped: undefined }), [
    "the build ships browser.translations.enable off",
  ]);
  assertEquals(translationsOff({ ...on, locked: true }), [
    "a policy locks the switch",
  ]);
  assertEquals(translationsOff({ ...on, aiDefault: "blocked" }), [
    "Firefox's AI controls block translations",
  ]);
  assertEquals(translationsOff({ ...on, engineSupported: false }), [
    "the engine is not supported here",
  ]);
});

Deno.test("G2 : the search results categoriser is off, with its reason", () => {
  const name = "browser.search.serpEventTelemetryCategorization.enabled";
  assertEquals(lastValue(name), "false");
  assert(/telemetry/i.test(reasonOf(name)), reasonOf(name));
});

Deno.test("G2 : privacy defaults the speed pass must not weaken stay", () => {
  for (
    const [name, value] of [
      ["network.prefetch-next", "false"],
      ["network.dns.disablePrefetch", "true"],
      ["network.predictor.enabled", "false"],
      ["network.http.speculative-parallel-limit", "0"],
      ["browser.urlbar.speculativeConnect.enabled", "false"],
      ["browser.places.speculativeConnect.enabled", "false"],
      ["browser.contentblocking.category", '"strict"'],
      ["dom.security.https_only_mode", "true"],
    ]
  ) assertEquals(lastValue(name), value, name);
});

Deno.test("G2 : QA budget names the work that did not stay off", () => {
  assertEquals(
    workNotSkipped({
      serpCategorization: false,
      serpStore: false,
      aboutProcess: false,
      languageRead: true,
      languageWorker: false,
    }),
    [],
  );
  assertEquals(
    workNotSkipped({
      serpCategorization: true,
      serpStore: true,
      aboutProcess: true,
      languageRead: false,
      languageWorker: true,
    }),
    [
      "G2: the search results categoriser is on",
      "G2: the search results categoriser opened its store",
      "an empty process is kept for Firefox's new tab page",
      "a page's language is not read",
      "the language worker stays in memory once idle",
    ],
  );
  assertEquals(workNotSkipped({}).length, 5, "an unread answer is not a pass");
});

Deno.test("G2 : the compare phase reads a pref variant inline or from a file", () => {
  assertEquals(parseVariant(""), null);
  assertEquals(parseVariant('{"a.b": true, "c": 2, "d": "x"}'), {
    "a.b": true,
    c: 2,
    d: "x",
  });
  assertEquals(
    parseVariant("v.json", (f) => f === "v.json" ? '{"a": false}' : ""),
    { a: false },
  );
  assertThrows(() => parseVariant("v.json", () => "[1]"));
  assertThrows(() => parseVariant("{}"));
  assertThrows(() => parseVariant('{"a": null}'));
  assertThrows(() => parseVariant('{"a": {"b": 1}}'));
});
