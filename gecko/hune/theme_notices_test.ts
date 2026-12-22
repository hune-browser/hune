// SPDX-License-Identifier: MPL-2.0
//
// Find in page wears Hune's design: notices.css is loaded, the highlight
// prefs are set, and the QA check `theme-notices` tells Firefox's bar from
// Hune's card (hune/qa-theme-notices.ts).

import { assert, assertEquals } from "@std/assert";
import { findFaults, type FindMeasure } from "./qa-theme-notices.ts";

const HUNE = new URL("./", import.meta.url);
const read = (f: string) => Deno.readTextFileSync(new URL(f, HUNE));

Deno.test("notices: hune.css loads notices.css; the matches are in dusk", () => {
  assert(read("chrome/theme/hune.css").includes('@import url("notices.css");'));
  assert(
    read("chrome/theme/notices.css").includes(".browserContainer > findbar {"),
  );
  const prefs = read("prefs/hune.js");
  assert(prefs.includes('pref("ui.textHighlightBackground", "#F3D2BC");'));
  assert(
    prefs.includes('pref("ui.textSelectAttentionBackground", "#E0763A");'),
  );
});

// Measured on main (1.0.3): a strip across the bottom of the page.
const firefox: FindMeasure = {
  position: "static",
  radius: "0px",
  right: 0,
  bottom: 0,
  share: 1,
  checkboxShown: true,
  font: "Red Hat Display, system-ui, sans-serif",
  highlight: "",
  current: "",
};

const hune: FindMeasure = {
  position: "absolute",
  radius: "16px",
  right: 16,
  bottom: 16,
  share: 0.51,
  checkboxShown: false,
  font: "Red Hat Display, system-ui, sans-serif",
  highlight: "#F3D2BC",
  current: "#E0763A",
};

Deno.test("notices: Firefox's bar is a fault, Hune's card is not", () => {
  assertEquals(findFaults(firefox).length, 7);
  assertEquals(findFaults(hune), []);
});
