// SPDX-License-Identifier: MPL-2.0
//
// Engine names the packaging rewrites in the binaries, the libraries'
// version values and the UI files left out of the package
// (docs/branding-residue.md).
//
//   deno test -A hune/branding_residue_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";
import * as path from "@std/path";
import {
  applyEngineNameFix,
  BRANDING_DROPPED,
  ENGINE_NAME_FIXES,
  huneLibraryValue,
  RUNTIME_FIXES,
} from "./apply.ts";
import { isUiShipped, renameUiFiles, UI_RENAMES } from "./package.ts";
import {
  assertResidue,
  countWords,
  loadBaseline,
  residueRegressions,
  scanResidue,
} from "./residue.ts";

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

Deno.test("the packaged UI has no source map, no unit test, no developer notes", () => {
  assert(!isUiShipped("index.js.map", false));
  assert(!isUiShipped("Policy.test.mjs", false));
  assert(!isUiShipped("test", true));
  assert(!isUiShipped("README.md", false));
  assert(!isUiShipped("UPSTREAM.json", false));
  assert(isUiShipped("index.js", false));
  assert(isUiShipped("modules", true));
  assert(isUiShipped("LEPTON", false));
});

Deno.test("UI renames: the file and its one reference take a name without an engine", () => {
  const dir = Deno.makeTempDirSync();
  try {
    for (const r of UI_RENAMES) {
      assert(WORDS.test(r.from) && !WORDS.test(r.to), r.from);
      Deno.mkdirSync(path.join(dir, r.dir), { recursive: true });
      Deno.writeTextFileSync(path.join(dir, r.dir, r.from), "a{}");
      for (const ref of r.refs) {
        Deno.writeTextFileSync(
          path.join(dir, r.dir, ref),
          `<link href="chrome://x/content/${r.from}" />`,
        );
      }
    }
    renameUiFiles(dir);
    for (const r of UI_RENAMES) {
      assertEquals(Deno.readTextFileSync(path.join(dir, r.dir, r.to)), "a{}");
      for (const ref of r.refs) {
        const text = Deno.readTextFileSync(path.join(dir, r.dir, ref));
        assert(text.includes(`/${r.to}"`) && !text.includes(r.from), text);
      }
    }
    // Run twice: the file is gone, so the package build stops.
    assertThrows(() => renameUiFiles(dir));
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("UI renames: a missing reference stops the package", () => {
  const dir = Deno.makeTempDirSync();
  try {
    const r = UI_RENAMES[0];
    Deno.mkdirSync(path.join(dir, r.dir), { recursive: true });
    Deno.writeTextFileSync(path.join(dir, r.dir, r.from), "a{}");
    for (const ref of r.refs) {
      Deno.writeTextFileSync(path.join(dir, r.dir, ref), "<html></html>");
    }
    assertThrows(() => renameUiFiles(dir), Error, "expected one reference");
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("branding: the About backdrop is loaded under Hune's name, Floorp's files go", () => {
  for (const name of BRANDING_DROPPED) assert(WORDS.test(name), name);
  const fix = RUNTIME_FIXES.find((f) => f.file.endsWith("aboutDialog.css"));
  assert(fix);
  assert(fix.from.includes("floorp-background.png"));
  assert(fix.to.includes("about-background.png") && !WORDS.test(fix.to));
});

Deno.test("residue: words are counted single-byte and UTF-16, any case", () => {
  const wide = (s: string) => [...s].flatMap((c) => [c.charCodeAt(0), 0]);
  const bytes = new Uint8Array([
    ...new TextEncoder().encode("Floorp noraneko ABLAZE firefox "),
    ...wide("FloorpToast"),
  ]);
  assertEquals(countWords(bytes), 4);
  assertEquals(countWords(new TextEncoder().encode("Hune")), 0);
});

Deno.test("residue: a folder's names, binaries and text are counted apart", () => {
  const dir = Deno.makeTempDirSync();
  try {
    Deno.mkdirSync(path.join(dir, "noraneko"));
    Deno.writeTextFileSync(path.join(dir, "noraneko", "a.mjs"), "Floorp x; ok");
    Deno.writeTextFileSync(path.join(dir, "xul.dll"), "Floorp Floorp");
    Deno.writeTextFileSync(path.join(dir, "hune.txt"), "Hune");
    // An installed folder's uninstaller is Inno Setup's, not the package's.
    Deno.writeTextFileSync(path.join(dir, "unins000.dat"), "noraneko");
    const r = scanResidue(dir);
    assertEquals([r.binaries, r.names, r.text], [2, 1, 1]);
    assertEquals(r.paths, ["noraneko"]);
    assertEquals(r.files["noraneko/a.mjs"], 1);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test({
  name: "residue: archives (omni.ja) are opened and counted",
  ignore: Deno.build.os !== "windows",
  fn() {
    const dir = Deno.makeTempDirSync();
    const src = Deno.makeTempDirSync();
    try {
      Deno.writeTextFileSync(path.join(src, "floorp-x.css"), "noraneko");
      const out = new Deno.Command(
        path.join(
          Deno.env.get("SystemRoot") ?? "C:\\Windows",
          "System32",
          "tar.exe",
        ),
        {
          args: [
            "--format",
            "zip",
            "-c",
            "-f",
            path.join(dir, "omni.ja"),
            "floorp-x.css",
          ],
          cwd: src,
        },
      ).outputSync();
      assert(out.success);
      const r = scanResidue(dir);
      assertEquals(r.paths, ["omni.ja!/floorp-x.css"]);
      assertEquals(r.text, 1);
    } finally {
      Deno.removeSync(dir, { recursive: true });
      Deno.removeSync(src, { recursive: true });
    }
  },
});

Deno.test("residue: only a higher count is a regression", () => {
  const base = { binaries: 10, names: 5, text: 100 };
  assertEquals(residueRegressions(base, base), []);
  assertEquals(
    residueRegressions({ binaries: 9, names: 4, text: 99 }, base),
    [],
  );
  assertEquals(
    residueRegressions({ binaries: 10, names: 6, text: 100 }, base),
    ["names: 6 > 5"],
  );
});

Deno.test("residue: the Windows baseline is recorded, a package above it fails", () => {
  const base = loadBaseline("windows");
  assert(base);
  for (const k of ["binaries", "names", "text"] as const) {
    assert(Number.isInteger(base[k]) && base[k] >= 0, k);
  }
  assertEquals(loadBaseline("nowhere"), null);
  const dir = Deno.makeTempDirSync();
  try {
    Deno.writeTextFileSync(
      path.join(dir, "a.js"),
      "floorp ".repeat(base.text + 1),
    );
    assertThrows(() => assertResidue(dir, "windows"), Error, "text:");
    assert(assertResidue(dir, "nowhere").line.includes("baseline none"));
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});
