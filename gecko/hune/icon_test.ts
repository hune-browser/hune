// SPDX-License-Identifier: MPL-2.0
//
// The app icon keeps air around its mark (v0.9 P8, CA-80): at 16, 24, 32 and
// 48 px the mark is 56 to 62 % of the tile's width and leaves at least 8 %
// empty on each side. Measured on the rendered PNGs in hune/branding/icons
// (the pixels Windows shows), not on the SVG. The .ico must carry the same
// sizes.
//
//   deno test -A hune/icon_test.ts

import { assert } from "@std/assert";
import * as path from "@std/path";
import { decodePng } from "./visual-diff.ts";

const ICONS = path.join(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "branding",
  "icons",
);

for (
  const [set, dir, min] of [["app", ICONS, 90], [
    "private",
    path.join(ICONS, "private"),
    // The private tile is a lighter violet (RC6, D3): only the sand mark
    // and its blend are brighter.
    118,
  ]] as const
) {
  for (const size of [16, 24, 32, 48]) {
    Deno.test(`${set} icon ${size}px: mark is 56 to 62 % of the tile with air around`, async () => {
      const img = await decodePng(
        await Deno.readFile(path.join(dir, `icon${size}.png`)),
      );
      assert(img.width === size && img.height === size, "size");
      let minX = size, maxX = -1, minY = size, maxY = -1;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const a = img.data[i + 3];
          const lum = (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3;
          // The mark is sand (#F3EADF) on a night tile: bright and opaque.
          if (a > 128 && lum > min) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      }
      assert(maxX >= 0, "no mark found");
      const width = (maxX - minX + 1) / size;
      const left = minX / size;
      const right = (size - 1 - maxX) / size;
      const top = minY / size;
      const bottom = (size - 1 - maxY) / size;
      assert(
        width >= 0.56 && width <= 0.62,
        `mark width ${(width * 100).toFixed(1)} % of ${size}px`,
      );
      for (const [name, v] of Object.entries({ left, right, top, bottom })) {
        assert(v >= 0.08, `${name} margin ${(v * 100).toFixed(1)} %`);
      }
    });
  }
}

for (const ico of ["hune.ico", "private/private.ico"]) {
  Deno.test(`${ico} carries 16, 24, 32, 48, 256`, async () => {
    const b = await Deno.readFile(path.join(ICONS, ico));
    const count = b[4] | (b[5] << 8);
    const sizes = new Set<number>();
    for (let i = 0; i < count; i++) sizes.add(b[6 + i * 16] || 256);
    for (const s of [16, 24, 32, 48, 256]) assert(sizes.has(s), `no ${s}px`);
  });
}

/** Mean colour of a 2 px ring just inside the tile's rounded edge, at 48 px. */
async function tileColour(dir: string): Promise<[number, number, number]> {
  const img = await decodePng(
    await Deno.readFile(path.join(dir, "icon48.png")),
  );
  const sum = [0, 0, 0];
  let n = 0;
  for (
    const [x, y] of [[24, 3], [24, 4], [3, 24], [4, 24], [44, 24], [24, 44]]
  ) {
    const i = (y * 48 + x) * 4;
    if (img.data[i + 3] < 200) continue;
    for (let c = 0; c < 3; c++) sum[c] += img.data[i + c];
    n++;
  }
  return sum.map((v) => v / Math.max(1, n)) as [number, number, number];
}

Deno.test("D3 : the private icon is not the app icon, and reads on a dark taskbar", async () => {
  const app = await tileColour(ICONS);
  const priv = await tileColour(path.join(ICONS, "private"));
  const dist = Math.hypot(app[0] - priv[0], app[1] - priv[1], app[2] - priv[2]);
  assert(dist > 60, `tiles too alike: ${app} vs ${priv}`);
  // Windows' dark taskbar is about #202020: the tile must stand out of it.
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert(
    lum(priv) - 32 > 25,
    `private tile too dark on a dark taskbar: ${priv}`,
  );
  // Violet, the night's detail colour: blue above red above green.
  assert(priv[2] > priv[0] && priv[0] > priv[1], `not violet: ${priv}`);
});

Deno.test("D3 : the private tab shows Hune's private mark, the same drawing as the private icon", () => {
  const here = path.dirname(path.fromFileUrl(import.meta.url));
  const fav = Deno.readTextFileSync(
    path.join(here, "chrome", "pages", "favicon-private.svg"),
  ).replaceAll("\r\n", "\n");
  const small = Deno.readTextFileSync(
    path.join(here, "branding", "icon-private-small.svg"),
  ).replaceAll("\r\n", "\n");
  assert(fav === small, "favicon-private.svg is icon-private-small.svg");
  const css = Deno.readTextFileSync(
    path.join(here, "chrome", "theme", "private.css"),
  );
  assert(
    css.includes('[image*="privatebrowsing/favicon"] .tab-icon-image') &&
      css.includes('url("chrome://hune-pages/content/favicon-private.svg")'),
    "the private tab's icon is replaced",
  );
  // The first private tab gets its icon before the window sets
  // privatebrowsingmode: the rule must not wait for that attribute.
  assert(
    /\n\.tabbrowser-tab\[image\*="privatebrowsing\/favicon"\] \.tab-icon-image \{/
      .test(css.replaceAll("\r\n", "\n")),
    "the private tab's icon rule does not depend on the root attribute",
  );
});
