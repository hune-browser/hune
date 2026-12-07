// Hune default preferences: the space theme panel (T12, v0.9 P4).
//
// Appended after hune.js, in the order of PREF_FILES in hune/apply.ts
// (design/refonte/PLAN.md, T0). Same rules as hune.js: one pref per line,
// each with its reason.
//
// Each space's theme is kept in its look (hune.spaces.looks, written
// through hune-spaces/api.ts), not here.

// The global tint (Thomas, #57 "any colour, plus orientation"): one colour
// under every space's own, "" for none, "#RRGGBB" otherwise; its angle in
// degrees (0 = towards the top). Read by hune-space-theme/index.ts.
pref("hune.theme.tint", "");
pref("hune.theme.tint.angle", 180);
// Windows 11's backdrop behind the window (decision 2 of the v0.9 plan: a
// real see-through frame). The runtime then answers @media
// (-moz-windows-mica) and space-theme.css lets the desktop through a
// themed space's frame; Windows 10 ignores it. 1 = Mica: the wallpaper
// only, light on the GPU and calm (Thomas, 2026-12-07; 2 would be acrylic:
// the desktop and the windows behind, blurred).
pref("widget.windows.mica", true);
pref("widget.windows.mica.toplevel-backdrop", 1);
// No Mica under menus and panels: Hune paints them opaque on purpose
// (frame.css, "a popup is a window of its own"), so the backdrop Windows
// composes under each popup is never seen, only paid for; 0 also matches
// what the CI runner draws (no Mica there). 2 would follow the window.
pref("widget.windows.mica.popups", 0);
