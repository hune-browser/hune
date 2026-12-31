// SPDX-License-Identifier: MPL-2.0
//
// Counts the upstream names ("floorp", "noraneko", "ablaze", any case) left
// in a Hune package, as single-byte and UTF-16 text, in file names and in
// file contents, archives (omni.ja) included. The package fails when a count
// is higher than hune/residue-baseline.json: the number can only go down
// (docs/branding-residue.md).
//
//   deno run -A hune/residue.ts <unpacked Hune folder> [--top 40] [--json]

import * as path from "@std/path";
import { existsSync } from "@std/fs";

const NARROW = /floorp|noraneko|ablaze/gi;
const WIDE = /f\0l\0o\0o\0r\0p\0|n\0o\0r\0a\0n\0e\0k\0o\0|a\0b\0l\0a\0z\0e\0/gi;
const BINARY = /\.(exe|dll)$/i;
const ARCHIVE = /\.ja$/i;
/** Inno Setup's uninstaller in an installed folder: not part of the package. */
const UNINSTALLER = /^unins\d{3}\./i;

export interface Residue {
  /** Occurrences in .exe and .dll files (the prebuilt runtime). */
  binaries: number;
  /** Paths (files and folders, archives included) whose own name has a word. */
  names: number;
  /** Occurrences in every other file, archives included. */
  text: number;
  /** Occurrences per file, relative path; archive members as "omni.ja!/path". */
  files: Record<string, number>;
  /** Path names with a word, same notation. */
  paths: string[];
}

export type ResidueCounts = Pick<Residue, "binaries" | "names" | "text">;

/** Occurrences of the words in raw bytes, single-byte and UTF-16LE. */
export function countWords(bytes: Uint8Array): number {
  const text = new TextDecoder("latin1").decode(bytes);
  return (text.match(NARROW)?.length ?? 0) + (text.match(WIDE)?.length ?? 0);
}

export function hasWord(name: string): boolean {
  return new RegExp(NARROW.source, "i").test(name);
}

/** Windows' own bsdtar reads zip; elsewhere unzip. */
function unpacker(): string {
  return Deno.build.os === "windows"
    ? path.join(
      Deno.env.get("SystemRoot") ?? "C:\\Windows",
      "System32",
      "tar.exe",
    )
    : "unzip";
}

function unpack(archive: string, dest: string): void {
  Deno.mkdirSync(dest, { recursive: true });
  const args = Deno.build.os === "windows"
    ? ["-xf", archive, "-C", dest]
    : ["-q", archive, "-d", dest];
  const out = new Deno.Command(unpacker(), {
    args,
    stdout: "null",
    stderr: "piped",
  }).outputSync();
  // unzip exits 1 on warnings (omni.ja's own zip layout), with every file out.
  if (!out.success && out.code !== 1) {
    throw new Error(
      `cannot unpack ${archive}: ${new TextDecoder().decode(out.stderr)}`,
    );
  }
}

function walk(
  root: string,
  prefix: string,
  into: Residue,
  temp: string[],
): void {
  const visit = (rel: string) => {
    for (const e of Deno.readDirSync(path.join(root, rel))) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      const shown = `${prefix}${child}`;
      if (!prefix && !rel && UNINSTALLER.test(e.name)) continue;
      if (hasWord(e.name)) into.paths.push(shown);
      if (e.isDirectory) {
        visit(child);
        continue;
      }
      const file = path.join(root, child);
      if (ARCHIVE.test(e.name)) {
        const dir = Deno.makeTempDirSync({ prefix: "hune-residue-" });
        temp.push(dir);
        unpack(file, dir);
        walk(dir, `${shown}!/`, into, temp);
        continue;
      }
      const n = countWords(Deno.readFileSync(file));
      if (!n) continue;
      into.files[shown] = n;
      if (BINARY.test(e.name)) into.binaries += n;
      else into.text += n;
    }
  };
  visit("");
}

export function scanResidue(dir: string): Residue {
  const residue: Residue = {
    binaries: 0,
    names: 0,
    text: 0,
    files: {},
    paths: [],
  };
  const temp: string[] = [];
  try {
    walk(dir, "", residue, temp);
  } finally {
    for (const t of temp) Deno.removeSync(t, { recursive: true });
  }
  residue.paths.sort();
  residue.names = residue.paths.length;
  return residue;
}

export const BASELINE_FILE = path.join(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "residue-baseline.json",
);

/** The highest counts a package of that target may have, or null when none is recorded. */
export function loadBaseline(target = "windows"): ResidueCounts | null {
  return JSON.parse(Deno.readTextFileSync(BASELINE_FILE)).targets[target] ??
    null;
}

/** Counts above the baseline: each is a new upstream name in the package. */
export function residueRegressions(
  counts: ResidueCounts,
  baseline: ResidueCounts,
): string[] {
  return (["binaries", "names", "text"] as const)
    .filter((k) => counts[k] > baseline[k])
    .map((k) => `${k}: ${counts[k]} > ${baseline[k]}`);
}

/**
 * The package check: scans a finished (packed) Hune folder and throws when
 * a count is above the target's baseline. Returns the counts and a line
 * for the log.
 */
export function assertResidue(
  dir: string,
  target = "windows",
): { counts: ResidueCounts; line: string } {
  const r = scanResidue(dir);
  const base = loadBaseline(target);
  const counts = { binaries: r.binaries, names: r.names, text: r.text };
  const line = `upstream names: binaries ${r.binaries}, names ${r.names}, ` +
    `text ${r.text} (baseline ${base ? JSON.stringify(base) : "none"})`;
  const bad = base ? residueRegressions(counts, base) : [];
  if (bad.length) {
    throw new Error(
      `more Floorp, Noraneko or Ablaze names than hune/residue-baseline.json ` +
        `(${bad.join(", ")}); run deno run -A hune/residue.ts <folder> to ` +
        `see where (docs/branding-residue.md)`,
    );
  }
  return { counts, line };
}

/**
 * What may keep an upstream name where a macOS user could see it. Each entry
 * is a path in the .app, or "path: string" for a value of a plist. Gecko and
 * Floorp's runtime find these by their fixed names.
 */
export const MAC_EXCEPTIONS: readonly string[] = [
  // Web apps launcher, called by MacAppShimInstaller (omni.ja) at this path.
  "Contents/MacOS/floorp-app-shim",
  // Child process executables, named in XUL.
  "Contents/MacOS/gpu-helper.app/Contents/MacOS/Floorp GPU Helper",
  "Contents/MacOS/media-plugin-helper.app/Contents/MacOS/Floorp Media Plugin Helper",
  "Contents/MacOS/gpu-helper.app/Contents/Info.plist: Floorp GPU Helper",
  "Contents/MacOS/media-plugin-helper.app/Contents/Info.plist: Floorp Media Plugin Helper",
  // Bundle identifiers of the child processes, never shown.
  "Contents/MacOS/gpu-helper.app/Contents/Info.plist: app.floorp.floorp-gpu-helper",
  "Contents/MacOS/media-plugin-helper.app/Contents/Info.plist: app.floorp.floorp-media-plugin-helper",
  "Contents/MacOS/plugin-container.app/Contents/Info.plist: app.floorp.plugincontainer",
];

const VISIBLE = /floorp|firefox|noraneko|ablaze/i;

/**
 * The upstream names in what macOS shows of a whole .app: file names, plist
 * strings and .strings files, outside MAC_EXCEPTIONS. Archives and binaries
 * are the counted baseline's job.
 */
export function macVisibleResidue(appDir: string): string[] {
  const hits: string[] = [];
  const visit = (rel: string) => {
    for (const e of Deno.readDirSync(path.join(appDir, rel))) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (VISIBLE.test(e.name)) hits.push(child);
      if (e.isDirectory) visit(child);
      else if (/\.(plist|strings)$/i.test(e.name)) {
        const bytes = Deno.readFileSync(path.join(appDir, child));
        const encoding = bytes[0] === 0xff && bytes[1] === 0xfe
          ? "utf-16le"
          : bytes[0] === 0xfe && bytes[1] === 0xff
          ? "utf-16be"
          : "utf-8";
        const text = new TextDecoder(encoding).decode(bytes)
          .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, "");
        const values = /\.plist$/i.test(e.name)
          ? text.matchAll(/<(?:key|string)>([^<]*)</g)
          : text.matchAll(/"((?:[^"\\]|\\.)*)"/g);
        for (const [, value] of values) {
          if (VISIBLE.test(value)) hits.push(`${child}: ${value}`);
        }
      }
    }
  };
  visit("");
  return hits.filter((h) => !MAC_EXCEPTIONS.includes(h)).sort();
}

if (import.meta.main) {
  const dir = Deno.args.find((a, i) =>
    !a.startsWith("--") && Deno.args[i - 1] !== "--top" &&
    Deno.args[i - 1] !== "--target"
  );
  if (!dir || !existsSync(dir)) {
    console.error(
      "usage: deno run -A hune/residue.ts <unpacked Hune folder> [--top N] [--json] [--target windows]",
    );
    Deno.exit(2);
  }
  const opt = (name: string) => {
    const i = Deno.args.indexOf(name);
    return i >= 0 ? Deno.args[i + 1] : undefined;
  };
  const top = Number(opt("--top") ?? 40);
  const target = opt("--target") ?? "windows";
  const r = scanResidue(path.resolve(dir));
  const base = loadBaseline(target);
  if (Deno.args.includes("--json")) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    console.log(
      `binaries ${r.binaries}, names ${r.names}, text ${r.text} (baseline ${
        JSON.stringify(base)
      })`,
    );
    for (
      const [f, n] of Object.entries(r.files).sort((a, b) => b[1] - a[1])
        .slice(0, top)
    ) console.log(`${String(n).padStart(6)}  ${f}`);
    console.log(`paths (${r.paths.length}):`);
    for (const p of r.paths.slice(0, top)) console.log(`        ${p}`);
  }
  const bad = base ? residueRegressions(r, base) : [];
  if (bad.length) {
    console.error(`more upstream names than the baseline: ${bad.join(", ")}`);
    Deno.exit(1);
  }
}
