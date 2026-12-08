# PRD RC10 - everything Thomas reported after testing RC9 (2026-12-08, evening)

Goal: fix every item, none dropped. One CI at the end (about 20 minutes, QA in 5 shards, `qa_only` for a fast run).
Source: Thomas's screenshots and voice notes on the installed RC9 (CI 48105180999, gecko 569f5a9).
Rule: an item is done when a QA check measures it, or marked "eyes" and listed in the hand-back.
Answers already given by Thomas are marked [decided].

## A. Onboarding and import (files: `gecko/hune/chrome/pages/`)
- A1. First launch opens two things: the welcome tour and a second black Hune window, which becomes the browser window after the tour. [decided] The tour shows alone; when it is finished the browser window appears with the new tab page. No black window behind the tour. Seen on the RC9 installer: ticking "launch Hune" on the last page of the installer starts it, and the tour and a black window open together; test that path, the first launch from the installer, and also the first launch from the Start menu. Check: QA counts windows at first launch (one visible, the tour inside it or the tour alone).
- A2. Passwords row: remove the line under "Mots de passe". [decided] Text on the left and a button on the right to import the CSV (download icon, "choose the CSV file"), or a drop zone, whichever looks best; shown only when ticked.
- A3. Icon pass: the progress box shows once, then jumps to the end state, so one cannot tell when it is done, and it takes the whole step. Show a compact, steady progress and a clear "done" state that does not move the layout. Check: QA reads the box height during and after the pass (no jump).
- A4. The count sits at 99 or 100 of 101 for a long time (slow, not stuck). Show that it is finishing, and let the user continue before the pass ends (it keeps running in the background).
- A5. The user had to press Back to go on, then the import step asks for the import again. After an import, Back must show the done state, not ask again; and "Continue" must be available without Back. Check: QA imports, goes back, expects the done state and no second import.

## B. Spaces (files: `hune-spaces`, `hune-space-theme`, space editor)
- B1. Theme modes Teinte / Uni / Dégradé: the user cannot tell the difference and Dégradé lets pick only one colour. [decided] Up to 3 colours, modes uni, gradient and background ("fond" = the colour of the panel background, separate from the glow), an angle, free colour, and a preview, "like before" for customisation. Check: QA sets 3 colours and an angle and reads them back on the space.
- B2. Closing every tab of space 1 jumps to space 2. Stay in the same space and open a new tab there. Check: QA.
- B3. [decided] The "Nouvel onglet" row of the side panel keeps an orange background while the space theme is blue: tint it with the space theme. Check: QA compares the row tint with the space colour.
- B4. [decided] Space switch: a short horizontal slide of the tab list (left or right by direction), kept light.
- B5. [decided] Private window: always dark, remove the day/night choice there; remove the spaces and the odd logo. Check: QA counts space UI in a private window (0).

## C. Compact mode, top bar, sidebar (files: `hune-theme`, `topbar.css`, layout)
- C1. Compact mode, top bar: it shows as a pill. It must come out of the edge like the left panel (borders that seem to leave from the window edge). Eyes plus geometry check.
- C2. [decided] Icons-only mode: keep it, add a short transition in and out.
- C3. With the sidebar hidden the expand button stays top left: remove it and shift everything left. [decided] Reload button: a global setting in Settings, "left, always visible" (default) or "in the address bar, on hover" (or hidden); Thomas uses F5 and does not mind either. Bookmarks bar must start at the left edge as in Zen. Space must follow the compact mode in use. Check: QA reads the x of the first bar item per mode.
- C4. Address bar results popup: a border then a cut (the outline stops abruptly). Also Ctrl+T launcher slightly too big and its outline odd. Check: QA reads the popup border box against the field.

## D. Folders and tabs
- D1. Folder in compact/icons-only mode must look like the tabs (same tile size); today it is a square but much bigger. Check: QA compares tile sizes.
- D2. Selecting a tab inside an open folder shows a second colour on top of the folder colour, strange at night. Single clear selected state.
- D3. [decided] A tab put in a folder stays there when closed: closing the tab keeps its entry (asleep, "closed") in the folder; it leaves only through right click (delete) or by moving it. Not like a normal close. Check: QA closes a foldered tab and reads the folder still holds it.
- D4. A closed tab seems to behave differently for a new tab in the folder (stays visible): align with D3.

## E. Pages and small visuals
- E1. Extensions: none pinned by default (uBlock and one more were pinned); all reachable from the extensions button in the address bar. Check: adblock-unpinned extended to every extension.
- E2. [decided] Split view: add a small layout choice, columns, rows, grid 2x2.
- E3. Bookmarks bar items: a favicon-only bookmark (YouTube) is a horizontal rectangle; it must be a rounded square. Favicons in the bars look slightly pixelated.
- E4. Favicons on new tab shortcuts and bookmarks: some get a white plate, some not, inconsistent. [decided] The way competitors do it: no plate by default, a light plate only when the icon would be unreadable on the dark background.

## F. Compare with the DuckDuckGo browser
- F1. [decided] Same measures as the others (start, memory, idle CPU) plus the feature rows. Add it to `hune/bench-browsers.ts` and the site /compare page (same method, same PC, re-measure all browsers in one session). Needs Thomas's PC free (windows open). Not before the PC is free.

## Things reported as working, do not touch
Compact full mode, the loader line, the tab right-click menu (new folder, cut, sleep, move, close), multi-select, new tab Ctrl+T, search engine icons, settings pages, extensions page, private window overall, bookmarks icons (better).

[decided] Everything above goes in RC10, then Thomas validates.

## Delivery (after Wed 2026-12-09 13:00, the weekly quota is empty before)
Three agents on disjoint files, Opus for B, C and D (layout, risky): A pages; B spaces and theme; C/D/E top bar, sidebar, folders, split. Then one independent verifier, then ONE CI, then an RC10 installer in `Downloads\hune-v09`. F1 last, when the PC is free.

## Status 2026-12-08 (night)
Built in RC10 (gecko df1cdc5, full QA CI 48166314973: 131 checks, 3 CI-environment reds fixed and rechecked green in 48170946186): A2-A5, B1-B5, C1-C4, D1-D4, E1, E2, E3 (squares), E4. Not done: E3 pixelated icons (icon fetch pass), F1 DuckDuckGo bench (needs the PC free). A1 (black window) has a guard but is unproven: the CI cannot make the installer's second launch; Thomas must try it from the installer's last page. By eye: private logo, top bar out of the edge, split layout chooser, Nouvel onglet tint, D2 at night.
