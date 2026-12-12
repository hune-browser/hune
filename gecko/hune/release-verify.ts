// SPDX-License-Identifier: MPL-2.0
//
// Proves a published release from the outside, as an installed browser sees
// it: downloads the manifest from the update server, checks its signature
// with the release public key, its version and rollout, then every file it
// lists (size and SHA-256), the per-file list and every files/<sha256>.gz
// it names (present, compressed size), SHA256SUMS, and that the stable link
// /Hune-setup.exe serves the release's installer (a link that lags is an
// error). Run by the release
// workflow after publishing (job verify), against https://dl.hunebrowser.app.
//
//   deno run -A hune/release-verify.ts --base https://dl.hunebrowser.app/
//       --version 1.0.1 [--key <public key b64>] [--rollout 100]
//       [--wait <seconds>]   look again until the manifest says --version
//   deno run -A hune/release-verify.ts --base https://dl.hunebrowser.app/
//       --stable-installer <the release's setup.exe>
//       only checks that /Hune-setup.exe serves that file (release-latest.yml)
//   deno run -A hune/release-verify.ts --serve-dir <folder> [--prefix p/] ...
//       serves the folder on 127.0.0.1 first (a dry run's local bucket,
//       hune/release-upload.ts --to-dir) and checks it the same way
//
// The key defaults to hune/release-public-key.txt. Exit 0 when everything
// matches, 1 with the reasons otherwise.

import { decodeBase64 } from "@std/encoding/base64";
import { encodeHex } from "@std/encoding/hex";
import * as path from "@std/path";
import {
  parseIndex,
  parseManifest,
  pickIndex,
} from "./chrome/modules/HuneUpdateCore.mjs";
import { type SignedRelease, verify } from "./release.ts";

export interface VerifyOptions {
  base: string;
  version: string;
  key: string;
  rollout?: number;
  wait?: number;
  concurrency?: number;
  log?: (line: string) => void;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

async function sha256(data: Uint8Array): Promise<string> {
  return encodeHex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(data))),
  );
}

async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await new Response(
      new Blob([new Uint8Array(data)]).stream().pipeThrough(
        new DecompressionStream("gzip"),
      ),
    ).arrayBuffer(),
  );
}

/** Runs `fn` on every item, `n` at a time. */
async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

/** The problems found; empty when the release is served as signed. */
export async function verifyRelease(o: VerifyOptions): Promise<string[]> {
  const get = o.fetch ?? fetch;
  const log = o.log ?? console.log;
  const wait = o.sleep ??
    ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const root = o.base.endsWith("/") ? o.base : `${o.base}/`;
  const problems: string[] = [];
  const url = (key: string) => new URL(key, root).href;
  const bytes = async (key: string) => {
    // A query string: the CDN serves the bucket's object, not a cached copy.
    const r = await get(`${url(key)}?verify=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache" },
    });
    if (!r.ok) throw new Error(`${url(key)}: HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };

  // 1. The manifest, until it names this version (CDN and upload order).
  let text = "";
  const deadline = Date.now() + (o.wait ?? 0) * 1000;
  for (;;) {
    try {
      text = new TextDecoder().decode(await bytes("updates/hune-release.json"));
      const served = JSON.parse(text).version;
      if (served === o.version) break;
      if (Date.now() >= deadline) {
        return [`updates/hune-release.json serves ${served}, not ${o.version}`];
      }
      log(`[verify] the manifest still says ${served}; looking again`);
    } catch (e) {
      if (Date.now() >= deadline) return [`manifest: ${(e as Error).message}`];
      log(`[verify] manifest not readable yet (${(e as Error).message})`);
    }
    await wait(15_000);
  }
  let body;
  try {
    body = parseManifest(text).body; // what the browser refuses, refused here
  } catch (e) {
    return [`manifest refused by HuneUpdateCore: ${(e as Error).message}`];
  }
  const release = JSON.parse(text) as SignedRelease;
  if (!(await verify(release, decodeBase64(o.key)))) {
    problems.push("manifest signature INVALID for the release public key");
  } else log("[verify] manifest signature ok");
  const rollout = body.rollout ?? 100;
  if (o.rollout !== undefined && rollout !== o.rollout) {
    problems.push(`manifest rollout ${rollout}, expected ${o.rollout}`);
  } else {log(
      `[verify] Hune ${body.version}, rollout ${rollout} %, seq ${body.seq}`,
    );}

  // 2. Every file the manifest lists: updates/<name>, or the installer
  // under releases/<version>/.
  const fileBytes = new Map<string, Uint8Array>();
  for (const f of body.files) {
    let data: Uint8Array | null = null;
    for (
      const key of [`updates/${f.name}`, `releases/${o.version}/${f.name}`]
    ) {
      try {
        data = await bytes(key);
        break;
      } catch { /* the other place */ }
    }
    if (!data) {
      problems.push(
        `${f.name}: not found under updates/ nor releases/${o.version}/`,
      );
      continue;
    }
    const sha = await sha256(data);
    if (data.byteLength !== f.size || sha !== f.sha256) {
      problems.push(
        `${f.name}: ${data.byteLength} bytes ${sha}, manifest says ${f.size} ${f.sha256}`,
      );
    } else log(`[verify] ${f.name}: ${f.size} bytes, SHA-256 ok`);
    fileBytes.set(f.name, data);
  }

  // 3. The per-file set: the list, then each files/<sha256>.gz it names.
  const index = pickIndex(body);
  const indexBytes = index ? fileBytes.get(index.name) : undefined;
  if (index && indexBytes) {
    try {
      const list = parseIndex(
        new TextDecoder().decode(await gunzip(indexBytes)),
        body.version,
      );
      const unique = new Map<string, number>();
      for (const f of list.files) unique.set(f.sha256, f.compressed);
      let missing = 0;
      await pool(
        [...unique],
        o.concurrency ?? 24,
        async ([sha, compressed]) => {
          const r = await get(url(`updates/files/${sha}.gz`), {
            method: "HEAD",
          });
          const size = Number(r.headers.get("content-length") ?? -1);
          if (!r.ok || size !== compressed) {
            missing++;
            if (missing <= 10) {
              problems.push(
                `updates/files/${sha}.gz: HTTP ${r.status}, ${size} bytes, expected ${compressed}`,
              );
            }
          }
        },
      );
      if (missing > 10) {
        problems.push(`... ${missing} per-file objects wrong in all`);
      }
      if (!missing) {
        log(`[verify] per-file set: ${unique.size} objects present, sizes ok`);
      }
    } catch (e) {
      problems.push(`per-file list: ${(e as Error).message}`);
    }
  }

  // 4. SHA256SUMS next to the installer agrees with the signed manifest.
  try {
    const sums = new TextDecoder().decode(
      await bytes(`releases/${o.version}/SHA256SUMS`),
    );
    const listed = new Map(
      sums.split("\n").map((l) => l.trim().split(/\s+\*?/)).filter((p) =>
        p.length === 2
      )
        .map(([h, n]) => [n, h]),
    );
    for (const f of body.files) {
      if (listed.has(f.name) && listed.get(f.name) !== f.sha256) {
        problems.push(`SHA256SUMS: ${f.name} differs from the manifest`);
      }
    }
    if (!body.files.some((f: { name: string }) => listed.has(f.name))) {
      problems.push("SHA256SUMS names none of the manifest's files");
    } else log("[verify] SHA256SUMS agrees with the manifest");
  } catch (e) {
    problems.push(`SHA256SUMS: ${(e as Error).message}`);
  }

  // 5. The stable download link serves this release's installer.
  const setup = body.files.find((f: { name: string }) =>
    f.name.endsWith("-windows-x86_64-setup.exe")
  );
  if (!setup) problems.push("the manifest lists no installer");
  else {
    try {
      const data = await bytes("Hune-setup.exe");
      const sha = await sha256(data);
      if (sha !== setup.sha256) {
        problems.push(
          `Hune-setup.exe: ${sha}, not the installer of ${o.version} (${setup.sha256}): the stable link lags`,
        );
      } else log("[verify] Hune-setup.exe is the installer of this release");
    } catch (e) {
      problems.push(`Hune-setup.exe: ${(e as Error).message}`);
    }
  }
  return problems;
}

/** The problems of the stable link /Hune-setup.exe against an installer. */
export async function verifyLatest(
  base: string,
  installer: Uint8Array,
  get: typeof fetch = fetch,
): Promise<string[]> {
  const root = base.endsWith("/") ? base : `${base}/`;
  const url = `${new URL("Hune-setup.exe", root).href}?verify=${Date.now()}`;
  try {
    const r = await get(url, { headers: { "Cache-Control": "no-cache" } });
    if (!r.ok) return [`Hune-setup.exe: HTTP ${r.status}`];
    const served = await sha256(new Uint8Array(await r.arrayBuffer()));
    const want = await sha256(installer);
    return served === want
      ? []
      : [`Hune-setup.exe serves ${served}, expected ${want}`];
  } catch (e) {
    return [`Hune-setup.exe: ${(e as Error).message}`];
  }
}

/** A static server for a local bucket (dry run). Returns its base URL. */
export function serveDir(
  dir: string,
): { base: string; close: () => Promise<void> } {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const rel = decodeURIComponent(new URL(req.url).pathname).replace(
        /^\/+/,
        "",
      );
      if (rel.split("/").includes("..")) {
        return new Response("no", {
          status: 400,
        });
      }
      try {
        const file = path.join(dir, ...rel.split("/"));
        const data = Deno.readFileSync(file);
        return new Response(req.method === "HEAD" ? null : data, {
          headers: { "content-length": String(data.byteLength) },
        });
      } catch {
        return new Response("not found", { status: 404 });
      }
    },
  );
  return {
    base: `http://127.0.0.1:${server.addr.port}/`,
    close: () => server.shutdown(),
  };
}

function flag(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

if (import.meta.main && flag("--stable-installer")) {
  const base = flag("--base");
  if (!base) {
    console.error(
      "usage: release-verify.ts --base <url> --stable-installer <file>",
    );
    Deno.exit(2);
  }
  const problems = await verifyLatest(
    base,
    Deno.readFileSync(flag("--stable-installer")!),
  );
  for (const p of problems) console.log(`::error::${p}`);
  console.log(
    problems.length
      ? "[verify] the stable link lags"
      : "[verify] Hune-setup.exe is the release's installer: ok",
  );
  Deno.exit(problems.length ? 1 : 0);
}

if (import.meta.main) {
  const version = flag("--version");
  const serve = flag("--serve-dir");
  let base = flag("--base");
  if (!version || (!base && !serve)) {
    console.error(
      "usage: release-verify.ts (--base <url> | --serve-dir <dir> [--prefix p/]) --version <x.y.z> [--key <b64>] [--rollout <n>] [--wait <s>]",
    );
    Deno.exit(2);
  }
  const key = flag("--key") ??
    Deno.readTextFileSync(new URL("./release-public-key.txt", import.meta.url))
      .trim();
  const server = serve ? serveDir(serve) : null;
  if (server) base = new URL(flag("--prefix") ?? "", server.base).href;
  const rolloutText = flag("--rollout");
  const problems = await verifyRelease({
    base: base!,
    version,
    key,
    rollout: rolloutText === undefined || rolloutText === ""
      ? undefined
      : Number(rolloutText),
    wait: Number(flag("--wait") ?? 0),
  });
  await server?.close();
  for (const p of problems) console.log(`::error::${p}`);
  console.log(
    problems.length
      ? `[verify] ${problems.length} problem(s)`
      : `[verify] Hune ${version} is served as signed: ok`,
  );
  Deno.exit(problems.length ? 1 : 0);
}
