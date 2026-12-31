// SPDX-License-Identifier: MPL-2.0
//
// Builds a portable Hune package from Floorp's prebuilt runtime, without
// compiling Gecko:
//
//   1. download the locked runtime (floorp-runtime.lock.json, sha256 checked)
//   2. build the UI (feles-build before-mach) unless --skip-ui-build
//   3. apply Floorp's runtime JS patches (tools/patches) and pref overrides
//   4. copy the built UI into the runtime and register it (noraneko/)
//   5. inject the UI loader into browser.xhtml (tools/scripts/xhtml.ts)
//   6. unpack the built-in languages (hune/langpacks.ts, sha256 checked)
//   7. apply Hune's layer (hune/apply.ts): branding, prefs, policies, theme,
//      install folder cleaned; no file name says Firefox or Floorp
//   8. store Firefox's .js/.mjs without comments and indentation
//      (hune/minify.ts; --no-minify skips it), then pack chrome and
//      resources into omni.ja (hune/omni.ts; --no-omni keeps them loose),
//      after the checks that read loose files (file names, dev addresses,
//      visible Firefox text of the built-in languages)
//   8b. with --packs, take the optional packs out (hune/packs.ts): the
//      WebGPU compiler and the local AI libraries go to
//      _dist/hune-package/packs/<sha256>.dll, their SHA-256 into the build
//      (full package by default: PACKS_BY_DEFAULT)
//   9. zip it: _dist/hune-package/Hune-<version>-<target>-x86_64-portable.zip
//      (the Windows installer is built from the same folder by
//      hune/installer.ts)
//
// The target can differ from the host: the Windows zip can be assembled on
// Linux (only the launcher icon needs rcedit, run when --rcedit is given).
//
//   deno run -A hune/package.ts --target windows [--skip-ui-build] [--rcedit path] [--no-omni]
//       [--skip-langpacks]  (development only: no built-in languages)
//       [--no-minify]       (Firefox's scripts as Mozilla wrote them)
//       [--packs | --full]  (optional packs out of the package, or in it)
//   deno run -A hune/package.ts --check-names <unpacked Hune folder>
//       (also counts the Floorp, Noraneko and Ablaze names left, hune/residue.ts)

import * as path from "@std/path";
import { existsSync } from "@std/fs";
import { encodeHex } from "@std/encoding/hex";
import { applyHune, findEngineNames, type Target } from "./apply.ts";
import { PRIVATE_ICON_GROUP, replaceIconGroup } from "./exe-icons.ts";
import { installLangpacks } from "./langpacks.ts";
import { packOmni } from "./omni.ts";
import { findDevUrls } from "./devurls.ts";
import { minifyScripts } from "./minify.ts";
import { applyStartupLoader } from "./startup-loader.ts";
import { takeOutPacks } from "./packs.ts";
import { loadTable, rewriteRuntime } from "./rename.ts";
import { assertResidue, macVisibleResidue } from "./residue.ts";
import {
  hdiutilAttachArgs,
  hdiutilDetachArgs,
  MAC_ICONSET,
  MAC_LOOSE_RES,
  MAC_OMNI_ARCHIVES,
  macBundleLayout,
  MACOS_BUNDLE_ID,
  MACOS_ICON_FILE,
  macPackageName,
  macRuntimeArtifact,
  rewriteMacBundle,
} from "./macos.ts";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const OUT = path.join(ROOT, "_dist", "hune-package");
const CACHE = path.join(ROOT, "_dist", "hune-cache");

interface LockArtifact {
  platform: string;
  architecture: string;
  format: string;
  asset: { name: string; size: number; sha256: string };
  version: string;
  buildId: string;
}

function arg(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

function log(message: string): void {
  console.log(`[package] ${message}`);
}

function run(
  cmd: string,
  args: string[],
  cwd = ROOT,
  env?: Record<string, string>,
): void {
  log(`$ ${cmd} ${args.join(" ")}`);
  const out = new Deno.Command(cmd, {
    args,
    cwd,
    env,
    stdout: "inherit",
    stderr: "inherit",
  })
    .outputSync();
  if (!out.success) throw new Error(`${cmd} failed with code ${out.code}`);
}

async function sha256(file: string): Promise<string> {
  const data = await Deno.readFile(file);
  return encodeHex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));
}

async function download(
  lock: { source: { repository: string; ref: string } },
  a: LockArtifact,
) {
  Deno.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, a.asset.name);
  if (existsSync(file) && (await sha256(file)) === a.asset.sha256) {
    log(`runtime cached: ${a.asset.name}`);
    return file;
  }
  const url = `https://github.com/${lock.source.repository}/releases/download/${
    encodeURIComponent(lock.source.ref)
  }/${encodeURIComponent(a.asset.name)}`;
  log(`downloading ${url} (${(a.asset.size / 1e6).toFixed(0)} MB)`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${url}`);
  const f = await Deno.open(file, {
    write: true,
    create: true,
    truncate: true,
  });
  await res.body.pipeTo(f.writable);
  const digest = await sha256(file);
  if (digest !== a.asset.sha256) {
    Deno.removeSync(file);
    throw new Error(`sha256 mismatch for ${a.asset.name}: ${digest}`);
  }
  log(`sha256 ok: ${digest}`);
  return file;
}

/** Windows' own bsdtar (reads and writes zip); GNU tar from Git Bash cannot. */
function winTar(): string {
  return path.join(
    Deno.env.get("SystemRoot") ?? "C:\\Windows",
    "System32",
    "tar.exe",
  );
}

function extract(archive: string, format: string, dest: string): void {
  if (existsSync(dest)) Deno.removeSync(dest, { recursive: true });
  Deno.mkdirSync(dest, { recursive: true });
  if (format === "zip") {
    if (Deno.build.os === "windows") {
      run(winTar(), ["-xf", archive, "-C", dest]);
    } else run("unzip", ["-q", archive, "-d", dest]);
  } else if (format === "tar.xz") {
    run("tar", ["-xJf", archive, "-C", dest]);
  } else {
    throw new Error(`unsupported runtime format: ${format}`);
  }
}

/** Mounts the macOS runtime dmg read-only, copies its .app, unmounts it. */
function extractMacApp(archive: string, destApp: string): void {
  if (Deno.build.os !== "darwin") {
    throw new Error("--target macos must run on macOS (hdiutil, ditto)");
  }
  const mount = Deno.makeTempDirSync({ prefix: "hune-mac-dmg-" });
  try {
    run("hdiutil", hdiutilAttachArgs(archive, mount));
    try {
      const app = [...Deno.readDirSync(mount)].find((e) =>
        e.isDirectory && e.name.endsWith(".app")
      );
      if (!app) throw new Error(`no .app in the macOS runtime dmg: ${mount}`);
      if (existsSync(destApp)) Deno.removeSync(destApp, { recursive: true });
      run("ditto", [path.join(mount, app.name), destApp]);
      log(`runtime app: ${app.name} -> ${path.basename(destApp)}`);
    } finally {
      run("hdiutil", hdiutilDetachArgs(mount));
    }
  } finally {
    if (existsSync(mount)) Deno.removeSync(mount, { recursive: true });
  }
}

/**
 * Unpacks the macOS runtime's two omni.ja archives into Contents/Resources,
 * giving the loose folder the patches, UI copy and packaging steps expect.
 * The archives are removed so packOmni can build Hune's own at the end.
 */
function unpackMacOmni(appDir: string): void {
  const layout = macBundleLayout(appDir);
  for (const rel of MAC_OMNI_ARCHIVES) {
    const archive = path.join(layout.resources, rel);
    if (!existsSync(archive)) {
      throw new Error(`macOS runtime archive not found: ${archive}`);
    }
    // Each archive unpacks into its own folder: Resources/omni.ja holds the
    // GRE files (chrome/, modules/), Resources/browser/omni.ja the browser
    // files (browser/chrome/, browser/modules/).
    const dest = path.join(layout.resources, path.dirname(rel));
    // unzip exits 1 on omni.ja's zip warnings with every file extracted.
    const out = new Deno.Command("unzip", {
      args: ["-q", "-o", archive, "-d", dest],
      stdout: "null",
      stderr: "piped",
    }).outputSync();
    if (!out.success && out.code !== 1) {
      throw new Error(
        `cannot unpack ${archive}: ${new TextDecoder().decode(out.stderr)}`,
      );
    }
    if (!existsSync(path.join(dest, "chrome", "chrome.manifest"))) {
      throw new Error(`unzip extracted nothing from ${archive}`);
    }
    Deno.removeSync(archive);
    log(`unpacked ${rel}`);
  }
}

/** Builds Contents/Resources/hune.icns with iconutil from Hune's PNG icons. */
function buildMacIcon(binDir: string): void {
  const iconsDir = path.join(ROOT, "hune", "branding", "icons");
  const temp = Deno.makeTempDirSync({ prefix: "hune-iconset-" });
  // iconutil requires an .iconset suffix on the folder.
  const iconset = path.join(temp, "hune.iconset");
  Deno.mkdirSync(iconset);
  try {
    for (const entry of MAC_ICONSET) {
      const src = path.join(iconsDir, entry.source);
      const out = path.join(iconset, entry.file);
      run("sips", [
        "-z",
        String(entry.size),
        String(entry.size),
        src,
        "--out",
        out,
      ]);
    }
    const icns = path.join(binDir, `${MACOS_ICON_FILE}.icns`);
    run("iconutil", ["-c", "icns", iconset, "-o", icns]);
    // The runtime's own icon files would fail the Floorp name check.
    for (const e of Deno.readDirSync(binDir)) {
      if (/^(floorp|firefox).*\.icns$/i.test(e.name)) {
        Deno.removeSync(path.join(binDir, e.name));
      }
    }
    log(`icon: ${icns}`);
  } finally {
    if (existsSync(temp)) Deno.removeSync(temp, { recursive: true });
  }
}

function applyFloorpPatches(binDir: string, target: Target): void {
  const dir = path.join(ROOT, "tools", "patches");
  const patches = [...Deno.readDirSync(dir)]
    .map((e) => e.name)
    .filter((n) => n.endsWith(".patch"))
    .filter((n) => {
      const m = n.match(/\.(darwin|linux|windows)\.patch$/);
      const platform = target === "macos" ? "darwin" : target;
      return !m || m[1] === platform;
    })
    .sort();
  // The runtime sits inside the hune checkout: stop git from finding that
  // repository, so patch paths stay relative to the runtime directory.
  const env = { GIT_CEILING_DIRECTORIES: path.dirname(binDir) };
  for (const p of patches) {
    const file = path.join(dir, p);
    const reverse = new Deno.Command("git", {
      args: ["apply", "--reverse", "--check", file],
      cwd: binDir,
      env,
      stdout: "null",
      stderr: "null",
    }).outputSync();
    if (reverse.success) {
      log(`patch already in runtime: ${p}`);
      continue;
    }
    run("git", ["apply", "--check", file], binDir, env);
    run("git", ["apply", file], binDir, env);
  }
  log(`${patches.length} Floorp runtime patches checked`);
  // The patched files read Floorp's prefs: they get Hune's names (rename.ts).
  const renamed = rewriteRuntime(binDir, dir, loadTable());
  log(`${renamed.length} patched runtime file(s) use Hune's pref names`);
}

function applyFloorpPrefs(binDir: string): void {
  const firefoxJs = path.join(
    binDir,
    "browser/defaults/preferences/firefox.js",
  );
  // Forward slashes: on Windows this runs in Git Bash.
  const slash = (p: string) => p.replaceAll("\\", "/");
  run("bash", [
    slash(path.join(ROOT, "static/gecko/pref/override.sh")),
    slash(firefoxJs),
  ]);
}

/**
 * Notes for Floorp's developers next to the vendored Lepton skin, never
 * loaded (nothing reads them by address): they named Floorp in omni.ja.
 */
const UI_DOCS = new Set(["README.md", "UPSTREAM.json"]);

/** Whether a file of the built UI is packaged: no source maps (devtools only; they name Floorp's source tree), no unit tests of Floorp's modules, no developer notes. */
export function isUiShipped(name: string, isDir: boolean): boolean {
  if (isDir) return name !== "test";
  return !name.endsWith(".map") && !/\.test\.m?js$/.test(name) &&
    !UI_DOCS.has(name);
}

/**
 * Files of the built UI renamed in the package so their name does not say
 * Floorp (chrome://noraneko-pages-aboutdialog/content/ lists its folder):
 * `refs` are the files that load them, each with exactly one reference.
 */
export const UI_RENAMES = [
  {
    dir: "pages-aboutDialog",
    from: "floorp-theme.css",
    to: "about-theme.css",
    refs: ["aboutDialog.html"],
  },
];

/** Applies UI_RENAMES inside a copied `noraneko/` folder; throws when a file or its one reference is not found. */
export function renameUiFiles(uiDir: string): string[] {
  const done: string[] = [];
  for (const r of UI_RENAMES) {
    const dir = path.join(uiDir, r.dir);
    Deno.renameSync(path.join(dir, r.from), path.join(dir, r.to));
    for (const ref of r.refs) {
      const file = path.join(dir, ref);
      const text = Deno.readTextFileSync(file);
      const parts = text.split(`/${r.from}"`);
      if (parts.length !== 2) {
        throw new Error(
          `${r.dir}/${ref}: expected one reference to ${r.from}, found ${
            parts.length - 1
          }`,
        );
      }
      Deno.writeTextFileSync(file, parts.join(`/${r.to}"`));
    }
    done.push(`${r.dir}/${r.from} -> ${r.to}`);
  }
  return done;
}

function copyUi(from: string, to: string): void {
  if (!Deno.statSync(from).isDirectory) {
    Deno.mkdirSync(path.dirname(to), { recursive: true });
    Deno.copyFileSync(from, to);
    return;
  }
  Deno.mkdirSync(to, { recursive: true });
  for (const e of Deno.readDirSync(from)) {
    if (!isUiShipped(e.name, e.isDirectory)) continue;
    copyUi(path.join(from, e.name), path.join(to, e.name));
  }
}

function injectUi(binDir: string): void {
  const dir = path.join(binDir, "noraneko");
  if (existsSync(dir)) Deno.removeSync(dir, { recursive: true });
  Deno.mkdirSync(dir, { recursive: true });
  // Hune: Floorp's notes and profile manager pages are not packaged: only
  // the panel sidebar and the profile manager button opened them, and both
  // features are out of the bundle (browser-features/chrome/common/mod.ts);
  // nothing else loads chrome://noraneko-notes/ or
  // chrome://noraneko-profile-manager/ (JOURNAL.md 2026-12-04 Size).
  // Neither is Floorp's hub (pages-settings, chrome://noraneko-settings/):
  // Hune's settings page took over what was useful (issue #51,
  // docs/hub.md).
  const mounts: Array<[string, string]> = [
    ["content", "bridge/loader-features/_dist"],
    ["startup", "bridge/startup/_dist"],
    ["skin", "browser-features/skin"],
    ["resource", "bridge/loader-modules/_dist"],
    ["pages-modal-child", "browser-features/pages-modal-child/_dist"],
    ["pages-aboutDialog", "browser-features/pages-aboutDialog/_dist"],
  ];
  const skip = new Set([
    "node_modules",
    "deno.json",
    "package.json",
    "moz.build",
    "jar.mn",
    // Unit tests of Floorp's modules, never loaded by the browser.
    "test",
  ]);
  for (const [sub, from] of mounts) {
    const src = path.join(ROOT, from);
    if (!existsSync(src)) throw new Error(`UI build output missing: ${src}`);
    const dst = path.join(dir, sub);
    Deno.mkdirSync(dst, { recursive: true });
    for (const e of Deno.readDirSync(src)) {
      if (skip.has(e.name) || e.name.endsWith(".map")) continue;
      copyUi(path.join(src, e.name), path.join(dst, e.name));
    }
  }
  for (const r of renameUiFiles(dir)) log(`UI file renamed: ${r}`);
  Deno.writeTextFileSync(
    path.join(dir, "noraneko.manifest"),
    [
      "content noraneko content/ contentaccessible=yes",
      "content noraneko-startup startup/ contentaccessible=yes",
      "content noraneko-skin skin/ contentaccessible=yes",
      "resource noraneko resource/ contentaccessible=yes",
      "content noraneko-pages-aboutdialog pages-aboutDialog/ contentaccessible=yes",
      "override chrome://browser/content/aboutDialog.xhtml chrome://noraneko-pages-aboutdialog/content/aboutDialog.html",
      "content noraneko-modal-child pages-modal-child/ contentaccessible=yes",
      "",
    ].join("\n"),
  );
  const manifest = path.join(binDir, "chrome.manifest");
  const text = Deno.readTextFileSync(manifest);
  if (!text.includes("manifest noraneko/noraneko.manifest")) {
    Deno.writeTextFileSync(
      manifest,
      `${text.trimEnd()}\nmanifest noraneko/noraneko.manifest\n`,
    );
  }
  run("deno", [
    "run",
    "--allow-read",
    "--allow-write",
    "tools/scripts/xhtml.ts",
    binDir,
  ]);
  log("UI copied into noraneko/ and injected into browser.xhtml");
}

/**
 * Folders whose file names are addresses (chrome://, resource://,
 * moz-src://) written in Firefox's and Floorp's compiled code and scripts:
 * renaming a file there breaks whatever loads it. Nothing in them is seen
 * in Explorer at the top of the install folder.
 */
export const NAME_CHECK_SKIP = [
  "browser/chrome",
  "browser/localization",
  "browser/modules",
  "chrome",
  "localization",
  "modules",
  "moz-src",
  "noraneko",
];

/** Files outside NAME_CHECK_SKIP whose name says Firefox or Floorp. */
export function checkFileNames(binDir: string): string[] {
  const found: string[] = [];
  const walk = (rel: string) => {
    for (const e of Deno.readDirSync(path.join(binDir, rel))) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (/firefox|floorp/i.test(e.name)) found.push(child);
      if (e.isDirectory && !NAME_CHECK_SKIP.includes(child)) walk(child);
    }
  };
  walk("");
  return found.sort();
}

function assertFileNames(binDir: string): void {
  const found = checkFileNames(binDir);
  if (found.length) {
    throw new Error(
      `file names with Firefox or Floorp in the package: ${found.join(", ")}`,
    );
  }
  log(
    `file names: none says Firefox or Floorp (outside ${NAME_CHECK_SKIP.length} resource folders)`,
  );
}

function assertEngineNames(binDir: string): void {
  const found = findEngineNames(binDir);
  if (found.length) {
    throw new Error(`engine names left in the package: ${found.join("; ")}`);
  }
  log("engine names: none of the fixed names is left in the binaries");
}

function assertNoDevUrls(binDir: string): void {
  const found = findDevUrls(binDir);
  if (found.length) {
    throw new Error(`dev-server addresses in the package: ${found.join(", ")}`);
  }
  log("no dev-server address (localhost:51xx), archives included");
}

/**
 * Whether the optional packs leave the package (hune/packs.ts). Until the
 * packs are online at hune.packs.baseUrl, a package is full unless
 * --packs is given. To make light packages the default, set this to true
 * (docs/light.md "Optional packs"); --full then builds a full one.
 */
export const PACKS_BY_DEFAULT = false;

export function withPacks(args: string[]): boolean {
  if (args.includes("--packs")) return true;
  if (args.includes("--full")) return false;
  return PACKS_BY_DEFAULT;
}

function huneVersion(): string {
  return JSON.parse(
    Deno.readTextFileSync(path.join(ROOT, "hune", "version.json")),
  ).version;
}

async function main(): Promise<void> {
  const checkOnly = arg("--check-names");
  if (checkOnly) {
    assertFileNames(path.resolve(checkOnly));
    assertEngineNames(path.resolve(checkOnly));
    assertNoDevUrls(path.resolve(checkOnly));
    log(assertResidue(path.resolve(checkOnly)).line);
    return;
  }
  const target = (arg("--target") ??
    (Deno.build.os === "windows"
      ? "windows"
      : Deno.build.os === "darwin"
      ? "macos"
      : "linux")) as Target;
  if (target !== "windows" && target !== "linux" && target !== "macos") {
    throw new Error(`bad --target ${target}`);
  }
  const started = Date.now();

  const lock = JSON.parse(
    Deno.readTextFileSync(path.join(ROOT, "floorp-runtime.lock.json")),
  );
  const artifact = target === "macos"
    ? macRuntimeArtifact(lock.artifacts as LockArtifact[])
    : (lock.artifacts as LockArtifact[]).find(
      (a) => a.platform === target && a.architecture === "x86_64",
    );
  if (!artifact) throw new Error(`no locked runtime for ${target}`);
  log(
    `runtime: Firefox ${artifact.version} (${artifact.buildId}), ${artifact.asset.name}`,
  );

  const archive = await download(lock, artifact);
  const stage = path.join(OUT, target);
  let appDir = "";
  let binDir: string;
  if (target === "macos") {
    appDir = path.join(stage, "Hune.app");
    extractMacApp(archive, appDir);
    const layout = macBundleLayout(appDir);
    binDir = layout.resources;
    unpackMacOmni(appDir);
  } else {
    extract(archive, artifact.format, stage);
    binDir = path.join(stage, "floorp");
    if (!existsSync(binDir)) {
      throw new Error(`unexpected runtime layout in ${stage}`);
    }
  }
  const version = huneVersion();

  if (!Deno.args.includes("--skip-ui-build")) {
    run("deno", ["task", "feles-build", "build", "--phase", "before-mach"]);
  }
  applyFloorpPatches(binDir, target);
  applyFloorpPrefs(binDir);
  injectUi(binDir);
  log(
    `start: ${await applyStartupLoader(
      binDir,
    )} scripts load their chunks from the startup cache`,
  );
  if (Deno.args.includes("--skip-langpacks")) {
    // Development only, where archive.mozilla.org cannot be reached: a
    // package without the 11 built-in languages must never be released.
    log("language packs skipped (--skip-langpacks): English only");
  } else {
    await installLangpacks(binDir, (m) => log(m));
  }
  applyHune(binDir, {
    target,
    rebrandLauncher: true,
    log: (m) => log(m),
    testPage: Deno.args.includes("--test-page"),
  });
  if (target === "macos") {
    buildMacIcon(binDir);
    rewriteMacBundle(appDir, { version, log: (m) => log(m) });
  }
  if (Deno.args.includes("--no-minify")) {
    log("scripts left as they are (--no-minify)");
  } else {
    await minifyScripts(binDir, (m) => log(m));
  }
  const packsDir = path.join(OUT, "packs");
  if (existsSync(packsDir)) Deno.removeSync(packsDir, { recursive: true });
  if (withPacks(Deno.args)) {
    if (target !== "windows") throw new Error("--packs: Windows only");
    const files = await takeOutPacks(
      binDir,
      packsDir,
      huneVersion(),
      Deno.readTextFileSync(path.join(ROOT, "hune", "release-public-key.txt")),
    );
    for (const f of files) {
      log(
        `pack ${f.pack}: ${f.path} (${
          (f.size / 1e6).toFixed(1)
        } MB) left out, sha256 ${f.sha256}`,
      );
    }
    log(`packs to upload to hune.packs.baseUrl: ${packsDir}`);
  }
  assertFileNames(binDir);
  assertEngineNames(binDir);
  assertNoDevUrls(binDir);

  // rcedit runs after hune/apply.ts: the same values as huneVersionValue,
  // or Explorer would show "Hune" as hune.exe's company.
  const rcedit = arg("--rcedit");
  if (target === "windows" && rcedit) {
    run(rcedit, [
      path.join(binDir, "hune.exe"),
      "--set-icon",
      path.join(ROOT, "hune", "branding", "icons", "hune.ico"),
      "--set-version-string",
      "ProductName",
      "Hune",
      "--set-version-string",
      "FileDescription",
      "Hune",
      "--set-version-string",
      "CompanyName",
      "Flukx Studio",
      "--set-version-string",
      "InternalName",
      "hune",
      "--set-version-string",
      "OriginalFilename",
      "hune.exe",
      "--set-version-string",
      "LegalCopyright",
      "Flukx Studio. MPL 2.0.",
    ]);
    // The "New private window" shortcut and the private window's taskbar
    // button show private_browsing.exe's icon: Hune's private mark.
    const privateLauncher = path.join(binDir, "private_browsing.exe");
    if (existsSync(privateLauncher)) {
      run(rcedit, [
        privateLauncher,
        "--set-icon",
        path.join(ROOT, "hune", "branding", "icons", "private", "private.ico"),
      ]);
    }
    // RC19 (shot 86): Gecko gives a private window hune.exe's icon group 5
    // (its taskbar button), which rcedit leaves as the runtime's mask.
    replaceIconGroup(
      path.join(binDir, "hune.exe"),
      PRIVATE_ICON_GROUP,
      path.join(ROOT, "hune", "branding", "icons", "private", "private.ico"),
    );
  }

  if (target === "macos" && !Deno.args.includes("--no-omni")) {
    // The bundle's Info.plist lives next to Resources, not inside it.
    const layout = macBundleLayout(appDir);
    if (existsSync(layout.infoPlist)) {
      const info = Deno.readTextFileSync(layout.infoPlist);
      if (!info.includes(MACOS_BUNDLE_ID)) {
        throw new Error("Hune.app Info.plist was not rewritten");
      }
    }
  }

  const finalDir = target === "macos" ? binDir : path.join(stage, "Hune");
  if (target !== "macos") {
    if (existsSync(finalDir)) Deno.removeSync(finalDir, { recursive: true });
    Deno.renameSync(binDir, finalDir);
    // The icons Explorer shows for .pdf and .html files (the DefaultIcon of
    // HunePDF and HuneHTML in installer/hune.iss, #153).
    for (const kind of ["pdf", "html"]) {
      Deno.copyFileSync(
        path.join(
          ROOT,
          "hune",
          "branding",
          "icons",
          "documents",
          `${kind}.ico`,
        ),
        path.join(finalDir, `hune-${kind}.ico`),
      );
    }
  }
  Deno.writeTextFileSync(
    path.join(finalDir, "HUNE-BUILD.txt"),
    [
      // The same folder goes into the zip and the installer: the line does
      // not say which (Settings > About showed "portable" when installed).
      `Hune ${version} (${target} ${artifact.architecture})`,
      `Runtime: Firefox ${artifact.version}, build ${artifact.buildId}, ${lock.source.repository}@${lock.source.ref}`,
      `Built: ${new Date().toISOString()}`,
      "Licences: MPL-2.0. Hune is built on Floorp (Ablaze) and Mozilla Firefox.",
      "",
    ].join("\n"),
  );
  if (!Deno.args.includes("--no-omni")) {
    // strings.ts --runtime reads loose Fluent files: it must see them
    // before they go into the archives.
    run("deno", [
      "run",
      "-A",
      "hune/strings.ts",
      "--check",
      "--runtime",
      finalDir,
    ]);
    // macOS keeps its native cursors and menu nib loose in Resources/res;
    // everything else under res/ is toolkit resources and goes in omni.ja.
    const resBackup = target === "macos"
      ? Deno.makeTempDirSync({ prefix: "hune-mac-res-" })
      : "";
    const keptRes: Array<[string, string]> = [];
    if (resBackup) {
      for (const name of MAC_LOOSE_RES) {
        const src = path.join(finalDir, "res", name);
        if (!existsSync(src)) continue;
        const dst = path.join(resBackup, name);
        run("ditto", [src, dst]);
        Deno.removeSync(src, { recursive: true });
        keptRes.push([src, dst]);
      }
    }
    try {
      for (const f of packOmni(finalDir)) log(`omni: ${f}`);
      if (resBackup) {
        Deno.mkdirSync(path.join(finalDir, "res"), { recursive: true });
        for (const [dst, src] of keptRes) run("ditto", [src, dst]);
      }
    } finally {
      if (resBackup) Deno.removeSync(resBackup, { recursive: true });
    }
    // The count can only go down (docs/branding-residue.md): measured on the
    // packed folder, the one the zip and the installer hold.
    // macOS: the whole .app, not only Resources.
    log(
      assertResidue(target === "macos" ? appDir : finalDir, target).line,
    );
    if (target === "macos") {
      const seen = macVisibleResidue(appDir);
      if (seen.length) {
        throw new Error(
          `upstream names a Mac user can see (hune/residue.ts):\n${
            seen.join("\n")
          }`,
        );
      }
    }
  }
  if (target === "macos") {
    // The bundle was modified (executable, Info.plist, resources): Apple
    // silicon refuses arm64 binaries without a valid signature. Ad-hoc
    // signing is free; Gatekeeper still asks the tester to confirm the first
    // open because it is not notarised. Clear the DMG's Finder metadata
    // first: codesign refuses bundles with extended attributes.
    run("xattr", ["-cr", appDir]);
    run("codesign", ["--force", "--deep", "--sign", "-", appDir]);
    log("codesign: ad-hoc signature (not notarised)");
  }
  let zip: string;
  if (target === "macos") {
    zip = path.join(OUT, macPackageName(version));
    if (existsSync(zip)) Deno.removeSync(zip);
    run("ditto", ["-c", "-k", "--keepParent", appDir, zip]);
  } else {
    const zipName = `Hune-${version}-${target}-x86_64-portable.zip`;
    zip = path.join(OUT, zipName);
    if (existsSync(zip)) Deno.removeSync(zip);
    if (Deno.build.os === "windows") {
      // bsdtar (tar.exe, shipped with Windows 10+) writes zip with -a.
      run(winTar(), ["-a", "-c", "-f", zip, "Hune"], stage);
    } else {
      run("zip", ["-q", "-r", "-9", zip, "Hune"], stage);
    }
  }
  const size = Deno.statSync(zip).size;
  log(
    `done: ${zip} (${(size / 1e6).toFixed(1)} MB) in ${
      ((Date.now() - started) / 1000).toFixed(0)
    } s`,
  );
  Deno.writeTextFileSync(
    path.join(OUT, "package-name.txt"),
    path.basename(zip),
  );
}

if (import.meta.main) {
  try {
    await main();
  } catch (e) {
    console.error(`[package] ERROR: ${e instanceof Error ? e.message : e}`);
    Deno.exit(1);
  }
}
