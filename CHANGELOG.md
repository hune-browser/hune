# Changelog

What changed in each Hune release, newest first. Written by
`deno task release` (gecko/hune/release-cut.ts) from the commit subjects and
the merged pull requests, then reworded by hand where it helps people. The
GitHub release and the site's release notes are made from the same text.

## 1.0.6 (2026-12-30)

Hune 1.0.6 removes the ads in YouTube videos with its own blocker, mends cookie banners, keeps more sign-ins and drafts when tabs sleep, and opens sooner.

### Fixed

- Hidden cookie banners no longer freeze the page or make the site's header scroll away. (#477)
- Turning the shield off for a site now shows its cookie banner. (#451)
- Some sites no longer sign you out when their tab sleeps: up to 256 KB of their tab data is saved on your device. (#174)
- A tab where you are writing a message in a chat or comment box no longer goes to sleep on its own. (#461)
- Closing Hune just after it starts no longer leaves the next launch without ad blocking. (#426)
- On a busy computer, a starting window no longer shows extra buttons for a moment. (#372)
- Import from Vivaldi now reads tab groups, and no longer opens its side panels as tabs. (#171)
- Menu lines that showed in English are now translated into Hindi. (#441)
- In right-to-left languages with icons only, the tab column no longer stays shifted by a few pixels. (#468)
- Adding a new container, from the bookmark menu for one, works again. (#426)
- Addresses in the suggestion list are easier to read in day colors. (#426)
- Bookmarks, History and Memory pages no longer scroll sideways in a small window. (#426)
- In split view, minimizing the window while tabs load no longer changes the selected tab. (#456)
- Closed windows keep a little less memory behind. (#426)
- Closing a window with a single tab now closes that tab, instead of moving it to the other window. (#483)

### Added

- Hune's blocker now removes the ads in YouTube videos, though a video can take a few seconds to start. (#407)
- If Hune or your web pages are in French, the blocker adds AdGuard's French list, downloaded from filters.adtidy.org. (#478)
- Cookie banners from more consent tools are now hidden. (#477)
- Import from Vivaldi now brings workspaces in as spaces, and named tab stacks as folders. (#171)
- The Memory page now splits Hune's share into parts, and can measure what each extension takes. (#375)

### Changed

- Later launches and new windows open sooner; the first launch, also after an update, is a little slower. (#357)
- The blocker now lets Google Tag Manager load, as many sites get their cookie banner from it, so Google sees that request. (#451)

### Removed

- Web pages are no longer offered a plugin store that did not work. (#473)
- Ctrl+Shift+N is gone from the list of shortcuts; private windows open with Ctrl+Shift+P. (#426)

<details>
<summary>Developer changelog</summary>

### Feat

- Blocker: the filter list of French sites, for who reads French (#478) (#480)
- The ads of YouTube's videos, with Hune's own blocker (#407) (#472)
- Memory: split Hune's share and show what each extension takes (#394)

### Fix

- Spaces: a window closed with a single tab keeps it (#483) (#486)
- Qa: the real cursor reaches Hune's window, and a late click is not a lost one (#487)
- The last small 1.0.6 faults (#467, #468, #469, #466, #372) (#481)
- Ui: the small faults of the deep sweep (#426) (#465)
- Sticky headers under hidden cookie banners, and more consent tools hidden (#477) (#479)
- I18n: the tab menu messages Mozilla's Arabic pack lacks, in Arabic (#475)
- Floorp's broken plugin store is not offered to pages any more (#473)
- A sign-in kept in sessionStorage comes back with a tab that slept (#174) (#460)
- Floorp OS modules find an element's window again on Firefox 162 (#458)
- A split view tab cycle stopped by a hidden window gives the selected tab back (#456)
- A message being written keeps its tab awake (#461) (#463)
- I18n: the menu lines Mozilla's Hindi pack lacks, in Hindi (#441) (#453)
- A start held up by a busy computer no longer flashes Firefox's bars (#372) (#464)
- Memory: closed windows no longer keep a list each; random use measured against Firefox (#426) (#471)
- Blocker: Hune closed while it reads its rules keeps them (#454)
- Cookie banners come back, and no page stays locked under a hidden one (#451) (#452)

### Import

- Vivaldi's workspaces come in as spaces, its stacks as folders (#171) (#457)

### Keys

- One helper for the accelerator, Ctrl or Cmd on macOS (#212) (#459)

### Perf

- A window's features load from Gecko's startup cache (#357) (#358)

### Translations

- Ar: translate the new-tab page (#12) (#485)
- Ru: native review of Hune's Russian pages (#20) (#476)

### Behind the scenes

- ci: No false error on a green Windows pass, no mode warning at packaging (#462)
- ci: The release rehearsal signs with the tag message a release would write (#448) (#455)
- docs: The 1.0.6 release notes, in 12 languages (#488)
- docs: The origin of the desert pictures (#62) (#474)
- docs: README and project status for 1.0.5 (#450)
- test: The update tests wait for Windows to let go of their folder (#470)

### Pull requests

- perf: a window's features load from Gecko's startup cache (#357) (#358)
- feat(memory): split Hune's share and show what each extension takes (#394)
- release: 1.0.5 (#447)
- docs: README and project status for 1.0.5 (#450)
- fix: cookie banners come back, and no page stays locked under a hidden one (#451) (#452)
- fix(i18n): the menu lines Mozilla's Hindi pack lacks, in Hindi (#441) (#453)
- fix(blocker): Hune closed while it reads its rules keeps them (#454)
- ci: the release rehearsal signs with the tag message a release would write (#455)
- fix: a split view tab cycle stopped by a hidden window gives the selected tab back (#456)
- import: Vivaldi's workspaces come in as spaces, its stacks as folders (#171) (#457)
- fix: Floorp OS modules find an element's window again on Firefox 162 (#458)
- keys: one helper for the accelerator, Ctrl or Cmd on macOS (#212) (#459)
- fix: a sign-in kept in sessionStorage comes back with a tab that slept (#174) (#460)
- ci: no false error on a green Windows pass, no mode warning at packaging (#462)
- fix: a message being written keeps its tab awake (#461) (#463)
- fix: a start held up by a busy computer no longer flashes Firefox's bars (#372) (#464)
- fix(ui): the small faults of the deep sweep (#426) (#465)
- test: the update tests wait for Windows to let go of their folder (#470)
- fix(memory): closed windows no longer keep a list each; random use measured against Firefox (#426) (#471)
- feat: the ads of YouTube's videos, with Hune's own blocker (#407) (#472)
- fix: Floorp's broken plugin store is not offered to pages any more (#473)
- docs: the origin of the desert pictures (#62) (#474)
- fix(i18n): the tab menu messages Mozilla's Arabic pack lacks, in Arabic (#475)
- i18n(ru): native review of Hune's Russian pages (#20) (#476)
- fix: sticky headers under hidden cookie banners, and more consent tools hidden (#477) (#479)
- feat(blocker): the filter list of French sites, for who reads French (#478) (#480)
- fix: the last small 1.0.6 faults (#467, #468, #469, #466, #372) (#481)
- i18n(ar): translate the new-tab page (#12) (#485)
- fix(spaces): a window closed with a single tab keeps it (#483) (#486)
- fix(qa): the real cursor reaches Hune's window, and a late click is not a lost one (#487)
- docs: the 1.0.6 release notes, in 12 languages (#488)

</details>

## 1.0.5 (2026-12-25)

Hune 1.0.5 blocks ads and trackers by itself, offers to translate pages in another language, keeps more sign-ins after an import, and fixes many small faults.

### Fixed

- Sign-ins brought over by an import, from Firefox, Zen, a close relative or a Chromium-based browser, are no longer lost later to tracking protection for services you had clicked in your old browser. Chrome locks its cookies, so those do not come over. (#174)
- Import from Opera now brings the bookmarks kept outside its bookmarks bar. (#171)
- A closed tab leaves the list at once. (#184)
- Opening Ctrl+T no longer shifts the interface up. (#391)
- The site tools button no longer opens the address suggestions too. (#370)
- The site tools icon is drawn correctly on bookmarked pages. (#368)
- At start, things that are turned off no longer flash, and the new tab page's buttons no longer look pressed. (#372)
- With icons only, the space menu shows the names, and tooltips no longer cover it. (#371)
- The memory page translates its counts, with the right plurals. (#376)
- After an update from inside Hune, PDF and web page files get their own icons. (#153)
- With automatic updates off, a failed download no longer blocks the update check, and an accepted update is not forgotten. (#366)
- The New tab button answers over its whole height when the bookmarks bar is shown. (#423)
- Opening a link while Hune is closed no longer opens a new tab page as well. (#405)
- Settings lists your spaces again. (#403)
- The address list shows your usual sites with their icons from the first click, and the Ctrl+T field stays empty while a page loads. (#408)
- Ctrl+Shift+Tab opens the tab switcher, and the command palette is translated. (#424)
- When a site and Hune share no secure way to connect, the page now says so, and Go back also works in a tab opened by a link. (#432)
- As a window opens, the page area no longer flashes white or grey, and private windows no longer start in day colors. (#372)
- A closed window gives its memory back. (#425)

### Added

- Hune blocks ads and trackers by itself, on by default. Ads in YouTube videos can still show. uBlock Origin, if you have it, takes over. Turn it off in Settings, or for one site from the shield. (#407)
- Pages in another language now offer a translation, with a button beside the domain in site tools. It stays on your device. (#101)
- Settings has a Translation section: turn the offer off, or remove languages translated automatically. (#101)

### Changed

- The translation panel now opens at the top right, with switches to always or never translate. (#101)
- Sleeping tabs take a little less memory. (#374)
- The window's text and icons are there as soon as it shows, and it shows sooner when the bookmarks bar is always on. (#357)
- Hune is translated more completely in its other languages. Tell us about a translation that sounds wrong. (#434)
- Backups of tabs and spaces are listed by day, and old automatic ones are thinned out. (#411)
- More built-in pages, such as the PDF tools and translation pages, follow Hune's colors. (#412)

<details>
<summary>Developer changelog</summary>

### Feat

- Hune's own ad and tracker blocker (#407) (#413)
- Page translation offered, with a button beside the domain (#385)

### Fix

- Memory: closed windows leave nothing behind, the monkey's freeze explained (#425) (#431)
- A secure connection that cannot be made says so and leaves a way back (#432) (#435)
- The usual sites from the first click, and the new tab links with their icons (#427) (#428)
- Site icons in the address list, readable day and night (#408) (#415)
- Pages: no PDF editor card at the foot of about:pdf (#420) (#422)
- A window starts in Hune's colours, page area and coloured spaces included (#372) (#416)
- Backups: old automatic copies of tabs and spaces thin out, the list is in days (#411) (#419)
- Built-in pages in Hune's colours, about:rights opens the licences (#418)
- Import: sign-in providers stay signed in after an import from a Chromium browser (#409)
- A link opens alone, Settings lists the spaces, ads named only with a blocker (#406)
- Backup counts, cut import button, globe at night, stuck routes check, action pin test (#399) (#401)
- Nothing moves behind the Ctrl+T launcher (#393)
- Import: sign-in providers stay signed in after an import (#390)
- A closed tab leaves the list on the next frame (#184) (#389)
- Space menu names, tooltips and separators, memory page plurals (#371, #376) (#384)
- Nothing that is off shows at start, and the new tab page's buttons no longer start as if pressed (#383)
- Theme: 2 px more under the bookmarks bar (#386)
- Address bar site tools button and Translate page icon (#381)
- Document icons and accepted updates after an in-app update (#382)

### Import

- Opera's bookmarks come in; measure start-up and sleeping tabs (#171, #270) (#387)

### Perf

- The bars' fonts are loaded once per start, not twice (#357) (#421)
- A start that no longer waits for the bookmarks bar, with a complete first frame (#357) (#397)
- First cuts in memory, and what each process holds (#374) (#395)

### Other changes

- The icons-only sidebar's edge can be dragged again (#440) (#443)
- Empty lists and pages: the words alone, no wave (#442)
- No interface text left in English in the 11 languages (#434) (#437)
- Ctrl+T while a page loads: the floating field stays empty (#438)
- Ctrl+Shift+Tab opens the switcher, the command palette is translated (#424) (#430)
- The bookmarks bar no longer covers the sidebar's New tab (#423) (#429)
- Address bar: the site tools, shield and icon stay after a text left unvalidated (#417)
- Installer smoke test: read the icon line as soon as it is logged (#153) (#396)

### Behind the scenes

- ci: Check.ts once per commit, visual bench in 8 shards, blank error pages (#388)
- docs: The 1.0.5 notes, complete in 12 languages (#445)
- docs: Tabs left awake, measured and not shipped (#374) (#402)
- docs: Release notes for 1.0.5 (#392)
- docs: Features, handoff and release status after 1.0.4; product taste in the design rules (#379)
- docs: README without the old recordings, headed changelog for 1.0.3 and 1.0.4 (#373)
- docs: README and project status for 1.0.4 (#364)
- qa: Blocker-lists kills Hune while it really reads the lists (#407) (#446)
- qa: Deep sweep of the interface, run by hand at the end of a version (#414)
- release: Verify after patches, headed notes, site version follows (#380)
- test: New tab answers every click, at every height, with a real cursor too (#423) (#444)
- test: Backup-thin gives the same result at any hour (#411) (#433)
- test: Browsers started by the scripts get pipes, not the null device (#398) (#400)

### Pull requests

- release: 1.0.4 (#361)
- docs: README and project status for 1.0.4 (#364)
- docs: README without the old recordings, headed changelog for 1.0.3 and 1.0.4 (#373)
- docs: state after 1.0.4 and product taste in the design rules (#379)
- release: verify after patches, headed notes, site version follows (#380)
- fix: site tools button (suggestions, saved icon) and Translate page icon (#381)
- fix: document icons and accepted updates after an in-app update (#382)
- fix: nothing that is off shows at start, and the new tab page's buttons no longer start as if pressed (#383)
- fix: space menu names, tooltips and separators, memory page plurals (#371, #376) (#384)
- feat: page translation offered, with a button beside the domain (#385)
- fix(theme): more room under the bookmarks bar (#386)
- import: Opera's bookmarks come in; measure start-up and sleeping tabs (#171, #270) (#387)
- ci: check.ts once per commit, visual bench in 8 shards, blank error pages (#388)
- fix: a closed tab leaves the list on the next frame (#389)
- fix(import): sign-in providers stay signed in after an import (#390)
- docs: release notes for 1.0.5 (#392)
- fix: nothing moves behind the Ctrl+T launcher (#393)
- perf: first cuts in memory, and what each process holds (#374) (#395)
- installer smoke test: read the icon line as soon as it is logged (#153) (#396)
- perf: a start that no longer waits for the bookmarks bar, with a complete first frame (#357) (#397)
- test: browsers started by the scripts get pipes, not the null device (#398) (#400)
- fix: small 1.0.5 bugs (backup counts, import button, globe at night, stuck routes check) (#401)
- docs: tabs left awake, measured and not shipped (#374) (#402)
- fix: a link opens alone, Settings lists the spaces, ads named only with a blocker (#406)
- fix(import): sign-in providers stay signed in after an import from a Chromium browser (#409)
- feat: Hune's own ad and tracker blocker (#407) (#413)
- qa: deep sweep of the interface, run by hand at the end of a version (#414)
- fix: site icons in the address list, readable day and night (#408) (#415)
- fix: a window starts in Hune's colours, page area and coloured spaces included (#372) (#416)
- Address bar: the site tools, shield and icon stay after a text left unvalidated (#417)
- fix: built-in pages in Hune's colours, about:rights opens the licences (#418)
- Backups of tabs and spaces: old copies thin out, the list is short and in days (#419)
- perf: the bars' fonts are loaded once per start, not twice (#357) (#421)
- fix(pages): remove the PDF editor card from about:pdf (#422)
- fix: the usual sites from the first click, and the new tab links with their icons (#427) (#428)
- The bookmarks bar no longer covers the sidebar's New tab (#423) (#429)
- Ctrl+Shift+Tab opens the switcher, the command palette is translated (#424) (#430)
- fix(memory): closed windows leave nothing behind, the monkey's freeze explained (#425) (#431)
- test: backup-thin gives the same result at any hour (#433)
- fix: a secure connection that cannot be made says so and leaves a way back (#432) (#435)
- No interface text left in English in the 11 languages (#434) (#437)
- Ctrl+T while a page loads: the floating field stays empty (#438)
- Empty lists and pages: the words alone, no wave (#442)
- The icons-only sidebar's edge can be dragged again (#440) (#443)
- test: New tab answers every click, at every height, with a real cursor too (#423) (#444)
- docs: the 1.0.5 notes, complete in 12 languages (#445)
- qa: blocker-lists kills Hune while it really reads the lists (#407) (#446)

</details>

## 1.0.4 (2026-12-23)

Hune 1.0.4 brings a tidier design, a site tools button, a primary password, more of your old browser when you import, faster waking of sleeping tabs, and many fixes.

### Fixed

- A slow memory leak when closing tabs is fixed. (#203)
- The passwords page shows, copies, edits, deletes and exports again, and the primary password can be changed. (#104)
- "Site access" now shows for more extensions and applies at once. (#328)
- Buttons, the address bar and bookmarks no longer overlap when the sidebar shows icons only or is compact. (#121)
- Pop-up windows open without the sidebar, and drop-down lists on web pages keep the page's colours. (#134)
- Extensions you allow in private windows now show there. (#201)
- Importing history from a Chromium browser no longer misses the most recent visits. (#76)
- Uploads could arrive empty on some sites when certain extensions were installed. This is fixed. (#338)
- The full screen message now fades and slides in. (#136)
- PDF and web page files now have their own icons in File Explorer, on a fresh install or after running the installer; an update from inside Hune does not change them yet. (#153)
- Some site icons, extension icons, the sidebar's glow and the Ctrl+T suggestions now display correctly. (#159)

### Added

- Site tools: one button by the address for the link, screenshots, bookmarks, extensions and permissions. (#108)
- Primary password: offered in the welcome tour and passwords page. Saved passwords lock after 15 minutes idle or on sleep. (#104)
- Import from Chrome, Edge, Brave, Vivaldi and Opera can now bring your open tabs, pinned tabs and tab groups. (#171)
- Translate page is now in the main menu and in the page's right-click menu. (#101)
- Deleting a space can now erase its cookies and site data. (#356)

### Changed

- Hune now asks before downloading an update, and says when it fixes security problems. Automatic downloads can be turned on in Settings. (#132)
- Import brings more of your sign-ins, from Zen, Firefox, LibreWolf, Waterfox and Chromium browsers. Those a browser locks to itself, as recent Chrome does, stay behind. (#174)
- New spaces share your sign-ins by default. When a space keeps its own and you are signed in from another one, Hune offers to open the page there. (#315)
- The tab, link and page right-click menus are shorter and grouped. Tab menu entries you miss can be turned back on in Settings. (#104)
- Slimmer top bar, optional bookmarks bar. With the address in the sidebar, bookmarks move up. (#104)
- Dialogs, panels, notices, find, error pages, video and PDF now match Hune. Confirmations show at the page's bottom. (#104)
- Hune's pages can undo removals, and empty lists say what to do. (#104)
- Sidebar and spaces: unread counts on icons, easier tab buttons, the space's name when you switch, and a compact sidebar that leaves when you press Escape or click the page. (#104)
- Shortcuts for History, Bookmarks and Downloads open Hune's own pages. The old side panels can be turned back on in Settings. (#281)
- Closing one of two windows now moves its tabs into the window that stays. (#303)
- Waking a sleeping tab and loading pages are faster, for a little more memory. (#203)
- Hune now runs a fully optimized build of its engine, Firefox 162.0.1. (#173)

### Removed

- The hidden top bar mode; a profile that had it gets the reduced bar. (#121)

### Engine and security

- Uploads streamed by a site no longer arrive empty with an extension that reads request bodies
- Residue baseline for Floorp v12.21.6, local package checks
- Floorp v12.21.6, runtime daily-1240 (Firefox 162.0.1, PGO)

### Pull requests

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

### Security

- Hune's engine moves to Firefox 162.0.1, which fixes a high-severity security flaw that a web page could trigger. (#173)

### Fixed

- Tabs fall asleep only after the delay set in Settings. Before, other tabs could fall asleep after about a minute when memory ran low. The memory rule and its setting are gone. (#259)
- In the icons-only sidebar, the tab in front shows the same small close mark in its corner as the other tabs, not a big x. (#250)
- With the sidebar set to icons only, Hune no longer opens with the wide sidebar for a moment before shrinking it to icons at start-up. (#260)
- In full compact mode, after restarting Hune the address bar no longer starts on top of the Reload button: Back, Forward and Reload stay visible in front of it. (#258)
- On a new profile, tracking protection no longer shows Standard for the first seconds. Strict applies from the first window, and a Standard you chose yourself is kept. (#188)
- In the icons-only sidebar, the small Never sleep dot on the selected tab no longer sits on a box of another colour, by day and by night. (#251)
- Opening Hune with many sleeping tabs is much faster and lighter: sleeping tabs no longer start a process each. In a test with 150 sleeping tabs, start-up took 1.4 s and 0.6 GB instead of 6.7 s and 3.9 GB. (#203)

### Changed

- Interface size now says that a fixed size ignores the Windows scale, and Settings warns when that size, with the default zoom, would make the interface too small or too big. (#261)
- What's new now opens by itself right after Hune updates itself, even on an older profile. It starts with updates from 1.0.3 on. (#252)
- Each release now carries its notes in every interface language, so What's new and the update notes appear in your language, not in English. (#249)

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
