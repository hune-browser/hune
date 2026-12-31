# Handoff: Hune on Gecko

State of the `gecko` branch for whoever picks it up next. Plan:
`docs/plans/gecko.md`. History and decisions: `JOURNAL.md`. One line per
milestone: `PROGRESS.md`. Windows checks for Thomas: `TESTER.md`.


## Where it stands (2026-12-25, 1.0.5 released)

- **1.0.5** is published, offered to 25 % of installs at first (`release-rollout.yml` widens it); the installer on the site is 1.0.5 for everyone. Next patch: milestone `v1.0.6`.
- New: Hune's own ad and tracker blocker (`docs/blocker.md`). It lets the ads in YouTube videos through: #439 handles them, for 1.0.6; uBlock Origin stays ticked in the welcome tour meanwhile.
- Known after release: #426 (small faults of the interface), #448 (a release rehearsal cannot sign).

## Where it stands (2026-12-23, 1.0.4 released)

- **1.0.4** is published (rollout 100 %) and `main` holds all of it. Next patch: milestone `v1.0.5`; the memory and speed work is #374 (1.1).
- Known after release: #367 (the release's `verify` job is skipped on a patch release: run `hune/release-verify.ts` by hand), #153 (an update from inside Hune does not write the file icons).

## Where it stands (2026-12-22, Floorp v12.21.6 for 1.0.4, #173)

- **Floorp v12.21.6** on branch `upstream/floorp-12.21.6-104` (pull request, not merged): runtime daily-1240, Firefox 162.0.1 with PGO, the lock byte for byte Floorp's. Same Firefox as 1.0.3: not a security release. Details: `JOURNAL.md`, 2026-12-22.
- **Firefox 162.0.2** (2026-12-21) has no Mozilla advisory: stability fixes only. **No Floorp runtime carries 162.0.2** (newest Floorp-Runtime build daily-1246, not locked by any Floorp release), so Hune stays on 162.0.1 and the 1.0.4 notes announce no security fix. #173 stays open until a Floorp release locks a 162.0.2 runtime.

## Where it stands (2026-12-16 night, Firefox 162.0.1, #173)

- **Security signal**: Firefox 162.0.1 (MFSA 2026-142, 2026-12-15) fixes one bug rated high, CVE-2026-151049, an invalid pointer in layout (generated content, lists, counters), reachable from any web page. Hune 1.0.1 runs Firefox 162.0: affected.
- **Floorp**: no release carries it yet (latest tag v12.21.5). Its `main` pins Floorp-Runtime daily-1237 (Firefox 162.0.1) since 2026-12-16 (pull request 3326, "Prepare Floorp 12.21.6", merged, "no browser publication requested"). daily-1237 was built without PGO (Windows runner disconnects), so it may be slower than daily-1220, and it holds 68 Floorp-Runtime commits beyond the 162.0.1 sync (Floorp's native updater, which Hune turns off, Linux web apps, CI).
- **Branch `upstream/firefox-162.0.1`, draft pull request**: Hune's runtime lock moved to daily-1237 ahead of the Floorp release, the documented path being to wait for it (`docs/upstream.md`, "Check", step 3). Only the lock, Floorp's lock test (both byte for byte Floorp's `main`), the 162.0.1 language packs (with `langpacks.ts` reading a dot release's packs) and the residue baseline (+1 file name, +40 text names, all in the updater Hune turns off) change; Floorp's tree stays v12.21.5. Local Windows package green; no CI run yet. Details: `JOURNAL.md`, 2026-12-16.
- **Thomas decides**: ship 1.0.2 on this runtime now (after a full Windows QA run, the compare memory numbers against 1.0.1 since PGO is off, and his hand test), or wait for Floorp 12.21.6; the upstream watch then opens `upstream: Floorp v12.21.6` and this pull request is closed.
- **Release notes of 1.0.2**, either way (the "Built on Firefox" line is written by `notes.ts` when the runtime changes):
  - with this pull request merged: "Hune 1.0.2 moves Hune to Firefox 162.0.1, which fixes a high-rated security bug in page layout (CVE-2026-151049): https://www.mozilla.org/security/advisories/mfsa2026-142/"
  - without it: "Firefox 162.0.1 not yet in the Floorp runtime: Hune 1.0.2 still runs on Firefox 162.0 and does not carry the fix of MFSA 2026-142 (CVE-2026-151049, rated high). It comes with the next update, once Floorp ships it."

## Linux base and Flatpak (2026-12-14, branch `dev/linux-flatpak` on Erwan's fork, part of #36)

- **What is there**: `hune/linux.ts` makes `Hune-<version>-linux-x86_64.tar.xz` (executable bits, a `hune` link to `hune-bin`) and the Flatpak sources from `hune/linux/` (manifest `app.hunebrowser.Hune.yml` on the freedesktop 25.08 runtime and Firefox's BaseApp, desktop entry, AppStream data, command). Workflow `hune-gecko-linux.yml` (tarball with both smoke tests, then `flatpak-builder`). Everything, with what is proven: `docs/linux.md`.
- **Two Linux faults fixed on the way**: the `hune` launcher copy was overwritten by Hune's resource folder of the same name (`apply.ts`); the window icons went into `browser/omni.ja`, where GTK cannot read them (`omni.ts`, `LINUX_LOOSE`).
- **Seen by hand** (Erwan, Fedora 44, Wayland): the tarball starts; the Flatpak builds with `flatpak-builder`, installs and runs; icon and name, a link from another program, default browser, a download, video with sound.
- **Left of #36**: add the tarball to the release workflow (the issue is done when a Linux package is attached to a release), the macOS decision.
- **Workflow green** (run 53024379271): tarball with both smoke tests, Flatpak built.
- **Not proven**: the workflow's Flatpak was not started, X11, media keys, the file chooser and a camera were not tried, nothing is published (the release workflow does not know the tarball; Flathub needs PNG screenshots). Order in `docs/linux.md`, "Checked, and not".

## Where it stands (2026-12-13 night, pause until Wednesday 2026-12-16)

- **Released**: 1.0.0 and 1.0.1 (Firefox 162), unsigned. The SignPath Foundation declined (too little visibility); Thomas asked them for a threshold. Launch week (Reddit, Hacker News, Discords) moves to about 2026-12-20 (#143).
- **Merged today**: the code map in CI (#146): `qa:affected`, PR comment, health gate with a baseline.
- **Pushed, not merged**: branch `media-v4` (loops and screenshots recorded in the same window: `qa-media.ts`, `qa-video.ts`, `ci/loops.ts`). The site loops and the favicon (SVG only, #147) are live on `site`.
- **Wednesday**: merge `media-v4`; make the two `checks` required so the gate blocks; remove the `.mission/wt-*` worktrees; then issues #121 to #147: #125 first, then #133, #132, Arc import #80, Mac #140, #141 trust section, #144 repo tidy, #145 flake results.

## Where it stands (2026-12-13, 1.0.1 = Firefox 162 prepared)

- **Branch `ff162-main`**: `main` (1.0.0) + Floorp v12.21.5 + Firefox 162.0 runtime (daily-1220), nothing else. Pull request to `main` open, not merged. One fix in Hune's layer: the two-pane split gap (the engine's splitter, `misc.css`). Notes for the tag message: `docs/notes-1.0.1.md`. Details: `JOURNAL.md` 2026-12-13, `docs/upstream.md`.
- **Next**: Thomas hand-tests the installer of the last green CI run, merges, then `deno task release patch --yes`: the runtime changed, so it is a security release (100 %, one approval). Paste the notes into the tag message. Issues #121-#124 wait for the next release.

## Where it stands (2026-12-13, v1.0.0 published)

- **Hune 1.0.0 is out** (unsigned, SmartScreen warns): GitHub release `v1.0.0`, files and the signed update manifest at `dl.hunebrowser.app` (the verify job read them back). `main` is the default branch (`gecko` merged by PR #119; delete `gecko` after a few days on real installs). The first tag run stopped at "Sign the manifest" (the release job did not download the notes artifact): the tag was deleted by Thomas (ruleset off for a minute) and cut again on the fixed commit.
- **How to ship**: `deno task release <patch|minor|x.y.z> --yes` (add `--rollout 100` for a minor or major, the default is 10). Patch releases need no approval once the environment `release` has no required reviewer (done); minor, major and security releases wait on `release-approval`. Details: `docs/releases.md`, "Who approves what".
- **Auto-update**: the card and the delta download are in (`docs/auto-update.md`, check at every launch), proven by CI on a scratch copy. A real 1.0.0 to 1.0.1 update on an install has not been seen yet: do it by hand with 1.0.1.
- **Cloudflare**: builds of non-production branches of the site are off (a red "Workers Builds" check blocked the release guard).
- **Incident**: `.private/NOTES.md` was in clear text on `gecko` from commit 155785a6 (a local `filter.git-crypt.clean=cat`); history rewritten on 2026-12-12 with Thomas's go, the old commits live on only by SHA and in the merged PRs' refs until GitHub purges them. Never commit protected paths from a worktree with the `cat` filters.
- **Open**: SignPath application (Thomas: MFA, contributors; text in `docs/signpath-application.md`), Firefox 162 as 1.0.1, Arc import on the Chromium importer (profile path and the spaces file `StorableSidebar.json` not checked), stable download link `dl.hunebrowser.app/Hune-setup.exe` (branch `dl-latest`), README GIFs and the performance table on the current Firefox (branches `readme-v1c`, `bench-v1`), flaky "Session smoke test" step of the Windows portable workflow on `main`, translations of the update card (10 of 12 languages are machine drafts).

## Where it stands (2026-12-12, v1 stable on RC19, cut prepared on `release-prep`)

- **Thomas declared the v1 stable on RC19** (gecko d62fbcb9, CI run 48982060078 holds the installer until 2026-12-26). Decision: an unsigned `v1.0.0` for friends now, a signed `1.0.1` later (SignPath; the application waited for `dl.hunebrowser.app`, which now exists).
- **Release plumbing**: R2 secrets are set in the environment `release`; `HUNE_SIGNPATH` unset. `release.yml` has the switch `HUNE_R2=off` (GitHub-only release, no R2 steps), tested in `hune/release_workflow_test.ts`.
- **Prepared, not run**: `docs/v1-issue-audit.md` holds the audit of the 78 open issues (what to close, what moves to a new milestone `v1.0.x`), the triage of the 29 remote branches with the delete commands, and the exact cut sequence (pull request `gecko` into `main` through a local merge branch, version 1.0.0, tag, 1.0.1 signed). No `release/1.x` branch for now.
- **Waits for Thomas's go**: the merge, the tag, closing issues, deleting branches, the git-crypt resolution of `.private/NOTES.md`. Firefox 162 (PR #78) goes in after v1.0.0 as 1.0.1.
## Where it stands (2026-12-10 early, v1 candidate RC13, in the making)

- **RC12 was hand-tested by Thomas** (2026-12-09 night, fresh profile): no black window at first launch any more; his findings are `docs/prd-rc13.md` (issue #109). RC12 = gecko c895fb6 (installer in `Downloads\hune-v09\rc12`). It held: the peeking compact sidebar pushes the page (flat, no ring), the space glow follows the first space's colour, the address field is 80 % of the room in a medium window (1080 px cap), the container label next to the address is hidden, a CI session-smoke retry for the discarded browsing context, a QA `reminder` check that counts by Hune's own launch count.
- **RC13 = RC12 + two branches, built by agents, merged by hand into `gecko`**: `rc13-ui` (sidebar, compact, folders, tabs: labels never stay hidden after a toggle, open folder = one look, icons-only folder band, narrow window cap and auto icons-only under 720 px, space slide animation removed, space arrow replaces the mark, close button never covers badges, one ring on compact cards, the Settings pref `hune.compact.sidebarMode` push|float, `docs/design-rules.md`, `hune/qa-rules.ts`, `hune/qa-rc13.ts`) and `rc13-pages` (welcome import step with an Icons row, 12 px field gaps, space editor gradient with the colour board, settings search, history panel with recent pages, zoom below 100 %; `hune/qa-rc13pages.ts`). Firefox 162 (PR #78, `upstream-162`) is NOT in RC13 (Thomas's decision); a second CI build with 162 merged is prepared to test if RC13 is good. `perf-v2` (two built-in add-ons no longer shipped, 1bb87e9) is not merged yet: needs the bench A/B.
- **Performance (#89)**: warm-profile bench (`hune/bench-browsers.ts --warm`) on RC11b: Hune start 1128 ms, 287 MB idle, 337 MB with 10 tabs, 0.1 % idle CPU; against the bare 161 runtime and Mozilla's Firefox 161 (`hune/bench-ab.ts`, branch `perf-v1`): Hune's layer costs nothing, equals Firefox 161 at start with 58 MB less; Chrome is out of reach (Gecko's main process is about 180 MB before any page); the JS micro-benchmark gap is the fingerprinting protection (Math.sin, kept). The compare page leads with these figures (site branch).
- **Site and blog (branch `site`, live since 2026-12-10)**: compare page with normal-use figures first, blog with two posts (Arc closing, how to organise tabs), the intro flash fixed. The site is built by Cloudflare from the `site` branch.
- **Order decided by Thomas**: finish RC13 tonight, he tests in the morning; if good it is the v1: create the signed tag only (SignPath application once the v1 is good, R2 secrets), then branch cleanup (#115), README (#112), landing clips and live demos (#113, #110), site colour audit (#114, P1), then Floorp / Firefox 162 and a new release. Nothing merged into `main`, nothing tagged.

## Where it stands (2026-12-09, v1 candidate RC10, next RC11)

- **Candidate**: gecko df1cdc5 (RC10). Installer in `Downloads\hune-v09` (CI 48170946186). Full QA run 48166314973: 131 checks, 3 reds that were test-environment artefacts (runner reports reduced motion, an extension's hidden window), fixed and green in the targeted run.
- **CI is now about 20 minutes** (was about 45): the QA runs in 5 shards (`hune/qa-shard.ts`, weights in `hune/qa-weights.json`), merged by the `qa-merge` job into the same `hune-qa` artifact. `qa_only=<checks>` with `visual=false` is a fast run for one fix. A check whose findings are all the first-page-blank signature (#49) is run a second time; the first attempt stays in the result. See `docs/autotest.md` "Before a full CI run".
- **Thomas's RC10 hand test**: very good, not yet a v1. His list is in `docs/prd-rc11.md` and issue #71 (first launch shows a second black window, compact open/close squashes the labels, compact top bar corners, compact panel padding, tabs sticking on resize, tab hover preview vanishing, no visible space switch animation, empty reload icon in the address bar, folders open/selected look, sleep time setting free, 1080 px address bar). Fixes wait for the quota reset (Wed 2026-12-09 13:00): straight in the code (no mockup), Opus for layout, folders, hover and animation.
- **Performance (#70)**: Hune re-measured on the RC10 with the same bench: start 1808 ms, 322 MB idle, 8.3 % idle processor, 388 MB with 10 tabs, 92 ms page load, 370 ms JS: the same as 2026-12-08 within noise. The perf-v1 work only helps a warm profile (0.2 % idle, 878 ms to the first page, `hune/idle-probe.ts`), and the fresh-profile figure is dominated by the first Remote Settings fill, kept on purpose. Nothing more to gain there without a design change.
- **Compare page**: DuckDuckGo added (feature column from its own pages, many cells Unclear; measured with `hune/bench-ddg.ts` on 2026-12-09, method note on the page). It cannot be driven (CEF, no debugging port): pages are opened by relaunching its launcher with the address. Site `site` branch at 562c4d5.
- **Import Chrome (#30)**: bookmarks 23/23, icons 21/22, extensions 23/24 offered on one profile (RC9 and RC10); history reads 0 on both sides (copy or count wrong, to investigate), cookies not imported by choice, passwords not run.
- **Still waiting for Thomas**: R2 secrets in the `release` environment, the v1 decision after RC11, SignPath, then merge `gecko` into `main` and tag `v1.0.0` (signed only). Nothing merged to main, nothing tagged.

## Where it stands (2026-12-08, v1 candidate RC8)

The v1 candidate is RC8: RC6 (2026-12-07) and its five integration rounds,
then `rc7-int` (second pass: favicon ratio and retry, speed pref,
translations, name residue, startup background, uBlock failure handling
#47, the `hune://test` sheet) and `rc8-int` (compact margins, split panes,
folder corners, bookmarks strip, private window at night, import step card).
CI on 44f549c: 107 of 109 checks; the two red ones were the first-launch
`newtab` flake and `private-surfaces` (DevTools in a private window by day).
Since then: the DevTools check measures night only (5622448), and `start()` in
`hune/qa-core.ts` restarts a browser that never starts a content process
(#49), neither proven by a CI run yet. The RC8 installer is ready; Thomas has
not installed it.

Tools made on the way: the real-window autotest (`docs/autotest.md`: qa,
explore, monkey, import, compare, unattended on a real PC) and the browser
bench (`docs/bench-browsers.md`: Hune against Zen, Firefox, Chrome, Edge,
Brave). The site has a compare page and a docs page (#68, on the `site`
branch); memory is measured and published (#5).

What blocks the tag (milestone `v1.0`, checklist in #54):

- Thomas's hand test of the RC8 installer, then his go (#66, #57, #1).
- A green CI on the tip (the two checks above), then the merge.
- #30 Chromium import: not proven on a real Chrome or Edge profile.
- #37 and #4: no Floorp runtime has Firefox 161.0.1 (Floorp-Runtime has 161.0
  then 162.0), so v1.0.0 ships Firefox 161.0 (`docs/upstream.md`).
- The environment `release` has only `HUNE_RELEASE_KEY`: the three `R2_*`
  secrets are missing (`docs/release-v1.md`, step 1).
- Decision (Thomas, 2026-12-08, later): v1.0.0 ships ONLY signed. Order: confirm the browser v1 first
  (hand test, green CI), merge into main only after that, then SignPath, then the tag.
  No unsigned release. The earlier note 'unsigned' is withdrawn.

Open work at the end of 2026-12-08 (agents may still be running):
- Branches on origin: `gecko`, `main`, `site`, `site-og` (Open Graph image, SEO, tagline
  and the compare method link fix; NOT published: Thomas has to say 'publie site'; the
  live compare page links to the deleted `bench-browsers` branch until then),
  `fix-v1-closeout` (this docs pass, the #49 start retry; not merged into gecko),
  `fix-x1` (cosmetic leftovers: long URL in the sidebar bar, split handles over text,
  empty extensions card, Floorp 'space snapshot' entry, onboarding rings, card names),
  `perf-v1` (idle processor and start time, issue #70, in v1.0; static analysis first,
  measure when the PC is free with `bench-browsers.ts` and `autotest-bench.ts --variant`),
  and two old unmerged ones, `features/v09-p7-mockup` and `spike/v09-p4-mica` (Thomas to decide).
- CI run 48084667973 (gecko 5622448: bench tool, DevTools night check) was still running.
  Next CI: merge `fix-v1-closeout`, `fix-x1`, `perf-v1` into gecko in one go.
- Measured 2026-12-08 (bench-browsers, one PC): Hune idle 320 MB, 8.1 % processor, start 1853 ms;
  Chrome 156 MB, 0.7 %, 411 ms. Hune is ahead of Zen and Firefox, behind Chromium on those three.
- Chrome 158 was installed on the test PC (winget) for the bench; the autotest cleans its own Hune installs.
- Site: Google Search Console sitemap submitted by Thomas (5 pages read). Bing not needed.

The cut itself, ordered and not run: `docs/release-v1.md`. Not done and
known: O6 (native window fill before first paint needs a Gecko compile),
the README with GIFs (postponed).

## Done and verified

| What                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Proof (command)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Floorp v12.21.4 imported in `gecko/`, builds its UI                                                                                                                                                                                                                                                                                                                                                                                                                  | `cd gecko && deno install && deno task feles-build build --phase before-mach` (33 s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Portable package on the prebuilt Firefox 161 runtime, no Gecko compile                                                                                                                                                                                                                                                                                                                                                                                               | `deno run -A hune/package.ts --target linux` (≈80 s) → `_dist/hune-package/Hune-<version>-linux-x86_64-portable.zip`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Windows package and smoke test in CI                                                                                                                                                                                                                                                                                                                                                                                                                                 | run 1/8 https://github.com/TomaTV/hune/actions/runs/46974191733 (green, 3 min)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Branding: `hune.exe`, profile in `%APPDATA%\Hune` / `~/.hune`, icons, names                                                                                                                                                                                                                                                                                                                                                                                          | `deno run -A hune/smoke.ts --target linux --url about:blank` → `"huneProfile": true, "noFloorpProfile": true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| No Firefox, Mozilla, Floorp or Ablaze shown outside the About dialog's credits line, the licences and a short whitelist (`NAMED` "keep" in `hune/locales.ts`)                                                                                                                                                                                                                                                                                                        | `deno run -A hune/strings.ts --check --runtime <unpacked Windows build>` → `0 visible Firefox/Mozilla/Floorp/Ablaze string(s) left` (202 on the build before); `--list` prints what is kept and why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| One language for menus and Hune's pages (`intl.locale.requested`), chosen in the onboarding, system's by default                                                                                                                                                                                                                                                                                                                                                     | Headless Windows run, French system: welcome preselects Français; Deutsch → page, "Datei", "Neuer Tab" at once, last step offers "Hune neu starten", after it `appLocale` `de` and "HEUTE"; settings "Automatic" → French live with a restart button; Dutch requested → pages English (JOURNAL.md 2026-12-03 Names)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| No Mozilla default bookmarks in a new profile (`NoDefaultBookmarks`)                                                                                                                                                                                                                                                                                                                                                                                                 | New profile: only the four Places roots; same build without the policy: "Mozilla Firefox" folder with "Personnaliser Firefox"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Windows properties of every `.exe` (5 at the top since the install folder clean-up): company Flukx Studio, product Hune                                                                                                                                                                                                                                                                                                                                              | `[Diagnostics.FileVersionInfo]::GetVersionInfo` on the patched build; the browser starts and restarts with them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 12 built-in languages (Mozilla's language packs of Firefox 161.0, no download at run time), Hune's names in each, system language on first start                                                                                                                                                                                                                                                                                                                     | `deno run -A hune/strings.ts --check --runtime <unpacked package>` → 0 left in 12 languages; headless Windows run: `appLocalesAsBCP47` = `fr` (French system), `de` and `ja` when requested; "À propos de Hune", "Paramètres de Hune"; no `language-tools` request (JOURNAL.md 2026-12-03 Languages)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Privacy: 6 hosts at idle, all explained                                                                                                                                                                                                                                                                                                                                                                                                                              | `DISPLAY=:99 deno run -A hune/netlog.ts --seconds 120` → see `docs/connections.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Theme day/night/system (switch in the menu), new tab, pages colours                                                                                                                                                                                                                                                                                                                                                                                                  | `docs/shots/g4-*.png`; live: `hune.theme.mode` pref                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Layout: vertical tabs, day headings, quiet top bar, compact mode                                                                                                                                                                                                                                                                                                                                                                                                     | `docs/shots/g5-*.png`; `hune.compact.enabled`, Ctrl+B                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Spaces switcher, Ctrl+K palette, Ctrl+Tab, split view, tab folders                                                                                                                                                                                                                                                                                                                                                                                                   | `docs/shots/g6-*.png`, `docs/shortcuts.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Onboarding (`about:welcome`, first run only) with import, search, layout, spaces, default browser                                                                                                                                                                                                                                                                                                                                                                    | `docs/shots/g8-*.png`; flow in JOURNAL.md G8                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Settings (`about:settings`, Menu > Settings), `hune://` alias, `hune://config` restyled                                                                                                                                                                                                                                                                                                                                                                              | `docs/shots/g9-*.png`; JOURNAL.md G9                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Every `hune.js` default applied                                                                                                                                                                                                                                                                                                                                                                                                                                      | `deno run -A hune/prefcheck.ts` (browser running with Marionette) → 0 differ                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Essentials restyled, no Floorp logo or fox left in pages seen, French for Hune's words                                                                                                                                                                                                                                                                                                                                                                               | `docs/shots/g10-*.png`, `[hune] branding: 51 mascot drawing(s) replaced` in the package log                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Mods: CSS files in the profile's `chrome/CSS`, switches and gallery in settings                                                                                                                                                                                                                                                                                                                                                                                      | `docs/shots/g12-*.png`; JOURNAL.md G12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Hune's TypeScript: format, lint, types, unit tests                                                                                                                                                                                                                                                                                                                                                                                                                   | `deno run -A hune/check.ts` → all checks passed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Session smoke: page, settings, console, clean quit                                                                                                                                                                                                                                                                                                                                                                                                                   | `deno run -A hune/session-smoke.ts` → OK, 0 errors from Hune                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Upstream check and three-way update to a new Floorp release                                                                                                                                                                                                                                                                                                                                                                                                          | `deno run -A hune/upstream.ts status`; `docs/upstream.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Daily features (launcher, new tab, memory page, Glance, split buttons, spaces cookies and snapshots, menus, privacy tools)                                                                                                                                                                                                                                                                                                                                           | Linux package, live checks in JOURNAL.md 2026-12-03 04:10; `hune/check.ts`; Windows: TESTER.md 3j                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Strict tracking protection kept on a new profile and after restart                                                                                                                                                                                                                                                                                                                                                                                                   | `browser.contentblocking.category` = `strict`, `privacy.trackingprotection.enabled` = `true` read with `deno task dev-tool eval` after `launch fresh` and a restart                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Removal pass: 26 Floorp features out of the bundle, menus and Help trimmed                                                                                                                                                                                                                                                                                                                                                                                           | Linux package, JOURNAL.md 2026-12-03 11:30; `hune/session-smoke.ts` OK                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Windows build of the UI pass (bookmarks bar, history and bookmarks pages)                                                                                                                                                                                                                                                                                                                                                                                            | CI run 6/8 https://github.com/TomaTV/hune/actions/runs/47023402653 (green)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| New tab wallpaper: five modes, live change, readable on each, photo pack architecture (off until a pack URL is set)                                                                                                                                                                                                                                                                                                                                                  | `deno test -A hune/wallpaper_test.ts` (13); headless run on a Windows test build, shots in the session scratchpad `wallpaper-shots/`; JOURNAL.md 2026-12-03 Wallpaper                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Install folder under Hune's names: `hune.js`, `hune-branding.js`, `hune.VisualElementsManifest.xml`; updater, pingsender, default browser agent, `confused_fox.pdf` removed; `application.ini` says Hune                                                                                                                                                                                                                                                             | `deno run -A hune/package.ts --check-names <unpacked build>` → none; on a Windows test build: `session-smoke.ts --bin` OK, `prefcheck` 0 differ, `strings.ts --check` 0; JOURNAL.md 2026-12-03 Install folder                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Automatic updates in the browser (`HuneUpdate.sys.mjs`): signed manifest at each launch, background download, SHA-256, dot and "Update ready, restart to update", install script at restart                                                                                                                                                                                                                                                                          | `deno test -A hune/update_test.ts` (10, in `check.ts`); headless on a Windows test build with a local server and a throwaway key: bad signature and wrong SHA-256 refused (console line, no dot), good release shows the dot and entry, restart replaced a throwaway install 0.1.0-gecko.1 → 0.1.0-gecko.2 (`docs/releases.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Windows installer (Inno Setup 6.7.4, `hune/installer/hune.iss`, `hune/installer.ts`): per user in `%LOCALAPPDATA%\Programs\Hune` without admin, registered in Settings > Default apps (HKCU, never the default), Start menu shortcut, publisher Flukx Studio, English and French; upgrade empties the old folder except the uninstaller; uninstall leaves no key, shortcut or folder and keeps the profile                                                           | `deno test -A hune/installer_test.ts` (8, in `check.ts`); silent install, registry diff, upgrade and uninstall on this PC in the session scratchpad (`hune/installer/smoke.ps1`: all checks passed; HKCU snapshot identical before and after); CI run https://github.com/TomaTV/hune/actions/runs/47131986237 (a187e9a, green; its installer installed, smoke-tested and uninstalled silently here, HKCU identical before and after)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Updates that download only changed files (issue #45): with `hune.update.baseUrl` set, the signed manifest's per-file list (path, size, SHA-256, compressed size) is compared with the install folder, changed files are downloaded gzip'd one by one, checked and swapped in place at restart, rolled back on failure; full zip above 2,000 files or half the zip's size; `release.ts files` and the release workflow make the set; GitHub default unchanged         | `deno test -A hune/update_test.ts` (23, in `check.ts`); headless end to end on a scratch copy of a Windows build with a local server and throwaway keys: one changed file → 3 requests and only that file replaced, tampered file refused, held-open file rolled back, 2,930 changed files → full zip, `unins000.*` kept, nothing left (JOURNAL.md 2026-12-03 Updates that download only changed files)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Automatic update inside an installed folder: the zip swap keeps `unins000.*` and sets the version in Installed apps                                                                                                                                                                                                                                                                                                                                                  | Install script run on a silently installed copy with a hand-made 0.1.0-gecko.2 zip: folder replaced, uninstaller kept, `DisplayVersion` 0.1.0-gecko.2, new Hune started (headless), no `.old`/`.update` left                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| "Make default" opens Settings > Default apps on Hune's entry, only for the registered `hune.exe`; the runtime's NSIS `uninstall\helper.exe` (which would register `floorp.exe`) is no longer packaged                                                                                                                                                                                                                                                                | Headless run of the installed copy: `HuneDefaultBrowser.registration()` = `user`, `isDefaultBrowser` false, taskbar id `FlukxStudio.Hune` (with the folder written in long form; JOURNAL.md 2026-12-03 Installer)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Default browser reminder (`HuneDefaultReminder.sys.mjs`): 3rd launch, once, Make default / Not now, pref off                                                                                                                                                                                                                                                                                                                                                         | `deno test -A hune/default_reminder_test.ts` (7, in `check.ts`); headless Windows build, 4 launches of one profile, session scratchpad `shots/reminder-day.png`, `reminder-night.png`; JOURNAL.md 2026-12-03 Default reminder                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Package measured the same way each time: `hune/sizes.ts` (top files, folders, extensions, duplicates)                                                                                                                                                                                                                                                                                                                                                                | `deno run -A hune/sizes.ts <unpacked folder> --dupes`; `check.ts` (size tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Floorp's notes and profile manager pages and module tests no longer packaged (unreachable; -1.2 MB unpacked)                                                                                                                                                                                                                                                                                                                                                         | proof in JOURNAL.md 2026-12-04; Linux package `session-smoke.ts` OK                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Headless QA of a build: 13 pages day and night, onboarding, bookmarks, offline start, reminder, prefs, idle network (`hune/qa.ts`, report `qa-report.json`)                                                                                                                                                                                                                                                                                                          | Linux: `deno run -A hune/qa.ts --bin _dist/hune-package/linux/Hune --langs en-US` all ok after fixes (QA-REPORT.md); `check.ts` (qa tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| about:logins without font errors; no "PDFs just got easier" bar; Ctrl+Tab without blue border; no "(M)"/"(U)" access keys in two link menu entries                                                                                                                                                                                                                                                                                                                   | QA-REPORT.md findings 1 and 2 (Linux run 3, screenshots); `locales_test.ts`; package log "2 access key(s) not in their label dropped"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Windows build G0 to G15, checks and session smoke on Windows                                                                                                                                                                                                                                                                                                                                                                                                         | CI run 5/8 https://github.com/TomaTV/hune/actions/runs/46994687954 (green)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Windows build with onboarding and settings                                                                                                                                                                                                                                                                                                                                                                                                                           | CI run 3/8 https://github.com/TomaTV/hune/actions/runs/46988485679 (green)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Windows build with theme and layout                                                                                                                                                                                                                                                                                                                                                                                                                                  | CI run 2/8 https://github.com/TomaTV/hune/actions/runs/46981093628 (green)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Full Windows test pass (installer, HKCU, `.exe` versions, strings in 12 languages, session smoke, updater, `qa.ts` pages, onboarding, offline, reminder, prefs, idle network)                                                                                                                                                                                                                                                                                        | `gh workflow run hune-gecko-windows.yml --ref gecko -f test=true`: run https://github.com/TomaTV/hune/actions/runs/47316555543 (baf18eb), 16/16; the two earlier passes and their fixes in `QA-LAPTOP.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Installer smoke on a real Windows 11 (Thomas's PC)                                                                                                                                                                                                                                                                                                                                                                                                                   | `hune/installer/smoke.ps1`: all checks passed (`QA-LAPTOP.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Start and memory against Firefox 161.0 and Zen on Windows                                                                                                                                                                                                                                                                                                                                                                                                            | `hune/measure.ts`, table in `docs/light.md` "Measured on Windows"; issues #5, #34                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Import from Zen on a real profile (counts only)                                                                                                                                                                                                                                                                                                                                                                                                                      | `QA-LAPTOP.md` "Import"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| uBlock Origin offered, not installed by policy: "Block ads (uBlock Origin)" in the welcome tour's privacy step, ticked by default, applied when the tour ends; same switch in Settings > Privacy & security, which installs it when missing (`HuneAdblock.sys.mjs`: AMO address of the old policy, id pinned, signature checked by the add-on manager, allowed in private windows); Google and Bing no longer removed, DuckDuckGo default with a "Recommended" badge | `deno test -A hune/adblock_test.ts` (8, in `check.ts`); CI run https://github.com/TomaTV/hune/actions/runs/47331109330 `qa-onboarding.json`: no add-on before the tour, box ticked, badge on DuckDuckGo only, 8 engines listed with Google and Bing, after Skip uBlock Origin 1.77.4 active, signed, private windows allowed; `qa-network.json` 120 s idle: no AMO download, no filter list host; full pass of the branch green, 16/16, same results: https://github.com/TomaTV/hune/actions/runs/47347513882 (c30f2c1; 6 idle hosts, installer 101.96 MB)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Optional packs (`package.ts --packs`, `hune/packs.ts`, `HunePacks.sys.mjs`): WebGPU's compiler and the local AI libraries out of a light package, fetched at the first idle start and checked by the SHA-256 written into the build, kept by zip and per-file updates and by installer upgrades; packages full by default (`PACKS_BY_DEFAULT`)                                                                                                                       | `deno test -A hune/packs_test.ts` (`CA-02 :`), `hune/update_test.ts` and `hune/installer_test.ts` (`CA-04 :`), all in `check.ts`; light CI pass https://github.com/TomaTV/hune/actions/runs/47486481560 (f37c07f): `qa-packs-download.json` (first start fetched 3 files from a local server, SHA-256 match; second start no pack request, WebGPU fallback adapter, `dxcompiler.dll` loaded), installer smoke keeps the right pack files and drops another build's, installer 92.3 MB (docs/light.md "Optional packs, step 1"); one setup for both modes, for all users the setup fetches the packs itself: light pass 17/17 green https://github.com/TomaTV/hune/actions/runs/47491833343 (4624297; smoke "all users: setup fetched pack file ...", server down: install goes on, missing pack logged); after the review fixes (8a7952b: SHA-256 checked again after the copy, corrupted pack refused, unique download name): light run 47494118616 every pack check green (only the flaky PDF page failed), full run https://github.com/TomaTV/hune/actions/runs/47495845886 16/16 green |

## Broken or unverified

- **Real test to do (rename, `docs/rename.md`):** on a real Windows profile that
  has `floorp.*` settings, start the new build and check that (a) the settings
  are still there under `hune.*` in `hune://config` and nothing is left under
  `floorp.`, `noraneko.` (and `hune.tests.`); (b) the runtime's own JavaScript,
  patched by `tools/patches`, reads `hune.workspaces.*` and
  `hune.releaseNotes.*` (turn workspaces on and see them work: the rewrite in
  `package.ts` is tested on files, not on the real runtime); (c) nothing in the
  prebuilt runtime outside those patches still reads a `floorp.*` pref (the CI
  check only sees prefs a fresh profile creates). Also (d) the Command palette's
  "Open Hub" entry now opens `about:settings`.

- **2026-12-04, not seen on screen:** Ctrl+Tab's selected preview now has Hune's
  detail colour instead of the blue border (thumbnails black under Xvfb); the
  space edit dialog in Hune's colours (not opened headless: CSS only,
  `hune/chrome/theme/pages.css` end); its "space" wording in de, es, it, pt, ru,
  zh, ja, ko, ar is a machine draft.
- **Windows test pass never run.** `.github/workflows/hune-gecko-test.yml` is
  written and its parts run on Linux, but it has not run on Windows:
  `gh workflow run hune-gecko-test.yml --ref gecko`. Expect a
  first-run fix or two (paths, PowerShell quoting).
- **Installer LZMA settings** (256 MB dictionary, files sorted by extension):
  installer 106.2 MB in CI run 47280807395 (green, silent install smoke passed);
  setup now needs about 256 MB of memory to unpack, not tried on a small
  machine.
- **Firefox's scripts stored without comments and indentation**
  (`hune/minify.ts`, esbuild whitespace only, `package.ts --no-minify` skips
  it): installer 101.9 MB, zip 150.8 MB in CI run 47287411909 (green). Checked
  on Linux (session smoke, `qa.ts`, DevTools panels); not yet clicked through on
  Windows. Errors inside Firefox's own files now point at line 1 (DevTools can
  pretty-print).
- Tracking protection category label reads "standard" for a few seconds on a new
  profile before Hune sets "strict"; the protections themselves are strict from
  the first page (QA-REPORT.md finding 5).

- Wallpaper: no photo is chosen (the pack is empty until Thomas picks photos and
  licences), and the weekly pack download has only been tested with a fake
  network (unit tests), never against a real https address. Rendering checked
  headless on a Windows build with Hune's dunes as stand-in photos; not seen by
  hand. Other languages' strings are machine drafts.
- Built-in languages checked headless on Windows only (Marionette: locale state,
  strings, settings, add-ons, error page). Not seen on screen: menus opened by
  hand, Arabic right to left in Hune's window, the language switch from
  about:preferences and its restart (TESTER.md 3f). Not yet built by CI.
- Firefox and Mozilla still shown on purpose (`strings.ts --check
  --list`):
  Mozilla's add-on blocklist and signing messages, "Official extension built by
  Mozilla", Mozilla's certificate store (certificate errors, site identity),
  OpenH264 "installed by Mozilla", about:processes "Privileged Mozilla content"
  (addons.mozilla.org), debugging Firefox for Android (about:debugging), the
  titles of Mozilla's telemetry docs, about:mozilla, the location service key in
  about:support, the import from Firefox (Hune's importer). Also not text Hune
  can change: the user agent ("Mozilla/5.0 … Firefox/161.0", needed by
  websites), add-on ids (`…@mozilla.org`), policy names in about:policies
  (`DisableFirefoxAccounts`), domains (addons.mozilla.org, support.mozilla.org)
  and the licences.
- `-vendor-short-name` is "Flukx Studio" (Thomas, 2026-12-03). Messages that
  mean Mozilla the organisation say a literal "Mozilla" (NAMED "mozilla", 30
  ids, JOURNAL.md 2026-12-03 Vendor). Left as Flukx Studio: crash reports,
  telemetry and usage ping lines (about:preferences, preonboarding, crash
  reporter): off, but if turned on the data would go to Mozilla, not to Flukx
  Studio. The `vendorShortName` property in `brand.properties` is read by
  compiled code Hune cannot list; not seen on any page checked.
- Windows properties: only the `.exe` files are renamed; the DLLs (`xul.dll`,
  `mozglue.dll`…) still say Mozilla Foundation and Floorp in Explorer >
  Properties > Details.
- Linux package: the file name check (`package.ts`) has only run on the Windows
  runtime; a Linux-only file named floorp would stop the Linux package until it
  is renamed or removed in `cleanInstallFolder`.
- Updates, not seen with a real window: the dot and the menu entry by eye (the
  popup is not in headless screenshots; DOM and computed colours checked), that
  no console window flashes when the install script starts, a portable copy in a
  folder the user cannot write to (the script then logs "could not unpack" and
  starts the old Hune), a real GitHub release (none yet: no release key, so
  builds make no request). Windows only; Linux builds only log that updates are
  Windows-only. Per-file updates: `hune.update.baseUrl` now names
  `dl.hunebrowser.app`, whose R2 bucket does not exist yet (it must before the
  first release with a key); the release workflow's new steps have not run; the
  script is ended as soon as it starts the new Hune when Hune started it in the
  headless test setup (cause not proven, `docs/releases.md` "Found on
  2026-12-03"), so `start` is now its last command.
- Installer, not seen with a real window (TESTER.md 3o, issue #1): the wizard's
  look (Hune's PNG icons on Inno Setup's modern wizard), Hune in Settings >
  Default apps, "Make default" opening Hune's page there
  (`ms-settings:defaultapps?registeredAppUser=Hune`), the uninstall question,
  one taskbar icon for the pinned shortcut and the window. An install for all
  users (Program Files) was not run (needs admin); it cannot update itself, so
  Hune downloads nothing and offers "Update available, download the installer"
  (checked headless with a denied folder, `docs/releases.md`). Moving from the
  portable zip to the installer may open a new empty profile (Firefox keeps one
  profile per install folder): not checked. Not signed (SmartScreen warns).
- `Microsoft.*.dll` (Windows App SDK) kept: Firefox 161 loads them for the
  Windows 11 title bar (`WindowsUIUtils::SetIsTitlebarCollapsed`, behind
  `widget.windows.windowsappsdk.enabled`). Test in BACKLOG.md.
- After a language switch, sleeping tabs on websites keep the title the site
  gave them until they load (Hune's own pages and the tab headings switch at
  once since 2026-12-04, #27).
- Menu entries were run with `doCommand` (Xvfb clicks do not reach popups);
  click them on Windows (TESTER.md 3k).
- Import tested only with hand-made fixtures (a Firefox profile, a Chrome
  bookmarks file): try real Firefox and Chrome profiles on Windows, with the
  source browser open and closed (TESTER.md 3l).
- Translate (main menu) not shown here: Marionette turns translations off. Check
  it on Windows on a page in another language.
- Firefox's own pages still have some Firefox words that CSS cannot change: the
  passwords page mentions Sync and breach alerts. Changing them means overriding
  Firefox's Fluent strings in the package.

- **Security:** Firefox 161.0.1 is out, Hune's runtime is 161.0 and Floorp has
  no newer runtime yet. Check Mozilla's advisory for 161.0.1;
  `deno run -A hune/upstream.ts status` tells when it lands
  (`docs/upstream.md`).

- First opening of the main menu after a start paints with light colours in Xvfb
  (the second is right): `hune/chrome/theme/hune.css` "popups, forced". Probably
  a no-compositor artefact; check on Windows (TESTER.md).
- uBlock Origin on demand, not seen on screen: the box and the badge in the
  welcome tour by day and night, the settings switch's "Installing…" and its
  error line (TESTER.md 3, 3j). Closing the welcome tab without finishing
  installs nothing (a choice: Start browsing, Skip and the language restart
  apply the box). Profiles that had it from the policy keep it (Firefox's policy
  code neither uninstalls nor revokes the private window permission when the
  entry goes); not tried on a real old profile.
- `private_browsing.exe` in the runtime may still look for `floorp.exe` (not
  tested).
- `deno check` on any feature fails on `#features-chrome/utils/base`
  (extensionless import that only Vite resolves); not Hune-specific.
- Window controls (min/max/close): checked under Xvfb only by forcing
  `CustomTitlebar.systemSupported`; on Windows they should show by themselves at
  the right of the top bar (TESTER.md 3b).
- Languages other than English and French are machine-drafted: native review
  needed (`hune/chrome/pages/locales/*.js`, `hune-theme/locale.ts`). Arabic
  right-to-left layout of the pages seen once only.
- The settings hub keeps Floorp's layout (only colours and font are Hune's): G9.
  Its strings now say Hune where Floorp said Firefox, machine-replaced in every
  language (`hune/strings.ts`), and its About, Updates and Mozilla account
  sections are out.

- Import from other browsers not run here (none installed in the sandbox).
  TESTER.md 3 quinquies.

- `hune://` works only typed in the address bar or the new tab search, not as a
  link inside a page (no protocol handler without C++). A known limit,
  documented in `docs/shortcuts.md` ("hune:// addresses"); Hune's own pages link
  to the `about:` address, so none has a broken link.

- Glance "Open in a tab" moves the live page through a short-lived tab and
  quiets one progress-listener removal (`hune-glance/index.ts`, `moveIntoTab`).
  If a Firefox update breaks it, the page is loaded again in a new tab (the old
  behaviour) and the error is logged.
- Weather on the new tab page not tested here (no network to Open-Meteo in the
  sandbox); uBlock Origin switch seen only in its "not installed" state.
- G10 leftovers in PROGRESS.md (zoom indicator, reader/print, menus, profile
  switcher).
- `hune/migrate-profile.ts` (Zen or Firefox session into Hune, TESTER.md 3m)
  tested on hand-made profiles only, not yet on a real Zen profile.

## RC6 round 2 (2026-12-08, `rc6-int2`)

fix-f1 (check fixes, New tab right click menu, settings logo fallback, visual
screens), fix-f2 (zoom pill reads the zoomed tab with a stepped fallback,
blank-page evidence) and night-test merged into `gecko`. Details in
`docs/verification-v09.md`, "RC6 round 2". The autotest tool (`hune/autotest.ts`,
`qa-explore.ts`, `qa-monkey.ts`) is described in `docs/autotest.md`. Next: read
the CI run and fix what it flags.

## RC6 (2026-12-07, v0.9 sixth candidate, `rc6-int` merged into `gecko`)

Everything Thomas reported after testing RC5: `docs/prd-rc6.md`, one line per
id with its proof and its state (done, eyes, not done) in
`docs/verification-v09.md`, "RC6". Three agents (P pages, S sidebar, L layout)
merged; host checks green; the RC6 QA checks run in the CI. Still for eyes or
open: B6 split overlay (synthetic drag only), B7 folder indent look, B11
preview delay (500 ms, unchanged), B3 sections not in a submenu, B15 original
cause not reproduced, O6 native window background (needs a Gecko compile),
Ctrl+wheel inside iframes keeps the stepped zoom, AMO equivalents ids not
checked online, Opera paths unverified, `.xpi` icon reading never ran, Arc has
no extension import, G2 not done.

## Branch fix/v09-rc5-tabs (2026-12-07), to be merged with the other RC5 branches

Tabs, folders and sleep after Thomas's RC4 test: details in
`docs/verification-v09.md`, "RC4 test, tabs and folders". Host checks pass;
nothing was started and no CI ran: the five QA checks in `hune/qa-rc5tabs.ts`
(`folders-rc5`, `folder-kept`, `sleep-icon`, `tab-favicons`, `launcher-search`)
are for the final CI. When merging, `hune/qa.ts`'s `--only` list is the union of
names; the pages locale files keep both sides.

## Current state (2026-12-07, v0.9 fourth candidate)

**Where we are.** `fix/v09-rc4` closes the two points the RC3 left open: engine
marks (#64, `hune/chrome/pages/engines/`, `engine-icons.js`, QA
`engines-brands`) and the `floorp` Installer key (#65, `RUNTIME_FIXES` in
`apply.ts`, `registry-names.ps1`). Details and proofs: `docs/verification-v09.md`,
"Third installed-build test". CI 47842893573: green (71 checks, one skip: `mica`). Thomas tests the fourth
installer; if he confirms it, it becomes v1 (#54). What is said below about the
third candidate stays true for what the fourth did not touch.

## Previous state (2026-12-07, v0.9 third candidate)


**Where we are.** The RC2 installed-build test (defects A to K) is fixed in
`fix/v09-rc3`, merged into `gecko`. The third candidate installer is the one of
CI run 47819272382 (green at the first full attempt, 69 QA checks, one skip:
`mica`), SHA-256 `e20475104d74c8036af8e006ee5e81da94be3b820cd618995a5c1e059814f50c`. Table of defects and proofs:
`docs/verification-v09.md`, "Second installed-build test". Open from it: engine
logos in the welcome tour (#64), the `floorp` Installer subkeys in the registry
(#65). Thomas tests the third one; if he confirms it, it becomes v1 (#54).
Everything said below about the second candidate stays true for what the third
did not touch.

## Previous state (2026-12-07, v0.9 second candidate)

**Where we are.** v0.9 (P0 to P10 of `docs/plans/v0.9.md`) and the fixes from
the installed-build test are merged into `gecko`. The second candidate installer
is the one of CI run 47798955640 (`features/v09-rc2`, green at the first
attempt, 64 QA checks, one skip: `mica`, no GPU on the runner), SHA-256
`b56abd0c8dcc8b1938c3eebe36912cc4dcb1fedb86324fd5c40d213d8e3217cc`. The first
candidate (run 47756392679) was tested by an agent; its 17 defects and what
proves each fix are in `docs/verification-v09.md`, "Installed-build test".
Thomas tests the second one; if he confirms it, it becomes v1 (issue #54). Open
from that test: English accessibility labels in the space and theme editors
(#62), the Windows App SDK DLLs (#63).

**What is proven and what is not.** `docs/verification-v09.md`, one line per
criterion and per point of #57. Not met: no Chromium/Firefox import run in the
real browser (CA-92), no menu sweep (CA-93), no budget check (CA-94). Partial:
shortcut and edge-distance sweeps. Proven since by `fix/v09-remaining` (CI
47785732390): global tint control (CA-43), themed selects everywhere (CA-10),
six spaces (CA-14), background kept after a restart (CA-73); Mica is the default
backdrop. By hand: Mica and blur on Windows 11 with a GPU, folded-folder sleep,
tab drag and drop, install over v0.8 (the interface is now in `omni.ja`).

**Next.** Thomas's test and his comments on #57; then the open items above, each
with its issue; then the v1 release (#54).

## Earlier state (2026-12-05, evening)

**Where we are.** The v1 candidate (CI run 47551529996) was tried for real by
Thomas: "not a stable v1". The interface is too busy and inconsistent, and
Firefox's own pages are still visible. The core bugs he hit are fixed and merged
into `gecko`: Ctrl+T and the new-tab button on a fresh profile, "Make default"
opening Explorer, two tabs at first launch, the full-screen transition (now a
1.5 s notice; 2.5 s since #300, 2026-12-22), videos pausing on space switch,
floating player off by default.
Also merged today: the v1 verification (#49 worked around on the QA side), Q1 to
Q5, the 4-shard visual CI (40 to 19 min), the visual finishing, and the redesign
mock-ups with their plan.

**Known and open.**

- #49: the first page of a session can stay blank (a `file` process that does
  not start). One prelaunched web process reduces it (1 retry in 12 sessions
  against 5 in 16) but does not remove it. Figures in JOURNAL.md "B5".
- Thomas's first-run points that the redesign covers: top bar, sidebar, settings
  as one section per tab, Hune pages everywhere (no `about:preferences` or
  `about:addons`), onboarding as its own window before the browser, native
  caption buttons.

**Order from here.**

1. The redesign, `design/refonte/PLAN.md` (issue "Redesign"): T0 alone, then T1
   to T8 and T12 in parallel, then T9 to T11.
2. One installer at the end, tested by Thomas. The list in `TESTER.md` ("v1
   candidate") is redone after the redesign.
3. If the v1 is good: domain, SignPath, release key, packs on R2
   (`PACKS_BY_DEFAULT`), then the release (issue "v1 release"): merge `gecko`
   into `main`, tag `v1.0.0`, delete `gecko`, point workflows and docs at
   `main`. A `release/1.x` branch only if a maintenance fix needs one.

**In progress.** `import-zen` (history limited to 90 days, passwords on click,
extensions), `refonte-t0`, and advert storyboards. Not covered by the redesign,
each with its own issue: a calm loading state with the gust line, and the advert
work.

## Earlier next steps (to 2026-12-05 morning)

Verification before the v1 candidate, 2026-12-05 (`features/verification-v1`):
every screen of the visual bench read day and night (English on the CI, French
here), every QA check, the code since 312bd86; fixes and questions in
`docs/verification-v1.md`, the PDF check in JOURNAL.md, what Thomas should look
at in TESTER.md ("v1 candidate").

Day session 2026-12-04 (cloud, `gecko-day`, merged into `gecko`): size work, the
Windows test workflow, QA fixes. Read JOURNAL.md "2026-12-04", QA-REPORT.md,
docs/light.md "2026-12-04".

1. Laptop session 2026-12-04 (`QA-LAPTOP.md`): the full Windows pass is green
   (run 47316555543). Hune's next start is about twice Firefox's (1.6 s against
   0.75 s) and uBlock Origin costs about 300 MB with 10 pages (`docs/light.md`):
   startup and memory work in progress. Move `hune-gecko-test.yml`'s dispatch
   onto `main` with the merge.
2. Installer now 101.9 MB (CI run 47287411909, green), 5.4 MB above Firefox's
   96.5 MB.
3. Size, optional packs: built on `features/packs-optionnels` (docs/light.md
   "Optional packs, step 1"). `package.ts --packs` makes a light package
   (installer 92.3 MB, under Firefox's 96.5 MB, CI run 47486481560); Hune
   fetches WebGPU's compiler and the AI libraries at its first idle start from
   `hune.packs.baseUrl`, checked by the SHA-256 written into the build; updates
   and installer upgrades keep them. One setup for both modes: for all users,
   the setup fetches the packs itself (`hune.iss` `InstallPacks`). **Packages
   stay full by default** until the packs are in the bucket: to switch, upload
   the `hune-packs` artifact under `packs/` in the R2 bucket, then set
   `PACKS_BY_DEFAULT = true` in `hune/package.ts` (docs/releases.md "Optional
   packs"). DevTools stay. No own Gecko runtime (recommendation).
4. Then the rest of PLAN-2026-12-04: issue #4 (runtime daily-1189), the #33,
   #32, #31.

Startup and memory, 2026-12-04 (docs/light.md, JOURNAL.md): next start 1.63 s to
1.02 s (Floorp-Runtime cleared the startup cache at every launch unless the
profile holds browser/buildid2; Hune now copies it, and apply.ts writes a new
buildid2 per package; Floorp's modal browser no longer remote outside dev).
Memory now under Firefox with uBlock Origin. Still 0.25 s behind Firefox +
uBlock; to look at with Thomas:

- Floorp OS at startup (OSGlue, WebScraperServices hidden frame, 23 ms) and the
  NRWebScraper actor created in every frame of every page: defer, load on demand
  or turn off (Thomas's call).
- Palette commands built at each window (`cacheSelectableCommands`, 19 ms):
  defer to idle, adapt the palette's browser tests.
- Spaces startup (31 ms), i18next (21 ms), enterprise policies (24 ms), session
  restore of 2 tabs (70 ms).
- Report the buildid2 bug to Floorp-Runtime (it affects Floorp too).
- Not checked: the modal in dev mode, a real modal dialog by hand, a cold start
  after a reboot.

Thomas's decisions, 2026-12-04 (laptop session):

- Size: yes to optional packs downloaded on first use (local AI, WebGPU,
  DevTools, about -15 MB, docs/light.md), to get the installer under Firefox's.
  Served from the GitHub release until there is a domain. Step 0 (2026-12-04):
  DevTools cannot leave; WebGPU and local AI can; the downloader waits for
  Thomas's answers (Next step, item 3).
- uBlock Origin: offered in the welcome tour, ticked by default, instead of
  always installed (it costs about 260 to 300 MB with 10 pages). Done on
  `features/packs-ublock` (above).
- Search: Google and Bing back in the list (Amazon and eBay stay out),
  DuckDuckGo stays the default with a "Recommended" badge in the welcome tour
  and in settings. Done on `features/packs-ublock`.
- Servo: remove the code; keep the story that Hune started on it. Done on
  2026-12-05.
- Merge `gecko` into `main` once Thomas's evening test passes.
- New tab photos (#6): look for CC0 photos that fit `design/brand/`, Thomas picks from a
  contact sheet.
- Release key: not yet. Domain hunebrowser.app: not bought yet; updates stay on
  the GitHub release (full zip).

Thomas's decisions, 2026-12-05:

- Domain hunebrowser.app: Thomas buys it this weekend at Cloudflare. Builds now
  point `hune.update.baseUrl` at `https://dl.hunebrowser.app/updates/` (R2
  bucket; still no request without a release key); the site's `SITE_URL`
  defaults to `https://hunebrowser.app`. Setup list: `docs/releases.md` "Domain
  setup". No database or Supabase: only static files checked by signature or
  hash.
- Release key and SignPath: after a stable version, not this weekend.
- Optional packs (docs/light.md questions 1 to 4): verify each pack with a
  SHA-256 written into the build (no release key needed); the updater carries
  packs over when it replaces the folder; an all-users install keeps every pack
  in the package; packs are fetched at the first start (background), not when a
  page asks. Goal: the smallest installer. Built 2026-12-05 on
  `features/packs-optionnels` (docs/light.md "Optional packs, step 1"). All
  users, Thomas's answer: one setup, as Firefox's stub and Chrome's online
  installer: an install for all users fetches the packs during setup (log line
  and no pack on failure, the next upgrade tries again); packs are served
  uncompressed so the browser and the setup use the same files.
- Firefox 161.0.1: wait for Floorp's runtime.
- Startup and memory: go on cutting Floorp modules loaded at startup or in every
  page (OSGlue, NRWebScraper, palette, spaces...), checked one by one against
  what Hune uses.
- Servo code removed from `gecko` (README, site and research notes keep the
  story).

Startup and memory, 2026-12-05 (`features/demarrage-ram`, not merged;
docs/light.md "Floorp modules at start and in every page", JOURNAL.md):

- Done: Floorp OS (modules, hidden frame, `NRWebScraper`) loads only in a
  profile where it was turned on; `NRProgressiveWebApp` and
  `NRWebPanelClipboard` gone; hub-only actors off Hune's about: pages (new tab:
  15 Floorp actors to 1); announcements feed not loaded while off; palette
  command list at idle. Measured with `hune/compare.ts`: next start 20 to 30 ms
  shorter, 9 to 14 MB less with 10 local tabs. `hune/qa.ts` check `features`
  guards spaces, palette, Glance, split view, mods, importer and the hub.
- Left: `NRKeyboardShortcutFocus` in every frame (could be registered only while
  a bare-key shortcut is set); spaces start, i18next, policies and session
  restore kept (Hune features); Firefox 161.0 not measured again beside Hune
  this time.

Earlier: G0 to G15 are done. Thomas's Windows test (`TESTER.md`), the first
signed release (`docs/releases.md`) and the merge of `gecko`.

## Commands

```bash
cd gecko
deno install
deno run -A hune/package.ts --target linux            # full package
deno run -A hune/package.ts --target linux --skip-ui-build
deno run -A hune/package.ts --target linux --skip-langpacks  # offline dev only
deno run -A hune/sizes.ts _dist/hune-package/windows/Hune --dupes
deno run -A hune/qa.ts --bin _dist/hune-package/linux/Hune   # headless QA
deno run -A hune/apply.ts _dist/hune-package/linux/Hune   # re-apply Hune layer only
deno run -A hune/smoke.ts --target linux --url about:blank
DISPLAY=:99 deno run -A hune/netlog.ts --seconds 120
deno run -A hune/strings.ts --check                    # also the last package's languages
deno run -A hune/strings.ts --check --list --runtime _dist/hune-package/linux/Hune
deno run -A hune/langpacks.ts _dist/hune-package/linux/Hune   # languages only
deno run -A hune/prefcheck.ts                          # needs a running build
deno run -A hune/package.ts --check-names _dist/hune-package/windows/Hune  # no firefox/floorp file name
deno run -A hune/session-smoke.ts --bin <unpacked Hune folder>
deno test -A hune/update_test.ts                       # updater, also in check.ts
deno run -A hune/release.ts files <version> _dist/hune-package/windows/Hune _dist/hune-updates  # per-file set
deno run -A hune/migrate-profile.ts [--apply]          # Zen session into Hune
deno run -A hune/installer.ts [--iscc <ISCC.exe>]      # Windows installer (after package.ts)
pwsh -File hune/installer/smoke.ps1 -Setup <setup.exe> -Dir <short scratch folder>\Hune
```

Live inspection of the packaged build (Xvfb on `:99`):

```bash
HOME=/tmp/hhome DISPLAY=:99 MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 \
  _dist/hune-package/linux/Hune/hune-bin --marionette --no-remote &
echo 2828 > _dist/marionette-port.txt
deno task dev-tool eval "[document.documentElement.getAttribute('hune-theme')]"
DISPLAY=:99 import -window root shot.png
```

`dev-tool eval` wraps the code in `return (...)`: write statements as an array
expression. `navigate` needs `-c content`.

**RC5 pages (`fix/v09-rc5-pages`, not merged).** Five points of the RC4 test
(`docs/verification-v09.md`, "Fourth installed-build test"). Host tests,
`check.ts` and strings pass; nothing was run in a browser: to validate by the
final CI (`engines-brands`, `import-favicons`, `import-progress`,
`onboarding-spaces`) and by Thomas's eyes on the import and spaces steps.

## RC6 round 3 (2026-12-08, `rc6-int3`)

fix-f3 (8 failing checks) and fix-f4 (autotest tool) merged into `gecko`. Details in
`docs/verification-v09.md`, "RC6 round 3". Next: read the CI run and fix what it flags.

## RC6 round 4 (2026-12-08, `rc6-int4`)

fix-f5, fix-f6 and fix-f7 merged into `gecko`. Details in `docs/verification-v09.md`,
"RC6 round 4". Next: read the CI run and fix what it flags.

## RC6 round 5 (2026-12-08, `rc6-int5`)

fix-g1, fix-g2 and fix-g3 merged into `gecko`. Details in `docs/verification-v09.md`,
"RC6 round 5". Next: read the CI run and fix what it flags.
