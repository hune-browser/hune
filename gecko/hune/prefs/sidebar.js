// Hune default preferences: the sidebar, spaces, tabs and compact mode
// (T2).
//
// Appended after hune.js, in the order of PREF_FILES in hune/apply.ts
// (design/refonte/PLAN.md, T0). Same rules as hune.js: one pref per line,
// each with its reason.

// Length in ms of the layout motion (sidebar in and out of compact mode,
// the sidebar peeking over the page): 0, 160, 240 or 320 (Thomas's notes 13
// and V9: one motion at a time, its length a setting). Replaces
// hune.ui.animation.duration.
pref("hune.ui.animationMs", 240);
// Reduce transparency effects (Settings > Appearance): "on" drops the blur,
// the see-through frame over Mica (and Mica itself) and the widest shadows,
// which the graphics card redraws at each frame the window moves (Thomas,
// RC5: stutter dragging the window); "off" keeps them; "auto" follows
// Windows' "Transparency effects" switch (hune-theme/transparency.ts,
// docs/light.md "RC5 speed pass 2").
pref("hune.ui.reduceTransparency", "auto");
// Written by Hune only: it turned widget.windows.mica off for the setting
// above, so it may turn it back on (a hand-made about:config change stays).
pref("hune.ui.reduceTransparency.micaOff", false);
// Compact mode hides the sidebar only by default ("left"); "full" hides the
// top bar too, "top" the top bar only. Ctrl+B and the layout menu (right
// click on the sidebar).
pref("hune.compact.mode", "left");
// In compact mode the sidebar comes back from the window's edge and pushes
// the page card aside ("push", RC12, Thomas's choice), or floats over the
// page as a card with its ring and shadow ("float", the RC11 look). Settings
// > Appearance, next to Compact mode (RC13, B9, issue #87).
pref("hune.compact.sidebarMode", "push");
// The address field on top (default) or at the head of the sidebar
// ("sidebar"): the layout menu and Settings > Appearance.
pref("hune.urlbar.position", "top");
// The space bar shows a dot per space; on, each space's icon instead.
pref("hune.spaces.icons", false);
// Sleeping tabs stay in the list, greyed (mock-up 01): no fold under an
// "Earlier" heading unless turned on.
pref("hune.tabs.foldEarlier", false);
// No bookmarks bar under the address field (Thomas's notes 7 and V3);
// bookmarks live in hune://bookmarks and the star.
pref("browser.toolbars.bookmarks.visibility", "never");
// v0.9 P3: each tab folder's colour and icon (JSON keyed by the tab group
// id, hune-tabs/looks.ts); Firefox's groups keep only a name and nine
// colour names.
pref("hune.tabs.folders", "{}");
// #223: the folders marked "Never sleep" (JSON list of tab group ids,
// hune-tabs/awake.ts); a tab's own mark is a session attribute.
pref("hune.tabs.awakeFolders", "[]");
// A tab dragged onto another and held makes a folder of both (#57, CA-30).
pref("browser.tabs.dragDrop.createGroup.enabled", true);
