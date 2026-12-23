// SPDX-License-Identifier: MPL-2.0
//
// Release manifests for Hune on Gecko (G11, docs/releases.md).
//
// A release is a portable zip and an installer attached to a GitHub
// release, plus `hune-release.json`: version, file names, sizes, SHA-256
// and an Ed25519 signature over the manifest body. Hune (later) fetches the
// manifest, checks the signature with the public key it ships, and only
// then offers the download. The private key lives only in the CI secret
// HUNE_RELEASE_KEY (base64 PKCS#8); nothing here logs it.
//
//   deno run -A hune/release.ts keygen                 # prints a new key pair
//   deno run -A hune/release.ts manifest <version> <file>... > body.json
//   HUNE_RELEASE_KEY=... deno run -A hune/release.ts sign body.json [--notes <tag message file>] [--previous <tag>] [--run <id>] [--repo <owner/name>] > hune-release.json
//   deno run -A hune/release.ts verify hune-release.json <public-key-b64>
//   deno run -A hune/release.ts files <version> <Hune folder> <out folder>
//   deno run -A hune/release.ts rollout hune-release.json <0-100> > body.json
//   deno run -A hune/release.ts initial-rollout <version> [tag message file] [<previous tag or -> <ref>]
//
// `manifest --rollout <n>` and `rollout` set the signed share of installs
// offered the release (staged rollout, docs/releases.md); `rollout` takes a
// published manifest and prints its body with the new share, to sign again.
// `initial-rollout` with the previous tag and the ref also looks for a
// security release (securityReasons in notes.ts), which starts at 100.
//
// `sign` stamps `seq` with the signing time (UTC milliseconds, always above
// the body's previous seq): the browser refuses a manifest signed before
// the newest one it has seen, so an old signed manifest cannot be replayed.
// `sign --notes` adds the release's short notes, shown in the browser's
// update card (docs/auto-update.md): lines `note: <text>` of the tag's
// message in English, `note.fr: <text>` in French (any two-letter
// language), at most 4 per language of at most 140 characters each. A line
// `note: fixed: <sentence> (#123)` (security, fixed, added, changed or
// removed; the issue is optional) is also a typed line of `changes`, which
// the What's new page groups by type (at most 30 per language, 400
// characters); `notes` is then made from the first four. `--previous` and
// `--run` (the workflow run's id) add the page's three signed links.
//
// `sign` refuses a manifest longer than an installed Hune reads (64 KiB).
//
// `files` writes the per-file set for updates that download only changed
// files (docs/releases.md): every file of the folder compressed on its own
// as <out>/files/<sha256>.gz (one copy per content), and the list
// <out>/Hune-<version>-windows-x86_64-files.json.gz (path, size, SHA-256,
// compressed size of each file). The list goes into the manifest with the
// zip, so its SHA-256 is signed. It prints the list's path.

import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import * as path from "@std/path";
import { existsSync } from "@std/fs";
import { PACK_LIST, parsePackList } from "./chrome/modules/HunePacksCore.mjs";
import {
  CHANGE_TYPES,
  type ChangeLine,
  type ChangeLinks,
  type IndexFile,
  MANIFEST_MAX_BYTES,
  NOTES_MAX_CHARS,
  NOTES_MAX_LINES,
  parseIndex,
  type ReleaseChanges,
  type ReleaseIndex,
  safeRelativePath,
  validChanges,
  validNotes,
} from "./chrome/modules/HuneUpdateCore.mjs";
import { collect, securityReasons } from "./notes.ts";

export interface ReleaseFile {
  name: string;
  size: number;
  sha256: string;
}

export interface ReleaseBody {
  product: "hune";
  version: string;
  date: string;
  files: ReleaseFile[];
  /** Share of installs offered the release, 0 to 100 (absent: 100). */
  rollout?: number;
  /**
   * Signing time in UTC milliseconds, set by `sign` (stampSeq); the browser
   * refuses a manifest with a lower seq than one it has seen. Absent only
   * in a body not signed yet.
   */
  seq?: number;
  /** What changed, a few short lines per language (notesFromTag). */
  notes?: Record<string, string[]>;
  /** What the What's new page shows: typed lines and three links. */
  changes?: ReleaseChanges;
}

/**
 * The share a new release starts at (docs/releases.md, "Staged rollout"):
 * a security release (`security` holds why, see securityReasons in
 * notes.ts) starts at 100, and a `rollout:` line under 100 in its tag
 * message is an error; otherwise a line `rollout: <0-100>` in the tag's
 * message wins; otherwise a patch release (x.y.Z, Z > 0: fixes) or a
 * pre-release goes to every install at once and a minor or major one to
 * 10 % first.
 */
export function initialRollout(
  version: string,
  tagMessage = "",
  security: string[] = [],
): number {
  const asked = /^rollout:\s*(\d{1,3})\s*$/im.exec(tagMessage);
  if (asked && Number(asked[1]) > 100) {
    throw new Error(`rollout ${asked[1]} is not between 0 and 100`);
  }
  if (security.length) {
    if (asked && Number(asked[1]) !== 100) {
      throw new Error(
        `a security release starts at 100 (${
          security.join("; ")
        }): remove "rollout: ${asked[1]}" from the tag message`,
      );
    }
    return 100;
  }
  if (asked) return Number(asked[1]);
  const m = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(version);
  if (!m) throw new Error(`version not understood: ${version}`);
  return Number(m[3]) > 0 || m[4] ? 100 : 10;
}

function checkRollout(rollout: number): number {
  if (!Number.isInteger(rollout) || rollout < 0 || rollout > 100) {
    throw new Error(`rollout ${rollout} is not an integer from 0 to 100`);
  }
  return rollout;
}

/** The body of a signed manifest with another rollout share, to sign again. */
export function withRollout(
  release: SignedRelease,
  rollout: number,
): ReleaseBody {
  const { signature: _, ...body } = release;
  return { ...body, rollout: checkRollout(rollout) };
}

/**
 * The body with `seq` set to the signing time, above any seq it had (a
 * manifest signed again, or a clock behind): every new signature orders
 * after the previous one.
 */
export function stampSeq(body: ReleaseBody, now = Date.now()): ReleaseBody {
  return { ...body, seq: Math.max(now, (body.seq ?? 0) + 1) };
}

export interface SignedRelease extends ReleaseBody {
  signature: string; // base64 Ed25519 over canonical(body)
}

/** A copy backed by a plain ArrayBuffer, as WebCrypto's types want. */
function bytes(u: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(u);
}

/** The exact bytes that are signed: the body's JSON with sorted keys. */
export function canonical(body: ReleaseBody): Uint8Array<ArrayBuffer> {
  const sortKeys = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sortKeys)
      : v && typeof v === "object"
      ? Object.fromEntries(
        Object.keys(v as Record<string, unknown>).sort().map((
          k,
        ) => [k, sortKeys((v as Record<string, unknown>)[k])]),
      )
      : v;
  return bytes(new TextEncoder().encode(JSON.stringify(sortKeys(body))));
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function describe(file: string): Promise<ReleaseFile> {
  const data = await Deno.readFile(file);
  return {
    name: path.basename(file),
    size: data.byteLength,
    sha256: await sha256Hex(data),
  };
}

export async function sign(
  body: ReleaseBody,
  pkcs8: Uint8Array,
): Promise<SignedRelease> {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    bytes(pkcs8),
    { name: "Ed25519" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("Ed25519", key, canonical(body));
  return { ...body, signature: encodeBase64(new Uint8Array(sig)) };
}

/**
 * The manifest as published. Every installed Hune stops reading at
 * MANIFEST_MAX_BYTES ("manifest is too large") and then never updates, so it
 * is written without indentation and a longer one is refused here.
 */
export function manifestText(release: SignedRelease): string {
  const text = JSON.stringify(release);
  // One more for the line's end.
  const size = new TextEncoder().encode(text).length + 1;
  if (size > MANIFEST_MAX_BYTES) {
    throw new Error(
      `the manifest is ${size} bytes, installed copies of Hune read ${MANIFEST_MAX_BYTES} at most and would not update: shorten the notes by ${
        size - MANIFEST_MAX_BYTES
      } bytes (all languages together)`,
    );
  }
  return text;
}

export async function verify(
  release: SignedRelease,
  publicRaw: Uint8Array,
): Promise<boolean> {
  const { signature, ...body } = release;
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(publicRaw),
    { name: "Ed25519" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "Ed25519",
    key,
    bytes(decodeBase64(signature)),
    canonical(body as ReleaseBody),
  );
}

export async function gzip(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await new Response(
      new Blob([bytes(data)]).stream().pipeThrough(
        new CompressionStream("gzip"),
      ),
    ).arrayBuffer(),
  );
}

/** Relative paths ("/") of every file under `root`, sorted. */
function walk(root: string, prefix = ""): string[] {
  const out: string[] = [];
  const entries = [...Deno.readDirSync(path.join(root, prefix))]
    .sort((a, b) => a.name < b.name ? -1 : 1);
  if (!entries.length) {
    // Not representable in a list of files: the zip would have it, an
    // update file by file would not.
    throw new Error(`empty folder in the package: ${prefix}`);
  }
  for (const e of entries) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory) out.push(...walk(root, rel));
    else if (e.isFile) out.push(rel);
    else throw new Error(`not a file or folder: ${rel}`);
  }
  return out;
}

/**
 * The per-file set of a package folder (see the top of this file). Throws
 * when a path cannot be updated file by file (safeRelativePath), so a
 * release never ships a list the browser would refuse.
 */
export async function writeFileSet(
  version: string,
  root: string,
  out: string,
  target = "windows",
): Promise<{ index: string; list: ReleaseIndex }> {
  Deno.mkdirSync(path.join(out, "files"), { recursive: true });
  const files: IndexFile[] = [];
  for (const rel of walk(root)) {
    if (!safeRelativePath(rel)) {
      throw new Error(`path not supported by per-file updates: ${rel}`);
    }
    const data = await Deno.readFile(path.join(root, rel));
    const sha256 = await sha256Hex(data);
    const gz = path.join(out, "files", `${sha256}.gz`);
    let compressed: number;
    try {
      compressed = Deno.statSync(gz).size;
    } catch {
      const packed = await gzip(data);
      Deno.writeFileSync(gz, packed);
      compressed = packed.byteLength;
    }
    files.push({ path: rel, size: data.byteLength, sha256, compressed });
  }
  // A light package (package.ts --packs): its pack files are not in the
  // release, and an update keeps the ones the install folder has with the
  // same SHA-256 (HuneUpdateCore.mjs planUpdate).
  const packList = path.join(root, PACK_LIST);
  const list: ReleaseIndex = { product: "hune", version, target, files };
  if (existsSync(packList)) {
    list.packs = parsePackList(Deno.readTextFileSync(packList)).map((p) => ({
      path: p.path,
      size: p.size,
      sha256: p.sha256,
    }));
  }
  const text = JSON.stringify(list);
  parseIndex(text, version); // what the browser will check
  const index = path.join(
    out,
    `Hune-${version}-${target}-x86_64-files.json.gz`,
  );
  Deno.writeFileSync(index, await gzip(new TextEncoder().encode(text)));
  return { index, list };
}

/**
 * The update card's notes from a tag message: `note: <text>` (English)
 * and `note.<lang>: <text>` lines, in order. Undefined when there is none;
 * throws on a line the browser would refuse (validNotes in
 * HuneUpdateCore.mjs: English required, at most 4 lines of 140 characters
 * per language, plain text).
 */
export function notesFromTag(
  message: string,
): Record<string, string[]> | undefined {
  const notes: Record<string, string[]> = {};
  for (const line of message.split(/\r?\n/)) {
    const m = /^note(?:\.([a-z]{2}))?:\s*(.*?)\s*$/i.exec(line);
    if (!m) continue;
    const lang = (m[1] ?? "en").toLowerCase();
    if (!m[2]) throw new Error(`empty "${line.trim()}" in the tag message`);
    (notes[lang] ??= []).push(m[2]);
  }
  if (!Object.keys(notes).length) return undefined;
  if (!validNotes(notes)) {
    throw new Error(
      `release notes refused: ${
        JSON.stringify(notes)
      } (an English "note:" line is needed; at most ${NOTES_MAX_LINES} lines of ${NOTES_MAX_CHARS} characters per language, plain text)`,
    );
  }
  return notes;
}

/** Where a release lives on GitHub: the three links of its What's new page. */
export function releaseLinks(
  slug: string,
  version: string,
  previous?: string,
  runId?: string,
): ChangeLinks {
  const base = `https://github.com/${slug}`;
  const links: ChangeLinks = { release: `${base}/releases/tag/v${version}` };
  if (runId) links.run = `${base}/actions/runs/${runId}`;
  const prev = (previous ?? "").replace(/^v/, "");
  if (prev && prev !== "-") {
    links.compare = `${base}/compare/v${prev}...v${version}`;
  }
  return links;
}

/** Which lines the update card keeps when it can show only four. */
const CARD_ORDER = ["security", "added", "changed", "fixed", "removed"];

/**
 * At most four lines for the update card, one type after the other
 * (CARD_ORDER), so a long list shows its spread; cut by characters, never
 * through a surrogate pair.
 */
function cardLines(list: ChangeLine[]): string[] {
  const queues = CARD_ORDER.map((type) => list.filter((l) => l.type === type));
  const cut = (full: string) => {
    // The card is short: the first sentence of a longer text.
    const text = full.split(". ")[0].replace(/[.]$/, "");
    if (text.length <= NOTES_MAX_CHARS) return text;
    const chars = [...text];
    while (chars.join("").length > NOTES_MAX_CHARS - 1) chars.pop();
    const head = chars.join("");
    const space = head.lastIndexOf(" ");
    return `${space > 40 ? head.slice(0, space) : head}…`;
  };
  const out: string[] = [];
  while (out.length < NOTES_MAX_LINES && queues.some((q) => q.length)) {
    for (const q of queues) {
      const line = q.shift();
      if (line && out.length < NOTES_MAX_LINES) out.push(cut(line.text));
    }
  }
  return out;
}

const TYPED = new RegExp(
  String.raw`^(${CHANGE_TYPES.join("|")})\s*:\s*(.+?)(?:\s*\(#(\d+)\))?\s*$`,
  "i",
);

/** The languages of the build's own notes that a manifest lacks. */
export function missingNoteLanguages(
  build: string[],
  manifest: string[],
): string[] {
  return build.filter((l) => !manifest.includes(l));
}

/**
 * What a tag message gives the manifest. A line `note: <type>: <sentence>
 * (#123)` (type: security, fixed, added, changed or removed; the issue is
 * optional; `note.fr:` for French) becomes a typed line of `changes`; a
 * plain `note: <text>` stays a plain line, shown as "changed" on the page.
 * `notes`, the update card's list of at most 4 short lines, is always there
 * when there is a note (Hune 1.0.1 and earlier refuse a manifest whose
 * notes are not plain strings, and show them as they are): with typed
 * lines it is made from them, a few of each type (cardLines).
 */
export function releaseNotesFromTag(
  message: string,
  links?: ChangeLinks,
): { notes?: Record<string, string[]>; changes?: ReleaseChanges } {
  const lines: Record<string, ChangeLine[]> = {};
  let typed = false;
  for (const line of message.split(/\r?\n/)) {
    const m = /^note(?:\.([a-z]{2}))?:\s*(.*?)\s*$/i.exec(line);
    if (!m) continue;
    if (!m[2]) throw new Error(`empty "${line.trim()}" in the tag message`);
    const lang = (m[1] ?? "en").toLowerCase();
    const t = TYPED.exec(m[2]);
    if (!t && CHANGE_TYPES.includes(m[2].replace(/:$/, "").toLowerCase())) {
      throw new Error(`empty "${line.trim()}" in the tag message`);
    }
    if (t) typed = true;
    (lines[lang] ??= []).push(
      t
        ? {
          type: t[1].toLowerCase(),
          text: t[2],
          ...(t[3] ? { issue: Number(t[3]) } : {}),
        }
        : { type: "changed", text: m[2] },
    );
  }
  const changes: ReleaseChanges = {};
  if (links && Object.keys(links).length) changes.links = links;
  let notes = typed ? undefined : notesFromTag(message);
  if (typed) {
    changes.lines = lines;
    notes = {};
    for (const [lang, list] of Object.entries(lines)) {
      notes[lang] = cardLines(list);
    }
    if (!validNotes(notes)) {
      throw new Error(
        `release notes refused: ${
          JSON.stringify(notes)
        } (an English "note:" line is needed; at most ${NOTES_MAX_LINES} lines of ${NOTES_MAX_CHARS} characters per language, plain text)`,
      );
    }
  }
  if (Object.keys(changes).length && !validChanges(changes)) {
    throw new Error(
      `release changes refused: ${
        JSON.stringify(changes)
      } (an English "note:" line is needed; at most 30 lines of 400 characters per language, plain text, a type among ${
        CHANGE_TYPES.join(", ")
      })`,
    );
  }
  return {
    ...(notes ? { notes } : {}),
    ...(Object.keys(changes).length ? { changes } : {}),
  };
}

/**
 * The release's notes inside the build itself (chrome/modules/
 * HuneReleaseNotes.mjs, written by `deno task release`): an install that
 * updated from a version which did not save the signed notes (Hune 1.0.1)
 * still opens a What's new page with them. It has no workflow run link
 * (the run does not exist yet); the signed notes, when saved, win.
 */
export function embeddedNotesModule(
  version: string,
  date: string,
  message: string,
  slug: string,
  previous?: string,
): string {
  const { notes, changes } = releaseNotesFromTag(
    message,
    releaseLinks(slug, version, previous),
  );
  const value = { version, date, ...(notes ? { notes } : {}), changes };
  return `// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko
//
// What's new in this very build: written by \`deno task release\` from the
// release's notes file (docs/releases.md), read by pages/whatsnew.js when
// no signed notes were saved by the updater.

export const RELEASE_NOTES = ${JSON.stringify(value, null, 2)};
`;
}

async function main(args: string[]): Promise<number> {
  const [cmd, ...rest] = args;
  if (cmd === "keygen") {
    const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
      "sign",
      "verify",
    ]) as CryptoKeyPair;
    const priv = new Uint8Array(
      await crypto.subtle.exportKey("pkcs8", pair.privateKey),
    );
    const pub = new Uint8Array(
      await crypto.subtle.exportKey("raw", pair.publicKey),
    );
    console.log(`public  ${encodeBase64(pub)}`);
    console.log(
      `private ${encodeBase64(priv)}  (CI secret HUNE_RELEASE_KEY only)`,
    );
    return 0;
  }
  if (cmd === "manifest" && rest.length >= 2) {
    const r = rest.indexOf("--rollout");
    const rollout = r >= 0 ? checkRollout(Number(rest[r + 1])) : undefined;
    if (r >= 0) rest.splice(r, 2);
    const [version, ...files] = rest;
    const body: ReleaseBody = {
      product: "hune",
      version,
      date: new Date().toISOString(),
      files: await Promise.all(files.map(describe)),
    };
    if (rollout !== undefined) body.rollout = rollout;
    console.log(JSON.stringify(body, null, 2));
    return 0;
  }
  if (cmd === "rollout" && rest.length === 2) {
    const release = JSON.parse(
      await Deno.readTextFile(rest[0]),
    ) as SignedRelease;
    console.log(JSON.stringify(withRollout(release, Number(rest[1])), null, 2));
    return 0;
  }
  if (
    cmd === "initial-rollout" && (rest.length <= 2 || rest.length === 4) &&
    rest.length >= 1
  ) {
    const message = rest[1] ? await Deno.readTextFile(rest[1]) : "";
    const security = rest.length === 4
      ? securityReasons(collect(rest[2], rest[3]), message)
      : [];
    for (const why of security) console.error(`security release: ${why}`);
    console.log(initialRollout(rest[0], message, security));
    return 0;
  }
  if (cmd === "sign" && rest.length >= 1) {
    const [file, ...opts] = rest;
    const flags: Record<string, string> = {};
    for (let i = 0; i < opts.length; i += 2) {
      if (
        !["--notes", "--previous", "--run", "--repo"].includes(opts[i]) ||
        opts[i + 1] === undefined
      ) {
        console.error(`sign: not understood: ${opts[i]}`);
        return 2;
      }
      flags[opts[i]] = opts[i + 1];
    }
    const secret = Deno.env.get("HUNE_RELEASE_KEY");
    if (!secret) {
      console.error("HUNE_RELEASE_KEY is not set");
      return 2;
    }
    const body = JSON.parse(await Deno.readTextFile(file)) as ReleaseBody;
    // The links of the What's new page are signed with the rest: they are
    // built from the version, the repository and the workflow run, never
    // typed in a tag message.
    const links = flags["--run"] || flags["--previous"]
      ? releaseLinks(
        flags["--repo"] ?? Deno.env.get("GITHUB_REPOSITORY") ??
          "hune-browser/hune",
        body.version,
        flags["--previous"],
        flags["--run"],
      )
      : undefined;
    const { notes, changes } = releaseNotesFromTag(
      flags["--notes"] ? await Deno.readTextFile(flags["--notes"]) : "",
      links,
    );
    if (notes) body.notes = notes;
    if (changes) body.changes = changes;
    const have = Object.keys(changes?.lines ?? body.changes?.lines ?? {});
    console.error(
      `notes languages in the manifest: ${have.join(", ") || "none"}`,
    );
    const built = (await import("./chrome/modules/HuneReleaseNotes.mjs"))
      .RELEASE_NOTES as {
        version: string;
        changes?: { lines?: Record<string, unknown> };
      };
    if (built.version === body.version) {
      const missing = missingNoteLanguages(
        Object.keys(built.changes?.lines ?? {}),
        have,
      );
      if (missing.length) {
        console.error(
          `sign: the manifest has no notes in ${
            missing.join(", ")
          }, the build's own notes have them: the tag message lacks the note.<lang> lines of gecko/docs/notes-${body.version}.md`,
        );
        return 1;
      }
    }
    const signed = await sign(stampSeq(body), decodeBase64(secret));
    try {
      console.log(manifestText(signed));
    } catch (e) {
      console.error(`sign: ${e instanceof Error ? e.message : e}`);
      return 1;
    }
    return 0;
  }
  if (cmd === "files" && rest.length === 3) {
    const [version, root, out] = rest;
    const { index, list } = await writeFileSet(version, root, out);
    const packed = list.files.reduce((n, f) => n + f.compressed, 0);
    console.error(
      `${list.files.length} files, ${
        (packed / 1e6).toFixed(1)
      } MB compressed one by one`,
    );
    console.log(index);
    return 0;
  }
  if (cmd === "verify" && rest.length === 2) {
    const release = JSON.parse(
      await Deno.readTextFile(rest[0]),
    ) as SignedRelease;
    const ok = await verify(release, decodeBase64(rest[1]));
    console.log(ok ? "signature ok" : "SIGNATURE INVALID");
    return ok ? 0 : 1;
  }
  console.error(
    "usage: release.ts keygen | manifest <version> [--rollout <0-100>] <file>... | sign <body.json> [--notes <tag message file>] [--previous <tag>] [--run <id>] [--repo <owner/name>] | verify <release.json> <public-key> | files <version> <Hune folder> <out folder> | rollout <release.json> <0-100> | initial-rollout <version> [tag message file] [<previous tag or -> <ref>]",
  );
  return 2;
}

if (import.meta.main) Deno.exit(await main(Deno.args));
