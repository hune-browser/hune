// SPDX-License-Identifier: MPL-2.0
//
// Hune's error pages (#432): where "Go back" leads, and which errors get the
// sentence and "Try again".

import { assert, assertEquals } from "@std/assert";
import {
  NO_WAY_ON,
  sentenceFor,
  wayBack,
} from "./chrome/modules/HuneErrorPagesCore.mjs";

Deno.test("Go back: the page before, else the opener, else a New Tab", () => {
  assertEquals(wayBack({ canGoBack: true, opener: true }), "back");
  assertEquals(wayBack({ canGoBack: false, opener: true }), "close");
  assertEquals(wayBack({ canGoBack: false, opener: undefined }), "newtab");
});

Deno.test("no certificate error is one Hune adds a way to", () => {
  for (const code of NO_WAY_ON) {
    assert(code.startsWith("SSL_ERROR_") && !code.includes("CERT"), code);
  }
});

Deno.test("the sentence exists in the twelve languages", () => {
  const langs = "en ar de es fr hi it ja ko pt ru zh".split(" ");
  const texts = new Set(langs.map(sentenceFor));
  assertEquals(texts.size, 12);
  assertEquals(sentenceFor("fr-FR"), sentenceFor("fr"));
  assertEquals(sentenceFor("sv-SE"), sentenceFor("en-US"));
});
