# Light by default (G7)

What Hune changes so the browser uses less memory and CPU, why, and how
to measure it on Windows. **Nothing here has been measured on Hune yet**:
the cloud session is Linux without a GPU and cannot give numbers that mean
anything for Windows (AGENTS.md: every performance claim is measured
before it is published). The measurement plan is at the end.

All prefs live in `hune/prefs/hune.js`, section "Light by default (G7)".
Fission (one process per site) stays on: it is a security boundary, and
turning it off is not considered.

| Pref | Firefox default | Hune | What it does | Source |
| --- | --- | --- | --- | --- |
| `dom.ipc.processPrelaunch.enabled`, `dom.ipc.processPrelaunch.fission.number` | `true`, `3` | `true`, `3` (`false` until 2026-12-05, `1` until #203) | Three spare content processes wait in the background, as in Firefox (one from 2026-12-05 to #203; with one, a wake took 95 ms instead of 52 and a navigation to another site 74 instead of 44, "Long uptime" below): the first page of a session, the next site and a waking tab start in one. Turned off in G7 for memory; back on, with one spare, against the blank first pages of #49 (fewer on the CI, not gone) and the slow first YouTube load (B5): about 20 to 30 MB more at idle on a PC, nothing measurable on the runner, first page time unchanged (JOURNAL.md 2026-12-05 "B5"). | Firefox `modules/libpref/init/StaticPrefList.yaml`; the spare process is visible in `about:processes` as "Preallocated". `hune/qa.ts` check `prelaunch` measures both modes. |
| `dom.ipc.keepProcessesAlive.privilegedabout`, `browser.startup.homepage.abouthome_cache.enabled` | `1`, `true` | `0`, `false` | No process kept for Firefox's new tab page, and no cached copy of its home page: Hune's own are in the main process; a private window starts it when opened ("First cuts in memory" below). | Firefox `modules/libpref/init/all.js`, `ContentParent.cpp`; measured. |
| `browser.tabs.unloadOnLowMemory` | `true` on Windows, `false` on Linux (runtime's `firefox.js`) | `true` | When the system is low on memory, unload tabs least recently used first, skipping tabs with media, picture-in-picture or calls. | Firefox 93 release notes; Mozilla Hacks, "Reducing Out-of-Memory Crashes" (2021): it prevents crashes, did not lower average memory in Mozilla's tests (note 19 §1.4). |
| `browser.low_commit_space_threshold_percent` | not set in `firefox.js` (built-in default, not checked) | `20` | Windows only: "low memory" starts when less than 20 % of commit space is left, so the unloading above starts earlier. | Firefox `browser/components/tabunloader/TabUnloader.sys.mjs` reads it. |
| `browser.tabs.min_inactive_duration_before_unload` | `600000` | `1800000` (30 min), then the Settings delay | A tab is a candidate only after this long without use. Firefox's `TabUnloader` reads it once, when its module loads (`kMinInactiveDurationInMs`), so Firefox's low-memory unloader keeps this delay (30 minutes) whatever the Settings delay says, and turning sleeping off does not turn it off. Hune's own sleep (`hune.tabs.autoUnload`) follows the Settings delay, capped at 35791 minutes. Hune writes nothing to this pref (whether the unloader's module loads before a write is not certain); making it follow the setting (wrapping `unloadTabAsync`) is a separate issue, and Settings says what Hune does under the delay. | Same module. |
| `hune.tabs.autoUnload` | off | on, 30 min | Floorp's timer, one rule: a tab unused for the delay (30 min) is discarded, and never before; there is no memory rule (removed in 1.0.3, #259: memory cannot be read reliably per PC), and each sleep logs `[TabAutoUnload] sleep: age=<s> rule=delay`. Never the tab in front, a pinned tab, a tab with sound, a call or picture-in-picture, or a site on the "never sleep" list (the rest is Firefox's own `TabUnloader` rules; pinned tabs and listed sites are `undiscardable`, so Firefox's low-memory unloader skips them too). Before 2026-12-07 the delay only applied above the threshold. Uses `gBrowser.discardBrowser`, which keeps history, scroll position and form data through session restore. | `browser-features/chrome/common/tab-auto-unload/` |
| `hune.memory.idleReclaim` | off | on | After 5 min of user idle and above 600 MB, asks Gecko to minimise memory (GC, CC, heap trim). | `browser-features/chrome/common/idle-memory-reclaim/` |
| `browser.sessionstore.restore_on_demand` | `true` | `true` | At start, only the selected tab loads; others load when clicked. | Firefox session restore docs. |
| `browser.sessionstore.restore_pinned_tabs_on_demand` | `false` | `true` | Same for pinned tabs. | Same. |
| `browser.sessionstore.restore_tabs_lazily` | `true` | `true` | Restored tabs have no browser until shown. | Same. |
| `browser.sessionstore.interval` | `15000` (Firefox; not re-checked in this runtime) | `60000` | Session state written every 60 s instead of 15 s: fewer disk writes; a crash loses at most a minute of tab changes. | Firefox `browser/app/profile/firefox.js`. |
| `browser.sessionstore.dom_storage_limit` | `2048` (read in the runtime) | `262144` | A tab back from sleep, or restored at start, finds its `sessionStorage` again up to 256 KB per site instead of 2 KB; past the limit Gecko keeps nothing of that site. Sites that keep their sign-in there were signed out by each sleep (#174). Cost, 20 sites of 80 KB asleep, headless on a laptop, two rounds: the session read in 3 to 5 ms instead of 1, saved in 9 to 16 ms instead of 5 (once a minute at most), a 1.3 MB session file instead of 4 KB. No limit on the total, and closed tabs and windows keep theirs. Cleared with the site's data in sleeping tabs too (`HuneClearedStorage.sys.mjs`). | measured; QA `signin-kept`. |
| `media.autoplay.default` | `1` (block audible) | `1` | Sites cannot start sound by themselves. | Firefox autoplay docs. |
| `media.autoplay.blocking_policy` | `0` | `0` | Standard user-gesture rule. | Same. |
| `browser.newtab.preload` | `true` | `false` | No hidden new tab page kept ready in the background. Hune's new tab is a small local page, so the gain of preloading is small. | Firefox `browser/app/profile/firefox.js`. |

Sites that never sleep: Settings > Tabs & spaces lists them (a host,
which covers its subdomains, or an address with `*`), and the memory
page has "Keep this site awake" on each row. Both write
`excludePatterns` in `hune.tabs.autoUnload`; Floorp's timer marks the
matching tabs `undiscardable`, so Firefox's low-memory unloading skips
them too.

The memory page (`about:usage`) shows what sleeping tabs gave back:
the whole browser's memory (`ChromeUtils.requestProcInfo`) is measured
before a sleep started from the page and 3 s after, and the difference
is added up since Hune started (a default-branch pref, not saved). The
tabs Floorp's timer put to sleep are counted, not measured (its
`hune.tabs.autoUnload.stats`). Linux test build, one `file:` page of
3000 lines put to sleep: 57 to 58 MB given back over two runs
(`_scratch/sleep2.ts`, not committed). Windows numbers come from the
measurement plan below.

Hidden tabs are already throttled by Gecko (background timers clamped to
1 s and budget-throttled; `requestAnimationFrame` stopped): Hune does not
change that.

## Measurement plan (Windows, Thomas's PC)

Use the protocol of `docs/research/19-servo-firefox-cef.md` §11 and its
script `measure-engines.ps1` (§11.3), engine `firefox`, which works for any
Gecko build:

1. Baseline: Firefox 161 release, portable, no ad blocker:
   `.\measure-engines.ps1 -Engine firefox -Exe C:\t\firefox\firefox.exe -Url <page> -Runs 3`.
2. Hune: the CI zip unpacked to `C:\t\Hune`:
   `.\measure-engines.ps1 -Engine firefox -Exe C:\t\Hune\hune.exe -Url <page> -Runs 3`.
   The script's `user.js` is harmless for Hune (same prefs).
3. Pages and cases: §11.2 (simple, GitHub, Reddit, YouTube home and video,
   10 tabs, sleeping tab, scroll CPU, Speedometer 3.1).
4. Hune-specific cases:
   - **Start:** time to first paint of the new tab, and memory 25 s after
     start, with and without `dom.ipc.processPrelaunch.enabled`.
   - **Sleeping tabs:** 10 tabs, wait 31 min idle (or set
     `minInactiveMinutes` to 1 in `hune.tabs.autoUnload` for the test),
     check `about:unloads`, measure again; then click each tab and check
     scroll position and a half-filled form come back.
   - **uBlock Origin on/off** on Reddit and YouTube (offered in the
     welcome tour, ticked by default).
5. Results as JSON lines outside the repository (note 17); a summary table
   in this file with the date, the build and the medians.

## Measured on Windows (2026-12-04, issues #5 and #34)

Not for publishing yet: headless (no window drawn, so no GPU process and
no compositor memory), under Marionette (which applies its recommended
prefs: fewer background updates and services than daily use), one
machine, real sites whose ads and content change from run to run.

- Machine: Intel Core Ultra X7 358H (16 threads), 31.4 GB RAM, Windows 11
  Home 26200, Defender on, on battery or mains as Thomas used it.
- Build: CI run 47301653026 (commit a53c0be), portable zip, runtime 161.0.
- Command: `cmd /c start /belownormal /b /wait deno run -A hune/measure.ts
  --exe <unpacked>\hune.exe` (5 start runs, 3 memory runs, below normal
  priority while Thomas worked on the PC).
- Start: `sessionRestored` minus process creation
  (`Services.startup.getStartupInfo()`). "First start" is a new profile;
  "next start" the same profile again. A true cold start (files out of the
  system cache) needs a reboot and was not measured.
- Memory: private bytes of every process of the profile, 20 s after the
  pages loaded (second start of a new profile; uBlock Origin is installed
  by policy on the first start, not checked in each run), then 10 s after
  every background tab was put to sleep (`gBrowser.discardBrowser`): the
  pages and the first new tab, all but the last page. Pages: Wikipedia, YouTube, GitHub
  Explore for 3; then Le Monde, BBC News, MDN, Hacker News, Stack Overflow,
  The Verge, OpenStreetMap for 10.

| Case | Median | Runs |
| --- | --- | --- |
| First start | 1.80 s | 14.54, 1.79, 1.94, 1.80, 1.68 |
| Next start | 1.63 s | 1.78, 1.55, 1.61, 1.63, 1.95 |
| 3 pages, awake | 1432 MB | 1417, 1450, 1432 |
| 3 pages, background tabs asleep | 1237 MB | 1237, 1267, 1151 |
| 10 pages, awake | 2177 MB | 2201, 2074, 2177 |
| 10 pages, background tabs asleep | 852 MB | 852, 858, 851 |

The first start right after unpacking took 14.5 s (probably files read
for the first time, or scanned by Defender); the four next first starts
are under 2 s. Sleeping tabs give back 1.3 GB of 2.2 GB with 10 pages.

Same command, same session, same pages, other browsers: Firefox 161.0
(official installer, signature checked, unpacked with `/ExtractDir`, not
installed), Zen 1.24.3b (installed, Firefox 160.0.1), and Hune again with
uBlock Origin removed from `distribution/policies.json`. Medians:

| Browser | First start | Next start | 3 pages | 10 pages | 10 pages, background asleep |
| --- | --- | --- | --- | --- | --- |
| Hune | 1.80 s | 1.63 s | 1432 MB | 2177 MB | 852 MB |
| Hune without uBlock Origin | 1.57 s | 1.47 s | 1171 MB | 1879 MB | 728 MB |
| Firefox 161.0 | 1.36 s | 0.75 s | 1220 MB | 1994 MB | 738 MB |
| Zen 1.24.3b | 1.72 s | 0.76 s | 1234 MB | 2133 MB | 912 MB |

- Next start: Hune takes about twice as long as Firefox and Zen
  (1.47 to 1.63 s against 0.75 s), with or without uBlock Origin. To find
  in Hune's or Floorp's startup work (issue #34).
- Memory: without uBlock Origin, Hune uses a little less than Firefox
  with 10 pages. uBlock Origin costs about 260 to 300 MB here (its process
  and filter lists), while blocking the ads of these sites.

### Next start: the cause and the fix (2026-12-04, laptop)

Found with the Gecko profiler at start (`MOZ_PROFILER_STARTUP`) and
`Services.startup.getStartupInfo()`, Hune against Firefox 161.0, same
machine, headless:

- **Gecko's startup caches were deleted at every start.** Hune's main
  thread compiled every chrome script from source (Firefox: none), and
  the profile's `startupCache/` held no `scriptCache-current.bin`.
  Watching the profile folder showed `compatibility.ini` rewritten and
  `startupCache/` emptied about 150 ms after each start: the "caches are
  invalid" branch of `toolkit/xre/nsAppRunner.cpp`. Firefox's DLLs with
  Hune's files keep the caches; Hune's `hune.exe` with Firefox's DLLs
  too: the cause is in Floorp's runtime. Its patch
  `.github/patches/upstream/toolkit-xre-nsAppRunner.cpp.patch`
  (Floorp-Runtime, "NORANEKO PATCH [updater]") declares the caches
  invalid unless `<profile>/buildid2` equals `<install>/browser/buildid2`,
  and nothing writes the profile copy. Fix:
  `hune/chrome/modules/HuneStartupCache.sys.mjs` writes it at idle
  (production builds only), and `hune/apply.ts` writes a new
  `browser/buildid2` for every package, because the caches are not
  checked against the files: an update must drop them once. Checked:
  caches kept from one start to the next, dropped once when `buildid2`
  changes, kept again after.
- **The script cache was never written either.** Gecko's script cache
  waits for the scripts of the first web content process before it
  writes. Floorp's modal dialog (`modal-parent`) created a remote
  `<browser>`, which started a web process for `about:blank`, then moved
  its `chrome://` page to the parent process and dropped that web
  process before it reported. The browser is now remote only in dev
  builds (same final state in production: page in the parent, its actor
  answers).

Same command, `measure.ts`, 5 start runs and 3 memory runs, this build
(tip of `laptop/2026-12-04` with the fixes, `package.ts --target
windows`) and Firefox 161.0 in the same session:

| Browser | First start | Next start | 3 pages | 10 pages | 10 pages, background asleep |
| --- | --- | --- | --- | --- | --- |
| Hune before (table above) | 1.80 s | 1.63 s | 1432 MB | 2177 MB | 852 MB |
| Hune after | 1.57 s | 1.02 s | 1389 MB | 2090 MB | 848 MB |
| Firefox 161.0 | 1.50 s | 0.72 s | 1266 MB | 1941 MB | 685 MB |
| Firefox 161.0 with uBlock Origin (same policy as Hune) | 1.36 s | 0.77 s | 1479 MB | 2108 MB | 872 MB |

With uBlock Origin on both sides, Hune now uses less memory than Firefox
(10 pages: 2090 against 2108 MB awake, 848 against 872 MB with the
background asleep) and its next start is 0.25 s longer (1.02 against
0.77 s). Where that 0.25 s goes, from one profiled next start of each
(main-thread CPU before `sessionstore-windows-restored`, inflated about
twice by the profiler: Hune 913 ms, Firefox with uBlock Origin 366 ms):

- Floorp's interface (`chrome://noraneko/…`, `resource://noraneko/…`):
  152 ms. Largest parts: spaces (workspaces) start 31 ms; the command
  palette's command list built and saved in a pref for the settings
  page (`command-palette/service.ts` `cacheSelectableCommands`) 19 ms;
  Floorp OS at `final-ui-startup` (`OSGlue`, `WebScraperServices`'
  hidden frame) 23 ms; i18next lookups 21 ms.
- Session restore of two tabs (Hune restores the session; Firefox opens
  its home page): `SessionStore` restore 70 ms, the initial tab's browser
  17 ms.
- Enterprise policies at start: 24 ms (Firefox with only uBlock Origin's
  policy: 12 ms).
- Chrome scripts compiled from source: 3 ms (51 ms before the fix).

### Floorp modules at start and in every page (2026-12-05, issues #34 and #5)

Each module and window actor of Floorp that ran at start or in pages,
checked against what Hune uses (a Hune feature, or a Floorp feature Hune
keeps, that calls it). `hune/actors.ts --exe <build>` lists what a build
loads: the actor modules in each content process, the actors a web page
matches, the actors created on the new tab, Floorp's startup modules in
the parent process. `hune/qa.ts` check `features` keeps it that way on
every Windows test pass. Times are from the profiled next start above.

Window actors (`browser-features/modules/modules/BrowserGlue.sys.mts`):

| Actor | Where it was created | Used by | Now | Why |
| --- | --- | --- | --- | --- |
| `NRWebScraper` | every frame of every web, file and about: page (`DOMContentLoaded`); its module in every web process | Floorp OS only (page scraping for local AI agents), off and hidden in Hune | Removed from start | Registered with Floorp OS, only in a profile where `hune.os.enabled` or `hune.mcp.enabled` was set |
| `NRProgressiveWebApp` | every frame of every web page, a message to the parent at each `pageshow` | web apps (`pwa`), out of the bundle since the removal pass | Removed | Nothing listens to its message |
| `NRWebPanelClipboard` | every frame of every web page | web panels (`panel-sidebar`), out of the bundle | Removed | No web panel can exist |
| `NRKeyboardShortcutFocus` | every frame of every page (focus events) | Floorp's shortcuts (F2) | Kept | Keeps a shortcut on a bare printable key from firing while the user types in a page. Later, maybe: register it only while such a shortcut is set (Hune's default, F2, does not need it) |
| `NRMouseGestureScroll` | never: no event, created only when asked | mouse gestures, out of the bundle | Kept | Costs nothing |
| `NRWorkspaces` | every about: page in the parent and privileged processes: Hune's new tab (at start and at each new tab), settings, history... | the backup of tabs and spaces in Hune's settings | Deferred to the settings | Matches `about:settings*` and `about:hub*` (its alias) instead of `about:*` |
| `NRExperimemmt`, `NRPanelSidebar`, `NRTabManager`, `NRSyncManager`, `NRAppConstants`, `NRRestartBrowser`, `NRProfileManager`, `NROSAutomotor`, `NRI18n`, `NRSettings`, `NRPwaManager` | Floorp's hub (`about:hub`) only | the hub, which is no longer packaged (issue #51) | Removed | Registration and sources deleted; Hune's settings page needs none of them |
| `NRStartPage`, `NRWelcomePage`, `NRSearchEngine` | same | Floorp's new tab and welcome pages, not packaged | Removed from about: pages | Their own `chrome://` pages keep them |
| `NRAboutPreferences`, `NRContextMenu`, `NRChromeModal` | `about:preferences`, the bookmarks windows, the modal dialog | Firefox's settings, menus, space editing | Kept | Only on their pages |
| `NRChromeWebStore` | only on the Chrome Web Store | | Kept | Nothing on other pages |
| `NRPluginStore` | only on Floorp's plugin store | | Removed (1.0.6) | Broken since Firefox 162; Hune does not use that store |
| Hune's `HuneGlance`, `HuneZoom` | a frame's first click; a tab's `pageshow` | Glance, zoom at the pointer | Kept | Hune features |
| Hune's `HuneDraft` (1.0.6) | a frame's first typed character | the sleep timer keeps a tab awake while text typed in a rich text field is still there (#461) | | Session restore brings back form fields, not `contenteditable` |

On a build before the change, Hune's new tab created 15 Floorp actors
(the 13 above, `NRKeyboardShortcutFocus` and `NRWebScraper`), and a web
page loaded four actor modules in its process (`NRKeyboardShortcutFocus`,
`NRProgressiveWebApp`, `NRWebPanelClipboard`, `NRWebScraper`).

Startup modules (`NoranekoStartup.sys.mts`, the features loader):

| Module | Used by | Now | Why |
| --- | --- | --- | --- |
| `OSGlue` (`WebScraperServices` and its hidden frame, `TabManagerServices`, `BrowserInfo`, `WorkspacesApiService`), `os-server`, `OSAutomotor-manager` (23 ms) | Floorp OS | Removed from start | Loaded only in a profile where Floorp OS was turned on, or when its prefs change; the hub's Floorp OS page, hidden, was the only way to turn it on from the interface and is gone with the hub |
| `FloorpRemoteNotificationService` | Floorp's announcements feed, off (`hune.notifications.enabled`) | Removed from start | Loaded only when the feed is on |
| Command palette `cacheSelectableCommands` (19 ms per window) | the settings page's list of commands for shortcuts | Deferred to idle | The palette itself is unchanged |
| `I18n-Utils`, i18next lookups (21 ms) | the words of every kept Floorp feature (palette, spaces, menus) | Kept | Needed before the first window is drawn |
| Spaces start (31 ms) | spaces | Kept | The window shows the selected space's tabs |
| Enterprise policies (24 ms) | Hune's 19 policies (privacy, no Firefox accounts, search engines) | Kept | Firefox's engine reads them at start |
| Session restore (70 ms) | restoring the last session | Kept | A Hune feature |
| `SsbCommandLineHandler`, `SsbRestart` | web apps started from a desktop shortcut | Kept | Small (one command-line handler, two observers); no web app can be made in Hune, so both could go with the hub's web apps page |
| `Experiments` (no remote manifest, G2), `FloorpIPProtectionUI` (keeps Firefox's VPN offers off) | | Kept | Small; the second one is a privacy guard |
| Kept chrome features (`mod.ts`): chrome-css, command-palette, context-menu, designs, idle-memory-reclaim, keyboard-shortcut, modal-parent, split-view, tab-auto-unload, workspaces and the `hune-*` ones | Hune | Kept | Removal pass of 2026-12-03 (`JOURNAL.md`) |

After the change (`hune/actors.ts`, same machine, both builds): Hune's
new tab creates one Floorp actor (`NRKeyboardShortcutFocus`) instead of
15; a web page's process loads one actor module instead of four; none of
the Floorp OS modules nor the announcements feed is loaded. A profile
with `hune.os.enabled` set loads all of Floorp OS at start as before,
and setting `hune.mcp.enabled` while running loads it then (its server
answered on its port, `NRWebScraper` registered).

Measured on Thomas's PC (machine above), headless, below normal
priority while he used it, `hune/measure.ts` (5 start runs, 3 memory runs,
real sites) on the CI builds of `gecko` before (run 47479427068, commit
312bd86) and after (run 47492761483, commit 80d4584). Both without uBlock
Origin: since `features/packs-ublock` it is offered in the welcome tour,
which these runs never end, so these numbers do not compare with the
tables above.

| Build | First start | Next start | 3 pages | 3 pages, background asleep | 10 pages | 10 pages, background asleep |
| --- | --- | --- | --- | --- | --- | --- |
| Before | 1.29 s | 0.79 s | 1120 MB | 1012 MB | 1821 MB | 738 MB |
| After | 1.42 s | 0.90 s | 1113 MB | 993 MB | 1813 MB | 679 MB |

The two runs were 20 minutes apart and the starts moved the other way
(the PC was in use), so both builds were then compared with their runs
alternated in one session: `hune/compare.ts` (12 next starts of one warm
profile each, the order swapped every round; memory with 10 tabs of a
local page that never changes, two sites, three iframes each, private
bytes 15 s after loading, 4 runs each). Two sessions, medians:

| Session | Next start before | Next start after | Rounds where after was faster | 10 local tabs before | 10 local tabs after |
| --- | --- | --- | --- | --- | --- |
| 1 (scratch version of the script) | 864 ms | 834 ms | 11 of 12 | 749 MB (743 to 749) | 740 MB (735 to 743) |
| 2 (`hune/compare.ts`) | 701 ms | 681 ms | 10 of 12 | 752 MB (744 to 752) | 738 MB (734 to 741) |

So: about 20 to 30 ms off the next start and 9 to 14 MB off 10 tabs,
small but seen in every session. In session 2 one memory run of the build
before read 2536 MB (left out of the range; cause not found, the median
is the same with it). On real sites, memory awake did not move beyond its
noise; with the background asleep 738 to 679 MB in one pair of runs,
larger than the local test explains (the hidden frame and Floorp OS's
modules are in the parent, which stays awake), not confirmed.

Where Hune stands: next start 0.68 to 0.83 s here without an ad blocker,
depending on the session; Firefox 161.0 measured 0.72 s plain and 0.77 s
with uBlock Origin on 2026-12-04 (not measured again: that Firefox copy
is not on this machine). Still done at Hune's start and not at Firefox's:
spaces, i18next, Hune's policies and session restore (kept, table above).

## Start and sleeping tabs by process (2026-12-24, issue #270)

First measure for 1.1 (#374): where the start time and the memory of
sleeping tabs go, with and without extensions, against Firefox. Nothing
was cut here.

- Run: `hune-bench.yml` with `mode = measure`
  ([run 51495344917](https://github.com/hune-browser/hune/actions/runs/51495344917)),
  a GitHub Windows runner, a window drawn, under Marionette. Hune 1.0.4
  and Firefox 162.0.1 (Hune's runtime), alternated in one session, 3
  rounds. The pages are ten real sites (`measure.ts`), so ads and content
  change from run to run. Extensions: uBlock Origin alone; then uBlock
  Origin, Dark Reader, Bitwarden and SponsorBlock ("four").
- The runner has no graphics card: the GPU process figure is not a PC's.
- Two of the nine Hune sessions (none and four, third round) had only the
  launcher and a parent process of 430 to 740 MB, no content, GPU or
  utility process. Cause unknown; Firefox had none. They are left out, so
  "Hune, none" and "Hune, four" have two memory sessions.
- Without an extension, Hune blocks trackers (strict protection) and this
  Firefox does not: Hune has about 12 content processes against 21. Compare
  engines on the uBlock Origin columns, where both have 12.

Start, ms after process creation, median (lowest to highest). "Restored"
is `sessionRestored`; first start 3 samples, next start 6.

| Case | First start | Next start |
| --- | --- | --- |
| Hune, none | 883 (841 to 1056) | 603 (470 to 646) |
| Firefox, none | 1065 (933 to 1237) | 444 (426 to 612) |
| Hune, uBlock Origin | | 612 (581 to 667) |
| Firefox, uBlock Origin | | 469 (421 to 661) |
| Hune, four | | 630 (570 to 754) |
| Firefox, four | | 485 (464 to 594) |

- Hune's next start is about 145 to 160 ms behind Firefox's, its first
  start about 180 ms ahead. Extensions add 10 to 40 ms to both.
- Gecko recorded no first paint on Hune's next starts (it did on first
  starts and on Firefox's).
- One profiled next start per case: the parent's main thread is busy 700 to
  735 ms before the session is restored in Hune, 465 to 545 ms in Firefox.
  In Hune, about 100 ms of samples are under `_earlyBlankFirstPaint`
  (`BrowserGlue.sys.mjs`, the early blank window), absent from Firefox's
  profile; whether it is a cost or only where the first window is created is
  not known. The chunk that holds the theme takes 35 to 40 ms, the spaces'
  13 to 16 ms, every other script of Hune or Floorp about 10 ms or less.

Memory with 10 pages, private MB, all background tabs asleep:

| Process | Hune, none | Firefox, none | Hune, uBO | Firefox, uBO | Hune, four | Firefox, four |
| --- | --- | --- | --- | --- | --- | --- |
| parent | 293 | 361 | 266 | 313 | 298 | 294 |
| GPU | 135 | 124 | 134 | 128 | 134 | 129 |
| extensions | 53 | 52 | 138 | 120 | 319 | 233 |
| the awake tab | 62 | 65 | 65 | 67 | 104 | 106 |
| spare content processes | 29 | 0 | 0 | 56 | 29 | 57 |
| service workers | 52 | 50 | 26 | 26 | 27 | 26 |
| about: pages | 24 | 47 | 24 | 48 | 30 | 52 |
| utility, RDD, launcher | 37 | 35 | 35 | 33 | 35 | 34 |
| **Total** | **682** (618 to 746) | **737** (729 to 905) | **733** (690 to 1009) | **789** (728 to 812) | **976** (869 to 1083) | **934** (930 to 943) |

The same 10 pages awake:

| | Hune, none | Firefox, none | Hune, uBO | Firefox, uBO | Hune, four | Firefox, four |
| --- | --- | --- | --- | --- | --- | --- |
| web content | 1110 | 1667 | 1127 | 1152 | 1412 | 1436 |
| **Total** | **1725** | **2376** | **1767** | **1884** | **2217** | **2286** |

- Asleep, what is left is not the pages: parent, GPU and extension
  processes are 540 of 733 MB with uBlock Origin.
- Extensions cost twice: in their own process (uBlock Origin about +85 MB,
  the four +180 to +265 MB over none, in Firefox too) and in the pages (in
  Hune the four add about 300 MB to ten awake pages and 40 MB to the one
  awake tab).

Proposed budgets for 1.1, to check in CI against the Firefox of the same
run (runner figures move from run to run):

A second run ([51500829617](https://github.com/hune-browser/hune/actions/runs/51500829617),
1 round, a slower runner) had no lost session and moved a lot: next start
restored Hune 806 to 943 against Firefox 740 to 770 (47 to 173 ms
behind); 10 pages asleep with uBlock Origin 931 MB against 929, the
extension process alone at 309 MB against 138 in the first run. A budget
check needs several rounds and a margin of this size. Both runs end red:
the guard of the real folders reports the runner's Firefox `profiles.ini`,
written despite the sandbox (the results are complete before that).

| Figure | First run | Budget |
| --- | --- | --- |
| Next start, restored, with uBlock Origin | Firefox + 143 ms | Firefox + 75 ms |
| First start, restored, no extension | Firefox - 182 ms | not above Firefox |
| Parent main thread busy at next start | Firefox + 200 ms | Firefox + 100 ms |
| 10 pages asleep, uBlock Origin | 733 MB (Firefox - 56) | 600 MB |
| Parent process, 10 pages asleep, uBlock Origin | 266 MB | 220 MB |
| 10 pages awake, uBlock Origin | Firefox - 117 MB | not above Firefox - 100 MB |

Figures of this file measured with `measure.ts` before this date also
counted the measuring PowerShell process (its command line holds the
profile's path), about 65 MB in every column.

## First cuts in memory (2026-12-24, issue #374)

What each process holds with 10 real pages and uBlock Origin, what is
Hune's and what is the engine's, and two cuts: 40 MB less when the browser
is at rest, about 10 MB, within the noise, while it is used without a pause
("Continuous use" below). Method: `hune-bench.yml`,
`mode = measure`, the pages, the runner and the rounds of the section above,
with four changes that matter when comparing with it: every page is shown
once before the first reading; Marionette's recommended prefs are off (they
turned off background process priorities and Firefox's new tab feeds, among
others); the browser starts on its own home page; Hune's idle memory
reclaim is off (a runner has no input, so it ran at a random moment and
closed the spare processes of some rounds). Private MB, medians.

### Where the memory is

Hune 1.0.4, background tabs asleep (4 rounds, one left out,
[run 51597052618](https://github.com/hune-browser/hune/actions/runs/51597052618)),
from about:memory by process (`measure.ts` prints it):

| Item | MB | Whose |
| --- | --- | --- |
| Main process | 296 (Firefox 264) | mostly the engine |
| of which: startup caches (compiled scripts) | 38 (33) | engine |
| certificate revocation lists | 19 (19) | engine, security: stays |
| heap without a reporter | 50 (48) | engine |
| the language worker (translation offer) | 18, about 20 private (0) | **cut 1** |
| the window | 13.3 (11.4) | Hune: +2 per window |
| Lepton's style sheets kept as text | 3.7 (0) | Floorp's layer, #357 |
| Firefox's new tab feeds and their worker | 5 to 10 (rough, "Tried and dropped") | unused by Hune |
| GPU process | 211, of which 181 is drawing in software | the runner has no graphics card: not a PC's figure |
| Extensions | 118 (101) | uBlock Origin about 65, the rest built-in ones |
| Three spare content processes | 58 (58) | a choice, same as Firefox (#203) |
| The awake tab | 65 | the page |
| "About" process | 24, holding no page | **cut 2** |
| Utility, decoder, launcher | 37 (35) | engine |

The Firefox column's window counted as covered in that run, so its GPU and
page figures are left out.

### The two cuts

1. **The language worker stops when idle** (`RUNTIME_FIXES` in
   `hune/apply.ts`). Firefox stops the worker that guesses a page's language
   only after a text of 1.5 MB; otherwise it stays for the session. It now
   stops after Firefox's own 10 s without work. The next page starts it
   again in 20 to 26 ms, off the main thread (eight restarts of this
   branch's build, a new profile, headless, on a PC in use; not measured on
   the runner).
2. **No empty "about" process** (`dom.ipc.keepProcessesAlive.privilegedabout`
   = 0). Firefox keeps it for its new tab page; Hune's new tab and home are
   in the main process, so it held nothing. The cached copy of Firefox's
   home page, built in that process, is off too. The private window's page
   and about:protections still use that process: it now starts when one
   opens, and ends with it.

Before and after, two builds in turn on one runner, 4 rounds
([run 51606772547](https://github.com/hune-browser/hune/actions/runs/51606772547)):

| | Before | After |
| --- | --- | --- |
| **10 pages, background tabs asleep** | **785** (782 to 831) | **745** (742 to 792) |
| of which main process | 296 (293 to 297) | 275 (273 to 276) |
| of which "about" process | 20 | 0 |
| Asleep, after a memory minimisation | 520 (506 to 552) | 469 (467 to 497) |
| 10 pages awake, left 90 s | 1791 (1747 to 1851) | 1745 (1700 to 1816) |
| Back to an awake tab (ms until shown) | 14 (12 to 21) | 14 (13 to 21) |
| Next start, session restored (ms) | 923 (903 to 943) | 919 (797 to 983) |

Asleep, every round gained 38 to 40 MB.

What the second cut costs, ms until the page is drawn, the two builds in
turn, 6 sessions each
([run 51631282271](https://github.com/hune-browser/hune/actions/runs/51631282271)):

| Opening in the session | Before | After |
| --- | --- | --- |
| Private window, first | 560 (512 to 613) | 593 (572 to 628) |
| Private window, second | 510 (498 to 535) | 562 (551 to 582) |
| Private window, third | 522 (498 to 644) | 545 (499 to 583) |
| about:protections, first | 113 (102 to 120) | 175 (159 to 206) |
| about:protections, second | 66 (65 to 76) | 161 (149 to 185) |

A private window takes 25 to 50 ms more on about 530, two or three frames:
measurable, not judged visible, so the pref stays. about:protections takes
60 to 95 ms more.

Speed, `mode = endurance` on local pages, 6 minutes a run, after, before,
before, after in one job
([run 51615467055](https://github.com/hune-browser/hune/actions/runs/51615467055)),
lowest to highest of the samples from minute 3:

| ms | Before | After |
| --- | --- | --- |
| A sleeping tab wakes | 92 to 103 | 93 to 96 |
| Navigation | 66 to 72 | 67 to 68 |
| Tab switch | 19 to 27 | 19 to 22 |
| New tab | 64 to 72 | 64 to 76 |
| Ctrl+T | 8.6 to 10.0 | 8.4 to 10.2 |

No difference beyond the spread.

**Continuous use.** Memory in the same four runs, MB, median of the two
samples (minutes 3 and 6) of the two runs of each build:

| | Before | After |
| --- | --- | --- |
| All processes, as is | 757 (740 to 759) | 748 (726 to 755) |
| Main process, as is | 544 (542 to 556) | 550 (543 to 566) |
| All processes, after a memory minimisation | 602 (595 to 615) | 589 (586 to 592) |
| Main process, after a memory minimisation | 476 (468 to 489) | 480 (477 to 483) |

About 10 MB less, within the noise, and nothing in the main process, most
likely because pages follow one another faster than the 10 s the language
worker waits. The 40 MB are for tabs at rest.

QA `budget` checks that the process is absent and that the worker stops and
still reads the next page.

### Tried and dropped

| Candidate | Result |
| --- | --- |
| `memory.phc.enabled` = `false` (a crash detector whose reports Hune never sends) | 795 against 805 MB asleep, inside the spread |
| `dom.memory.memory_pressure_on_background` = 1 (free pages given back when a tab is left) | 795 against 805 MB asleep, 1845 against 1849 awake: nothing |
| The same = 2 (a full collection each time a tab is left) | 1672 against 1849 MB awake, but at every tab switch, on the page just left: going back at once would wait for it |
| 18 of the 27 feeds of Firefox's new tab page off (widgets, ads, wallpapers, messages; not the top sites) | main process 284 against 287 MB asleep, 264 against 265 to 266 minimised (4 rounds, [51675137822](https://github.com/hune-browser/hune/actions/runs/51675137822)) |
| Firefox's message router not started | 286 against 287 MB asleep, 264 against 265 to 266 minimised (same run) |
| Floorp's dialog page not loaded with the window | 289 against 287 MB asleep: nothing (same run) |
| Idle reclaim after 2 minutes away instead of 5 | 1601 against 1871 MB from the 150th to the 300th second (1090 to 970 for the pages, the rest mostly the runner's software drawing and the spares), 1606 against 1638 after; the way back to a tab as fast (tab shown, 2 against 5 minutes: 12.5 against 11.2 ms after 150 s away, 14.5 against 13.0 after 480 s). More processor time: 10543 against 9806 ms over 480 s, and 3387 against 1330 ms over the short rest (medians of three runners). But one reclaim blocks the window for 160 to 200 ms, and the page on screen loses one or two frames (longest gap 32 to 69 ms against 32 to 33, 12 reclaims). At 2 minutes it would fall on people who read or watch a short video, for memory nobody asks for in those 3 minutes. Memory, processor time and freezes: artifacts of [51675137822](https://github.com/hune-browser/hune/actions/runs/51675137822); page gaps: [51681777711](https://github.com/hune-browser/hune/actions/runs/51681777711) |
| Not starting Firefox's new tab feeds | 5 to 10 MB in the main process after a minimisation (Hune 1.0.1's package with that start edited out, two sessions each, a new profile, headless, on a PC in use; not measured on the runner); also keeps Firefox's message router from starting: to do on its own, with its own checks |
| The four small tries on the start together (`docs/perf/start.md`, "Small tries") | main process, `main` measured twice against the four: asleep 282 and 280 against 274 MB, minimised 265 and 263 against 257, awake 322 and 316 against 303 (5 rounds, [51681777711](https://github.com/hune-browser/hune/actions/runs/51681777711)). Which of the four does it is not known; only the fonts were kept, and their memory was not measured alone |

### Next cuts, by estimated gain

1. ~~Trim tabs left awake~~: built and measured, no gain after 5 minutes, not
   shipped ("Tabs left awake" below). The 85 MB expected here (1053 to 967 MB
   of page processes) were read 90 s after the tabs were left.
2. **Idle reclaim sooner** (5 min away and 600 MB today). A minimisation
   brings 745 to 469 MB here, of which 179 is the runner's software drawing
   and 58 the spares: about 40 MB on a PC beyond the spares. The spares are
   then missing for the first wake.
3. **Not starting Firefox's new tab feeds**: 5 to 10 MB, not measured on the
   runner, to do. Only turning 18 of them off by pref is dropped (1 to 3 MB,
   "Tried and dropped" above).
4. **Lepton's sheets kept as text**: 3 to 4 MB in the main process, but a new
   window then comes later (`docs/perf/start.md`, "Small tries").
5. ~~Floorp's dialog page loaded with every window~~: nothing measurable.

Not proposed: fewer spare processes (58 MB, slower wakes, #203), the
revocation lists (19 MB, security), site isolation.

### Seen on the way

- One session of 16 in the first run had no child process at all although
  Gecko reported separate processes on (`browserTabsRemoteAutostart` true):
  every page stays blank. The same thing as the two sessions left out above
  and as QA's "cold start" retry (`qa-core.ts`). Cause unknown: issue #398.
- The runner's real `profiles.ini`, which ended the measure job red, also
  changed in a run without a measured Firefox (51606772547). Probably
  written by Windows' two scheduled "Firefox Default Browser Agent" tasks:
  with them off, the one run that measured Firefox ended green, 90 real
  paths unchanged
  ([51621540839](https://github.com/hune-browser/hune/actions/runs/51621540839)).
- In that last run the main process of the build with the cuts holds 278
  to 281 MB asleep, Firefox's 274 to 348. Totals are not compared: once
  every tab has been shown, the Firefox of the runner had no process left
  for its awake tab (cause unknown), about 65 MB missing.

## Tabs left awake: measured, not shipped (2026-12-24, issue #374)

The idea: a tab left for 5 minutes, still awake, gives back once the memory it
can do without (about:memory's "Minimize memory usage" for its process alone),
before it sleeps at 30 minutes. It worked and it was safe, but it gains nothing
that lasts: **by then the pages have given most of it back by themselves.**

The code (module, page actor, QA check `tab-trim`, bench) is in the history of
pull request #402, commit 9ffcca52.

Method: that build and the one before it, in turn, 2 rounds on each of 3
runners, so 6 sessions each
([run 51649661300](https://github.com/hune-browser/hune/actions/runs/51649661300)),
uBlock Origin, the ten pages of the sections above, a window drawn, sleeping and
the idle reclaim off. 8 minutes with nobody touching anything, then 8 minutes
using three tabs without a stop. The run is red: its guard saw the runner's own
Firefox folder change, which this job did not prevent as the `measure` job
does; the measures were complete by then.

Page processes, MB, median (lowest to highest):

| Seconds after the tabs were left | Rest, before | Rest, after | Use, before | Use, after |
| --- | --- | --- | --- | --- |
| 90 | 1096 (1067 to 1116) | 1079 (1062 to 1114) | 1097 (1064 to 1125) | 1103 (1098 to 1118) |
| 240 | 1097 (1073 to 1138) | 1083 (1067 to 1129) | 1181 (1168 to 1222) | 1177 (1135 to 1191) |
| 270 | 1034 (1005 to 1049) | 1021 (1011 to 1046) | 1155 (1141 to 1188) | 1151 (1131 to 1153) |
| 330 | 1003 (991 to 1028) | 1026 (1007 to 1028) | 1150 (1143 to 1165) | 1142 (1133 to 1157) |
| 480 | 1012 (1002 to 1037) | 1014 (1005 to 1025) | 1173 (1156 to 1181) | 1152 (1108 to 1174) |

- At rest, the build before loses 64 to 133 MB by itself between 240 and 330 s,
  in each of its six sessions. What does it in the engine was not looked for. The trims
  ran from 292 to 316 s: nothing was left to gain.
- In use, 7 to 51 MB less at the end in each of the six pairs, but the ranges
  overlap, and the pair with one of the two largest gaps already had it before
  the first trim.

Every other line, memory from 390 s into each phase:

| | Before | After |
| --- | --- | --- |
| Rest: all processes, MB | 1790 (1770 to 1803) | 1782 (1774 to 1807) |
| Rest: main process, MB | 339 (331 to 356) | 339 (334 to 353) |
| Rest: processor time in 8 min, ms | 8025 (6271 to 9880) | 8515 (7283 to 10301) |
| Use: all processes, MB | 1943 (1931 to 1947) | 1933 (1881 to 1939) |
| Use: main process, MB | 343 (332 to 362) | 348 (336 to 370) |
| Use: processor time in 8 min, ms | 53748 (42836 to 59202) | 54135 (47749 to 59724) |
| Use: window frames, 99th centile, ms | 31.6 (31.4 to 31.7) | 31.6 (31.4 to 31.7) |
| Use: window frames over 33 ms | 8 (4 to 21) | 5 (3 to 11) |
| Use: window frames over 50 ms | 1 (0 to 2) | 0 (0 to 1) |
| Use: longest window frame, ms | 51 (45 to 60) | 47 (38 to 52) |
| Use: longest window frame during a trim, ms | - | 31 (31 to 32) |
| Back to a tab after rest: shown, ms | 12 (9 to 26) | 12 (9 to 25) |
| the page's first frame, ms | 12 (1 to 25) | 14 (1 to 29) |
| its longest freeze in 2 s, ms | 32 (31 to 33) | 32 (31 to 33) |
| processor time of the ten pages, 3 s each, ms | 437 (364 to 526) | 427 (369 to 492) |
| Back to a tab after use: shown, ms | 12 (9 to 20) | 14 (10 to 21) |
| the page's first frame, ms | 13 (1 to 26) | 13 (1 to 26) |
| its longest freeze in 2 s, ms | 32 (31 to 33) | 32 (31 to 34) |
| processor time of the ten pages, 3 s each, ms | 425 (281 to 448) | 449 (334 to 593) |

Eleven processes gave memory back at rest and eight in use, 11 to 284 ms each. So it costs next to nothing, and gains next to nothing.

Trimming after 1 minute instead was not measured. From these curves it could
bring at most about 95 MB earlier by some 3 minutes, then nothing. Worth knowing
before trying again: a `beforeunload` handler does not mean unsaved work (six of
the ten pages have one all the time), and sites share processes, so a tab can
only be trimmed when no tab on screen, nor any frame of one, uses its process.

## Package size

Measured on this PC, 2026-12-03, Windows package 0.1.0-gecko.1 built by
`deno run -A hune/package.ts --target windows` and `hune/installer.ts`
(Inno Setup 6.7.4). MB are 10^6 bytes. Install times are silent installs
into a short scratch folder (`/VERYSILENT /DIR=...`), then uninstalled;
Defender is on, so the first install is slower and times vary by a few
seconds. Before this work: installer 126.3 MB, zip 175.4 MB, unpacked
421.7 MB in 12,958 files.

| Step | Installer | Zip | Unpacked | Files |
| --- | --- | --- | --- | --- |
| Start (CI build) | 126.3 MB | 175.4 MB | 421.7 MB | 12,958 |
| 1. Floorp new tab wallpapers (`pages-newtab/assets/*.avif`, 97 files) removed | 115.8 MB | | 411.3 MB | 12,861 |
| 2. Rest of Floorp's new tab and welcome pages removed (`pages-newtab`, `pages-welcome`, second copy of the 131 woff2 fonts) | 111.0 MB | 158.7 MB | 403.1 MB | 12,692 |
| 3. `Compression=lzma2/ultra64` (was `lzma2/max`) | 108.0 MB | 158.7 MB | 403.1 MB | 12,692 |
| 4. `omni.ja` (now the default; `--no-omni` opts out) | 108.8 MB | 151.1 MB | 405.6 MB | 59 |

Steps 1 to 3 are in the default package. Checks on the default (non-omni)
build: `session-smoke.ts --bin` OK (0 console errors), `prefcheck.ts` 0 differ
(256 prefs, 5 known Marionette exceptions), `strings.ts --check --runtime`
0 visible strings, `package.ts --check-names` none.

The start line differs from the issue's (395 MB, 12,879 files): 421.7 MB is
402.2 MiB, so units explain only the part up to about 402 against 395;
the rest (about 7 MiB and 79 files) is a different build: the issue's
numbers come from the CI build of an earlier `gecko` commit, these from the
tip of `gecko` on 2026-12-03 (same version string 0.1.0-gecko.1). The
installer (126.3 MB) and zip (175.4 MB) match the issue's, so the compressed
sizes were the same. All "before" figures here are from the same tip build.

Details:

- **Wallpapers, new tab, welcome (steps 1 and 2).** `hune.newtab.page` and
  `hune.welcome.page` (`floorp`) were only reachable by editing them in
  about:config: no Hune screen, shortcut or link opens Floorp's pages
  (search of `hune/`, `browser-features/chrome`, `bridge`; `about:newtab`,
  `about:home` and `about:welcome` are Hune's pages by default). Both prefs
  are removed, `NoranekoStartup.sys.mts` always uses Hune's pages when
  they exist, and `package.ts` no longer copies the two folders or
  registers `noraneko-newtab` and `noraneko-welcome`. Their source stays
  (the dev server still builds them). Fonts: with `pages-welcome` gone,
  `pages-settings` holds the only copy, so no sharing mechanism is needed.
  `about:hub` (Floorp's settings, `pages-settings`) was still reachable
  (hub panel, mouse gesture) at that step, so it stayed (taken out in
  "Floorp's hub taken out", below). Checked on the build after the
  change (Marionette, headless): `about:newtab`, `about:home` ("Nouvel
  onglet"), `about:welcome` ("Bienvenue dans Hune"), `about:settings` and
  `about:hub` all load their page.
- **`lzma2/ultra64` (step 3).** 111.0 to 108.0 MB (-3.0 MB). Compile time
  about 91 s to 127 s on this PC (64 MB dictionary); silent install 32 s
  and 31 s against 40 s and 36 s for `max` in the same session: not slower
  to install. Kept.
- **`omni.ja` (step 4), `hune/omni.ts`, `package.ts --omni`.** Chrome,
  modules, resources, localization, `noraneko/` and `hune/` of the install
  folder and of `browser/` go into two stored (not deflated) zip archives,
  the way Firefox ships them. The root manifest inside lists every manifest
  (Gecko does not read the loose `chrome.manifest` of a folder that has an
  `omni.ja`; a first try that left `noraneko/` and `hune/` loose failed with
  "Failed to load resource://noraneko/modules/..."). With it: 12,692 files
  become 59 (48 at the top), silent install 31 s to 10 s, window ready
  2.45 s to 2.06 s (3 runs each, `session-smoke.ts` `startSeconds`), zip
  -7.6 MB. But the installer is 0.8 MB bigger (stored archives compress a
  little worse than the loose files in one LZMA stream) and the size on disk
  does not shrink. Checks on the packed build: `session-smoke.ts --bin` OK
  (4 of 4 runs; one run on the unpacked build failed because the welcome tab
  opened over the settings tab, a race that exists without omni.ja),
  `prefcheck.ts` 0 differ, the pages above load. **Not the default at the
time (2026-12-03)**; it is since 2026-12-06 (see "Installer run time"
below, which also says how the checks that read loose files run before the
packing).
- **Nothing else removed.** DevTools (19.9 MB) stays. The 131 `pages-settings`
  fonts are the subsets of the font families by script; not checked file by
  file. `hyphenation` (5.6 MB) and `dictionaries` stay: they are features.
- Windows paths over 260 characters make `ISCC.exe` fail with "path not
  found" and silent installs roll back; build and install from a short path
  (here a junction `C:\hs`) when the checkout is deep.

### 2026-12-04: size without removing a feature

Cloud session, Linux. Archive.mozilla.org and CI artifacts are blocked
there, so these numbers are of a Windows package assembled on Linux
(`hune/package.ts --target windows --skip-langpacks`, tip of `gecko-day`,
Firefox 161 runtime `daily-1188`) without the 11 language packs (about
17 MB unpacked, 6.5 MB as `.xpi`). Every figure is from
`deno run -A hune/sizes.ts <folder>` (MB are 10^6 bytes); "LZMA" is
`xz -9e`, LZMA2, 64 MB dictionary, one item at a time, close to what each
item costs in the installer. Last CI numbers, for reference (run
47190537485, 2e39416): installer 108.0 MB, zip 158.7 MB, 403 MB unpacked.

| Step | Unpacked | Files | Zip (`zip -9`) | Installer |
| --- | --- | --- | --- | --- |
| Start (gecko fe5dd7f, no language packs) | 386.3 MB | 9,086 | 152.2 MB | CI: 108.0 MB with languages |
| Floorp's notes and profile manager pages, module tests removed | 385.1 MB | 9,076 | 151.9 MB | |
| LZMA settings (xz estimate on the same files) | | | | -2.2 MB (106.1 to 103.9 MB in xz) |
| Windows CI build with both (run 47280807395, a59dcb6, with languages) | | | 158.4 MB (CI zip) | **106.2 MB** (was 108.0 MB) |
| Firefox's scripts without comments and indentation (`hune/minify.ts`, d7c2f36) | 355.2 MB* | | 144.3 MB (was 151.9 MB) | -4.2 MB in xz (103.9 to 99.7 MB): about 102 MB expected |
| Windows CI build with the scripts (run 47287411909, ffd52d4, with languages) | | | 150.8 MB (CI zip, was 158.4) | **101.9 MB** (was 106.2 MB) |

- **Scripts (step 5).** 4,484 `.js`/`.mjs` of the runtime printed again by
  esbuild with whitespace minification only (no renaming): 69.2 to 39.4
  MB. xz estimate with the installer's settings (256 MB dictionary, nice
  273, files sorted by extension, whole package as one stream):
  103,898,805 to 99,669,545 bytes. *Unpacked: `du -sb` of the minified
  Windows package (no language packs). Windows CI: 101,946,196 bytes (run 47287411909), as estimated.
  CSS without comments was measured too: -0.16 MB LZMA for 786 files with
  `-moz-` syntax to keep intact: not done.
- **Dead files (step 2).** `noraneko/pages-notes` and
  `noraneko/pages-profile-manager`: only the panel sidebar and the profile
  manager button opened them, and both features are out of the bundle;
  `noraneko/resource/test` (unit tests). Proof in JOURNAL.md 2026-12-04.
  Duplicates (`sizes.ts --dupes`): 0.44 MB in 34 groups, each a name some
  page loads: kept. Not proven dead, kept: Lepton (the hub's Design page
  still offers it), Firefox's built-in `newtab` add-on (6.6 MB; Firefox's
  own modules import `resource://newtab/`), hyphenation (serves web pages
  in every language).
- **Compression (step 3).** Sorting files by extension before the solid
  LZMA stream, 273 fast bytes and a 256 MB dictionary (was 64 MB): -2.1 %
  with xz. In `hune.iss` (`sortfilesbyextension`, `LZMADictionarySize`,
  `LZMANumFastBytes`, `LZMAUseSeparateProcess`). Setup then needs about
  256 MB of memory to unpack. Real installer: 108.0 to 106.2 MB (CI run
  47280807395), against Firefox 161's 96.5 MB: 9.7 MB above.

#### Kept big items, and how to keep them out of the first download

What each kept item costs, LZMA (installer) and unpacked:

| Item | Unpacked | LZMA | Used by |
| --- | --- | --- | --- |
| `dxcompiler.dll` (WebGPU shader compiler) | 24.2 MB | 6.9 MB | Sites that use WebGPU (few today) |
| `onnxruntime.dll`, `mozinference.dll` (local AI) | 14.9 MB | 4.3 MB | Firefox's local AI features; Hune's planned local AI (issue #40) |
| `browser/chrome/devtools` | 20.8 MB | 3.1 MB | Developer tools (F12) |
| `*.map` (Hune's and Floorp's interface) | 7.0 MB | 0.9 MB | Debugging Hune's interface |
| Together | 66.9 MB | 15.2 MB | |

Ways to keep all of them while the first download shrinks (information
for Thomas, nothing built today):

1. **Optional packs fetched on first use.** The installer leaves out the
   four items; the first use downloads a signed pack (same Ed25519 key and
   manifest as updates, `docs/releases.md`) into the install folder.
   Feasibility differs: `dxcompiler.dll` is loaded by the GPU process when
   a page asks for WebGPU, and Gecko only checks that the file exists, so a
   missing DLL means WebGPU is unavailable until the pack is there (the
   page sees no adapter; Hune would need to fetch the pack in the
   background and say "restart to enable"). The AI DLLs are loaded by the
   inference process on demand: same pattern. DevTools are a chrome
   package: a missing package breaks F12 until fetched; the menu entry
   would have to start the download (tried since: without it the browser
   does not finish starting, see "Optional packs, step 0" below). Source maps are only read when
   DevTools open on Hune's chrome: they can ship inside the DevTools pack.
   Estimate: the installer would lose about 15 MB, from about 106 MB to
   about 91 MB, under Firefox's 96.5 MB.
2. **A stub installer.** A small setup (Inno Setup's download page, or a
   few hundred KB of NSIS/Inno) that downloads the full package from the
   release host, checks its SHA-256 against the signed manifest and
   installs it. The first download is under 1 MB, but the total is the
   same and installing needs the network; Firefox offers both (stub and
   full). Cheap to make once releases have a host (the update server,
   `hune.update.baseUrl`).
3. **`omni.ja`** (2026-12-03): no gain on the installer (+0.8 MB), a gain
   on install time and file count; independent of the above.

#### Optional packs, step 0 (2026-12-04, Windows CI)

Thomas chose point 1 (HANDOFF.md, "Thomas's decisions"). Before any
downloader, the runtime was tried without each piece on the Windows CI
runner: `hune/qa.ts --only packs` copies the installed build, takes the
pieces out, starts it on a new profile, puts them back while it runs,
then starts it again (`qa-packs.json` in each run's `hune-qa` artifact).
Runs on `features/packs-ublock`: 47327875867, 47331109330, 47335938102,
47339382446, 47343111390 (the last one is the clean WebGPU result). The
runner has no GPU: Windows' software adapter (Microsoft Basic Render
Driver, DX12) is what WebGPU finds there, in a real window (headless
runs have no GPU process).

| Piece | Unpacked (CI build) | Without it | Put back, no restart | Put back, restart | Verdict |
| --- | --- | --- | --- | --- | --- |
| `dxcompiler.dll` (WebGPU) | 24.2 MB | Starts, 0 console errors, GPU process fine; `navigator.gpu.requestAdapter()` gives `null` (also with `forceFallbackAdapter`), so pages see no WebGPU | Still no adapter | Adapter found, `dxcompiler.dll` loaded | Can leave; needs a restart once fetched |
| `onnxruntime.dll` (local AI, ONNX) | 11.9 MB | Starts; a native inference engine fails with "onnxruntime shared library could not be loaded" | Works (feature extraction ran, DLL loaded) | Works | Can leave; no restart |
| `mozinference.dll` (local AI, llama.cpp) | 3.0 MB | Starts (taken out with the one above) | Not tried (needs a GGUF model) | Not tried | Loaded on demand by `LlamaRuntimeLinker`, which remembers a failed load for the life of the process (Firefox source): fetch then a new inference process |
| `browser/chrome/devtools` | 13.2 MB | **The first window never finishes its startup** (no `browser-delayed-startup-finished` in 120 to 240 s, runs 47335938102 to 47343111390); Marionette gets no session either | | | **Stays in the package.** Taking it out breaks the start, and fixing that means patching Firefox's startup code |

Other facts from the same runs:

- Neither DLL is loaded at start or idle (`modulesBefore` empty in every
  round): they cost disk and download, no memory.
- Hune turns Firefox's local AI off (`browser.ml.enable` = `false` in
  `hune/prefs/hune.js`), so no screen of Hune asks for the AI pack today;
  only Hune's planned local AI (issue #40) would.
- WebGPU's "first use" is a page calling `navigator.gpu.requestAdapter()`.
  Chrome code does not see that call without a content script that wraps
  the page's function (visible to the page), and the answer is `null`
  until a restart anyway.
- Run 47339382446 started the whole build first and every later real
  window of that run had "Failed to launch GPU process after 3 attempts",
  with the DLLs back too; run 47343111390 (DLLs out first, installed
  folder last) had the GPU process in every round. The failure belongs to
  the runner, not to the DLLs.
- The probe's own WebGPU page returns nothing whenever an adapter exists
  (device on the software adapter); the adapter itself is read from
  about:support's data (`Troubleshoot.snapshot()`), which is the result
  above.

What it gives: `dxcompiler.dll` and the two AI DLLs are about 11.2 MB of
the installer (LZMA estimates above), so about 101.96 to about 90.8 MB,
under Firefox's 96.5 MB; not measured, since nothing was taken out of the
package. Without the WebGPU pack the AI one alone (about 4.3 MB) leaves
the installer about 1 MB above Firefox's.

The four questions of step 0, answered by Thomas on 2026-12-05
(HANDOFF.md, "Thomas's decisions, 2026-12-05") and built in step 1 below:

1. **No release key yet.** Resolved: each pack file's size and SHA-256
   are written into the build at packaging (`HuneBuild.mjs` `PACKS`, as
   the key is), so no release key is needed.
2. **Updates and upgrades replace the install folder.** Resolved: the zip
   update, the per-file update and the installer's upgrade keep the pack
   files that have the new build's SHA-256, and drop any other; a missing
   one is fetched again at the next start.
3. **An install for all users** cannot write its folder. Resolved (Thomas,
   later the same day: one setup, as Firefox's stub and Chrome's online
   installer do): the one light setup installs per user or for all users;
   for all users the setup itself fetches the packs into Program Files.
4. **When to fetch WebGPU's pack.** Resolved: in the background at the
   first idle start, not when a page asks.

#### Optional packs, step 1: built (2026-12-05)

`hune/package.ts --packs` makes a **light package**; without it the
package stays **full**, as before, until the packs are online
(`PACKS_BY_DEFAULT = false` in `hune/package.ts`: setting it to `true`
makes every build light, and `--full` still makes a full one).

- **Packaging** (`hune/packs.ts`). `dxcompiler.dll` (pack `webgpu`),
  `onnxruntime.dll` and `mozinference.dll` (pack `ai`) leave the package
  into `_dist/hune-package/packs/<sha256>.dll` (each file as it is, named
  by its SHA-256: the same name for every build that does not change the
  runtime). Not compressed: the installer fetches the same files and Inno
  Setup cannot unpack gzip, so one set serves both (39.1 MB to download
  once, against 16.1 MB in gzip). Size and SHA-256 go into
  `HuneBuild.mjs` (`PACKS`) and into `hune-packs.txt` next to `hune.exe`
  (`<pack> <sha256> <size> <file>`, read by the install script and the
  installer). DevTools stay (step 0). The CI uploads the folder as the
  artifact `hune-packs`; it goes under `packs/` in the bucket.
- **First start** (`hune/chrome/modules/HunePacks.sys.mjs`, logic in
  `HunePacksCore.mjs`). At `browser-idle-startup`, every pack file of the
  build that the install folder lacks is fetched from
  `<hune.packs.baseUrl><sha256>.dll` (default
  `https://dl.hunebrowser.app/packs/`; https only, or http on 127.0.0.1
  for tests), written as it arrives into `<file>.<id>.hune-part` in the
  install folder (`<id>` unique to the launch, so two Hune on two
  profiles never write into each other's file; never more than the
  build's size), checked (size and SHA-256 of the build), then renamed. A
  `.hune-part` older than an hour (a Hune closed while downloading) is
  removed at the next start. A failure (network, HTTP, other
  bytes) installs nothing, writes one warning line ("[hune-packs]") and is
  tried again at the next start. With every file there, no request. An
  install folder that cannot be written asks for nothing. Files already
  there are checked by size, and by SHA-256 once per build and install
  folder (`hune.packs.checked`). The pack serves from the next start
  (WebGPU); the AI libraries are loaded on demand. No request carries
  anything about the user (`docs/connections.md`).
- **Updates** (`HuneUpdateCore.mjs`). Zip update: after the swap the
  install script moves the old folder's pack files whose size and
  SHA-256 match the new `hune-packs.txt` (`certutil`) into the new folder.
  Per-file update: `release.ts files` copies the pack list into the
  per-file list (`packs`), and `planUpdate` keeps pack files with the
  release's SHA-256 instead of removing them. Anything else is dropped and
  fetched again.
- **Installer** (`hune/installer/hune.iss`). `installer.ts` passes the pack
  list (`HunePacks`); the upgrade's `ClearFolder` keeps the files whose
  `GetSHA256OfFile` is the build's. Per user or for all users, as a full
  setup. **For all users** (Program Files, which Hune cannot write), the
  setup fetches each missing pack file itself after the install
  (`InstallPacks`, `ssPostInstall`): `DownloadTemporaryFile` from the
  build's `hune.packs.baseUrl` (passed by `installer.ts`; `/PACKSURL=` on
  the command line for tests), which checks the build's SHA-256, then a
  copy into the folder, whose SHA-256 is checked again (a copy cut short
  or changed is deleted: no unchecked DLL stays in Program Files). A pack
  it cannot fetch, or that does not match, is a line in the setup log
  and is left out: the install goes on, WebGPU or local AI stay off, and
  the next upgrade tries again (Hune itself asks for nothing there). Per
  user, the setup fetches nothing: Hune does at its first start.

Proof:

- Unit tests: `hune/packs_test.ts` (in `check.ts`; `CA-02 :` tests: right
  SHA-256 installed, wrong SHA-256 refused and nothing written, network
  failure or HTTP 404 then a later success, files present make no request,
  non-https address makes no request, read-only folder makes no request),
  `hune/update_test.ts` and `hune/installer_test.ts` (`CA-04 :` tests: zip
  update keeps the right pack files and drops another build's, per-file
  plan keeps them, the per-file list carries the pack list, installer
  keeps them).
- Windows CI, light package (run 47486481560, f37c07f, `-f test=true -f
  packs=true`): `package.ts --packs` left out the three DLLs (24.2, 11.9
  and 3.0 MB, `sizes.ts`: none of them in the 333.0 MB, 12,688-file
  package); `qa-packs-download.json`: a local server stood in for the
  bucket, the first start fetched the three files (SHA-256 all match), the
  second start made no pack request, found WebGPU (Microsoft Basic Render
  Driver fallback adapter, `dxcompiler.dll` loaded); installer smoke:
  "upgrade kept pack file dxcompiler.dll / onnxruntime.dll", "upgrade
  removed mozinference.dll of another build".
- Windows CI, light package, one setup for both modes and packs served as
  they are (run 47491833343, 4624297, `-f test=true -f packs=true`):
  **17/17 green**, 0 finding. Same `qa-packs-download` result with
  `<sha256>.dll` files. Installer smoke, install for all users with a
  local server (`/ALLUSERS /PACKSURL=`): installed in Program Files, the
  setup fetched the three pack files (SHA-256 match) and logged them; an
  upgrade with the server down still installs, keeps the two packs there,
  leaves out the removed one and logs "Hune pack not installed:
  dxcompiler.dll"; uninstall removes the folder and the HKLM key.

Sizes (CI, same commit):

| Package | Installer | Zip | Unpacked |
| --- | --- | --- | --- |
| Full (default), run 47488129263 (043f6aa, same code) | 102.0 MB (101,964,482 bytes) | 150.8 MB | 372.1 MB, 12,690 files |
| Light (`--packs`), run 47486481560 (f37c07f) | **92.3 MB** (92,271,616 bytes) | 135.2 MB | 333.0 MB, 12,688 files |
| Light, one setup for both modes, run 47491833343 (4624297) | **92.3 MB** (92,278,168 bytes) | 135.2 MB | |
| Packs, downloaded once (first start, or setup for all users) | | | 39.1 MB as they are (24.2 + 11.9 + 3.0 MB); 16.1 MB if they were gzip |

The light installer is 9.7 MB smaller than the full one (step 0
estimated 11.2 MB) and 4.2 MB under Firefox 161's 96.5 MB. The full
package's installer is about 13 KB larger than at the tip of `gecko`
before this work (run 47479427068: setup artifact 101,951,788 bytes, an
artifact being about 200 bytes more than its file; here the file is
101,964,482 bytes): the two new modules and the pack code, the same
files otherwise.

#### Floorp's hub taken out (issue #51)

The useful rows of Floorp's hub moved into Hune's settings (`docs/hub.md`),
then `pages-settings` stopped being packaged and the hub's actors were
deleted (`NRWorkspaces` stays, for the backup). `about:hub` and
`hune://hub` open Hune's settings.

Measured on CI, `hune-gecko-windows.yml` with `test=true`, same full
package. Before: run 47516901110 (71c760e, the tip of `gecko` before the
inventory merge, no code change since). After: run 47522986180 (c22d29b,
`features/hub-reprise`). Installer and zip are the artifacts' sizes (an
artifact is about 200 bytes more than its file); unpacked is
`hune/sizes.ts` on the folder.

| | Before | After | Change |
| --- | --- | --- | --- |
| Installer | 101,966,770 bytes (102.0 MB) | 96,099,794 bytes (96.1 MB) | **-5.87 MB** |
| Zip | 150,809,461 bytes (150.8 MB) | 144,383,465 bytes (144.4 MB) | -6.43 MB |
| Unpacked | 372.2 MB, 12,696 files | 363.6 MB, 12,467 files | -8.6 MB, -229 files |

`noraneko/pages-settings` alone was 8.45 MB in 198 files before (the
estimate in `docs/hub.md` was 7 to 9 MB unpacked and about 3 MB on the
installer: the installer lost more, the fonts and chunks compress less
than guessed).

#### An own Gecko runtime build (research, nothing compiled)

`xul.dll` is 174.9 MB unpacked, 74.1 MB in the zip: half the download.
Only a runtime built by Hune could change it.

- **What it could save.** The runtime is already a release build
  (`--enable-release`, optimised, Floorp's daily build of Firefox 161):
  Firefox's own `xul.dll` is 172 MB, so Floorp adds about nothing. The
  build switches that shrink `xul.dll` remove features: `--disable-webrtc`
  (calls: Meet, Teams, Jitsi), `--disable-accessibility` (screen readers),
  `--disable-webspeech`, the crash reporter, the updater, Marionette and
  the remote agent. Hune keeps WebRTC and accessibility (product scope);
  what is truly unused by Hune is small (updater, maintenance service,
  crash reporter client, tests are already out of a release package).
  Old measurements (Firefox OS, 2014, bug 984306) put WebRTC at a few MB;
  no current figure was found. Honest estimate: a few MB of `xul.dll`,
  a few percent of the installer, for features Hune keeps anyway.
- **What it would cost.** A full Firefox build is several hours on a
  4-core GitHub Windows runner (Mozilla builds on large machines with
  sccache; Floorp moved its release builds from GitHub's runners to
  Buildjet's larger ones, according to one of its release notes), needs
  about 40 to 60 GB of disk for the source and objects (a standard runner
  has about 14 GB free, so a larger runner or a self-hosted one), PGO and
  LTO need two builds and a training run, and every Firefox security
  release means a new build within days. It also breaks the project's
  rule "never compile Gecko" and its source of truth (Floorp's runtime,
  `floorp-runtime.lock.json`).
- **Recommendation.** No own runtime for size. The download is better
  served by the optional packs (point 1, about -15 MB, below Firefox's
  installer) and later a stub installer (point 2). Revisit an own runtime
  only for another reason (a security fix Floorp does not ship in time).

Sources: Floorp's Windows build docs
(https://docs.floorp.app/docs/building/windows), Mozilla's build options
(https://firefox-source-docs.mozilla.org/setup/configuring_build_options.html),
Mozilla bug 984306 (https://bugzilla.mozilla.org/show_bug.cgi?id=984306).
The "several hours" and disk figures are general knowledge of Firefox
builds, not measured here.

## Installer run time (v0.9 P8, 2026-12-06)

Thomas: the installer is slow to run (extracting), not to download. Measured
on the CI Windows runner (`windows-latest`, workflow `hune-gecko-windows.yml`
with `installer_bench=true`, script `hune/installer/bench.ps1`, runs
47685282862 failed on a script bug, 47694126440 and 47696683601 are the two
good ones). Silent per-user install into a scratch folder, in seconds, wall
clock, the package of 0.1.0-gecko.1 (372 MB unpacked). "Defender excluded"
adds the target folder to Defender's exclusions; on this runner it changed
nothing (the runner's own state is unknown), so the antivirus share is not
measured here: it has to be timed on a real PC.

| Case | Setup | Files | Defender on | Excluded |
| --- | --- | --- | --- | --- |
| Plain copy of the same files (robocopy), the floor | | 12,505 | 5.6 s | 5.7 s |
| **Hune today** (lzma2/ultra64, solid, 256 MB dictionary) | 96.5 MB | 12,507 | **17.9 s** | 19.5 s |
| Same, dictionary 64 / 16 / 4 MB | 97.5 / 99.7 / 101.7 MB | 12,507 | 17.8 / 17.8 / 17.9 s | 19.0 / 19.1 / 19.1 s |
| lzma2/fast, solid | 106.6 MB | 12,507 | 20.0 s | 18.8 s |
| zip (deflate) | 136.9 MB | 12,507 | 15.4 s | 13.8 s |
| **omni.ja, same packing** | 96.3 MB | 60 | **9.9 s** | 9.8 s |
| omni.ja, dictionary 16 MB | 99.6 MB | 60 | 9.9 s | 10.0 s |
| omni.ja + zip | 137.2 MB | 60 | 6.0 s | 5.9 s |
| Firefox's full installer (latest, same runner) | 96.5 MB | 80 | 13.0 s | 11.7 s |

Where the time goes (Hune today, 17.9 s):

- **About 10 s is LZMA decoding** of 372 MB on one thread (the omni.ja build,
  60 files, still takes 9.9 s). It does not depend on the dictionary size
  (4 MB to 256 MB: same time, a bigger setup), nor on "fast" against
  "ultra" (decoding speed follows the amount of data, and fast is 10 MB
  bigger and not quicker). Only a cheaper codec helps: zip decodes about
  twice as fast but the setup is 40 MB bigger (137 MB against 96.5 MB), a
  worse deal for the download.
- **About 8 s is the 12,500 small files** (create, write, close each; the
  plain copy shows the filesystem alone costs 5.6 s). Packing chrome and
  resources into `omni.ja` (`package.ts`, which packs by default; `--no-omni` keeps loose files; 60 files) removes it:
  17.9 s to 9.9 s, setup size unchanged (96.3 MB), faster than Firefox's
  installer (13.0 s) on the same runner. On a PC where Defender scans each
  new file this should gain more; to measure there: time
  `Hune-...-setup.exe /VERYSILENT /CURRENTUSER /DIR=<scratch>` with and
  without `Add-MpPreference -ExclusionPath <scratch>` (administrator).
- A stub installer stays out (decision 4): it would not shorten the
  extraction.

Decision (2026-12-06, Thomas asked for a faster run): `package.ts` packs
chrome and resources into `omni.ja` **by default** (`--no-omni` keeps the
loose files). The packing of `hune.iss` stays (lzma2/ultra64, solid, 256 MB
dictionary: a smaller one only makes the setup bigger). Before and after, the
same runner and package: silent install **17.9 s to 9.9 s** (12,507 files to
60), setup 96.5 MB to 96.3 MB, Firefox's installer 13.0 s. Measured again
on the final omni.ja package (run 47704640644, bench artifact): 15.8 s
loose against **8.9 s** omni.ja, Firefox 11.9 s (the runner varies by a
few seconds from one run to the next; the ratio holds). The two archives
weigh 61.0 MB (`omni.ja`) and 54.8 MB (`browser/omni.ja`).

What the default changes, and how each risk is covered:

- **Checks that read loose files.** `strings.ts --check --runtime` and the
  file-name and dev-address checks used to run on the finished folder.
  `package.ts` now runs all three before packing (file names, dev addresses
  in files and in archives, the visible Firefox text of the built-in
  languages); `strings.ts --runtime` on an already packed folder says so
  instead of passing silently.
- **Updates.** The per-file list (`hune-release`, `release.ts`) treats
  `omni.ja` and `browser/omni.ja` as two files. A copy installed before this
  change has thousands of loose files that the new list no longer has, so
  `planUpdate` takes the whole zip (too many changes); later releases fetch
  only the archive that changed (`update_test.ts`, "P8: an omni.ja layout
  updates a loose one by the zip, and itself by files"). Cost: a release
  that changes Hune's interface re-downloads the archive holding it
  (61.0 and 54.8 MB before compression), where loose files used to update
  a few kilobytes of CSS; the zip
  mode applies when the changed archives weigh more than half of the zip.
- **The first update of a pre-omni copy** is therefore a full zip once.
- The installer's upgrade path (`smoke.ps1`: install, install over it,
  uninstall) runs on the omni package in CI like the rest.

`hune/installer.ts` takes `--compression`, `--solid`, `--dict` and `--out`
for such measurements; the defaults are unchanged.

The private window's own icon: `private_browsing.exe` (the "New private
window" shortcut and the private taskbar group) carries Hune's private icon
(`rcedit --set-icon`). The window icon of a private window comes from a
second icon group inside `hune.exe`; rcedit's `--set-icon` replaces only the
first group and has no option for another, so it stays Hune's standard icon.
Writing that group needs a resource editor that targets a group id (not in
the pipeline); left as is.

## Speed pass of v0.9 RC5 (2026-12-07, issue #61)

Asked by Thomas: faster page loads and start, and a stutter when he drags the
window or hovers some items. Measured on his PC (Core i7-10700K, Windows 11
26200), headless, below normal priority while he used it, CI build of RC4
(run 47842893573). After the PC froze (probably the graphics driver) nothing
with a window or GPU rendering was run again: **window drag and hover cannot be
measured headless and were not**.

| Measure (headless) | RC4 | RC4 with the RC5 binary changes | Note |
| --- | --- | --- | --- |
| First start, median of 5 and 3 runs | 1643 ms | 1363 ms | PC busy; ranges overlap, no claim |
| Next start | 1329 ms (848 to 1539) | 867 ms (3 runs) | same |
| 3 pages awake / asleep | 1131 / 1009 MB | not run | |
| 10 pages awake / asleep | 1848 / 750 MB | not run | |
| QA `budget`, idle: processes, MB | not run | 6, 624 MB | 1 tab, 8 s after start |
| QA `budget`, 10 local tabs: processes, MB | not run | 10, 685 MB | |
| Local http page load | not run | 346 ms | |
| `omni.ja` | 61.5 MB, 6151 files | about 53.8 MB, 6012 files | source maps and tests left out, measured by listing the archive; loading it is unchanged |

Reading: the start and memory figures sit inside the noise of the earlier
sessions (next start 0.67 s on 2026-12-07 morning, 0.85 to 1.5 s now with the PC in use).
Nothing in start or memory was found that a pref changes without a trade-off:
the remaining start work is the list above (spaces, i18next, policies, session
restore), each kept for a feature. No pref was changed for speed, so no
pref gained a "speed" reason.

What was not changed, and why:

- Network and preload prefs (`network.prefetch-next`, DNS prefetch, predictor,
  speculative connections): already off for privacy (`hune.js`). Turning
  speculative connections back on would speed navigation by tens of ms and
  contact hosts the user did not choose: not done.
- `dom.ipc.processCount`: Fission is on (security); with it the count of web
  processes follows the sites, and `dom.ipc.processCount` limits only the
  shared pool. 10 local tabs of one site ran in 10 processes, 685 MB; no
  change.
- WebRender and layers: Gecko's defaults for the driver. Changing `gfx.*` on a
  machine that just froze is not a thing to ship without Thomas testing it.

### The stutter when dragging the window: where to look (to measure on his PC)

The likely costs are all in drawing, which headless runs never do:

1. **Mica** (`widget.windows.mica = true`, `toplevel-backdrop = 1`,
   `prefs/space-theme.js`). Windows composes the backdrop and the app redraws
   the see-through frame at each move. Test: in `about:config` set
   `widget.windows.mica` to false, restart, drag the window; compare.
2. **`backdrop-filter: blur()`** on the sidebar (`sidebar.css:783`), the page
   frame (`frame.css:259`) and an overlay (`misc.css:409`). Each blurs what is
   behind it at every frame. Test: `layout.css.backdrop-filter.enabled` to
   false in `about:config`.
3. Hover items that animate `box-shadow` or `filter` (to find with the devtools
   performance panel on the browser toolbox, "Paint flashing", while hovering).

If 1 or 2 is the cause, the proposal is a "Performance" section in the settings
(a switch "Reduce transparency effects" that sets both prefs and takes the
blur out of the three rules through a root attribute). It touches the settings
page and the theme CSS, which other branches were editing, so it is not in
this branch; only the diagnosis is. Done in the second pass, below.

### Budgets in CI (QA `budget`)

`hune/qa-budget.ts`: starts Hune headless, reads start time from
`Services.startup.getStartupInfo()`, loads a local http page, counts processes
and their memory (`ChromeUtils.requestProcInfo`) at idle and with 10 tabs.
Limits are wide on purpose (the runner took 12 s for a first start):

| Figure | Limit | Local figure |
| --- | --- | --- |
| start (sessionRestored minus process) | 12 s | 1.4 s |
| local page load | 5 s | 0.35 s |
| idle processes / memory | 8 / 900 MB | 6 / 624 MB |
| 10 tabs processes / memory | 14 / 1300 MB | 10 / 685 MB |

It catches a regression of an order of magnitude (a new module starting a
process, caches dropped at each start), not a few percent. The plan's narrower
numbers (start 5 s, 10 tabs 1100 MB) are for a quiet PC: `measure.ts`, above.
It says nothing about drawing (no GPU process headless).

## RC5 speed pass 2 (2026-12-07, branch `fix/v09-rc5-perf2`)

Thomas, on his PC (Windows 11, NVIDIA, Mica on): the window stutters while he
drags it, and some hovers are jerky. Nothing was drawn here: after the freeze
of the morning no window and no GPU rendering were started, only headless
runs of the RC4 build (CI run 47842893573), one at a time, below normal
priority. So the drawing changes below are **estimated from what each effect
costs, not measured**; Thomas checks them by hand (end of this section).

### What a frame of the window costs, and what changed

Moving a window does not make Gecko paint by itself; what costs is what the
window asks Windows and the graphics card to compose at every frame it shows.

| Cost | Where | Before | Now |
| --- | --- | --- | --- |
| Mica backdrop under the window | `widget.windows.mica` (space-theme.js) | on; the frame is see-through only with a themed space whose transparency is below 100 % | unchanged by default; off with "Reduce transparency effects", and the frame then stays opaque (space-theme.css, compact.css) |
| Mica backdrop under every menu and panel | `widget.windows.mica.popups`, runtime default 2 (follows the window; read headless on RC4) | on: each popup was its own see-through window with a backdrop Windows composes, under Hune's opaque popup surface | `0`: no backdrop under popups (`space-theme.js`). Hune paints popups opaque on purpose, and the CI runner never drew Mica, so this is also the look the visual shots check |
| `filter: blur()` on the whole page area | Ctrl+T (`#browser`), Glance (`#tabbrowser-tabpanels`), misc.css | `blur(…) saturate(1.05)`: two filter passes over the page area at each frame the page paints (video, animation, scroll); the Ctrl+T blur animated in over 180 ms on the main thread | one pass (`saturate(1.05)` is not visible) and no blur-in (the veil still fades in); with the setting, no blur at all, a denser veil of the frame's colour |
| `backdrop-filter: blur()` | the space card (whole window), the zoom pill, the full-screen notice | on | unchanged by default (only while shown); off with the setting |
| Wide soft shadows | page card 24 px, palette 60 px, Glance 80 px, space card 80 px, popups 40 px | on | unchanged by default (WebRender caches a box shadow once drawn: it costs on resize, not on a move); short ones with the setting (`perf.css`) |
| Transitions on layout properties | compact mode in and out (`margin`, compact.css), the space dots (`width`) | kept | kept: one motion per Ctrl+B, the page card changes size anyway; listed below |
| Endless animations | tab spinner (`transform`, on the compositor), the gust under the address field (`background-position`, a 2 px strip) | only while the selected tab loads | kept |

The setting: Settings > Appearance > Performance > "Reduce transparency
effects", `hune.ui.reduceTransparency` (`sidebar.js`): "auto" (default), "on"
or "off". `hune-theme/transparency.ts` puts `hune-reduce-transparency` on the
window's root (`perf.css` reacts to it, loaded last) and turns
`widget.windows.mica` off while it applies; it turns Mica back on only if it
was the one that turned it off (`hune.ui.reduceTransparency.micaOff`), so a
hand-made `about:config` change stays. "auto" reduces when Windows'
"Transparency effects" switch is off: Gecko's `prefers-reduced-transparency`
media query (it is evaluated in this runtime's chrome although
`layout.css.prefers-reduced-transparency.enabled` is false, checked headless)
or, read when each window opens, the registry value
`HKCU\…\Themes\Personalize\EnableTransparency` = 0. Not used for "auto": the
battery (no chrome API without a pref that also exposes it to pages) and the
kind of GPU (hybrid laptops report either one; Windows 11's own apps use Mica
on integrated GPUs). Whether Windows drops Mica at once or at the next start
depends on the runtime; the CSS side is immediate. QA `reduce-transparency`
checks the root mark, Mica off and back, the shorter page card shadow and
`widget.windows.mica.popups` 0 (headless); the visual shots and the QA `mica`
check pin the setting to "off" so the runner's own transparency switch cannot
change them. `perf.css` checked headless on RC4: with the mark, the page card's
shadow is `0 2px 6px -3px` instead of `0 6px 24px -8px` and the Ctrl+T filter
is `none`.

### Pages: the cookie banner sheet

`cookies.css` is a user sheet on every http(s) page (on by default; added by
`HuneConsentChild.sys.mjs` since 1.0.6, parsed once per process). It
unlocked scrolling with `html:has(…)` over ten selectors, one an attribute
test (`[id^="sp_message_container_"]`). Gecko re-checks an `html:has()` when an
element that could match is added, and an attribute test on `id` can match any
element with an id. The attribute test is gone (Sourcepoint is caught by the
`sp-message-open` class it sets, on `html` or `body`); the nine id and class
tests stay.

Measured headless on RC4, same session, the three sheets alternated four
times (scratch script, not committed): a page inserting 4000 elements in 40
batches with a style flush after each, median of 5 rounds per load.

| Sheet | 4000 elements with ids | 4000 elements without ids |
| --- | --- | --- |
| RC4's `cookies.css` | 38 ms (31 to 40) | 29 ms |
| this branch's | 35 ms (31 to 39) | 32 ms |
| no sheet | 30 ms (28 to 35) | 28 ms |

The sheet's cost is small and the change sits inside the noise of this test:
kept because it cannot be slower, not claimed as a gain.

### Polling and listeners (bug review)

- Floorp's space toolbar button (`workspaces/toolbar/toolbar-element.tsx`)
  polled the window every 500 ms for its own node, forever. Hune takes that
  button out of the top bar, so the poll never found it: two wake-ups a second
  per window for nothing (they keep the CPU from its deepest idle states,
  which costs on battery). Now it looks for 10 s, then only when
  CustomizableUI puts the button in the window. Not measured (headless gives
  no power figures).
- Checked and fine: every `setInterval` of Hune's and Floorp's kept features
  is cleared when its window closes or is bounded (`hune-theme` day relabel
  every 10 min, the main menu's memory figure only while the menu is open,
  Glance's title only while a Glance is open, tab sleeping every 30 s, idle
  memory reclaim); the observers of `context-menu/runtime.ts` and
  `split-view/patches/session-restore.ts` are removed in a loop; the
  workspaces sync listener on `TabAttrModified` only works while sync is on,
  debounced (750 ms).

### Start and network: nothing changed, why

- Start: Hune's start work was profiled on 2026-12-04 and 2026-12-05 (above);
  what is left is kept for a feature. The two additions here (one registry
  read, one media query per window) are well under a millisecond.
- Network: DNS prefetch, `<link rel=preconnect>` and speculative connections
  stay off (`network.http.speculative-parallel-limit` 0 also stops a page's
  own preconnect hints). A page's own hints back on would save one round trip
  per new host on many sites, but `hune.js` keeps them off for privacy, and
  that choice is Thomas's, not a speed pass's.
- `dom.ipc.processCount`, Fission, WebRender, `layout.frame_rate`, vsync: left
  to Gecko (first pass); nothing experimental turned on.

### Left to do (found, not changed)

- The gust under the address field animates `background-position` (painted
  on the main thread at each frame while the selected tab loads) and is
  switched by `:root:has(#tabbrowser-tabs .tabbrowser-tab[selected][busy])`,
  which Gecko re-checks from the root at each `busy` or `selected` change of
  any tab. A root attribute set by a feature, and a `transform` on a clipped
  strip, would make both cheap.
- Compact mode in and out animates `margin` (a layout and a page resize at
  each frame for 240 ms): a `transform` slide would resize the page card once,
  at the end.
- Ten `:root:has(#tabbrowser-tabs[orient="vertical"]:not([expanded]))` rules
  in sidebar.css: an attribute on the root, set with the sidebar's state,
  would avoid the root `:has()`.
- To measure on Thomas's PC, as the first pass said: with the setting on and
  off, drag the window and hover the tab list with "Paint flashing" in the
  browser toolbox; and `about:support` > Graphics > "Compositing" (WebRender,
  or "Software").

### What Thomas tests by hand

1. Settings > Appearance > Performance: "Reduce transparency effects" on.
   Drag the window and hover the tab list: smoother than before? Restart once
   and compare again (in case Mica only goes at the next start).
2. "Off", then "Automatic": with Windows' "Transparency effects" switched off
   (Settings > Personalization > Colors), "Automatic" looks like "On" after a
   restart.
3. A themed space with transparency: "On" shows a solid frame in the space's
   colour; "Off" gives the see-through frame back.
4. Menus and panels (main menu, right click, address bar results): the same
   look as before (they are opaque), opened without delay.
5. Ctrl+T and Alt+click (Glance): the page behind is blurred at once (no
   180 ms blur-in); with the setting on, a veil instead of a blur.

## Page speed pass of RC6 (2026-12-08, `docs/prd-rc6.md` G2)

Rule of the pass: no pref changed without the code that reads it, read in
the runtime Hune ships (Firefox 161, the CI portable zip of 2026-12-07
unpacked: `omni.ja`, `browser/omni.ja`, `xul.dll`), and a way to check it.
Nothing was run here (Thomas was using the PC): no figure below is measured.

### What the autotest cannot see

The compare phase (`hune/autotest-bench.ts`), QA `budget` and `measure.ts`
run under Marionette, which writes its recommended prefs over Hune's
(`chrome/remote/content/shared/RecommendedPreferences.sys.mjs`). Some of them
switch off start work a real profile does: `browser.backup.enabled`,
`browser.newtabpage.activity-stream.testing.shouldInitializeFeeds`,
`browser.pagethumbnails.capturing_disabled`, `services.settings.server` (a
dummy Remote Settings server), `browser.translations.enable`. So the bench
reports less start work than a user's Hune does, and cannot show a gain on
those. `hune/prefcheck.ts` now reads, for the prefs Marionette replaced, the
value it replaced (the shipped one), so these are checked again instead of
being listed as known exceptions.

### Changed

| Pref | Before | Now | Mechanism | How it is checked |
| --- | --- | --- | --- | --- |
| `browser.search.serpEventTelemetryCategorization.enabled` | `true` (runtime's `firefox.js`) | `false` | Read by `SERPCategorization.sys.mjs` and `SearchSERPTelemetryChild.sys.mjs`. On: at idle after start it opens `domain_to_categories.sqlite` in the profile and registers the `search-categorization` Remote Settings collection (synced with the others every 24 h, its attachments downloaded when the region matches); then on every search results page of a known engine the content process extracts every link's domain from the document and the parent categorises them, only to fill the `serp-categorization` Glean ping, never uploaded in Hune (upload is off). Off: none of it. | QA `budget` (`SKIPPED_WORK`): the categoriser reports disabled and the store file does not exist after the start's idle tasks. `hune/speed_prefs_test.ts`. Speed on a search page: `autotest-bench.ts --variant` (below) on a page of search results; the bench's own pages are not one, so its table is not expected to move. |

Not undone for an existing profile: a store written by an earlier build stays
in the profile (Firefox deletes it only when the pref changes while running).

### Measuring a pref before it ships

`deno run -A hune/autotest-bench.ts --bin <Hune> --out <dir> --variant
<prefs.json>`: the compare phase with, instead of Zen or Firefox, the same
Hune with these prefs as user values, rounds alternated (startMs, idleMB,
loadMs, tenTabsMB, scrollFps). To measure this pass's change backwards, the
file holds `{"browser.search.serpEventTelemetryCategorization.enabled": true}`.
Remember the Marionette limit above.

### Tried and rejected

| Candidate | Why not |
| --- | --- |
| `browser.places.interactions.enabled` = `false` (an actor in every top-level page, view time, key presses and scrolling written to `moz_places_metadata` every few seconds) | Firefox 161's frecency reads that table: `xul.dll` holds the SQL `interactions AS (SELECT place_id … FROM moz_places_metadata WHERE … total_view_time >= :viewTimeSeconds …)` and the prefs `places.frecency.pages.interactions.*`, and a trigger on the table asks for the page's frecency again. Off would change the order of address bar results and of the new tab's frequent sites (`pages/newtab.js` reads frecency). |
| `browser.backup.enabled` = `false` | `BackupService` starts at idle (`BrowserGlue`, "BackupService initialization"), registers an idle observer and a Places observer, and after 5 min idle measures the size of every profile part for telemetry that is not uploaded. Off also removes Firefox's Backup section of `about:preferences`, a user feature: Thomas's choice, not a speed pass's. Marionette already sets it off, so the bench cannot show it either way. |
| Firefox's new tab feeds at the first window (`AboutNewTab.init`) | Hune's new tab reads `NewTabUtils` itself (`pages/newtab.js`), yet Activity Stream's feeds still start. The only switch is a testing pref (`…testing.shouldInitializeFeeds`); to profile on a real profile (Gecko profiler at start) before deciding. |
| `SearchSERPTelemetry` actor on every https page | No pref: it is registered unconditionally (`BrowserGlue`); only a patch of the runtime's files could remove it. Its cost on pages that are not search results was not measured. |
| Prefetch, DNS prefetch, predictor, speculative connections (`network.*`, `browser.*.speculativeConnect.enabled`) | Off for privacy (`hune.js`); the speed passes of RC5 left them to Thomas. Unchanged, and pinned by `speed_prefs_test.ts`. |
| `dom.ipc.processCount`, Fission | Unchanged (RC5 pass): Fission is a security boundary; the web processes follow the sites. |
| `browser.sessionhistory.max_total_viewers` (`-1`: Gecko keeps up to 8 pages in the back-forward cache, by RAM) | Lower saves memory and makes Back reload the page: a trade-off to measure with `--variant` on real sites first. |
| `browser.cache.memory.capacity`, `browser.cache.disk.capacity` | Sized by Gecko from the RAM and the disk; no evidence that another value is faster. |
| JIT and GC (`javascript.options.*`) | Gecko's tuned defaults; turning a JIT tier off is a security hardening that costs much speed, the opposite of this pass. |
| Image decoding (`image.mem.*`), font and style caches | Static prefs with tuned defaults; no mechanism found that a value improves. |
| Tab unloading thresholds | Already Hune's (G7 table above). |
| `captchadetection.actor.enabled` | Telemetry only, but its actor matches only captcha frames: nothing to gain on other pages. |
| DevTools at start | `devtools-startup` registers a command-line handler and the keys; the tools load when opened. |

## Idle and start pass (v1) (2026-12-08, issue #70, branch `perf-v1`)

Goal for v1: less idle processor time and a shorter start, without touching
features, privacy or security. The browser bench of 2026-12-08
(`bench-browsers.ts`, i7-10700K, 5 rounds) gave Hune 8.1 % of one core at
idle (Chrome and Edge 0.7 %, Firefox 12.3 %, Zen 9.5 %) and 1853 ms from
launch to the first page loaded (Chrome 411, Edge 480, Firefox 2201).

Method: the code read first (every timer, observer, poll, animation and
startup import of Hune's layer and of the Floorp features Hune ships), then
three short probes, one headless Hune at a time, below normal priority,
while Thomas was on a call: CI portable build of `gecko` 5622448 (run
48084667973), the bench's prefs and a local start page. Not quiet-PC
figures: one run each, other test runs were using the CPU too.

### What the probes found

| Probe | What | Result |
| --- | --- | --- |
| 1 | `hune/idle-probe.ts` method, fresh profile: CPU of every process and thread (`ChromeUtils.requestProcInfo`) 15 to 45 s and 45 to 75 s after the start page loaded, the bench's window and the next | 15-45 s: **7.8 %** of one core (the bench's 8.1 %, without drawing anything: not the GPU process nor the compositor). 99 % in the parent process: main thread 567 ms, a DOM Worker 354 ms, IPDL Background 163 ms, BackgroundThreadPool 152 ms, network cache and sockets about 110 ms. 45-75 s: 3.6 %, main thread 653 ms. Start to first page 1726 ms |
| 2 | Same, Gecko profiler from process start (`MOZ_PROFILER_STARTUP`, JS and native stacks, CPU per sample), profile cut by time | 15-45 s is Gecko's first start of a profile: Remote Settings fills its store from the packaged copies and checks their signatures (the worker is `RemoteSettings.worker.mjs`, canonical JSON for the signature), IndexedDB writes, `RemoteSecuritySettings` (intermediate certificates, CRLite), the add-on blocklist filter, `UpdateTimerManager`; all of it in a burst 25 to 35 s after the page. Hune's and Floorp's code: nothing measurable in that window. 45-75 s: one burst about 60 s after launch, 0.5 s of DirectWrite (`dwrite.dll`) on the main thread from a Gecko C++ task (no JS, no label; the runtime has no symbols to name it), then Hune's icon pass timer (below) |
| 3 | `hune/idle-probe.ts --warm 75`: the same profile started once for 75 s, quit, started again (what a user's start is) | 15-45 s: **0.2 %** of one core (55 ms in 30 s). 45-75 s: 2.4 %, the same burst at about 60 s. Start to first page **878 ms** |

Reading:

- The bench measures the **first start of a new profile**, for every
  browser. Gecko does one-time work there (Remote Settings stores, add-on
  database, `XPIProvider.checkForChanges` 91 ms of the profiled start),
  which is why Firefox and Zen are as high as Hune. On a profile already
  started once, Hune's idle is 0.2 % in the same window and its start
  878 ms (headless): 40 times less idle work, half the start.
- What stays at every start is the burst at about 60 s (0.5 s of
  DirectWrite, Gecko's), outside the bench's window. To find what starts it
  (first suspect: the font loader of `gfx.font_loader.delay`), run probe 3
  with `--gecko-profile` and that pref changed (a later burst names it).
- Hune's own layer is quiet at idle: no endless animation, no poll that
  runs for nothing. What it does at start is 15 % of the main thread's
  time before the first page (profiled run: 231 of 1477 ms), listed below.

### Ranked list

Expected saving: in the bench (fresh profile, 15-45 s window, start to
first page) and for a user (warm profile, a day of use). Gecko's own work
is listed for the reader, not as something to change.

| # | Source | Where | Mechanism | Expected saving | Risk | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Remote Settings stores and signatures, IndexedDB, intermediates, CRLite, blocklist | Gecko (`services-settings`, `RemoteSecuritySettings`, `Blocklist`) | One-time fill of a new profile, then a poll a day | Most of the bench's 7.8 %; nothing on a warm profile | Security: certificate revocation, intermediates, add-on blocklist | **Kept.** Measure warm (below) |
| 2 | Burst at about 60 s, 0.5 s of DirectWrite on the main thread | Gecko C++ task, every start | Not identified (no symbols) | 0.5 s of CPU once per start, outside the bench's window | Unknown until named | To identify (probe 3 with `--gecko-profile`) |
| 3 | Floorp's space Sync (`WorkspacesSyncController`) | `workspaces/index.ts:106`, `workspacesSync.ts:264` (`initialize` after `promiseAllWindowsRestored`), `FloorpWorkspacesSync.sys.mts:50` (imports Firefox Sync's engines) | Builds a Sync engine and captures the spaces' tabs, though Firefox accounts are off by policy; a capture 750 ms after every tab event (`workspacesSync.ts:630`) | 84 ms of the profiled start (about half of it real), right when the first page loads; the captures while browsing | **High**: `canOpenWorkspaceTab` (`workspacesService.ts:283`) refuses tabs in a space until the controller is active, so removing or deferring it breaks opening tabs | Not changed. Needs `canOpenWorkspaceTab` to accept no controller, and a QA run of spaces |
| 4 | Feature modules started one after another after `SessionStore.promiseInitialized` | `bridge/loader-features/loader/index.ts:127-160` | Every kept feature's `init` on the main thread while the first page loads | Part of the 231 ms (profiled); hune-theme 21 ms, loader 18 ms, i18next 10 ms | Medium: a feature started late misses early events (keys, menus, restored splits) | Not changed. Candidate: start the features no first paint needs (palette, glance, copy, zoom, launcher, media) at idle, one by one, with the QA run |
| 5 | Floorp's web app handler and restart | `NoranekoStartup.sys.mts:621`, `:695` | Imports `SsbCommandLineHandler` (and its runtime) before the first window; no web app can be made in Hune | 6 ms profiled | Low | Not changed (Floorp file; to decide with #3) |
| 6 | Hune pages' existence check | `NoranekoStartup.sys.mts:471`, `:523` | `fetch()` of each `chrome://hune-pages` page at every start to register `about:` pages | 4 ms profiled | Low, but `hune-test` is packaged only with `--test-page` | Not changed |
| 7 | Tab sleep pass reading every process's memory | `tab-auto-unload/index.ts:646`, `:714` | Every 30 s (one window does it), `ChromeUtils.requestProcInfo` walks all processes and threads, even with one tab | One process walk per 30 s; inside the bench's window, one | None (skips only passes that cannot sleep a tab) | **Changed** (below) |
| 8 | Memory page's 1 s and 5 s timers, settings' 2 s update poll | `hune/chrome/pages/memory.js:375`, `settings.js:2106` | Ran while the page sat in a background tab (the settings poll from the page's load, whatever section was shown) | 1 wake a second per hidden memory page, 1 per 2 s per hidden settings page | None | **Changed** (below) |
| 9 | Idle memory reclaim poll | `idle-memory-reclaim/index.ts:487` | 60 s timer per window, also while the user is active (it only acts after 5 min idle) | 1 wake a minute per window | Low; Floorp file not in `TOUCHED.md` | Not changed: only worth it with #4 |
| 10 | Hune's icon pass timer | `hune-theme/index.ts:492` | 60 s after each window opens: imports `HuneFavicons.sys.mjs` (and `HuneImportCore`, `HuneIconFinder`), which runs once a day at most | A few ms per window | Its import registers the history-clearing observer (`HuneFavicons.sys.mjs:144`) that deletes the retry file: importing it only when due would leave origins behind after "clear history" | Not changed (privacy) |
| 11 | Sidebar tools wait | `hune-theme/layout.ts:108` | Looks for `<sidebar-main>`'s tools every 250 ms, at most 10 s, per window | Bounded, a few ms | Low | Not changed |
| 12 | Day relabel | `hune-theme/index.ts:488` | 10 min interval per window | Negligible | | Kept |
| — | Checked and quiet at idle | `misc.css:520`, `:555` (spinner and gust: only while the selected tab loads); `appmenu.ts:270` (memory figure: only while the menu is open); `hune-glance/index.ts:277` (only while a Glance is open); `workspaces-panels.tsx:247` (web panels, out of the bundle); `designs/browser.css:149` (Floorp OS tabs only); `workspaces/toolbar/toolbar-element.tsx` (bounded since RC5 pass 2) | | | | |

### Changed

| Change | Files | Proven by | Effect, and how to see it |
| --- | --- | --- | --- |
| The 30 s tab sleep pass returns before reading memory when no tab of any window could sleep: not the one in front, not kept awake, loaded, unused for at least the sleep delay. A superset of what Firefox's `TabUnloader` lets the pass discard, so no tab stays awake that would have slept | `tab-auto-unload/types.ts` (`hasSleepCandidate`), `index.ts` (`checkMemory`, `allWindowTabs`) | `hune/idle_test.ts` (the rule, and the candidate check before the memory read) | One `requestProcInfo` (every process and thread walked) less per 30 s while nothing can sleep: one tab, or tabs used in the last minute. Too small for the bench; `hune/idle-probe.ts --warm 75 --windows 60-360` on one tab, before and after: parent `Timer` and `MainThread` time over 5 min |
| The memory page's timers and the settings page's update poll run only while the page is shown; shown again, the page redraws at once | `hune/chrome/pages/memory.js`, `settings.js` (`renderUpdates`) | `hune/idle_test.ts` (source checks: every interval starts behind the visibility test) | No wake-up from a hidden memory or settings tab. Check by hand: open `hune://memory` and Settings, switch to another tab, `about:processes` shows no CPU for the parent's main thread from them |
| `hune/idle-probe.ts` | new | `hune/idle_test.ts` (windows, CPU between two snapshots); run once against the CI build (probe 3 above) | The tool for this section: per process and per thread, fresh or warm profile, Gecko profile optional |

No pref changed, no feature removed, no Floorp file touched beyond the two
`tab-auto-unload` files `TOUCHED.md` already lists.

### Measuring it (when the PC is free)

1. **Warm profile first**, Hune alone, headless, low priority (2 to 3 min):
   `cmd /c start /belownormal /b /wait deno run -A hune/idle-probe.ts --bin <Hune> --warm 75 --out <dir>\warm.json`.
   Expected for the CI build of `gecko`: 15-45 s under 0.5 % of one core,
   a burst at about 60 s, start to first page under 1 s. Then the build of
   this branch: the same within noise (the changes save wake-ups, not
   seconds).
2. **The bench as it is** (fresh profiles): `deno run -A hune/bench-browsers.ts --hune <Hune> --yes`.
   Expected: unchanged by this branch (one memory walk less inside the
   30 s window at most). It measures first starts; to compare browsers
   the way people use them, the bench needs a warm round: start each
   browser once on the profile for 90 s, quit, then measure (a change to
   `bench-browsers.ts`, on the `bench-browsers` branch).
3. **The 60 s burst**: `idle-probe.ts --warm 75 --windows 45-75,105-135`
   twice, the second time with `--prefs '{"gfx.font_loader.delay":120000}'`:
   if the burst moves from the first window to the second, it is the font
   loader, and its cost depends on the fonts installed (Thomas's PC vs the
   runner). Not a pref to change before that is known.
4. **Start, Hune's part**: `idle-probe.ts --warm 75 --gecko-profile <file>`,
   open the profile at profiler.firefox.com, select the range from first
   paint to the page load, filter `noraneko`: workspaces Sync (#3) and the
   feature inits (#4) are the two items worth a change after v1.

## Long uptime (2026-12-22, issues #203 and #270)

Question (Thomas, 2026-12-22): Hune seems to lose speed when it has been
open for a long time. Does anything grow or slow down with uptime, and is it
Hune's layer or the engine?

### Method

`hune/perf-endurance.ts`: an accelerated day of use on a throwaway profile,
headless, local pages only (served by the script on `127.0.0.1` and
`localhost`, so two sites and their processes). One cycle: three tabs opened
in the background, four navigations and one Back in the selected tab, up to
five tab switches, two background tabs put to sleep (`discardBrowser`) and
one woken, the oldest tabs closed past 10 per space (awake ones first, so
sleeping tabs pile up), and on Hune a space switch every third cycle. About
40 cycles a minute: an hour of the bench is about 7 000 tabs opened and
closed and 9 000 navigations. Every 3 minutes, after a 10 s idle pause on a
calm page: memory per process as is and after a full GC and memory
minimisation ("floor"), threads, Windows handles, CPU over the pause, ghost
windows, nodes of the browser window, the parent's memory by reporter (the
browser window's in detail), the median latencies of the cycles since the
last sample (tab switch to `TabSwitchDone`, wake to the page loaded,
navigation to the page loaded) and one Ctrl+T and one new tab. At the end,
the same moves just before and just after a memory minimisation (what
Hune's idle reclaim does after 5 minutes away). CSV, JSON and a table per
run; a metric "grows" when the median of the last third of the samples
passes the first third's by both of its bounds (`GROWTH`).

Run on a quiet GitHub Windows runner: Actions, "Browser bench", `endurance`
(`minutes`, `endurance_args`, several runs in one job separated by `;`),
with Firefox of Hune's own runtime (162.0.1) as the same-engine reference.
`--prefs hune/prefs/hune.js` runs Firefox with Hune's settings (what is
left is Hune's layer), `--prefs '{...}'` a group of them, `--only`,
`--spaces off`. Machine load is written next to every run.

### Results (runner, Hune 1.0.3 against Firefox 162.0.1)

Run 51120321580, 45 minutes each, machine load 0 to 6 % before and after
each. Start: first sample after the 3-minute warm-up; end: last sample;
medians of the first and last thirds in the trend.

| Metric | Hune start | Hune end | Hune per hour | Firefox start | Firefox end | Firefox per hour |
| --- | --- | --- | --- | --- | --- | --- |
| Memory floor, all processes (MB) | 547 | 571 | +45 | 491 | 504 | +26 |
| Memory floor, parent (MB) | 397 | 420 | +45 | 358 | 370 | +24 |
| Browser window's own memory (MB) | 15.4 | 27.9 | +17 | 9.3 | 9.3 | 0 |
| Ghost windows | 0 | 0 | 0 | 0 | 0 | 0 |
| Browser window nodes | 2495 | 2495 | 0 | 2023 | 2023 | 0 |
| Threads, all processes | 209 | 205 | flat | 234 | 229 | flat |
| Windows handles | 3128 | 3124 | flat | 2893 | 2889 | flat |
| CPU over the idle pause (% of a core) | 2.8 | 2.4 | flat | 2.1 | 1.8 | flat |
| Tab switch (ms) | 19.2 | 21.1 | flat | 24.0 | 22.6 | flat |
| Sleeping tab wake (ms) | 143 | 144 | flat | 50 | 50 | flat |
| Navigation (ms) | 105 | 106 | flat | 42 | 42 | flat |
| Ctrl+T (ms) | 8.9 | 8.9 | flat | 10.8 | 10.8 | flat |
| New tab (ms) | 71 | 69 | flat | 80 | 78 | flat |

Cycles: Hune 1 661, Firefox 2 677 (its navigations and wakes are faster,
below). Processes: 9 and 10. Both memory floors also gain from
`storage/sqlite` (history written by the navigations: +6 MB Hune, +8 MB
Firefox): expected, and bounded by Places' expiration.

A 60-minute Hune run (51150157905, load 1 to 2 %) gives the same: nothing
slows down, the parent's floor gains 30 MB an hour, and the browser window
grows 15.5 to 27.6 MB, linearly with the cycles (`dom/orphan-nodes` 1.2 to
10.6 MB: nodes no longer in the document but still alive; about 4.6 KB per
cycle; JS `XULElement`, `HTMLElement` and `Array` objects of the window grow
with them). Hune with one space (51165130398, 15 min): the same growth,
slower (+1.5 MB in 12 minutes). Firefox 162 with all of Hune's prefs (same
run): the window stays flat (9.7 to 9.8 MB), so that growth is Hune's layer
(its features or Floorp's), not its settings.

On Thomas's PC (Hune 1.0.3, 30 minutes, 663 cycles, load 53 to 74 %: no
latency figure from it), the counts agree: no ghost window, nodes, threads
and handles flat, floor +6 MB (history).

### What the code reading found

- Every listener, observer and timer of Hune's long-lived features
  (`browser-features/chrome/common/hune-*`, `chrome/modules/`) is added
  once per window and removed in its cleanup; the only listeners added
  repeatedly are on elements they create, or `{ once: true }`. Maps keyed
  by tabs or browsers are `WeakMap`s and `WeakSet`s (`hune-pages`,
  `hune-zoom`, `hune-tabs`, Floorp's `workspacesSync.ts`). Periodic work:
  the 10-minute day relabel and the 60 s idle reclaim poll; the app menu's
  2 s memory figure and Glance's 0.5 s title only while they are open.
- Floorp's spaces Sync (`FloorpWorkspacesSync.sys.mts`) keeps every closed
  tab of a synced space (marked deleted, with its address and title) until
  an upload to Firefox Sync succeeds, which never happens in Hune (accounts
  off by policy), and serialises the whole state on every capture and every
  close. It only applies to spaces opted into Sync: measured, the state file
  (`hune-workspaces-sync-v2.json`) is never written and one capture takes
  0.4 ms, flat over the hour. Nothing to fix while Sync stays off; to fix
  before Sync is ever offered (the closed tabs' addresses would also stay on
  disk after history is cleared).

### Verdict

1. **Stable.** Over an accelerated hour (about 7 000 tabs opened and
   closed), nothing in Hune slows down: tab switch, wake, navigation, Ctrl+T
   and new tab are flat, as are threads, handles, ghost windows and idle
   CPU, as in Firefox on the same engine.
2. **One slow growth, Hune's, fixed:** the browser window kept about 1.7 KB
   per tab closed (detached nodes), 12 MB in the hour of the bench, under
   1 MB a day in real use. Cause, found by turning parts off in halves
   (docs/perf/uptime.md, "The closed-tab leak"): a tab closed while a
   transition of its parts runs (its background after a switch, its close
   button: sidebar.css with the colours of rame.css) stays alive once
   it leaves the window, held from native code (no JavaScript path in a heap
   snapshot). Fix: hune-theme/closing-tabs.ts takes the transitions off a
   closing tab's parts and drops what runs; the tab's own closing motion is
   kept and nothing visible changes. Closed tabs still alive after GC, Hune
   1.0.3 with the same handler added at run time: selected then closed 40
   of 40 before, 0 after; woken then closed 36 of 40 before, 0 after.
3. **What does cost, from the start and not with uptime:** a sleeping tab
   wakes in 143 ms against 50 for Firefox, and a navigation takes 105 ms
   against 42, on the same pages and engine. Firefox with all of Hune's
   prefs gives 130 and 105 (51165130398): the settings, not the layer. By
   group (51173456032, 6 minutes each, Firefox 162): privacy and tracking
   (14 prefs), HTTPS-only (2), network (13): no change; **process prelaunch
   (`dom.ipc.processPrelaunch.fission.number` 1, Firefox 3)**: wake 52 to
   95 ms, navigation 44 to 74 ms, about 20 % fewer cycles in the same time,
   and 2 content processes and about 60 MB less (total as is 636 to 574
   MB; floors equal). The rest of the gap is in the other prefs (not split
   yet). This is the "smart cache" worth having: spare processes ready for
   the next site or the next wake. **Changed** (Thomas, 2026-12-22): three
   spares, as in Firefox (hune/prefs/hune.js).
4. **Idle reclaim** (`hune.memory.idleReclaim`, a memory minimisation after
   5 minutes away): the moves just after a minimisation are not slower in a
   way that repeats (navigation 46 to 70, 86 to 50, 110 to 93 ms over three
   runs; Firefox the same order): nothing to change.

5. **After** (run 51197394664, the build of this branch, 20 minutes,
   against Floorp 12.21.5 and Firefox 162.0.1 on the same runner): the
   browser window stays at 15.0 MB (detached nodes flat at 0.65 MB over 869
   cycles); wake 91 ms and navigation 64 ms, about 40 % faster than 1.0.3
   (143 to 151 and 105 to 110). Floorp: 68 and 51; Firefox: 52 and 43. With
   three spares Hune's prefs cost nothing measurable (Firefox with all of
   them: 74 and 57, run 51186361700): what is left is the layer, Hune's on
   top of Floorp's. Every figure, with versions, runners and run ids:
   `docs/perf/uptime.md`.

6. **What is left against Floorp, and the start** (runs 51209669540,
   51216010770, 51222749456, 51253855834): Floorp's features cost nothing
   measurable per wake or navigation; Hune's cost about 17 ms per wake and
   8 per navigation, mostly `hune-theme`, and buy back 10 ms per tab switch
   and 8 per Ctrl+T. At a later launch Hune with no feature starts within
   about 100 ms of Firefox (1107 against 984 ms); any set of features adds
   about 330 ms, Hune's or Floorp's alike: the loader and what every feature
   shares. Next: a Gecko profile of a later launch to name it.

Not covered: real sites (ads, video, heavy scripts), days of uptime, a
visible window (#184: the stutter needs a window, not headless), GPU
memory. The 8 to 24 hour run on Thomas's PC stays to do (#203), with the
same tool: `deno run -A hune/perf-endurance.ts --hune <Hune> --minutes 480
--every 15`.

## Random use (2026-12-26, issues #426 and #374)

The deep sweep ends its random bursts with more memory than it began with
(314 to 551 MB in one run, back to one tab). Does Hune keep something, or the
engine?

**Method.** `hune/perf-random.ts`: the sweep's own actions
(`qa-monkey.ts`: tabs, folders, private windows, sleep, zoom, split view,
theme, clicks...) from the same seed on Hune and on Firefox 162.0.1, the
engine of its runtime. A new profile each pass, headless, local pages, the
browsers taking turns going first. Memory with every tab the run can close
closed, idle, after about:memory's "Minimize memory usage", two minutes after the last
action. What Firefox does not have (spaces, compact mode) does nothing there;
its own pages stand for Hune's. The two do not end alike: Hune keeps a
sleeping tab for each folder and space left behind, so it ends with 31 to 38
tabs after 1700 actions and 113 or 114 after 5100 (one in the last line of the
table), Firefox with one. GitHub Windows runner: Actions, "Browser
bench", `random` (`hune_run`, `rounds`, `endurance_args`).

**Results.** Hune at 03c1eebc, MB, all processes. The first line is the median
of three passes (lowest to highest), the others one pass each:

| Actions | Hune: start, end | Gained | Firefox: start, end | Gained | Run |
| --- | --- | --- | --- | --- | --- |
| 1700 | 302, 521 | 218 (195 to 220) | 346, 567 | 221 (207 to 223) | [51871638070](https://github.com/hune-browser/hune/actions/runs/51871638070) |
| 5100 | 304, 742 | 438 | 357, 660 | 303 | [51878243053](https://github.com/hune-browser/hune/actions/runs/51878243053) |
| 5100, no new space, no random click | 302, 682 | 380 | 358, 591 | 233 | [51883899162](https://github.com/hune-browser/hune/actions/runs/51883899162) |
| 5100, no new folder either | 303, 568 | 265 | 355, 589 | 234 | [51889615416](https://github.com/hune-browser/hune/actions/runs/51889615416) |

- **At the sweep's length, Firefox gains about as much**: 221 MB against 218.
  The totals are close, not what makes them up: Hune's main process grows more,
  with 31 to 38 tabs against one. No ghost window on either side.
- **Three times longer, Hune gains more, and much of it goes with the
  folders.** A folder stays until it is deleted, with a sleeping new tab when
  its last tab closes; the third run ended with 113 tabs, nearly all of them
  such tabs. Without folders the gain falls from 380 to 265 MB: roughly 1 MB
  each, an estimate from two single passes. Hune still gained 31 MB more than
  Firefox there, in one pass, not explained further.
- **One leak, fixed.** Firefox's site panel reads the list of known data
  breaches in every window and listens to its updates for good: each window
  closed left its copy, about 200 KB. Hune's package now makes the windows
  share one (`apply.ts`); the check `closed-windows` counts the listeners. In
  the last run, with 77 private windows, the memory of the shared modules grew
  by 13 MB in Hune, probably these copies for the most part. Firefox ended at
  about the same size (28 against 27 MB) from a higher start, so it may well
  hold them too. The random run was not repeated with the fix.

Not covered: real sites, a visible window, days of use ("Long uptime" above).
