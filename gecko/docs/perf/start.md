# Start-up: how a window loads its features (issue #357, part of #270)

What holds Hune's interface back on a later launch, what 1.0.5 changes and
what it gains. The figures before it are in `uptime.md`, "Start-up (#270)".

## The cause

`uptime.md` found that any set of features costs about the same, so the
price is in loading them. A Gecko profile (1 ms samples) of a later launch
against Firefox 162.0.1 says how:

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
- 2.1 MB of Lepton's style sheets were in the `designs` chunk as text, for
  dev builds only.
- The bars stay hidden until the layout has settled (`hune-ready`, #260).
  The compared key held `--hune-sb-w`, which a resize observer writes after
  the first pass, so the second pass always differed and a third frame was
  needed; and Places was asked about the bookmarks bar only once the theme
  started.
- With the bookmarks bar always on, the bars also wait for its bookmarks
  (#260), and Firefox fills that bar in its idle start tasks
  (`PlacesUIUtils.unblockToolbars`): Hune's whole interface came with them.

## What changed

- `hune/startup-loader.ts`, a step of `package.ts`: the packaged
  `browser.xhtml` gets a classic script (`hune/chrome/startup/startup.js`)
  that imports the features with `importESModule` in the window's load
  event, and the built chunks import theirs the same way. Everything comes
  from the startup cache and no module is ever pending. Floorp's sources are
  not touched; dev and test builds keep Floorp's loader. The step throws if
  the built files are not what it expects.
- The features load in the load event, after Firefox's own handler. Before,
  a window that opened later (its session store is ready at once) started
  them whenever the fetches ended, usually just after that event: the order
  is now fixed.
- `designs/utils/css.ts`: the sheets' text only in dev builds.
- `hune-theme/topbar.ts`: the key holds the sidebar's real width, and
  Places is asked as the script loads. When the bookmarks bar is on, the
  theme calls `unblockToolbars` itself. The rule of #260 is the same: two
  passes in a row must agree, and the bar must have its bookmarks.

## Local figures

A Windows 11 laptop in use, 2026-12-23, headless, builds alternated, 8 rounds, each
profile started twice for 12 s before (so its caches exist), the runtime
with PGO of #284 (daily-1240). Medians, ms from the process start; "shown"
is two frames after `hune-ready`.

| Later launch | Load event | Session restored | Interface ready | Interface shown | New window: ready |
| --- | --- | --- | --- | --- | --- |
| before (#329) | 490 | 665 | 720 | 813 | 440 |
| the loader and the sheets only | 424 | 639 | 693 | 782 | 280 |
| all of it | 433 | 648 | 628 | 700 | 284 |
| Firefox 162.0.1 | 411 | 483 | - | - | - |

First launch (new profile, no cache, 6 rounds): interface ready 1103 before,
1090 after; session restored 940 and 997: the scripts are compiled on the
main thread that once, what the interface shows does not move.

QA check `startup-frames`, one relaunch per saved layout, from the window's
DOMContentLoaded to the first frame that shows the bars (nothing moves
after it, in any of them, before and after):

| Saved layout | before | after |
| --- | --- | --- |
| bookmarks bar always on (day, night) | 886, 879 | 372, 373 |
| compact (day, night) | 470, 407 | 342, 343 |
| icons only (three relaunches) | 416, 421, 426 | 347, 304, 339 |
| bookmarks bar on the new tab only, a page restored | 463 | 356 |

The PGO runtime is a gain of its own (same build of Hune on daily-1237 and
daily-1240, 6 rounds): session restored 831 and 718.

## Left

- The features' `init` waits for the session store, which Firefox starts
  after the first paint: about 120 ms between the load event and the theme.
  Starting the theme before the session is ready would show the bars before
  the spaces: not done.
- One frame of every start is held by Firefox's own default browser check
  (30 ms, in Firefox too).
