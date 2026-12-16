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
export const MACOS_BUNDLE_ID = "app.hunebrowser.hune";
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
  for (
    const [key, value] of [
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

/** en.lproj/InfoPlist.strings under Hune's names. */
export function rewriteMacInfoPlistStrings(text: string): string {
  return text.replace(
    /^(CFBundleName|CFBundleDisplayName)(\s*=\s*)"[^"]*";/gm,
    (_, key, eq) => `${key}${eq}"${MACOS_APP_NAME}";`,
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
  const infoStrings = path.join(
    layout.resources,
    "en.lproj",
    "InfoPlist.strings",
  );
  if (existsSync(infoStrings)) {
    Deno.writeTextFileSync(
      infoStrings,
      rewriteMacInfoPlistStrings(Deno.readTextFileSync(infoStrings)),
    );
  }
  return oldExecutable;
}
