# Verification of v0.9 (phase P10)

Written 2026-12-07 on `features/v09-p10` (from `gecko` at `ed7d165`, P0 to P9
merged). Each criterion of `docs/plans/v0.9.md` and each point of issue #57 is
checked against the merged code and the reports of real Windows CI runs, not
against the phase agents' own summaries.

## Sources of proof

- **CI**: the Windows test workflow (`hune-gecko-windows.yml` with
  `test=true lang=fr-FR`, which calls `hune-gecko-test.yml`): build, the
  installer, `hune/qa.ts` (every `qa-*.ts` module, real windows on the runner,
  temporary profiles and a temporary `APPDATA`), the visual bench in four shards
  (day and night, 1x and 2x) and the installer smoke test.
  - Reference run for this audit: **47748135692** (`features/v09-p1` at
    `9653e14`, the last commit before the P1 merge into `gecko`): 56 checks, 56
    ok, 0 finding, one skip with its reason (`mica`, below).
  - Final run of this branch: **47756392679** (`features/v09-p10` at `10f1332`):
    build, test, the four visual shards and the merge all green at the first
    attempt; 56 checks, 56 ok, 0 finding, the same single skip (`mica`). Its
    installer is the candidate Thomas tests
    (`Hune-0.1.0-gecko.1-windows-x86_64-setup.exe`, 96,413,283 bytes, SHA-256
    `2d7a1f91f96f08ea4f75473409779ed463a7bc2e18709183e3c1ad19ec43ca06`). Commits
    after it touch documentation only.
  - Run of `fix/v09-remaining` (CA-10, CA-14, CA-43, CA-73): **47785732390**
    (`bb7f24a`, `gecko` merged in): green at the first attempt, 64 checks, 64
    ok, 0 finding, the same single skip (`mica`).
- **Host**: `deno run -A hune/check.ts` (format, lint, types, unit tests) and
  `deno task test:host` (2312 passed, 0 failed, 11 ignored) in `gecko/`, on
  Windows, on this branch.
- **Not proven**: nothing ran that shows it; Thomas checks it by hand.

Status words: **CI** (proven by a CI check), **host** (proven by a host test
only), **partial** (proven in part; what is missing is said), **manual** (not
provable on the runner; Thomas checks it), **not met**.

## Acceptance criteria

| CA    | What                                                                    | Proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status          |
| ----- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| CA-01 | New tab is Hune's page from every entry point                           | QA `newtab-url`: `AboutNewTab.newTabURL` is `about:newtab` (Hune's about module, not a dev port) on first start and after a restart; Ctrl+T, the button and the menu leave `about:newtab` at 2 s and 8 s; Ctrl+Shift+T on an empty history opens nothing (Firefox's own behaviour, allowed). QA `newtab-page` reads Hune's page in that tab (`desert-day.webp`, clock, search). The plan named the `chrome://` URL; `about:newtab` serves the same page                                                                                       | CI              |
| CA-02 | No dev URL in the package                                               | `package.ts` scan before packing (`hune/devurls.ts`, `devurls_test.ts`: loose files, inside `.ja`, inside `.ja` in `.xpi`, addresses built at run time); QA `no-dev-urls` on the installed folder: `found: []`                                                                                                                                                                                                                                                                                                                                | CI              |
| CA-03 | No dev-port fallback outside `import.meta.env.DEV`                      | `devurls_test.ts`, CA-01                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | CI              |
| CA-04 | uBlock Origin unpinned                                                  | QA `adblock-unpinned`: area `unified-extensions-area`, nothing in `nav-bar`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | CI              |
| CA-05 | No picture-in-picture toggle on videos by default                       | `hune/prefs/hune.js:445` sets the toggle pref false; QA `prefs` runs `prefcheck` (295 Hune prefs, 295 applied, 0 differ); the switch is in Settings (`settings.js:593`)                                                                                                                                                                                                                                                                                                                                                                       | CI              |
| CA-10 | No native `<select>` in Hune's pages                                    | Welcome and import: QA `onboarding` scan. Settings, extensions and the library pages (history, bookmarks, downloads, passwords) now draw `HuneSelect` too (#59): `firstrun_test.ts` scans every page with no pending list; QA `selects` opens a Settings and a History select, checks no native `<select>`, the menu inside the window and a keyboard pick. Green in run 47785732390                                                                                                                                                          | CI              |
| CA-11 | Import step fits with no scroll                                         | QA `onboarding-fit`: every step at 1440x900, import and spaces at 1024x768, `scrollHeight == clientHeight`                                                                                                                                                                                                                                                                                                                                                                                                                                    | CI              |
| CA-12 | Per-row import progress and summary                                     | QA `import-progress`: waiting, running with counts, done, summary "2,800 items brought in." (slow fake importer)                                                                                                                                                                                                                                                                                                                                                                                                                              | CI              |
| CA-13 | Brave, Ecosia, Qwant, You.com logos                                     | QA `engines-logos`: local icon server fixture, letter tile when no icon, real engines with `image: true, loaded: true`                                                                                                                                                                                                                                                                                                                                                                                                                        | CI              |
| CA-14 | Spaces step: create, edit, remove                                       | QA `onboarding-spaces`: name, colour, icon, remove, add back, kept after "Open Hune". Up to six spaces as the plan says (`MAX_SPACES` 6, `hune-spaces` takes six; the step's grid is two columns, three rows); QA adds up to six, removes one, adds back, and checks the five named spaces made. Green in run 47785732390                                                                                                                                                                                                                     | CI              |
| CA-15 | Language change without reload                                          | QA `onboarding-language`: same `document`, 12 samples shown at full opacity, title translated in place                                                                                                                                                                                                                                                                                                                                                                                                                                        | CI              |
| CA-16 | "Fetch icons" after an import, cancellable                              | QA `import-favicons`: offer shown, 2 icons found, limits (redirect, big, loopback) refused, no leak                                                                                                                                                                                                                                                                                                                                                                                                                                           | CI              |
| CA-20 | Compact edge reveal                                                     | QA `compact-reveal`: 12 px zone full height, dwell 60 ms, sidebar and top bar shown                                                                                                                                                                                                                                                                                                                                                                                                                                                           | CI              |
| CA-21 | Icons only in the layout menu, centred                                  | QA `icons-only-geometry`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | CI              |
| CA-22 | Sidebar resize keeps the card aligned                                   | QA `sidebar-resize`: 200, 280, 360, 420, 480 px, gap 4 px, same background                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | CI              |
| CA-23 | Tab menu by context                                                     | QA `tab-menu-context`: one space and one tab, two tabs, closed tab                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | CI              |
| CA-24 | "New tab" row like a tab row                                            | QA `newtab-row`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | CI              |
| CA-25 | Space name opens a menu; separate footer                                | QA `space-menu`: edit, icon, theme, snapshot (delete with two spaces), footer surface                                                                                                                                                                                                                                                                                                                                                                                                                                                         | CI              |
| CA-26 | Menu hover contrast at least 1.15:1                                     | QA `menu-hover`: history submenu and tab menu, 1.215 day, 1.292 night                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | CI              |
| CA-30 | Folders: create three ways, colour, icon, kept                          | QA `folders` (button in the sidebar head, tab menu, look kept); `huneTabs.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                            | CI              |
| CA-31 | Fold, hold tabs, per space, sleep                                       | QA `folders` (fold, space); sleep on fold reads Hune's request even when Firefox refuses the unload (commit `241e585`). Real memory given back by a folded folder on a real PC: **manual**                                                                                                                                                                                                                                                                                                                                                    | partial         |
| CA-32 | No "group" in the interface                                             | `folders_test.ts` (11 languages)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | host            |
| CA-40 | In-panel colour picker                                                  | QA `space-colour`: no native colour input, real mouse events move the dot and `--g1`, hex typed                                                                                                                                                                                                                                                                                                                                                                                                                                               | CI              |
| CA-41 | Real see-through (Mica) on Windows 11                                   | QA `mica` checks the transparency chain (prefs, `-moz-windows-mica`, transparent root) but **skips the pixel test**: the runner has no GPU and draws no backdrop. `widget.windows.mica` is on (`hune/prefs/space-theme.js`), with the Mica material (`widget.windows.mica.toplevel-backdrop` 1, decision of 2026-12-07; acrylic is 2)                                                                                                                                                                                                         | manual          |
| CA-42 | No space layer behind a loading page                                    | QA `loading-clean`: `background-image: none`, no animation, at start and after 800 ms                                                                                                                                                                                                                                                                                                                                                                                                                                                         | CI              |
| CA-43 | Global tint in Settings > Appearance                                    | Control in Settings > Appearance > Global tint (`settings-tint.js`, #60): swatches, a picker (saturation and brightness, hue, hex) and the angle (dial and eight directions), no system control. QA `global-tint` renders from the prefs, then drives the control (swatch, direction, typed hex, dial key, None), and after a restart reads the same tint in the window and in Settings, then again once the restored Settings tab has loaded (a restored tab used to write its stale hex back, fixed in `bb7f24a`). Green in run 47785732390 | CI              |
| CA-50 | Address bar focus does not grow; 2 px ring; side width                  | QA `urlbar-focus`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | CI              |
| CA-51 | Popups take the space tint                                              | QA `popup-tint`: six surfaces differ between two spaces                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | CI              |
| CA-52 | Close button in the corner                                              | QA `caption-corner`: right edge = window width, top 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | CI              |
| CA-53 | Private window in Hune's style                                          | QA `private`: no violet, no gradient, Hune's private mark; bench. The private icon group inside `hune.exe` is not replaced (rcedit sets the first group only; `private_browsing.exe` is)                                                                                                                                                                                                                                                                                                                                                      | CI (icon limit) |
| CA-54 | Zoom pill                                                               | QA `zoom-pill`: 110 % after a wheel, hidden after the wait, reset to 100 %                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | CI              |
| CA-55 | Site security popup redesigned                                          | bench `panel-site`, `panel-site-space-cool`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | CI (bench)      |
| CA-56 | Every shortcut listed; Ctrl+Shift+B                                     | `shortcuts_test.ts` (doc equals the list); QA `shortcuts`: 95 keys, none unknown, bookmarks bar toggles. Each listed shortcut is **not** sent one by one                                                                                                                                                                                                                                                                                                                                                                                      | partial         |
| CA-57 | Nothing closer than 8 px to a card edge                                 | QA `edge-distance` measures two items of the top bar only, not every phase 5 screen                                                                                                                                                                                                                                                                                                                                                                                                                                                           | partial         |
| CA-60 | No space glow on Hune's pages                                           | QA `pages-glow`: seven pages, day and night                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | CI              |
| CA-61 | Error pages in Hune's design, retry works                               | QA `neterror` (refused port, Hune look, retry reaches the page, day and night); `about:certerror` loads in QA `pages` and the bench                                                                                                                                                                                                                                                                                                                                                                                                           | CI              |
| CA-62 | Every old setting has a home                                            | `settings_coverage_test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | host            |
| CA-63 | Bookmarks breadcrumb, extensions header                                 | bench                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | CI (bench)      |
| CA-70 | New tab mock-up approved first                                          | `design/refonte/08-newtab.html` and shots posted on #57; Thomas chose a mix of A and B (decision 2026-12-07, not written on #57)                                                                                                                                                                                                                                                                                                                                                                                                              | done            |
| CA-71 | Built page matches, one of the three pictures                           | QA `newtab-page`: picture follows the theme and the glow switch; bench `newtab-*`                                                                                                                                                                                                                                                                                                                                                                                                                                                             | CI              |
| CA-72 | Three pictures ship, under 400 KB at 2560 px                            | `newtab_test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | host            |
| CA-73 | Background control live and kept after restart                          | QA `newtab-background`: clicks Plain colour, picks a free colour, then Honey in Settings, the new tab page follows each; a restart on the same profile restores the Settings tab, which must not write its stale free colour back (fixed on `features/v09-rc2`), then shows the same background on the page and in Settings. Green in run 47785732390 before the restore part was added                                                                                                                                                       | CI              |
| CA-80 | Icon mark 56 to 62 % of the tile                                        | `icon_test.ts` (16, 24, 32, 48; app and private icons)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | host            |
| CA-81 | Icon sheet beside Windows' icons                                        | `hune/branding/icon-sheet.py` makes it; the PNG is not committed. Thomas looks at the taskbar                                                                                                                                                                                                                                                                                                                                                                                                                                                 | manual          |
| CA-90 | No English left in French                                               | `locales_pages_test.ts` (pages and window, ten languages, placeholders kept); QA `strings`                                                                                                                                                                                                                                                                                                                                                                                                                                                    | CI              |
| CA-91 | `qa.ts` green in CI                                                     | run 47748135692; final run below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | CI              |
| CA-92 | Chromium and Firefox import with hand-made fixtures in the real browser | **Not written.** Only the Zen import runs end to end in QA (`onboarding`, `import-progress` uses a fake importer); Chromium has unit tests (`import_test.ts`)                                                                                                                                                                                                                                                                                                                                                                                 | not met         |
| CA-93 | Menu sweep (every item clicked)                                         | **Not written**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | not met         |
| CA-94 | Start and memory budgets in CI                                          | **No `budget` check.** Local measurement below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | not met         |
| CA-95 | `check.ts`, `test:host`, no profile data                                | host and CI `step-check`; `qa-real-folders`, `sandbox-dirs`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | CI              |

## Issue #57, point by point

| #    | Thomas's point                                           | Where it is answered                                                                                                         | Status                  |
| ---- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 1    | New tab opens `localhost:5186`                           | CA-01, CA-02, CA-03                                                                                                          | CI                      |
| 1b   | Error page and its orange logo                           | CA-61                                                                                                                        | CI                      |
| 2    | Import: profile select options are raw text              | CA-10 (welcome and import)                                                                                                   | CI                      |
| 2b   | Import step scrolls; no real progress                    | CA-11, CA-12                                                                                                                 | CI                      |
| 3    | uBlock pinned                                            | CA-04                                                                                                                        | CI                      |
| 4a   | Colour dot does not move, no colour can be picked        | CA-40                                                                                                                        | CI                      |
| 4b   | Blur does nothing                                        | Blur and transparency act on the Windows 11 backdrop only where it is drawn (P4); on the runner nothing is behind the window | manual                  |
| 4c   | See-through mode (Mica, #56)                             | CA-41                                                                                                                        | manual                  |
| 4d   | Any theme colour plus orientation                        | CA-43: Settings > Appearance > Global tint                                                                                   | CI                      |
| 5    | New tab background; wallpaper setting lost               | CA-71, CA-72, CA-62                                                                                                          | CI                      |
| 6    | Compact: hover zone, top bar, icons only, resize         | CA-20, CA-21, CA-22                                                                                                          | CI (feel: manual)       |
| 7    | Loading backdrop                                         | CA-42                                                                                                                        | CI                      |
| 8    | History submenu hover                                    | CA-26                                                                                                                        | CI                      |
| 9    | Tab menu shows options that do not apply                 | CA-23                                                                                                                        | CI                      |
| 10   | Tab folders with colour and icon                         | CA-30, CA-31, CA-32                                                                                                          | CI (drag: manual)       |
| 11   | PiP toggle on videos                                     | CA-05                                                                                                                        | CI                      |
| 12   | Engine logos are letters                                 | CA-13                                                                                                                        | CI                      |
| 13   | Spaces step: several spaces, colour, icon                | CA-14 (six at most)                                                                                                          | CI                      |
| 14   | Language flash                                           | CA-15                                                                                                                        | CI                      |
| 15   | Space name menu; separate space area                     | CA-25                                                                                                                        | CI                      |
| 16   | Address bar focus, side width, extensions button         | CA-50, CA-04                                                                                                                 | CI                      |
| 17   | "New tab" and tabs the same size                         | CA-24                                                                                                                        | CI                      |
| 18   | Menus follow the space colour                            | CA-51                                                                                                                        | CI                      |
| 19   | Glow on Hune's pages; extensions header                  | CA-60, CA-63                                                                                                                 | CI                      |
| 20   | Spacing pass; close button in the corner                 | CA-52 (corner); CA-57 only in part                                                                                           | partial                 |
| 21   | Bookmarks page                                           | CA-63                                                                                                                        | CI (bench)              |
| 22   | Private window and icon                                  | CA-53                                                                                                                        | CI                      |
| 23   | Zoom indicator                                           | CA-54                                                                                                                        | CI                      |
| 24   | Site security popup                                      | CA-55                                                                                                                        | CI (bench)              |
| 25   | Shortcuts; bookmarks bar                                 | CA-56                                                                                                                        | partial                 |
| 26   | Favicons on import                                       | CA-16                                                                                                                        | CI                      |
| 27   | New tab redesign (later comment)                         | CA-70, CA-71                                                                                                                 | CI                      |
| 28   | App icon too big (later comment)                         | CA-80, CA-81                                                                                                                 | host + manual           |
| P0   | The bench overwrote Zen's `profiles.ini` (later comment) | QA `real-folders`, `sandbox-dirs`, `qa_sandbox_test.ts`; CI disables the runner's own Firefox tasks first                    | CI                      |
| Note | Installer slow to run                                    | `docs/light.md`, "Installer run time": 17.9 s to 9.9 s on the runner with `omni.ja` (Firefox 13.0 s)                         | CI (runner); PC: manual |

## Small fixes made in P10

- Space theme panel (`hune-space-theme/panel.ts`): the saturation and brightness
  area now has `aria-valuemin`, `aria-valuemax` and `aria-valuenow`; a pending
  colour frame is cancelled when the panel closes.
- Folders (`hune-tabs/index.ts`): the redraw after a tab event is coalesced into
  one timer, cleared on cleanup.
- `TOUCHED.md` and the tint comment in `hune-space-theme/index.ts` no longer
  claim a pref or a settings control that does not exist.
- `hune/perfmon.ts`: every live sample is appended to a daily JSONL file
  (`%USERPROFILE%\hune-perf-live`), with a CSV export per day.

## Left out on purpose (too big or uncertain for P10)

- The import fixtures for Chrome, Edge and Firefox in the real browser (CA-92),
  the menu sweep (CA-93), the shortcut sweep that sends every key (CA-56), the
  CI budget check (CA-94), the full edge-distance audit (CA-57).
- Folder looks are capped (`hune-tabs/looks.ts`, `MAX_LOOKS`, raised from 200 to
  1000 in the follow-up): a look is dropped when its folder closes, so the cap
  only bounds the looks left by windows that closed unseen. Pruning by live
  folders still needs the closed windows of the session.
- The private icon group inside `hune.exe` (rcedit sets the first group only;
  replacing another group needs a resource tool the repo does not use, and its
  effect on the taskbar cannot be seen on the runner). Kept open on #62.
- The origin of the three desert pictures (`design/brand/hero-*.jpg`): generated images
  whose tool and prompt are not recorded (`THIRD-PARTY-NOTICES.md`). Thomas
  confirms the source before a public release.
- The build's version is still `0.1.0-gecko.1` (installer
  `Hune-0.1.0-gecko.1-windows-x86_64-setup.exe`); no v0.9 or v1 number yet.

## Thomas checks by hand

On the installer below, at the screen, with a fresh install first and then an
install over v0.8:

1. **Install over v0.8.** v0.9 packs the interface into `omni.ja`; the installer
   smoke test only upgrades a build over the same build. Install v0.9 over the
   installed v0.8 and check that the profile, tabs and spaces are kept and that
   Hune starts.
2. **Mica and blur on Windows 11 with a GPU** (CA-41, #57 4b/4c): turn on
   transparency in the space theme panel; the desktop must show through the
   frame, the page card stays opaque. Check contrast and tint under Mica, day
   and night.
3. **Folded folder sleep** (CA-31): fold a folder of a few heavy tabs; Task
   Manager shows the memory given back.
4. **Drag and drop of tabs**: a tab onto a tab makes a folder; a tab onto a
   folder moves it in.
5. **Compact mode feel** (CA-20): edge reveal, top bar, icons only, sidebar
   resize.
6. **Import from his real Zen, Firefox and Chrome** (CA-92 is not covered by
   CI): select menu, progress, no scroll, the icon offer; counts.
7. **App icon** on the taskbar, Start and Alt+Tab beside other apps (CA-81).
8. **Settings selects** (CA-10): open a dropdown in Settings, Extensions and
   History; day and night.
9. A day of normal use: memory with YouTube against his earlier 1,033 MB.

## Installed-build test, 2026-12-07

An agent installed the candidate (`2d7a1f91…43ca06`) in a sandbox and listed 17
defects (the French report kept beside the second candidate as
`RAPPORT-TEST-rc1.md`). Fixed in `fix/v09-chrome` (`c5a48a8`, merge `6b569ba`),
`fix/v09-behaviour` (`38ad0aa`, merge `52c15ce`) and `fix/v09-remaining` (merge
`8277950`). Proof: the QA report of run **47785732390** (64 checks, 64 ok, one
skip: `mica`) and the host tests, which CI also runs in its `check` step. "Code
only" means the change is in `gecko` but nothing measures it.

| #         | Defect                                                                                           | In `gecko`                                                                                                   | Proof                                                                                                                             | Not measured                                     |
| --------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1         | Arabic: address field 0 px wide, far off screen                                                  | yes (`topbar.ts` measures from the bar's start side)                                                         | QA `rtl-chrome`: field 720 of 1424 px, nothing past the edges, day and night, compact sidebar off the page                        | other RTL screens than the main window           |
| 2         | Compact mode key: Ctrl+O shown, Ctrl+Shift+B announced                                           | yes (both pages read the live key)                                                                           | QA `compact-key`: a real Ctrl+B turns compact on and off; Appearance and Shortcuts both show "Ctrl+B"                             |                                                  |
| 3         | Sleep after the delay only above the memory threshold                                            | yes (the delay is a rule of its own)                                                                         | QA `tab-sleep`: threshold 1,000,000 MB, delay 1 min, the old tab sleeps, the fresh and front tabs do not; `tabAutoUnload.test.ts` |                                                  |
| 4         | A tab of another space shown after a language change                                             | yes                                                                                                          | QA `spaces-locale`: ten hot language changes, each tab stays in its space and container                                           | the race was seen once; a real install over days |
| 5         | Shortcuts page half in English                                                                   | yes (41 strings, 11 languages)                                                                               | host `locales_pages_test.ts` fails on any unlocalised visible word of the page                                                    |                                                  |
| 6         | "Clear…" not translated                                                                          | yes                                                                                                          | host `locales_pages_test.ts` (`confirmButton()` label and question)                                                               |                                                  |
| 7         | Compact peek sidebar too see-through                                                             | yes (`compact.css`: opaque, themed under Mica too)                                                           | none: `compact-reveal` reads element opacity, not the background's alpha                                                          | **not measured**; Thomas looks                   |
| 8         | Site panel says "secure" on http                                                                 | yes                                                                                                          | QA `site-panel-http`: "Connection not secure" on a local http page                                                                | a real public http site                          |
| 9         | About: "Hune" against the top; "portable" on an installed build                                  | yes                                                                                                          | none                                                                                                                              | **not measured**                                 |
| 10        | Icons only: folder icon cut                                                                      | yes                                                                                                          | QA `chrome-align`: the folder tile is 32 px, inside the 48 px sidebar, on the icon column                                         |                                                  |
| 11        | Narrow sidebar: "Pe" without ellipsis                                                            | yes (the name hides)                                                                                         | none                                                                                                                              | **not measured**                                 |
| 12        | Private pill taller than the buttons                                                             | yes                                                                                                          | QA `chrome-align`: pill and reload share their centre line (22 px)                                                                |                                                  |
| 13        | Welcome: DuckDuckGo title against the card top                                                   | yes (cards grow)                                                                                             | none                                                                                                                              | **not measured**                                 |
| 14        | New tab date: double space, capital                                                              | yes (keeps the language's case)                                                                              | none                                                                                                                              | **not measured**                                 |
| 15        | Menu key names mixed; "Theme: Light" for night; settings search cut                              | yes                                                                                                          | host `appmenu_test.ts` (key names); "Day or night" label in `settings.js`                                                         | the search field's width                         |
| 16        | English accessibility labels in the space and theme editors ("Briefcase", "Dusk", "Lavender")    | yes in RC3 (24 icon and colour names in 11 languages, `hune-theme/locale.ts`; host test `key_names_test.ts`) | none                                                                                                                              | **open** (#62)                                   |
| 17        | Update check 404 at start                                                                        | quieted, not fixed: one console warning per launch, no retry; `dl.hunebrowser.app` serves nothing yet        | host `update_test.ts`                                                                                                             | the server side                                  |
| (install) | Windows App SDK DLLs (`Microsoft.WindowsAppRuntime.dll`, `Microsoft.UI.*`) in the install folder | **no**: they come with Floorp's runtime and are still packed (`sizes.txt` of the run)                        |                                                                                                                                   | **open** (#63)                                   |

Thomas's own look at the installed build, against the checks:

| Remark                                            | Check                                                                             | Measured                                                |
| ------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Folder tabs one step in, no thread line           | `chrome-align` aligns the folder icon on the column only                          | **no**: indentation and the missing thread are not read |
| Gutter between the sidebar and the page           | `chrome-align`: 8 px from the selected tab to the card (at least 6 asserted)      | yes                                                     |
| Softer space colours                              | none (`popup-tint` only checks that two spaces differ)                            | **no**                                                  |
| Compact mode icon on the left, on the icon column | `chrome-align`: sidebar button, New tab, tabs, folder and space mark share x = 24 | yes                                                     |
| Ctrl+T field centred                              | `chrome-align`: centred within 2 px, 60 % wide at most, a third down              | yes                                                     |
| Private pill aligned                              | `chrome-align`                                                                    | yes                                                     |
| About page                                        | none                                                                              | **no**                                                  |

Also fixed after that run: the free colour of the new tab background
(`settings-wallpaper.js`) wrote its stale value back when session restore
brought the Settings tab back (the cause of the tint bug of `bb7f24a`). QA
`newtab-background` now picks a free colour, then Honey in the same tab, quits
on that tab and reads the background once the restored tab has loaded (branch
`features/v09-rc2`). Run locally, headless, on the portable builds of two CI
runs: on 47785732390 (before the fix) it fails, the restored tab gets `#2a9d8f`
back and writes it over Honey; on 47792702191 (with the fix) it passes, the
input is left out of the saved form and the background stays Honey.

## Second installed-build test (RC2), 2026-12-07

The same agent tested the second candidate (`b56abd0c…e3217cc`, run 47798955640)
and kept its report beside the third one as `RAPPORT-TEST-rc2.md`. It confirmed
28 RC1 fixes with captures and listed defects A to K. Fixed in `fix/v09-rc3`;
the proof is the QA report of run **47819272382** (see "RC3 result" below) and
the host tests. "DOM" means measured in the page code of the headless build, not
on a screen.

| # | Defect (RC2)                                                                      | Fix in RC3                                                                                                                                                                         | Proof                                                                                                                                                                                                                        |
| - | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A | Private pill 8 px above the buttons' line; `chrome-align` measured a hidden pill  | `private.css`: the top bar's own pill is centred (`align-self`); the check measures the widest visible pill                                                                        | QA `chrome-align`; run locally on the RC2 build: fails there (pill 0 to 28 px against the reload icon's centre line 22), green by design after                                                                               |
| B | Key names half English; "Alt+Maison"; menu and page disagree                      | one table per language (`hune-theme/key-names.ts`), written into `shortcut-data.js`, read by both pages and the menu                                                               | host test `key_names_test.ts` (table complete, French names, sentences that quote a key, one function); `shortcut_page_data_test.ts`                                                                                         |
| C | Space name cut to two letters with six spaces                                     | name kept to 8 letters or hidden (tooltip); idle dots 14 px from five spaces; `data-count` on the switcher                                                                         | QA `spaces-switcher` (1, 4 and 6 spaces, day and night); on the RC2 build the label measured 50 px of 58 with 6 spaces hidden by the old rule                                                                                |
| D | `HKCU\Software\Ablaze\Floorp` written at every start, left after an uninstall     | the engine's paths (hune.exe, mozglue.dll, xul.dll) patched to `Software\Hune\Hune-Web`; the uninstaller deletes `Software\Hune`                                                   | smoke test (a start writes nothing under Ablaze, the key is gone after uninstall), workflow step `registry-names`; locally: a patched copy of the RC2 build left 443 Ablaze values untouched and wrote 4 keys under Hune-Web |
| E | Site panel on http: "Be careful on this site. Hune noticed something suspicious." | `hune-site`: over plain http the card says "Connection not secure" (Firefox's translated string) and drops its description; certificate errors keep the alert                      | QA `site-panel-http` (reads the cards shown for the panel's state); host test `huneSite.test.ts`                                                                                                                             |
| F | Ctrl+T field see-through at night                                                 | `misc.css`: the launcher field's fill is the panel colour                                                                                                                          | QA `chrome-align` (field fill alpha at least 0.95, night and day)                                                                                                                                                            |
| G | "Recent links" empty with five pages in the history                               | `newtab.js`: Firefox's cut-off (seven visits in thirty days) lowered to one visit, and a recalculation chunk before the query (a page has no frecency for a while after its visit) | QA `newtab-links`: five hand-made pages, one link visit each, titles, no bookmark; shows nothing on the RC2 build                                                                                                            |
| H | Purple check boxes in the new tab panel by day                                    | `newtab.css`: `hune-ui` keeps the day's orange when a dark free colour gives the page the night ink                                                                                | by reading (no check: needs a free dark colour and the panel open)                                                                                                                                                           |
| I | Letters for Brave, Ecosia, Qwant in the welcome tour                              | **not fixed**: Hune embeds no engine logo; icons come from the search service or the engine's own favicon, which a headless sandbox may not get                                    | issue #64                                                                                                                                                                                                                    |
| J | Sidebar on the right: field 259 px from the left, sidebar button in the middle    | `topbar.ts` places the field again when the sidebar changes side; `topbar.css` pushes the button to the row's end                                                                  | QA `sidebar-right`; fails on the RC2 build (field 255 px, button 980 to 1016 px)                                                                                                                                             |
| K | "Make Hune your default browser?" at the third launch                             | none: it is the reminder's design                                                                                                                                                  | `default_reminder_test.ts`                                                                                                                                                                                                   |
| - | Work space almost grey                                                            | `sidebar.css`: the frame tint is mixed over white, not over the warm sand                                                                                                          | QA `space-tint`: eight colours, chroma and hue; fails on the RC2 build for sage, teal, sky and violet                                                                                                                        |
| - | English accessibility labels of the editors (#62)                                 | 24 icon and colour names in the 11 languages                                                                                                                                       | host test `key_names_test.ts`                                                                                                                                                                                                |

Not measured on a screen (a window is needed): the panel's look over http (the
test reads the cards the panel shows), the private pill on Windows 11, the
launcher field's blur. Still open: engine logos (#64), the `floorp` Installer
subkeys (#65), the Windows App SDK DLLs (#63), the leftovers of #61 and #62.

RC3 result: CI run 47819272382 (`fix/v09-rc3` at `4be423f`), green at the first
attempt of the full pass (an earlier run of the same branch was cancelled by
hand 7 minutes in, to add a fix to the HKCU snapshot before it could fail): 69
checks, 69 ok, one skip (`mica`, no GPU). New checks measured: `spaces-switcher`
(the name "Personnel" whole, 58 px, with 1, 4 and 6 spaces in a 224 px content
box), `sidebar-right` (field 52 to 772 px next to the reload button at 44,
button 1208 to 1244 px over the sidebar that starts at 1173), `space-tint` (sky
`#D4E3F1`, teal `#CDE7E5`, sage `#DDE7DB`), `newtab-links` (the five pages),
`chrome-align` (launcher field fill `rgb(26, 23, 32)` by night,
`rgb(255, 250, 243)` by day; private pill 8 to 36 px, reload icon 6 to 38 px),
`site-panel-http` (card: "Connection not secure" only), `registry-names` (24
values under `Software\Hune\Hune-Web`, none under Ablaze), the installer smoke
test (including a start of the installed Hune) and `hkcu`. The third candidate
installer is that run's, SHA-256
`e20475104d74c8036af8e006ee5e81da94be3b820cd618995a5c1e059814f50c`.

## Third installed-build test (RC3 to RC4), 2026-12-07

Two points were left open by the RC3 and are closed in `fix/v09-rc4`.

| # | Defect (RC3)                                               | Fix in RC4                                                                                                                                                                                             | Proof                                                                                                                                                                                                                                                                           |
| - | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I | Letters for Brave, Ecosia, Qwant in the welcome tour (#64) | marks packaged in `hune/chrome/pages/engines/*.svg` and chosen by `engine-icons.js` (welcome, new tab, settings); the policy engines' `IconURL` (address bar) is the same drawing, no letter tile left | QA `engines-brands`: fails on the RC3 build (7 findings: three letter tiles, four known engines not on a packaged mark), green on the RC4 build and on CI; host test `engine_icons_test.ts`                                                                                     |
| D | `HKCU\Software\Hune\floorp\Installer\<hash>` (#65)         | `RUNTIME_FIXES` in `apply.ts`: `InstallerPrefs.sys.mjs` builds `Software\Hune\Hune-Web\Installer\<hash>` instead of using `MOZ_APP_NAME` ("floorp")                                                    | `registry-names.ps1` now fails on any key or value named floorp or ablaze under `Software\Hune`; locally, a start of the RC3 build wrote `floorp\Installer\<hash>`, the same build with the fix wrote `Hune-Web\Installer\<hash>` and no `floorp` key; CI step `registry-names` |

Why the registry key could not be patched in the binaries like the others: no
binary holds the words `Installer` and `floorp` together (`hune.exe`,
`mozglue.dll`, `xul.dll` searched in UTF-16 and narrow). The path is built in
JavaScript, in `InstallerPrefs.sys.mjs` of `omni.ja`, from the compiled
`MOZ_APP_NAME`. Changing that constant would also change what other modules read
(`AppConstants.MOZ_APP_NAME`), so only this one line is replaced, as text, at
packaging, like the other runtime fixes. The Hune installer does not read this
key (it holds `installer.taskbarpin.win10.enabled`, for Firefox's own NSIS
installer); the uninstaller deletes `Software\Hune`.

Marks: Simple Icons 13.21.0 (Bing 3.0.1), CC0, brand colour on a white rounded
tile; trademarks of their owners, shown to name the engine
(`THIRD-PARTY-NOTICES.md`). The address bar's own list of config engines
(Google, Bing, DuckDuckGo, Wikipedia) keeps the icons of the runtime's search
configuration (they were present offline in the RC3 build: `blob:` images).

CI run 47842893573 (`fix/v09-rc4`): green, 71 checks, one skip (`mica`).
`engines-brands` ok (all eight tiles on a packaged mark except You.com, which
has its own favicon), `registry-names` ok (24 values under
`Software\Hune\Hune-Web`, no key named floorp). An earlier run of the same code
(47834497901) failed only on `pages`, "pdf (fr-night) did not load", the known
Gecko flake of #49 (no content process started in that session; French and
German only), unrelated to the change.

## Fourth installed-build test (RC4 to RC5), pages, 2026-12-07

Thomas's list for the pages (onboarding, import, icons), `fix/v09-rc5-pages`. To
be validated by the final CI: nothing here was run in a browser (no QA, no Hune
launched, after the PC froze); the host tests, `check.ts` and
`strings.ts --check` pass.

| # | Defect (RC4)                                                         | Change                                                                                                                                                                                                                                                                                                                        | Proof (local) / to validate                                                                                                                                            |
| - | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 | Chrome (and others) shown as a globe in the import step              | marks in `pages/browsers/*.svg` (Chrome, Edge, Firefox, LibreWolf, Zen, Brave, Opera, Vivaldi, Safari, Arc) chosen by `import.js`; no packaged mark: the program's icon, then the first letter; the globe is gone                                                                                                             | `engine_icons_test.ts` (table and files); CI: `engines-brands` now also reads the import step tiles (globe, unloaded)                                                  |
| 2 | Engine marks small or not the real ones                              | the marks were drawn at 20 px inside a tile that is itself 32 px (a 12 px glyph); now drawn at tile size (28 px welcome, 24 settings, 22 new tab) with a larger glyph; glyphs regenerated from Simple Icons 16.38.0 (Ecosia and Qwant had superseded colours); `policies.json` icons follow                                   | `engine_icons_test.ts` (policy icons equal the files); contact sheet rendered with Edge headless and read; CI: `engines-brands` flags a known engine drawn under 24 px |
| 3 | "Fetch icons": 58 of 156                                             | `HuneIconFinder.sys.mjs`: the home page's declared icons, `/favicon.ico`, `/apple-touch-icon.png`, then the https and www forms; bytes sniffed (an ICO sent as octet-stream is kept, an HTML error page is not); result "X of Y sites" and a retry button for the others; the bookmarks and history pages use the same finder | `import_test.ts` (links, sniffing, redirect rule, candidates); CI: `import-favicons` unchanged expectations (no cookie, no referrer, no redirect, size limit)          |
| 4 | Import progress: bars under each row, then text, then the icons band | one round state mark per row (ring, turning ring, check, cross) instead of bars; result line with a dot, the icons offer in its own card                                                                                                                                                                                      | CI `import-progress` (states, counts); not looked at                                                                                                                   |
| 5 | Spaces step: names always editable in the cards                      | the name reads as text; a pencil (or pressing the name) opens it, Enter, Escape or leaving closes it; a new card opens on its name                                                                                                                                                                                            | CI `onboarding-spaces` (inputs are only read-only until opened; the check sets values directly)                                                                        |

Why only /favicon.ico failed: a bookmark often points at a host that serves its
icon from the page (a PNG or SVG on a CDN), only under www., only over https, or
with a wrong content type; `redirect: "manual"` hides the Location header in a
privileged fetch, so a redirect cannot be inspected and stays refused: the https
and www forms are tried instead. Rate: 4 sites at a time, 60 ms gap, at most 5
requests per site form and 20 s per site.

Not done: a local favicon service (nothing reliable and private to ask).
Chromium, Waterfox and 360 have no mark (not in Simple Icons 16.38.0): a letter.

## Fourth installed-build test (RC4 to RC5), chrome, 2026-12-07

Branch `fix/v09-rc5-chrome`. To be validated by the final CI: nothing here was run in a window.

| #   | Defect (RC4)                                                              | Change                                                                                                                              | QA check (new or changed)                                  |
| --- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | right-click layout menu odd, segmented rows, "Sidebar"/"Address" English  | one list of radio items under four headings (compact, sidebar position, address bar, top bar), 6 new strings in 11 languages       | `layout-menu`                                              |
| 2   | theme change leaves the panel in another colour, seams                    | only the body paints the frame; bars, sidebar and browser area transparent; popups follow a space colour and the tint               | `frame-seamless`                                           |
| 3   | start in night then day                                                   | `browser.theme.toolbar-theme` and `content-theme` set from `hune.theme.mode` before the first window (NoranekoStartup) and on change | `startup-theme`                                            |
| 4   | compact: transparent top, side panel hard to open                         | edge zone 24 px (top 16 px), dwell 30 ms, linger 450 ms; peeking top bar solid                                                      | `compact-reveal` (zone sizes), host test `sidebar_test.ts` |
| 5   | bookmarks bar overlaps the page title with the address in the sidebar     | bookmarks height and toolbox height measured also when the field is in the sidebar; bar starts at the card                          | `bookmarks-layout` (8 combinations)                        |
| 6   | too much hover                                                            | hover tint 6 % to 4.5 %                                                                                                             | `frame-seamless` (hover alpha at most 5 %)                 |
| 7   | space switcher too visible, many space menus                              | no surface or ring; one menu: Edit space (name, icon, colour), theme, snapshots, delete                                             | `space-menu` (changed)                                     |
| 8   | Ctrl+T field too small                                                    | 46 % of the window (480 px at least), 52 px high, 18 px text                                                                        | `chrome-align` (changed: 40 to 50 %, 48 to 64 px)          |

Local proof: `check.ts` green except `update tests` (temp folder removal denied by Windows, unrelated), `test:host` 2312 passed, `strings --check` 0 left.

## RC4 test, tabs and folders (branch fix/v09-rc5-tabs), 2026-12-07

Thomas's list for tabs, folders and sleep after the fourth installer. Status of
every point: written and checked on the host (`check.ts`, `test:host`,
`strings.ts --check`); **to be validated by the final CI** (no CI run on this
branch, no Hune started: the QA checks below are new and have not run yet).

| #  | Point                                                    | Change                                                                                                                                                                                      | QA check (hune/qa-rc5tabs.ts)                                  |
| -- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1  | Only the folder's name opened or closed it               | `hune-tabs/index.ts` `onRowClick`: a click on the row outside the name toggles `collapsed` (Firefox keeps the name). Measured on the RC4 build: name 98 px wide, row 243 px                  | `folders-rc5` (click on the row container)                     |
| 2  | Folding put tabs to sleep at once                        | pref `hune.tabs.folderSleepDelay` (seconds, 600), timer per folder, cancelled by unfolding; Settings > Tabs "Sleep a folded folder after" (right away to 1 hour)                              | `folders-rc5`: nothing at 1 s, nothing after an unfold, asked after the delay |
| 3  | Permanent folders                                        | "Keep this folder" in the folder's menu. Firefox's tab groups vanish with their last tab, so Hune copies a kept folder (name, look, address and title of each tab, space) into `hune.tabs.kept`, and draws the closed ones as rows under the pinned sites (`#hune-kept`); a click reopens it with the same id. Not kept: unchanged. Pure code: `hune-tabs/kept.ts` | `folder-kept`, also after a restart                            |
| 4  | No imposed icon; hide the two buttons                    | editor: "No icon" first in the icon grid; `hune.tabs.folderIcon` off: new folders have none; `hune.sidebar.showNewFolder` / `showNewTab` (root attributes `hune-hide-newfolder` / `hune-hide-newtab`), three Settings rows | `folders-rc5`                                                  |
| 5  | Ctrl+T opened a tab                                      | `hune-launcher`: opens the quick search over the current page, no tab; Enter or a picked result opens a new tab (the urlbar controller's `whereToOpen` answers "tab" while it is up); Escape reverts. Ctrl+L is unchanged (selects the bar, loads in the current tab). The "+" button still opens the new tab page | `launcher-search`; `newtab` (Ctrl+T now judged as "no tab, launcher on"), `qa-startup` no longer lists Ctrl+T |
| 6  | Compact folder too small; which tab is in which folder   | icons-only tile 40 x 40 (always drawn, icon 22 px, count on the corner); tabs of a folder carry a 2 px rail in its colour (full sidebar, with the existing step in and wash, and icons only)  | `folders-rc5` (tile size, rail)                                |
| 7  | Sleeping tab had no icon                                 | favicon kept (grey, 55 %), forced visible; mark: a small moon at the end of the row in the full list (the close button replaces it on hover), top right of the icon in icons only            | `sleep-icon`                                                   |
| 8  | Two Hune icons (about:home / new tab vs Settings)        | `RUNTIME_FIXES` in `apply.ts`: `FAVICON_DEFAULTS` of Tabbrowser maps about:newtab, about:home, about:welcome to `favicon.svg`. Measured on RC4: `icon32.png` for the three, `favicon.svg` for Settings | `tab-favicons`                                                 |
| 9  | Too many hovers and shadows                              | one wash for tab rows, folder rows and kept rows; no drop shadow on the selected pill; the folder name has no hover of its own                                                               | (visual)                                                       |
| 10 | Compact: close replaces the favicon on hover             | icons only: close button hidden, shown on hover in the icon's place (icon hidden)                                                                                                            | `sleep-icon` (when the headless window takes a pointer)        |

Not proven here: the compact folders that "disappeared" were not reproduced
(no Hune could be started on this PC in this session); the tile is now always
drawn (`display: flex !important`, fixed size). Kept folders hold at most 50
folders and 100 tabs each. New words: 11 languages in
`hune/chrome/pages/locales/*.js` and `hune-theme/locale.ts`.

## Measured

`hune/measure.ts` (the method of `docs/light.md`, "Measured on Windows"):
headless, Marionette, throwaway profiles under the QA sandbox (temporary
`APPDATA`; the guard reported "90 real browser paths unchanged"), real sites,
below-normal priority, 2026-12-07 05:30 UTC.

- Build: portable zip of CI run 47755378057 (`gecko` at `ed7d165`, P0 to P9
  merged; this branch only adds the small fixes above), runtime 161.0.
- Machine: Thomas's desktop, Intel Core i7-10700K, 31.8 GB RAM, Windows 11
  build 26200. Not the laptop of the 2026-12-04 figures, so the two sets are not
  comparable.
- Command:
  `cmd /c start /belownormal /b /wait deno run -A hune/measure.ts
  --exe <unpacked>\hune.exe --out result.json`
  (5 start runs, 3 memory runs).

| Case                             | Median  | Runs                         |
| -------------------------------- | ------- | ---------------------------- |
| First start (new profile)        | 1.06 s  | 1.39, 1.08, 1.03, 0.93, 1.06 |
| Next start                       | 0.67 s  | 0.67, 0.67, 0.66, 0.65, 0.67 |
| 3 pages, awake                   | 1154 MB | 1154, 1188, 1147             |
| 3 pages, background tabs asleep  | 1163 MB | 1163, 1219, 1163             |
| 10 pages, awake                  | 1839 MB | 1840, 1839, 1839             |
| 10 pages, background tabs asleep | 742 MB  | 742, 735, 780                |

Private bytes summed over every process of the profile; headless, so no GPU
process and no compositor memory. With 3 pages, putting the background tabs to
sleep gives nothing back here; with 10 pages it gives back about 1.1 GB. Firefox
and Zen were not measured in this session, so there is no comparison, and none
of these numbers is for publishing.

Missing: the CA-94 budget in CI (start at most 5 s, 8 processes at most 900 MB
working set, 10 tabs at most 1,100 MB) is not a CI check; the figures above are
private bytes, headless, so they do not answer it either. The installer's run
time on a real PC (Defender scanning) is not measured; only the runner's figures
exist (`docs/light.md`).

Also seen: the push-triggered packaging run 47755378057 on `gecko` failed its
session smoke test ("Browsing context has been discarded" while navigating the
first tab, 0 console errors); the same step passed in the test workflow of
run 47748135692. A race at first start, not reproduced.

## RC5 speed pass and branding residue, 2026-12-07 (`fix/v09-rc5-perf`)

To validate by the final CI (no run on this branch).

| Point | State | Proof |
| --- | --- | --- |
| CA-94 budgets in CI (#61) | new QA `budget`, wide limits | green locally on a patched RC4 copy: start 1.4 s, page 0.35 s, idle 6 processes 624 MB, 10 tabs 685 MB |
| Window drag and hover stutter | not measured: needs a window and the GPU (the PC froze) | leads in `docs/light.md` ("Speed pass of v0.9 RC5") |
| Floorp not visible (binaries, version values, about:buildconfig) | fixed where safe, rest listed | `branding_residue_test.ts`, `package.ts` `assertEngineNames`, `docs/branding-residue.md` |
| Package without source maps and unit tests | 139 files, 7.7 MB less in `omni.ja` | `isUiShipped` test |

## RC5 second pass (`fix/v09-rc5-bugs2`), 2026-12-07

Thomas's rule: a point he named that is not fixed is a bug still there. This pass
re-read the RC5 code for every RC4 point, nothing was run in a window (the PC
froze; no Hune started, no GPU). "Proof" is what the host tests, `check.ts` and
`strings.ts --check` show; "not proven" says why. Every QA check named is new or
changed and has not run yet: the final CI is the judge.

| # | Point | Cause found | Fix | Proof |
| - | ----- | ----------- | --- | ----- |
| A | Overlays cut or covered (close button under the panel) | compact sidebar `overflow: hidden` (compact.css) clipped every child that reaches out (close button, space tip, folder tile); rows kept Firefox's own `overflow`; a hidden compact sidebar still took hover | `overlays.css` (last): compact sidebar `overflow: visible`, rows and tab groups `overflow: visible`, close button `z-index: 3`, space tip `z-index: 20`, hidden compact sidebar `pointer-events: none` until it peeks | QA `overlays` (clip chain by `getBoundingClientRect`, `elementFromPoint`): not run. Firefox's tab preview is a native panel (a window of its own): cannot be clipped, not touched |
| B | Dark start, then the real theme | Hune's sheet loads with the theme feature, after the first frame; the first frame was Firefox's own, and the Windows start-up skeleton (`PreXULSkeletonUISettings`, colours saved at the last exit) drew a dark window on a dark system | `browser.startup.preXulSkeletonUI` off; a user sheet registered in `NoranekoStartup` before the first window paints the frame colour on `:root:not([hune-theme])` (sand, night under a dark scheme; the scheme prefs were already synced) | `first_paint_test.ts` (colours equal `--hune-frame`, rules, pref); QA `startup-theme` now reads the pref and the computed colour with `hune-theme` removed: not run |
| C | Chromium, Waterfox, 360 without a logo | not in Simple Icons | `browsers/chromium.svg` (browser-logos, MIT), `waterfox.svg` (theSVG via Iconify), `360.svg` (a green ring: no free vector of the mark exists); `import.js` `LOGO`; notices | `engine_icons_test.ts`; QA `engines-brands` expects them: not run |
| D | Too much hover, hover through | scale on space dots and colour swatches on top of the tint; two rules for the folder label hover | scales removed (a thin ring instead), duplicate label hover removed; hover tint already 4.5 % | `frame-seamless` (hover at most 5 %): not run |
| 1-3, 5 | Import marks, engine marks, favicons | RC5 pages work, re-read | none needed beyond C | see the pages table above |
| 4, 6 | Onboarding space name, right-click menu | RC5 work re-read | none | `onboarding-spaces`, `layout-menu`: not run |
| 7 | Theme does not follow, seams | RC5 `frame-seamless`, re-read | none | not run |
| 8 | Ctrl+T | RC5 `hune-launcher`; the launcher backdrop and the toolbox stay above | none | `launcher-search`: not run |
| 11 | Compact top transparent, side hard to open | RC5 zones 24 px, dwell 30 ms; the hidden sidebar no longer sits in the pointer's way | `pointer-events` (A) | `compact-reveal`: not run |
| 12, 13, 19 | Favicon in two drawings, compact folders, sleep icon, close button in compact | RC5 CSS re-read: sound | none | not run |
| 17 | Tabs of a folder identifiable | the rail was an inset shadow on the tab host, under the row's background (invisible on the selected tab, left side only in RTL) | the rail is the `.tab-background` layer, selected tab keeps its lift, RTL mirrored | `folders-rc5` reads the layer: not run |
| 9, 10, 14-16, 18, 20, 21 | Hover, bookmarks, start theme, spaces menu, folders, switcher, jank, English labels | RC5 re-read; 20 belongs to another agent (not touched); the English labels are all in the translation table in 12 languages | none | `layout-menu`, `bookmarks-layout`, `space-menu`: not run |

To look at by eye: the close button of a tab in the compact sidebar and in the
full one; the dot tooltip of spaces; the first frame at start (day and night,
and a dark Windows); the three new import marks; a folder's rail on the
selected tab.

## RC6: what is proven and what is only coded, 2026-12-07

PRD: `docs/prd-rc6.md`. Three agents (P pages, S sidebar, L layout and system)
from e2fdfee, merged on `rc6-int` in the order L, S, P. Local proof: `check.ts`,
`deno task test:host` and `strings.ts --check` green after the merge; no Hune
was started locally. Every QA check named below is new or changed in RC6 and
is proven only once the final Windows CI runs it green. "eyes" = coded, only
Thomas can judge it; "not done" says why.

| Id | Status | Proof (QA check unless said) |
| -- | ------ | ---------------------------- |
| A1 | done | `import-progress` (no retry button during the pass) |
| A2 | done | `import-progress` (one total, retry asks every failed site); host tests |
| A3 | done | `import-icons-budget` (60 local sites, under 5 % without icon) |
| A4 | done | `onboarding-fit` (step fits at 1135 x 776) |
| A5 | done | `engines-brands`, `logo-plates`; provenance in THIRD-PARTY-NOTICES.md |
| A6 | done | `onboarding-spaces` (card boxes before and after edit, ring colour) |
| A7 | done | `onboarding-spaces` (tour), `space-editor` (card); one helper (`hune-spaces/looks.ts`, agent S's `isLookColor`/`colorValue`, the tour's lowercase hex read back upper case) |
| A8 | done (as A10) | `import-extensions`; reader host tests on hand-built fixtures |
| A9 | done | `urlbar-loader` |
| A10 | done | `import-extensions` (40 hand-built extensions); AMO equivalents table: ids not checked online |
| B1 | done | `sidebar-rc6` |
| B2 | done | `sidebar-rc6` |
| B3 | done, partly | `sidebar-rc6` (row height, total height); moving sections into a submenu not done |
| B4 | done | `space-editor` (one popup) |
| B5 | done | `tabs-rc6` |
| B6 | eyes | `tabs-rc6` uses a synthetic drag: the overlay with a real mouse needs eyes |
| B7 | eyes | `tabs-rc6` (indent geometry, no shadow); the look needs eyes |
| B8 | done, changed | folders now stay until deleted, no "kept" state or icon; `folder-kept` rewritten |
| B9 | done | `sidebar-rc6` (30 tabs, list capped) |
| B10 | done | `sidebar-rc6` |
| B11 | eyes | `sidebar-rc6` (size); hover delay unchanged (500 ms) |
| B12 | done | `budget` (unchanged) |
| B13 | done | `space-editor` (glow geometry for two colours and after reset) |
| B14 | done | `ctrlb-cycle`, `compact-key` |
| B15 | done, cause not reproduced | `icons-only-return`; the original cause was not reproduced |
| C1 | done | `compact-topbar` |
| C2, C3 | done | `sidebar-urlbar` |
| C4 | done | `window-default` |
| C5 | done | `resize-gaps` |
| D1 | done | `newtab-icon-plate`; sidebar plate in `tabs-rc6` |
| D2 | done | `favicons-auto` |
| D3 | done, eyes | `private-favicon`; the icon on a dark taskbar needs eyes |
| E1 | done, partly | `zoom-pill` (visual viewport scale, point kept, level in the address field, reset, no menu row); Ctrl+wheel inside iframes keeps the stepped zoom |
| E2 | done | `translations-name`; `strings.ts --check` |
| E3 | done | `rdm-close` |
| F1, O8 | done, partly | stored scripts stripped of comments; re-measured on a CI package with `hune/residue.ts` (2733 / 20 / 3256 names in binaries / paths / text), 3 paths and 13 text names fewer after G9 (replayed on that package); the package and `file-names` fail above `hune/residue-baseline.json`; `docs/branding-residue.md` |
| G1 | done | `sites-theme`; settings switch "Sites follow Hune's theme" in 11 languages |
| G2 | not done | not attempted in RC6 |
| O1 | done | `tabs-rc6` (folders drawn through the layouts) |
| O2 | done | `folder-kept` (navigation inside the folder kept) |
| O3 | done | `sidebar-rc6` (450 ms rest before the close button) |
| O4 | done | `tabs-rc6` |
| O5 | done | `popup-hover`; undo toast on `--z-toast` |
| O6 | done, partly | `startup-theme` (scheme prefs, first frame, and since G9 the native fill: system colour Window in light and dark), first paint host tests. Gecko fills a new window with Window before any CSS; `ui.window` / `ui.window.dark` (written by the theme feature, not under a high contrast theme) make it the frame's day and night, in the last session's scheme. Left native: the first window of a new profile (prefs not written yet), private windows in day mode (filled day, then night), the window class brush seen only while resizing (DKGRAY, compiled in) |
| O7 | done | `engines-brands` (generic window mark, 360se.exe's icon when installed) |

Also new: the optional undo toast after closing a tab or a folder
(`hune.tabs.undoClose`, off, `undo-toast`).

Known not proven: Opera's profile paths are unverified; reading an extension's
icon from an `.xpi` never ran on a real file; Arc has no extension import.
`settings_coverage_test.ts` (not in `check.ts`) failed since e2fdfee on the theme
row's label: fixed in the merge ("Day or night").

### RC6 round 2 (fixes after CI run 47928226269, 12 failing checks)

All coded, next CI decides. No Hune was started locally.

| Item | Status | Change |
| ---- | ------ | ------ |
| `space-colour`, `compact-reveal`, `urlbar-focus` | coded, next CI decides | the checks read rgb, use the peek inset, align with tab rows |
| `engines-brands`, `logo-plates` | coded, next CI decides | the Firefox program icon is read; settings engine plate gets a letter fallback |
| `import-icons-budget` | coded, next CI decides | import query without a bound |
| New tab right click | coded, next CI decides | right click on the New tab row opens the panel menu |
| `sidebar-rc6`, `tabs-rc6`, `popup-hover` | coded, next CI decides | measure instead of fake-clicking |
| Visual screens | coded, next CI decides | theme and loading screens, colour screen on the space card (the removed panel is gone) |
| E1 `zoom-pill` | coded, next CI decides | pinch route with stepped fallback, CI details.mode tells which ran (details.apz tells if APZ was on) |
| `prelaunch`, `neterror` | coded, next CI decides | `blankEvidence` records the evidence when a first page is blank (#49) |
| Autotest tool | new | `hune/autotest*.ts`, `qa-explore.ts`, `qa-monkey.ts`, `--port-base` and `start({exe})` in `qa-core.ts`; `docs/autotest.md` |

### RC6 round 3 (fix-f3 and fix-f4 merged in `rc6-int3`, after the 8 failing checks)

All coded, next CI decides. No Hune was started locally.

| Item | Status | Change |
| ---- | ------ | ------ |
| fix-f3 1, sleeping titles | coded, next CI decides | a sleeping tab is retitled when its saved title lands |
| fix-f3 2, B5 | coded, next CI decides | "Put to sleep" on the tab in front waits for the switch |
| fix-f3 3, B3 | coded, next CI decides | right click on an empty area of the panel opens the panel menu |
| fix-f3 4, D3 | coded, next CI decides | the private tab's mark no longer waits for `privatebrowsingmode` |
| fix-f3 5, `popup-hover` | coded, next CI decides | the check locks the tab into `:hover` instead of out of it |
| fix-f3 6, `import-icons-budget` | coded, next CI decides | root icons count as icons |
| fix-f3 7, engine plate | coded, next CI decides | packaged You.com mark (`engines/you.svg`) |
| fix-f3 8, `zoom-pill` | coded, next CI decides | APZ read from the chrome window's `windowUtils` |
| Autotest tool (fix-f4) | fixed | import counts favicons as the product does and its query has no unbound LIKE; explore checks fixed; one finding per cause, harness errors apart from product findings; scripts run in an async wrapper, clicks use `synthesizeMouseEvent` |

### RC6 round 4 (fix-f5, fix-f6 and fix-f7 merged in `rc6-int4`)

All coded, next CI decides. No Hune was started locally.

| Item | Status | Change |
| ---- | ------ | ------ |
| fix-f5 | coded, next CI decides | tab menu strings, Zen and Firefox session tabs, extension reader test |
| fix-f6 | coded, next CI decides | zoom anchoring, private, tab-sleep and tabs-rc6 checks, autotest counts |
| fix-f7 | coded, next CI decides | bookmarks filed twice no longer dropped by the importer; packaged mark when the program icon fails; `extension-empty` and global-tint checks locale-aware; empty Edge profile skipped |

### RC6 round 5 (fix-g1, fix-g2 and fix-g3 merged in `rc6-int5`)

All coded, next CI decides. No Hune was started locally.

| Item | Status | Change |
| ---- | ------ | ------ |
| fix-g1, caption strip | coded, next CI decides | window buttons keep a slim strip in every layout |
| fix-g1, compact top bar | coded, next CI decides | the compact bar floats inside the page card |
| fix-g1, layout submenu | coded, next CI decides | layout choices live in a "Layout" submenu |
| fix-g1, scrim | coded, next CI decides | stronger scrim behind the space card |
| fix-g1, explore layout modes | coded, next CI decides | the explore check walks every layout mode |
| fix-g2, source-icon copy | coded, next CI decides | favicons are copied from the source profile |
| fix-g2, network finder | coded, next CI decides | redirects, HTTPS-Only and `www` handled |
| fix-g2, D2 counter | coded, next CI decides | the import icon counter counts as the product does |
| fix-g3, icons-only folders | coded, next CI decides | folders in the icons-only column |
| fix-g3, undo titles | coded, next CI decides | folder undo titles |
| fix-g3, translations address | coded, next CI decides | the translations address |
| fix-g3, `hune://` paths | coded, next CI decides | `hune://` resolves from every path |
