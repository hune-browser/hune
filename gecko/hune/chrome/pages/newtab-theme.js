// SPDX-License-Identifier: MPL-2.0
//
// Hune new tab page: day or night on the root before anything is drawn.
// newtab.js runs at the end of the page and keeps it up to date; set only
// there, the page was styled for the day first, and by night its round
// buttons started white, as if pressed, and faded (#372).

"use strict";

{
  let mode = "system";
  try {
    mode = Services.prefs.getStringPref("hune.theme.mode", "system");
  } catch (_) { /* opened as a plain file: the system's theme */ }
  const night = mode === "night" ||
    (mode !== "day" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("hune-theme", night ? "night" : "day");
}
