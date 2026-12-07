// SPDX-License-Identifier: MPL-2.0
//
// The pref files of the redesign (design/refonte/PLAN.md, T0): apply.ts
// appends hune/prefs/*.js to the runtime's defaults in one fixed order.
//
//   deno test -A hune/apply_test.ts

import * as path from "@std/path";
import { assert, assertEquals } from "@std/assert";
import {
  applyPrefs,
  ENGINE_REGISTRY_FROM,
  ENGINE_REGISTRY_TO,
  huneprefs,
  patchWideSubstring,
  PREF_FILES,
} from "./apply.ts";

const HUNE_DIR = path.dirname(path.fromFileUrl(import.meta.url));

Deno.test("CA-01 : the pref files are appended in a fixed order", () => {
  assertEquals(PREF_FILES, [
    "hune.js",
    "topbar.js",
    "sidebar.js",
    "pages.js",
    "firstrun.js",
    "space-theme.js",
  ]);
  const onDisk = [...Deno.readDirSync(path.join(HUNE_DIR, "prefs"))]
    .filter((e) => e.isFile && e.name.endsWith(".js"))
    .map((e) => e.name).sort();
  assertEquals(onDisk, [...PREF_FILES].sort(), "every file is listed");

  const text = huneprefs();
  const at = PREF_FILES.map((f) => text.indexOf(`// --- prefs/${f} ---`));
  assert(at.every((i) => i >= 0), "each file is marked");
  assertEquals([...at].sort((a, b) => a - b), at, "in PREF_FILES order");
});

Deno.test("CA-01 : a later pref file wins, and applying twice changes nothing", () => {
  const tmp = Deno.makeTempDirSync({ prefix: "hune-apply-test-" });
  try {
    const prefs = path.join(tmp, "prefs");
    Deno.mkdirSync(prefs);
    for (const f of PREF_FILES) {
      Deno.writeTextFileSync(
        path.join(prefs, f),
        `// ${f}\r\npref("hune.test.from", "${f}");\r\n`,
      );
    }
    const text = huneprefs(prefs);
    const values = [...text.matchAll(/pref\("hune\.test\.from", "([^"]+)"\)/g)]
      .map((m) => m[1]);
    assertEquals(values, PREF_FILES, "one block per file, in order");
    assert(!text.includes("\r"), "line ends normalised");

    const defaults = path.join(tmp, "bin", "browser/defaults/preferences");
    Deno.mkdirSync(defaults, { recursive: true });
    const huneJs = path.join(defaults, "hune.js");
    Deno.writeTextFileSync(
      huneJs,
      'pref("firefox.own", 1);\n\n' +
        "// --- Hune prefs begin (hune/prefs/hune.js) ---\n" +
        'pref("left.from.an.old.build", 1);\n' +
        "// --- Hune prefs end ---\n",
    );
    const apply = () => {
      applyPrefs(path.join(tmp, "bin"), {
        target: "linux",
        rebrandLauncher: false,
        prefsDir: prefs,
        log: () => {},
      });
      return Deno.readTextFileSync(huneJs);
    };
    const once = apply();
    assert(!once.includes("left.from.an.old.build"), "old block replaced");
    assert(once.startsWith('pref("firefox.own", 1);'), "runtime's own kept");
    const last = [...once.matchAll(/pref\("hune\.test\.from", "([^"]+)"\)/g)]
      .map((m) => m[1]).at(-1);
    assertEquals(last, "space-theme.js", "the last file is read last");
    assertEquals(apply(), once, "idempotent");
  } finally {
    Deno.removeSync(tmp, { recursive: true });
  }
});

const wide = (text: string) => {
  const b = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) b[i * 2] = text.charCodeAt(i);
  return b;
};

Deno.test("RC2 defect D : the engine's registry paths go under Hune, same length", () => {
  const FROM = ENGINE_REGISTRY_FROM;
  const TO = ENGINE_REGISTRY_TO;
  const bs = "\\";
  assertEquals(FROM.length, TO.length);
  assert(!/floorp|ablaze/i.test(TO));
  const key = `SOFTWARE${bs}${FROM}${bs}PreXULSkeletonUISettings`;
  const file = new Uint8Array([
    1,
    2,
    ...wide(key),
    0,
    0,
    ...wide(`${bs}${FROM}${bs}profiles.ini`),
    // Narrow text and a name not followed by a path are left alone.
    ...new TextEncoder().encode(FROM),
    ...wide("AblazeFloorpMutex"),
  ]);
  const before = file.length;
  assertEquals(patchWideSubstring(file, FROM, TO), 2);
  assertEquals(file.length, before);
  const text = new TextDecoder("utf-16le").decode(
    file.slice(2, 2 + key.length * 2),
  );
  assertEquals(text, `SOFTWARE${bs}${TO}${bs}PreXULSkeletonUISettings`);
  assertEquals(patchWideSubstring(file, FROM, TO), 0, "twice changes nothing");
  assert(new TextDecoder().decode(file).includes(FROM), "narrow text kept");
});
