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
    SWITCHES.filter((n) => n !== "hune.newtab.glow").sort(),
  );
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
