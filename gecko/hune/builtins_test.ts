// SPDX-License-Identifier: MPL-2.0
//
// The runtime's built-in add-ons Hune leaves out (apply.ts,
// UNUSED_BUILTIN_ADDONS) and the one-time rescan of the profiles that still
// list them (chrome/modules/HuneBuiltins.sys.mjs). docs/light.md, "Built-in
// add-ons left out".
//
//   deno test -A hune/builtins_test.ts

import * as path from "@std/path";
import { assert, assertEquals } from "@std/assert";
import {
  type ApplyOptions,
  BUILT_IN_ADDONS_JSON,
  dropBuiltinAddons,
  UNUSED_BUILTIN_ADDONS,
} from "./apply.ts";
import {
  BUILD_ID_PREF,
  CHECKED_PREF,
  DROPPED_BUILTINS,
  forgetDroppedBuiltins,
} from "./chrome/modules/HuneBuiltins.sys.mjs";

const HUNE_DIR = path.dirname(path.fromFileUrl(import.meta.url));
const GECKO = path.dirname(HUNE_DIR);

const RUNTIME_LIST = [
  ["formautofill@mozilla.org", "formautofill"],
  ["ipp-activator@mozilla.com", "ipp-activator"],
  ["newtab@mozilla.org", "newtab"],
  ["pictureinpicture@mozilla.org", "pictureinpicture"],
  ["addons-search-detection@mozilla.com", "search-detection"],
  ["webcompat@mozilla.org", "webcompat"],
];

const opts = (lines: string[]): ApplyOptions => ({
  target: "windows",
  rebrandLauncher: false,
  log: (m) => lines.push(m),
});

function fakeRuntime(): string {
  const bin = Deno.makeTempDirSync({ prefix: "hune-builtins-test-" });
  const list = path.join(bin, BUILT_IN_ADDONS_JSON);
  Deno.mkdirSync(path.dirname(list), { recursive: true });
  Deno.writeTextFileSync(
    list,
    JSON.stringify({
      builtins: RUNTIME_LIST.map(([id, dir]) => ({
        addon_id: id,
        addon_version: "1.0",
        res_url: `resource://builtin-addons/${dir}/`,
      })),
      dictionaries: { "en-US": "dictionaries/en-US.dic" },
    }),
  );
  for (const [, dir] of RUNTIME_LIST) {
    const folder = path.join(bin, "browser/chrome/browser/builtin-addons", dir);
    Deno.mkdirSync(folder, { recursive: true });
    Deno.writeTextFileSync(path.join(folder, "manifest.json"), "{}");
  }
  return bin;
}

Deno.test("perf-v2: the two unused built-in add-ons leave the list and the package, the others stay", () => {
  const bin = fakeRuntime();
  try {
    const lines: string[] = [];
    dropBuiltinAddons(bin, opts(lines));
    const data = JSON.parse(
      Deno.readTextFileSync(path.join(bin, BUILT_IN_ADDONS_JSON)),
    );
    assertEquals(
      data.builtins.map((b: { addon_id: string }) => b.addon_id),
      [
        "formautofill@mozilla.org",
        "newtab@mozilla.org",
        "pictureinpicture@mozilla.org",
        "webcompat@mozilla.org",
      ],
    );
    assertEquals(
      data.dictionaries,
      { "en-US": "dictionaries/en-US.dic" },
      "the rest of the file is kept",
    );
    const dirs = [
      ...Deno.readDirSync(
        path.join(bin, "browser/chrome/browser/builtin-addons"),
      ),
    ].map((e) => e.name).sort();
    assertEquals(dirs, [
      "formautofill",
      "newtab",
      "pictureinpicture",
      "webcompat",
    ]);
    assert(lines.some((l) => l.includes("2 left out")), lines.join("\n"));

    const again: string[] = [];
    dropBuiltinAddons(bin, opts(again));
    assert(
      again.some((l) => l.includes("0 left out")),
      "applying twice is safe",
    );
  } finally {
    Deno.removeSync(bin, { recursive: true });
  }
});

Deno.test("perf-v2: a runtime without the list is left alone", () => {
  const bin = Deno.makeTempDirSync({ prefix: "hune-builtins-test-" });
  try {
    const lines: string[] = [];
    dropBuiltinAddons(bin, opts(lines));
    assert(lines.some((l) => l.includes("not found, skipped")));
  } finally {
    Deno.removeSync(bin, { recursive: true });
  }
});

Deno.test("perf-v2: the profile rescan names the same add-ons apply.ts leaves out", () => {
  assertEquals(
    [...DROPPED_BUILTINS].sort(),
    Object.keys(UNUSED_BUILTIN_ADDONS).sort(),
  );
  for (const { dir, reason } of Object.values(UNUSED_BUILTIN_ADDONS)) {
    assert(RUNTIME_LIST.some(([, d]) => d === dir), dir);
    assert(reason.length > 20, `a reason for ${dir}`);
  }
});

/** Every text file Hune and Floorp ship from this repository. */
function* sources(dir: string): Generator<string> {
  for (const e of Deno.readDirSync(dir)) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory) yield* sources(p);
    else if (
      /\.(m?[jt]sx?|mts|json|manifest|css|html|ftl|ini|yaml)$/.test(e.name)
    ) {
      yield p;
    }
  }
}

Deno.test("perf-v2: nothing Hune or Floorp ships names the add-ons left out", () => {
  const allowed = new Set([
    path.join(HUNE_DIR, "apply.ts"),
    path.join(HUNE_DIR, "chrome", "modules", "HuneBuiltins.sys.mjs"),
  ]);
  const roots = [
    "browser-features",
    "bridge",
    "static",
    "hune/chrome",
    "hune/prefs",
    "hune/policies",
    "i18n",
  ].map((r) => path.join(GECKO, r)).filter((r) => {
    try {
      return Deno.statSync(r).isDirectory;
    } catch {
      return false;
    }
  });
  const needles = [
    ...Object.keys(UNUSED_BUILTIN_ADDONS),
    "addonsSearchDetection",
    "ippActivator",
    "builtin-addons/search-detection",
    "builtin-addons/ipp-activator",
  ];
  const hits: string[] = [];
  for (const root of roots) {
    for (const file of sources(root)) {
      if (allowed.has(file)) continue;
      const text = Deno.readTextFileSync(file);
      for (const n of needles) if (text.includes(n)) hits.push(`${file}: ${n}`);
    }
  }
  assertEquals(hits, []);
});

function fakePrefs(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getStringPref: (n: string, f: string) => values.get(n) ?? f,
    setStringPref: (n: string, v: string) => void values.set(n, v),
    clearUserPref: (n: string) => void values.delete(n),
  };
}

Deno.test("perf-v2: a profile that still lists a dropped add-on is rescanned once", async () => {
  const prefs = fakePrefs({ [BUILD_ID_PREF]: "20261124142337" });
  const asked: string[] = [];
  const found = await forgetDroppedBuiltins((id: string) => {
    asked.push(id);
    return Promise.resolve(id === "ipp-activator@mozilla.com" ? {} : null);
  }, prefs);
  assertEquals(found, "ipp-activator@mozilla.com");
  assert(!prefs.values.has(BUILD_ID_PREF), "the next start rescans");
  assertEquals(prefs.values.get(CHECKED_PREF), DROPPED_BUILTINS.join(","));

  prefs.values.set(BUILD_ID_PREF, "20261124142337");
  asked.length = 0;
  assertEquals(
    await forgetDroppedBuiltins(() => Promise.resolve({}), prefs),
    null,
  );
  assertEquals(asked, [], "checked once per profile");
  assertEquals(prefs.values.get(BUILD_ID_PREF), "20261124142337");
});

Deno.test("perf-v2: a profile without them keeps its build id", async () => {
  const prefs = fakePrefs({ [BUILD_ID_PREF]: "20261124142337" });
  assertEquals(
    await forgetDroppedBuiltins(() => Promise.resolve(null), prefs),
    null,
  );
  assertEquals(prefs.values.get(BUILD_ID_PREF), "20261124142337");
  assertEquals(prefs.values.get(CHECKED_PREF), DROPPED_BUILTINS.join(","));
});

Deno.test("perf-v2: the rescan runs at idle and its pref has a default with a reason", () => {
  const manifest = Deno.readTextFileSync(
    path.join(HUNE_DIR, "chrome", "hune.manifest"),
  );
  assert(
    /^category browser-idle-startup resource:\/\/hune-modules\/HuneBuiltins\.sys\.mjs HuneBuiltins\.startup\r?$/m
      .test(manifest),
  );
  const prefs = Deno.readTextFileSync(path.join(HUNE_DIR, "prefs", "hune.js"));
  assert(
    /\/\/[^\n]*\r?\n(\/\/[^\n]*\r?\n)*pref\("hune\.builtins\.dropped", ""\);/
      .test(prefs),
  );
});
