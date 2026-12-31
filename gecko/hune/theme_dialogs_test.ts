// SPDX-License-Identifier: MPL-2.0
//
// The dialogs Firefox draws in the window wear Hune's design: the theme
// files that do it are loaded, and the QA check `theme-dialogs` tells
// Firefox's look from Hune's (hune/qa-theme-dialogs.ts).

import { assert, assertEquals } from "@std/assert";
import {
  colourOf,
  dialogFaults,
  type DialogMeasure,
} from "./qa-theme-dialogs.ts";
import { securityFaults, type SecurityMeasure } from "./qa-theme-security.ts";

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
      {
        ...hune,
        boxBg: "rgb(26, 23, 32)",
        primaryBg: "rgb(243, 234, 223)",
        overlayBg: "rgba(18, 16, 22, 0.62)",
      },
      "night",
      true,
    ),
    [],
  );
  // Card, main button and veil are the day's.
  assertEquals(dialogFaults(hune, "night", true).length, 3);
  // A grey veil at the right opacity is still not the window's colour.
  assertEquals(
    dialogFaults({ ...hune, overlayBg: "rgba(0, 0, 0, 0.62)" }, "day", true)
      .length,
    1,
  );
});

Deno.test("dialogs: the veil is read in both forms the browser computes", () => {
  // As measured headless on 2026-12-22: the relative colour of dialogs.css.
  assertEquals(colourOf("color(srgb 0.945098 0.894118 0.819608 / 0.62)"), [
    241,
    228,
    209,
    0.62,
  ]);
  assertEquals(colourOf("rgba(18, 16, 22, 0.62)"), [18, 16, 22, 0.62]);
  assertEquals(colourOf("rgb(18, 16, 22)"), [18, 16, 22, 1]);
  assertEquals(colourOf("oklch(0 0 0 / 0.5)"), null);
  assertEquals(
    dialogFaults(
      {
        ...hune,
        overlayBg: "color(srgb 0.945098 0.894118 0.819608 / 0.62)",
      },
      "day",
      true,
    ),
    [],
  );
});

Deno.test("dialogs: the certificate windows and the password question", () => {
  const css = read("pages.css");
  assert(css.includes('url-prefix("chrome://pippki/content/")'));
  assert(css.includes("treechildren::-moz-tree-row(selected)"));
  const look: SecurityMeasure = {
    surface: "rgb(255, 250, 243)",
    font: "Red Hat Display, system-ui, sans-serif",
    primary: {
      bg: "rgb(31, 26, 23)",
      radius: "12px",
      height: 32,
      font: "Red Hat Display, system-ui, sans-serif",
    },
    buttons: ["12px"],
    lists: ["12px"],
  };
  assertEquals(securityFaults(look, "day"), []);
  // Card and main button are the day's.
  assertEquals(securityFaults(look, "night").length, 2);
  assertEquals(
    securityFaults({
      surface: "rgb(255, 255, 255)",
      font: "Segoe UI",
      buttons: ["4px"],
      lists: ["0px"],
    }, "day").length,
    4,
  );
});

Deno.test("dialogs: room around the content, and a card that is not cut", () => {
  const look: SecurityMeasure = {
    surface: "rgb(255, 250, 243)",
    font: "Red Hat Display",
    buttons: [],
    lists: [],
    padding: 20,
    cut: false,
  };
  assertEquals(securityFaults(look, "day"), []);
  assertEquals(
    securityFaults({ ...look, padding: 0, cut: true }, "day").length,
    2,
  );
});
