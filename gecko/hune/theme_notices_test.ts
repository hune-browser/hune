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

// Measured on main (1.0.3): docked, but checkboxes, a 24 px field and
// Firefox's highlight colours.
const firefox: FindMeasure = {
  position: "static",
  bottom: 0,
  share: 1,
  checkboxShown: true,
  font: "Red Hat Display, system-ui, sans-serif",
  fieldHeight: 24,
  highlight: "#ef0fff",
  current: "#38d878",
  on: "rgba(0, 0, 0, 0)",
  onLabel: "rgb(43, 33, 24)",
};

const hune: FindMeasure = {
  position: "static",
  bottom: 0,
  share: 1,
  checkboxShown: false,
  font: "Red Hat Display, system-ui, sans-serif",
  fieldHeight: 30,
  highlight: "#F3D2BC",
  current: "#E0763A",
  on: "rgb(31, 26, 23)",
  onLabel: "rgb(251, 246, 238)",
};

Deno.test("notices: Firefox's bar is a fault, Hune's docked bar is not", () => {
  assertEquals(findFaults(firefox, "day").length, 5);
  assertEquals(findFaults(hune, "day"), []);
  // A card floating in the corner (the first version of this change) is not
  // what is wanted either.
  assertEquals(
    findFaults(
      { ...hune, position: "absolute", bottom: 16, share: 0.51 },
      "day",
    ).length,
    3,
  );
  // An option that is on in the light press tint, as in the first push.
  assertEquals(
    findFaults({ ...hune, on: "rgba(43, 33, 24, 0.11)" }, "day").length,
    1,
  );
});
