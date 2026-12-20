// SPDX-License-Identifier: MPL-2.0
import { assertEquals, assertThrows } from "@std/assert";
import { existsSync } from "@std/fs";
import * as path from "@std/path";
import { LINUX_LOOSE, packOmni, rootManifest } from "./omni.ts";

Deno.test("rootManifest lists every manifest", () => {
  assertEquals(
    rootManifest(["chrome/chrome.manifest", "hune/hune.manifest"]),
    "manifest chrome/chrome.manifest\nmanifest hune/hune.manifest\n",
  );
});

Deno.test("packOmni refuses a folder that is already packed", () => {
  const dir = Deno.makeTempDirSync({ prefix: "omni-test-" });
  try {
    const ja = path.join(dir, "omni.ja");
    Deno.writeTextFileSync(ja, "x");
    Deno.mkdirSync(path.join(dir, "chrome"));
    assertThrows(() => packOmni(dir), Error, "already packed");
    assertEquals(Deno.readTextFileSync(ja), "x");
    assertEquals(Deno.statSync(path.join(dir, "chrome")).isDirectory, true);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("packOmni keeps the Linux window icons as files", () => {
  const dir = Deno.makeTempDirSync({ prefix: "omni-test-" });
  try {
    const browser = path.join(dir, "browser");
    const icons = path.join(browser, "chrome", "icons", "default");
    Deno.mkdirSync(icons, { recursive: true });
    Deno.writeTextFileSync(path.join(icons, "default16.png"), "icon");
    Deno.writeTextFileSync(path.join(browser, "chrome", "a.manifest"), "a");
    Deno.mkdirSync(path.join(dir, "chrome"));
    Deno.writeTextFileSync(path.join(dir, "chrome", "b.manifest"), "b");
    packOmni(dir, LINUX_LOOSE);
    // GTK reads them from the disk: next to browser/omni.ja, not in it.
    assertEquals(
      Deno.readTextFileSync(path.join(icons, "default16.png")),
      "icon",
    );
    assertEquals([...Deno.readDirSync(path.join(browser, "chrome"))].length, 1);
    assertEquals(
      [...Deno.readDirSync(dir)].map((e) => e.name).sort(),
      ["browser", "omni.ja"],
    );
    const bytes = Deno.readFileSync(path.join(browser, "omni.ja"));
    const text = new TextDecoder("latin1").decode(bytes);
    assertEquals(text.includes("chrome/a.manifest"), true);
    assertEquals(text.includes("default16.png"), false);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test({
  name: "packOmni puts the Linux window icons back when the archive fails",
  ignore: Deno.build.os === "windows" || Deno.uid() === 0,
  fn() {
    const dir = Deno.makeTempDirSync({ prefix: "omni-test-" });
    try {
      const browser = path.join(dir, "browser");
      const icons = path.join(browser, "chrome", "icons", "default");
      Deno.mkdirSync(icons, { recursive: true });
      Deno.writeTextFileSync(path.join(icons, "default16.png"), "icon");
      const locked = path.join(browser, "chrome", "locked.manifest");
      Deno.writeTextFileSync(locked, "a");
      Deno.chmodSync(locked, 0o000);
      Deno.mkdirSync(path.join(dir, "chrome"));
      Deno.writeTextFileSync(path.join(dir, "chrome", "b.manifest"), "b");
      assertThrows(() => packOmni(dir, LINUX_LOOSE));
      assertEquals(
        Deno.readTextFileSync(path.join(icons, "default16.png")),
        "icon",
      );
      assertEquals(existsSync(path.join(dir, ".loose")), false);
    } finally {
      Deno.removeSync(dir, { recursive: true });
    }
  },
});
