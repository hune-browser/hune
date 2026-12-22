// SPDX-License-Identifier: MPL-2.0
//
// The dialogs Firefox draws in the window wear Hune's design: the theme
// files that do it are loaded, and the QA check `theme-dialogs` tells
// Firefox's look from Hune's (hune/qa-theme-dialogs.ts).

import { assert, assertEquals } from "@std/assert";
import { dialogFaults, type DialogMeasure } from "./qa-theme-dialogs.ts";

const THEME = new URL("./chrome/theme/", import.meta.url);
const read = (f: string) => Deno.readTextFileSync(new URL(f, THEME));

Deno.test("dialogs: hune.css loads dialogs.css, which styles the box and the veil", () => {
  assert(read("hune.css").includes('@import url("dialogs.css");'));
  const css = read("dialogs.css");
  assert(/\.dialogBox:not\(\.spotlightBox\)[^}]*--r-card/.test(css));
  assert(/\.dialogOverlay\[topmost="true"\]/.test(css));
});

Deno.test("dialogs: pages.css styles the inside of each dialog", () => {
  const css = read("pages.css");
  for (
    const url of [
      'url("chrome://global/content/commonDialog.xhtml")',
      'url("chrome://browser/content/sanitize_v2.xhtml")',
      'url-prefix("chrome://global/content/print.html")',
    ]
  ) assert(css.includes(url), url);
  assert(css.includes("button[dlgtype]"), "the dialog's own buttons");
});

const firefox: DialogMeasure = {
  uri: "chrome://global/content/commonDialog.xhtml",
  boxRadius: "10px",
  boxBg: "rgb(251, 246, 238)",
  overlayBg: "oklch(0 0 0 / 0.5)",
  font: "Segoe UI",
  primaryBg: "oklch(0.55 0.24 260)",
  primaryFont: "Segoe UI",
  primaryRadius: "8px",
  primaryHeight: 32,
  field: { radius: "8px", height: 32, font: "Segoe UI" },
};

const hune: DialogMeasure = {
  uri: "chrome://global/content/commonDialog.xhtml",
  boxRadius: "24px",
  boxBg: "rgb(255, 250, 243)",
  overlayBg: "rgba(241, 228, 209, 0.62)",
  font: "Red Hat Display, system-ui, sans-serif",
  primaryBg: "rgb(31, 26, 23)",
  primaryFont: "Red Hat Display, system-ui, sans-serif",
  primaryRadius: "12px",
  primaryHeight: 32,
  field: {
    radius: "12px",
    height: 32,
    font: "Red Hat Display, system-ui, sans-serif",
  },
};

Deno.test("dialogs: Firefox's look is a fault, Hune's is not", () => {
  const faults = dialogFaults(firefox, "day", true);
  assertEquals(faults.length, 9);
  assertEquals(dialogFaults(hune, "day", true), []);
  assertEquals(
    dialogFaults({ ...hune, overlayBg: firefox.overlayBg }, "day", false),
    [],
  );
  assertEquals(
    dialogFaults(
      { ...hune, boxBg: "rgb(26, 23, 32)", primaryBg: "rgb(243, 234, 223)" },
      "night",
      true,
    ),
    [],
  );
  assertEquals(dialogFaults(hune, "night", true).length, 2);
});
