# PRD RC13: fixes from the RC12 hand test (2026-12-09 night)

Source: Thomas's hand test of the RC12 installer on a fresh profile, with screenshots. Goal: one release candidate that holds everything left before v1: these fixes, Firefox 162 (PR #78), the background perf savings (branch `perf-v2`), green QA. Nothing is merged into `main` or tagged without Thomas's go.

Rules for every item: no change of look or behaviour beyond what is written; day and night; RTL; phone-width window; Gecko is never compiled; `deno run -A hune/check.ts` and `deno task test:host` green; each visible fix gets a QA check in `hune/qa-*.ts` that measures it (a pixel or geometry assertion, not "no error"); strings in all 11 locales.

## A. Design rules (new, first)

A1. Write `gecko/docs/design-rules.md`: the rules these bugs broke, each as a checkable rule: minimum 8 px gap between a field and the control beside it (RC12: the space name field touched its icon tile); a control that appears on hover never covers a status icon (sound, sleeping); a progress that runs in the background is a row of its list, not a footnote; no element keeps a transient hidden state after its animation (labels hidden at the end of a slide); a card has one border; a list inside a panel has no extra rule above its first item; a panel that opens from a button opens on click, not hover.
A2. Add one automatic check per rule where a measurement is possible (`hune/qa-rules.ts`: adjacent-control gap, hover control vs status icons, hidden-after-motion), run by `qa.ts` and CI.

## B. Sidebar, compact, folders, tabs (branch rc13-ui)

B1. **Labels and favicons invisible after opening or closing compact with the button** (screenshot: only "+" and a favicon, no text, in the open sidebar). Cause to verify: `hune-icons-motion` stays set (its removal waits for a width transition that never runs in compact). Fix: always clear it, with a timeout fallback, and when the sidebar's mode changes; QA: labels' computed opacity is 1 within 500 ms of every toggle (button, Ctrl+B, layout menu), in full, icons-only and compact.
B2. **Folder colours.** Open folder in the full sidebar: the row and its selected child are two brown plates (plate on plate). One look: the folder row tinted, its tabs on the sidebar's own colour, the selected tab the normal selected grey with a small folder-coloured mark. Folded folder: as now.
B3. **Icons-only: a tab inside a folder shows no sign of being in it.** The folder's colour continues under its tile as a band (low-strength tint, rounded ends) holding the folder's tabs, on the icons' column; the folder's tile stays on top of it.
B4. **Narrow window with a wide sidebar** (rows clipped, "Nouvel onglet X" cut): the sidebar's width is capped to 40 % of the window and never lets the page card go under a minimum of 480 px; below 720 px of window width the layout switches to icons-only (or compact) by itself and returns when the window grows; rows never clip their close button.
B5. **Space slide animation: remove it** (Thomas: it was not wanted). Delete the JS in `hune-spaces/index.ts`, the CSS keyframes and attribute in `space-theme.css`/`misc.css`, and the QA checks that expect it; the switch itself stays as it was before RC10.
B6. **Space switcher hover in icons-only: the arrow REPLACES the space icon** (one slot, same size) instead of adding a button beside it. Click on the slot switches to the next space (Shift+click: previous).
B7. **Close (X) button on hover covers everything**: it hides the sound and sleeping indicators. The X shows only where there is room and never over an audio or sleep icon (indicators shift left or the X takes the favicon's place in icons-only without hiding the indicator).
B8. **Compact side panel: ONE border all around** (the top bar peek has its ring, the side panel and the page card miss it on some edges): a single 1 px ring token on every compact card, all edges, checked by pixel in QA.
B9. **Setting "Compact mode: the sidebar pushes the page / floats over it"** in Settings > Appearance next to Compact mode (issue #87), default: pushes. Float = the RC11 overlay with its card look (ring, shadow, rounding).
<!-- rc13-ui: the pref is `hune.compact.sidebarMode`, a string, "push" (default, hune/prefs/sidebar.js) or "float"; any other value reads as "push". hune-theme copies it live to the window's root as hune-compact-sidebar="push|float", and compact.css switches on that. The Settings row (branch rc13-pages) only reads and writes the pref. QA: compact-float. -->


## C. Pages and dialogs (branch rc13-pages)

C1. **Welcome tour, import step:** the favicon fetch ("Hune asks each site for its icon once, without cookies", 100 of 101, Cancel) is a footnote under the list. Make it a row of the list (Bookmarks, History, Cookies, Open tabs, Passwords, **Icons**) with a spinner while it runs, its count (100 / 101) and the check when done; Back and Continue keep working while it runs.
C2. **Spaces step and space editor: the name field touches the icon tile.** 12 px gap, same in the editor dialog; check every field/button pair in the tour and settings for the same fault (A2 rule).
C3. **Space editor, gradient:** restore the colour-board layout: each gradient stop is chosen from the round colour palette (the circles), the live preview (mini window) stays below as now, angle control kept. To confirm with Thomas if the result differs from what he had.
C4. **Settings search:** results list for "com" is odd (the left nav keeps "Apparence" selected, a result card sticks under the title bar when scrolled, fuzzy matches such as "You.com" and "Palette de commandes" for "com"). Fix: results replace the content, nav shows nothing selected, only labels or descriptions containing the query, the matching text highlighted, no overlap with the title bar, Esc or clear returns to the section.
C5. **Menus (history and others):** the history submenu has an extra rule above its first item; add a short "Recent pages" list (5) with favicons when the menu opens; decision recorded here: submenus open on click, not hover.
C6. **Ctrl+wheel and pinch zoom:** Hune's zoom (the pill, any step, anywhere) falls back to Firefox's default zoom below 100 % until the page is reloaded. Find why (zoom reset on the zoom-out path or a per-site zoom pref), make it hold at every level without a reload; QA: zoom out below 100 % then in, level kept after navigation within the site.

## D. Release content

D1. Merge Firefox 162 (PR #78, branch `upstream-162`) into the rc13 line: bring `gecko` into it first (the QA fixes of 2f316f4 and later), fix `split-symmetry` (panes gap 6 px instead of 8 on 162), full QA.
D2. Merge `perf-v2` (two unused built-in add-ons no longer shipped, one-shot rescan on old profiles); keep only if QA is green; measured gain to be added later.
D3. Keep the RC12 corrections (glow follows the first space, URL bar 80 % in a medium window, side panel flat while pushing).

## E. Done when

Full QA green (131 checks plus the new ones), CI portable green on the first try, installer built, Thomas's hand test of the list above. Then, only with his go: merge into `main`, tag `v1.0.0` signed.
