// SPDX-License-Identifier: MPL-2.0
//
// macOS packaging helpers for the experimental Hune.app (#140): the parts of
// the macOS build that are plain data and files, tested under Deno on any
// host. Mounting the dmg, signing, notarising and the GitHub macos runner
// stay in hune/package.ts and the workflow.
//
// The Floorp runtime on macOS is a universal .app bundle:
//   Floorp.app/Contents/Info.plist
//   Floorp.app/Contents/MacOS/floorp
//   Floorp.app/Contents/Resources/application.ini and the runtime files
// Hune keeps that layout, renames the bundle and its executable, rewrites the
// Info.plist and application.ini, and puts its own icon (hune.icns) next to
// the resources. Hune's layer (apply.ts) then works on Contents/Resources as
// it does on a Windows or Linux runtime folder.

import * as path from "@std/path";
import { existsSync } from "@std/fs";

export const MACOS_APP_NAME = "Hune";
export const MACOS_EXECUTABLE = "hune";
export const MACOS_BUNDLE_ID = "app.hunebrowser.Hune";
export const MACOS_ICON_FILE = "hune";

/**
 * The runtime dmg ships a packaged app: its browser files live in two
 * omni.ja archives (Resources/omni.ja and Resources/browser/omni.ja), unlike
 * the loose Windows/Linux artifacts. Packaging unpacks them into Resources
 * before patching and repacks them at the end.
 */
export const MAC_OMNI_ARCHIVES = ["omni.ja", path.join("browser", "omni.ja")];

/** Native Resources/res folders that stay loose (not packed into omni.ja). */
export const MAC_LOOSE_RES = ["cursors", "MainMenu.nib"];

export interface MacBundleLayout {
  contents: string;
  macos: string;
  resources: string;
  infoPlist: string;
  applicationIni: string;
}

/** The fixed folders and files of a Hune.app bundle. */
export function macBundleLayout(appDir: string): MacBundleLayout {
  const contents = path.join(appDir, "Contents");
  const macos = path.join(contents, "MacOS");
  const resources = path.join(contents, "Resources");
  return {
    contents,
    macos,
    resources,
    infoPlist: path.join(contents, "Info.plist"),
    applicationIni: path.join(resources, "application.ini"),
  };
}

/** hdiutil's arguments to mount the runtime dmg read-only at `mountPoint`. */
export function hdiutilAttachArgs(dmg: string, mountPoint: string): string[] {
  return ["attach", "-nobrowse", "-readonly", "-mountpoint", mountPoint, dmg];
}

/** hdiutil's arguments to unmount `mountPoint` again. */
export function hdiutilDetachArgs(mountPoint: string): string[] {
  return ["detach", mountPoint];
}

/** The name of the archive a macOS build leaves in _dist/hune-package. */
export function macPackageName(version: string): string {
  return `Hune-${version}-macos-universal.zip`;
}

/** The locked universal macOS runtime artifact (a .dmg), or null. */
export function macRuntimeArtifact<
  T extends { platform?: string; format?: string; architecture?: string },
>(
  artifacts: T[],
): T | null {
  return artifacts.find((a) => a.platform === "macos" && a.format === "dmg") ??
    null;
}

/** The entries of a .iconset built from hune/branding/icons (iconutil). */
export const MAC_ICONSET: { file: string; size: number; source: string }[] = [
  { file: "icon_16x16.png", size: 16, source: "icon16.png" },
  { file: "icon_16x16@2x.png", size: 32, source: "icon32.png" },
  { file: "icon_32x32.png", size: 32, source: "icon32.png" },
  { file: "icon_32x32@2x.png", size: 64, source: "icon64.png" },
  { file: "icon_128x128.png", size: 128, source: "icon128.png" },
  { file: "icon_128x128@2x.png", size: 256, source: "icon256.png" },
  { file: "icon_256x256.png", size: 256, source: "icon256.png" },
  { file: "icon_256x256@2x.png", size: 512, source: "icon256.png" },
  { file: "icon_512x512.png", size: 512, source: "icon256.png" },
  { file: "icon_512x512@2x.png", size: 1024, source: "icon256.png" },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function xmlEscape(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(
    ">",
    "&gt;",
  );
}

/**
 * Sets one string value in an XML plist: replaces the string of `key`, or
 * inserts the key and string before the last `</dict>` when the key is not
 * there yet.
 */
export function setPlistString(
  text: string,
  key: string,
  value: string,
): string {
  const entry = `<key>${key}</key>`;
  const re = new RegExp(
    `${escapeRegExp(entry)}\\s*<string>[^<]*</string>`,
  );
  if (re.test(text)) {
    return text.replace(re, `${entry}<string>${xmlEscape(value)}</string>`);
  }
  const at = text.lastIndexOf("</dict>");
  if (at < 0) throw new Error(`Info.plist: no </dict> for ${key}`);
  return text.slice(0, at) +
    `  ${entry}<string>${xmlEscape(value)}</string>\n` +
    text.slice(at);
}

/** The current string value of `key` in an XML plist, or null. */
export function plistString(text: string, key: string): string | null {
  const re = new RegExp(
    `<key>${escapeRegExp(key)}</key>\\s*<string>([^<]*)</string>`,
  );
  return re.exec(text)?.[1] ?? null;
}

/** The runtime's helper apps in Contents/MacOS, with the name each one shows. */
export const MAC_HELPER_NAMES: Record<string, string> = {
  "plugin-container.app": "Hune Content",
  "gpu-helper.app": "Hune GPU Helper",
  "media-plugin-helper.app": "Hune Media Plugin Helper",
  "crashreporter.app": "Hune Crash Reporter",
};

/** Floorp's own icons in the bundle, overwritten with hune.icns. */
const MAC_REPLACED_ICONS = [
  "Resources/document.icns",
  "MacOS/crashreporter.app/Contents/Resources/crashreporter.icns",
];

/** A .strings file is UTF-16 with a byte order mark in the runtime. */
function readStrings(file: string): { text: string; encoding: string } {
  const bytes = Deno.readFileSync(file);
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe
    ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff
    ? "utf-16be"
    : "utf-8";
  return { text: new TextDecoder(encoding).decode(bytes), encoding };
}

/** Writes it back in the encoding it was read in. */
function writeStrings(file: string, text: string, encoding: string): void {
  if (encoding === "utf-8") return Deno.writeTextFileSync(file, text);
  const bytes = new Uint8Array(2 + text.length * 2);
  const view = new DataView(bytes.buffer);
  const little = encoding === "utf-16le";
  view.setUint16(0, 0xfeff, little);
  for (let i = 0; i < text.length; i++) {
    view.setUint16(2 + i * 2, text.charCodeAt(i), little);
  }
  Deno.writeFileSync(file, bytes);
}

/** Every <name>.lproj/InfoPlist.strings of a bundle's Resources. */
function rewriteLocalizedNames(resources: string, name: string): void {
  if (!existsSync(resources)) return;
  for (const e of Deno.readDirSync(resources)) {
    if (!e.isDirectory || !e.name.endsWith(".lproj")) continue;
    const file = path.join(resources, e.name, "InfoPlist.strings");
    if (!existsSync(file)) continue;
    const { text, encoding } = readStrings(file);
    writeStrings(file, rewriteMacInfoPlistStrings(text, name), encoding);
  }
}

/**
 * Floorp's Info.plist under Hune's names: bundle name, display name,
 * executable, identifier, icon and version. The other keys (architectures,
 * document types, URL schemes) are kept as Floorp's runtime expects them.
 */
export function rewriteMacInfoPlist(
  text: string,
  version: string,
): string {
  let next = text;
  // The permission prompts and the Finder's "Get Info" line.
  next = next.replace(
    /(<key>NS\w+UsageDescription<\/key>\s*<string>)([^<]*)/g,
    (_, key, value) => key + value.replace(/Floorp|Firefox/g, MACOS_APP_NAME),
  );
  // CFBundleIconName names an icon in Assets.car and wins over the .icns.
  next = next.replace(
    /\s*<key>CFBundleIconName<\/key>\s*<string>[^<]*<\/string>/,
    "",
  );
  for (
    const [key, value] of [
      ["CFBundleGetInfoString", `${MACOS_APP_NAME} ${version}`],
      ["CFBundleName", MACOS_APP_NAME],
      ["CFBundleDisplayName", MACOS_APP_NAME],
      ["CFBundleExecutable", MACOS_EXECUTABLE],
      ["CFBundleIdentifier", MACOS_BUNDLE_ID],
      ["CFBundleIconFile", `${MACOS_ICON_FILE}.icns`],
      ["CFBundleShortVersionString", version],
      ["CFBundleVersion", version],
    ]
  ) {
    next = setPlistString(next, key, value);
  }
  return next;
}

/** An InfoPlist.strings under Hune's names. */
export function rewriteMacInfoPlistStrings(
  text: string,
  name = MACOS_APP_NAME,
): string {
  return text.replace(
    /^(CFBundleName|CFBundleDisplayName)(\s*=\s*)"[^"]*";/gm,
    (_, key, eq) => `${key}${eq}"${name}";`,
  );
}

/** application.ini under Hune's names (Vendor, Name, RemotingName, Profile). */
export function rewriteMacApplicationIni(text: string): string {
  const set: Record<string, string> = {
    Vendor: "Hune",
    Name: "Hune",
    RemotingName: "hune",
    Profile: "Hune",
  };
  return text.replace(
    /^(Vendor|Name|RemotingName|Profile)=.*$/gm,
    (_, k) => `${k}=${set[k]}`,
  )
    // Floorp's update server placeholder; Hune updates itself.
    .replace(/\n\[AppUpdate\]\nURL=.*\n?/, "\n");
}

export interface RewriteBundleOptions {
  /** Hune version written into the Info.plist. */
  version: string;
  log?: (message: string) => void;
}

/**
 * Puts an extracted Floorp.app bundle under Hune's names, in place:
 * rewrites Info.plist and application.ini, renames Contents/MacOS/<old
 * executable> to hune (from the plist), and copies hune.icns if it is given
 * next to the helper. Returns the executable's previous name.
 */
export function rewriteMacBundle(
  appDir: string,
  options: RewriteBundleOptions,
): string {
  const log = options.log ?? (() => {});
  const layout = macBundleLayout(appDir);
  if (!existsSync(layout.infoPlist)) {
    throw new Error(`not a macOS app bundle (no Info.plist): ${appDir}`);
  }
  const info = Deno.readTextFileSync(layout.infoPlist);
  const oldExecutable = plistString(info, "CFBundleExecutable") ??
    "floorp";
  Deno.writeTextFileSync(
    layout.infoPlist,
    rewriteMacInfoPlist(info, options.version),
  );
  const oldPath = path.join(layout.macos, oldExecutable);
  const newPath = path.join(layout.macos, MACOS_EXECUTABLE);
  if (existsSync(oldPath) && !existsSync(newPath)) {
    Deno.renameSync(oldPath, newPath);
    log(`[macos] executable: ${oldExecutable} -> ${MACOS_EXECUTABLE}`);
  } else if (!existsSync(newPath)) {
    throw new Error(`executable not found: ${oldPath}`);
  }
  if (existsSync(layout.applicationIni)) {
    Deno.writeTextFileSync(
      layout.applicationIni,
      rewriteMacApplicationIni(
        Deno.readTextFileSync(layout.applicationIni),
      ),
    );
  }
  rewriteLocalizedNames(layout.resources, MACOS_APP_NAME);
  // Helper apps: only the names shown. Gecko (XUL) starts them by their
  // bundle and executable paths, which stay.
  for (const [bundle, name] of Object.entries(MAC_HELPER_NAMES)) {
    const contents = path.join(layout.macos, bundle, "Contents");
    const plist = path.join(contents, "Info.plist");
    if (!existsSync(plist)) continue;
    let text = Deno.readTextFileSync(plist);
    for (const key of ["CFBundleName", "CFBundleDisplayName"]) {
      text = setPlistString(text, key, name);
    }
    Deno.writeTextFileSync(plist, text);
    rewriteLocalizedNames(path.join(contents, "Resources"), name);
  }
  // The compiled asset catalog only holds Floorp's application icon.
  const assets = path.join(layout.resources, "Assets.car");
  if (existsSync(assets)) Deno.removeSync(assets);
  const icon = path.join(layout.resources, `${MACOS_ICON_FILE}.icns`);
  for (const rel of MAC_REPLACED_ICONS) {
    const file = path.join(layout.contents, ...rel.split("/"));
    if (existsSync(icon) && existsSync(file)) Deno.copyFileSync(icon, file);
  }
  return oldExecutable;
}
