// SPDX-License-Identifier: MPL-2.0
//
// Engine names the packaging rewrites in the binaries, the libraries'
// version values and the UI files left out of the package
// (docs/branding-residue.md).
//
//   deno test -A hune/branding_residue_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  applyEngineNameFix,
  ENGINE_NAME_FIXES,
  huneLibraryValue,
  RUNTIME_FIXES,
} from "./apply.ts";
import { isUiShipped } from "./package.ts";

const WORDS = /floorp|ablaze|noraneko|firefox/i;

function encode(text: string, kind: "wide" | "narrow"): number[] {
  return [...text].flatMap((c) =>
    kind === "wide" ? [c.charCodeAt(0), 0] : [c.charCodeAt(0)]
  );
}

Deno.test("every engine name fix is as long as its text and names no engine", () => {
  assert(ENGINE_NAME_FIXES.length > 0);
  for (const fix of ENGINE_NAME_FIXES) {
    assertEquals(fix.to.length, fix.from.length, fix.from);
    assert(WORDS.test(fix.from), `${fix.from} is not an engine name`);
    assert(!WORDS.test(fix.to), `${fix.to} still names an engine`);
  }
});

Deno.test("each engine name is found, replaced, and not found again", () => {
  for (const fix of ENGINE_NAME_FIXES) {
    const file = new Uint8Array([
      1,
      2,
      ...encode(`<${fix.from}>`, fix.kind),
      0,
      0,
      // The same text in the other width is not one of this fix's.
      ...encode(`<${fix.from}>`, fix.kind === "wide" ? "narrow" : "wide"),
    ]);
    const size = file.length;
    assertEquals(applyEngineNameFix(file, fix), 1, fix.from);
    assertEquals(file.length, size);
    assertEquals(applyEngineNameFix(file, fix), 0, `${fix.from} twice`);
  }
});

Deno.test("library version values: only the engine's words change", () => {
  assertEquals(huneLibraryValue("ProductName", "Floorp"), "Hune");
  assertEquals(huneLibraryValue("FileDescription", "Mozilla Firefox"), "Hune");
  for (
    const [key, value] of [
      ["CompanyName", "Mozilla Foundation"],
      ["ProductName", "Windows App SDK"],
      ["LegalCopyright", "License: MPL 2"],
      ["LegalTrademarks", "Mozilla"],
      ["OriginalFilename", "nss3.dll"],
    ]
  ) {
    assertEquals(huneLibraryValue(key, value), value);
  }
});

Deno.test("about:buildconfig text fixes name no engine", () => {
  const fixes = RUNTIME_FIXES.filter((f) =>
    f.file.endsWith("buildconfig.html")
  );
  assertEquals(fixes.length, 4);
  for (const fix of fixes) assert(!WORDS.test(fix.to), fix.to);
});

Deno.test("the packaged UI has no source map and no unit test", () => {
  assert(!isUiShipped("index.js.map", false));
  assert(!isUiShipped("Policy.test.mjs", false));
  assert(!isUiShipped("test", true));
  assert(isUiShipped("index.js", false));
  assert(isUiShipped("modules", true));
});
