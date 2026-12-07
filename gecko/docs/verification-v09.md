# Verification of v0.9 (phase P10)

Written 2026-12-07 on `features/v09-p10` (from `gecko` at `ed7d165`, P0 to
P9 merged). Each criterion of `docs/plans/v0.9.md` and each point of issue
#57 is checked against the merged code and the reports of real Windows CI
runs, not against the phase agents' own summaries.

## Sources of proof

- **CI**: the Windows test workflow (`hune-gecko-windows.yml` with
  `test=true lang=fr-FR`, which calls `hune-gecko-test.yml`): build, the
  installer, `hune/qa.ts` (every `qa-*.ts` module, real windows on the
  runner, temporary profiles and a temporary `APPDATA`), the visual bench in
  four shards (day and night, 1x and 2x) and the installer smoke test.
  - Reference run for this audit: **47748135692** (`features/v09-p1` at
    `9653e14`, the last commit before the P1 merge into `gecko`): 56 checks,
    56 ok, 0 finding, one skip with its reason (`mica`, below).
  - Final run of this branch: **47756392679** (`features/v09-p10` at
    `10f1332`): build, test, the four visual shards and the merge all
    green at the first attempt; 56 checks, 56 ok, 0 finding, the same
    single skip (`mica`). Its installer is the candidate Thomas tests
    (`Hune-0.1.0-gecko.1-windows-x86_64-setup.exe`, 96,413,283 bytes,
    SHA-256 `2d7a1f91f96f08ea4f75473409779ed463a7bc2e18709183e3c1ad19ec43ca06`).
    Commits after it touch documentation only.
  - Run of `fix/v09-remaining` (CA-10, CA-14, CA-43, CA-73): **47785732390**
    (`bb7f24a`, `gecko` merged in): green at the first attempt, 64 checks,
    64 ok, 0 finding, the same single skip (`mica`).
- **Host**: `deno run -A hune/check.ts` (format, lint, types, unit tests)
  and `deno task test:host` (2312 passed, 0 failed, 11 ignored) in `gecko/`,
  on Windows, on this branch.
- **Not proven**: nothing ran that shows it; Thomas checks it by hand.

Status words: **CI** (proven by a CI check), **host** (proven by a host
test only), **partial** (proven in part; what is missing is said),
**manual** (not provable on the runner; Thomas checks it), **not met**.

## Acceptance criteria

| CA | What | Proof | Status |
| --- | --- | --- | --- |
| CA-01 | New tab is Hune's page from every entry point | QA `newtab-url`: `AboutNewTab.newTabURL` is `about:newtab` (Hune's about module, not a dev port) on first start and after a restart; Ctrl+T, the button and the menu leave `about:newtab` at 2 s and 8 s; Ctrl+Shift+T on an empty history opens nothing (Firefox's own behaviour, allowed). QA `newtab-page` reads Hune's page in that tab (`desert-day.webp`, clock, search). The plan named the `chrome://` URL; `about:newtab` serves the same page | CI |
| CA-02 | No dev URL in the package | `package.ts` scan before packing (`hune/devurls.ts`, `devurls_test.ts`: loose files, inside `.ja`, inside `.ja` in `.xpi`, addresses built at run time); QA `no-dev-urls` on the installed folder: `found: []` | CI |
| CA-03 | No dev-port fallback outside `import.meta.env.DEV` | `devurls_test.ts`, CA-01 | CI |
| CA-04 | uBlock Origin unpinned | QA `adblock-unpinned`: area `unified-extensions-area`, nothing in `nav-bar` | CI |
| CA-05 | No picture-in-picture toggle on videos by default | `hune/prefs/hune.js:445` sets the toggle pref false; QA `prefs` runs `prefcheck` (295 Hune prefs, 295 applied, 0 differ); the switch is in Settings (`settings.js:593`) | CI |
| CA-10 | No native `<select>` in Hune's pages | Welcome and import: QA `onboarding` scan. Settings, extensions and the library pages (history, bookmarks, downloads, passwords) now draw `HuneSelect` too (#59): `firstrun_test.ts` scans every page with no pending list; QA `selects` opens a Settings and a History select, checks no native `<select>`, the menu inside the window and a keyboard pick. Green in run 47785732390 | CI |
| CA-11 | Import step fits with no scroll | QA `onboarding-fit`: every step at 1440x900, import and spaces at 1024x768, `scrollHeight == clientHeight` | CI |
| CA-12 | Per-row import progress and summary | QA `import-progress`: waiting, running with counts, done, summary "2,800 items brought in." (slow fake importer) | CI |
| CA-13 | Brave, Ecosia, Qwant, You.com logos | QA `engines-logos`: local icon server fixture, letter tile when no icon, real engines with `image: true, loaded: true` | CI |
| CA-14 | Spaces step: create, edit, remove | QA `onboarding-spaces`: name, colour, icon, remove, add back, kept after "Open Hune". Up to six spaces as the plan says (`MAX_SPACES` 6, `hune-spaces` takes six; the step's grid is two columns, three rows); QA adds up to six, removes one, adds back, and checks the five named spaces made. Green in run 47785732390 | CI |
| CA-15 | Language change without reload | QA `onboarding-language`: same `document`, 12 samples shown at full opacity, title translated in place | CI |
| CA-16 | "Fetch icons" after an import, cancellable | QA `import-favicons`: offer shown, 2 icons found, limits (redirect, big, loopback) refused, no leak | CI |
| CA-20 | Compact edge reveal | QA `compact-reveal`: 12 px zone full height, dwell 60 ms, sidebar and top bar shown | CI |
| CA-21 | Icons only in the layout menu, centred | QA `icons-only-geometry` | CI |
| CA-22 | Sidebar resize keeps the card aligned | QA `sidebar-resize`: 200, 280, 360, 420, 480 px, gap 4 px, same background | CI |
| CA-23 | Tab menu by context | QA `tab-menu-context`: one space and one tab, two tabs, closed tab | CI |
| CA-24 | "New tab" row like a tab row | QA `newtab-row` | CI |
| CA-25 | Space name opens a menu; separate footer | QA `space-menu`: edit, icon, theme, snapshot (delete with two spaces), footer surface | CI |
| CA-26 | Menu hover contrast at least 1.15:1 | QA `menu-hover`: history submenu and tab menu, 1.215 day, 1.292 night | CI |
| CA-30 | Folders: create three ways, colour, icon, kept | QA `folders` (button in the sidebar head, tab menu, look kept); `huneTabs.test.ts` | CI |
| CA-31 | Fold, hold tabs, per space, sleep | QA `folders` (fold, space); sleep on fold reads Hune's request even when Firefox refuses the unload (commit `241e585`). Real memory given back by a folded folder on a real PC: **manual** | partial |
| CA-32 | No "group" in the interface | `folders_test.ts` (11 languages) | host |
| CA-40 | In-panel colour picker | QA `space-colour`: no native colour input, real mouse events move the dot and `--g1`, hex typed | CI |
| CA-41 | Real see-through (Mica) on Windows 11 | QA `mica` checks the transparency chain (prefs, `-moz-windows-mica`, transparent root) but **skips the pixel test**: the runner has no GPU and draws no backdrop. `widget.windows.mica` is on (`hune/prefs/space-theme.js`), with the Mica material (`widget.windows.mica.toplevel-backdrop` 1, decision of 2026-12-07; acrylic is 2) | manual |
| CA-42 | No space layer behind a loading page | QA `loading-clean`: `background-image: none`, no animation, at start and after 800 ms | CI |
| CA-43 | Global tint in Settings > Appearance | Control in Settings > Appearance > Global tint (`settings-tint.js`, #60): swatches, a picker (saturation and brightness, hue, hex) and the angle (dial and eight directions), no system control. QA `global-tint` renders from the prefs, then drives the control (swatch, direction, typed hex, dial key, None), and after a restart reads the same tint in the window and in Settings, then again once the restored Settings tab has loaded (a restored tab used to write its stale hex back, fixed in `bb7f24a`). Green in run 47785732390 | CI |
| CA-50 | Address bar focus does not grow; 2 px ring; side width | QA `urlbar-focus` | CI |
| CA-51 | Popups take the space tint | QA `popup-tint`: six surfaces differ between two spaces | CI |
| CA-52 | Close button in the corner | QA `caption-corner`: right edge = window width, top 0 | CI |
| CA-53 | Private window in Hune's style | QA `private`: no violet, no gradient, Hune's private mark; bench. The private icon group inside `hune.exe` is not replaced (rcedit sets the first group only; `private_browsing.exe` is) | CI (icon limit) |
| CA-54 | Zoom pill | QA `zoom-pill`: 110 % after a wheel, hidden after the wait, reset to 100 % | CI |
| CA-55 | Site security popup redesigned | bench `panel-site`, `panel-site-space-cool` | CI (bench) |
| CA-56 | Every shortcut listed; Ctrl+Shift+B | `shortcuts_test.ts` (doc equals the list); QA `shortcuts`: 95 keys, none unknown, bookmarks bar toggles. Each listed shortcut is **not** sent one by one | partial |
| CA-57 | Nothing closer than 8 px to a card edge | QA `edge-distance` measures two items of the top bar only, not every phase 5 screen | partial |
| CA-60 | No space glow on Hune's pages | QA `pages-glow`: seven pages, day and night | CI |
| CA-61 | Error pages in Hune's design, retry works | QA `neterror` (refused port, Hune look, retry reaches the page, day and night); `about:certerror` loads in QA `pages` and the bench | CI |
| CA-62 | Every old setting has a home | `settings_coverage_test.ts` | host |
| CA-63 | Bookmarks breadcrumb, extensions header | bench | CI (bench) |
| CA-70 | New tab mock-up approved first | `design/refonte/08-newtab.html` and shots posted on #57; Thomas chose a mix of A and B (decision 2026-12-07, not written on #57) | done |
| CA-71 | Built page matches, one of the three pictures | QA `newtab-page`: picture follows the theme and the glow switch; bench `newtab-*` | CI |
| CA-72 | Three pictures ship, under 400 KB at 2560 px | `newtab_test.ts` | host |
| CA-73 | Background control live and kept after restart | QA `newtab-background`: clicks Plain colour and Honey in Settings, the new tab page follows, then a restart on the same profile shows the same background on the page and in Settings. Green in run 47785732390 | CI |
| CA-80 | Icon mark 56 to 62 % of the tile | `icon_test.ts` (16, 24, 32, 48; app and private icons) | host |
| CA-81 | Icon sheet beside Windows' icons | `hune/branding/icon-sheet.py` makes it; the PNG is not committed. Thomas looks at the taskbar | manual |
| CA-90 | No English left in French | `locales_pages_test.ts` (pages and window, ten languages, placeholders kept); QA `strings` | CI |
| CA-91 | `qa.ts` green in CI | run 47748135692; final run below | CI |
| CA-92 | Chromium and Firefox import with hand-made fixtures in the real browser | **Not written.** Only the Zen import runs end to end in QA (`onboarding`, `import-progress` uses a fake importer); Chromium has unit tests (`import_test.ts`) | not met |
| CA-93 | Menu sweep (every item clicked) | **Not written** | not met |
| CA-94 | Start and memory budgets in CI | **No `budget` check.** Local measurement below | not met |
| CA-95 | `check.ts`, `test:host`, no profile data | host and CI `step-check`; `qa-real-folders`, `sandbox-dirs` | CI |

## Issue #57, point by point

| # | Thomas's point | Where it is answered | Status |
| --- | --- | --- | --- |
| 1 | New tab opens `localhost:5186` | CA-01, CA-02, CA-03 | CI |
| 1b | Error page and its orange logo | CA-61 | CI |
| 2 | Import: profile select options are raw text | CA-10 (welcome and import) | CI |
| 2b | Import step scrolls; no real progress | CA-11, CA-12 | CI |
| 3 | uBlock pinned | CA-04 | CI |
| 4a | Colour dot does not move, no colour can be picked | CA-40 | CI |
| 4b | Blur does nothing | Blur and transparency act on the Windows 11 backdrop only where it is drawn (P4); on the runner nothing is behind the window | manual |
| 4c | See-through mode (Mica, #56) | CA-41 | manual |
| 4d | Any theme colour plus orientation | CA-43: Settings > Appearance > Global tint | CI |
| 5 | New tab background; wallpaper setting lost | CA-71, CA-72, CA-62 | CI |
| 6 | Compact: hover zone, top bar, icons only, resize | CA-20, CA-21, CA-22 | CI (feel: manual) |
| 7 | Loading backdrop | CA-42 | CI |
| 8 | History submenu hover | CA-26 | CI |
| 9 | Tab menu shows options that do not apply | CA-23 | CI |
| 10 | Tab folders with colour and icon | CA-30, CA-31, CA-32 | CI (drag: manual) |
| 11 | PiP toggle on videos | CA-05 | CI |
| 12 | Engine logos are letters | CA-13 | CI |
| 13 | Spaces step: several spaces, colour, icon | CA-14 (six at most) | CI |
| 14 | Language flash | CA-15 | CI |
| 15 | Space name menu; separate space area | CA-25 | CI |
| 16 | Address bar focus, side width, extensions button | CA-50, CA-04 | CI |
| 17 | "New tab" and tabs the same size | CA-24 | CI |
| 18 | Menus follow the space colour | CA-51 | CI |
| 19 | Glow on Hune's pages; extensions header | CA-60, CA-63 | CI |
| 20 | Spacing pass; close button in the corner | CA-52 (corner); CA-57 only in part | partial |
| 21 | Bookmarks page | CA-63 | CI (bench) |
| 22 | Private window and icon | CA-53 | CI |
| 23 | Zoom indicator | CA-54 | CI |
| 24 | Site security popup | CA-55 | CI (bench) |
| 25 | Shortcuts; bookmarks bar | CA-56 | partial |
| 26 | Favicons on import | CA-16 | CI |
| 27 | New tab redesign (later comment) | CA-70, CA-71 | CI |
| 28 | App icon too big (later comment) | CA-80, CA-81 | host + manual |
| P0 | The bench overwrote Zen's `profiles.ini` (later comment) | QA `real-folders`, `sandbox-dirs`, `qa_sandbox_test.ts`; CI disables the runner's own Firefox tasks first | CI |
| Note | Installer slow to run | `docs/light.md`, "Installer run time": 17.9 s to 9.9 s on the runner with `omni.ja` (Firefox 13.0 s) | CI (runner); PC: manual |

## Small fixes made in P10

- Space theme panel (`hune-space-theme/panel.ts`): the saturation and
  brightness area now has `aria-valuemin`, `aria-valuemax` and
  `aria-valuenow`; a pending colour frame is cancelled when the panel
  closes.
- Folders (`hune-tabs/index.ts`): the redraw after a tab event is coalesced
  into one timer, cleared on cleanup.
- `TOUCHED.md` and the tint comment in `hune-space-theme/index.ts` no longer
  claim a pref or a settings control that does not exist.
- `hune/perfmon.ts`: every live sample is appended to a daily JSONL file
  (`%USERPROFILE%\hune-perf-live`), with a CSV export per day.

## Left out on purpose (too big or uncertain for P10)

- The import fixtures for Chrome, Edge and Firefox in the real browser
  (CA-92), the menu sweep (CA-93), the shortcut sweep that sends every key
  (CA-56), the CI budget check (CA-94), the full edge-distance audit
  (CA-57).
- Folder looks are capped (`hune-tabs/looks.ts`, `MAX_LOOKS`, raised from
  200 to 1000 in the follow-up): a look is dropped when its folder closes,
  so the cap only bounds the looks left by windows that closed unseen.
  Pruning by live folders still needs the closed windows of the session.
- The private icon group inside `hune.exe` (rcedit sets the first group
  only; replacing another group needs a resource tool the repo does not
  use, and its effect on the taskbar cannot be seen on the runner). Kept
  open on #62.
- The origin of the three desert pictures (`.da/hero-*.jpg`): generated
  images whose tool and prompt are not recorded (`THIRD-PARTY-NOTICES.md`).
  Thomas confirms the source before a public release.
- The build's version is still `0.1.0-gecko.1` (installer
  `Hune-0.1.0-gecko.1-windows-x86_64-setup.exe`); no v0.9 or v1 number yet.

## Thomas checks by hand

On the installer below, at the screen, with a fresh install first and then
an install over v0.8:

1. **Install over v0.8.** v0.9 packs the interface into `omni.ja`; the
   installer smoke test only upgrades a build over the same build. Install
   v0.9 over the installed v0.8 and check that the profile, tabs and spaces
   are kept and that Hune starts.
2. **Mica and blur on Windows 11 with a GPU** (CA-41, #57 4b/4c): turn on
   transparency in the space theme panel; the desktop must show through the
   frame, the page card stays opaque. Check contrast and tint under Mica,
   day and night.
3. **Folded folder sleep** (CA-31): fold a folder of a few heavy tabs; Task
   Manager shows the memory given back.
4. **Drag and drop of tabs**: a tab onto a tab makes a folder; a tab onto a
   folder moves it in.
5. **Compact mode feel** (CA-20): edge reveal, top bar, icons only, sidebar
   resize.
6. **Import from his real Zen, Firefox and Chrome** (CA-92 is not covered
   by CI): select menu, progress, no scroll, the icon offer; counts.
7. **App icon** on the taskbar, Start and Alt+Tab beside other apps (CA-81).
8. **Settings selects** (CA-10): open a dropdown in Settings, Extensions
   and History; day and night.
9. A day of normal use: memory with YouTube against his earlier 1,033 MB.

## Measured

`hune/measure.ts` (the method of `docs/light.md`, "Measured on Windows"):
headless, Marionette, throwaway profiles under the QA sandbox (temporary
`APPDATA`; the guard reported "90 real browser paths unchanged"), real
sites, below-normal priority, 2026-12-07 05:30 UTC.

- Build: portable zip of CI run 47755378057 (`gecko` at `ed7d165`, P0 to
  P9 merged; this branch only adds the small fixes above), runtime 161.0.
- Machine: Thomas's desktop, Intel Core i7-10700K, 31.8 GB RAM, Windows 11
  build 26200. Not the laptop of the 2026-12-04 figures, so the two sets
  are not comparable.
- Command: `cmd /c start /belownormal /b /wait deno run -A hune/measure.ts
  --exe <unpacked>\hune.exe --out result.json` (5 start runs, 3 memory
  runs).

| Case | Median | Runs |
| --- | --- | --- |
| First start (new profile) | 1.06 s | 1.39, 1.08, 1.03, 0.93, 1.06 |
| Next start | 0.67 s | 0.67, 0.67, 0.66, 0.65, 0.67 |
| 3 pages, awake | 1154 MB | 1154, 1188, 1147 |
| 3 pages, background tabs asleep | 1163 MB | 1163, 1219, 1163 |
| 10 pages, awake | 1839 MB | 1840, 1839, 1839 |
| 10 pages, background tabs asleep | 742 MB | 742, 735, 780 |

Private bytes summed over every process of the profile; headless, so no
GPU process and no compositor memory. With 3 pages, putting the background
tabs to sleep gives nothing back here; with 10 pages it gives back about
1.1 GB. Firefox and Zen were not measured in this session, so there is no
comparison, and none of these numbers is for publishing.

Missing: the CA-94 budget in CI (start at most 5 s, 8 processes at most
900 MB working set, 10 tabs at most 1,100 MB) is not a CI check; the figures
above are private bytes, headless, so they do not answer it either. The
installer's run time on a real PC (Defender scanning) is not measured; only
the runner's figures exist (`docs/light.md`).

Also seen: the push-triggered packaging run 47755378057 on `gecko` failed
its session smoke test ("Browsing context has been discarded" while
navigating the first tab, 0 console errors); the same step passed in the
test workflow of run 47748135692. A race at first start, not reproduced.
