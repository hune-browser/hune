// SPDX-License-Identifier: MPL-2.0

// The new tab page's switches: each has a default on, a row in Settings and
// a box in the page's own panel, and the three desert pictures stay small.

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";

const here = (p: string) => path.fromFileUrl(new URL(p, import.meta.url));
const read = (p: string) => Deno.readTextFileSync(here(p));

const SWITCHES = [
  "hune.newtab.clock",
  "hune.newtab.frequent",
  "hune.newtab.tasks",
  "hune.newtab.glow",
];

Deno.test("new tab switches default to on, with a Settings row", () => {
  const prefs = read("./prefs/hune.js");
  const settings = read("./chrome/pages/settings.js");
  for (const name of SWITCHES) {
    assert(
      prefs.includes(`pref("${name}", true);`),
      `${name} default is not true`,
    );
    const at = settings.indexOf(`pref: "${name}",`);
    assert(at > 0, `no Settings row for ${name}`);
    const row = settings.slice(
      settings.lastIndexOf("{", at),
      settings.indexOf("}", at),
    );
    assert(
      /kind: "toggle"/.test(row) && /fallback: true/.test(row),
      `${name} row is not a toggle defaulting to true`,
    );
  }
});

Deno.test("the page's own panel and the Settings rows drive the same prefs", () => {
  const html = read("./chrome/pages/newtab.html");
  const inPanel = [...html.matchAll(/data-pref="(hune\.newtab\.[a-z.]+)"/g)]
    .map((m) => m[1])
    .filter((n) => n !== "hune.newtab.weather")
    .sort();
  assertEquals(
    inPanel,
    [...SWITCHES].sort(),
  );
});

Deno.test("the page is in its theme before it is styled, and nothing eases as it opens (#372)", () => {
  const html = read("./chrome/pages/newtab.html");
  const theme = html.indexOf("newtab-theme.js");
  assert(theme > 0 && theme < html.indexOf("newtab.css"));
  // Before the title too: the page stops at a script, and the tab would show
  // the English title until i18n.js translates it.
  assert(theme < html.indexOf("<title>"));
  const css = read("./chrome/pages/newtab.css").replaceAll("\r\n", "\n");
  const still =
    /:root:not\(\[hune-settled\]\) :is\(([^{]+)\) \{ transition: none; \}/
      .exec(css)?.[1].split(", ");
  assert(still, "no rule holds the transitions back");
  // Every part of the resting page that eases its colour is in that rule.
  const eases = [
    ...css.matchAll(
      /\n([^\n{}]+(?:,\n[^\n{}]+)*) \{[^}]*transition: background-color/g,
    ),
  ]
    .flatMap((m) => m[1].split(",\n"))
    .filter((s) => /^\.(search|sites|chip|tune)\b(?!-)/.test(s));
  assertEquals(still.sort(), eases.sort());
  assert(read("./chrome/pages/newtab.js").includes('"hune-settled"'));
});

Deno.test("the page offers no recently closed tabs and caps the links at five", () => {
  const html = read("./chrome/pages/newtab.html");
  const js = read("./chrome/pages/newtab.js");
  assert(!/recently closed|closed-chip|closed-block/i.test(html));
  assertEquals(/const MAX_LINKS = (\d+);/.exec(js)?.[1], "5");
  assert(js.includes("numItems: MAX_LINKS"));
});

Deno.test("the three desert pictures ship at 2560 px width, each under 400 KB", () => {
  for (const name of ["desert-day", "desert-night", "desert-night-glow"]) {
    const file = here(`./chrome/pages/backgrounds/${name}.webp`);
    const bytes = Deno.readFileSync(file);
    assertEquals(new TextDecoder().decode(bytes.slice(0, 4)), "RIFF");
    assert(bytes.length < 400_000, `${name}.webp is ${bytes.length} bytes`);
    // VP8 (lossy) header: 14-bit width at bytes 26-27 of the file.
    const view = new DataView(bytes.buffer);
    assertEquals(view.getUint16(26, true) & 0x3fff, 2560, `${name} width`);
  }
});
