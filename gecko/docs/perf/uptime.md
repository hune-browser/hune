# Long uptime: every measured figure (issue #203)

The ledger of `hune/perf-endurance.ts` runs: what ran, where, when, and what
came out, so a figure can be quoted later with its source. Method and
verdict: `docs/light.md`, "Long uptime". Raw samples (one CSV and one table
per run): `docs/perf/uptime-2026-12-22/`.

Read every figure with its conditions:

- **Runner figures** are a GitHub Actions Windows runner's (`windows-latest`,
  16 GB, no GPU, headless), never a desktop PC's. Do not mix them with
  figures measured elsewhere, nor one runner's absolute values with
  another's: runs on different runners differ by up to 40 % on latencies
  (Hune navigation 105 ms in one run, 144 ms in another). Compare inside a
  run.
- **Local pages only** (a page of about 2 000 nodes, a script, an image,
  served on `127.0.0.1` and `localhost`): no network, no ads, no video. The
  latencies are the browser's own work, not a site's.
- **Accelerated**: about 40 cycles a minute (an hour of the bench is about
  7 000 tabs opened and closed). Growth per hour of the bench is not growth
  per hour of real use.
- "Floor" memory is after a full GC and memory minimisation; "as is" is
  before. Medians of the cycles since the previous sample.

## Runs

| Date | Run | Hune | References | Config | Minutes | Machine load |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22 | [51120321580](https://github.com/hune-browser/hune/actions/runs/51120321580) | 1.0.3 (release) | Firefox 162.0.1 | default (Hune: 2 spaces) | 45 each | 0 to 6 % |
| 2026-12-22 | [51143011587](https://github.com/hune-browser/hune/actions/runs/51143011587) | 1.0.3 | none | 2 spaces | 20 | 2 % |
| 2026-12-22 | [51150157905](https://github.com/hune-browser/hune/actions/runs/51150157905) | 1.0.3 | none | 2 spaces, browser window in detail | 60 | 1 to 2 % |
| 2026-12-22 | [51165130398](https://github.com/hune-browser/hune/actions/runs/51165130398) | 1.0.3 | Firefox 162.0.1 | Hune one space; Firefox with all of `hune/prefs/hune.js` | 15 each | runner |
| 2026-12-22 | [51173456032](https://github.com/hune-browser/hune/actions/runs/51173456032) | none | Firefox 162.0.1 | plain, then Hune's prefs by group | 6 each | runner |
| 2026-12-22 | local | 1.0.3 | none | 2 spaces | 30 | 53 to 74 % (Thomas's PC, other jobs running): counts only, no latency quoted |
| 2026-12-22 | [51186361700](https://github.com/hune-browser/hune/actions/runs/51186361700) | 1.0.3, then 1.0.3 with three spares | Firefox 162.0.1, Floorp 12.21.5 (Firefox 162.0) | one space; then Firefox with Hune's prefs (three spares) and by group | 6 each | 2 to 17 % |
| 2026-12-23 | [51197394664](https://github.com/hune-browser/hune/actions/runs/51197394664) | this branch at f7332ac4 (build [51195476101](https://github.com/hune-browser/hune/actions/runs/51195476101)): three spares, closed-tab fix | Firefox 162.0.1, Floorp 12.21.5 | default (Hune: 2 spaces) | 20 each | 1 to 7 % |
| 2026-12-23 | [51209669540](https://github.com/hune-browser/hune/actions/runs/51209669540) | this branch (51195476101) | none | one space; Hune's or Floorp's features off | 6 each | 5 to 6 % |
| 2026-12-23 | [51216010770](https://github.com/hune-browser/hune/actions/runs/51216010770), [51222749456](https://github.com/hune-browser/hune/actions/runs/51222749456) | this branch (51195476101) | none | one space; Hune's features off by groups, then one by one | 6 each | 2 to 20 % |
| 2026-12-23 | [51239408446](https://github.com/hune-browser/hune/actions/runs/51239408446) | this branch (51195476101) | none | one space; style rules deleted at run time | 6 each | 2 to 22 % |
| 2026-12-23 | [51267236682](https://github.com/hune-browser/hune/actions/runs/51267236682) | before 51195476101, after 51265787271 (start change), alternated | Firefox 162.0.1 | start-up, first and later launches | 5 rounds each | runner |

## 51186361700: Hune, Floorp and Firefox on one runner; three spares

All one space, 6 minutes each, a sample a minute; end values (median of the
last third). Floorp 12.21.5 is the release Hune 1.0.3 is built from
(`application.ini` `12.21.5@162.0`, installer signature valid). Firefox's
first samples were slow on this runner (wake 134, navigation 111 ms at the
start): its end values are the ones to compare.

| Browser | Wake (ms) | Navigation (ms) | Switch (ms) | New tab (ms) | Memory as is (MB) | Floor (MB) |
| --- | --- | --- | --- | --- | --- | --- |
| Hune 1.0.3 as shipped (one spare) | 181 | 132 | 26 | 97 | 629 | 515 |
| Hune 1.0.3, `dom.ipc.processPrelaunch.fission.number` 3 | 97 | 70 | 21 | 75 | 664 | 522 |
| Floorp 12.21.5 | 91 | 67 | 18 | 67 | 637 | 494 |
| Firefox 162.0.1 | 71 | 67 | 37 | 106 | 604 | 488 |
| Firefox 162.0.1 with all of Hune's prefs (three spares) | 74 | 57 | 21 | 109 | 631 | 529 |
| Firefox + Hune's `browser.*` prefs, first half (57) | 71 | 51 | 30 | 100 | 617 | 482 |
| Firefox + Hune's `browser.*` prefs, second half (56) | 74 | 56 | 22 | 107 | 626 | 509 |
| Firefox + Hune's other prefs (89: telemetry, updates, UI...) | 70 | 54 | 29 | 97 | 624 | 497 |

Reading:

- Three spare processes halve Hune's wake (181 to 97 ms) and navigation
  (132 to 70 ms) on the same binary and runner, for about 35 MB as is. Hune
  is then level with Floorp (91 and 67) on the same engine.
- With three spares, Hune's prefs cost nothing measurable any more:
  Firefox with all of them gives 74 and 57 ms, Firefox alone 71 and 67. No
  pref group beyond the prelaunch moves wake or navigation (all within a
  few ms of each other). No privacy or security pref costs time here.
- What is left between Hune (97, 70) and Firefox with Hune's prefs (74, 57)
  is the layer Hune and Floorp share or add (Floorp, without Hune's layer:
  91, 67): about 20 ms per wake, a few ms per navigation.

## 51120321580: Hune 1.0.3 against Firefox 162.0.1, 45 minutes

Start = first sample after the 3-minute warm-up, end = last sample.

| Metric | Hune start | Hune end | Per hour | Firefox start | Firefox end | Per hour |
| --- | --- | --- | --- | --- | --- | --- |
| Memory floor, all processes (MB) | 547 | 571 | +45 | 491 | 504 | +26 |
| Memory floor, parent (MB) | 397 | 420 | +45 | 358 | 370 | +24 |
| Memory as is, all processes (MB) | 683 | 711 | +25 | 646 | 666 | +36 |
| Browser window's own memory (MB) | 15.4 | 27.9 | +17 | 9.3 | 9.3 | 0 |
| History database (`storage/sqlite`, MB) | 5.4 | 11.1 | | 6.9 | 14.6 | |
| Ghost windows | 0 | 0 | | 0 | 0 | |
| Browser window nodes | 2495 | 2495 | | 2023 | 2023 | |
| Threads | 209 | 205 | | 234 | 229 | |
| Windows handles | 3128 | 3124 | | 2893 | 2889 | |
| CPU over a 10 s idle pause (% of a core) | 2.8 | 2.4 | | 2.1 | 1.8 | |
| Tab switch (ms) | 19.2 | 21.1 | | 24.0 | 22.6 | |
| Sleeping tab wake (ms) | 143 | 144 | | 50 | 50 | |
| Navigation (ms) | 105 | 106 | | 42 | 42 | |
| Ctrl+T (ms) | 8.9 | 8.9 | | 10.8 | 10.8 | |
| New tab (ms) | 71 | 69 | | 80 | 78 | |

Cycles in 45 minutes: Hune 1 661, Firefox 2 677. Processes: 9 and 10.
Tabs: Hune 20 (10 per space), Firefox 10. Hune's idle reclaim did not run.

Just before and just after a memory minimisation (5 rounds, ms):
Hune switch 31.8 / 24.6, navigation 45.6 / 69.5, Ctrl+T 8.2 / 8.0;
Firefox 13.9 / 23.5, 33.6 / 34.9, 12.7 / 13.4.

## 51150157905: Hune 1.0.3, 60 minutes, the browser window in detail

Nothing slows down (switch 20.5 to 21.5, wake 150 to 151, navigation 110 to
109, Ctrl+T 9.3 to 8.6, new tab 79 to 75 ms). Memory floor +30 MB an hour.
The browser window grows linearly with the cycles:

| Minute | Cycles | Browser window (MB) | of which detached nodes (MB) |
| --- | --- | --- | --- |
| 3 | 107 | 15.5 | 1.15 |
| 16 | 568 | 17.8 | 2.88 |
| 29 | 1 039 | 20.5 | 4.95 |
| 42 | 1 508 | 23.7 | 7.54 |
| 60 | 2 154 | 27.6 | 10.58 |

About 4.6 KB of detached nodes per cycle, about 1.7 KB of window memory per
tab closed (3 closed per cycle). The window's JS `XULElement`,
`HTMLElement`, `Array` and `Object` objects grow with them (+0.2 to +0.9 MB
each). Minimisation probe: switch 32.4 / 26.8, navigation 86 / 50, Ctrl+T
7.4 / 8.1 ms.

## 51165130398: Hune with one space, Firefox with Hune's prefs, 15 minutes

| | Wake (ms) | Navigation (ms) | Switch (ms) | Browser window (MB) |
| --- | --- | --- | --- | --- |
| Hune, one space | 196 to 192 | 144 to 143 | 29 to 30 | 14.1 to 15.6 (detached nodes 0.7 to 1.9) |
| Firefox + all 301 Hune prefs | 131 to 129 | 106 to 104 | 26 to 22 | 9.7 to 9.8 |

So the window growth is Hune's layer (Firefox with Hune's prefs stays
flat), and most of the wake and navigation gap is Hune's prefs.

## 51173456032: Firefox 162.0.1 with Hune's prefs by group, 6 minutes each

| Prefs added to plain Firefox | Wake (ms) | Navigation (ms) | Switch (ms) | New tab (ms) | Cycles in 6 min |
| --- | --- | --- | --- | --- | --- |
| none | 52 | 44 to 47 | 25 to 23 | 80 to 82 | 301 |
| privacy and tracking (14: `privacy.*`, `browser.contentblocking.category`, `network.cookie.*`) | 58 to 51 | 48 to 45 | 25 | 88 to 74 | |
| HTTPS-only (2: `dom.security.*`) | 52 | 43 to 48 | 23 to 21 | 71 to 70 | |
| process prelaunch (2: `dom.ipc.processPrelaunch.*`, one spare) | 95 to 98 | 75 to 74 | 25 to 28 | 77 to 76 | 251 |
| network (13: `network.*` except cookies) | 52 to 50 | 42 | 24 to 23 | 80 to 83 | |

Memory of one spare against Firefox's three: 8 processes instead of 10,
583 to 574 MB as is instead of 628 to 636; floors equal (475 to 488
against 481 to 492).

## Local, Thomas's PC, Hune 1.0.3, 30 minutes

663 cycles. Floor 557 to 563 MB (history +5.7 MB), browser window 15.0 to
15.6 MB, nodes 2495, threads 260 to 257, handles 3368 to 3367, no ghost
window. The machine was loaded (53 to 74 %): no latency from this run is
quoted.

## The closed-tab leak, narrowed (Thomas's PC, 2026-12-22 evening)

Counts, not timings, so the PC's load does not change them. 40 tabs taken
through one life each, closed, then 6 navigations, 3 s and three memory
minimisations; closed tabs still alive counted with `WeakRef` (scratch scripts, not
committed; Hune 1.0.3, Firefox 133.0.3 installed on the PC).

| Life of each tab | Hune 1.0.3 | Firefox 133 |
| --- | --- | --- |
| loaded in the background, closed | 0 / 40 | 17 / 40 |
| loaded, selected, left, closed | 40 / 40 | 40 / 40 |
| loaded, put to sleep, closed | 0 / 40 | not run |
| put to sleep, woken by selecting it, closed | 36 / 40 | not run |
| selected, Hune with every feature off (`hune.features.enabled` empty) | 0 / 40 | |
| selected, Hune with only `hune-theme` off | 0 / 40 | |
| selected, `ui.prefersReducedMotion` 1 | 0 / 40 | |
| selected, `hune.ui.animationMs` 0 | 37 / 40 | |

So a tab that was once selected stays alive after it closes, while
`hune-theme` runs and motion is allowed; Hune's own motion setting does
not matter. A heap snapshot shows no JavaScript path to the kept tabs:
something native holds them (a running transition or animation is the
lead). Firefox 133 keeps selected tabs too in this test, yet Firefox 162
stays flat over the full bench: the test is harsher than real use (each tab
closed 100 ms after it is left).

Then, still Hune 1.0.3 and the same count, with `hune-theme`'s sheet
(`hune.css`) taken off and its parts loaded back in halves, and extra CSS
or a `TabClose` handler added at run time:

| Change | Selected then closed, alive |
| --- | --- |
| no Hune sheet | 0 / 40 |
| `tokens.css`, `frame.css`, `topbar.css`, `sidebar.css`, `menus.css`, `compact.css` | 40 / 40 |
| `tokens.css` + `sidebar.css` | 0 / 40 |
| `tokens.css` + `frame.css` + `sidebar.css` | 40 / 40 |
| all of Hune's CSS, `transition: none` on every tab and its parts | 0 / 40 |
| all, no transition on `.tab-background` only | 39 / 40 |
| all, no transition on `.tab-close-button` only | 40 / 40 |
| all, no transition on both | 0 / 40 |
| all, the running animations of the tab cancelled before it closes | 40 / 40 |
| all, the tab's parts set to `transition: none` and flushed as it closes (the fix) | 0 / 40 (woken then closed: 0 / 40, was 36) |

The running transitions at close were the background's `background-color`
and the close button's `visibility` and `opacity`. Cancelling them is not
enough; taking the transitions off the parts before the tab leaves is.
That is `hune-theme/closing-tabs.ts`.

## After: 51197394664, the build of this branch against Floorp and Firefox, 20 minutes

Hune: the Windows package of `perf/104-uptime` at f7332ac4 (run
51195476101: three spares and the closed-tab fix), default scenario (two
spaces). Floorp 12.21.5 (Firefox 162.0) and Firefox 162.0.1 on the same
runner. Machine load 1 to 7 %. End values (median of the last third).

| Metric | Hune 1.0.3 (before) | Hune, this branch | Floorp 12.21.5 | Firefox 162.0.1 |
| --- | --- | --- | --- | --- |
| Sleeping tab wake (ms) | 143 to 151 | 91 | 68 | 52 |
| Navigation (ms) | 105 to 110 | 64 | 51 | 43 |
| Tab switch (ms) | 21 | 19 | 23 | 22 |
| Ctrl+T (ms) | 8.6 to 8.9 | 9.1 | 12.4 | 12.3 |
| New tab (ms) | 69 to 75 | 71 | 53 | 82 |
| Browser window's own memory, minute 3 to 20 (MB) | 15.5 to 18.5 | 14.9 to 15.0 | | |
| of which detached nodes (MB) | 1.15 to 3.41 | 0.65 to 0.65 | | |
| Memory floor, parent, per hour (MB) | +30 to +45 | +16 | +36 | +39 |
| Memory floor, all processes (MB, end) | 571 (45 min run) | 552 | 526 | 500 |
| Memory as is, all processes (MB, end) | 711 (45 min run) | 704 | 684 | 655 |
| Processes | 9 | 11 | 11 | 10 |
| Cycles in 20 minutes | about 700 | 869 | 993 | 1 170 |

"Before" is Hune 1.0.3 in runs 51120321580 and 51150157905 (same scenario,
other runners of the same kind: compare the order of magnitude, not the
last digit). The minimisation probe: Hune switch 20.1 / 29.3, navigation
48.3 / 59.2 ms; Floorp 16.1 / 16.9, 39.1 / 45.0; Firefox 13.8 / 20.5,
31.8 / 34.9.

Reading:

- The leak is gone: the browser window stays at 15.0 MB and its detached
  nodes at 0.65 MB over 869 cycles (about 2 600 tabs closed), where 1.0.3
  gained about 0.4 MB of detached nodes per 100 cycles.
- Wake and navigation are about 40 % faster than 1.0.3. Hune is still
  behind Floorp (23 ms per wake, 13 per navigation) and Firefox (39, 21):
  that is the layer, Hune's on top of Floorp's (Firefox with Hune's prefs is
  at 74 and 57 in 51186361700). Next: the same bench with Hune's features
  off in halves (`--also '{"hune.features.enabled": ...}'`).
- About 35 MB more as is than with one spare (51186361700, same binary and runner), for the two
  extra spare processes.

## 51209669540: which layer, Hune's or Floorp's (this branch, one space, 6 minutes)

The build of this branch (51195476101), Hune's features or Floorp's turned
off with `hune.features.enabled` (the loader's list; `static` features
stay). Machine load 5 to 6 %. Start and end medians.

| Features on | Wake (ms) | Navigation (ms) | Switch (ms) | Ctrl+T (ms) | New tab (ms) | Memory as is (MB) |
| --- | --- | --- | --- | --- | --- | --- |
| all | 93 to 94 | 68 to 62 | 20 to 17 | 8.7 to 8.6 | 70 to 66 | 658 to 649 |
| Floorp's only (the 15 `hune-*` off) | 75 to 77 | 51 to 54 | 27 to 28 | 16.9 to 18.5 | 52 to 60 | 585 to 636 |
| Hune's only (Floorp's 10 off) | 88 to 91 | 58 to 62 | 19 to 17 | 8.4 to 8.5 | 68 to 66 | 594 to 650 |
| none | 73 to 75 | 50 to 54 | 36 to 27 | 15.9 to 16.6 | 51 to 53 | 605 to 607 |

Reading: Floorp's features cost nothing here. Hune's cost about 17 ms per
wake, 8 per navigation and 14 per new tab, and buy back 10 ms per tab
switch and 8 per Ctrl+T (the launcher is faster than a new tab). Which of
the 15, below.

## 51216010770 and 51222749456: which of Hune's features (this branch, one space, 6 minutes)

Each run has its own baseline: these two runners were slower than the one
above (baseline wake 114 and 139 ms), so compare inside a run only. Start
and end medians, ms. Machine load 2 to 20 %.

| Run | Features off | Wake | Navigation | Switch | New tab |
| --- | --- | --- | --- | --- | --- |
| 51216010770 | none (baseline) | 124 to 114 | 81 to 76 | 28 | 86 to 99 |
| 51216010770 | `hune-copy`, `hune-glance`, `hune-launcher`, `hune-media` | 132 to 123 | 99 to 85 | 32 to 30 | 97 to 94 |
| 51216010770 | `hune-menus`, `hune-mods`, `hune-pages`, `hune-privacy` | 117 to 115 | 83 to 78 | 28 | 93 to 87 |
| 51216010770 | `hune-site`, `hune-space-theme`, `hune-spaces`, `hune-split` | 116 to 115 | 77 to 79 | 28 to 24 | 87 to 100 |
| 51216010770 | `hune-tabs`, `hune-theme`, `hune-zoom` | 98 to 100 | 72 to 71 | 21 to 28 | 79 to 86 |
| 51222749456 | none (baseline) | 143 to 139 | 96 to 94 | 35 to 33 | 118 to 103 |
| 51222749456 | `hune-tabs` | 141 to 138 | 109 to 86 | 33 to 30 | 101 to 106 |
| 51222749456 | `hune-theme` | 115 to 112 | 82 to 76 | 27 to 26 | 84 to 99 |
| 51222749456 | `hune-zoom` | 120 to 126 | 83 to 81 | 33 to 32 | 93 to 100 |

Reading: the cost is in `hune-theme` (about 27 ms per wake and 18 per
navigation on that runner), with `hune-zoom` second and within the noise.
`hune-theme` is Hune's look (its style sheet, `hune.css`) and the scripts
around it. Its sheet holds 37 `:has()` selectors; one of them,
`:root:has(#tabbrowser-tabs .tabbrowser-tab[selected][busy])` (the loading
gust, `misc.css`), hangs on the `busy` attribute of every tab, which changes
at every load. Priced next by deleting rules at run time (`--drop-css`).

Run 51239408446 (this branch, one space, 6 minutes, load 2 to 22 %) tried
that with `--drop-css`, which deletes the window's rules through
`InspectorUtils.getAllStyleSheets`:

| Rules deleted | Rules found | Wake (ms) | Navigation (ms) | Switch (ms) |
| --- | --- | --- | --- | --- |
| none | | 92 to 93 | 70 to 67 | 21 |
| text `[selected][busy])` | 0 | 96 to 85 | 72 to 64 | 21 to 19 |
| text `:has(` | 40 | 90 to 92 | 67 | 20 to 19 |
| text `hune-spin` | 0 | 89 | 66 | 21 to 21 |

Hune's own sheet is loaded with `windowUtils.loadSheetUsingURIString` and
is not among the sheets that call returns: the 40 rules found are
Firefox's and Floorp's, and deleting them changes nothing. So this run
prices Firefox's `:has()` rules (nothing), not Hune's: what in `hune-theme`
costs the 20 ms per wake is still to find (its sheet in halves needs a
build, or a way to reach that sheet from the bench).

### The wake cost of `hune-theme`, profiled (Thomas's PC, 2026-12-23 07:30 to 07:55)

A local package of this branch (with the start change above), 40 wakes of
a sleeping tab then 40 navigations, Gecko profiler on the parent's main
thread (1 ms samples, CPU per sample), Hune's sheet (`hune.css`) taken off
and its parts loaded back but one at run time (`windowUtils`), load about
20 %. Style computation of the browser window, ms for the 40 moves:

| Hune's sheet | Wakes | Navigations |
| --- | --- | --- |
| all (six runs) | 463 to 621 (median about 525) | 83 to 118 (median about 102) |
| none | 287 | 51 |
| all but `misc.css` (three runs) | 388, 428 | 38, 47 |
| all but `frame.css` | 375 | 66 |
| all but `sidebar.css` | 420 | 93 |
| all but `topbar.css` | 425 | 96 |
| all but `folders.css` and `compact.css` | 439 | 97 |
| all, without the loading gust's `:root:has(... [selected][busy])` rule (two runs) | 463, 491 | 79, 61 |

Reading:

- On the parent, Hune's whole sheet costs about 6 ms of style per wake
  and 1.3 per navigation, its scripts about 5 ms per wake (sum of the
  samples with a frame of Hune's layer: 205 ms for the 40 wakes). The 17 to
  27 ms the runner gave per wake with `hune-theme` off are not all on this
  thread: the feature also sets what web pages see (Hune's colours and
  scheme), and its cost there is not profiled here.
- `misc.css` is the most expensive part per navigation (more than half of
  the sheet's style time); its `:has()` on the tabs' `busy` state accounts
  for about a third of that (1 ms per wake, under 1 per navigation).
  Replacing it with an attribute set from script is possible but buys
  about 1 ms: not done.

## Start-up (#270): first launch and later launches

`hune/perf-aged-profile.ts --levels first,fresh` (the endurance job with
`startup = true`): "first" is a profile never started, new for every
round (a new user's first launch); "fresh" is the same profile once
started and closed (every later launch). Medians of 5 rounds, ms from the
process start. Window ready: Marionette can drive the window
(`gBrowser` and its tabs exist); session restored: Gecko's own clock;
first tab usable: the selected tab has stopped loading. Two runs, two
runners: compare inside a run.

| Run | Browser | Launch | Window ready | Session restored | First tab usable | Idle memory (MB) | Shutdown |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [51249107023](https://github.com/hune-browser/hune/actions/runs/51249107023) | Hune 1.0.3 | first | 3384 | 1590 | 3392 | 591 | 472 |
| 51249107023 | Hune 1.0.3 | later | 1948 | 1081 | 1952 | 531 | 239 |
| 51249107023 | Firefox 162.0.1 | first | 2457 | 1245 | 2407 | 520 | 497 |
| 51249107023 | Firefox 162.0.1 | later | 1271 | 532 | 1279 | 486 | 214 |
| [51244026447](https://github.com/hune-browser/hune/actions/runs/51244026447) | Hune, this branch | first | 3033 | 1204 | 3042 | 623 | 561 |
| 51244026447 | Hune, this branch | later | 1518 | 760 | 1546 | 562 | 286 |
| 51244026447 | Firefox 162.0.1 | first | 2482 | 1131 | 2486 | 531 | 523 |
| 51244026447 | Firefox 162.0.1 | later | 827 | 427 | 833 | 544 | 278 |
| 51244026447 | Floorp 12.21.5 | first | 5270 | 1286 | (never) | 788 | 738 |
| 51244026447 | Floorp 12.21.5 | later | 5549 | 965 | (never) | 572 | 520 |

Reading:

- Hune starts 0.6 to 0.7 s after Firefox on a later launch (1.5 to 1.8
  times its time) and 0.5 to 0.9 s after it on a first launch. The session
  is restored 0.3 to 0.5 s later: the gap is before the window is drawn,
  in what Hune's layer does at start.
- Floorp is not comparable here: its first run opens its own pages (3 tabs,
  2 of them asleep) and its selected tab never reports a finished load in
  this harness, so it waits its full 15 s. Its session-restored time (965
  to 1286) is the figure to read.
- Between 1.0.3 and this branch the runners differ (Firefox's later launch
  827 against 1271 ms): no before/after can be read across these two runs.

Which part costs the start (run
[51253855834](https://github.com/hune-browser/hune/actions/runs/51253855834),
this branch's build, later launch, 5 rounds each; features turned off with
`hune.features.enabled`, `static` ones kept):

| Hune's features on | Hune window ready | Hune session restored | Firefox window ready (same job) |
| --- | --- | --- | --- |
| all | 1452 | 816 | 1068 |
| Floorp's only (the 15 `hune-*` off) | 1434 | 731 | 1086 |
| Hune's only (Floorp's 10 off) | 1511 | 705 | 1034 |
| none | 1107 | 612 | 984 |

Reading: with no feature Hune starts within about 100 ms of Firefox. Any
one set of features (Hune's or Floorp's) costs about 330 ms, and both
together cost the same: the price is in loading features at all (the
loader, its bundle and the libraries every feature shares), not in one
feature. Next: a Gecko profile of a later launch (`hune/idle-probe.ts
--warm 75 --gecko-profile`) to name what the loader spends those 330 ms
on; nothing changed for the start in this PR.

### Where the start goes: a Gecko profile of a later launch

Thomas's PC, 2026-12-23 06:30, load about 20 %: the build of this branch
(51195476101), `hune/idle-probe.ts --warm 25 --gecko-profile`, parent main
thread, 2 ms samples, from the process start to 1.3 s (the first page is
in by then). The profile is not committed (14 MB); the scripts that read it
are described here. One run on a PC in use: proportions, not a timing.

- 1 248 ms of samples, 220 ms of them with a frame of Hune's or Floorp's
  layer (`chrome://noraneko`, `resource://noraneko`, `resource://hune*`).
- Most of the layer's own time is in the features' `init`, run one after
  the other after the session store is ready (`initializeModules`, 74 ms),
  and under them SolidJS (`createRoot`, `runUpdates`) and i18next
  (`translate`, 16 ms).
- Largest single items, by the deepest script frame: `hune-theme`'s
  icons-only motion reading the sidebar's width at start (`width`, 26 ms:
  it lays the whole window out early), Floorp's workspace tab menu
  choosing its access key while the menu is closed
  (`getWorkspaceMenuAccessKey`, 20 ms: it reads the style of every row of
  the closed tab menu each time the menu changes during start), the loader's
  `preload` (12 ms), `hune-theme`'s `init` (10 ms), Floorp's spaces Sync
  controller (10 ms).
- The features are 44 module scripts of `browser.xhtml`
  (`chrome://noraneko/content/core.js`, then `assets/js/*.js`), and every
  one of them is compiled again at every launch (`ScriptCompileOffThread`
  markers, 491 to 756 ms after the process start): Firefox's own chrome
  scripts come from its startup cache; module scripts of a chrome document
  do not. Off the main thread, but the features wait for it. This, and not
  one feature, is the fixed cost that any set of features pays.

What came of it, measured the same way (two profiles of each build,
alternated, same PC, same hour; ms of parent main-thread samples to 1.3 s):

| Build | `hune-theme` icons-only motion, `width` | `HuneTheme` init | all features' `init` (`initializeModules`) | Floorp's workspace menu key |
| --- | --- | --- | --- | --- |
| this branch before (51195476101), two profiles | 26, 24 | 52, 38 | 74, 58 | 20, 14 |
| with the change below (local package), two profiles | 6, 6 | 22, 20 | 42, 34 | 20, 16 |

- **Kept**: `hune-theme/icons-motion.ts` no longer reads the sidebar's width
  when it starts; its resize observer reads it once the first layout is
  done (until then a switch of the icons-only mode does not slide, which a
  starting window already did not do). About 20 ms less of main thread per
  window start, nothing visible changes.
  On one CI runner, both builds in the same job, alternated (run
  [51267236682](https://github.com/hune-browser/hune/actions/runs/51267236682):
  before = build 51195476101, after = build 51265787271 of this branch;
  5 rounds each, Firefox 162.0.1 measured in every pass as the control):

  | Pass | Build | Later launch: window ready | Session restored | First launch: window ready | Session restored | Firefox later launch, same pass |
  | --- | --- | --- | --- | --- | --- | --- |
  | 1 | before | 1660 | 853 | 2927 | 1322 | 1030 |
  | 2 | after | 1331 | 760 | 2997 | 1249 | 825 |
  | 3 | before | 1383 | 797 | 2966 | 1351 | 1014 |
  | 4 | after | 1399 | 757 | 2866 | 1373 | 1303 |

  Session restored on a later launch: 853 and 797 before, 760 and 757
  after (about 65 ms earlier, both pairs). Window ready and the first
  launch move within the runner's own noise (Firefox's control moves by
  up to 480 ms between passes): the change is measured in the profiles
  and in the session-restored time, not claimed beyond that.
- **Tried and dropped**: deferring Floorp's workspace menu key to the end
  of the window's start. Its updates run after that point (the features
  start after the session store is ready), so nothing moved (20 and 16 ms
  after, against 20 and 14); and moving them later still would break
  Floorp's own tests, which expect the key to follow a closed menu at once.
- **Kept instead**: while the tab menu is closed, the workspace key checks
  the other rows by their attributes only (`hidden`, `collapsed`) and reads
  their style as the menu opens (`popupshowing`, `popupshown`), where a row
  hidden by CSS is seen again. Floorp's tests keep their order: the key
  still follows a closed menu at once, and its CSS check runs once it opens.
  Profiles, same procedure, a local package of each: the key's time at start
  20, 16 and 14 ms before (three profiles), none after (two); the layer's
  samples 238, 246, 218 ms before, 220 and 214 after.
- **Not touched here** (done since: `start.md`, "The features come from the
  startup cache"): the 44 module scripts compiled at every launch. Cutting
  that cost means loading the features in a way Gecko caches (its startup
  cache keeps system modules and classic chrome scripts, not the module
  scripts of a document): a change to how Floorp's loader works, for later.


## What these figures do not prove

- Nothing about real sites, video, extensions (uBlock Origin was not
  installed), days of uptime or a visible window (#184).
- One runner per run: a gap smaller than about 15 % between two runs is
  noise.
