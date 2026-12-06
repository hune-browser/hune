// SPDX-License-Identifier: MPL-2.0
//
// Browser chrome and popups (v0.9 plan, P5): what the stylesheets promise
// that no running window is needed to check. The behaviour itself is proved
// by hune/qa-chrome.ts on CI (urlbar-focus, popup-tint, caption-corner,
// private, zoom-pill, shortcuts, edge-distance).
//
//   deno test -A --unstable-sloppy-imports hune/chrome_popups_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { zoomLabel } from "../browser-features/chrome/common/hune-zoom/types.ts";

const root = path.fromFileUrl(new URL("../", import.meta.url));
const theme = (f: string) =>
  Deno.readTextFileSync(path.join(root, "hune/chrome/theme", f)).replaceAll(
    "\r\n",
    "\n",
  );

function assert(ok: boolean, what: string) {
  if (!ok) throw new Error(what);
}

Deno.test("zoom: a factor reads as a percentage", () => {
  assert(zoomLabel(1) === "100 %", "1");
  assert(zoomLabel(1.1) === "110 %", "1.1");
  assert(zoomLabel(0.3) === "30 %", "0.3");
});

Deno.test("CA-51: menus and panels read the space-washed popup surface", () => {
  const frame = theme("frame.css");
  assert(
    /\[hune-space-theme="on"\][^{]*\{[^}]*--hune-popup:\s*color-mix\(/.test(
      frame,
    ),
    "frame.css washes --hune-popup with the space colour",
  );
  const menus = theme("menus.css");
  for (
    const bad of menus.matchAll(
      /(background[^;]*|--panel-background:[^;]*)var\(--hune-panel\)/g,
    )
  ) {
    throw new Error(
      `menus.css paints a popup with the neutral panel: ${bad[0]}`,
    );
  }
});

Deno.test("CA-53: the private theme has no violet and no gradient", () => {
  const css = theme("private.css");
  assert(
    !/#(1B1530|120E1F|221B38|352B52|321c64|25003e)/i.test(css),
    "Firefox's violets",
  );
  assert(!/(linear|radial|conic)-gradient\(/i.test(css), "a gradient");
  assert(/private-mark\.svg/.test(css), "Hune's private mark");
  assert(
    theme("hune.css").includes('@import url("private.css")') &&
      theme("pages.css").includes('@import url("private.css")'),
    "private.css is loaded by the window and by the pages sheet",
  );
});

Deno.test("CA-50: the address field cannot grow on focus", () => {
  const css = theme("topbar.css");
  for (
    const v of [
      "--urlbar-input-growth-open-inline: 0px",
      "--urlbar-input-growth-open-block: 0px",
      "--urlbar-background-overhang-open: 0px",
    ]
  ) assert(css.includes(v), v);
  assert(/outline:\s*2px solid var\(--focus\)/.test(css), "a 2 px ring");
});

Deno.test("CA-52: nothing pads the window buttons away from the corner", () => {
  assert(
    /#nav-bar \{[^}]*padding-inline:\s*var\(--s-2\) 0 !important/.test(
      theme("frame.css"),
    ),
    "no end padding on the top bar",
  );
});
