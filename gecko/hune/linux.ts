// SPDX-License-Identifier: MPL-2.0
//
// Hune for Linux, from the folder hune/package.ts --target linux leaves
// (_dist/hune-package/linux/Hune). Nothing is compiled.
//
//   1. the base: Hune-<version>-linux-x86_64.tar.xz, the folder with its
//      permissions, a `hune` command (a link to hune-bin) and install.sh /
//      uninstall.sh (menu entry, icon and command for the current user);
//   2. the Flatpak sources, _dist/hune-package/flatpak/: the manifest
//      (hune/linux/app.hunebrowser.Hune.yml) pointing at that tarball by
//      SHA-256, the command, the desktop entry, the AppStream data with this
//      version, the icons. `flatpak-builder` builds them as they are.
//
//   deno run -A hune/linux.ts [--source <Hune folder>] [--out <folder>]
//       [--date YYYY-MM-DD]   (release date in the AppStream data: today)
//       [--url <address>]     (the manifest downloads the tarball from a
//                              release instead of reading the file next to
//                              it: the form a Flathub manifest needs)
//
// Linux host only: a Windows file system keeps neither the executable bits
// nor the link. Details: docs/linux.md.

import * as path from "@std/path";
import { existsSync } from "@std/fs";
import { encodeHex } from "@std/encoding/hex";

const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);
const LINUX = path.join(ROOT, "hune", "linux");
const ICONS = path.join(ROOT, "hune", "branding", "icons");

/** Reverse of hunebrowser.app, the project's domain. Never changes once published. */
export const APP_ID = "app.hunebrowser.Hune";

/** Sizes of hune/branding/icons/icon<size>.png, installed under hicolor/<size>x<size>. */
export const ICON_SIZES = [16, 24, 32, 48, 64, 128, 256];

/** Files of hune/linux/ copied next to the manifest as they are. */
export const FLATPAK_FILES = ["hune.sh", `${APP_ID}.desktop`];

/** Files of hune/linux/ shipped inside the tarball's folder. */
export const TARBALL_FILES = [
  "install.sh",
  "uninstall.sh",
  `${APP_ID}.desktop`,
];

/** What must be executable in the folder; the rest of the modes come from the runtime. */
export const EXECUTABLES = ["hune-bin"];

export function tarballName(version: string): string {
  return `Hune-${version}-linux-x86_64.tar.xz`;
}

/** The AppStream data with the release being packaged. */
export function renderMetainfo(
  template: string,
  version: string,
  date: string,
): string {
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`bad version ${version}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`bad date ${date}`);
  const parts = template.split('<release version="@VERSION@" date="@DATE@"/>');
  if (parts.length !== 2) {
    throw new Error("metainfo: expected one @VERSION@ release line");
  }
  return parts.join(`<release version="${version}" date="${date}"/>`);
}

/**
 * The buildable manifest: the archive source reads `file` next to the
 * manifest, or downloads `url`; both are checked against `sha256`.
 */
export function renderManifest(
  template: string,
  archive: { file?: string; url?: string; sha256: string },
): string {
  if (!/^[0-9a-f]{64}$/.test(archive.sha256)) {
    throw new Error(`bad sha256 ${archive.sha256}`);
  }
  if (!archive.file === !archive.url) {
    throw new Error("manifest: give the tarball's file or its url, not both");
  }
  if (archive.url && !/^https:\/\/\S+\.tar\.xz$/.test(archive.url)) {
    throw new Error(`bad tarball address ${archive.url}`);
  }
  const source = archive.url
    ? `url: ${archive.url}`
    : `path: ${JSON.stringify(archive.file)}`;
  const one = (text: string, from: string, to: string): string => {
    const parts = text.split(from);
    if (parts.length !== 2) throw new Error(`manifest: expected one ${from}`);
    return parts.join(to);
  };
  return one(
    one(template, 'path: "@ARCHIVE@"', source),
    'sha256: "@SHA256@"',
    `sha256: ${archive.sha256}`,
  );
}

/** What is wrong with a folder before it becomes the tarball; empty when it is ready. */
export function folderFaults(dir: string): string[] {
  const faults: string[] = [];
  const has = (rel: string) => existsSync(path.join(dir, rel));
  for (const rel of EXECUTABLES) {
    if (!has(rel)) {
      faults.push(`${rel} is missing`);
      continue;
    }
    const mode = Deno.statSync(path.join(dir, rel)).mode ?? 0;
    if ((mode & 0o111) !== 0o111) faults.push(`${rel} is not executable`);
  }
  for (const rel of ["omni.ja", "browser/omni.ja", "libxul.so"]) {
    if (!has(rel)) faults.push(`${rel} is missing`);
  }
  if (has("hune.exe")) faults.push("hune.exe: a Windows folder");
  // GTK reads the window icons from the disk (hune/omni.ts, LINUX_LOOSE).
  if (!has("browser/chrome/icons/default/default128.png")) {
    faults.push("browser/chrome/icons/default: window icons not loose");
  }
  // Hune's resource folder, hune/, is inside omni.ja in a packed folder:
  // the name is free for the command.
  const link = path.join(dir, "hune");
  if (existsSync(link) && !Deno.lstatSync(link).isSymlink) {
    faults.push("hune is not a link: package without --no-omni");
  }
  return faults;
}

/** The `hune` command of the tarball: a link to hune-bin, next to it. */
export function addCommand(dir: string): boolean {
  const link = path.join(dir, "hune");
  try {
    if (Deno.lstatSync(link).isSymlink) return false;
  } catch { /* not there yet */ }
  Deno.symlinkSync("hune-bin", link);
  return true;
}

/**
 * The scripts that add the unpacked folder to the desktop, and the entry
 * they install. They are part of the package: nothing is written in the
 * folder once it is installed (the updater refuses unknown files).
 */
export function addInstaller(dir: string): void {
  for (const name of TARBALL_FILES) {
    const file = path.join(dir, name);
    Deno.copyFileSync(path.join(LINUX, name), file);
    if (Deno.build.os !== "windows") {
      Deno.chmodSync(file, name.endsWith(".sh") ? 0o755 : 0o644);
    }
  }
}

async function sha256(file: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", await Deno.readFile(file));
  return encodeHex(new Uint8Array(hash));
}

function arg(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

function log(message: string): void {
  console.log(`[linux] ${message}`);
}

function run(cmd: string, args: string[], env?: Record<string, string>): void {
  log(`$ ${cmd} ${args.join(" ")}`);
  const out = new Deno.Command(cmd, {
    args,
    env,
    stdout: "inherit",
    stderr: "inherit",
  }).outputSync();
  if (!out.success) throw new Error(`${cmd} failed with code ${out.code}`);
}

/** The Flatpak sources in `dir`, for a tarball that sits in the folder above it. */
export function writeFlatpakSources(
  dir: string,
  o: {
    version: string;
    date: string;
    sha256: string;
    tarball: string;
    url?: string;
  },
): string {
  if (existsSync(dir)) Deno.removeSync(dir, { recursive: true });
  Deno.mkdirSync(path.join(dir, "icons"), { recursive: true });
  for (const name of FLATPAK_FILES) {
    Deno.copyFileSync(path.join(LINUX, name), path.join(dir, name));
    // Whatever the checkout's file system says (the manifest sets the
    // installed modes itself).
    if (Deno.build.os !== "windows") {
      Deno.chmodSync(
        path.join(dir, name),
        name.endsWith(".sh") ? 0o755 : 0o644,
      );
    }
  }
  Deno.writeTextFileSync(
    path.join(dir, `${APP_ID}.metainfo.xml`),
    renderMetainfo(
      Deno.readTextFileSync(path.join(LINUX, `${APP_ID}.metainfo.xml`)),
      o.version,
      o.date,
    ),
  );
  Deno.copyFileSync(
    path.join(ROOT, "hune", "branding", "icon.svg"),
    path.join(dir, "icons", "icon.svg"),
  );
  for (const size of ICON_SIZES) {
    const name = `icon${size}.png`;
    Deno.copyFileSync(path.join(ICONS, name), path.join(dir, "icons", name));
  }
  const manifest = path.join(dir, `${APP_ID}.yml`);
  Deno.writeTextFileSync(
    manifest,
    renderManifest(
      Deno.readTextFileSync(path.join(LINUX, `${APP_ID}.yml`)),
      o.url
        ? { url: o.url, sha256: o.sha256 }
        : { file: `../${o.tarball}`, sha256: o.sha256 },
    ),
  );
  return manifest;
}

async function main(): Promise<void> {
  if (Deno.build.os !== "linux") {
    throw new Error(
      "Linux host only: the tarball needs the folder's executable bits and a link",
    );
  }
  const out = path.resolve(
    arg("--out") ?? path.join(ROOT, "_dist", "hune-package"),
  );
  const source = path.resolve(
    arg("--source") ??
      path.join(ROOT, "_dist", "hune-package", "linux", "Hune"),
  );
  if (path.basename(source) !== "Hune") {
    throw new Error(`the folder must be named Hune: ${source}`);
  }
  const faults = folderFaults(source);
  if (faults.length) {
    throw new Error(
      `${source} is not a packed Linux Hune: ${faults.join("; ")}`,
    );
  }
  const version: string = JSON.parse(
    Deno.readTextFileSync(path.join(ROOT, "hune", "version.json")),
  ).version;
  const date = arg("--date") ?? new Date().toISOString().slice(0, 10);

  if (addCommand(source)) log("command: hune -> hune-bin");
  addInstaller(source);
  Deno.mkdirSync(out, { recursive: true });
  const tarball = tarballName(version);
  const file = path.join(out, tarball);
  if (existsSync(file)) Deno.removeSync(file);
  // Sorted names and no user or group of the build machine: the archive
  // does not say who built it. xz on every core.
  run("tar", [
    "--sort=name",
    "--owner=0",
    "--group=0",
    "--numeric-owner",
    "-cJf",
    file,
    "-C",
    path.dirname(source),
    "Hune",
  ], { ...Deno.env.toObject(), XZ_OPT: "-T0" });
  const digest = await sha256(file);
  const size = Deno.statSync(file).size;
  log(`tarball: ${file} (${(size / 1e6).toFixed(1)} MB), sha256 ${digest}`);
  Deno.writeTextFileSync(path.join(out, "linux-package-name.txt"), tarball);
  Deno.writeTextFileSync(
    path.join(out, `${tarball}.sha256`),
    `${digest}  ${tarball}\n`,
  );

  const manifest = writeFlatpakSources(path.join(out, "flatpak"), {
    version,
    date,
    sha256: digest,
    tarball,
    url: arg("--url"),
  });
  log(`flatpak sources: ${manifest}`);
  log(
    `build: flatpak-builder --user --install-deps-from=flathub --force-clean --repo=repo build-dir ${manifest}`,
  );
}

if (import.meta.main) {
  try {
    await main();
  } catch (e) {
    console.error(`[linux] ERROR: ${e instanceof Error ? e.message : e}`);
    Deno.exit(1);
  }
}
