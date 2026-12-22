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

## What these figures do not prove

- Nothing about real sites, video, extensions (uBlock Origin was not
  installed), days of uptime or a visible window (#184).
- The leak of the browser window is measured and narrowed to `hune-theme` with motion on; the object that holds the tabs is not found yet.
- One runner per run: a gap smaller than about 15 % between two runs is
  noise.
