// SPDX-License-Identifier: MPL-2.0
//
// Media in Hune's colours: videocontrols.css (appended to the engine's sheet
// by apply.ts) styles the video controls, pages.css the picture-in-picture
// player and the PDF viewer, and the QA check
// `theme-media` (hune/qa-theme-media.ts) reads the played part of the bar
// in a capture.

import { assert, assertEquals } from "@std/assert";
import { applyVideoControls } from "./apply.ts";
import { countNear, onePagePdf, toneWav } from "./qa-theme-media.ts";

const read = (f: string) =>
  Deno.readTextFileSync(new URL(`./chrome/theme/${f}`, import.meta.url))
    .replace(/\r\n/g, "\n");
const css = read("pages.css");
const controlsCss = read("videocontrols.css");

/** The selectors of a sheet, one per rule. */
const selectors = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").split("{")
    .slice(0, -1)
    .map((t) => t.slice(t.lastIndexOf("}") + 1).trim())
    .filter((t) => t && !t.startsWith("@"));

Deno.test("media: no rule for the video controls can reach a page's own elements", () => {
  // A user sheet matches a page's markup: none of the controls' rules there.
  assert(!selectors(css).some((t) => t.includes("videocontrols")));
  const own = selectors(controlsCss);
  assertEquals(own.length, 10);
  for (const selector of own) {
    assert(
      selector.startsWith(":host(:is(video, audio)) .videocontrols "),
      selector,
    );
  }
});

Deno.test("media: apply appends the controls' colours to the engine's sheet, once", () => {
  const dir = Deno.makeTempDirSync();
  try {
    const file = `${dir}/contentaccessible/media/videocontrols.css`;
    Deno.mkdirSync(`${dir}/contentaccessible/media`, { recursive: true });
    Deno.writeTextFileSync(file, ".controlBar {}\n");
    applyVideoControls(dir);
    const once = Deno.readTextFileSync(file);
    applyVideoControls(dir);
    assertEquals(Deno.readTextFileSync(file), once);
    assert(once.startsWith(".controlBar {}\n"));
    assert(once.replace(/\r\n/g, "\n").endsWith(controlsCss));
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("media: pages.css covers the player and the PDF viewer", () => {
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

/** The body of the first `@media not (forced-colors: active)` from `at`. */
function guarded(text: string, at: number): string {
  const open = text.indexOf("@media not (forced-colors: active) {", at);
  assert(open !== -1, "no forced-colours guard");
  let depth = 0;
  for (let i = text.indexOf("{", open); i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) {
      return text.slice(text.indexOf("{", open) + 1, i);
    }
  }
  throw new Error("unclosed guard");
}

const MEDIA = css.slice(css.indexOf("/* Media: the picture-in-picture"));
const PLAYER_AT = MEDIA.indexOf("pictureinpicture/player.xhtml");
const PDF_AT = MEDIA.indexOf("/* The PDF viewer");
const VIDEO = guarded(controlsCss, 0);
const PLAYER = guarded(MEDIA, PLAYER_AT);

/** `selector {\n  property: value !important;` in a guarded block. */
function rule(block: string, selector: string, declaration: string): boolean {
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `${esc(selector)} \\{\\s*${esc(declaration)} !important;`,
  ).test(block);
}

Deno.test("media: every colour rule is inside its forced-colours guard", () => {
  assertEquals(
    selectors(VIDEO).length,
    selectors(controlsCss).length,
    "a controls rule outside the guard",
  );
  for (
    const part of [
      "--settings-panel-background-color",
      "#close, #unpip {",
      "#close:is(:hover, :focus-visible)",
      "::-moz-range-progress",
    ]
  ) assert(PLAYER.includes(part), `the player's ${part} is outside the guard`);
  const pdf = guarded(MEDIA, PDF_AT);
  assertEquals(
    selectors(pdf),
    selectors(MEDIA.slice(PDF_AT)),
    "a PDF viewer rule outside the guard",
  );
  assert(pdf.includes("--toolbar-bg-color"));
});

Deno.test("media: each colour sits on its selector and is still the token it stands for", () => {
  const tokens = Deno.readTextFileSync(
    new URL("./chrome/theme/tokens.css", import.meta.url),
  ).replace(/\r\n/g, "\n");
  const frame = Deno.readTextFileSync(
    new URL("./chrome/theme/frame.css", import.meta.url),
  ).replace(/\r\n/g, "\n");
  const [day, night] = tokens.split(':root[hune-theme="night"] {');
  for (
    const [block, token, value] of [
      [day, "--dusk", "#E0763A"],
      [day, "--sp-dusk", "#F3D2BC"],
      [day, "--bg", "#FBF6EE"],
      [night, "--surface", "#1A1720"],
      [night, "--text", "#F3EADF"],
      [night, "--dusk", "#A99BE6"],
    ] as const
  ) {
    assert(block.includes(`${token}: ${value};`), `${token} is not ${value}`);
  }
  // The night frame (18, 16, 22) is frame.css's --hune-frame at night.
  assert(frame.includes("--hune-frame: #121016;"), "the night frame moved");
  // The press tint is the pages' dusk link colour (the about: pages block).
  assert(
    css.includes("--link-color: light-dark(#C8632B,"),
    "the link dusk moved",
  );
  const v = ":host(:is(video, audio)) .videocontrols";
  for (
    const [selector, declaration] of [
      [`${v} .controlBar`, "background-color: rgba(18, 16, 22, .82)"],
      [`${v} .progressBar::-moz-progress-bar`, "background-color: #E0763A"],
      // The hover tint, a lighter dusk, has no token: pinned here.
      [
        `${v} :is(.scrubber, .volumeControl):hover::-moz-range-thumb`,
        "background-color: #F0A070",
      ],
      [
        `${v} :is(.scrubber, .volumeControl):active::-moz-range-thumb`,
        "background-color: #C8632B",
      ],
      [
        `${v} .textTrackList > .textTrackItem[aria-checked="true"]`,
        "color: #F3D2BC",
      ],
      [`${v} .clickToPlay`, "background-color: rgba(18, 16, 22, .85)"],
    ] as const
  ) assert(rule(VIDEO, selector, declaration), `${selector}: ${declaration}`);
  // At night the controls are violet.
  const dark = (block: string) =>
    block.slice(block.indexOf("@media (prefers-color-scheme: dark) {"));
  for (
    const [selector, declaration] of [
      [`${v} .progressBar::-moz-progress-bar`, "background-color: #A99BE6"],
      [
        `${v} :is(.scrubber, .volumeControl):hover::-moz-range-thumb`,
        "background-color: #BDB2EE",
      ],
      [
        `${v} :is(.scrubber, .volumeControl):active::-moz-range-thumb`,
        "background-color: #8F7FD4",
      ],
      [
        `${v} .textTrackList > .textTrackItem[aria-checked="true"]`,
        "color: #BDB2EE",
      ],
    ] as const
  ) {
    assert(rule(dark(VIDEO), selector, declaration), `night ${selector}`);
  }
  assert(
    rule(
      dark(PLAYER),
      'input[type="range"]::-moz-range-progress',
      "background-color: #A99BE6",
    ),
    "the player's night progress",
  );
  for (
    const [selector, declaration] of [
      [":root", "--settings-panel-background-color: #1A1720"],
      [
        "#close:is(:hover, :focus-visible), #unpip:is(:hover, :focus-visible)",
        "background-color: #FBF6EE",
      ],
      ['input[type="range"]::-moz-range-progress', "background-color: #E0763A"],
    ] as const
  ) assert(rule(PLAYER, selector, declaration), `${selector}: ${declaration}`);
  assert(PLAYER.includes("--settings-panel-text-color: #F3EADF !important;"));
  assert(
    PLAYER.includes("--scrubber-thumb-background-color: #FBF6EE !important;"),
  );
});
