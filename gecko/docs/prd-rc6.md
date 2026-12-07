# PRD RC6 - everything Thomas reported after testing RC5 (2026-12-07)

Goal: fix every item below, none dropped. One CI at the end of the work, no CI in between.
Source: Thomas's voice notes and screenshots on the installed RC5 (CI 47889828498, e2fdfee).
Each item has a stable id and a check ("how to verify"). Items marked IDEA are optional and come last.

Rule for the agents: an item is done only when a QA check (new or existing) measures it, or when it is
marked "eyes" (only Thomas can judge it) and the change is coded and listed in the hand-back.

## Group A - Onboarding and import (files: `gecko/hune/chrome/pages/`, import code)

- A1. The "Reessayer les autres" button must not show before the icon pass has finished. Show it only when a pass ended with failures. Verify: QA clicks nothing during the pass, button absent; present after a pass with a failing site.
- A2. The retry must retry every site that failed, not only the ones without an icon, and the counter must be coherent (seen: "141 sites sur 128", and "114/128" then a retry on 74). One total, a done count never above it. Verify: unit test on the counter, QA with a fixture of N sites.
- A3. Icon fetching must be fast and part of the import itself (parallel, short timeouts), so about:bookmarks never again says icons are missing (seen: 934 left to fetch). Verify: after import, count of favicon-less bookmarks reaches the budget (<5 %) in the QA run with the local fixture server.
- A4. The import step must fit without scrolling at the default window size: compact the browser cards, the list, the icon box. Verify: QA measures `scrollHeight <= clientHeight` of the step at 1135x776.
- A5. The Google logo is not Google's real logo. Replace with the correct one (nominative use, record provenance in THIRD-PARTY-NOTICES.md). Verify: engines-brands check plus image hash differs from the placeholder.
- A6. Spaces step: editing a space moves the whole layout, and the outline colour of the edited card is wrong. Keep card size constant in edit mode; outline = the space colour. Verify: QA compares card bounding boxes before/after entering edit.
- A7. Spaces step and the spaces editor: allow a free colour (exact value, not only the preset list). Verify: QA sets a hex and reads it back on the space.
- A8. Import extensions from a compatible browser (Zen, Firefox): list every extension found with a checkbox each ("take / skip"), install the ticked ones. Verify: unit test of the reader on a hand-built fixture, QA of the list UI. Never read a real profile in tests.
- A9. The loader line under the address bar must stop exactly at the end of the bar, not before. Verify: QA reads the progress element width at 100 % against the bar width.

## Group B - Sidebar panel (files: `browser-features/chrome/common/hune-*`, `hune/chrome/theme/`)

- B1. A small, consistent separation between the "Nouvel onglet" row and the tab list, no strange void. Verify: QA measures the gap in normal, compact and icons-only modes.
- B2. Remove the "new folder" button next to "Nouvel onglet". Right click on the panel opens one real menu: new tab, new folder, compact options. Verify: QA: button absent, context menu has the entries.
- B3. Right click on the panel / the compact mode menu must be a real, compact menu, not a big space-eating popup. Verify: menu height under a set limit at 1080p, entries grouped.
- B4. Space editing: ONE menu only (name, icon, colour, theme). Remove the extra menus ("more options", container, theme, appearance sub-menus) and the ugly custom icons. Verify: QA counts the distinct popups reachable from "edit space": must be 1.
- B5. Tab context menu: add "Mettre en veille" (sleep). Verify: QA invokes it, tab gets the discarded state.
- B6. Split view: dragging a tab onto another shows an overlay with the drop zones (left/right) and splits. Verify: QA synthetic drag shows the overlay and creates the split.
- B7. Folders: the child tab indent is too far right, find a lighter way to show "this tab belongs to the folder" (thin guide, colour) that does not crowd; the hover of the selected tab inside a folder must not take the rounded shape of its container. Verify: eyes plus geometry check of the indent.
- B8. Persistent folders: a small pin/clip icon shows a folder is kept (and make "kept" really saved, see folder-kept). Verify: QA closes and reopens, folder and icon remain.
- B9. Folder hover popover lists every tab: cap it (scroll or "+N more") so a folder with many tabs stays usable. Verify: QA with 30 tabs, popover height capped.
- B10. In compact (icons-only) mode do not show the tab-count number on a folder. Verify: QA.
- B11. Tab hover preview is good but a bit too large/intrusive: smaller, short delay, no cover of the next row. Verify: eyes, size limits in QA.
- B12. Space switching is fast: keep it fast (no regression, covered by budget).
- B13. Changing the sidebar theme/glow colour gives a totally different glow size and cannot be brought back: the glow size must not depend on the colour, "reset" restores the default. Verify: QA measures glow geometry for two colours, equal.
- B14. CTRL+B: closes the left panel then the top bar, and the tabs shift (panel offset). Define the cycle (open -> hide panel -> hide panel and top bar -> open), no layout shift, no stuck offset. Verify: QA presses CTRL+B in a loop and measures tab x positions.
- B15. Icons-only mode: after resizing the window to the threshold the sidebar sticks in icons-only and can no longer go back to normal. Verify: QA resizes below and above the threshold and checks mode returns.

## Group C - Top bar and layout

- C1. Compact full mode: the top bar lacks the rounded corners, and it overlays instead of shifting the page. Round it and keep layout stable. Verify: QA reads border-radius and card position.
- C2. Address bar inside the sidebar: with the bookmarks bar shown there is a big empty gap at the top. Remove the gap. Verify: QA measures space above the first row.
- C3. The address bar in the sidebar must sit on the same line as the tabs' alignment (same left edge and row grid), not a different height. Verify: QA aligns x/y with the tab rows.
- C4. Default window width at least 1080 px on first start (it is too small), alignments the same at every width. Verify: QA reads the default width.
- C5. Dragging the window wider/narrower glues the tabs and loses the small gaps. Spacing must survive resize. Verify: QA resizes and measures the gap.

## Group D - Icons and new tab

- D1. New tab shortcuts: some icons are black on the dark background and invisible (GitHub...). Give them a readable treatment (light plate or auto-contrast). Verify: QA computes contrast of each icon against its tile.
- D2. Rows where the icon is not fetched: refetch automatically in the background (the tool exists; do not make the user click). Verify: QA fixture with missing icons ends complete.
- D3. Private window favicon/icon must be different and dark-mode correct. Verify: eyes plus asset check.

## Group E - Zoom and pages

- E1. Remove the zoom control with the percentage list from the menu; keep CTRL+wheel zoom as it is. Show the percentage in the address bar only while zoom is not 100 %, with a reset button. Verify: QA: menu has no zoom row, indicator appears after zoom.
- E2. about:translations is visible in the UI: replace the page title/URL display with a Hune name (hune://translations or a localised title). Verify: strings check plus QA of the tab title.
- E3. Responsive design mode: closing it leaves a Firefox banner taking the whole page. Find the banner and remove it, and check the devtools toolbar. Verify: QA opens and closes it, no extra notification box left.

## Group F - Internal names and quality

- F1. Remove as many invisible "floorp" names as possible without breaking anything (see `branding-residue.md`). Verify: residue count lower, all QA still green.
- F2. Everything Thomas cites must be fixed or explicitly reported as not done with a reason. The hand-back lists each id with status done / eyes / not done.

## Group G - Ideas (only after A-F)

- G1. IDEA: sites follow the browser theme (prefers-color-scheme from Hune's day/night), as a setting.
- G2. IDEA: page speed gains (measured, no pref changed blindly).

## Things that work, do not touch
Onboarding flow and logos, space change speed, window move fluidity, compact close-instead-of-favicon, CTRL+T launcher and its theme, sleep icon, folder editor and colour, private window, hover preview content.

## Delivery
Two agents on disjoint files, Opus for B/C (risky layout), then one independent verifier, then ONE CI: A, D2/D3-assets, E on `hune/chrome/pages` and import code; B, C, D1, E on `browser-features` and theme CSS. Merge conflicts only in qa.ts lists and docs.

## Addendum 2026-12-07 (later message)

- A10. Onboarding: if the user accepts to bring their things, add a mini step "Extensions" (own micro page, scrollable, shows name/icon/source of each, a check per extension, select all / none). Only for compatible browsers (Zen, Firefox). Many extensions must stay usable (scroll, search). Verify: QA with a hand-built fixture of 40 extensions.
- E1 (replaced). CTRL+wheel must behave like a trackpad pinch: a smooth visual zoom into the point under the mouse (not the stepped 100/110/120 % browser zoom, no percentage menu). Keep a way back to 100 % (double click or reset in the urlbar indicator, shown only while zoomed). Use the APZ pinch zoom (`apz.allow_zooming`, `apz.allow_double_tap_zooming`, `mousewheel.with_control.action` pinch if available) or the existing earlier implementation in the history (search git log for "pinch"). Verify: QA dispatches ctrl+wheel at a point and reads the visual viewport scale and offset.

## Old items not done yet (must be handled too)
- O1. Compact mode folders vanishing (not reproduced yet): reproduce with QA, fix.
- O2. folder-kept does not remember navigations inside the folder tabs.
- O3. Icons-only mode: close button replacing the favicon on hover risks accidental close: add a short hover delay or keep close away from the favicon centre.
- O4. Selected tab inside a folder: shadow/hover shape wrong (see B7).
- O5. Hover pass-through: other overlays (menus, popovers, tooltips) letting hover reach elements below; review every overlay.
- O6. Startup dark flash: the native window background before CSS (Windows window class brush / `browser.display.background_color`), match the day/night theme of the last session.
- O7. 360 logo is a drawn ring: find a better one or an honest generic icon; record provenance.
- O8. Invisible floorp/noraneko internal names (see F1 and `branding-residue.md`).

## Split into three agents (disjoint files)
- Agent P (pages): A1-A10, D3, E2, O7. Files: `gecko/hune/chrome/pages/**`, import code, engine logos, translations page name.
- Agent S (sidebar): B1-B11, B13, O1-O4. Files: sidebar/tab/folder/space features `browser-features/chrome/common/hune-*` (not topbar.ts, layout.ts), their CSS, tab menus.
- Agent L (layout and system): B14, B15, B12, C1-C5, D1, D2, E1, E3, F1, O5, O6, G. Files: `hune-theme/topbar.ts`, `layout.ts`, `early.ts`, zoom feature, `apply.ts`, window size prefs, overlays.css.
