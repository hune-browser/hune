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
    55,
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

Deno.test("icon-sheet.png exists", async () => {
  const st = await Deno.stat(
    path.join(ICONS, "..", "icon-sheet.png"),
  );
  assert(st.size > 1000);
});
