# Changelog

What changed in each Hune release, newest first. Written by
`deno task release` (gecko/hune/release-cut.ts) from the commit subjects and
the merged pull requests, then reworded by hand where it helps people. The
GitHub release and the site's release notes are made from the same text.

## 1.0.4 (2026-12-23)

Hune 1.0.4 brings a tidier design, a site tools button, a primary password, more of your old browser when you import, faster waking of sleeping tabs, and many fixes.

note: added: Site tools: one button by the address for the link, screenshots, bookmarks, extensions and permissions. (#108)
note: added: Primary password: offered in the welcome tour and passwords page. Saved passwords lock after 15 minutes idle or on sleep. (#104)
note: added: Import from Chrome, Edge, Brave, Vivaldi and Opera can now bring your open tabs, pinned tabs and tab groups. (#171)
note: added: Translate page is now in the main menu and in the page's right-click menu. (#101)
note: changed: Hune now asks before downloading an update, and says when it fixes security problems. Automatic downloads can be turned on in Settings. (#132)
note: changed: Import brings more of your sign-ins, from Zen, Firefox, LibreWolf, Waterfox and Chromium browsers. Those a browser locks to itself, as recent Chrome does, stay behind. (#174)
note: changed: New spaces share your sign-ins by default. When a space keeps its own and you are signed in from another one, Hune offers to open the page there. (#315)
note: changed: The tab, link and page right-click menus are shorter and grouped. Tab menu entries you miss can be turned back on in Settings. (#104)
note: changed: Slimmer top bar, optional bookmarks bar. With the address in the sidebar, bookmarks move up. (#104)
note: changed: Dialogs, panels, notices, find, error pages, video and PDF now match Hune. Confirmations show at the page's bottom. (#104)
note: changed: Hune's pages can undo removals, and empty lists say what to do. (#104)
note: changed: Sidebar and spaces: unread counts on icons, easier tab buttons, the space's name when you switch, and a compact sidebar that leaves when you press Escape or click the page. (#104)
note: changed: Shortcuts for History, Bookmarks and Downloads open Hune's own pages. The old side panels can be turned back on in Settings. (#281)
note: changed: Closing one of two windows now moves its tabs into the window that stays. (#303)
note: changed: Waking a sleeping tab and loading pages are faster, for a little more memory. (#203)
note: changed: Hune now runs a fully optimized build of its engine, Firefox 162.0.1. (#173)
note: fixed: A slow memory leak when closing tabs is fixed. (#203)
note: fixed: The passwords page shows, copies, edits, deletes and exports again, and the primary password can be changed. (#104)
note: fixed: "Site access" now shows for more extensions and applies at once. (#328)
note: fixed: Buttons, the address bar and bookmarks no longer overlap when the sidebar shows icons only or is compact. (#121)
note: fixed: Pop-up windows open without the sidebar, and drop-down lists on web pages keep the page's colours. (#134)
note: fixed: Extensions you allow in private windows now show there. (#201)
note: fixed: Importing history from a Chromium browser no longer misses the most recent visits. (#76)
note: fixed: Uploads could arrive empty on some sites when certain extensions were installed. This is fixed. (#338)
note: fixed: The full screen message now fades and slides in. (#136)
note: fixed: PDF and web page files now have their own icons in File Explorer. (#153)
note: fixed: Some site icons, extension icons, the sidebar's glow and the Ctrl+T suggestions now display correctly. (#159)

### Engine and security

- Uploads streamed by a site no longer arrive empty with an extension that reads request bodies
- Residue baseline for Floorp v12.21.6, local package checks
- Floorp v12.21.6, runtime daily-1240 (Firefox 162.0.1, PGO)

### Branding

- Render-documents.py says so when Chromium is not where it looks (#153)

### Extensions

- Leave the Site access change to #340, where it is reachable and checked
- Site access reaches the running extension too; private-allow calls a vanished switch a harness fault (#201)
- "Site access" shows for a Manifest V3 extension and is applied at once (#328)

### Feat

- Layout: remove the hidden top bar mode; a profile that had it becomes reduced (#121)
- Menus: page and link right-click menus: copy, save, bookmark in order, shortcuts, rare actions under More; Snapshots title (#104)
- Site tools: Thomas's review of the panel (13-1, 13-2, 13-3, 13-5, 13-6, 13-8), narrower
- Urlbar: one site tools button and panel replace copy, the star and the extensions button (#108)
- Menus: the tab menu in four groups, Copy link, the rest hidden by default; layout menu from the sidebar button (#104)

### Fix

- A closed tab no longer stays alive behind its parts' transitions (#203)
- Layout: withdraw the stacked icons-only column; nav-overlap waits for the slim sidebar's design (#121)
- Layout: nothing overlaps in the bar or the icons-only column; compact hides a bar holding the focus (#121, #122, #139)
- An extension allowed in private windows from hune://extensions shows there (#201)
- Menus: Copy link keeps a blank tab's address, only the credentials go (#104)
- Site tools: tile names fit 296 px, permissions keep Firefox's own state words
- Menus: review of #296: Copy link hides credentials, the fold entry is in a group, Hune's keys go away on stop, German label (#104)
- Site tools: review notes, permission icons beside the shield, narrow tiles
- The launcher's links are shared by the windows, tests read each language
- Review of the pop-up and select change: same exclusion on panelview, check fails on a list without options, clearer comment
- Translate page in the menus, Ctrl+T links, extension icons (#101, #190, #123)
- Pop-up windows without the sidebar column, select dropdowns in the page's colours (#134, #156)
- Newtab: the new tab's plate is a spread shadow too, scale-warning guards a row without select
- Sidebar: favicon plate under dark glyphs only, quick compact switch keeps --hune-sb-w, size lists in order

### Fullscreen

- The comment says the 16 px the card travels; the placement bound is a fifth again, tested
- The notice sits inside the page, 64 px down, not against the top edge (#136)
- The QA header says what the check does, weights in order
- Test the QA thresholds

### Import

- The WAL history is guarded by its QA check, not by a search in the source (#76)
- A second import keeps what Hune has; the container of a sign-in, UTF-16 storage values (#174)
- Local storage comes over from Chromium browsers (#333)
- A container with a second account becomes a space with its own cookies (#332)
- Sign-ins from every Firefox-family layout, and Chromium's v10 cookies on Windows; app-bound ones said locked (#174)
- A Zen or Firefox profile's sign-ins come in from every container, with session cookies, local storage and storage access (#174)
- A Chromium History in WAL mode is read with its -wal (#76)
- Chromium sessions follow history cuts, keep only the commands read, never fall back past an unreadable newest file (#171)
- Leave an oversized Chromium session file out before copying it; QA import-chromium-tabs starts Firefox's migrator cache over after planting Chrome (#171)
- Open tabs, pinned tabs and tab groups from Chromium browsers' session files; older Zen spaces from places.sqlite; notes say what is not kept (#171)

### Installer

- PDF and HTML files show document icons, not Hune's app icon (#153)

### Launcher

- The field opened by focus counts the tabs too, so abandoned text does not come back

### Layout

- The shield and the site tools stay in the top bar while the field is away (#335)

### Mods

- A gallery mod added again is on, even if it was off when its file went
- A mod turned off stays off with two windows (#350)

### Notices

- The comment says the pinned runtime, without the lock file's name (the package counts upstream names)
- The comment names where Firefox builds the toolbar, the check reports it missing instead of throwing
- The QA asserts the toolbar keeps no height, exact threshold tests (#154)
- Test the QA thresholds, QA constants private again
- The tab's notices are Hune cards over the page, not a bar (#154)

### Passwords

- The globe of a site with no icon is drawn in the text colour
- A primary password is offered, and locks them again when the computer is left alone

### Perf

- The workspace tab menu reads its rows' style only as it opens (#270)
- The icons-only motion no longer lays the window out at start (#270)
- Start-up runs take prefs for Hune (--also) and several configurations in one job (#270)
- Endurance bench can leave parts of Hune's sheet out (--without-sheets) (#203)
- Start-up on the bench runner, first launch and later launches, against Firefox and Floorp (#270)
- --drop-css takes text separated by ||, as the workflow's shell drops quotes (#203)
- Endurance bench can drop chrome style rules (--drop-css) to price one without a build (#203)
- Three spare content processes, as in Firefox; Floorp in the uptime bench; every figure kept (#203)
- Endurance bench can run Hune with one space, and the workflow runs several configurations in one job (#203)
- Endurance bench keeps the parent's memory by area and the browser window's in detail, side by side (#203)
- Endurance bench takes prefs and a browser filter, and breaks the browser window's memory down further (#203)
- Endurance bench counts the browser's own memory minimisations (#203)
- Endurance bench samples the spaces' sync state and probes a memory minimisation (#203)
- Long uptime bench, an accelerated day of use sampled every few minutes (#203)

### Review

- A failed reload keeps the switch on; private-allow tells harness faults from the bug (#201)

### Settings

- The update "Check" button answers each click
- A primary password change that failed halfway is finished by the next try
- A primary password change that stops halfway says so
- A failed roll back of the primary password's key is logged
- The primary password can be set, changed and removed; the certificates open
- Reset's restart count is one core function, tested

### Shortcuts

- Ctrl+Shift+Space opens the new space card; Ctrl+Shift+Y leaves the list
- The extensions key is Ctrl+Shift+F in Firefox 162, not A (#281)
- A restored panel is hidden after Firefox's own code, toggle closes an open one; check covers keys, menu, restored and other panels (#281)
- History and Bookmarks open Hune's pages, never the upstream side panels (#281)

### Sidebar

- Every number badge at the favicon's bottom right; the never-sleep dot gives way (#104)
- The unread badge sits on the right of the favicon (#104)
- Icons-only badges, a wider close target and darker small signs by day; row space 6 px (#104)
- The glow fades out inside the icons-only column (#267)

### Spaces

- Deleting one says its data is kept, and can erase it (#100)
- A sign-in is noted by the window it was sent from, never for a private one; "Open there" loads as the page
- Tester step ticks the own-cookies box; card and offer text use type tokens; a comment back on its function
- A moved tab is replaced, not closed; sign-in notes go with what is cleared when Hune closes
- The sign-in offer is reached with the arrow keys; sign-ins in frames are noted (#334)
- The edit card says its cookies on the buttons' row, so it fits a 900 px window
- New spaces share cookies by default; the tour's spaces too
- The name after a change sits on the page's bottom left; no drag stack (#104)
- Sign in across spaces with separate cookies (UX page 14)
- Read the tab state's space through the attribute's name, no new upstream name in the package
- Closing one of two windows moves its tabs into the window that stays

### Tabs

- The new tab page and Hune's own pages never look asleep (#104)
- Close, sleep and sound controls in the full list are one family (#231)

### Theme

- Room around the certificate windows, and the manager's card is not cut
- The certificate windows and the primary password question in Hune's design
- The PDF viewer's colours live in pdf.js's own sheet, so no web page can receive them
- The video controls' colours live in the engine's own sheet, so no page element can match them
- The video controls are violet at night, orange by day
- An option of find in page that is on is filled with the accent
- The crashed tab's icon in a block of its own; theme-errors opens a certificate error too
- Media colours skip forced colours, their values are pinned to tokens.css; theme-media says why a PDF never showed
- Video controls, picture-in-picture and the PDF viewer in Hune's colours
- The remaining panels: password request, extension rights, downloads rows, translations
- Error pages get Hune's icons, one per kind of error, and a tighter column
- Find in page stays a bar docked under the page (no floating card)
- Error pages under the gust line, the crashed tab and the last about: pages in Hune's design
- Find in page as Hune's card, the matches in dusk
- The inside of Firefox's panels in Hune's design (requests, bookmark, downloads)
- Dialogs in Hune's design (alert, confirm, prompt, sign-in, clear data, print)

### Translations

- Format the space deletion strings

### Updates

- Keep the module's own line breaks (the #252 test reads one line)
- Check asks even with automatic updates off, and downloads nothing then
- The yes runs the whole check again before it downloads (#132)
- The release's update test says yes when Hune asks before downloading (#132)
- The yes is kept per version, strict check tests, Portuguese page strings (#132)
- Ask before downloading a newer release, security releases flagged (#132)

### Ux

- Reset counts a restart setting against the value this run started with
- Undo that fails says so, empty folders come back, restart bar follows Reset, download undo is checked
- A download is announced once, at its end; Escape closes the toast from anywhere; stale selector and docs
- Percent-decoded path at rest, geometry fallbacks follow the new gaps
- Pages that undo, say what is empty, confirm copies and ask for restarts (UX 06)
- 36 px top bar, 2/6/6 gaps, bookmarks row without empty band, address at rest, Ctrl+T list, bookmarks-bar setting (#104)
- One place for confirmations (toast), copy check, download done, zoom level (UX 09)

### Wip

- Layout: the sidebar peeking in compact mode shows its field (#121)
- Layout: bookmarks in the top row start on the page's edge; the centred field keeps its shield and buttons (#121)
- Qa: nav-overlap leaves out the parked field when it is away (#121)
- Layout: bookmarks follow the navigation; nav-overlap judges UX page 15 (#121)
- Layout: UX page 15, one row on top with the address in the sidebar, search stands for the field away (#121)

### Other changes

- Passwords page: the Windows sign-in default is taken back once per profile; edit tested
- Passwords page: show, copy, export, edit and delete work again
- Integration/104: close chromiumSessionRead again after the #318 merge
- Integration/104: drop the stray brace the #309 resolution left in topbar.css
- Integration/104: repair what the merges of #305, #308, #310 and #294 + #306 lost
- Spaces and compact peek: the name after a change, the spaces in the menu, drag a tab to a space, a peek that goes when asked (#104)
- Address at rest keeps the port
- Full screen: the notice is a Hune card that fades and slides, shown 2.5 s (#136)
- Qa panel-shortcuts: read the extensions key's letter from Firefox (F in 162, not A)
- Qa panel-shortcuts: Ctrl+Shift+A only where Firefox gave the key a letter
- Qa panel-shortcuts: each key starts from a window with no Hune tab open
- Qa panel-shortcuts: report every tab address

### Behind the scenes

- ci: Each endurance run on its own Marionette ports (#203)
- ci: The live site check reads the page before grep; the duplicate-shard test asserts both owners
- ci: Release.yml Deno cache path is one actions/cache accepts (#263)
- ci: Review fixes: site job runs when verify is skipped, precise live check with curl -L, loud notice on an existing branch, notes file checked in guard, readable qa-merge failure (#278, #209)
- ci: Site release pages from the notes file, qa-merge fails on duplicate result files (#278, #209)
- docs: 1.0.4 notes, primary password, passwords page, extension site access; shorter lines to fit the manifest
- docs: The start change before and after on one runner (#270)
- docs: The wake cost of hune-theme's sheet, profiled part by part (#203)
- docs: Where Hune's start goes, from a Gecko profile (#270)
- docs: What is left against Floorp, and the start (#203, #270)
- docs: What Hune's start costs, by feature set (#270)
- docs: Start-up, first and later launches, Hune against Firefox and Floorp (#270)
- docs: Style rules priced at run time, Hune's sheet out of reach (#203)
- docs: 1.0.4 notes, uploads arriving empty with some extensions (#338)
- docs: The streamed uploads fix of Firefox 162.0.2 comes with a pref
- docs: Hune's features one by one, the cost is in hune-theme (#203)
- docs: V1.0.4 release notes in 12 languages
- docs: Firefox and Floorp checked for 1.0.4, nothing newer than Floorp v12.21.6
- docs: Hune's features against Floorp's, measured (#203)
- docs: After run, the build of this branch against Floorp and Firefox (#203)
- docs: Notices: the full sha256 of the runtime's browser.xhtml, and that it is not in this tree
- docs: Fullscreen: rewrap the header comment; HANDOFF notes the 2.5 s notice since #300
- docs: Notices: the toolbar's source names the pinned runtime, line and hash
- docs: Hune, Floorp and Firefox side by side, three spares measured, the leak's cause (#203)
- docs: Uptime verdict, the closed-tab leak fixed and three spare processes (#203)
- docs: The closed-tab leak narrowed to hune-theme with motion on (#203)
- docs: Long uptime measured, Hune against Firefox 162 on the same engine (#203)
- docs: Find-in-page comments name Firefox's real defaults and what theme-notices reads
- docs: Name the select popup's id and where Firefox builds it, next to the exclusion (#156)
- docs: Floorp v12.21.6 review answers (snapshot channels, upstream tooling)
- qa: Mods-two-windows opens the Mods view, where the gallery is drawn
- qa: Space-delete-data answers the dialog from the window
- qa: Format qa-mods.ts
- qa: Mods-two-windows quits with both windows open (#350)
- qa: Private-allow reports a switch that turned itself back as a product failure (#201)
- qa: Day shots for the bookmarks bar and new tab plates, a lost shot is said; the #216 fake's first layout changes the width
- qa: Update-check-button opens no welcome tab, says where it was when the button is missing, Windows only
- qa: Upgrade checks compare the value in force when a user's setting is no longer written
- qa: Upgrade checks, the default browser reminder is answered before the upgrade
- qa: Upgrade checks, every setting is away from its default, one download per run, leftovers said
- qa: Upgrade checks, the review's points: secure DNS and other user settings always compared, order is no surprise, scratch folder matched as text
- qa: The upgrade checks remove their profiles and the unpacked release
- qa: A profile made by the previous release opens in this build with nothing lost
- qa: Import-containers gives the space's sleeping tab 60 s to load (#332)
- qa: Import-containers opens a page that never ran once more (#49, #332)
- qa: Import-containers says which step a stuck page reached (#332)
- qa: Glow-edge compares the glow alone, not the page card's shadow (#293)
- qa: Neterror accepts Hune's error icons as the page's mark (#307)
- qa: A single shard's results are merged, not dropped (#286)
- qa: Sleep-icon reads the moon on the favicon in the full list (#302)
- qa: Never-sleep-ring, rc19-folder-fold and sleep-icon follow the new design (#104, #231)
- qa: Sidebar-ux-spaces and compact-ux-peek read the UX review's space and compact peek items (#104)
- qa: Sidebar-ux-icons, sidebar-ux-contrast and sidebar-ux-targets read the UX review's icons-only, contrast and target items (#104)
- qa: Peek gap reads the new 6 px, top-bar controls 5 px from the top in a 36 px bar
- qa: Ux-pages checks the empty states, the undo of a history row and of a bookmark folder
- qa: Undo-toast reads the toast at the card's bottom centre and saves a shot
- qa: Spaces-windows also quits with two windows open and closes the restored one
- qa: Fullscreen-notice raises the notice with Firefox's own call, no real page request
- qa: Tab-close-delay reads the one 8 px end inset and the moon on the favicon in the full list (#231)
- qa: Tab-controls reads the close button, its hover tint and the sleeping moon in the full list (#231)
- qa: Glow-edge reads the pixels either side of the icons-only column's edge (#267)
- qa: Import-chromium-tabs plants a Chrome profile with one bookmark, so Firefox's Chrome migrator lists it (#171)
- qa: Screenshots of the plates (tabs full and icons only, day and night, bookmarks bar, new tab)
- qa: New checks run their scripts as async bodies, scale-warning reads the sizes from the open list
- readme: The demo loop re-recorded: the browser window alone, 2x, 30 fps
- readme: Show the site's live demo loop at the top, refresh the import line for 1.0.3
- release: The signed manifest fits in the 64 KiB an installed Hune reads
- test: Tab-menu-context reads the four groups on a page that can sleep (#345 takes Put to sleep off Hune's pages)
- test: Theme-panels reports a failed clean-up of its download as a finding
- test: Media colours asserted on their selectors inside their forced-colours guard, each tied to its source
- test: Tab-menu-context runs Copy link and reads the clipboard
- test: Theme-errors opens a refused port, which takes the shield; pages.css says where #main.container lives
- test: Theme-panels says a panel was never shown, removes its downloaded file; panels.css says what is not measured
- test: Theme-dialogs measures confirm and leaving a page, and the veil's colour, not only its alpha
- test: Glow-edge also asserts the glow is there, reports a failed shot and a setup failure apart
- test: Launcher-links keeps a second window open for two runs, the #101 host test checks the main menu's place
- test: Select-popup takes the menulist's popup and asserts its id is the one menus.css excludes (#156)
- test: Menus: tests of the page and link menus back on the reviewed tab menu; visual captures of the real page and link menus (#104)
- test: Site tools: cookies back on leave no exception, pushState keeps 'This site' open
- test: Hune's release-build path of the update checker
- tests: The icons-only slide's fake reports the first layout, as a ResizeObserver does (#216)
- tests: The slide's fake reports the first layout (#283 with #329); the Zen spaces call carries the containers (#285 with #342)
- tests: The tour's fixture has the primary password dialog

### Pull requests

- release: 1.0.3 (#275)
- fix(sidebar): favicon plate under dark glyphs only, quick compact switch, size lists in order (#283)
- upstream: Floorp v12.21.6 (runtime daily-1240, Firefox 162.0.1 with PGO) (#284)
- import: open tabs, pinned tabs and tab groups from Chromium browsers (#171) (#285)
- ci: site release pages from the notes file, qa-merge fails on duplicate result files (#286)
- fix: pop-up windows without the sidebar column, select lists in the page's colours (#134, #156) (#287)
- Translate page in the menus, Ctrl+T links, extension icons (#101, #190, #123, #201) (#288)
- Shortcuts: History, Bookmarks and the other panel shortcuts open Hune's pages (#281) (#289)
- ci: release.yml Deno cache path actions/cache accepts (part of #263) (#290)
- Sidebar: the glow fades out inside the icons-only column (#293)
- Site tools: one button and panel on the right of the address bar (#108) (#294)
- theme: dialogs in Hune's design (alert, confirm, prompt, sign-in, clear data, print) (#295)
- Tab right-click menu in four groups, Copy link, layout menu from the sidebar button (#104) (#296)
- update: ask before downloading a newer release, security releases flagged (#132) (#297)
- notices: the tab's notices are Hune cards over the page (#154) (#298)
- installer: PDF and HTML files show document icons, not the app icon (#153) (#299)
- full screen: the notice is a Hune card that fades and slides (#136) (#300)
- theme: the inside of Firefox's panels in Hune's design (requests, password, bookmark, downloads; extension rights and translations in code only) (#301)
- Tabs: close, sleep and sound controls in the full list are one family (#302)
- spaces: closing one of two windows moves its tabs into the window that stays (#304)
- theme: find in page as Hune's docked bar, the matches in dusk (#305)
- feat(menus): page, link and space right-click menus (#104) (#306)
- theme: error pages under the gust line, the crashed tab and the last about: pages in Hune's design (#307)
- UX: 36 px top bar, tighter gaps, address at rest, Ctrl+T list, bookmarks-bar setting (#104) (#308)
- ux: one place for confirmations: copy check, download done, zoom level (UX 09) (#309)
- ux: pages that undo, say what is empty, confirm copies and ask for restarts (UX 06) (#310)
- Sidebar UX: icons-only badges, a wider close target, darker small signs by day (#104) (#311)
- Spaces and compact peek UX: the name after a change, the spaces in the menu, a peek that goes when asked (#104) (#312)
- theme: video controls, picture-in-picture and the PDF viewer in Hune's colours (#314)
- spaces: shared cookies by default, sign in across spaces that keep their own (UX page 14) (#315)
- import: a Chromium History in WAL mode is read with its -wal (#76) (#318)
- Extensions allowed in private windows from hune://extensions show there (#201) (#321)
- Layout: nothing overlaps in the bar or the icons-only column; compact hides a bar holding the focus (#121, #122, #139) (#326)
- perf: long uptime measured; three spare processes and the closed-tab leak fixed (#203) (#329)
- import: sign-ins from every Firefox-family source and Chromium's v10 cookies; app-bound ones said locked (#174) (#330)
- readme: the site's live demo loop at the top, import line refreshed for 1.0.3 (#331)
- docs: Firefox and Floorp checked for 1.0.4, nothing newer than Floorp v12.21.6 (#336)
- docs: v1.0.4 release notes in 12 languages (#337)
- upstream: streamed uploads off, they arrived empty with some extensions (Mozilla bug 2106544) (#338)
- spaces: the sign-in offer works with the arrow keys, sign-ins in frames are noted (#334) (#339)
- extensions: "Site access" shows for Manifest V3 extensions and applies at once (#328) (#340)
- layout: the shield and the site tools stay in the top bar while the field is away (#335) (#341)
- import: a container with a second account becomes a space with its own cookies (#332) (#342)
- import: local storage comes over from Chromium browsers (#333) (#343)
- settings: the primary password can be set, changed and removed; the certificates open (#344)
- tabs: the new tab page and Hune's own pages never look asleep (#345)
- passwords page: show, copy, export, edit and delete work again (#346)
- release: the signed manifest fits in the 64 KiB an installed Hune reads (#347)
- shortcuts: Ctrl+Shift+Space opens the new space card; Ctrl+Shift+Y leaves the list (#348)
- qa: a profile made by the previous release opens in this build with nothing lost (#349)
- settings: the update "Check" button answers each click (#351)
- passwords: a primary password is offered, and locks them again when the computer is left alone (#352)
- mods: a mod turned off stays off with two windows (#350) (#354)
- theme: the certificate windows and the primary password prompt in Hune's design (#355)
- spaces: deleting one says its data is kept, and can erase it (#100) (#356)
- Hune 1.0.4 (#359)

## 1.0.3 (2026-12-21)

Hune 1.0.3 brings the Firefox 162.0.1 security update, a cleaner start-up, faster opening with many sleeping tabs, tabs that fall asleep only when Settings says so, and a warning about an interface size that looks wrong.

note: security: Hune's engine moves to Firefox 162.0.1, which fixes a high-severity security flaw that a web page could trigger. (#173)
note: fixed: Tabs fall asleep only after the delay set in Settings. Before, other tabs could fall asleep after about a minute when memory ran low. The memory rule and its setting are gone. (#259)
note: fixed: In the icons-only sidebar, the tab in front shows the same small close mark in its corner as the other tabs, not a big x. (#250)
note: fixed: With the sidebar set to icons only, Hune no longer opens with the wide sidebar for a moment before shrinking it to icons at start-up. (#260)
note: fixed: In full compact mode, after restarting Hune the address bar no longer starts on top of the Reload button: Back, Forward and Reload stay visible in front of it. (#258)
note: fixed: On a new profile, tracking protection no longer shows Standard for the first seconds. Strict applies from the first window, and a Standard you chose yourself is kept. (#188)
note: fixed: In the icons-only sidebar, the small Never sleep dot on the selected tab no longer sits on a box of another colour, by day and by night. (#251)
note: fixed: Opening Hune with many sleeping tabs is much faster and lighter: sleeping tabs no longer start a process each. In a test with 150 sleeping tabs, start-up took 1.4 s and 0.6 GB instead of 6.7 s and 3.9 GB. (#203)
note: changed: Interface size now says that a fixed size ignores the Windows scale, and Settings warns when that size, with the default zoom, would make the interface too small or too big. (#261)
note: changed: What's new now opens by itself right after Hune updates itself, even on an older profile. It starts with updates from 1.0.3 on. (#252)
note: changed: Each release now carries its notes in every interface language, so What's new and the update notes appear in your language, not in English. (#249)

Built on Firefox 162.0.1 (was 162.0), with its security fixes: https://www.mozilla.org/security/known-vulnerabilities/firefox/

### Engine and security

- Firefox 162.0.1 runtime (daily-1237) ahead of Floorp 12.21.6 (#205)

### Perf

- Aged profiles, and sleeping tabs no longer start a process each (Part of #203) (#247)

### Reports

- Title a report 'n°N' (never '#N'), older titles still counted (#256)
- Run the queue script without the gecko workspace config (#254)

### Other changes

- V1.0.3 lot polish (#268)
- V1.0.3 start-up and layout: start-up probe, icons-only sidebar at launch, compact full top bar, strict from the start (#260, #258, #188) (#266)
- V1.0.3 lot tabs: sleep on the timer only, close chip on the front tab, Never sleep menu (#265)
- V1.0.3 lot: updates, notes and settings (#249, #252, #255, #261) (#264)

### Behind the scenes

- ci: Check.ts once per commit on the package run, required checks for docs-only PRs (#269)
- ci: Cache what does not change, cut the Windows run time (#262)
- docs: V1.0.3 release notes in 12 languages: security update, start-up, tracking protection, Never sleep dot, sleeping tabs, notes language (#272)
- docs: Proof screenshots live on the single proofs branch, in pr-<n>/ folders (#257)
- release: The what's new locale test reads the embedded notes' version, not a fixed 1.0.2 (#274)

### Pull requests

- upstream: Firefox 162.0.1 runtime (daily-1237) ahead of Floorp 12.21.6 (#205)
- perf: aged profiles, and sleeping tabs no longer start a process each (Part of #203) (#247)
- release: 1.0.2 (#248)
- reports: run the queue script without the gecko workspace config (#24) (#254)
- reports: title a report n°N, older titles still counted (#24) (#256)
- docs: proof screenshots live on the proofs branch (#257)
- ci: cache what does not change, cut the Windows run time (#262)
- v1.0.3 lot: updates, notes and settings (#249, #252, #255, #261) (#264)
- v1.0.3 lot tabs: sleep on the timer only, close chip on the front tab, Never sleep menu (#265)
- v1.0.3 start-up and layout: start-up probe, icons-only sidebar at launch, compact full top bar, strict from the start (#260, #258, #188) (#266)
- v1.0.3 lot polish (#268)
- ci: check.ts once per commit on the package run, required checks for docs-only PRs (#269)
- v1.0.3 release notes (#272)
- release: what's new locale test follows the embedded notes' version (blocks 1.0.3) (#274)

## 1.0.2 (2026-12-17)

Hune 1.0.2 brings a Report a problem page, the Arc import, an Interface size setting, and a round of fixes to tabs, split view and full screen.

note: added: A Report a problem page. Open it from the menu, describe what went wrong, add a screenshot if you like, and send it: no GitHub account is needed and nothing leaves your computer until you press Send. The report becomes a public issue a few minutes later. (#186)
note: added: Import from Arc (experimental). Hune reads Arc's history, spaces, pinned tabs, Favorites and folders from its install on this computer; a folder inside a folder is moved into its top-level folder, and Arc's passwords come through a CSV export. Check the result before you remove Arc. (#170)
note: added: An Interface size setting in Settings, under Appearance. Choose Like Windows, the default, or a fixed 100, 125, 150, 175 or 200 %, applied at once. A fixed size does not follow Windows and also scales pages; Default zoom stays separate. Before, Hune only followed the Windows scale. (#228)
note: added: Never sleep for a tab or a folder. Tick it in the tab or folder menu to keep that tab awake; a small dot marks it. (#224)
note: added: Import from Zen (experimental) keeps its spaces, pinned tabs and folders, and tab groups from Firefox, LibreWolf and Waterfox come in as folders. Folders are one level deep, and tab groups of Chromium browsers are not imported. (#170)
note: changed: Import lists your default browser and the ones you used most recently first, so the browser you really use is at the top. (#170)
note: changed: From Chromium browsers Hune imports bookmarks and history. Passwords only come through the CSV export your browser can write, and cookies cannot be imported, so you sign in to your sites again. (#170)
note: changed: Fill on a split pane now leaves the split. The tabs stay open, next to each other in the same space, as plain tabs, and the one you filled takes the whole window. Before, Fill kept the split and hid the other panes, so the other one was out of reach. (#208)
note: fixed: Compact mode and the rest of your saved layout are on the window from its first frame. Before, Hune opened with the default layout for a moment after a restart, then switched. (#213)
note: fixed: Ctrl+K reaches the browser's own search when the command palette is off. Before, it did nothing in full screen and was swallowed in a normal window. (#214)
note: fixed: A split view's tabs line up with the other tabs in the sidebar. Before, their icons sat 10 pixels to the right, and were clipped in the icons-only sidebar. (#215)
note: fixed: A click meant to select a tab no longer closes it. In the full sidebar the close button shows after a short rest on the row. In the icons-only sidebar the tab in front shows a close mark after a rest, and other tabs get a small close disc in a corner, like the sleep and sound discs. Before, the button could take the click. (#177)
note: fixed: Hune's tab sleeping follows the delay and the exceptions set in Settings, and pinned tabs never sleep. Before, tabs could sleep at another moment than Settings said. The browser's own low-memory unloading does not follow the delay and keeps a fixed 30 minutes. (#179)
note: fixed: A tab inside a folder can be closed again. The x on the tab still puts it to sleep in its folder; Close Tab and Ctrl+W close it, and Ctrl+Shift+T brings it back into the folder. Before, nothing could close it. (#218)
note: fixed: Picking a tab from another space in tab search switches to that space. Before, Hune stayed in the space you were in. (#220)
note: fixed: In full screen (F11), a split view shows the selected pane alone, filling the window, and leaving full screen brings the split back. Before, both panes and their tools stayed on screen. (#208)
note: fixed: The zoom button in the address bar compares pages with your default zoom. Before, with a default of 200 %, every page showed 200 %. (#227)
note: changed: The update card is smaller and calmer, still at the bottom right: no notes preview, no Later while the download runs, and a failed update says Hune will try again at the next start, with a Try again button. (#236)
note: changed: In Import, the default browser's tile carries a Default tag, and the outline only marks the browser you have chosen. (#233)
note: fixed: Tab icons are sharp at fractional interface scales such as 90 %. Before, they were drawn stretched and looked blurry. (#150)
note: fixed: Right after an import, the address bar completes the sites you type most. Before, it could take a long while to learn them. (#170)

### Codemap

- A health layer (deno task map:health) for what to remove, split, lighten or test
- An Obsidian vault of Hune's code, and issues that name their files

### Design

- Refresh the README banner with Gecko (#194)

### Feat

- A release page for about:whatsnew: typed notes, signed links, day and night (#182) (#221)
- Report a problem page that sends through the Hune reports relay (#24) (#186)
- Local What's new page after an update (#183)

### Import

- Outline and Default tag on the default browser's tile (#230) (#233)
- Arc, Zen and every browser's structure; default and recent browsers first; frecency after an import (#80, #171, #127) (#170)

### Repo

- One design folder (design/brand, design/refonte), a quick start and PR rules in CONTRIBUTING, labels and milestone copied from the linked issue (#163)

### Session-smoke

- Open its tab with WebDriver:NewWindow; portable on every gecko change on main

### Spaces

- Picking a tab of another space switches to its space (#219) (#220)

### Tabs

- The row's x fades out again, its visibility waits for the fade (#138) (#245)
- The close button shows after a short rest on the row (#138) (#177)
- "Never sleep" on a tab and on a folder (#223) (#224)
- Closing a tab inside a folder removes it (#217) (#218)
- Sleeping follows the Settings delay and exceptions; pinned tabs never sleep (#135) (#179)

### Zoom

- The default zoom of Settings is the page's normal state (#226) (#227)
- A site that takes Ctrl+wheel keeps it (#172) (#176)

### Other changes

- Release notes for Hune 1.0.2 in all 12 languages; save only the user's language (#244)
- Tab icons: sharp favicons at fractional scales (0.9) (#150)
- Update card: shorter, neutral, no Later while installing, Try again on failure (#236)
- Interface size setting and a screen size and scale QA matrix (#225) (#228)
- Split view: leave the split alone in full screen, one pane fills the card (#185) (#208)
- Split view tabs line up with loose tabs in the sidebar (#161) (#215)
- Full screen: Ctrl+K with the palette off leaves it to Firefox (#214)
- Compact mode is on a window from its first frame (#125) (#213)
- Full screen: Ctrl+T, Ctrl+L and Ctrl+K leave full screen (#137) (#178)
- Review follow-ups for #163: no auto-enabled plugin, best-effort label copy, tokens source of truth, wording (#166)
- README media: GIFs recorded with the real cursor and keyboard, 15 fps, cropped to the window, rounded corners
- QA docs-video: compact mode with Ctrl+B, the cursor resting on the page; the sidebar's state read at each step
- QA docs-video: after Hide the sidebar the cursor crosses the sidebar, which stays shown until the pointer leaves it
- QA docs-video: the layout menu opened at the sidebar's right edge, so Hide the sidebar is picked off the sidebar
- QA docs-video: lossless clips, the cursor's path logged with Unix times, MouseKeys on, edge lines lighter or far apart, http typed
- QA docs-video: 30 fps, crop from the client area, edge lines over 85 %, the drag held at half a row, http pages typed
- QA docs-video: real cursor and keys, 60 fps grab times kept, crop to the window's visible frame checked at every edge
- SignPath application: 1.0.1, Firefox 162, the triggers and the approvals as they are now

### Behind the scenes

- ci: Audit the workflows and name them by purpose (#181) (#204)
- ci: The HKCU snapshot leaves out Windows' own AppX class registrations (#211)
- ci: Bump anthropics/claude-code-action (#200)
- ci: The actions group of main (checkout v7, cache v6, artifacts v7 and v8, claude-code-action, signpath v3.2) (#175)
- ci: Review every pull request without a label; docs: labelling pull requests (#162)
- ci: The code map picks a PR's QA checks, comments on it and gates code health (#146)
- ci: Measure flakes, cheap gate on every push, safe caches, workflow tests
- docs: Fill the flake Results of ci-rules.md with measured rates (#145) (#207)
- docs: Always show the rendered result in the PR template (#192)
- docs: Code map in CI rules, handoff for the Wednesday restart (#148)
- docs: The SignPath Foundation declined (2026-12-13); the options to sign
- qa: The Icons row is the last row; the capability note is the card's footer (rc14-import-icons) (#246)
- qa: Rc18-fades reads the fade the CSS defines, not the frames a loaded runner paints (#167) (#235)
- qa: Video-click, one real click is one click (#196) (#210)
- qa: Urlbar-typed waits for the field before clicking (#198) (#199)
- qa: Wait for the first-run welcome tab instead of racing it; CI rules
- readme: Link to the LinkedIn page (#158)
- readme: Crop the 2 px edge line at the top of the window stills

### Pull requests

- CI: code map picks QA checks, comments on PRs, gates code health (#146)
- Docs: code map in CI rules, handoff for the Wednesday restart (#148)
- Tab icons: sharp favicons at fractional scales (0.9) (#150)
- README: link to the LinkedIn page (#158)
- ci: review every pull request without a label; docs: labelling pull requests (#162)
- repo: one design folder, a quick start for contributors, labels copied from the linked issue (#163)
- ci: fixes from the review of #163 (#166)
- Import: Arc, Zen and every browser's structure; default and recent browsers first; frecency after an import (#80, #171, #127) (#170)
- ci: the actions group of main (checkout v7, cache v6, artifacts v7 and v8, claude-code-action, signpath v3.2) (#175)
- zoom: a site that takes Ctrl+wheel keeps it (#172) (#176)
- tabs: the close button shows after a short rest on the row (#138) (#177)
- full screen: Ctrl+T, Ctrl+L and Ctrl+K leave full screen (#137) (#178)
- tabs: sleeping follows the Settings delay and exceptions; pinned tabs never sleep (#135) (#179)
- feat: local What's new page after an update (#183)
- feat: Report a problem page that sends through the Hune reports relay (#24) (#186)
- docs: always show the rendered result in the PR template (#192) (#193)
- design: refresh the README banner with Gecko (#194) (#195)
- qa: urlbar-typed waits for the field before clicking (#198) (#199)
- ci: bump anthropics/claude-code-action from 1.0.296 to 1.0.298 in the actions group (#200)
- ci: audit the workflows and name them by purpose (#181) (#204)
- docs: fill the flake Results of ci-rules.md (#145) (#207)
- split view: leave the split alone in full screen, one pane fills the card (#185) (#208)
- qa: video-click, one real click is one click (#196) (#210)
- ci: the HKCU snapshot leaves out Windows' own AppX class registrations (#211)
- Compact mode is on a window from its first frame (#125) (#213)
- full screen: Ctrl+K with the palette off leaves it to Firefox (#214)
- Split view tabs line up with loose tabs in the sidebar (#161) (#215)
- tabs: closing a tab inside a folder removes it (#217) (#218)
- Tab search: a tab of another space brings its space (#219) (#220)
- feat: a release page for about:whatsnew: typed notes, signed links, day and night (#182) (#221)
- tabs: "Never sleep" on a tab and on a folder (#223) (#224)
- Zoom: the default zoom of Settings is the page's normal state (#226) (#227)
- Interface size setting and a screen size and scale QA matrix (#225) (#228)
- Import: outline and Default tag on the default browser's tile (#230) (#233)
- qa: make rc18-fades independent of the runner's frame rate (#235)
- Update card: shorter, neutral, no Later while installing (#236)
- Release notes for Hune 1.0.2 in all 12 languages; save only the user's language (#244)
- tabs: the row's x fades out again (regression of #177) (#245)
- QA: the Icons row is the last row, the capability note is the card's footer (#246)

## 1.0.1 (2026-12-13)

Hune 1.0.1 moves Hune to Firefox 162.0 and Floorp 12.21.5. Nothing else changes: same interface, same settings, same profile.

- Firefox 162.0 carries Mozilla's security fixes since Firefox 161.0: https://www.mozilla.org/security/known-vulnerabilities/firefox/#firefox162
- Floorp 12.21.5: its runtime fixes on top of Firefox 162 (split view, containers, workspaces).
- Language packs follow Firefox 162.0.

note: Firefox 162 security fixes
note.fr: Correctifs de sécurité de Firefox 162

Built on Firefox 162.0 (was 161.0), with its security fixes: https://www.mozilla.org/security/known-vulnerabilities/firefox/

### Other changes

- Firefox 162.0 and Floorp 12.21.5 (runtime daily-1220, language packs, split-view gap)
- QA docs-video: pages on localhost, shorter scenes
- QA docs-video: the demo certificate is a CA with key usages
- QA docs-video: drop an unused import
- QA docs-video: HTTPS on notes.test through a trusted local certificate, one Field notes tab
- QA docs-video: the real window recorded with gdigrab, one clip per feature
- CI bench: a warm and a first-start job, one runner each
- Release.yml: the approve step's run is a block scalar (a colon in a plain scalar made the file invalid)
- QA docs-matrix: tabs of each space kept apart
- QA docs-matrix: close the space card before the spaces states
- QA docs-matrix: the real space card with each colour picked
- QA docs-matrix: a .test host (.app is on the HSTS preload list)
- QA docs-matrix: a matrix of real window states (tabs, spaces, sidebar, colours) with click rectangles
- QA docs-media: frames by screenshot loop, icons-only scene

### Behind the scenes

- ci: Browser bench workflow on a Windows runner (latest Firefox and Zen, Chrome, Edge, a Hune release)
- docs: V1.0.0 is published (AGENTS.md status, HANDOFF)
- qa: Docs-media check, frames of the real browser for the README and the site
- readme: A short set of real video-recorded GIFs (one per feature), rounded corners, no duplicates
- readme: Performance of Hune 1.0.0 against Firefox 162, Zen 1.26b, Chrome and Edge 158, measured on a GitHub Windows runner
- readme: Full-width captures and animated GIFs of the real browser, version 1 status; CONTRIBUTING and SECURITY no longer say pre-alpha
- release: Stable download links (dl.hunebrowser.app/Hune-setup.exe and Hune-portable.zip), release-latest workflow, verify checks the link
- release: Patch releases need no approval click, minor, major and security releases keep one

### Pull requests

- upstream: Floorp v12.21.5 and Firefox 162.0 for 1.0.1 (#128)

## 1.0.0 (2026-12-12)

Hune 1.0.0 is the first public release: a Gecko browser with its own interface, vertical tabs, spaces with their own colours, folders, compact modes, day and night themes, tracking blocked by default, and an import from other browsers.

**This build is not code-signed yet.** Windows SmartScreen will warn: choose "More info", then "Run anyway". Check the SHA-256 in `SHA256SUMS` if you want to be sure of the file. A signed build comes with the next release.

- Runs on Firefox 161.0 (162 comes in 1.0.1).
- The command palette is on F2.
- Hune updates itself: a card tells you when a new version is ready, and only the changed files are downloaded.
- Known limit: the history count of a Chromium import is approximate.

Built on Firefox 161.0, with its security fixes: https://www.mozilla.org/security/known-vulnerabilities/firefox/

The first public release of Hune.
