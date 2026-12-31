// SPDX-License-Identifier: MPL-2.0
//
// Headless QA of a packaged or installed Hune (PLAN-2026-12-04, part 2).
// Each check starts Hune with Marionette on a fresh profile, records what
// it saw in <out>/qa-<check>.json and never stops the others: a failing
// check is written down, the next one runs.
//
//   deno run -A hune/qa.ts --bin <Hune folder> [--out _dist/hune-qa]
//       [--only pages,onboarding,bookmarks,features,offline,reminder,network]
//       [--preset ui|zoom|import|pages|urlbar|folders|sidebar|private|theme|
//                 system|smoke|flaky]   the checks of an area (hune/qa-presets.ts),
//                       with --only too: both
//       [--shard k/n]   run shard k of n (0-based) of the checks, balanced
//                       by hune/qa-weights.json
//       [--no-retry]    keep a failed check's first result (by default it
//                       runs once more, alone, after the others: passing
//                       then, it is recorded as flaky and stays green)
//       [--old <Hune folder>]  the previous release (upgrade checks)
//       [--langs en-US,fr,de] [--themes day,night] [--network-seconds 120]
//   deno run -A hune/qa.ts report [--out _dist/hune-qa] [--summary file.md]
//   deno run -A hune/qa.ts weights [--out _dist/hune-qa]
//   deno run -A hune/qa.ts step <name> <severity> [--retry] [--out dir] -- <command...>
//
// `report` merges every qa-*.json (and the step-*.json the CI workflow
// writes for its other steps) into <out>/qa-report.json, and appends a
// Markdown summary (failures, flaky checks, slowest) to the CI job summary.
// `weights` writes hune/qa-weights.json from the seconds measured in <out>.
// `step --retry` runs a failed command once more after 15 s.
//
// Checks:
//   link-start, settings-spaces  #405, #403 (hune/qa-105bugs.ts).
//   shift-tab, palette-language  #424 (hune/qa-105bugs.ts).
//   small-faults  #426 (hune/qa-106faults.ts).
//   language-shots  #434: it, ar, hi captures (hune/qa-105bugs.ts).
//   pages       Hune's pages and the main about: pages, in each language and
//               theme: loaded, 0 console errors from Hune, a screenshot.
//   onboarding  welcome's language follows the system; "nl" falls back to
//               English pages; the first space is named in the language.
//   import-autofill, import-zen-spaces  #127, #171: after an import "m"
//               autofills the site typed most; Zen spaces, folders (one
//               level) and essentials come in; old browsers wait behind
//               "Show all browsers" (qa-import-structure.ts).
//   import-chromium-tabs  #171: a Chrome session file brings exactly its
//               open tabs (pinned, a collapsed group), never Tabs_ or Apps_
//               (qa-import-structure.ts).
//   import-vivaldi-spaces  #171: Vivaldi's workspaces come in as spaces,
//               their tabs in them (qa-import-structure.ts).
//   import-opera-bookmarks  #171: Opera's bookmarks outside the bar come in
//               (qa-import-structure.ts).
//   import-chromium-history  #76: a Chromium History in rollback-journal, WAL
//               (rows only in History-wal) and locked states imports every
//               page (qa-import-history.ts).
//   onboarding-fit, import-progress, import-favicons, engines-logos, engines-brands,
//   onboarding-spaces, onboarding-language   the first launch tour and the
//               importer (v0.9 P1): every step fits with no scroll, no
//               native select; an import goes waiting, running, done with
//               a summary; "Fetch icons" fills imported bookmarks and can
//               be cancelled; the engines show their logos; the Spaces
//               step makes the spaces it shows; a language change keeps
//               the same page.
//   import-icons-budget, import-extensions, logo-plates, urlbar-loader,
//   translations-name, private-favicon   RC6 agent P (docs/prd-rc6.md):
//               the icon pass of an import leaves under 5 % of bookmarks
//               without an icon; the Extensions step lists, searches and
//               scrolls 40 extensions; every logo on one plate; the loading
//               line spans the address field; hune://translations; the
//               private tab's mark.
//   test-page   hune://test (component sheet, test builds only) draws every
//               section and token, day and night, with nothing past the
//               window's edges (issue 48, hune/qa-testpage.ts).
//   import-card-ring, private-surfaces   Thomas's test after RC7 (fix-v2):
//               the import step's chosen browser ringed in the dusk colour,
//               not a near-white ring at night, hover and keyboard focus
//               included; every surface of a private window (address field
//               and results, tab row, menus, find bar, status line, dialogs,
//               DevTools) dark by day and by night (hune/qa-private.ts).
//   private-allow  #201 (hune/qa-private-ext.ts): an extension with a
//               toolbar button and the proxy permission, allowed in private
//               windows from its row of hune://extensions, is listed in the
//               private window already open, in a new one, pinned in its top
//               bar and after a restart; switched off, it is left out again.
//   ext-site-access  #328 (hune/qa-site-access.ts): the row of a Manifest V3
//               extension that asks for all sites offers "Site access" on
//               hune://extensions, and the choice reaches the running
//               extension at once; a V2 one shows it, not editable.
//   blocker, blocker-launch, blocker-lists, blocker-tour, blocker-ublock  #407
//               (hune/qa-blocker.ts): Hune's own blocker on made-up pages
//               and lists: what is blocked, hidden and kept, the shield and
//               Settings, no ad request at launch, a broken or missing list
//               never breaks a page, no list before the welcome tour's
//               answer, and uBlock Origin beside it.
//   blocker-video  #407 (hune/qa-blocker-video.ts): the ads YouTube's videos
//               bring as data are taken out, on a made-up page; its requests
//               stay the same, and other sites are left alone.
//   tab-search-space  #219: a tab picked from another space through the
//               address bar "switch to tab" path is selected and its space
//               shown (normal, pinned and folder tabs; hune/qa-rc10spaces.ts).
//   spaces-rc10, private-spaces   RC10 spaces (docs/prd-rc10.md, B): the
//               space card's three colours and angle kept on the space, the
//               glow on its own switch, the New tab row in a blue space's
//               colour, the slide by direction, a space's last tab closed
//               leaving the space with a new tab; a private window is night
//               with no space or day / night control (hune/qa-rc10spaces.ts).
//   onboarding-rings   the theme, language and search steps ring their chosen
//               card in the dusk colour too, not near-white at night (X1).
//   import-names   the import cards show their whole name and profile line at
//               1135 px, in English, French and German, with no scroll (X1).
//   import-signins  #174: a Zen-like profile's sign-ins (containers, session
//               and partitioned cookies, storage access, local storage)
//               work after the import from every Firefox-family layout;
//               Chrome's v10 cookies come in, v20 ones are said locked
//               (qa-import-signins.ts).
//   import-providers  #174 (hune/qa-import-providers.ts): a sign-in provider
//               the user clicked in the old browser (Zen, Chrome) keeps its
//               cookies when a site only crosses it in Hune; one never
//               clicked does not.
//   import-containers  #332 (hune/qa-import-containers.ts): two accounts of
//               one site in two containers of a Zen profile both arrive, the
//               second in a new space with its own cookies; the spaces that
//               existed keep theirs, importing again makes no other, and a
//               Zen space on that container gets its cookies with its tabs.
//   long-address   a long address: the sidebar field shows its domain whole, never
//               under a button; a 600 px window keeps 100 px for the address (X1).
//   split-handles   the split panes' reorder grips lie in the gap between the panes,
//               not over the page (X1).
//   ext-empty-card   hune://extensions with nothing installed: no blank band over its
//               "No extension yet" text (X1).
//   bookmarks   no Mozilla default bookmark in a new profile.
//   features    spaces, Ctrl+K palette, Glance, split view, mods, importer
//               and the settings (backup of tabs and spaces) work; the
//               Floorp actors Hune trimmed stay
//               off web pages and the new tab (docs/light.md).
//   pages-glow  no radial gradient (glow, stars) behind Hune's pages, day
//               and night (v0.9 CA-60).
//   ux-pages    the library pages (UX 06): history, downloads and bookmarks
//               show one sentence alone when empty (bookmarks
//               also offer the import); a history row and a bookmark folder
//               go without a question, the note holds Undo, and Undo brings
//               them back whole.
//   neterror    a refused port shows Hune's error page, day and night, and
//               its retry button reloads once the server is up (CA-61).
//   selects     Settings and History draw the themed select, no native one:
//               its menu opens inside the window, the keyboard picks (CA-10).
//   routes      each hune:// address typed in the address bar and each
//               about: page that leads to Hune's opens its page, and the
//               bar shows hune://<name> (redesign T0).
//   offline     first start in French with no network: French menus from
//               the built-in packs, no language-tools request.
//   reminder    default browser reminder on the 3rd launch only (needs a
//               copy registered by the installer, else "skipped").
//   network     hosts contacted in N idle seconds against docs/connections.md.
//   prefs       hune/prefcheck.ts against the running build (0 differ) and
//               strict tracking protection on a new profile.
//   newtab-page the new tab page: its three switches, at most five links, the desert picture
//   newtab-background  the background picked in Settings reaches the new tab page
//               and is the same after a restart (CA-73).
//   newtab      first start in French opens one tab, the welcome tour; the
//               tour with an import from a hand-made Zen profile; then
//               Ctrl+T and the New tab button each open a tab, again after
//               a restart (bugs-coeur B1, B3).
//   media       switching tab leaves a video playing; switching space
//               pauses it and music goes on; with the setting off the
//               video keeps playing (B7).
//   prelaunch   first web page with Firefox's spare content process on and
//               off (--prelaunch-rounds sessions each, French): time, blank
//               pages, memory, a first youtube.com load (B5, #49).
//   packs       only with --only packs: a copy of the build without the
//               optional pack files (WebGPU compiler, local AI, DevTools),
//               then with them put back, then restarted (docs/light.md,
//               "Optional packs, step 0"). Opens real windows when
//               GITHUB_ACTIONS is set; not in the CI pass any more: add
//               `qa.ts --bin <installed> --only packs` as a step of
//               hune-gecko-test.yml to run it again.
//   compact-reveal, icons-only-geometry, sidebar-resize, tab-menu-context,
//   content-menu (the page and link menus, #104),
//   newtab-row, space-menu, menu-hover  the sidebar, compact mode, the tab
//               and space menus and the menu rows' hover (v0.9 P2, CA-20 to
//               CA-26, hune/qa-sidebar.ts). compact-reveal and menu-hover
//               move the real cursor: CI runner only.
//   folders-rc5, sleep-icon, tab-favicons, launcher-search
//               RC5 tabs and folders (hune/qa-rc5tabs.ts).
//   folder-kept, sidebar-rc6, space-editor, tabs-rc6, undo-toast  the
//               sidebar panel after the RC5 test (RC6, docs/prd-rc6.md B1
//               to B13, O1 to O4; hune/qa-rc6sidebar.ts).
//   compact-key Ctrl+B pressed on a page toggles compact mode, and both
//               Settings pages name it (v0.9 test, defect 2).
//   rtl-chrome  in Arabic, day and night: the address field is 40 % of
//               the window or more, nothing past its edges (defect 1).
//   chrome-align one icon column for the chrome, full and icons only; the
//               gutter before the page; Ctrl+T's field; the private pill.
//   folders     tab folders made from the folder button, the tab menu and a
//               dropped tab; name, colour and icon kept after a restart;
//               folding, moving, deleting; only in their space; no "group"
//               in English or French (v0.9 P3, CA-30 to CA-32,
//               hune/qa-folders.ts).
//   tab-sleep-draft  #461: a tab with text left in a rich text field stays
//               awake, a sent message or a form field does not keep it
//               (hune/qa-sleep.ts).
//   tab-sleep   a tab unused for the sleep delay goes to sleep with the memory
//               far below the threshold; the tab in front and a tab used a
//               moment ago stay awake (v0.9 behaviour test, defect 3,
//               hune/qa-sleep.ts).
//   never-sleep a tab and a folder marked "Never sleep" from their menus stay
//               loaded while an unmarked tab sleeps; the marks and the checked
//               entry survive a restart (#223, hune/qa-never-sleep.ts).
//   pages-awake the new tab page and Hune's own pages never look asleep, after
//               a restored session too, in the full list and in icons only; a
//               site does (hune/qa-pages-awake.ts).
//   never-sleep-ring  the dot of a marked tab has no box around it on the
//               selected row, day and night, 100, 175 and 200 % (#251).
//   settings-dialogs  the buttons of Settings that open a dialog open it: the
//               primary password is set, changed, removed (a wrong one is
//               refused), the certificate manager shows
//               (hune/qa-settings-dialogs.ts).
//   password-lock  a primary password is offered; the saved passwords lock
//               when the computer is left alone and open again with it; the
//               files copied elsewhere stay locked (hune/qa-password-lock.ts).
//   passwords-page  hune://passwords shows, edits and deletes a login once
//               the sign-in is accepted, nothing when it is refused; Firefox's
//               password sidebar asks too (hune/qa-passwords-page.ts).
//   mods-two-windows  a mod turned off stays off with a window opened before,
//               and after a quit and a restart (#350, hune/qa-mods.ts).
//   space-delete-data  deleting a space says its cookies and site data are
//               kept, and erases them only with a box ticked by hand (#100,
//               hune/qa-space-delete.ts).
//   spaces-locale  hot language changes in two spaces keep every tab in its
//               own space (v0.9 behaviour test, defect 4, hune/qa-spaces.ts).
//   spaces-windows  closing one of two windows moves its tabs, each in its
//               space, into the window that stays; a window with a single
//               tab closes for good and can be reopened (#483); private tabs
//               never move; nothing lost or doubled after a restart
//               (hune/qa-spaces.ts).
//   space-signin  spaces with their own cookies (UX page 14): the tour's
//               space isolated like "+", a sign-in noted for its space, the
//               offer under the sign-in field and in the site panel, a moved
//               tab reopened in its new space's cookies (hune/qa-signin.ts).
//               The offer is walked with the arrow keys, and a sign-in form
//               in a frame is noted for its page's site (#334).
//   space-signin-clear  the sign-in notes and the ignored sites go with
//               "Clear ... when Hune closes", also after a crash.
//   space-signin-private  a sign-in in a private window behind a normal
//               one of the same site leaves no note.
//   newtab-links five pages visited once each, with no bookmark, all show as
//               recent links (RC2 test, defect G, hune/qa-newtab-page.ts).
//   space-tint  by day each space colour tints the frame visibly and in its
//               own hue, Work (blue) no longer grey (RC2 test, hune/qa-spaces.ts).
//   sidebar-right  with the sidebar on the right the field follows the reload
//               button and the sidebar button sits at the end (RC2 test,
//               defect J, hune/qa-chrome.ts).
//   spaces-switcher  one, four and six spaces keep the open space's name whole
//               to 8 letters or hide it with a tooltip (RC2 test, defect C,
//               hune/qa-spaces.ts).
//   spaces-button  put back in the toolbar, the spaces button says the name and
//               icon of its own window's space after 10 s, in a second window
//               too (#425, hune/qa-spaces.ts).
//   site-panel-http  the site panel of a local http page says "not secure",
//               not "secure" with a lock (v0.9 behaviour test, defect 8,
//               hune/qa-site.ts).
//   site-tools  the site tools button and its panel (#108): one button in
//               the field, quick actions, extensions with their badge,
//               "This site" folded at every opening, keyboard, day, night,
//               the address in the sidebar, compact (hune/qa-sitetools.ts).
//   nav-overlap  no control of the navigation covers another, is cut or
//               leaves its column, in every layout of the address and the
//               top bar, at 1280, 900 and 700 px, after a switch and after
//               a restart (#122, #121, hune/qa-navoverlap.ts); with the
//               address in the sidebar, UX page 15: navigation in the top
//               bar, bookmarks on its row, search for the field when away
//               and the centred field it opens; the field away, its shield
//               and site tools at the end of the top bar (#335).
//   sidebar-hits  every control of the sidebar and of the bookmarks bar is
//               what is under its own centre, in every layout, left to
//               right and in Arabic; New tab answers both clicks (#423,
//               hune/qa-navoverlap.ts).
//   compact-stays-hidden  compact "Hide the sidebar" from the sidebar's
//               menu or Ctrl+B (from a tab or the address field in the
//               sidebar): it stays hidden with no pointer, comes at the
//               edge and goes, left and right (#139, hune/qa-navoverlap.ts).
//   stream-upload  an upload arrives whole with an extension that reads request
//               bodies (Mozilla bug 2106544, hune/qa-stream-upload.ts).
//   layout-menu, frame-seamless, startup-theme, bookmarks-layout  the
//               browser chrome after the RC4 test (RC5, hune/qa-rc5chrome.ts):
//               one clear translated layout menu; one background behind the
//               window; the window's scheme follows the theme from the first
//               frame; the bookmarks bar clear of the card and the sidebar.
//   ctrlb-cycle, icons-only-return, compact-topbar, sidebar-urlbar,
//   window-default, resize-gaps, rdm-close, newtab-icon-plate,
//   favicons-auto, popup-hover, sites-theme  layout and system after the
//               RC5 test (RC6, agent L, hune/qa-rc6layout.ts): the Ctrl+B
//               cycle, icons only back after a resize, the compact top bar
//               card, the address in the sidebar as a tab row, the first
//               window's width, the gaps at any width, responsive mode
//               leaving nothing, icon plates at night, icons fetched in the
//               background, no hover under a menu, pages following the theme.
//   startup-frames  a relaunched window in its saved layout from its first
//               visible frame: bookmarks bar, icons only, compact "full" top
//               bar (#260, #258); the window and its page area in Hune's
//               colours from the first frame, by day, by night, private, in
//               a coloured space (#372, hune/qa-startframes.ts).
//   split-fullscreen  #185: in full screen the selected split pane alone, the
//               split kept; "Fill the split" leaves it (hune/qa-geometry.ts).
//   compact-margins, split-symmetry, folder-corners  geometry after the
//               RC7 test (hune/qa-geometry.ts): the page card a gap from
//               every side in each compact mode and back where it was after
//               a walk through the modes, no strip left by a hidden
//               bookmarks bar, split panes as symmetric cards,
//               an open folder's rounded box and its icons-only tile.
//   urlbar-outline, compact-start, compact-restore, reload-place, icons-motion,
//   extensions-unpinned, bookmark-icons  the top bar, compact layout,
//               extensions and favicons after the RC9 test (RC10, agent C,
//               hune/qa-rc10c.ts): one outline round the address results
//               and Ctrl+T's smaller field; the bookmarks bar at the page
//               card in every layout and no sidebar button with the sidebar
//               hidden; Settings' reload button place; icons only sliding in
//               and out; no extension pinned; nameless bookmarks square and
//               a plate only under dark icons at night.
//   folder-tab-close, folder-selected, split-layouts  Thomas's RC9 test
//               (RC10, agent D, hune/qa-rc10d.ts): a folder tab: x sleeps, Ctrl+W closes
//               like any tab (#217); one
//               selected pill in the folder's hue; the split's columns,
//               rows and grid chooser.
//   split-tabs  a split's tabs in the tab list (hune/qa-splittabs.ts, #161):
//               favicons on the loose tabs' column, card inside the list.
//   labels-after-toggle, space-arrow, narrow-sidebar, compact-rings,
//   compact-float  Thomas's RC12 test (RC13, hune/qa-rc13.ts): the
//               sidebar's words and icons drawn within 500 ms of every
//               layout switch, real window and cursor on CI (B1); the
//               icons-only space arrow in the mark's slot (B6); a narrow
//               window caps the sidebar and folds it under 720 px (B4); one
//               1 px ring on every compact card (B8); the compact sidebar
//               pushing or floating (B9).
//   labels-reveal, folder-plate, folder-band, topbar-push, folder-drop,
//   history-rule  Thomas's RC13 test (RC14, hune/qa-rc14.ts): the words
//               drawn every frame as soon as the sidebar has its width (U1);
//               an open folder one plate in the full sidebar (U2) and one
//               band in icons only (U3); the top bar pushing the page card
//               flat (U4); a tab dropped on an open folder goes in (U5); no
//               rule above the History submenu's first item (U6).
//   tab-close-delay  #138 (hune/qa-close-delay.ts): icons only, the front
//               tab's favicon turns into an x after --hune-close-delay, the
//               others get a close chip in the corner (a click too soon
//               selects the tab), clear of the sleep and sound badges, left
//               to right and right to left; the full list's 150 ms wait.
//   signin-kept  #174 (hune/qa-signin-kept.ts): a sign-in made in Hune, at
//               the site, through another site or in a pop-up, is still there
//               when its tab wakes up, after a restart, after a crash and
//               after bounce tracking protection has run.
//   tab-close-linger  #184 (hune/qa-tab-close.ts): a closed tab leaves the
//               list on the next frame and the row under it takes its place.
//   icons-peek  Thomas's RC14 test (hune/qa-rc14.ts): icons only in compact
//               mode, the column pushing the page is the icons-only
//               sidebar's box (width, edge, page card, pills) with the same
//               glow pixels behind it, day, night, right, right to left.
//   glow-edge   #267 (hune/qa-glow.ts): icons only, a coloured space: the
//               pixels either side of the column's edge at the foot match.
//   urlbar-panel, folder-pill, folder-fold, sidebar-drag, narrow-state
//               Thomas's RC14b test (RC15, hune/qa-rc15.ts): one outline
//               round the Ctrl+T field and its results, the selected row's
//               fill even and rounded (F1); the selected pill in an open
//               folder a loose tab's pill (F2a); a folded folder holding the
//               selected tab one plate with it, every frame (F2b); the sidebar's
//               edge dragged narrow folds to icons only and pulled brings
//               it back, never stuck; the narrow-window rule an overlay the
//               user can always leave (F3).
//   folder-whole  Thomas's RC15 test (RC16, hune/qa-rc16.ts): a folder in
//               the full sidebar is one plate, open or folded, read from
//               painted pixels: every row from a loose pill's start edge to
//               its end edge with no hole, unbroken down both sides, the
//               selected pill a loose one; the folder made from the panel's
//               "New folder" and folded by a click, as Thomas did (shot 74).
//   ctrltab-ring  the Ctrl+Tab panel and the list of all tabs on the CI screen:
//               one ring line on each side of the panel, none around the
//               selected tile, clear of the ring, no halo on the words.
//   rule-field-gap, rule-hover-status, rule-motion-settles  the checkable
//               rules of gecko/docs/design-rules.md (hune/qa-rules.ts):
//               8 px between a field and its neighbour, hover controls
//               never over a status badge (B7), nothing hidden after its
//               motion.
//   rc14-import-icons, rc14-space-wheel, rc14-settings-column  Thomas's
//               RC13 test, pages (hune/qa-rc14pages.ts): the Icons row a
//               ticked row of the import list before the import, fetching
//               after the bookmarks and only when ticked, controls flush
//               right and the mark in the checkbox's place; the gradient's colour wheel and
//               its dots; settings results in the section's column.
//   rc16-tour-close, rc16-import-back  Thomas's RC15 test, first-run tour
//               (hune/qa-rc16pages.ts): closing the tour's window at the
//               first step, after a browser is chosen and at the last step
//               sets Hune up as "Open Hune" would and imports nothing; run
//               again and closed, the spaces stay; "Change browser" and Back
//               on the import step, a wrong browser then the right one, each
//               imported once.
//   rc17-space-picker, rc17-history-panel, rc17-default-bookmarks,
//   rc17-site-panel  Thomas's RC16 test, pages (hune/qa-rc17pages.ts): a
//               colour wheel and a brightness slider wherever the space
//               card shows its hex field; the History submenu's list down
//               to its footer with no row cut; no default bookmarks at any
//               start or from an import; the site panel's shots.
//   sidebar-drag-live, zoom-pan-select  Thomas's RC15 test (RC16,
//               hune/qa-rc16.ts): the sidebar's edge dragged narrow folds
//               to icons only with the button still down and opens again
//               past the pull distance, no flicker, read and shot mid-drag;
//               a held press on an enlarged page pans and never selects,
//               drags or clicks, a plain click and the wheel still work.
//   rc17-spacing  Thomas's RC16 test (RC17, hune/qa-rc17spacing.ts): the
//               full sidebar's rows 4 px apart, a folder's plate as far
//               from its neighbours, the plate's inside and icons only as
//               they were; night and day shots.
//   panel-shortcuts   #281: SidebarController.show and toggle of History and
//               Bookmarks, Ctrl+H and Ctrl+J each end on one tab of Hune's
//               page, never the side panel; hune.sidebar.upstreamPanels
//               brings the panel back (hune/qa-shortcuts.ts).
//   fullscreen-keys  #137: in the window's full screen Ctrl+T and Ctrl+K bring
//               the window back and then act (the launcher's field is shown
//               and focused); Ctrl+L stays in full screen with the field
//               shown (hune/qa-rc17urlbar.ts).
//   urlbar-rest  #410: a text left unvalidated in the address field, and
//               the page's address, shield and tools still shown out of it
//               (hune/qa-urlbar-rest.ts).
//   launcher-loading  #436: Ctrl+T while a page loads: the floating field
//               holds only what is typed in it (hune/qa-launcher-loading.ts).
//   backup-thin  #411: 120 copies of tabs and spaces thinned at the next
//               start, and listed in days (hune/qa-backup-thin.ts).
//   backup-kill  #378: tabs and spaces found in a copy after Hune is killed
//               (hune/qa-backup-thin.ts).
//   urlbar-typed, zoom-pill-shown, icon-fade  Thomas's RC16 test (RC17,
//               hune/qa-rc17urlbar.ts): the address field and the words
//               typed in it painted sharp above their results in compact
//               mode and full screen; the zoom pill drawn at 90, 50 and
//               30 % and a click on it back to 100 %; icons that come and
//               go fade, sampled every frame.
//   zoom-relaunch  #357: a profile started again, its startup cache written:
//               the window and a second one opened in the session take
//               Ctrl+wheel and Ctrl+L (hune/qa-rc17urlbar.ts).
//   rc18-zoom-free, rc18-star-panel, rc18-fades, rc18-default-bookmarks,
//   rc18-site-panel  Thomas's RC17 test (RC18, hune/qa-rc18.ts), real
//               Windows input on CI: free zoom above 100 % from every
//               wheel shape; the star's panel open while the pointer goes
//               to it; icons that fade in and out, sampled every frame;
//               no Firefox default bookmark, from a Zen import either,
//               and the one-off cleanup; the site panel in French on one
//               line and one column.
//   notices     the notices of a tab (#154, hune/qa-notices.ts): two of them
//               are 16 px panel cards 12 px under the top of the page card
//               and 8 px apart, inside it, and the page card does not move;
//               day and night, shots.
//   fullscreen-notice  the notice a site gets in full screen (#136,
//               hune/qa-fullscreen.ts): raised with Firefox's own
//               PointerlockFsWarning.showFullScreen (no real page request:
//               a headless window aborts it); the notice fades in and out
//               frame by frame, slides, ends hidden (Firefox hides it on
//               transitionend), is a 16 px panel card at the top centre,
//               day and night, a fade only with reduced motion.
//   rc19-folder-fold, rc19-site-panel, rc19-private-icon  Thomas's RC18
//               test (RC19, hune/qa-rc19.ts): a folded folder holding the
//               selected tab shows nothing else of it in icons only; the
//               site panel's rows, buttons and back button small; the
//               private window's icon (hune.exe's group 5) Hune's own.
//   theme-dialogs  the dialogs Firefox draws in the window wear Hune's
//               design (hune/qa-theme-dialogs.ts): a site's alert and
//               prompt, HTTP sign-in, the print settings and clear data,
//               day and night: a 24 px card on the panels' surface, the
//               veil in the window's colour, Hune's type, the main button
//               in ink by day and sand at night, 32 px fields; shots.
//   theme-panels  the inside of Firefox's panels wears Hune's design
//               (hune/qa-theme-panels.ts): a site's location request and
//               the bookmark panel, day and night: Hune's type, 14 px
//               text, 32 px buttons and fields with 12 px radii, the main
//               button in ink by day and sand at night, no white field.
//   theme-notices  find in page is Hune's bar (hune/qa-theme-notices.ts),
//               day and night: docked at the bottom of the page across
//               its width (never floating over it), a 30 px field, options
//               as pills, the matches in Hune's dusk; shots.
//   theme-errors  the error pages and the last about: pages wear Hune's
//               design (hune/qa-theme-errors.ts), day and night: a refused
//               connection and the crashed tab's page at 22 % of the
//               height under an icon, buttons on the left;
//               about:about, about:processes, about:policies in Hune's
//               type; shots.
//   secure-failed  a connection refused on every cipher (#432): a sentence
//               and "Try again", buttons in line, "Go back" closes a tab a
//               link opened, room in the "Not secure" label; shots.
//   theme-media  a page's video controls, the picture-in-picture player
//               and the PDF viewer in Hune's colours (hune/qa-theme-media.ts),
//               day and night: the played part of the bar in dusk (read in
//               the capture), the player's close button and type, pdf.js's
//               toolbar and background; shots.
//   theme-security-dialogs  the certificate manager, the windows it opens
//               and the question for the primary password wear Hune's design
//               (hune/qa-theme-security.ts), day and night; shots.
//   newtab-click  New tab answers every real click in a row, the cursor left on
//               it, with the bookmarks bar and in compact mode (hune/qa-click.ts)
//   video-click  one click is one click (issue #196, hune/qa-click.ts), real
//               Windows clicks on CI: single clicks on a div and a playing
//               video, each toggling full screen on dblclick as YouTube
//               does, give one click of detail 1 each and no dblclick: in
//               the sidebar layout, each click bringing the window back
//               from behind another one, in compact mode, on a page
//               enlarged by Hune's zoom, and in full screen.
//   update-check-button  Settings' "Check" says it checks and what it found
//   update-popup  the in-app update end to end on a scratch copy (Windows,
//               hune/qa-update.ts): a local update server and a throwaway
//               key; a tampered manifest and a tampered file refused
//               quietly; the card's progress, notes and buttons, day and
//               night, English and French; only the changed files fetched;
//               "Restart to update" swaps them and the new Hune starts.
//   upgrade, upgrade-variants  a profile made by the previous release (the
//               latest published one, or --old <Hune folder>) opened by this
//               build loses nothing, now and after two restarts (Windows,
//               hune/qa-upgrade.ts).
//   docs-media  only with --only docs-media: the real browser, day and night,
//               saved as stills and frames for the README and the site
//               (hune/qa-media.ts); it never fails a run.
//   docs-video  only with --only docs-video (Windows CI): the real window
//               recorded with ffmpeg gdigrab at 30 fps while the real cursor
//               and keyboard drive it, one clip per feature
//               (hune/qa-video.ts); it fails only on a border line at an
//               edge of a clip.
//   zoom-pan    holding the left button pans a page enlarged by Hune's
//               zoom by the drag's distance; a click stays a click
//               (hune/qa-rc13pages.ts).
//   packs-download  only with --only packs-download, on a light build
//               (package.ts --packs): a local server stands in for
//               hune.packs.baseUrl (--packs-dir, default
//               _dist/hune-package/packs); the first start fetches every
//               pack file, the second finds WebGPU and asks for no pack.
//               Writes into the --bin folder (the per-user install).
//
// `step` runs any other command (installer smoke, string check...) and
// writes step-<name>.json with its exit code and the end of its output, so
// one report holds every step of the CI workflow.

import {
  checkLanguageShots,
  checkLinkStart,
  checkPaletteLanguage,
  checkSettingsSpaces,
  checkShiftTab,
} from "./qa-105bugs.ts";
import { checkSmallFaults } from "./qa-106faults.ts";
import * as path from "@std/path";
import { ALL_CHECKS, NAMED_ONLY, selectChecks, shardOf } from "./qa-presets.ts";
import { checkSessionSmoke } from "./qa-session.ts";
import {
  afterRetry,
  arg,
  type CheckResult,
  chromeNow,
  closeOtherTabs,
  consoleErrors,
  type Finding,
  firstFailures,
  measuredWeights,
  mergeReport,
  mergeShardArtifacts,
  openTab,
  OUT,
  poll,
  quit,
  ROOT,
  runCheck,
  setResultTag,
  type Severity,
  sleep,
  start,
  summaryMarkdown,
} from "./qa-core.ts";
import {
  checkFeatures,
  checkMedia,
  checkSleepingTitles,
} from "./qa-features.ts";
import {
  checkBookmarksLayout,
  checkFrameSeamless,
  checkLayoutMenu,
  checkStartupTheme,
} from "./qa-rc5chrome.ts";
import { checkOverlays } from "./qa-rc5overlays.ts";
import {
  checkCaptionCorner,
  checkChromeAlign,
  checkCompactKey,
  checkEdgeDistance,
  checkLongAddress,
  checkPopupTint,
  checkPrivate,
  checkRtlChrome,
  checkShortcuts,
  checkSidebarRight,
  checkUrlbarFocus,
  checkZoomPill,
} from "./qa-chrome.ts";
import { checkPopupWindow, checkSelectPopup } from "./qa-windows.ts";
import { checkClosedWindows } from "./qa-closed-windows.ts";
import { checkNewTab } from "./qa-newtab.ts";
import {
  checkNewTabBackground,
  checkNewTabLinks,
  checkNewTabPage,
} from "./qa-newtab-page.ts";
import { checkRc10Import } from "./qa-rc10a.ts";
import {
  checkRc13FieldGaps,
  checkRc13HistoryMenu,
  checkRc13ImportIcons,
  checkRc13SettingsSearch,
  checkRc13SpaceEditor,
  checkRc13Zoom,
  checkZoomPan,
} from "./qa-rc13pages.ts";
import {
  checkRc14ImportIcons,
  checkRc14SettingsColumn,
  checkRc14SpaceWheel,
} from "./qa-rc14pages.ts";
import { checkRc16ImportBack, checkRc16TourClose } from "./qa-rc16pages.ts";
import {
  checkRc17DefaultBookmarks,
  checkRc17HistoryPanel,
  checkRc17SitePanel,
  checkRc17SpacePicker,
} from "./qa-rc17pages.ts";
import {
  checkBookmarks,
  checkEnginesBrands,
  checkEnginesLogos,
  checkExtensionsEmptyCard,
  checkImportCardRing,
  checkImportExtensions,
  checkImportFavicons,
  checkImportIconsBudget,
  checkImportNames,
  checkImportProgress,
  checkLogoPlates,
  checkMigration,
  checkOnboarding,
  checkOnboardingFit,
  checkOnboardingLanguage,
  checkOnboardingRings,
  checkOnboardingSpaces,
} from "./qa-onboarding.ts";
import {
  checkImportAutofill,
  checkImportChromiumTabs,
  checkImportOperaBookmarks,
  checkImportVivaldiSpaces,
  checkImportZenSpaces,
} from "./qa-import-structure.ts";
import { checkImportChromiumHistory } from "./qa-import-history.ts";
import { checkPacks, checkPacksDownload } from "./qa-packs.ts";
import {
  checkPrivateFavicon,
  checkTranslationsName,
  checkUrlbarLoader,
} from "./qa-rc6pages.ts";
import { checkPages, checkRoutes, checkSelects } from "./qa-pages.ts";
import { checkNetError, checkPagesGlow } from "./qa-hunepages.ts";
import { checkUxPages } from "./qa-ux-pages.ts";
import { checkTestPage } from "./qa-testpage.ts";
import {
  checkNetwork,
  checkOffline,
  checkPrefs,
  checkPrelaunch,
  checkReminder,
} from "./qa-system.ts";

import {
  checkCompactTopbar,
  checkCtrlBCycle,
  checkFaviconsAuto,
  checkIconsOnlyReturn,
  checkNewtabIconPlate,
  checkPopupHover,
  checkRdmClose,
  checkResizeGaps,
  checkSidebarUrlbar,
  checkSitesTheme,
  checkWindowDefault,
} from "./qa-rc6layout.ts";
import { checkStartupFrames } from "./qa-startframes.ts";
import {
  checkCompactMargins,
  checkFolderCorners,
  checkSplitFullscreen,
  checkSplitHandles,
  checkSplitSymmetry,
} from "./qa-geometry.ts";
import {
  checkFolderSelected,
  checkFolderTabClose,
  checkSplitLayouts,
} from "./qa-rc10d.ts";
import { checkSplitTabs } from "./qa-splittabs.ts";
import { startGuard } from "./qa-sandbox.ts";
import {
  checkCompactReveal,
  checkContentMenu,
  checkExtensionsEmpty,
  checkIconsOnly,
  checkMenuHover,
  checkNewTabRow,
  checkSidebarResize,
  checkSpaceMenu,
  checkTabMenuContext,
} from "./qa-sidebar.ts";
import {
  checkAdblockUnpinned,
  checkNewTabUrl,
  checkNoDevUrls,
  checkRealFolders,
  checkSandboxDirs,
} from "./qa-startup.ts";
import { checkFolders } from "./qa-folders.ts";
import { checkTabSleep, checkTabSleepDraft } from "./qa-sleep.ts";
import { checkNeverSleep, checkNeverSleepRing } from "./qa-never-sleep.ts";
import { checkSettingsDialogs } from "./qa-settings-dialogs.ts";
import { checkPasswordLock } from "./qa-password-lock.ts";
import { checkPasswordsPage } from "./qa-passwords-page.ts";
import { checkSleepingTabs } from "./qa-sleeping-tabs.ts";
import { checkPagesAwake } from "./qa-pages-awake.ts";
import { checkModsTwoWindows } from "./qa-mods.ts";
import { checkSpaceDeleteData } from "./qa-space-delete.ts";
import {
  checkFoldersRc5,
  checkLauncherSearch,
  checkSleepIcon,
  checkTabFavicons,
} from "./qa-rc5tabs.ts";
import {
  checkExtensionIcons,
  checkLauncherLinks,
  checkPrivateExtensions,
  checkTranslatePage,
} from "./qa-small104.ts";
import { checkLauncherStill } from "./qa-launcher-still.ts";
import { checkLauncherLoading } from "./qa-launcher-loading.ts";
import { checkTranslateOffer } from "./qa-translate.ts";
import { checkMemoryParts } from "./qa-memory.ts";
import {
  checkSpacesButton,
  checkSpacesLocale,
  checkSpacesSwitcher,
  checkSpacesWindows,
  checkSpaceTint,
} from "./qa-spaces.ts";
import {
  checkSpaceSignin,
  checkSpaceSigninClear,
  checkSpaceSigninPrivate,
} from "./qa-signin.ts";
import { checkSitePanelHttp } from "./qa-site.ts";
import { checkSiteTools } from "./qa-sitetools.ts";
import {
  checkCompactStaysHidden,
  checkNavOverlap,
  checkSidebarHits,
} from "./qa-navoverlap.ts";
import { checkStreamUpload } from "./qa-stream-upload.ts";
import {
  checkFolderStays,
  checkSidebarRc6,
  checkSpaceEditor,
  checkTabsRc6,
  checkUndoToast,
} from "./qa-rc6sidebar.ts";
import { checkTabCloseDelay } from "./qa-close-delay.ts";
import { checkSigninKept } from "./qa-signin-kept.ts";
import { checkTabCloseLinger } from "./qa-tab-close.ts";
import { checkZoomSiteOwns } from "./qa-zoom-site.ts";
import { checkZoomDefault } from "./qa-zoom-default.ts";
import { checkBudget } from "./qa-budget.ts";
import { checkPrivateSurfaces } from "./qa-private.ts";
import { checkPrivateAllow } from "./qa-private-ext.ts";
import { checkExtSiteAccess } from "./qa-site-access.ts";
import {
  checkBlocker,
  checkBlockerLaunch,
  checkBlockerLists,
  checkBlockerTour,
  checkBlockerUblock,
} from "./qa-blocker.ts";
import { checkConsent } from "./qa-consent.ts";
import { checkBlockerVideo } from "./qa-blocker-video.ts";
import {
  checkPrivateSpaces,
  checkSpacesRc10,
  checkTabSearchSpace,
} from "./qa-rc10spaces.ts";
import {
  checkBookmarkIcons,
  checkCompactQuickSwitch,
  checkCompactRestore,
  checkCompactStart,
  checkExtensionsUnpinned,
  checkIconsMotion,
  checkReloadPlace,
  checkTabIconPlate,
  checkUrlbarOutline,
} from "./qa-rc10c.ts";
import {
  checkCompactFloat,
  checkCompactRings,
  checkLabelsAfterToggle,
  checkNarrowSidebar,
  checkSpaceArrow,
} from "./qa-rc13.ts";
import {
  checkCtrlTabRing,
  checkFolderBand,
  checkFolderDrop,
  checkFolderPlate,
  checkHistoryRule,
  checkIconsPeek,
  checkLabelsReveal,
  checkTopbarPush,
} from "./qa-rc14.ts";
import {
  checkFolderFold,
  checkFolderPill,
  checkNarrowState,
  checkSidebarDrag,
  checkUrlbarPanel,
} from "./qa-rc15.ts";
import { checkGlowEdge } from "./qa-glow.ts";
import { checkTabControls } from "./qa-tabctl.ts";
import { checkUxContrast, checkUxIcons, checkUxTargets } from "./qa-uxside.ts";
import { checkUxPeek, checkUxSpaces } from "./qa-uxspaces.ts";
import { checkFolderWhole } from "./qa-rc16.ts";
import { checkSidebarDragLive, checkZoomPanSelect } from "./qa-rc16misc.ts";
import { checkRc17Spacing } from "./qa-rc17spacing.ts";
import {
  checkRc18DefaultBookmarks,
  checkRc18Fades,
  checkRc18SitePanel,
  checkRc18StarPanel,
  checkRc18ZoomFree,
} from "./qa-rc18.ts";
import { checkDocsMatrix, checkDocsMedia } from "./qa-media.ts";
import { checkDocsVideo } from "./qa-video.ts";
import {
  checkRc19FolderFold,
  checkRc19PrivateIcon,
  checkRc19SitePanel,
} from "./qa-rc19.ts";
import { checkThemeDialogs } from "./qa-theme-dialogs.ts";
import { checkThemePanels } from "./qa-theme-panels.ts";
import { checkThemeNotices } from "./qa-theme-notices.ts";
import { checkThemeErrors } from "./qa-theme-errors.ts";
import { checkSecureFailed } from "./qa-secure-failed.ts";
import { checkThemeMedia } from "./qa-theme-media.ts";
import { checkUpdateCheckButton, checkUpdatePopup } from "./qa-update.ts";
import { checkNotices } from "./qa-notices.ts";
import { checkFullscreenNotice } from "./qa-fullscreen.ts";
import { checkUpgrade, checkUpgradeVariants } from "./qa-upgrade.ts";
import { checkThemeSecurityDialogs } from "./qa-theme-security.ts";
import { checkScaleWarning } from "./qa-scale-warning.ts";
import { checkPanelShortcuts } from "./qa-shortcuts.ts";
import { checkInterfaceScale } from "./qa-scale.ts";
import { checkNewTabClick, checkVideoClick } from "./qa-click.ts";
import {
  checkFullscreenKeys,
  checkIconFade,
  checkUrlbarTyped,
  checkZoomPillShown,
  checkZoomRelaunch,
} from "./qa-rc17urlbar.ts";
import { checkUrlbarIcons } from "./qa-urlbar-icons.ts";
import { checkUrlbarRest } from "./qa-urlbar-rest.ts";
import { checkBackupKill, checkBackupThin } from "./qa-backup-thin.ts";
import {
  checkRuleFieldGap,
  checkRuleHoverStatus,
  checkRuleMotionSettles,
} from "./qa-rules.ts";
export * from "./qa-core.ts";
export * from "./qa-startup.ts";
export * from "./qa-pages.ts";
export * from "./qa-onboarding.ts";
export * from "./qa-features.ts";
export * from "./qa-system.ts";
export * from "./qa-packs.ts";
export * from "./qa-newtab.ts";
import {
  checkGlobalTint,
  checkLoadingClean,
  checkMica,
  checkReduceTransparency,
  checkSpaceColour,
} from "./qa-theme.ts";
import { checkImportSignins } from "./qa-import-signins.ts";
import { checkImportContainers } from "./qa-import-containers.ts";
import { checkImportProviders } from "./qa-import-providers.ts";
export * from "./qa-theme.ts";
export * from "./qa-sidebar.ts";
export * from "./qa-chrome.ts";
export * from "./qa-folders.ts";
export * from "./qa-sleep.ts";
export * from "./qa-never-sleep.ts";
export * from "./qa-sleeping-tabs.ts";
export * from "./qa-pages-awake.ts";
export * from "./qa-mods.ts";
export * from "./qa-space-delete.ts";
export * from "./qa-rc5tabs.ts";
export * from "./qa-rc6sidebar.ts";
export * from "./qa-spaces.ts";
export * from "./qa-site.ts";
export * from "./qa-budget.ts";
export * from "./qa-rc6pages.ts";
export * from "./qa-testpage.ts";
export * from "./qa-geometry.ts";
export * from "./qa-private.ts";
export * from "./qa-private-ext.ts";
export * from "./qa-site-access.ts";
export * from "./qa-blocker.ts";
export * from "./qa-blocker-video.ts";
export * from "./qa-rc10spaces.ts";
export * from "./qa-rc10c.ts";
export * from "./qa-rc13.ts";
export * from "./qa-rc14.ts";
export * from "./qa-rc15.ts";
export * from "./qa-rc16.ts";
export * from "./qa-rc16misc.ts";
export * from "./qa-rc17spacing.ts";
export * from "./qa-rc17urlbar.ts";
export * from "./qa-urlbar-rest.ts";
export * from "./qa-launcher-loading.ts";
export * from "./qa-backup-thin.ts";
export * from "./qa-scale.ts";
export * from "./qa-rc18.ts";
export * from "./qa-rc19.ts";
export * from "./qa-theme-dialogs.ts";
export * from "./qa-theme-panels.ts";
export * from "./qa-theme-notices.ts";
export * from "./qa-theme-errors.ts";
export * from "./qa-secure-failed.ts";
export * from "./qa-theme-media.ts";
export * from "./qa-theme-security.ts";
export * from "./qa-update.ts";
export * from "./qa-notices.ts";
export * from "./qa-fullscreen.ts";
export * from "./qa-upgrade.ts";
export * from "./qa-click.ts";
export * from "./qa-rules.ts";

/** Runs a command once and describes it as a check result. */
async function stepOnce(
  name: string,
  severity: Severity,
  cmd: string[],
): Promise<CheckResult> {
  const t0 = Date.now();
  let code = 1;
  let text = "";
  try {
    const out = await new Deno.Command(cmd[0], {
      args: cmd.slice(1),
      stdout: "piped",
      stderr: "piped",
    }).output();
    code = out.code;
    text = new TextDecoder().decode(out.stdout) +
      new TextDecoder().decode(out.stderr);
  } catch (e) {
    text = String(e);
  }
  console.log(text);
  const tail = text.split(/\r?\n/).filter((l) => l.trim()).slice(-60);
  return {
    check: name,
    ok: code === 0,
    seconds: (Date.now() - t0) / 1000,
    details: { command: cmd.join(" "), exitCode: code, output: tail },
    findings: code === 0 ? [] : [{
      check: name,
      what: `${name} failed (exit ${code})`,
      error: tail.filter((l) =>
        /FAIL|ERROR|error|differ|left|Exception/i.test(l)
      )
        .slice(-15).join("\n") || tail.slice(-15).join("\n"),
      severity,
    }],
  };
}

/**
 * Runs a command and writes step-<name>.json (CI steps in the report). With
 * `retry`, a failure is run once more after RETRY_PAUSE_MS: a pass then is
 * recorded as flaky (green, first failure kept), a second failure stays red.
 */
export const RETRY_PAUSE_MS = 15_000;

async function runStep(
  name: string,
  severity: Severity,
  cmd: string[],
  retry = false,
): Promise<number> {
  let result = await stepOnce(name, severity, cmd);
  if (!result.ok && retry) {
    console.log(`[qa] step ${name} failed: run again once`);
    await sleep(RETRY_PAUSE_MS);
    result = afterRetry(result, await stepOnce(name, severity, cmd));
    // Visible on the run's page, not only in the report (ci-rules.md).
    const line = result.ok
      ? `${name} failed, then passed when run again: flaky`
      : `${name} failed twice`;
    console.log(`::warning title=${name}::${line}`);
    const summary = Deno.env.get("GITHUB_STEP_SUMMARY");
    if (summary) {
      Deno.writeTextFileSync(summary, `- \`${name}\`: ${line}\n`, {
        append: true,
      });
    }
  }
  Deno.writeTextFileSync(
    path.join(OUT, `step-${name}.json`),
    JSON.stringify(result, null, 2),
  );
  return result.ok ? 0 : 1;
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  Deno.mkdirSync(OUT, { recursive: true });
  if (Deno.args[0] === "merge-shards") {
    const n = mergeShardArtifacts(path.resolve(Deno.args[1]), OUT);
    console.log(`[qa] merged ${n} file(s) from ${Deno.args[1]}`);
    Deno.exit(0);
  }
  if (Deno.args[0] === "report") {
    const report = mergeReport(OUT);
    Deno.writeTextFileSync(
      path.join(OUT, "qa-report.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(
      `[qa] report: ${report.checks.length} check(s), ${report.findings.length} finding(s) -> ${
        path.join(OUT, "qa-report.json")
      }`,
    );
    for (const x of report.findings) {
      console.log(
        `  [${x.severity}] ${x.check}: ${x.what}${
          x.where ? ` (${x.where})` : ""
        }`,
      );
    }
    for (const name of report.flaky) {
      console.log(`  [flaky] ${name}: failed, then passed when run again`);
      for (const x of report.checks.filter((c) => c.check === name)) {
        for (const first of firstFailures(x)) {
          console.log(`    first try: ${first.what}: ${first.error ?? ""}`);
        }
      }
    }
    // The CI job summary (GITHUB_STEP_SUMMARY), or --summary <file>.
    const summary = arg("--summary", Deno.env.get("GITHUB_STEP_SUMMARY") ?? "");
    if (summary) {
      Deno.writeTextFileSync(summary, summaryMarkdown(report) + "\n", {
        append: true,
      });
    }
    Deno.exit(report.ok ? 0 : 1);
  }
  if (Deno.args[0] === "weights") {
    // qa-weights.json from the run in --out (the shard plan of the next run).
    const file = new URL("./qa-weights.json", import.meta.url);
    const old = JSON.parse(Deno.readTextFileSync(file));
    const next = measuredWeights(old, mergeReport(OUT).checks, ALL_CHECKS);
    Deno.writeTextFileSync(file, JSON.stringify(next));
    console.log(
      `[qa] ${path.fromFileUrl(file)}: ${Object.keys(next).length} weights`,
    );
    Deno.exit(0);
  }
  if (Deno.args[0] === "step") {
    const dash = Deno.args.indexOf("--");
    const cmd = Deno.args.slice(dash + 1);
    if (dash < 0 || !cmd.length) {
      throw new Error("step <name> <severity> [--retry] -- <command...>");
    }
    const retry = Deno.args.slice(0, dash).includes("--retry");
    Deno.exit(
      await runStep(Deno.args[1], Deno.args[2] as Severity, cmd, retry),
    );
  }
  const bin = path.resolve(arg("--bin", ""));
  if (!Deno.args.includes("--bin")) throw new Error("--bin <Hune folder>");
  let only = selectChecks(
    arg("--only", ""),
    arg("--preset", ""),
    ALL_CHECKS,
    [...NAMED_ONLY, "docs-media", "docs-matrix", "docs-video"],
  );
  const shard = arg("--shard", "");
  if (shard) {
    const [k, n] = shard.split("/").map(Number);
    only = shardOf(only, k, n);
    console.log(`[qa] shard ${shard}: ${only.join(",")}`);
  }
  const langs = arg("--langs", "en-US,fr,de").split(",");
  const themes = arg("--themes", "day,night").split(",");
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  const realGuard = await startGuard();
  let failed = 0;
  type CheckFn = (
    d: Record<string, unknown>,
    f: Finding[],
  ) => Promise<string | void>;
  const toRetry: Array<[string, CheckFn, CheckResult, string]> = [];
  // --tag t and --times k (measuring a flake on the CI, ci-rules.md): every
  // chosen check runs k times, its results named <check>@t.1 ... @t.k.
  const tag = arg("--tag", "");
  const times = Math.max(1, Number(arg("--times", "1")));
  let runTag = tag;
  const go = async (name: string, fn: CheckFn) => {
    if (!only.includes(name)) return;
    setResultTag(runTag);
    const r = await runCheck(name, fn);
    if (!r.ok && !r.skipped) toRetry.push([name, fn, r, runTag]);
  };
  const pass = async () => {
    await go("pages", (d, f) => checkPages(bin, langs, themes, d, f));
    await go("onboarding", (d, f) => checkOnboarding(bin, d, f));
    await go("onboarding-fit", (d, f) => checkOnboardingFit(bin, d, f));
    await go("import-progress", (d, f) => checkImportProgress(bin, d, f));
    await go("import-autofill", (d, f) => checkImportAutofill(bin, d, f));
    await go("import-zen-spaces", (d, f) => checkImportZenSpaces(bin, d, f));
    await go(
      "import-vivaldi-spaces",
      (d, f) => checkImportVivaldiSpaces(bin, d, f),
    );
    await go(
      "import-chromium-tabs",
      (d, f) => checkImportChromiumTabs(bin, d, f),
    );
    await go(
      "import-opera-bookmarks",
      (d, f) => checkImportOperaBookmarks(bin, d, f),
    );
    await go(
      "import-chromium-history",
      (d, f) => checkImportChromiumHistory(bin, d, f),
    );
    await go("import-favicons", (d, f) => checkImportFavicons(bin, d, f));
    await go("rc10-import", (d, f) => checkRc10Import(bin, d, f));
    await go(
      "import-icons-budget",
      (d, f) => checkImportIconsBudget(bin, d, f),
    );
    await go("import-extensions", (d, f) => checkImportExtensions(bin, d, f));
    await go("logo-plates", (d, f) => checkLogoPlates(bin, d, f));
    await go("import-card-ring", (d, f) => checkImportCardRing(bin, d, f));
    await go("import-names", (d, f) => checkImportNames(bin, d, f));
    await go("import-signins", (d, f) => checkImportSignins(bin, d, f));
    await go("import-providers", (d, f) => checkImportProviders(bin, d, f));
    await go(
      "import-containers",
      (d, f) => checkImportContainers(bin, d, f),
    );
    await go("onboarding-rings", (d, f) => checkOnboardingRings(bin, d, f));
    await go("urlbar-loader", (d, f) => checkUrlbarLoader(bin, d, f));
    await go("translations-name", (d, f) => checkTranslationsName(bin, d, f));
    await go("private-favicon", (d, f) => checkPrivateFavicon(bin, d, f));
    await go("test-page", (d, f) => checkTestPage(bin, d, f));
    await go("engines-logos", (d, f) => checkEnginesLogos(bin, d, f));
    await go("engines-brands", (d, f) => checkEnginesBrands(bin, d, f));
    await go("onboarding-spaces", (d, f) => checkOnboardingSpaces(bin, d, f));
    await go(
      "onboarding-language",
      (d, f) => checkOnboardingLanguage(bin, d, f),
    );
    await go("bookmarks", (d, f) => checkBookmarks(bin, d, f));
    await go("features", (d, f) => checkFeatures(bin, d, f));
    await go("budget", (d, f) => checkBudget(bin, d, f));
    await go(
      "reduce-transparency",
      (d, f) => checkReduceTransparency(bin, d, f),
    );
    await go("sleeping-titles", (d, f) => checkSleepingTitles(bin, d, f));
    await go("routes", (d, f) => checkRoutes(bin, d, f));
    await go("selects", (d, f) => checkSelects(bin, d, f));
    await go("offline", (d, f) => checkOffline(bin, d, f));
    await go("reminder", (d, f) => checkReminder(bin, d, f));
    await go("prefs", (d, f) => checkPrefs(bin, d, f));
    await go("migration", (d, f) => checkMigration(bin, d, f));
    await go("newtab", (d, f) => checkNewTab(bin, d, f));
    await go("newtab-url", (d, f) => checkNewTabUrl(bin, d, f));
    await go("newtab-links", (d, f) => checkNewTabLinks(bin, d, f));
    await go("newtab-page", (d, f) => checkNewTabPage(bin, d, f));
    await go(
      "newtab-background",
      (d, f) => checkNewTabBackground(bin, d, f),
    );
    await go("no-dev-urls", (d, f) => checkNoDevUrls(bin, d, f));
    await go("adblock-unpinned", (d, f) => checkAdblockUnpinned(bin, d, f));
    await go("sandbox-dirs", (d, f) => checkSandboxDirs(bin, d, f));
    await go("pages-glow", (d, f) => checkPagesGlow(bin, d, f));
    await go("neterror", (d, f) => checkNetError(bin, d, f));
    await go("ux-pages", (d, f) => checkUxPages(bin, d, f));
    await go("ext-empty-card", (d, f) => checkExtensionsEmptyCard(bin, d, f));
    await go("long-address", (d, f) => checkLongAddress(bin, d, f));
    await go("urlbar-focus", (d, f) => checkUrlbarFocus(bin, d, f));
    await go("popup-tint", (d, f) => checkPopupTint(bin, d, f));
    await go("popup-window", (d, f) => checkPopupWindow(bin, d, f));
    await go("select-popup", (d, f) => checkSelectPopup(bin, d, f));
    await go("closed-windows", (d, f) => checkClosedWindows(bin, d, f));
    await go("caption-corner", (d, f) => checkCaptionCorner(bin, d, f));
    await go("private", (d, f) => checkPrivate(bin, d, f));
    await go("private-surfaces", (d, f) => checkPrivateSurfaces(bin, d, f));
    await go("private-allow", (d, f) => checkPrivateAllow(bin, d, f));
    await go("ext-site-access", (d, f) => checkExtSiteAccess(bin, d, f));
    await go("blocker", (d, f) => checkBlocker(bin, d, f));
    await go("consent", (d, f) => checkConsent(bin, d, f));
    await go("blocker-launch", (d, f) => checkBlockerLaunch(bin, d, f));
    await go("blocker-lists", (d, f) => checkBlockerLists(bin, d, f));
    await go("blocker-tour", (d, f) => checkBlockerTour(bin, d, f));
    await go("blocker-ublock", (d, f) => checkBlockerUblock(bin, d, f));
    await go("blocker-video", (d, f) => checkBlockerVideo(bin, d, f));
    await go("spaces-rc10", (d, f) => checkSpacesRc10(bin, d, f));
    await go("private-spaces", (d, f) => checkPrivateSpaces(bin, d, f));
    await go("tab-search-space", (d, f) => checkTabSearchSpace(bin, d, f));
    await go("zoom-pill", (d, f) => checkZoomPill(bin, d, f));
    await go("shortcuts", (d, f) => checkShortcuts(bin, d, f));
    await go("compact-key", (d, f) => checkCompactKey(bin, d, f));
    await go("rtl-chrome", (d, f) => checkRtlChrome(bin, d, f));
    await go("chrome-align", (d, f) => checkChromeAlign(bin, d, f));
    await go("sidebar-right", (d, f) => checkSidebarRight(bin, d, f));
    await go("edge-distance", (d, f) => checkEdgeDistance(bin, d, f));
    await go("media", (d, f) => checkMedia(bin, d, f));
    await go("compact-reveal", (d, f) => checkCompactReveal(bin, d, f));
    await go("icons-only-geometry", (d, f) => checkIconsOnly(bin, d, f));
    await go("sidebar-resize", (d, f) => checkSidebarResize(bin, d, f));
    await go("tab-menu-context", (d, f) => checkTabMenuContext(bin, d, f));
    await go("content-menu", (d, f) => checkContentMenu(bin, d, f));
    await go("newtab-row", (d, f) => checkNewTabRow(bin, d, f));
    await go("space-menu", (d, f) => checkSpaceMenu(bin, d, f));
    await go("menu-hover", (d, f) => checkMenuHover(bin, d, f));
    await go("extensions-empty", (d, f) => checkExtensionsEmpty(bin, d, f));
    await go("link-start", (d, f) => checkLinkStart(bin, d, f));
    await go("shift-tab", (d, f) => checkShiftTab(bin, d, f));
    await go("palette-language", (d, f) => checkPaletteLanguage(bin, d, f));
    await go("language-shots", (d, f) => checkLanguageShots(bin, d, f));
    await go("small-faults", (d, f) => checkSmallFaults(bin, d, f));
    await go("settings-spaces", (d, f) => checkSettingsSpaces(bin, d, f));
    await go("folders", (d, f) => checkFolders(bin, d, f));
    await go("tab-sleep", (d, f) => checkTabSleep(bin, d, f));
    await go("tab-sleep-draft", (d, f) => checkTabSleepDraft(bin, d, f));
    await go("never-sleep", (d, f) => checkNeverSleep(bin, d, f));
    await go("mods-two-windows", (d, f) => checkModsTwoWindows(bin, d, f));
    await go("space-delete-data", (d, f) => checkSpaceDeleteData(bin, d, f));
    await go("never-sleep-ring", (d, f) => checkNeverSleepRing(bin, d, f));
    await go("settings-dialogs", (d, f) => checkSettingsDialogs(bin, d, f));
    await go("password-lock", (d, f) => checkPasswordLock(bin, d, f));
    await go("passwords-page", (d, f) => checkPasswordsPage(bin, d, f));
    await go("sleeping-tabs", (d, f) => checkSleepingTabs(bin, d, f));
    await go("pages-awake", (d, f) => checkPagesAwake(bin, d, f));
    await go("folders-rc5", (d, f) => checkFoldersRc5(bin, d, f));
    await go("folder-kept", (d, f) => checkFolderStays(bin, d, f));
    await go("sidebar-rc6", (d, f) => checkSidebarRc6(bin, d, f));
    await go("space-editor", (d, f) => checkSpaceEditor(bin, d, f));
    await go("tabs-rc6", (d, f) => checkTabsRc6(bin, d, f));
    await go("undo-toast", (d, f) => checkUndoToast(bin, d, f));
    await go("sleep-icon", (d, f) => checkSleepIcon(bin, d, f));
    await go("tab-favicons", (d, f) => checkTabFavicons(bin, d, f));
    await go("launcher-search", (d, f) => checkLauncherSearch(bin, d, f));
    await go("launcher-links", (d, f) => checkLauncherLinks(bin, d, f));
    await go("launcher-still", (d, f) => checkLauncherStill(bin, d, f));
    await go("launcher-loading", (d, f) => checkLauncherLoading(bin, d, f));
    await go("translate-page", (d, f) => checkTranslatePage(bin, d, f));
    await go("translate-offer", (d, f) => checkTranslateOffer(bin, d, f));
    await go("memory-parts", (d, f) => checkMemoryParts(bin, d, f));
    await go("extensions-icons", (d, f) => checkExtensionIcons(bin, d, f));
    await go(
      "private-extensions",
      (d, f) => checkPrivateExtensions(bin, d, f),
    );
    await go("spaces-locale", (d, f) => checkSpacesLocale(bin, d, f));
    await go("spaces-windows", (d, f) => checkSpacesWindows(bin, d, f));
    await go("space-signin", (d, f) => checkSpaceSignin(bin, d, f));
    await go(
      "space-signin-clear",
      (d, f) => checkSpaceSigninClear(bin, d, f),
    );
    await go(
      "space-signin-private",
      (d, f) => checkSpaceSigninPrivate(bin, d, f),
    );
    await go("spaces-switcher", (d, f) => checkSpacesSwitcher(bin, d, f));
    await go("spaces-button", (d, f) => checkSpacesButton(bin, d, f));
    await go("space-tint", (d, f) => checkSpaceTint(bin, d, f));
    await go("layout-menu", (d, f) => checkLayoutMenu(bin, d, f));
    await go("frame-seamless", (d, f) => checkFrameSeamless(bin, d, f));
    await go("startup-theme", (d, f) => checkStartupTheme(bin, d, f));
    await go("bookmarks-layout", (d, f) => checkBookmarksLayout(bin, d, f));
    await go("overlays", (d, f) => checkOverlays(bin, d, f));
    await go("ctrlb-cycle", (d, f) => checkCtrlBCycle(bin, d, f));
    await go("icons-only-return", (d, f) => checkIconsOnlyReturn(bin, d, f));
    await go("compact-topbar", (d, f) => checkCompactTopbar(bin, d, f));
    await go("sidebar-urlbar", (d, f) => checkSidebarUrlbar(bin, d, f));
    await go("window-default", (d, f) => checkWindowDefault(bin, d, f));
    await go("resize-gaps", (d, f) => checkResizeGaps(bin, d, f));
    await go("rdm-close", (d, f) => checkRdmClose(bin, d, f));
    await go("newtab-icon-plate", (d, f) => checkNewtabIconPlate(bin, d, f));
    await go("favicons-auto", (d, f) => checkFaviconsAuto(bin, d, f));
    await go("popup-hover", (d, f) => checkPopupHover(bin, d, f));
    await go("sites-theme", (d, f) => checkSitesTheme(bin, d, f));
    await go("startup-frames", (d, f) => checkStartupFrames(bin, d, f));
    await go("site-panel-http", (d, f) => checkSitePanelHttp(bin, d, f));
    await go("site-tools", (d, f) => checkSiteTools(bin, d, f));
    await go("nav-overlap", (d, f) => checkNavOverlap(bin, d, f));
    await go("sidebar-hits", (d, f) => checkSidebarHits(bin, d, f));
    await go(
      "compact-stays-hidden",
      (d, f) => checkCompactStaysHidden(bin, d, f),
    );
    await go("stream-upload", (d, f) => checkStreamUpload(bin, d, f));
    await go("compact-margins", (d, f) => checkCompactMargins(bin, d, f));
    await go("split-handles", (d, f) => checkSplitHandles(bin, d, f));
    await go("split-symmetry", (d, f) => checkSplitSymmetry(bin, d, f));
    await go("split-fullscreen", (d, f) => checkSplitFullscreen(bin, d, f));
    await go("folder-corners", (d, f) => checkFolderCorners(bin, d, f));
    await go("urlbar-outline", (d, f) => checkUrlbarOutline(bin, d, f));
    await go("compact-start", (d, f) => checkCompactStart(bin, d, f));
    await go("compact-restore", (d, f) => checkCompactRestore(bin, d, f));
    await go("reload-place", (d, f) => checkReloadPlace(bin, d, f));
    await go("icons-motion", (d, f) => checkIconsMotion(bin, d, f));
    await go(
      "compact-quick-switch",
      (d, f) => checkCompactQuickSwitch(bin, d, f),
    );
    await go("tab-icon-plate", (d, f) => checkTabIconPlate(bin, d, f));
    await go(
      "extensions-unpinned",
      (d, f) => checkExtensionsUnpinned(bin, d, f),
    );
    await go("bookmark-icons", (d, f) => checkBookmarkIcons(bin, d, f));
    await go("folder-tab-close", (d, f) => checkFolderTabClose(bin, d, f));
    await go("folder-selected", (d, f) => checkFolderSelected(bin, d, f));
    await go("split-layouts", (d, f) => checkSplitLayouts(bin, d, f));
    await go("split-tabs", (d, f) => checkSplitTabs(bin, d, f));
    await go(
      "labels-after-toggle",
      (d, f) => checkLabelsAfterToggle(bin, d, f),
    );
    await go("space-arrow", (d, f) => checkSpaceArrow(bin, d, f));
    await go("narrow-sidebar", (d, f) => checkNarrowSidebar(bin, d, f));
    await go("compact-rings", (d, f) => checkCompactRings(bin, d, f));
    await go("compact-float", (d, f) => checkCompactFloat(bin, d, f));
    await go("rule-field-gap", (d, f) => checkRuleFieldGap(bin, d, f));
    await go("rule-hover-status", (d, f) => checkRuleHoverStatus(bin, d, f));
    await go(
      "rule-motion-settles",
      (d, f) => checkRuleMotionSettles(bin, d, f),
    );
    await go("rc13-import-icons", (d, f) => checkRc13ImportIcons(bin, d, f));
    await go("rc13-field-gaps", (d, f) => checkRc13FieldGaps(bin, d, f));
    await go("rc13-space-editor", (d, f) => checkRc13SpaceEditor(bin, d, f));
    await go(
      "rc13-settings-search",
      (d, f) => checkRc13SettingsSearch(bin, d, f),
    );
    await go("rc13-history-menu", (d, f) => checkRc13HistoryMenu(bin, d, f));
    await go("rc13-zoom", (d, f) => checkRc13Zoom(bin, d, f));
    await go("zoom-pan", (d, f) => checkZoomPan(bin, d, f));
    await go("labels-reveal", (d, f) => checkLabelsReveal(bin, d, f));
    await go("tab-close-delay", (d, f) => checkTabCloseDelay(bin, d, f));
    await go("tab-close-linger", (d, f) => checkTabCloseLinger(bin, d, f));
    await go("signin-kept", (d, f) => checkSigninKept(bin, d, f));
    await go("folder-plate", (d, f) => checkFolderPlate(bin, d, f));
    await go("folder-band", (d, f) => checkFolderBand(bin, d, f));
    await go("topbar-push", (d, f) => checkTopbarPush(bin, d, f));
    await go("icons-peek", (d, f) => checkIconsPeek(bin, d, f));
    await go("glow-edge", (d, f) => checkGlowEdge(bin, d, f));
    await go("tab-controls", (d, f) => checkTabControls(bin, d, f));
    await go("sidebar-ux-icons", (d, f) => checkUxIcons(bin, d, f));
    await go("sidebar-ux-contrast", (d, f) => checkUxContrast(bin, d, f));
    await go("sidebar-ux-targets", (d, f) => checkUxTargets(bin, d, f));
    await go("sidebar-ux-spaces", (d, f) => checkUxSpaces(bin, d, f));
    await go("compact-ux-peek", (d, f) => checkUxPeek(bin, d, f));
    await go("ctrltab-ring", (d, f) => checkCtrlTabRing(bin, d, f));
    await go("folder-drop", (d, f) => checkFolderDrop(bin, d, f));
    await go("history-rule", (d, f) => checkHistoryRule(bin, d, f));
    await go("urlbar-panel", (d, f) => checkUrlbarPanel(bin, d, f));
    await go("folder-pill", (d, f) => checkFolderPill(bin, d, f));
    await go("folder-fold", (d, f) => checkFolderFold(bin, d, f));
    await go("folder-whole", (d, f) => checkFolderWhole(bin, d, f));
    await go("sidebar-drag", (d, f) => checkSidebarDrag(bin, d, f));
    await go("narrow-state", (d, f) => checkNarrowState(bin, d, f));
    await go("sidebar-drag-live", (d, f) => checkSidebarDragLive(bin, d, f));
    await go("zoom-pan-select", (d, f) => checkZoomPanSelect(bin, d, f));
    await go("rc17-spacing", (d, f) => checkRc17Spacing(bin, d, f));
    await go("urlbar-typed", (d, f) => checkUrlbarTyped(bin, d, f));
    await go("urlbar-icons", (d, f) => checkUrlbarIcons(bin, d, f));
    await go("urlbar-rest", (d, f) => checkUrlbarRest(bin, d, f));
    await go("backup-thin", (d, f) => checkBackupThin(bin, d, f));
    await go("backup-kill", (d, f) => checkBackupKill(bin, d, f));
    await go("fullscreen-keys", (d, f) => checkFullscreenKeys(bin, d, f));
    await go("zoom-pill-shown", (d, f) => checkZoomPillShown(bin, d, f));
    await go("zoom-relaunch", (d, f) => checkZoomRelaunch(bin, d, f));
    await go("icon-fade", (d, f) => checkIconFade(bin, d, f));
    await go("interface-scale", (d, f) => checkInterfaceScale(bin, d, f));
    await go("scale-warning", (d, f) => checkScaleWarning(bin, d, f));
    await go("panel-shortcuts", (d, f) => checkPanelShortcuts(bin, d, f));
    await go("rc14-import-icons", (d, f) => checkRc14ImportIcons(bin, d, f));
    await go("rc14-space-wheel", (d, f) => checkRc14SpaceWheel(bin, d, f));
    await go(
      "rc14-settings-column",
      (d, f) => checkRc14SettingsColumn(bin, d, f),
    );
    await go("rc16-tour-close", (d, f) => checkRc16TourClose(bin, d, f));
    await go("rc16-import-back", (d, f) => checkRc16ImportBack(bin, d, f));
    await go("rc17-space-picker", (d, f) => checkRc17SpacePicker(bin, d, f));
    await go("rc17-history-panel", (d, f) => checkRc17HistoryPanel(bin, d, f));
    await go(
      "rc17-default-bookmarks",
      (d, f) => checkRc17DefaultBookmarks(bin, d, f),
    );
    await go("rc17-site-panel", (d, f) => checkRc17SitePanel(bin, d, f));
    await go("rc18-zoom-free", (d, f) => checkRc18ZoomFree(bin, d, f));
    await go("zoom-site-owns", (d, f) => checkZoomSiteOwns(bin, d, f));
    await go("zoom-default", (d, f) => checkZoomDefault(bin, d, f));
    await go("rc18-star-panel", (d, f) => checkRc18StarPanel(bin, d, f));
    await go("rc18-fades", (d, f) => checkRc18Fades(bin, d, f));
    await go(
      "rc18-default-bookmarks",
      (d, f) => checkRc18DefaultBookmarks(bin, d, f),
    );
    await go("rc18-site-panel", (d, f) => checkRc18SitePanel(bin, d, f));
    await go("rc19-folder-fold", (d, f) => checkRc19FolderFold(bin, d, f));
    await go("rc19-site-panel", (d, f) => checkRc19SitePanel(bin, d, f));
    await go("rc19-private-icon", (d, f) => checkRc19PrivateIcon(bin, d, f));
    await go("theme-dialogs", (d, f) => checkThemeDialogs(bin, d, f));
    await go("theme-panels", (d, f) => checkThemePanels(bin, d, f));
    await go("theme-notices", (d, f) => checkThemeNotices(bin, d, f));
    await go("theme-errors", (d, f) => checkThemeErrors(bin, d, f));
    await go("secure-failed", (d, f) => checkSecureFailed(bin, d, f));
    await go("theme-media", (d, f) => checkThemeMedia(bin, d, f));
    await go(
      "theme-security-dialogs",
      (d, f) => checkThemeSecurityDialogs(bin, d, f),
    );
    await go("newtab-click", (d, f) => checkNewTabClick(bin, d, f));
    await go("video-click", (d, f) => checkVideoClick(bin, d, f));
    await go("update-popup", (d, f) => checkUpdatePopup(bin, d, f));
    await go("notices", (d, f) => checkNotices(bin, d, f));
    await go("fullscreen-notice", (d, f) => checkFullscreenNotice(bin, d, f));
    await go(
      "update-check-button",
      (d, f) => checkUpdateCheckButton(bin, d, f),
    );
    await go("upgrade", (d, f) => checkUpgrade(bin, d, f));
    await go("upgrade-variants", (d, f) => checkUpgradeVariants(bin, d, f));
    await go("docs-media", (d, f) => checkDocsMedia(bin, d, f));
    await go("docs-matrix", (d, f) => checkDocsMatrix(bin, d, f));
    await go("docs-video", (d, f) => checkDocsVideo(bin, d, f));
    await go(
      "prelaunch",
      (d, f) =>
        checkPrelaunch(bin, Number(arg("--prelaunch-rounds", "4")), d, f),
    );
    await go(
      "network",
      (d, f) =>
        checkNetwork(bin, Number(arg("--network-seconds", "120")), d, f),
    );
    await go("space-colour", (d, f) => checkSpaceColour(bin, d, f));
    await go("mica", (d, f) => checkMica(bin, d, f));
    await go("loading-clean", (d, f) => checkLoadingClean(bin, d, f));
    await go("global-tint", (d, f) => checkGlobalTint(bin, d, f));
    await go("packs", (d, f) => checkPacks(bin, d, f));
    await go(
      "packs-download",
      (d, f) =>
        checkPacksDownload(
          bin,
          path.resolve(
            arg(
              "--packs-dir",
              path.join(ROOT, "_dist", "hune-package", "packs"),
            ),
          ),
          d,
          f,
        ),
    );
    await go("session-smoke", (d, f) => checkSessionSmoke(bin, d, f));
  };
  for (let k = 1; k <= times; k++) {
    runTag = times > 1 ? `${tag || "run"}.${k}` : tag;
    await pass();
  }
  // A failed check runs once more, alone, after every other one: passing
  // then, it is recorded as flaky (green, first failure kept); failing
  // again, it stays red. --no-retry keeps the first result.
  const retry = !Deno.args.includes("--no-retry");
  for (const [name, fn, first, t] of toRetry) {
    if (!retry) {
      failed++;
      continue;
    }
    console.log(`[qa] ${name} failed: run again alone`);
    setResultTag(t);
    const r = await runCheck(name, fn, first);
    if (!r.ok && !r.skipped) failed++;
  }
  // One result file per shard: the merged artifact holds every shard's.
  setResultTag(tag);
  const guard = await runCheck(
    shard ? `real-folders-${shard.split("/")[0]}` : "real-folders",
    (d, f) => checkRealFolders(realGuard, d, f),
  );
  if (!guard.ok) failed++;
  Deno.exit(failed ? 1 : 0);
}

/** The session helpers, for the visual bench (hune/visual.ts). */
export const sessionKit = {
  start,
  quit,
  poll,
  sleep,
  openTab,
  closeOtherTabs,
  consoleErrors,
  chromeNow,
};

if (import.meta.main) await main();
