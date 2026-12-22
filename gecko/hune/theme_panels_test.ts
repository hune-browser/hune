// SPDX-License-Identifier: MPL-2.0
//
// The inside of Firefox's panels wears Hune's design: panels.css is loaded,
// and the QA check `theme-panels` tells Firefox's look from Hune's
// (hune/qa-theme-panels.ts). The CSS test below only finds the rules in the
// file; what they draw is measured in the browser by theme-panels.

import { assert, assertEquals } from "@std/assert";
import {
  downloadRowFaults,
  themePanelFaults,
  type ThemePanelMeasure,
} from "./qa-theme-panels.ts";

const THEME = new URL("./chrome/theme/", import.meta.url);
const read = (f: string) => Deno.readTextFileSync(new URL(f, THEME));

Deno.test("panels: hune.css loads panels.css, which styles the requests and the fields", () => {
  assert(read("hune.css").includes('@import url("panels.css");'));
  const css = read("panels.css");
  assert(css.includes(":root[hune-theme] popupnotification {"));
  assert(css.includes("--button-background-color-primary: var(--hune-accent)"));
  assert(/panel :is\(input:not/.test(css));
});

// Measured on main (1.0.3): the request's text and buttons in Segoe UI,
// the bookmark's name field white.
const firefox: ThemePanelMeasure = {
  text: { font: "Segoe UI", size: "12px" },
  primary: {
    font: "Segoe UI",
    bg: "rgb(31, 26, 23)",
    radius: "8px",
    height: 32,
  },
  secondary: {
    font: "Segoe UI",
    bg: "rgba(207, 207, 216, 0.33)",
    radius: "8px",
  },
  field: {
    font: "Red Hat Display",
    bg: "rgb(255, 255, 255)",
    radius: "10px",
    height: 30,
  },
};

const hune: ThemePanelMeasure = {
  text: { font: "Red Hat Display, system-ui, sans-serif", size: "14px" },
  primary: {
    font: "Red Hat Display",
    bg: "rgb(31, 26, 23)",
    radius: "12px",
    height: 32,
  },
  secondary: {
    font: "Red Hat Display",
    bg: "rgba(43, 33, 24, 0.045)",
    radius: "12px",
  },
  field: {
    font: "Red Hat Display",
    bg: "rgba(255, 252, 247, 0.62)",
    radius: "12px",
    height: 32,
  },
};

Deno.test("panels: Firefox's look is a fault, Hune's is not", () => {
  assertEquals(themePanelFaults(firefox, "day").length, 9);
  assertEquals(themePanelFaults(hune, "day"), []);
  assertEquals(
    themePanelFaults({
      ...hune,
      primary: { ...hune.primary, bg: "rgb(243, 234, 223)" },
    }, "night"),
    [],
  );
  assertEquals(themePanelFaults(hune, "night").length, 1);
});

Deno.test("panels: a downloads row in Firefox's type and radius is a fault", () => {
  assertEquals(
    downloadRowFaults({
      radius: "10px",
      font: "Segoe UI",
      size: "12px",
      footerRadius: "4px",
    }).length,
    4,
  );
  assertEquals(
    downloadRowFaults({
      radius: "8px",
      font: "Red Hat Display",
      size: "13px",
      footerRadius: "8px",
    }),
    [],
  );
});
