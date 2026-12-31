// SPDX-License-Identifier: MPL-2.0
//
// The update card (docs/auto-update.md): its signed notes (manifest field
// `notes`, written by release.ts sign --notes from the tag message), what
// it says in each state and language (HuneUpdateCard.mjs, the very file
// Hune loads), and the strings of the settings row. The real flow, in the
// browser against a local update server, is the QA check `update-popup`
// (hune/qa-update.ts).
//
//   deno test -A hune/update_ui_test.ts

import { assert, assertEquals, assertThrows } from "@std/assert";
import { notesFromTag, sign } from "./release.ts";
import {
  notesFor,
  parseManifest,
  validNotes,
  verifyManifest,
} from "./chrome/modules/HuneUpdateCore.mjs";
import {
  cardModel,
  formatSize,
  TEXT,
  textFor,
} from "./chrome/modules/HuneUpdateCard.mjs";

const LANGS = [
  "en",
  "fr",
  "es",
  "de",
  "it",
  "pt",
  "ru",
  "zh",
  "ja",
  "ko",
  "hi",
  "ar",
];

function body(notes?: unknown) {
  return {
    product: "hune",
    version: "1.1.0",
    date: "2026-12-12T12:00:00.000Z",
    seq: 1_800_000_000_000,
    files: [{
      name: "Hune-1.1.0-windows-x86_64-portable.zip",
      size: 1234,
      sha256: "a".repeat(64),
    }],
    ...(notes === undefined ? {} : { notes }),
  };
}

Deno.test("notes: short plain lines per language, English required", () => {
  assert(validNotes({ en: ["Faster start"], fr: ["Démarrage plus rapide"] }));
  for (
    const bad of [
      null,
      [],
      {},
      { fr: ["Sans anglais"] },
      { en: [] },
      { en: ["a", "b", "c", "d", "e"] },
      { en: ["x".repeat(141)] },
      { en: ["<b>bold</b>"] },
      { en: ["line\nbreak"] },
      { en: [" padded"] },
      { en: [""] },
      { en: [42] },
      { EN: ["upper"] },
      { eng: ["three letters"] },
    ]
  ) {
    assert(!validNotes(bad), JSON.stringify(bad));
  }
  // In a manifest: optional, and refused when not understood.
  parseManifest(JSON.stringify({ ...body(), signature: "x" }));
  parseManifest(
    JSON.stringify({ ...body({ en: ["Faster start"] }), signature: "x" }),
  );
  assertThrows(
    () =>
      parseManifest(JSON.stringify({ ...body({ en: [1] }), signature: "x" })),
    Error,
    "notes",
  );
});

Deno.test("notes: the user's language, English otherwise", () => {
  const notes = { en: ["Faster start"], fr: ["Démarrage plus rapide"] };
  assertEquals(notesFor(notes, "fr"), ["Démarrage plus rapide"]);
  assertEquals(notesFor(notes, "fr-FR"), ["Démarrage plus rapide"]);
  assertEquals(notesFor(notes, "de"), ["Faster start"]);
  assertEquals(notesFor(undefined, "fr"), []);
});

Deno.test("notes from the tag message, signed with the rest", async () => {
  const message = [
    "Hune 1.1.0",
    "rollout: 10",
    "note: Folders keep their colour",
    "note.fr: Les dossiers gardent leur couleur",
    "Note: Faster start",
    "note.FR:   Démarrage plus rapide  ",
  ].join("\r\n");
  const notes = notesFromTag(message);
  assertEquals(notes, {
    en: ["Folders keep their colour", "Faster start"],
    fr: ["Les dossiers gardent leur couleur", "Démarrage plus rapide"],
  });
  assertEquals(notesFromTag("Hune 1.1.0\nrollout: 10\n"), undefined);
  assertThrows(() => notesFromTag("note.fr: Sans anglais"), Error, "English");
  assertThrows(() => notesFromTag(`note: ${"x".repeat(141)}`));
  assertThrows(() => notesFromTag("note:"), Error, "empty");

  // Signed by release.ts, verified by the browser's code: the notes are
  // part of the signed bytes (canonical, nested arrays included).
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  const pub = btoa(String.fromCharCode(
    ...new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  ));
  // deno-lint-ignore no-explicit-any
  const signed = await sign(body(notes) as any, pkcs8);
  const parsed = parseManifest(JSON.stringify(signed));
  assert(await verifyManifest(parsed.body, parsed.signature, pub));
  const tampered = {
    ...parsed.body,
    notes: { en: ["Something else"] },
  };
  assert(!(await verifyManifest(tampered, parsed.signature, pub)));
});

Deno.test("card: what it says in each state", () => {
  const base = { version: "1.1.0" };
  assertEquals(cardModel({ ...base, status: "idle" }, "en", true), null);
  assertEquals(cardModel({ ...base, status: "checking" }, "en", true), null);
  // A failure is told only when the card was on screen.
  assertEquals(cardModel({ ...base, status: "failed" }, "en", false), null);
  const failed = cardModel({ ...base, status: "failed" }, "en", true)!;
  assertEquals(failed.kind, "failed");
  assertEquals(failed.title, "Update stopped");
  assertEquals(failed.text, "Hune will try again the next time it starts.");
  assertEquals(failed.actions, [["later", "Close"], ["retry", "Try again"]]);

  // Downloading: no version yet means no card.
  assertEquals(
    cardModel({ status: "downloading", version: "" }, "en", false),
    null,
  );
  const comparing = cardModel(
    { ...base, status: "downloading", done: 0, total: 0 },
    "en",
    false,
  )!;
  assertEquals(comparing.title, "Downloading Hune 1.1.0");
  assertEquals(comparing.progress, { fraction: 0, text: "" });
  const half = cardModel(
    { ...base, status: "downloading", done: 6_200_000, total: 12_400_000 },
    "en",
    false,
  )!;
  assertEquals(half.progress!.fraction, 0.5);
  assertEquals(half.progress!.text, "6.2 MB of 12.4 MB");
  // The user has accepted: no "Later", only a close mark.
  assertEquals(half.actions, []);
  assertEquals(half.closeLabel, "Close");
  // Never past 100 %.
  assertEquals(
    cardModel(
      { ...base, status: "downloading", done: 20, total: 10 },
      "en",
      false,
    )!.progress!.fraction,
    1,
  );

  const ready = cardModel({ ...base, status: "ready" }, "en", true)!;
  assertEquals(ready.title, "Hune 1.1.0 is ready");
  assert(!("notes" in ready), "the card carries no release notes");
  assertEquals(ready.actions, [["later", "Later"], [
    "restart",
    "Restart to update",
  ]]);
  const offered = cardModel({ ...base, status: "offered" }, "en", true)!;
  assertEquals(offered.kind, "offered");
  assertEquals(offered.title, "Hune 1.1.0 is available");
  assertEquals(offered.progress, null, "nothing downloads before the yes");
  assertEquals(offered.actions, [["later", "Later"], [
    "accept",
    "Download and update",
  ]]);
  const security = cardModel(
    { ...base, status: "offered", security: true },
    "en",
    true,
  )!;
  assertEquals(security.kind, "security");
  assertEquals(security.title, "Security update for Hune 1.1.0");
  assertEquals(security.actions, offered.actions);
  const available = cardModel({ ...base, status: "available" }, "en", true)!;
  assertEquals(available.actions.map((a: string[]) => a[0]), [
    "later",
    "download",
  ]);
});

Deno.test("card: French, and sizes as people write them", () => {
  const ready = cardModel(
    { status: "ready", version: "1.1.0" },
    "fr-FR",
    true,
  )!;
  assertEquals(ready.title, "Hune 1.1.0 est prêt");
  assertEquals(ready.actions[1][1], "Redémarrer pour mettre à jour");
  const half = cardModel(
    {
      status: "downloading",
      version: "1.1.0",
      done: 820_000,
      total: 12_400_000,
    },
    "fr",
    false,
  )!;
  assert(
    /^820\s?ko sur 12,4\s?Mo$/.test(half.progress!.text),
    half.progress!.text,
  );
  assertEquals(formatSize(400, "en"), "1 kB");
  assertEquals(textFor("xx"), TEXT.en);
});

Deno.test("card: every language has every string, with its placeholders", () => {
  assertEquals(Object.keys(TEXT).sort(), [...LANGS].sort());
  const keys = Object.keys(TEXT.en).sort();
  for (const lang of LANGS) {
    const t = (TEXT as Record<string, Record<string, string>>)[lang];
    assertEquals(Object.keys(t).sort(), keys, lang);
    for (const k of keys) {
      assert(t[k].trim(), `${lang}.${k} empty`);
      for (const ph of ["{v}", "{done}", "{total}"]) {
        assertEquals(
          t[k].includes(ph),
          TEXT.en[k as keyof typeof TEXT.en].includes(ph),
          `${lang}.${k}: ${ph}`,
        );
      }
      assert(!/firefox|floorp|mozilla/i.test(t[k]), `${lang}.${k}`);
    }
  }
});

Deno.test("settings row: its new strings in every page language", async () => {
  for (const lang of LANGS.filter((l) => l !== "en")) {
    const text = await Deno.readTextFile(
      new URL(`./chrome/pages/locales/${lang}.js`, import.meta.url),
    );
    for (const key of ["Restart to update", "Download"]) {
      assert(text.includes(`  "${key}": "`), `${lang}: "${key}"`);
    }
  }
});

Deno.test("card: it never shows the release notes, in any state or language (#255)", () => {
  const notes = { en: ["Manifest line EN"], fr: ["Ligne du manifeste FR"] };
  for (const locale of ["en", "fr", "de"]) {
    for (const status of ["available", "offered", "downloading", "ready"]) {
      const m = cardModel(
        { version: "1.1.0", status, total: 10, done: 5, ...{ notes } },
        locale,
        true,
      )!;
      assertEquals(Object.keys(m).sort(), [
        "actions",
        "closeLabel",
        "kind",
        "progress",
        "text",
        "title",
      ]);
      assert(!JSON.stringify(m).includes("Manifest line"));
      assert(!JSON.stringify(m).includes("Ligne du manifeste"));
    }
  }
});
