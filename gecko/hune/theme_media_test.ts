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

Deno.test("media: the colours written in pages.css are still tokens.css's", () => {
  const tokens = Deno.readTextFileSync(
    new URL("./chrome/theme/tokens.css", import.meta.url),
  );
  const [day, night] = tokens.split(':root[hune-theme="night"] {');
  const media = css.slice(css.indexOf("/* Media: a page's video"));
  for (
    const [block, token, value] of [
      [day, "--dusk", "#E0763A"],
      [day, "--sp-dusk", "#F3D2BC"],
      [day, "--bg", "#FBF6EE"],
      [night, "--surface", "#1A1720"],
      [night, "--text", "#F3EADF"],
    ] as const
  ) {
    assert(block.includes(`${token}: ${value};`), `${token} is not ${value}`);
    assert(media.includes(value), `${value} is not in the media rules`);
  }
});

Deno.test("media: the controls and the player keep the system colours in forced colours", () => {
  const media = css.slice(css.indexOf("/* Media: a page's video"));
  const controls = media.indexOf('.videocontrols[role="none"] .controlBar');
  assert(
    media.lastIndexOf("@media not (forced-colors: active) {", controls) !==
      -1,
  );
  const player = media.slice(
    media.indexOf("pictureinpicture/player.xhtml"),
    media.indexOf("/* The PDF viewer"),
  );
  assert(
    player.indexOf("@media not (forced-colors: active) {") <
      player.indexOf("#close, #unpip {"),
  );
});
