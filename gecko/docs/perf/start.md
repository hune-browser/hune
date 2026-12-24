# Start-up: what a window waits for before it shows (issue #357, part of #270)

The figures before it are in `uptime.md`, "Start-up (#270)". This page holds
the changes that leave alone how a window loads its features (the order, and
Floorp's async module script). Changing that is the larger gain and the
larger risk: pull request #358.

## How it is measured

`hune/perf-start.ts` starts several builds in turn, round after round, on
the same machine: a first launch, later launches, new windows, and later
launches with the bookmarks bar always on. It reads the start-up recorder
(`hune-theme/startup-frames.ts`). Two times count for a new window:

- **shown**: the first frame with the bars;
- **in place**: the frame from which the sidebar, the bookmarks bar and the
  address field no longer move.

A window that shows sooner but in the wrong layout has gained nothing: read
both.

On CI, two builds alternated on one runner:
`gh workflow run hune-bench.yml -f endurance=true -f startup=true -f hune_run=<run> -f hune_run_b=<run> -f rounds=10`.

## What changed

- **The bookmarks bar always on.** Firefox fills that bar in its idle start
  tasks (`PlacesUIUtils.unblockToolbars`), and the window waits for the bar
  (`hune-ready`, #260): everything came with it. It is filled as the theme
  starts (`hune-theme/topbar.ts`). That is before the font and the tabs'
  icons, so such a window waits for them too (icons: 250 ms at most).
- **Lepton's sheets as text.** 2.1 MB of script in every window, for dev
  builds only (`designs/utils/css.ts`): about 4 MB of memory per window.
- **A new window's sidebar.** Without that text the theme starts sooner,
  before Firefox gives the window the sidebar of the one that opened it: the
  window showed a 27 px strip, then jumped to the sidebar's width in 19 of 20
  windows (and in 1 of 20 on `main`, on a busy machine). `hune-ready` now
  waits for that sidebar.
- **The address field's text** is asked as `hune-theme/layout.ts` loads: the
  first visible frame named the search engine ("Search with ..."), then took
  Hune's plain text.
- **"Style sheet rebuilt"**, Floorp's status message, no longer shows over the
  page as a window starts (`chrome-css/service.tsx`).

## Figures

A Windows 11 laptop in use, 2026-12-24, headless, builds alternated, 12
rounds. Medians and ranges, ms from the process start (from the call for a
new window). "Text out" is `main` with only Lepton's text removed.

| | `main` | text out | all |
| --- | --- | --- | --- |
| Bookmarks bar always on: shown | 1364 (1301-1490) | 1357 (1295-1532) | **1056 (880-1131)** |
| New window: shown | 462 (436-514) | 322 (301-344) | 463 (429-476) |
| New window: in place | 462 (436-514) | 436 (413-467) | 463 (429-476) |
| Later launch: shown | 821 (800-949) | 821 (778-895) | 806 (781-973) |
| First launch: shown | 1320 (1276-1426) | 1337 (1247-1542) | 1352 (1236-1370) |

Only the bookmarks bar's launch is faster (sooner in 12 rounds of 12). The
later launch, the first one and the new window do not move beyond the noise.

On one CI runner, 10 rounds, 10 minutes
([51616934264](https://github.com/hune-browser/hune/actions/runs/51616934264)):
before = `main` at e13a55f2 (run 51503954088), after = this change (run
51616031876). The last column is the median of the differences, round by
round.

| | before | after | |
| --- | --- | --- | --- |
| Bookmarks bar always on: shown | 1658 (1606-2055) | **1153 (1060-1322)** | -537, sooner in 10 of 10 |
| New window: in place | 609 (576-682) | 594 (566-721) | -15, sooner in 6 of 10 |
| Later launch: shown | 961 (917-1388) | 944 (907-1312) | -21, sooner in 8 of 10 |
| First launch: shown | 1800 (1676-2262) | 1749 (1703-7058) | +24, sooner in 4 of 10 |

The 7058 ms is one start, in the last round, where the runner stalled: the
window's document, before any of Hune's features, came 2 s late (3201 ms
against about 1100), and the other build was slow in that round too.

Memory of the parent process, three starts of each build, alternated:

| | `main` | all |
| --- | --- | --- |
| One window (MB) | 253, 255, 255 | 250, 250, 252 |
| Five windows (MB) | 576, 575, 573 | 553, 556, 558 |
| Per window added (MB) | 80.9, 80.1, 79.5 | 75.8, 76.5, 76.4 |

## Tried and dropped (no measurable gain)

Same method, 12 rounds:

- Floorp's texts in one language instead of 30 (`core.js` from 930 to 64 KB):
  later launch 967 against 967, new window 384 against 392.
- Places asked whether the bar has bookmarks as the script loads: with the
  bar on, 1120 against 1109; not asked at all with the bar off: later launch
  951 against 898, new window 374 against 348.
- Every window waiting for the font, fetched early: the texts arrive no
  sooner (994 against 970) and the interface shows about 95 ms later.

## Left

- What holds a later launch back is how the features load (65 ms of waiting
  in Firefox's own `browser.js`): #358.
- On a later launch the font still arrives about 60 ms after the first
  visible frame, as before.
