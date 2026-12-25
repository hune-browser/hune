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

const linked = {
  canGoBack: false,
  opener: true,
  frame: false,
  pinned: false,
  entries: 1,
  typed: false,
};

Deno.test("Go back closes only a linked tab with nothing to lose", () => {
  assertEquals(wayBack(linked), "close");
  for (
    const [name, change] of Object.entries({
      "a page before": { canGoBack: true },
      "no opener": { opener: false },
      "an error inside a frame": { frame: true },
      "a pinned tab": { pinned: true },
      "another entry in history": { entries: 2 },
      "typed text": { typed: true },
    })
  ) {
    assertEquals(wayBack({ ...linked, ...change }), "firefox", name);
  }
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
