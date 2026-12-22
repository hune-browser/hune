// SPDX-License-Identifier: MPL-2.0
//
// Media in Hune's colours: pages.css styles the video controls, the
// picture-in-picture player and the PDF viewer, and the QA check
// `theme-media` (hune/qa-theme-media.ts) reads the played part of the bar
// in a capture.

import { assert, assertEquals } from "@std/assert";
import { countNear, onePagePdf, toneWav } from "./qa-theme-media.ts";

const css = Deno.readTextFileSync(
  new URL("./chrome/theme/pages.css", import.meta.url),
);

Deno.test("media: pages.css covers the controls, the player and the PDF viewer", () => {
  assert(
    css.includes('.videocontrols[role="none"] .progressBar::-moz-progress-bar'),
  );
  assert(
    css.includes(
      'url("chrome://global/content/pictureinpicture/player.xhtml")',
    ),
  );
  assert(css.includes(":root[mozdisallowselectionprint] {"));
});

Deno.test("media: the fixtures are a WAV and a PDF", () => {
  const wav = new TextDecoder().decode(toneWav(1).slice(0, 12));
  assertEquals(wav.slice(0, 4) + wav.slice(8, 12), "RIFFWAVE");
  assert(new TextDecoder().decode(onePagePdf()).startsWith("%PDF-1.4"));
});

Deno.test("media: countNear counts the pixels close to a colour", () => {
  const data = new Uint8Array(4 * 4);
  data.set([
    224,
    118,
    58,
    255,
    0,
    182,
    240,
    255,
    230,
    120,
    60,
    255,
    0,
    0,
    0,
    255,
  ]);
  const img = { width: 4, height: 1, data };
  assertEquals(countNear(img, 0, 0, 4, [224, 118, 58]), 2);
  assertEquals(countNear(img, 0, 0, 4, [0, 182, 240]), 1);
});
