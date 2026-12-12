// SPDX-License-Identifier: MPL-2.0
//
// The release's way to the update server, end to end without the network:
// a hand-made package (a few files, not a real build) gets its per-file
// set, a manifest signed with a throwaway key and SHA256SUMS, is copied by
// release-upload.ts into a local "bucket" under a self-test prefix, served
// on 127.0.0.1 and checked by release-verify.ts as the workflow's verify
// job checks dl.hunebrowser.app. Then each kind of damage is caught.

import { assert, assertEquals, assertThrows } from "@std/assert";
import { decodeBase64, encodeBase64 } from "@std/encoding/base64";
import * as path from "@std/path";
import {
  awsArgs,
  canDelete,
  copyTo,
  latestSteps,
  normalPrefix,
  plan,
} from "./release-upload.ts";
import { serveDir, verifyLatest, verifyRelease } from "./release-verify.ts";
import { describe, sign, stampSeq, writeFileSet } from "./release.ts";

const VERSION = "1.0.1";

async function keys() {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]) as CryptoKeyPair;
  return {
    priv: new Uint8Array(
      await crypto.subtle.exportKey("pkcs8", pair.privateKey),
    ),
    pub: encodeBase64(
      new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
    ),
  };
}

async function sha(file: string) {
  const d = await crypto.subtle.digest("SHA-256", Deno.readFileSync(file));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** A release as the build job leaves it: tree (updates) and assets. */
async function fakeRelease(rollout: number) {
  const dir = Deno.makeTempDirSync({ prefix: "hune-publish-" });
  const pkg = path.join(dir, "Hune");
  Deno.mkdirSync(path.join(pkg, "browser"), { recursive: true });
  Deno.writeTextFileSync(path.join(pkg, "hune.exe"), "MZ fake launcher");
  Deno.writeTextFileSync(
    path.join(pkg, "browser", "omni.ja"),
    "omni ".repeat(500),
  );
  Deno.writeTextFileSync(path.join(pkg, "same.txt"), "same");
  Deno.writeTextFileSync(path.join(pkg, "browser", "same.txt"), "same");
  const tree = path.join(dir, "hune-updates");
  const { index } = await writeFileSet(VERSION, pkg, tree);
  const assets = path.join(dir, "assets");
  Deno.mkdirSync(assets);
  const zip = path.join(assets, `Hune-${VERSION}-windows-x86_64-portable.zip`);
  const setup = path.join(assets, `Hune-${VERSION}-windows-x86_64-setup.exe`);
  Deno.writeTextFileSync(zip, "PK fake zip");
  Deno.writeTextFileSync(setup, "MZ fake setup");
  Deno.copyFileSync(zip, path.join(tree, path.basename(zip)));
  Deno.copyFileSync(index, path.join(assets, path.basename(index)));
  const sums = await Promise.all(
    [setup, zip, index].map(async (f) =>
      `${await sha(f)}  ${path.basename(f)}`
    ),
  );
  Deno.writeTextFileSync(
    path.join(assets, "SHA256SUMS"),
    sums.join("\n") + "\n",
  );
  const k = await keys();
  const body = stampSeq({
    product: "hune",
    version: VERSION,
    date: new Date().toISOString(),
    files: await Promise.all([zip, setup, index].map(describe)),
    rollout,
  });
  const signed = await sign(body, k.priv);
  Deno.writeTextFileSync(
    path.join(tree, "hune-release.json"),
    JSON.stringify(signed, null, 2),
  );
  return { dir, tree, assets, key: k.pub };
}

Deno.test("upload: order, prefix, cache headers; the manifest goes last", async () => {
  const r = await fakeRelease(100);
  try {
    const o = {
      tree: r.tree,
      version: VERSION,
      assets: r.assets,
      prefix: "ci-selftest/7",
    };
    const files = plan("files", o);
    assertEquals(files[0].key, "ci-selftest/7/updates/files/");
    assert(files.every((s) => s.key.startsWith("ci-selftest/7/")));
    assert(
      files.some((s) =>
        s.key === `ci-selftest/7/releases/${VERSION}/SHA256SUMS`
      ),
    );
    assert(!files.some((s) => s.key.endsWith("hune-release.json")));
    const manifest = plan("manifest", o);
    assertEquals(
      manifest.at(-1)!.key,
      "ci-selftest/7/updates/hune-release.json",
    );
    assertEquals(manifest.at(-1)!.cacheControl, "no-cache, max-age=0");
    const args = awsArgs(
      manifest.at(-1)!,
      "hune-dl",
      "https://x.r2.cloudflarestorage.com",
    );
    assertEquals(args.slice(0, 2), ["s3", "cp"]);
    assert(
      args.includes("s3://hune-dl/ci-selftest/7/updates/hune-release.json"),
    );
    assert(args.includes("application/json"));
    // The stable links: the installer and the zip, no-cache, as attachments.
    const stable = files.filter((s) =>
      /\/Hune-(setup\.exe|portable\.zip)$/.test(s.key)
    );
    assertEquals(
      stable.map((s) => s.key),
      ["ci-selftest/7/Hune-setup.exe", "ci-selftest/7/Hune-portable.zip"],
    );
    assert(stable.every((s) => s.cacheControl === "no-cache, max-age=0"));
    assert(stable[0].from.endsWith("-windows-x86_64-setup.exe"));
    const sargs = awsArgs(
      stable[0],
      "hune-dl",
      "https://x.r2.cloudflarestorage.com",
    );
    assert(sargs.includes("--content-disposition"));
    assert(sargs.includes('attachment; filename="Hune-setup.exe"'));
    // They come after the versioned installer, and phase latest is only them.
    assert(
      files.findIndex((s) => s.key === stable[0].key) >
        files.findIndex((s) => s.key.endsWith(`${VERSION}/SHA256SUMS`)),
    );
    assertEquals(
      plan("latest", { version: VERSION, assets: r.assets }).map((s) => s.key),
      ["Hune-setup.exe", "Hune-portable.zip"],
    );
    assertThrows(() => plan("latest", { version: VERSION }), Error, "--assets");
    assertThrows(() => latestSteps(r.tree), Error, "expected one");
    // No prefix: the real layout.
    assertEquals(
      plan("manifest", { ...o, prefix: "" }).at(-1)!.key,
      "updates/hune-release.json",
    );
  } finally {
    Deno.removeSync(r.dir, { recursive: true });
  }
});

Deno.test("upload: only a self-test folder can be deleted", () => {
  assert(canDelete("ci-selftest/123/"));
  assert(canDelete("/ci-selftest/123"));
  assert(!canDelete("ci-selftest/"));
  assert(!canDelete(""));
  assert(!canDelete("updates/"));
  assertThrows(() => canDelete("ci-selftest/../updates"), Error, "bad prefix");
  assertEquals(normalPrefix("a/b"), "a/b/");
});

Deno.test("verify: a release copied to a local bucket is served as signed; damage is caught", async () => {
  const r = await fakeRelease(10);
  const bucket = path.join(r.dir, "bucket");
  const server = serveDir(bucket);
  try {
    const o = {
      tree: r.tree,
      version: VERSION,
      assets: r.assets,
      prefix: "ci-selftest/7/",
    };
    for (const s of [...plan("files", o), ...plan("manifest", o)]) {
      copyTo(bucket, s);
    }
    const base = new URL("ci-selftest/7/", server.base).href;
    const quiet = () => {};
    const check = (extra: Partial<Parameters<typeof verifyRelease>[0]> = {}) =>
      verifyRelease({
        base,
        version: VERSION,
        key: r.key,
        rollout: 10,
        log: quiet,
        ...extra,
      });

    assertEquals(await check(), []);

    // Another key, another version, another rollout.
    const other = await keys();
    assert((await check({ key: other.pub }))[0].includes("signature INVALID"));
    assert(
      (await check({ version: "1.0.2" }))[0].includes(
        "serves 1.0.1, not 1.0.2",
      ),
    );
    assert(
      (await check({ rollout: 100 })).some((p) =>
        p.includes("rollout 10, expected 100")
      ),
    );

    // A per-file object missing, a zip changed after signing.
    const files = path.join(bucket, "ci-selftest", "7", "updates", "files");
    const one = [...Deno.readDirSync(files)][0].name;
    Deno.renameSync(path.join(files, one), path.join(r.dir, one));
    assert((await check()).some((p) => p.includes(`files/${one}`)));
    Deno.renameSync(path.join(r.dir, one), path.join(files, one));
    const zip = path.join(
      bucket,
      "ci-selftest",
      "7",
      "updates",
      `Hune-${VERSION}-windows-x86_64-portable.zip`,
    );
    Deno.writeTextFileSync(zip, "PK changed");
    assert((await check()).some((p) => p.includes("portable.zip")));
    assertEquals(decodeBase64(r.key).byteLength, 32);
    assertEquals(
      await verifyLatest(
        base,
        Deno.readFileSync(
          path.join(r.assets, `Hune-${VERSION}-windows-x86_64-setup.exe`),
        ),
      ),
      [],
    );

    // The stable installer link lags (an older installer there) or is gone.
    const setup = path.join(bucket, "ci-selftest", "7", "Hune-setup.exe");
    Deno.writeTextFileSync(setup, "MZ an older setup");
    assert((await check()).some((p) => p.includes("stable link lags")));
    const mine = Deno.readFileSync(
      path.join(r.assets, `Hune-${VERSION}-windows-x86_64-setup.exe`),
    );
    assert((await verifyLatest(base, mine)).length === 1);
    Deno.removeSync(setup);
    assert((await check()).some((p) => p.includes("Hune-setup.exe: ")));
  } finally {
    await server.close();
    Deno.removeSync(r.dir, { recursive: true });
  }
});
