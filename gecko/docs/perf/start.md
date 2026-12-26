# Start-up: what a window waits for before it shows (issue #357, part of #270)

The figures before it are in `uptime.md`, "Start-up (#270)". How a window
loads its features is the section "The features come from the startup cache";
the rest of this page leaves that alone.

## How it is measured

`hune/perf-start.ts` starts several builds in turn, round after round, on
the same machine: a first launch, later launches, new windows, and later
launches with the bookmarks bar always on. It reads the start-up recorder
(`hune-theme/startup-frames.ts`):

- **shown**: the first frame with the bars;
- **texts and icons in**: the frame from which the fonts, the address
  field's text and the tabs' icons are all there;
- **first frame incomplete**: 1 when something of these came after "shown";
- **in place** (new windows): the frame from which nothing moves any more.

Read them together: a window that shows sooner but bare, or in the wrong
layout, has gained nothing.

**Both builds need the same recorder.** The one of 1.0.4 does not note the
texts and icons: against such a build the table leaves these lines empty.
A first version of this tool counted it as complete, and a bench against 1.0.4
(run 51616934264) wrongly read as if the texts had only started to come late.

On CI, two builds alternated on one runner:
`gh workflow run hune-bench.yml -f endurance=true -f startup=true -f hune_run=<run> -f hune_run_b=<run> -f rounds=10`.

## What changed

- **The bookmarks bar always on.** Firefox fills that bar in its idle start
  tasks (`PlacesUIUtils.unblockToolbars`), and the window waits for the bar
  (`hune-ready`, #260): everything came with it. It is filled as the theme
  starts (`hune-theme/topbar.ts`). Such a window also waits for the tabs' icons,
  250 ms at most. Firefox's easing of the bar's height is off while the window
  starts (`theme/topbar.css`): it began in 33 launches of 48 on CI, 191 ms at the
  least before the window showed.
- **The first frame's texts.** The bars showed before the interface's font,
  1.0.4 included, on every first launch and most later ones: it was fetched at
  its first use. The fonts and the tab list's icons are fetched as the first
  window opens (`hune-theme/early.ts`), and a window does not show while a font
  is on its way (`hune-theme/topbar.ts`, face by face: the font set's own status
  also says "loading" for a face already in Gecko's cache). Each window also
  asks those fonts itself before it looks (`askFirstFonts`): see "The New tab
  row's shortcut" below. It shows after 1.5 s at most, as before.
- **The address field's text** is asked as `hune-theme/layout.ts` loads: the
  first visible frame could name the search engine ("Search with ..."), then
  took Hune's plain text.
- **"Style sheet rebuilt"**, Floorp's status message, no longer shows over the
  page as a window starts (`chrome-css/service.tsx`).

`startup-frames` asks the fonts and the address field's own text in the first
frame of every launch and of three new windows, and the tabs' icons too with the
bookmarks bar on, the only window that waits for them.

## Figures

One CI runner, 10 rounds, 9 minutes
([51629891024](https://github.com/hune-browser/hune/actions/runs/51629891024)):
before = `main` with only the new recorder (run 51625243167), after = this
change (run 51629285452). Medians and ranges, ms from the process start (from
the call for a new window); the last column is the median of the differences,
round by round.

| | before | after | difference |
| --- | --- | --- | --- |
| Later launch: shown | 837 (795-934) | 874 (839-904) | **+45, later in 8 of 10** |
| Later launch: texts and icons in | 871 (835-937) | 874 (839-904) | -9, sooner in 6 of 10 |
| Later launch: document loaded | 479 (395-550) | 490 (478-541) | +10, later in 8 of 10 |
| Later launch: first frame incomplete | in 6 of 10 | none | |
| First launch: shown | 1575 (1486-1723) | 1572 (1461-1626) | -7, sooner in 5 of 10 |
| First launch: texts and icons in | 1770 (1536-1920) | 1572 (1461-1626) | -177, sooner in 8 of 10 |
| First launch: session restored | 1194 (1127-1260) | 1196 (1120-1231) | +15, later in 6 of 10 |
| First launch: first frame incomplete | in 10 of 10 | none | |
| New window: shown | 534 (510-556) | 525 (391-559) | -4, sooner in 7 of 10 |
| New window: in place | 534 (510-556) | 525 (501-559) | -4, sooner in 7 of 10 |
| Bookmarks bar always on: shown, complete | 1488 (1324-2256) | 1112 (924-1323) | **-411, sooner in 10 of 10** |
| Bookmarks bar always on: session restored | 745 (703-1523) | 757 (745-1168) | +9, later in 7 of 10 |

**What got worse: the bars of an ordinary later launch show about 40 ms
later.** They now come with their texts, at the moment the texts came before:
the work of the font is done before the first frame instead of after it. Two
local benches gave +8 and +16 ms.

**In one round of 10, new windows showed 110 ms before they were in place**
(391, then 501 ms). That was not reproduced on `main`, whose largest gap on CI
was 17 ms (run 51623711406, 8 rounds).

**The first new window after a launch.** The early fetch alone did not cover it:
its first frame lacked a font in 2 of 24 passes of `startup-frames` on CI
([51635237228](https://github.com/hune-browser/hune/actions/runs/51635237228)),
and in 47 of 50 such windows on a busy laptop. With the wait, in none of 50. The
wait came after the bench above, which was not run again. What it costs that
window is not settled: the median went from 1071 to 1194 ms in one series of 30
starts, and from 946 to 939 ms in one of 20, with ranges over 800 ms wide.

**The New tab row's shortcut.** That wait was not enough: with this change
assembled with the other work of 1.0.5, `startup-frames` failed 9 times of 24
on CI ([51654867228](https://github.com/hune-browser/hune/actions/runs/51654867228)),
always a new window showing with JetBrains Mono loading. The wait only saw the
fonts already asked for. The one element of the first frame in JetBrains Mono is
the shortcut of the New tab row
(`#vertical-tabs-newtab-button[hune-keys]::after`, "Ctrl+T", transparent until
hover): its rule matches once the sidebar is expanded, which came after the
window showed (about 35 ms after `hune-ready` here), so the face was still
"unloaded" when the gate looked. Each window now asks the bars' fonts before the
gate. Local, headless, a new window: the face was not there in the first frame
in 12 of 12 and 20 of 20 before, 0 of 20 after; shown 352 ms after the call
before (median of 12, 332 to 390), 336 after (20, 317 to 400): no cost that this
measure can tell. `startup-frames` now also counts a face of the bars that was
not asked for yet as missing, so it fails on every such window rather than when
the load is caught in flight.

## Tried and dropped

- **Lepton's sheets out of the script** (2.1 MB of text, for dev builds
  only). It is not what delays the texts: they come after the first frame with
  it as without it. But the theme then starts before Firefox gives a new
  window its sidebar: the window shows a 27 px strip, then jumps (19 windows
  of 20). Once in place, that window gains little: 3 ms in one bench of 9
  rounds, 26 in one of 12, and nothing once it waits for its sidebar. Left as
  it is on `main`.
- Floorp's texts in one language instead of 30, and Places asked earlier
  whether the bookmarks bar has bookmarks: no measurable gain.
- Every window waiting for the font: the interface shows later, and the texts
  no sooner.

## Small tries, 25 December 2026

One rule, written before the measures: kept if a start is 15 ms sooner at least,
in 8 rounds of 10. One change is kept.

**The bars' fonts are loaded once.** The face fetched as the window opens
(`early.ts`) was in Gecko's font cache when the theme began, but the theme's own
face did not find it there and read the file again, while the window was ready
but for its fonts. Gecko's cache tells a width written from one left out, and a
face made by a script always has one: `font-stretch: normal` in
`theme/frame.css` and `theme/tokens.css` makes them the same font
(`first_paint_test.ts`).

Every figure is a difference with `main`, round by round, in ms, then the rounds
where it is sooner. Each idea is `main` with that change alone.

The fonts' gain is about 35 ms: the same build measured again already moves by
-15 ms, and against it, paired over the 30 rounds, a later launch shows 35 ms
sooner, in 24 (per runner -52, -35, -22).

Later launches and new windows, three CI runners, 30 rounds, each the median of
3 launches
([51681777711](https://github.com/hune-browser/hune/actions/runs/51681777711)):

| | the same build again | **fonts once** | fonts once, bookmarks asked sooner | Lepton's text out | palette at its first use | the four |
| --- | --- | --- | --- | --- | --- | --- |
| Later launch: shown (743 on `main`) | -15, 18 | **-48, 24** | -37, 27 | -25, 24 | -17, 22 | -51, 26 |
| of which from the theme's start (128) | -6, 22 | -43, 29 | -44, 30 | +1, 12 | -2, 17 | -43, 30 |
| Later launch: session restored (619) | -5, 17 | -5, 18 | -4, 17 | -26, 26 | -10, 22 | -13, 20 |
| Later launch: document loaded (375) | -3, 17 | -4, 16 | +4, 13 | -19, 23 | -11, 20 | -17, 20 |
| New window: shown (402) | -2, 16 | -9, 16 | -4, 16 | +8, 12 | -26, 21 | -16, 19 |
| New window: in place (403) | -4, 17 | -9, 17 | -4, 16 | +6, 12 | -27, 25 | -16, 20 |

First launches, and Lepton's text on top of the fonts, two CI runners, 20 rounds,
each the median of 2 launches
([51692078604](https://github.com/hune-browser/hune/actions/runs/51692078604)):

| | the same build again | fonts once, bookmarks asked sooner | fonts once, Lepton's text out |
| --- | --- | --- | --- |
| First launch: shown (1295) | -9, 11 | -78, 17 | -13, 13 |
| First launch: session restored (930) | -3, 10 | **+85, 2** | +9, 10 |
| First launch: document loaded (744) | -9, 11 | **+109, 0** | +9, 9 |
| Later launch: shown (699) | -10, 13 | -46, 18 | -43, 16 |
| Later launch: session restored (575) | -6, 11 | +1, 10 | -14, 13 |
| Later launch: document loaded (355) | -3, 10 | -7, 11 | -3, 11 |
| New window: shown (379) | -9, 16 | -6, 12 | **+21, 4** |
| New window: in place (379) | -7, 15 | -6, 13 | **+21, 4** |

The fonts alone were not measured on a first launch: both builds above have them.

The four together, one runner, 8 rounds, one launch each (51681777711), all in ms:
bookmarks bar always on, shown -67 (7 of 8), session restored -47 (8), document
loaded -29 (5); first launch, shown -78 (5), session restored +192 (0), document
loaded +219 (1).

Dropped:

| Idea | Why |
| --- | --- |
| Lepton's text out of the script of a release build (2.1 MB that only a dev build reads), with a new window that waits for its sidebar | passes the rule on its own, but gives nothing more once the fonts are loaded once, and a new window comes 21 ms later |
| The bookmarks bar's bookmarks asked for as the theme loads | nothing more than the fonts; on a first launch the session is restored later |
| The command palette loaded at its first use | 22 rounds of 30, under the rule, and the first F2 of a window then waits for the script; a new window gains 27 ms in 25 of 30: worth taking up again |
| Hune's words in one language instead of 12 (measured with none at all: the most it can give) | +30, sooner in 7 of 20 |
| Floorp's dialog page not loaded with the window (the most it can give) | -17, 13 of 20 |

The last two lines are from a first bench, 20 rounds of one launch, whose noise
was large (the same build again: +1, 10 of 20). The others there: Lepton -26, 11;
fonts and bookmarks -31, 11; no palette at all -26, 14; Lepton, fonts and
bookmarks -32, 13
([51675137822](https://github.com/hune-browser/hune/actions/runs/51675137822)).

## The features come from the startup cache

A Gecko profile (1 ms samples) of a later launch against Firefox 162.0.1:

- Floorp starts the features with an **async module script** in
  `browser.xhtml`, whose chunks are fetched with `import()`. Gecko's startup
  cache keeps neither: 44 scripts compiled again per launch and per window.
- That compile is off the main thread. What stops the main thread is
  Firefox's `browser.js`: it imports modules into the window with
  `ChromeUtils.importESModule(..., { global: "current" })`, which **waits for
  every module still being fetched in that window** (`SpinEventLoopUntil
  importESModule for current global`: 65 ms in Hune, none in Firefox). A
  build whose chunks were cached but which kept the async script still waited
  79 ms: one pending module is enough.

`hune/startup-loader.ts`, a step of `package.ts`, gives the packaged
`browser.xhtml` a classic script (`hune/chrome/startup/startup.js`) that
imports the features with `importESModule` in the window's load event, after
Firefox's own handler; the built chunks import theirs the same way. No module
is ever pending. Floorp's sources are not touched for it; dev and test builds
keep Floorp's loader. The step throws if the built files are not what it
expects: an `import()` it did not rewrite, whatever its form, a top-level
`await` (`importESModule` refuses it) or a style sheet among the built scripts
(only Vite's own loader links those). `zoom-relaunch` checks that the features
are in the startup cache and that a window started from it takes the wheel and
the keys. The text of Lepton's sheets, which only a dev build reads, leaves the
release build (`designs/utils/css.ts`). On its own it gained nothing (above); with
this loader it was not measured apart: the figures below have both.

One CI runner, both builds alternated, 14 rounds
([51915923919](https://github.com/hune-browser/hune/actions/runs/51915923919)):
before = `main` at 5ca246b6 (run 51913745986), after = this change on it (run
51915272704). Medians and ranges, ms from the process start (from the call for
a new window); the last column is the median of the differences, round by round.

| | before | after | difference |
| --- | --- | --- | --- |
| Later launch: shown, complete | 905 (867-951) | 837 (803-1087) | **-52, sooner in 11 of 14** |
| Later launch: session restored | 805 (754-854) | 738 (692-989) | -46, sooner in 12 of 14 |
| Later launch: document loaded | 526 (402-570) | 421 (406-662) | -103, sooner in 12 of 14 |
| New window: shown and in place | 540 (525-609) | 394 (386-412) | **-143, sooner in 14 of 14** |
| Bookmarks bar always on: shown, complete | 995 (952-1195) | 953 (890-1256) | -60, sooner in 11 of 14 |
| First launch: shown, complete | 1667 (1586-3121) | 1733 (1634-3727) | **+35, sooner in 2 of 14** |
| First launch: session restored | 1303 (1225-1917) | 1332 (1277-2385) | +45, sooner in 3 of 14 |

No first frame was incomplete, in either build.

**The first launch of a profile, and the first one after each update (Gecko
drops its caches then), is slower**: the scripts are compiled on the main
thread that once, not off it. Accepted: once per update, against every other
launch.

## Left

- The new window that showed 110 ms before it was in place (above) is not
  explained, and `startup-frames` does not check for it.
