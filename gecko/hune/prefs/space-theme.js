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
