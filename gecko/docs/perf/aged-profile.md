# Does Hune slow down as its profile ages? (issue #203, first pass)

Measured with `hune/perf-aged-profile.ts` on a GitHub Windows runner (headless,
one runner per run, medians of 3 rounds, milliseconds unless noted). Runner
figures only: never mix them with a desktop PC's.

## Method

The browser is started on an empty profile and fed through Marionette with
PlacesUtils, from made-up data only (no real profile is read), level after
level, so each level is the previous one plus more use. Each level is saved
closed, copied for every round and started again.

| Level | Visits (pages) | Bookmarks (folders of 50) | Icons | Tabs (sleeping, folders of 10) |
| --- | --- | --- | --- | --- |
| fresh | 0 | 0 | 0 | 1 |
| 10k | 10 000 (2 000) | 1 000 | 1 000 | 20 |
| 50k | 50 000 (10 840) | 5 000 | 3 000 | 60 |
| 200k | 200 000 (40 840) | 5 000 | 5 000 | 150 |

`-stale` is the same profile before Places recalculated the frecency of what
was just written (what an import leaves, #170). Measured per run: window ready
(process start to a Marionette-ready window), session restored (Gecko's own
clock), first usable tab, a new tab (first, then warm) and its links, the
top-sites query behind them, Ctrl+T (key to the quick search open), address bar
suggestions (first row, done, no match), the history and bookmark queries of
the command palette as it makes them, idle memory (sum of `requestProcInfo`
over all processes, 10 s after the tab is usable) and shutdown. "First paint"
is not reported: headless Gecko does not record it.

Run: Actions, "Browser bench", `aged` (optionally `hune_run`: take Hune from a
Windows build run instead of a release). It is not a QA check and not in
`qa-presets.ts`: it is slow and standalone, so no normal run changes.

## What scales with the profile (static review)

| Where | Cost | Before first paint? |
| --- | --- | --- |
| New tab links, `hune/chrome/pages/newtab.js` `topSites()` | `recalculateSomeFrecencies()` (one chunk of the stale frecencies) plus Firefox's top-sites SQL, 5 results | no, async after the page loads |
| New tab icons, `markDark()` | one favicon lookup per link, at most 5 | no |
| Background icon fetch, `HuneFavicons.autoFetch` | reads up to 20 000 bookmarked places, then one favicon lookup per place, one at a time (O(bookmarks)); once a day, 60 s after the window opens | no |
| History page, `history.js` | paged `LIMIT/OFFSET` | no, own page |
| Palette history search, `command-palette/history-provider.ts` | synchronous `executeQuery` on the main thread, 7-day window, `maxResults` 10, only when typing | no |
| Palette bookmark search, `bookmark-provider.ts` | `PlacesUtils.bookmarks.search(text)`: scans all bookmarks, no limit, only when typing | no |
| Ctrl+T launcher, `hune-launcher` | an attribute and a focus, no read. Suggestions are Firefox's address bar | no |
| Tabs, folders, spaces: `hune-tabs`, `hune-theme` (`relabel`, `sleeping-titles`), `tab-auto-unload`, `workspaces` | O(tabs) at start and on every tab event | partly: they run when the window opens |
| `hune-pages` (hooks every tab browser) | was one content process per sleeping tab: see below | yes, at session restore |

Prefs that already bound the runtime: session written every 60 s (Firefox 15 s),
restore on demand, `browser.newtab.preload` off.

## Result 1: Hune 1.0.1 (the release), before the fix

| Profile | Window ready | Session restored | Idle memory (MB) | Shutdown |
| --- | --- | --- | --- | --- |
| fresh | 1967 | 884 | 527 | 217 |
| 10k | 2293 | 1346 | 1019 | 274 |
| 50k | 3591 | 2296 | 1887 | 472 |
| 200k | 6737 | 4610 | 3924 | 1028 |
| Firefox 162, 200k | 1427 | 710 | 447 | 224 |

Hune grew with the number of tabs (150 sleeping tabs: 3.9 GB, 6.7 s); Firefox
did not (about 500 MB, 1.4 s, same tabs, same folders). Cause found, not a
guess: `hune-pages/index.ts` read `tab.linkedBrowser` on every `TabOpen`, and
`gBrowser.browsers` at start. For a sleeping tab that getter builds the browser
and starts a content process: 40 sleeping tabs gave 43 processes, about 22 MB
each, against 6 for Firefox (local run, same seeded profile; the stack of the
insertion is `hookBrowser`, `linkedBrowser`, `#insertBrowser`). Every session
restore and every sleeping tab opened from a folder woke up.

## Result 2: the fix (build of this PR)

`hune-pages` hooks a sleeping tab when its browser is inserted
(`TabBrowserInserted`), not at `TabOpen`, and skips pending tabs at start.

| Profile | Window ready | Session restored | First tab usable | New tab | Top sites | Ctrl+T | Bar, first row | Bar, done | Bar, no match | Palette bookmarks | Idle memory (MB) | Shutdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fresh | 921 | 549 | 923 | 43.1 | 0.5 | 5.7 | 30.5 | 79.9 | 70.6 | 0.3 | 532.8 | 200 |
| 10k | 877 | 552 | 880 | 49.3 | 2.2 | 6.2 | 32.8 | 89.9 | 76.8 | 4.5 | 436.2 | 160 |
| 50k-stale | 985 | 563 | 988 | 53 | 3.4 | 7.1 | 37.8 | 95.5 | 94.2 | 32.8 | 570.6 | 227 |
| 50k | 1481 | 1016 | 1483 | 50.4 | 3.8 | 6.7 | 37.5 | 94.5 | 98.1 | 30.9 | 571.1 | 182 |
| 200k-stale | 1074 | 644 | 1076 | 58 | 2.6 | 7.9 | 52.8 | 113.2 | 137.8 | 32.3 | 586.3 | 281 |
| 200k | 1434 | 931 | 1437 | 61.1 | 3 | 7.3 | 58.1 | 115.6 | 161.3 | 251.8 | 574.4 | 292 |

Same runner, Firefox 162 on the same profiles: window ready 737 (fresh) to 827
(200k), idle memory about 520 MB, address bar done 93 to 103 ms.

| Profile | Window ready before / after | Idle memory (MB) before / after |
| --- | --- | --- |
| 10k, 20 tabs | 2293 / 877 | 1019 / 436 |
| 50k, 60 tabs | 3591 / 1481 | 1887 / 571 |
| 200k, 150 tabs | 6737 / 1434 | 3924 / 574 |

Processes at start: 4, with 149 of 150 tabs sleeping. Before: the v1.0.1
release; after: a build of `main` plus this fix.

## Verdict

1. The slowdown that grows with time is real and Hune's: sleeping tabs were
   not sleeping. It grows with the tabs and folders kept open (and restored at
   every launch), not with history. Fixed in this PR: 150 tabs went from 6.7 s
   and 3.9 GB to 1.4 s and 0.57 GB.
2. History alone (fresh to 200k visits, 40k pages, 5k bookmarks): what remains
   is small and mostly the runtime's: address bar suggestions 80 to 160 ms
   (Firefox 70 to 105), new tab 43 to 61 ms. `places.sqlite` is 5 MB fresh, 10
   MB at 50k, 31 MB at 200k; favicons 5.5 MB.
3. Hune-side costs that do scale with the profile, not fixed here (small or off
   the first paint): the palette's bookmark search (0.3 ms fresh, 250 ms at 5k
   bookmarks, only when typing), the palette's synchronous history query (grows
   with the 7-day window; 0.3 ms on this data), the daily icon pass
   (O(bookmarks), 60 s after start), top sites (0.5 to 3 ms).
4. Window ready still gains 0.5 s between fresh and 200k (921 to 1074 stale,
   1434 settled; noisy on a runner) against 0.1 s for Firefox. This profile
   mixes history, bookmarks and 150 tabs in folders: the next pass should
   separate them (history only, tabs only), with more rounds.

## Suggestions, not changes (runtime settings)

- `places.history.expiration.max_pages` caps the pages a profile keeps (its
  default depends on the PC's memory; about 40 000 here, which the 200k level
  reaches). Lowering it bounds `places.sqlite` and the address bar's work.
  `browser.urlbar.maxRichResults` (default 10) also bounds suggestions.
- Hune already writes the session every 60 s and restores on demand.
- Not measured yet: an imported profile with a long stale frecency queue on a
  real PC, Places' idle-daily maintenance, and a browser left open for days.
