// SPDX-License-Identifier: MPL-2.0
//
// Copies a release to the R2 bucket behind dl.hunebrowser.app (or, for a
// dry run, to a local folder laid out the same way), in the order that keeps
// the update server consistent (docs/releases.md, "How a release is made"):
//
//   phase files      packs/<sha256>.dll, updates/files/<sha256>.gz, then
//                    updates/<zip and per-file list>, then
//                    releases/<version>/<installer, zip, list, SHA256SUMS>
//                    and the stable download links Hune-setup.exe and
//                    Hune-portable.zip (copies of the installer and the zip,
//                    no-cache: https://dl.hunebrowser.app/Hune-setup.exe is
//                    always the latest installer)
//   phase manifest   updates/hune-release.json last (no-cache), and a copy
//                    in releases/<version>/ (kept for the record)
//   phase latest     only the stable links, from --assets (re-points them
//                    after a rollback, or fills them for a release already
//                    published); needs no --tree
//
//   deno run -A hune/release-upload.ts --phase files|manifest|latest|all
//       --tree _dist/hune-updates --version 1.0.1
//       [--assets <folder: installer, zip, list, SHA256SUMS>] [--packs <folder>]
//       [--prefix ci-selftest/<run>/] [--to-dir <folder> | --dry-run]
//   deno run -A hune/release-upload.ts --delete-prefix ci-selftest/<run>/
//
// Uploads run `aws s3` with R2's endpoint (R2_ACCOUNT_ID) and the keys in
// AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, read by aws from the
// environment: nothing here prints them. R2_BUCKET names the bucket
// (default hune-dl). --dry-run prints the commands; --to-dir copies into a
// local folder instead (release-verify.ts --serve-dir checks it). Objects
// named by their content (files/, packs/) are never deleted: an installed
// build may still ask for one. --delete-prefix removes a self-test's
// objects and refuses any prefix outside ci-selftest/.

import * as path from "@std/path";
import { existsSync } from "@std/fs";

export const IMMUTABLE = "public, max-age=31536000, immutable";
export const NO_CACHE = "no-cache, max-age=0";
export const SELFTEST = "ci-selftest/";

export interface Step {
  kind: "sync" | "cp";
  from: string;
  /** Key (cp) or key prefix ending in "/" (sync), prefix included. */
  key: string;
  cacheControl: string;
  contentType?: string;
  contentDisposition?: string;
}

export const STABLE_SETUP = "Hune-setup.exe";
export const STABLE_ZIP = "Hune-portable.zip";

/** Only a self-test's own folder is ever deleted, never the bucket's root. */
export function canDelete(prefix: string): boolean {
  const p = normalPrefix(prefix);
  return p.startsWith(SELFTEST) && p.length > SELFTEST.length;
}

/** A prefix as keys need it: "" or "a/b/" (no leading slash, one trailing). */
export function normalPrefix(prefix: string): string {
  const p = prefix.replace(/^\/+/, "").replace(/\/*$/, "");
  if (p.split("/").some((s) => s === ".." || s === ".")) {
    throw new Error(`bad prefix: ${prefix}`);
  }
  return p ? `${p}/` : "";
}

function names(dir: string): string[] {
  return existsSync(dir)
    ? [...Deno.readDirSync(dir)].filter((e) => e.isFile).map((e) => e.name)
      .sort()
    : [];
}

/** The stable download links: copies of the latest installer and zip. */
export function latestSteps(assets: string, prefix = ""): Step[] {
  const p = normalPrefix(prefix);
  const all = names(assets);
  const pick = (suffix: string, what: string) => {
    const found = all.filter((n) => n.endsWith(suffix));
    if (found.length !== 1) {
      throw new Error(
        `${assets}: expected one *${suffix} (${what}), found ${found.length}`,
      );
    }
    return found[0];
  };
  return [
    {
      kind: "cp",
      from: path.join(assets, pick("-windows-x86_64-setup.exe", "installer")),
      key: `${p}${STABLE_SETUP}`,
      cacheControl: NO_CACHE,
      contentType: "application/vnd.microsoft.portable-executable",
      contentDisposition: `attachment; filename="${STABLE_SETUP}"`,
    },
    {
      kind: "cp",
      from: path.join(assets, pick("-windows-x86_64-portable.zip", "zip")),
      key: `${p}${STABLE_ZIP}`,
      cacheControl: NO_CACHE,
      contentType: "application/zip",
      contentDisposition: `attachment; filename="${STABLE_ZIP}"`,
    },
  ];
}

/** The steps of a phase, in upload order. */
export function plan(
  phase: "files" | "manifest" | "latest",
  o: {
    tree?: string;
    version: string;
    assets?: string;
    packs?: string;
    prefix?: string;
  },
): Step[] {
  const p = normalPrefix(o.prefix ?? "");
  const rel = `${p}releases/${o.version}/`;
  const steps: Step[] = [];
  if (phase === "latest") {
    if (!o.assets) throw new Error("--assets is needed for the latest phase");
    return latestSteps(o.assets, p);
  }
  if (!o.tree) throw new Error("--tree is needed");
  if (phase === "files") {
    if (o.packs && names(o.packs).length) {
      steps.push({
        kind: "sync",
        from: o.packs,
        key: `${p}packs/`,
        cacheControl: IMMUTABLE,
      });
    }
    steps.push({
      kind: "sync",
      from: path.join(o.tree, "files"),
      key: `${p}updates/files/`,
      cacheControl: IMMUTABLE,
    });
    for (const n of names(o.tree)) {
      if (n === "hune-release.json") continue;
      steps.push({
        kind: "cp",
        from: path.join(o.tree, n),
        key: `${p}updates/${n}`,
        cacheControl: IMMUTABLE,
      });
    }
    for (const n of names(o.assets ?? "")) {
      steps.push({
        kind: "cp",
        from: path.join(o.assets!, n),
        key: `${rel}${n}`,
        cacheControl: IMMUTABLE,
        ...(n === "SHA256SUMS" ? { contentType: "text/plain" } : {}),
      });
    }
    if (o.assets) steps.push(...latestSteps(o.assets, p));
    return steps;
  }
  const manifest = path.join(o.tree, "hune-release.json");
  if (!existsSync(manifest)) throw new Error(`${manifest}: not signed yet`);
  return [
    {
      kind: "cp",
      from: manifest,
      key: `${rel}hune-release.json`,
      cacheControl: IMMUTABLE,
      contentType: "application/json",
    },
    // Last: from here on, installs see the release.
    {
      kind: "cp",
      from: manifest,
      key: `${p}updates/hune-release.json`,
      cacheControl: NO_CACHE,
      contentType: "application/json",
    },
  ];
}

/** The aws command of a step (never with a secret in it). */
export function awsArgs(s: Step, bucket: string, endpoint: string): string[] {
  const common = [
    "--only-show-errors",
    "--endpoint-url",
    endpoint,
    "--cache-control",
    s.cacheControl,
    ...(s.contentType ? ["--content-type", s.contentType] : []),
    ...(s.contentDisposition
      ? ["--content-disposition", s.contentDisposition]
      : []),
  ];
  return s.kind === "sync"
    ? [
      "s3",
      "sync",
      s.from,
      `s3://${bucket}/${s.key}`,
      "--size-only",
      ...common,
    ]
    : ["s3", "cp", s.from, `s3://${bucket}/${s.key}`, ...common];
}

export function copyTo(dir: string, s: Step): void {
  const dest = path.join(dir, ...s.key.split("/"));
  if (s.kind === "cp") {
    Deno.mkdirSync(path.dirname(dest), { recursive: true });
    Deno.copyFileSync(s.from, dest);
    return;
  }
  Deno.mkdirSync(dest, { recursive: true });
  for (const n of names(s.from)) {
    const to = path.join(dest, n);
    if (!existsSync(to)) Deno.copyFileSync(path.join(s.from, n), to);
  }
}

function aws(args: string[]): void {
  const out = new Deno.Command("aws", {
    args,
    stdout: "inherit",
    stderr: "inherit",
    env: {
      AWS_DEFAULT_REGION: "auto",
      AWS_REQUEST_CHECKSUM_CALCULATION: "WHEN_REQUIRED",
      AWS_RESPONSE_CHECKSUM_VALIDATION: "WHEN_REQUIRED",
    },
  }).outputSync();
  if (!out.success) throw new Error(`aws ${args.slice(0, 2).join(" ")} failed`);
}

function endpoint(): string {
  const account = Deno.env.get("R2_ACCOUNT_ID");
  if (!account) throw new Error("R2_ACCOUNT_ID is not set");
  return `https://${account}.r2.cloudflarestorage.com`;
}

function flag(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

if (import.meta.main) {
  const bucket = Deno.env.get("R2_BUCKET") || "hune-dl";
  const dryRun = Deno.args.includes("--dry-run");
  const del = flag("--delete-prefix");
  if (del !== undefined) {
    const p = normalPrefix(del);
    if (!canDelete(del)) {
      console.error(`refused: only a prefix under ${SELFTEST} is ever deleted`);
      Deno.exit(2);
    }
    const args = [
      "s3",
      "rm",
      `s3://${bucket}/${p}`,
      "--recursive",
      "--only-show-errors",
      "--endpoint-url",
      dryRun ? "<r2>" : endpoint(),
    ];
    console.log(`aws ${args.join(" ")}`);
    if (!dryRun) aws(args);
    Deno.exit(0);
  }
  const phase = flag("--phase");
  const tree = flag("--tree");
  const version = flag("--version");
  if (
    !phase || !["files", "manifest", "latest", "all"].includes(phase) ||
    (phase !== "latest" && !tree) || !version
  ) {
    console.error(
      "usage: release-upload.ts --phase files|manifest|latest|all [--tree <dir>] --version <x.y.z> [--assets <dir>] [--packs <dir>] [--prefix <p>] [--to-dir <dir> | --dry-run]",
    );
    Deno.exit(2);
  }
  const o = {
    tree,
    version,
    assets: flag("--assets"),
    packs: flag("--packs"),
    prefix: flag("--prefix") ?? "",
  };
  const toDir = flag("--to-dir");
  const phases = phase === "all"
    ? ["files", "manifest"] as const
    : [phase as "files" | "manifest" | "latest"];
  for (const ph of phases) {
    for (const s of plan(ph, o)) {
      if (toDir) {
        copyTo(toDir, s);
        console.log(`[upload] ${s.kind} ${s.from} -> ${toDir}/${s.key}`);
      } else {
        const args = awsArgs(s, bucket, dryRun ? "<r2>" : endpoint());
        console.log(`[upload] aws ${args.join(" ")}`);
        if (!dryRun) aws(args);
      }
    }
  }
}
