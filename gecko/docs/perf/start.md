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
- The bars stay hidden until the layout has settled (`hune-ready`, #260),
  and that waited for Places to say whether the bookmarks bar has bookmarks,
  asked only once the theme started. With the bar always on, it also waited
  for Firefox's idle start tasks, which fill it
  (`PlacesUIUtils.unblockToolbars`): the whole interface came with them.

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
- `hune-theme/topbar.ts`: Places is asked as the script loads, and a
  bookmarks bar that is on is filled at once. The rule of #260 is unchanged.
- Shown earlier, the first frames lacked what used to arrive during the wait:
  the texts (the font was fetched at its first use), the plain placeholder of
  the address field, the tabs' icons, the selected tab's close button (its
  140 ms transition ran on the first frame). `startup.js` fetches the font
  and two icons while the window loads, `layout.ts` asks for the placeholder
  as it loads, the transition waits for `hune-fades` like the others, and
  `hune-ready` waits for the font, the placeholder and the icons (250 ms at
  most for these).
  `startup-frames` checks it: the first visible frame has the settled
  window's font, placeholder, icons and close button.
- `chrome-css/service.tsx`: Floorp's "style sheet rebuilt" status message no
  longer shows over the page at every launch.

## One CI runner, both builds alternated

Run [51352894891](https://github.com/hune-browser/hune/actions/runs/51352894891),
passes before, after, before, after, 7 rounds each; before = the build of
#329 (run 51279901952), after = run 51351073690 of this branch (same start,
without the 250 ms limit on icons), both on the runtime without PGO. The
start-up recorder is on in every pass. Medians and ranges of the 14 rounds,
ms from the process start; "interface shown" is the first frame with the
bars.

| | before | after | Firefox 162.0.1 |
| --- | --- | --- | --- |
| Later launch: interface shown | 692 (653-724) | 634 (619-870) | - |
| Later launch: session restored | 593 (543-626) | 542 (515-753) | 339 (301-456) |
| First launch: interface shown | 1391 (1328-1440) | 1427 (1382-1852) | - |
| First launch: session restored | 920 (897-1038) | 1112 (1091-1661) | 794 (731-1394) |
| Idle memory, later launch (MB) | 568 | 563 | 482 |

By pass, later launch, interface shown: 670 and 702 before, 638 and 630
after. An earlier run of the first version of the change (51335876673, a
slower runner) gave 1022 and 922 before, 872 and 871 after. On a first
launch the session is restored later because Places creates its database
before it instead of after (the bookmarks bar's question is asked earlier):
what the user sees moves by 36 ms.

## Local figures

A Windows 11 laptop in use, 2026-12-23, headless, builds alternated, 10
rounds, each profile started twice for 10 s before (so its caches exist),
the runtime with PGO of #284 (daily-1240). Medians and ranges, ms from the
process start (from the call for a new window); "ready" is `hune-ready`,
"shown" two frames later.

| | before (#329) | after | Firefox 162.0.1 |
| --- | --- | --- | --- |
| Later launch: load event | 498 | 431 | 408 |
| session restored | 667 (653-704) | 652 (632-667) | 483 |
| interface ready | 720 (696-761) | 661 (640-677) | - |
| interface shown | 813 (790-854) | 750 (729-771) | - |
| New window: interface ready | 425 (366-502) | 315 (258-382) | - |
| First launch: interface ready | 1101 (1085-1129) | 1162 (1135-1235) | - |

With 30 restored tabs that each have a site icon (6 rounds), interface ready:
805 (778-877) before, 763 (731-797) after, every icon in at that moment.

Firefox: same procedure, another series of 10 rounds the same afternoon.

**The first launch of a profile, and the first one after each update (Gecko
drops its caches then), is 50 to 60 ms slower**: the scripts are compiled on
the main thread that once, not off it. Every launch after it gains. This cost
is accepted: once per update, against every other launch.

Measured after an update, on the same laptop, headless, the released 1.0.4
against this change rebased on it, alternated, 12 rounds each, interface
shown, medians and ranges, ms from the process start:

| | 1.0.4 | after | |
| --- | --- | --- | --- |
| First launch once the caches are dropped | 1195 (1134-1275) | 1243 (1166-1506) | +48 |
| Later launch | 880 (827-1025) | 847 (780-1072) | -33 |

QA check `startup-frames`, one relaunch per saved layout, from the window's
DOMContentLoaded to the first frame that shows the bars (nothing moves
after it, in any of them, before and after):

| Saved layout | before | after |
| --- | --- | --- |
| bookmarks bar always on (day, night) | 886, 879 | 380, 384 |
| compact (day, night) | 470, 407 | 281, 282 |
| icons only (three relaunches) | 416, 421, 426 | 337, 332, 331 |
| bookmarks bar on the new tab only, a page restored | 463 | 324 |

The PGO runtime is a gain of its own (same build of Hune on daily-1237 and
daily-1240, 6 rounds): session restored 831 and 718.

## Left

- The features' `init` waits for the session store, which Firefox starts
  after the first paint: about 120 ms between the load event and the theme.
  Starting the theme before the session is ready would show the bars before
  the spaces: not done.
- One frame of every start is held by Firefox's own default browser check
  (30 ms, in Firefox too).
