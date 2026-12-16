// SPDX-License-Identifier: MPL-2.0
//
// Tests of the macOS packaging helpers (hune/macos.ts): the parts of the
// experimental Hune.app (#140) that need no Mac. Fixtures are hand-made.

import { assert, assertEquals, assertThrows } from "@std/assert";
import * as path from "@std/path";
import {
  hdiutilAttachArgs,
  hdiutilDetachArgs,
  macBundleLayout,
  MACOS_BUNDLE_ID,
  macPackageName,
  macRuntimeArtifact,
  plistString,
  rewriteMacApplicationIni,
  rewriteMacBundle,
  rewriteMacInfoPlist,
  rewriteMacInfoPlistStrings,
  setPlistString,
} from "./macos.ts";

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Floorp</string>
  <key>CFBundleDisplayName</key>
  <string>Floorp</string>
  <key>CFBundleExecutable</key>
  <string>floorp</string>
  <key>CFBundleIdentifier</key>
  <string>one.ablaze.floorp</string>
  <key>CFBundleIconFile</key>
  <string>floorp</string>
  <key>CFBundleShortVersionString</key>
  <string>12.21.5</string>
  <key>CFBundleVersion</key>
  <string>12.21.5</string>
  <key>LSMinimumSystemVersion</key>
  <string>10.15</string>
</dict>
</plist>
`;

Deno.test("macOS: the bundle layout and hdiutil commands", () => {
  const layout = macBundleLayout("/tmp/Hune.app");
  assertEquals(layout.contents, path.join("/tmp/Hune.app", "Contents"));
  assertEquals(layout.macos, path.join("/tmp/Hune.app", "Contents", "MacOS"));
  assertEquals(
    layout.resources,
    path.join("/tmp/Hune.app", "Contents", "Resources"),
  );
  assertEquals(
    layout.infoPlist,
    path.join("/tmp/Hune.app", "Contents", "Info.plist"),
  );
  assertEquals(
    hdiutilAttachArgs("/tmp/runtime.dmg", "/tmp/mount"),
    [
      "attach",
      "-nobrowse",
      "-readonly",
      "-mountpoint",
      "/tmp/mount",
      "/tmp/runtime.dmg",
    ],
  );
  assertEquals(hdiutilDetachArgs("/tmp/mount"), ["detach", "/tmp/mount"]);
  assertEquals(
    macPackageName("1.0.1"),
    "Hune-1.0.1-macos-universal.zip",
  );
  const lock = JSON.parse(
    Deno.readTextFileSync(
      new URL("../floorp-runtime.lock.json", import.meta.url),
    ),
  );
  const artifact = macRuntimeArtifact(lock.artifacts);
  assert(artifact, "the runtime lock holds a macOS dmg");
  assertEquals(artifact?.format, "dmg");
  assertEquals(artifact?.architecture, "universal");
});

Deno.test("macOS: runtime artifact lookup ignores other platforms and formats", () => {
  assertEquals(macRuntimeArtifact([]), null);
  assertEquals(
    macRuntimeArtifact([
      { platform: "windows", format: "zip" },
      { platform: "macos", format: "tar.xz" },
    ]),
    null,
  );
  assertEquals(
    macRuntimeArtifact([{ platform: "macos", format: "dmg", name: "a" }]),
    { platform: "macos", format: "dmg", name: "a" },
  );
});

Deno.test("macOS: the iconset plan uses Hune's PNG icons at every size", async () => {
  const { MAC_ICONSET } = await import("./macos.ts");
  const iconsDir = new URL("./branding/icons/", import.meta.url);
  assertEquals(MAC_ICONSET.length, 10);
  for (const entry of MAC_ICONSET) {
    assert(entry.size >= 16 && entry.size <= 1024, entry.file);
    const src = new URL(entry.source, iconsDir);
    assert(
      Deno.statSync(src).isFile,
      `${entry.file}: ${entry.source} missing`,
    );
  }
});

Deno.test("macOS: Info.plist takes Hune's names, keeping the other keys", () => {
  const out = rewriteMacInfoPlist(PLIST, "1.0.1");
  assertEquals(plistString(out, "CFBundleName"), "Hune");
  assertEquals(plistString(out, "CFBundleDisplayName"), "Hune");
  assertEquals(plistString(out, "CFBundleExecutable"), "hune");
  assertEquals(plistString(out, "CFBundleIdentifier"), MACOS_BUNDLE_ID);
  assertEquals(plistString(out, "CFBundleIconFile"), "hune.icns");
  assertEquals(plistString(out, "CFBundleShortVersionString"), "1.0.1");
  assertEquals(plistString(out, "CFBundleVersion"), "1.0.1");
  assertEquals(plistString(out, "LSMinimumSystemVersion"), "10.15");
  assertEquals(out.includes("one.ablaze.floorp"), false);
});

Deno.test("macOS: a missing plist key is inserted, a value is escaped", () => {
  const bare = `<plist><dict><key>CFBundleName</key><string>Floorp</string>
</dict></plist>`;
  const out = setPlistString(
    bare,
    "CFBundleIdentifier",
    "app.hunebrowser.hune",
  );
  assertEquals(plistString(out, "CFBundleIdentifier"), "app.hunebrowser.hune");
  const escaped = setPlistString(bare, "CFBundleName", "A & B");
  assertEquals(plistString(escaped, "CFBundleName"), "A &amp; B");
  assertThrows(
    () => setPlistString("<plist></plist>", "X", "y"),
    Error,
    "no </dict>",
  );
});

Deno.test("macOS: application.ini under Hune's names", () => {
  const ini = `[App]
Vendor=Ablaze
Name=Floorp
RemotingName=floorp
Profile=Floorp
Version=12.21.5

[AppUpdate]
URL=https://example.org/update/
`;
  const out = rewriteMacApplicationIni(ini);
  assert(out.includes("Vendor=Hune"));
  assert(out.includes("Name=Hune"));
  assert(out.includes("RemotingName=hune"));
  assert(out.includes("Profile=Hune"));
  assertEquals(out.includes("[AppUpdate]"), false);
  assert(out.includes("Version=12.21.5"));
});

Deno.test("macOS: en.lproj/InfoPlist.strings takes Hune's name", () => {
  const text = 'CFBundleName = "Floorp";\nCFBundleDisplayName = "Floorp";\n';
  const out = rewriteMacInfoPlistStrings(text);
  assertEquals(out, 'CFBundleName = "Hune";\nCFBundleDisplayName = "Hune";\n');
});

Deno.test("macOS: a fake Floorp.app bundle is rewritten in place", () => {
  const root = Deno.makeTempDirSync({ prefix: "hune-mac-test-" });
  try {
    const app = path.join(root, "Floorp.app");
    const layout = macBundleLayout(app);
    Deno.mkdirSync(layout.macos, { recursive: true });
    Deno.mkdirSync(layout.resources, { recursive: true });
    Deno.writeTextFileSync(layout.infoPlist, PLIST);
    Deno.writeTextFileSync(path.join(layout.macos, "floorp"), "binary");
    Deno.writeTextFileSync(
      layout.applicationIni,
      "Name=Floorp\nRemotingName=floorp\nProfile=Floorp\n",
    );
    const lproj = path.join(layout.resources, "en.lproj");
    Deno.mkdirSync(lproj, { recursive: true });
    Deno.writeTextFileSync(
      path.join(lproj, "InfoPlist.strings"),
      'CFBundleName = "Floorp";\n',
    );
    const old = rewriteMacBundle(app, { version: "1.0.1" });
    assertEquals(old, "floorp");
    assertEquals(existsSyncPath(path.join(layout.macos, "floorp")), false);
    assertEquals(existsSyncPath(path.join(layout.macos, "hune")), true);
    const info = Deno.readTextFileSync(layout.infoPlist);
    assertEquals(plistString(info, "CFBundleIdentifier"), MACOS_BUNDLE_ID);
    const ini = Deno.readTextFileSync(layout.applicationIni);
    assert(ini.includes("Profile=Hune"));
    assertEquals(
      Deno.readTextFileSync(path.join(lproj, "InfoPlist.strings")),
      'CFBundleName = "Hune";\n',
    );
    // Running it again is stable (the executable is already hune).
    assertEquals(rewriteMacBundle(app, { version: "1.0.1" }), "hune");
    assertThrows(
      () => rewriteMacBundle(path.join(root, "missing.app"), { version: "1" }),
      Error,
      "not a macOS app bundle",
    );
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

function existsSyncPath(p: string): boolean {
  try {
    Deno.statSync(p);
    return true;
  } catch {
    return false;
  }
}
