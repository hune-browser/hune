// Hune default preferences: the top bar and the address bar (T1).
//
// Appended after hune.js, in the order of PREF_FILES in hune/apply.ts
// (design/refonte/PLAN.md, T0). Same rules as hune.js: one pref per line,
// each with its reason.

// The top bar with the address in the sidebar: "normal" (44 px), "reduced"
// (32 px) or "hidden" (its buttons go to the head of the sidebar). Layout
// menu and Settings > Appearance; no effect with the address on top.
pref("hune.topbar.mode", "normal");
// Where the address field sits over the page, with the address on top:
// "left" (the page's left edge: centred looked as if it started in the
// middle), "center" or "right". Settings > Appearance.
pref("hune.urlbar.align", "left");
// The address field's widest width in px (360 to 1200); 1080 by default
// (Thomas, RC11 B7).
pref("hune.urlbar.width", 1080);
// The reload button (RC10, C3): "left" (always visible, the default),
// "urlbar" (in the address field, on hover) or "hidden" (F5 and Ctrl+R
// still reload). Settings > Appearance, hune-theme/reload.ts.
pref("hune.topbar.reload", "left");
