# PRD RC11 - everything Thomas reported after testing the RC10 installer (2026-12-09, night)

Goal: fix every item, none dropped, then Thomas validates v1. One CI at the end (about 20 minutes, QA in 5 shards, `qa_only` for a fast run).
Source: Thomas's screenshots on the installed RC10 (CI 48170946186, gecko df1cdc5). He said the build is "very very good" but not yet a v1.
Rule: an item is done when a QA check measures it, or marked "eyes" with a screenshot in the hand-back. [decided] = Thomas answered.

## A. First launch
- A1. Still two windows after the installer's "launch Hune": the welcome tour and a big black window behind it (the future browser window). The RC10 guard (HuneFirstRun) did not fix it. [decided] As in the early builds, which had no such bug: at the first launch only the tour is shown; when it ends, the tour closes and then the browser window opens. No browser window exists or shows before that. Check: a QA that launches like the installer does (a second command line while the tour is open) and counts visible top-level windows.

## B. Compact mode and sidebar (RC10 C: top bar, panel, transitions)
- B1. Closing and opening compact: the sidebar labels are squashed into unreadable glyphs during the change (the width transition squeezes the text). Hide or fade the labels during the transition, or animate only when the label fits. Check: QA samples label width/opacity during the transition.
- B2. [decided] Compact top bar: round the top corners of the page card under the bar, as in normal mode; the bar keeps the look Thomas likes. Image 197/198.
- B3. Compact left panel when it opens: tabs are glued to the panel edge, no padding or border like everywhere else. Add the same inset and border as the normal sidebar.
- B4. Window resize or move: the tabs stick together and the gaps disappear (seen since RC5, C5 of RC6, never really closed). Reproduce with a resize loop at several widths and measure the gap between tab rows. Check: QA.
- B5. The top menu in compact (reload left, address, favourites row) is liked: do not change its look (image 191).
- B6. Reload button inside the address bar on hover: it shows as an empty grey square, the icon is missing (image 196). Check: QA reads the icon image size of the button.
- B7. Default address bar width: 1080 px. [decided]

## C. Folders
- C1. An open folder with a selected tab: the selected row is a large brown plate with an orange left bar and the folder header above it, it looks wrong (images 192/193). Define one clear look: folder header, children indented lightly, the selected child highlighted with the folder colour at low strength, no second plate. [decided] No mockup: straight in the code, Thomas judges on the installer.
- C2. Icons-only mode with an open folder: the open state looks odd (image 194); a closed folder is good (image 195). Same rules as C1 for the tiles.

## D. Tabs and spaces
- D1. Tab hover preview appears for half a second then disappears and never comes back. Find why (timer, pointer events, popup closing on mouse leave of the tab while the popup opens under it). Check: QA hovers a tab for 2 s and expects the preview still shown.
- D2. Space switch has no visible animation although a slide was added (B4 of RC10 only sets an attribute). Check by sampling the tab list transform during a switch. Make sure it is visible.
- D3. Sleep time: let the user change after how long a tab sleeps. [decided] A mix: a free value (minutes) AND a list or fine slider of common values; whichever reads best. The setting exists as presets (30 minutes in the screenshot); make it free.

## E. Not in this round
Pixelated bookmark icons (still to do, icon fetch pass). DuckDuckGo and the new Hune measure are on the site task, not here.

## Delivery
Straight in the code (no mockup, Thomas's choice), three agents on disjoint files (A and B6/B7 pages and first-run; B1-B5 compact and top bar; C and D folders, hover, spaces), Opus for B and C, then one independent check, one CI, RC11 installer in `Downloads\hune-v09`. Quota returns Wed 2026-12-09 13:00.
