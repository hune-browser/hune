# Autotest: Hune tested on a real Windows PC, unattended

`hune/autotest.ts` installs a Hune build in a folder of its own, opens it for
real (a window, not headless), goes through everything the interface offers,
imports a copy of a real browser profile, measures Hune against Zen or
Firefox, writes a report, removes everything it made, and can shut the PC
down at the end. It is a project tool for any time: a long run overnight, a
quick run before a release, or a phase reused by CI later.

It needs no administrator rights: a per-user install (`/CURRENTUSER`) into
the run's own folder, HKCU only, no service, no scheduled task.

## Commands

From `gecko/`:

```powershell
# Full run (about 3 to 5 hours): install the setup, every phase, report, cleanup.
deno task autotest --setup C:\path\Hune-setup.exe

# Quick run (about 10 minutes): four QA checks, the explore pass without
# switching every setting, 2 min of monkey. Add --only qa,explore,monkey,import
# to include one import (and compare for one bench round).
deno task autotest:quick --zip C:\path\Hune-portable.zip

# Unattended overnight, PC off at the end (cancel with: shutdown /a)
deno task autotest --zip C:\path\Hune-portable.zip --shutdown

# An already unpacked build (nothing installed, nothing uninstalled)
deno task autotest --bin C:\path\Hune
```

Every option of `run`:

| Option | What it does |
| --- | --- |
| `--setup <exe>` | Installs the setup silently into `%TEMP%\hune-autotest\<run>\install` (refused when a Hune is installed for this user, see below) |
| `--zip <zip>` | Unpacks a portable build there instead: nothing registered |
| `--bin <folder>` | Uses a Hune folder as it is |
| `--quick` | The short run |
| `--only qa,explore` / `--skip compare` | Phases to run: `qa`, `explore`, `monkey`, `import`, `compare` |
| `--minutes N` | Monkey length (default 5, 2 in quick) |
| `--seed N` | Monkey seed, to replay a failure |
| `--multi N` | N explore and N monkey sessions side by side (default 1: one Hune at a time) |
| `--quiet` | No window at all (headless): nothing on screen, nothing takes the focus; rendering and real-window checks are then weaker |
| `--resume <run folder>` | Continues a run cut short; finished steps are not run again |
| `--retry-interrupted` | With `--resume`: also reruns a step that never ended (by default it is skipped, since it may be the one that froze the PC) |
| `--baseline <file>` | Known findings (default `hune/autotest-baseline.json`) |
| `--no-screenshots` | Deletes the screenshots at the end (kept by default, in the run folder) |
| `--no-cleanup` | Leaves the install, profiles and copies for inspection |
| `--restore-registry` | Allows `--setup` when a Hune is already installed (see "Installer") |
| `--source <dir> --family gecko\|chromium --browser zen\|firefox\|chrome\|edge\|brave` | Import this profile instead of looking for them |
| `--other <exe>` | The browser to compare with (default: Zen, else Firefox, when installed) |
| `--shutdown` | Shuts the PC down at the end, when allowed (see "Shutdown") |
| `--runs <folder>` | Where run folders go (default `gecko/_dist/hune-autotest`) |

Other subcommands:

```powershell
deno run -A hune/autotest.ts install --setup <exe> | --zip <zip>
deno run -A hune/autotest.ts report --run <run folder>
deno run -A hune/autotest.ts cleanup --run <run folder>        # after a crash or a freeze
deno run -A hune/autotest.ts compare-runs <a>\autotest-report.json <b>\autotest-report.json [--out diff.md]
deno run -A hune/autotest.ts baseline --run <run folder>       # mark the run's findings as known
deno run -A hune/autotest.ts shutdown-arm --run <run folder>
deno run -A hune/autotest.ts shutdown-disarm --run <run folder>
```

## Before an unattended run

1. Plug the PC in. In Windows settings, set sleep and screen lock to
   "Never" for the night (Settings > System > Power), and close what should
   not be interrupted.
2. Close Zen and Firefox before the import phase reads their profile: a
   copy of a running browser's database can be incomplete.
3. Have the build at hand: the portable zip of the CI artifact is the
   simplest (`--zip`), the setup works too (`--setup`).
4. First time on a PC: run `deno task autotest:quick` once while you watch.
   The PC this was written for has unexplained freezes; one Hune at a time
   is the default for that reason, keep `--multi` for later.
5. Start it, from `gecko/`, in a terminal that stays open:
   `deno task autotest --zip <zip> --shutdown`.

## What it touches, and what it never touches

It makes, and writes in `manifest.jsonl` before making it:

- `%TEMP%\hune-autotest\<run>`: the install, every throwaway profile and
  sandbox (each browser gets its own temporary `USERPROFILE`, `APPDATA` and
  `LOCALAPPDATA`, `hune/qa-sandbox.ts`), the profile copy, temporary files;
- the processes it starts (the phase scripts; browsers are their children);
- with `--setup`: the per-user install, the HKCU keys of Hune's installer
  that did not exist before the run (`INSTALL_KEYS` in
  `hune/autotest-core.ts`), and with `--restore-registry` a saved copy of
  those keys and of Hune's Start menu shortcuts.

It never touches: the user's Hune (`%APPDATA%\Hune`, `%LOCALAPPDATA%\Hune`,
`%LOCALAPPDATA%\Programs\Hune`), the Zen, Firefox and Chromium profiles
(read only, for the copy), HKLM, or any path outside the run's work folder.
The import copies an allow list of files only (`copyAllowed`): bookmarks,
history, cookies, open tabs, the extension list. Never `logins.json`,
`key4.db`, `Login Data`, `Web Data`, form history, caches or lock files;
for Chromium a minimal `Local State` is written instead of the real one
(which holds the cookie encryption key).

The report holds counts and categories only: no URL, title, cookie value or
password, and every text is passed through `redact()` (URLs and user paths
out). Screenshots stay in the run folder on this PC and are never committed
(`_dist/` is ignored).

## Cleanup

`cleanup` runs at the end of every run, after a failure and after a
watchdog stop, and can be run alone for a run that crashed:
`deno run -A hune/autotest.ts cleanup --run <run folder>`.

It works from `manifest.jsonl` only, never by pattern, in this order: stop
the processes it started (checked by image and PID), run the test install's
own `unins000.exe /VERYSILENT` (a silent uninstall never deletes user
data), delete the HKCU keys the run created, put back the saved keys and
shortcuts, then delete the folders, deepest first. Each path must be inside
the run's work folder and must not be, or contain, a protected place
(`protectedPaths`); anything else is refused and listed in the report. A
failed or refused step is reported and does not stop the rest, nor the
shutdown. Only the run folder remains: `autotest-report.md`,
`autotest-report.json`, the phase results and logs, the screenshots.

## Installer and an existing Hune

Hune's installer has a fixed AppId: a second install shares the user's
registration (Add or remove programs, the file associations, the Start menu
shortcut), and its uninstall removes them. So `--setup` is refused when a
Hune is already installed for this user. Use `--zip` (nothing registered),
or `--restore-registry`: the run then saves Hune's keys (`reg export`) and
shortcuts first, and puts them back after the test uninstall. Hune itself
writes `HKCU\Software\Hune\Hune-Web` at every start, from any copy; values
written there by the test build stay (they are the same kind the user's
Hune writes).

## Shutdown

The PC is shut down (`shutdown /s /t 180`) only when all of these hold:
`--shutdown` was given, `shutdown.armed` is in the run folder (written by
`--shutdown`, removed by `shutdown-disarm`), the report is written, cleanup
has run, no step was left unfinished (a freeze) and the PC did not restart
during the run. Three minutes to cancel: `shutdown /a`.

## The phases

| Phase | Script | What it does |
| --- | --- | --- |
| qa | `hune/qa.ts` | The CI's QA checks against the installed build (headless), merged into `qa-report.json` |
| explore | `hune/qa-explore.ts` | Every menu (app, sidebar, top bar, tab, space and space editor, folder and folder editor, bookmarks, layout), Hune's pages (Settings section by section with each safe control switched and put back, new tab and its customisation, welcome steps, translations, error pages, about: pages, typed hune:// routes), Ctrl+T, Ctrl+B cycle, Ctrl+1..9, every layout menu mode, sidebar right, address bar in the sidebar, compact, window sizes down and back, private window, split view, folders (make, rename, colour, icon, fold, add a tab, delete and undo), tab sleep and wake, Ctrl+wheel zoom and Ctrl+0, find bar, downloads panel, history and bookmarks sidebars, DevTools and responsive mode, 30 tabs |
| monkey | `hune/qa-monkey.ts` | Seeded random bursts of the same actions plus rapid clicks, shortcut spam, resize jitter, 30 tabs at once; after each burst: crash, hang (Marionette ping), console errors, layout rules, windows left open, memory |
| import | `hune/autotest-import.ts` | Copies each Zen, Firefox, Chrome, Edge, Brave default profile found (or `--source`), imports it into a fresh Hune profile through the welcome tour's import step, compares counts (bookmarks, history of the range used, cookies, open tabs, extensions offered, favicon coverage), deletes the copy. Favicons: waits for the icon pass to end, then holds Hune's bookmarks with an icon against those that can have one (not counted: bookmarks that are not a public web site, which the pass never asks, and those of sites the pass asked that gave none); "source icons": against the bookmarks the source held an icon for. The notes give the breakdown in counts |
| compare | `hune/autotest-bench.ts` | Start time, idle processes and memory, page load, scroll frames, memory with 10 tabs, on local hand-made pages, Hune and Zen (or Firefox) alternated |

After each explore action: console errors of Hune's and Floorp's layers
(other engine errors are counted as notes), layout rules (`LAYOUT` in
`hune/autotest-browser.ts`: elements past the window, the page too small,
the sidebar over the page outside compact mode, the address field under the
window buttons, buttons out of the top bar, the selected tab out of its
list, popups off the screen), processes and memory, a screenshot. Round
trips (Ctrl+B cycle, layout modes, sidebar side, resize) must give the same
geometry back. Menus must open, not be empty, fit 70 % of the screen and
name no other product.

Monkey memory. Each burst logs the memory of all processes, their count
and the tabs open; `metrics.memory.trend` is the first quarter against the
last, to read only: it follows the tabs the seed opens (30 at once, up to
150), not a leak. The leak test is `metrics.memory.retained`: before the
first burst and after the last, Hune is put back to one tab, left idle 15 s
and minimized in every process (about:memory's "Minimize memory usage":
GC, CC, caches dropped), then measured. More than 25 % and more than
200 MB held at the end is the finding "memory is held after the monkey
run". To find what holds it, replay the seed and save about:memory reports
at both points.

Closed windows and Marionette. While its session is open, Marionette keeps
every closed window (8 MB each): its `WindowManager` maps each tab's context
to its window. Firefox's own new tab page does the same without Marionette.
So the monkey stops that tracking, and the `closed-windows` check ends the
connection first and measures from inside the browser (#425). Do the same in
any measure that closes windows.

## Results and comparing runs

Each run is a folder named by its start time (`20261208-010203Z`) holding
`progress.jsonl` (each step's start and end, written at once: a freeze
loses nothing), `manifest.jsonl`, `run.json`, one folder per step
(`phase-<step>.json`, `log.txt`, `shots/`), `cleanup.json` and the report:
`autotest-report.md` (phases, what looks wrong, the bench table, import
counts, every finding with its action, screenshot, error text and seed) and
`autotest-report.json` (format `hune-autotest/1`).

Findings have stable ids: `<phase>/<check>/<hash of the wording without
numbers, URLs and paths>`. So:

- `compare-runs a.json b.json` lists new, fixed and persisting findings (a
  phase that did not run in the second run fixes nothing);
- `baseline --run <dir>` writes the run's findings to
  `hune/autotest-baseline.json` as known (edit the reason by hand: an issue
  number, "upstream", "eyes"); known findings are listed apart in the next
  reports.

A cause seen again in the same phase only raises its count ("seen 12
times"): one id, one finding. Each finding has a category: `product` (Hune
does something wrong) or `harness` (the tool's own script failed: a syntax
error, an API that does not exist, a key it does not know). Harness errors
get their own column in the phase table and their own section at the end of
the report; they do not fail a phase, but what they cover was not tested.
Console errors of Hune's and Floorp's layers are always `product`.

Phase scripts run in Marionette's chrome or content context through
`chrome()` / `exec()` (hune/autotest-browser.ts): a script that uses `await`
is wrapped in an async function there, once, so a script never needs its own
wrapper. Mouse clicks go through `MOUSE` (`window.synthesizeMouseEvent`:
Firefox 161 dropped `windowUtils.sendMouseEvent`).

## What stays a human test

The autotest finds what can be measured. These stay with a person:

- rendering judgement: does it look right, day and night, colours, blur,
  icons at 16 and 32 px;
- the feel of native drag and drop (tabs, folders, split view drop zones),
  scrolling and animations;
- Mica and the window frame against a real desktop;
- real accounts: Google, Netflix, Spotify sign-in, DRM, passwords from a
  CSV export;
- sound and video quality, notifications, the default browser prompt;
- the Windows installer's own screens (the autotest installs silently).

## Limits

- Everything that needs a running Hune is untested until the first real
  run: selectors and flows follow the current code (`qa-*.ts` helpers),
  some menu entries are found by their wording and may need adjusting.
- `--quiet` runs headless: no real window, so window-size and focus
  behaviour are not those of a real session.
- Hang detection waits 10 to 15 s; a Hune that hangs the whole PC cannot
  be caught from inside: `--resume` then skips the step that never ended and
  no shutdown happens.
- The bench is on local pages only: no network, no real sites.

## Deep sweep

The whole interface under many configurations, on GitHub, at the end of a
version (`.github/workflows/hune-deep-sweep.yml`, #187 and #61). It is run
by hand only, reports and never blocks a release.

```
gh workflow run hune-deep-sweep.yml                       # the latest main package
gh workflow run hune-deep-sweep.yml -f release=v1.0.4     # a release
gh workflow run hune-deep-sweep.yml -f only=menus,tour-*  # a few shards
```

Shards (`hune/sweep-report.ts`, `SHARDS`), one Windows runner each:

| Shard | What it does |
| --- | --- |
| `tour-*` | Every screen (window states, menus and panels, every Hune page, settings section and welcome step, error pages, a private and a second window, split view, full screen, compact) and a few at 500x500 to 1920x1080, each tour under one configuration: day or night, en, fr, de, ru or ar (right to left), 100 to 200 %, address on top or in the sidebar, sidebar full, icons only, compact, reduced top bar or on the right, fresh or used profile |
| `menus` | Every entry of every menu, activated; an entry that changes nothing is a finding (`MENU_SKIP` lists the ones left alone, with the reason) |
| `shortcuts` | Every shortcut of `shortcut-list.ts`, sent and its effect checked (`PROBES`, with the reason of each one not sent) |
| `explore-*` | The autotest's explore pass (every settings control switched and put back) |
| `monkey-*` | The autotest's monkey, a seed per shard, the memory left at the end |

Every screen is judged by `hune/sweep-rules.ts`: text cut off or past its
control, raw keys and English left in another language, elements past the
window or cut by their box, controls covered and texts over each other,
contrast under 3:1 (read from the screenshot), elements that move or blink
while nothing happens, the layout rules and the console errors of Hune's
and Floorp's layers, hangs and crashes. Each tour first runs the rules on a
page with one planted defect of each kind and on a healthy one; a miss is
reported as a failure of the tool.

The artifact `deep-sweep-report` holds `deep-sweep-report.md` and `.json`:
one line per defect wherever it was seen, ranked by severity, with a marked
screenshot, the steps and the command that replays it. Each shard's artifact
(`sweep-<shard>`) holds every screen it captured. What is noise for a
reason goes in `hune/sweep-exceptions.json` (check, pattern, reason): the
report lists it apart.

One shard on a PC, with no window:

```
deno run -A hune/sweep.ts run --shard tour-night-ar-200 --bin <Hune folder> --out <dir> --quiet
deno run -A hune/sweep.ts report --shards <folder of shard outputs> --out <dir>
```

## Before a full CI run

The CI runs the QA in 5 shards (`hune/qa-shard.ts`, weights in
`hune/qa-weights.json`, about 20 minutes). To avoid a run for a mistake that
shows in minutes:

- `deno run -A hune/check.ts`, `deno task test:host`, `deno run -A hune/strings.ts --check`.
- On a build that holds the change (the last installer, or a local package),
  run only the checks it touches: `deno run -A hune/qa.ts --bin <Hune folder> --only <check,check> --out <dir>`.
  Replay the checks that were red in the last `qa-report.json` the same way.
- On the CI, a fast run for one fix: `gh workflow run hune-gecko-test.yml --ref <branch> -f qa_only=<check,check>`.
- A check whose findings are all the first-page-blank signature (#49) is run a
  second time; the first attempt stays in the result as
  `details.retriedAfterBlankFirstPage`, so the flake is counted, not hidden.
