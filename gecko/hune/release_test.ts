// SPDX-License-Identifier: MPL-2.0
// deno test hune/release_test.ts
import { RELEASE_NOTES } from "./chrome/modules/HuneReleaseNotes.mjs";
import { assert, assertEquals, assertThrows } from "@std/assert";
import { encodeBase64 } from "@std/encoding/base64";
import { fromFileUrl } from "@std/path";
import VERSION from "./version.json" with { type: "json" };
import {
  compareVersions,
  MANIFEST_MAX_BYTES,
  parseManifest,
  validChanges,
} from "./chrome/modules/HuneUpdateCore.mjs";
import {
  canonical,
  initialRollout,
  manifestText,
  type ReleaseBody,
  releaseLinks,
  releaseNotesFromTag,
  sign,
  type SignedRelease,
  stampSeq,
  verify,
  withRollout,
} from "./release.ts";

const body: ReleaseBody = {
  product: "hune",
  version: "0.1.0-gecko.1",
  date: "2026-12-02T23:00:00.000Z",
  files: [{ name: "Hune.zip", size: 3, sha256: "a".repeat(64) }],
};

async function pair() {
  const p = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]) as CryptoKeyPair;
  return {
    priv: new Uint8Array(await crypto.subtle.exportKey("pkcs8", p.privateKey)),
    pub: new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey)),
  };
}

Deno.test("canonical form ignores key order", () => {
  const shuffled = {
    files: body.files,
    version: body.version,
    date: body.date,
    product: "hune",
  } as ReleaseBody;
  assertEquals(canonical(shuffled), canonical(body));
});

Deno.test("signed manifest verifies", async () => {
  const k = await pair();
  assert(await verify(await sign(body, k.priv), k.pub));
});

Deno.test("tampered manifest fails", async () => {
  const k = await pair();
  const signed = await sign(body, k.priv);
  signed.files[0].sha256 = "cd";
  assert(!(await verify(signed, k.pub)));
});

Deno.test("another key fails", async () => {
  const a = await pair();
  const b = await pair();
  assert(!(await verify(await sign(body, a.priv), b.pub)));
});

Deno.test("initial rollout: patches at once, minors and majors at 10 %", () => {
  assertEquals(initialRollout("1.0.1"), 100);
  assertEquals(initialRollout("1.2.13"), 100);
  assertEquals(initialRollout("1.1.0"), 10);
  assertEquals(initialRollout("2.0.0"), 10);
  assertEquals(initialRollout("1.1.0-beta.2"), 100);
  assertEquals(initialRollout("0.1.0-gecko.3"), 100);
});

Deno.test("initial rollout: a rollout line in the tag message wins", () => {
  assertEquals(initialRollout("1.1.0", "Hune 1.1.0\n\nrollout: 100\n"), 100);
  assertEquals(initialRollout("1.0.2", "Rollout: 25"), 25);
  assertEquals(initialRollout("1.0.2", "rollout: 0"), 0);
  assertEquals(initialRollout("1.1.0", "a rollout: 50 in a sentence"), 10);
  assertThrows(() => initialRollout("1.0.2", "rollout: 101"));
  assertThrows(() => initialRollout("v1.0.2"));
});

Deno.test("a new rollout share is signed again and the old one no longer verifies", async () => {
  const k = await pair();
  const signed = await sign({ ...body, rollout: 10 }, k.priv);
  const raised = withRollout(signed, 50);
  assertEquals(raised.rollout, 50);
  assertEquals("signature" in raised, false);
  assertEquals(raised.files, body.files);
  assertEquals(
    await verify({ ...raised, signature: signed.signature }, k.pub),
    false,
  );
  assert(await verify(await sign(raised, k.priv), k.pub));
  for (const bad of [-1, 101, 12.5, NaN]) {
    assertThrows(() => withRollout(signed, bad));
  }
});

Deno.test("initial rollout: a security release starts at 100", () => {
  const why = ["security commit: security: fix"];
  assertEquals(initialRollout("1.1.0", "", why), 100);
  assertEquals(initialRollout("2.0.0", "Hune 2.0.0", why), 100);
  assertEquals(initialRollout("1.1.0", "rollout: 100", why), 100);
  // A lower share asked for a security release is a mistake, said plainly.
  assertThrows(
    () => initialRollout("1.1.0", "rollout: 10", why),
    Error,
    "security release starts at 100",
  );
  assertThrows(() => initialRollout("1.0.2", "rollout: 0", why));
  assertThrows(() => initialRollout("1.0.2", "rollout: 101", why));
});

Deno.test("seq: every signature orders after the previous one", () => {
  assertEquals(stampSeq(body, 1000).seq, 1000);
  assertEquals(stampSeq({ ...body, seq: 999 }, 1000).seq, 1000);
  // Signed again within the same millisecond, or with a clock behind.
  assertEquals(stampSeq({ ...body, seq: 1000 }, 1000).seq, 1001);
  assertEquals(stampSeq({ ...body, seq: 5000 }, 1000).seq, 5001);
});

async function cli(args: string[], key?: string) {
  const out = await new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      "-A",
      fromFileUrl(new URL("./release.ts", import.meta.url)),
      ...args,
    ],
    env: key ? { HUNE_RELEASE_KEY: key } : {},
    stdout: "piped",
    stderr: "piped",
  }).output();
  return {
    code: out.code,
    stdout: new TextDecoder().decode(out.stdout),
    stderr: new TextDecoder().decode(out.stderr),
  };
}

Deno.test("release.ts sign stamps seq; signed again, it is higher", async () => {
  const k = await pair();
  const dir = await Deno.makeTempDir({ prefix: "hune-release-test-" });
  try {
    const bodyFile = `${dir}/body.json`;
    // A fresh copy: "tampered manifest fails" changes body.files in place.
    await Deno.writeTextFile(
      bodyFile,
      JSON.stringify({
        ...body,
        files: [{ ...body.files[0], sha256: "a".repeat(64) }],
      }),
    );
    const before = Date.now();
    const first = await cli(["sign", bodyFile], encodeBase64(k.priv));
    assertEquals(first.code, 0, first.stderr);
    const signed = JSON.parse(first.stdout) as SignedRelease;
    assert(signed.seq! >= before && signed.seq! <= Date.now());
    assert(await verify(signed, k.pub));
    // What the browser reads (HuneUpdateCore.mjs) accepts it.
    assertEquals(parseManifest(first.stdout).body.seq, signed.seq);
    // The rollout workflow: new share, signed again, seq higher.
    const releaseFile = `${dir}/hune-release.json`;
    await Deno.writeTextFile(releaseFile, first.stdout);
    const raised = await cli(["rollout", releaseFile, "50"]);
    assertEquals(raised.code, 0, raised.stderr);
    await Deno.writeTextFile(bodyFile, raised.stdout);
    const again = await cli(["sign", bodyFile], encodeBase64(k.priv));
    const resigned = JSON.parse(again.stdout) as SignedRelease;
    assert(resigned.seq! > signed.seq!);
    assertEquals(resigned.rollout, 50);
    assert(await verify(resigned, k.pub));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

const TAG = [
  "Hune 1.0.2",
  "",
  "rollout: 100",
  "note: fixed: A tab in a folder closes (#217)",
  "note: security: A signed fix",
  "note: added: A new page (#186)",
  "note: changed: Import is clearer (#170)",
  "note: fixed: Another fix",
  "note: removed: An old switch",
  "note.fr: added: Une page (#186)",
].join("\n");

Deno.test("release.ts: typed note lines become changes, and the card's notes stay plain", () => {
  const links = releaseLinks("hune-browser/hune", "1.0.2", "v1.0.1", "99");
  assertEquals(links, {
    release: "https://github.com/hune-browser/hune/releases/tag/v1.0.2",
    run: "https://github.com/hune-browser/hune/actions/runs/99",
    compare: "https://github.com/hune-browser/hune/compare/v1.0.1...v1.0.2",
  });
  assertEquals(releaseLinks("a/b", "1.0.2", "-"), {
    release: "https://github.com/a/b/releases/tag/v1.0.2",
  });
  const { notes, changes } = releaseNotesFromTag(TAG, links);
  assertEquals(changes!.lines!.en[0], {
    type: "fixed",
    text: "A tab in a folder closes",
    issue: 217,
  });
  assertEquals(changes!.lines!.en[1], {
    type: "security",
    text: "A signed fix",
  });
  assertEquals(changes!.links, links);
  // Hune 1.0.1 refuses notes that are not at most 4 plain lines.
  assertEquals(notes!.en, [
    "A signed fix",
    "A new page",
    "Import is clearer",
    "A tab in a folder closes",
  ]);
  assertEquals(notes!.fr, ["Une page"]);
  assert(validChanges(changes));
});

Deno.test("release.ts: plain note lines stay as they were; links alone are a change", () => {
  const plain = releaseNotesFromTag("note: Firefox 162 security fixes");
  assertEquals(plain, { notes: { en: ["Firefox 162 security fixes"] } });
  const links = releaseLinks("hune-browser/hune", "1.0.2", "v1.0.1");
  assertEquals(releaseNotesFromTag("Hune 1.0.2\n", links), {
    changes: { links },
  });
  assertEquals(releaseNotesFromTag(""), {});
  assertThrows(
    () => releaseNotesFromTag("note.fr: fixed: Sans anglais (#1)"),
    Error,
    "English",
  );
  assertThrows(() => releaseNotesFromTag(`note: fixed: ${"x".repeat(401)}`));
  assertThrows(() => releaseNotesFromTag("note: fixed:"), Error);
});

Deno.test("manifest changes: only lines and github links of the right shape are read", () => {
  const ok = {
    links: {
      release: "https://github.com/hune-browser/hune/releases/tag/v1.0.2",
    },
    lines: { en: [{ type: "fixed", text: "A fix", issue: 3 }] },
  };
  assert(validChanges(ok));
  for (
    const bad of [
      {},
      [],
      { other: 1 },
      { links: { release: "https://evil.example/releases/tag/v1.0.2" } },
      { links: { run: "https://github.com/a/b/actions/runs/x" } },
      { links: { site: "https://github.com/a/b" } },
      { lines: { fr: [{ type: "fixed", text: "x" }] } },
      { lines: { en: [] } },
      { lines: { en: [{ type: "huge", text: "x" }] } },
      { lines: { en: [{ type: "fixed", text: "<b>x</b>" }] } },
      { lines: { en: [{ type: "fixed", text: "x", issue: 0 }] } },
      { lines: { en: [{ type: "fixed", text: "x", extra: 1 }] } },
      { lines: { en: ["plain"] } },
    ]
  ) assert(!validChanges(bad), JSON.stringify(bad));
});

Deno.test("release.ts sign adds the notes and the three links to the signed body", async () => {
  const k = await pair();
  const dir = await Deno.makeTempDir({ prefix: "hune-release-test-" });
  try {
    await Deno.writeTextFile(
      `${dir}/body.json`,
      JSON.stringify({
        ...body,
        version: "0.0.1",
        files: [{ name: "Hune.zip", size: 3, sha256: "a".repeat(64) }],
      }),
    );
    await Deno.writeTextFile(`${dir}/tag.txt`, TAG);
    const out = await cli(
      [
        "sign",
        `${dir}/body.json`,
        "--notes",
        `${dir}/tag.txt`,
        "--previous",
        "v1.0.1",
        "--run",
        "99",
        "--repo",
        "hune-browser/hune",
      ],
      encodeBase64(k.priv),
    );
    assertEquals(out.code, 0, out.stderr);
    const signed = JSON.parse(out.stdout) as SignedRelease;
    assert(await verify(signed, k.pub));
    const { body: read } = parseManifest(out.stdout);
    assertEquals(
      read.changes!.links!.run,
      "https://github.com/hune-browser/hune/actions/runs/99",
    );
    assertEquals(read.notes!.en.length, 4);
    // Changing a signed link breaks the signature.
    signed.changes!.links!.run =
      "https://github.com/hune-browser/hune/actions/runs/1";
    assert(!(await verify(signed, k.pub)));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("release.ts: a detailed line keeps its text on the page and only its first sentence on the card", () => {
  const { notes, changes } = releaseNotesFromTag(
    "note: added: First sentence. And what changed, in full. (#7)",
  );
  assertEquals(notes!.en, ["First sentence"]);
  assertEquals(changes!.lines!.en, [{
    type: "added",
    text: "First sentence. And what changed, in full.",
    issue: 7,
  }]);
});

Deno.test("release.ts sign refuses English-only notes for a build whose notes have more languages", async () => {
  const k = await pair();
  const dir = await Deno.makeTempDir({ prefix: "hune-release-test-" });
  try {
    await Deno.writeTextFile(
      `${dir}/body.json`,
      JSON.stringify({
        ...body,
        version: RELEASE_NOTES.version,
        files: [{ name: "Hune.zip", size: 3, sha256: "a".repeat(64) }],
      }),
    );
    await Deno.writeTextFile(`${dir}/tag.txt`, TAG);
    const out = await cli(
      ["sign", `${dir}/body.json`, "--notes", `${dir}/tag.txt`],
      encodeBase64(k.priv),
    );
    assertEquals(out.code, 1);
    assert(out.stderr.includes("has no notes in"), out.stderr);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("release.ts sign without --notes keeps the languages already in the body (rollout re-sign)", async () => {
  const k = await pair();
  const dir = await Deno.makeTempDir({ prefix: "hune-release-test-" });
  try {
    const lines: Record<string, unknown[]> = {};
    for (const lang of Object.keys(RELEASE_NOTES.changes?.lines ?? {})) {
      lines[lang] = [{ type: "fixed", text: "A fix" }];
    }
    assert(Object.keys(lines).length > 1);
    await Deno.writeTextFile(
      `${dir}/body.json`,
      JSON.stringify({
        ...body,
        version: RELEASE_NOTES.version,
        changes: { lines },
        files: [{ name: "Hune.zip", size: 3, sha256: "a".repeat(64) }],
      }),
    );
    const out = await cli(["sign", `${dir}/body.json`], encodeBase64(k.priv));
    assertEquals(out.code, 0, out.stderr);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

/** The tag message of a big release: `n` typed lines in 12 languages. */
function bigTag(n: number): string {
  const text = "Опубликовано: ".padEnd(90, "много слов ");
  return ["", ".fr", ".de", ".es", ".it", ".pt", ".ru", ".ja", ".ko", ".zh"]
    .concat(".ar", ".hi")
    .flatMap((l) =>
      Array.from({ length: n }, (_, i) => `note${l}: fixed: ${text}. (#${i})`)
    ).join("\n").replaceAll("(#0)", "(#99)");
}

async function signTag(tag: string) {
  const k = await pair();
  const dir = await Deno.makeTempDir({ prefix: "hune-release-test-" });
  try {
    await Deno.writeTextFile(
      `${dir}/body.json`,
      JSON.stringify({
        ...body,
        version: "0.0.1",
        files: [{ name: "Hune.zip", size: 3, sha256: "a".repeat(64) }],
      }),
    );
    await Deno.writeTextFile(`${dir}/tag.txt`, tag);
    return await cli(
      ["sign", `${dir}/body.json`, "--notes", `${dir}/tag.txt`],
      encodeBase64(k.priv),
    );
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
}

const size = (text: string) => new TextEncoder().encode(text).length;

Deno.test("release.ts sign: the published manifest fits in what every Hune reads (64 KiB)", async () => {
  const out = await signTag(bigTag(20));
  assertEquals(out.code, 0, out.stderr);
  // Indented, it would be past the limit: an installed Hune stops reading
  // there, says "manifest is too large" and never updates.
  assert(
    size(JSON.stringify(JSON.parse(out.stdout), null, 2)) > MANIFEST_MAX_BYTES,
  );
  assert(
    size(out.stdout) <= MANIFEST_MAX_BYTES,
    `${size(out.stdout)} bytes, ${MANIFEST_MAX_BYTES} at most`,
  );
  parseManifest(out.stdout);
});

Deno.test("release.ts sign refuses a manifest no installed Hune would read", async () => {
  const out = await signTag(bigTag(30));
  assertEquals(out.code, 1, out.stderr);
  assertEquals(out.stdout, "");
  assert(/shorten the notes/.test(out.stderr), out.stderr);
});

Deno.test("release.ts: the notes file of the next release makes a manifest that fits", async () => {
  const docs = fromFileUrl(new URL("../docs/", import.meta.url));
  for (const e of Deno.readDirSync(docs)) {
    const version = /^notes-(\d+\.\d+\.\d+)\.md$/.exec(e.name)?.[1];
    // The releases already published are what they are.
    if (!version || compareVersions(version, VERSION.version) < 0) continue;
    const { notes, changes } = releaseNotesFromTag(
      Deno.readTextFileSync(`${docs}/${e.name}`),
      releaseLinks("hune-browser/hune", version, "v1.0.0", "9".repeat(12)),
    );
    const file = (kind: string) => ({
      name: `Hune-${version}-windows-x86_64-${kind}`,
      size: 999_999_999,
      sha256: "a".repeat(64),
    });
    manifestText(
      await sign({
        ...body,
        version,
        files: [file("portable.zip"), file("setup.exe"), file("files.json.gz")],
        rollout: 100,
        seq: Date.now(),
        notes,
        changes,
      }, (await pair()).priv),
    );
  }
});
