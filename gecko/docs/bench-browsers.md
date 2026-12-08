# Browser bench: Hune against Zen, Firefox, Chrome, Edge

`hune/bench-browsers.ts` measures the browsers installed on this PC with the
same hand-made local pages and the same method, and writes a table plus the
data of the site's compare page. It opens real windows: run it when nobody
uses the PC, plugged in.

```powershell
# From gecko/. Dry run first: finds the browsers, prints the plan, starts nothing.
deno run -A hune/bench-browsers.ts --hune C:\path\to\Hune --dry-run

# The run (5 rounds, about 45 to 60 min for five browsers). Waits 10 s unless --yes.
deno run -A hune/bench-browsers.ts --hune C:\path\to\Hune --yes

# Smoke run: 2 rounds, shorter waits (not a result)
deno run -A hune/bench-browsers.ts --hune C:\path\to\Hune --quick --yes

# Continue an interrupted run: rounds already measured are skipped
deno run -A hune/bench-browsers.ts --hune C:\path\to\Hune --resume _dist\bench-browsers\<timestamp> --yes
```

| Option | What it does |
| --- | --- |
| `--hune <path>` | The Hune build: a folder with `hune.exe` (or one level above it), or `hune.exe`. Without it Hune is looked for in `%LOCALAPPDATA%\Programs\Hune` and `%ProgramFiles%\Hune` |
| `--browsers <list>` | `hune=<path>,zen,firefox,chrome,edge,brave`; each name takes an optional `=path`. Default: Hune, Zen, Firefox, Chrome, Edge, plus Brave when installed |
| `--rounds <n>` | Rounds per browser (default 5; 2 with `--quick`) |
| `--quick` | Shorter waits (idle 5 s, CPU window 10 s, 10-tab settle 4 s, pause 5 s) |
| `--out <dir>` | Result folder (default `_dist/bench-browsers/<timestamp>`) |
| `--resume <dir>` | Continue that folder; finished (browser, round) pairs are skipped |
| `--yes` | Do not wait 10 s after the warning |
| `--dry-run` | Discovery and plan only |

Browsers are found in the standard folders, then in the registry (`App Paths`);
one that is not found is skipped with a note.

## Method

Each round starts every browser once, in turn, and the order rotates from round
to round (round 1: A B C, round 2: B C A...), with a pause between runs, so all
of them see the same machine load. Each run is a fresh browser in a throwaway
profile and a temporary home (`launchHune`), closed at the end.

- Gecko (Hune, Zen, Firefox): launched with `-profile`, `--marionette`, quiet
  prefs (`NEUTRAL_PREFS`); Marionette only opens and closes tabs. Hune also gets
  the autotest's base prefs (no tour).
- Chromium (Chrome, Edge, Brave): launched with `--user-data-dir`,
  `--remote-debugging-port=0`, `--no-first-run`,
  `--no-default-browser-check`, `--disable-background-networking` and others
  (`chromiumArgs`); the DevTools protocol over a WebSocket only opens and closes
  tabs.
- Pages: a loopback server on a random port serves five hand-made pages
  (`/start`, `/tab`, `/heavy`, `/long`, `/js`). Each page measures itself and
  posts the result to the server, so Gecko and Chromium are timed the same
  way. No network, no real site.

| Metric | Definition |
| --- | --- |
| Start to first page loaded | Process launch to the start page's `load` event, as the server sees it (ms) |
| Idle processes, idle memory | Processes and summed private working set of the browser's whole process tree, 15 s after the start page loaded |
| Idle CPU | CPU time of the tree over the next 30 s, in percent of one core |
| Processes and memory, 10 tabs | 10 background tabs on the same page, all loaded (their beacons counted), then 10 s settle |
| Heavy page load | `loadEventEnd` of a page with 12 000 nodes, 300 CSS rules and 3 000 nodes added by script, median of 3 loads |
| Scroll frame rate, long frames | `requestAnimationFrame` gaps while a script scrolls a 400-block page by 40 px a frame for 3 s: frames per second and frames over 33 ms |
| JS micro-benchmark | Seven fixed loops (integers, floats, arrays, objects, strings, sort, Map), median of 3 passes after a warm-up, total ms |

The process tree is rooted at the pid the bench started, plus any process whose
command line holds the run's profile folder (a launcher that handed over), and
all their descendants whatever their name (GPU, utility, crashpad, content).
Memory is "private working set" (Task Manager's Memory column), read by one
PowerShell query per reading; shared memory is therefore not counted twice, but
it is not counted at all.

## Output

In the result folder: `results.json` (machine, browser versions, every round's
raw values and details, notes), `results.md` (median, min to max per metric and
browser) and `site-data.json` for the site's `/compare` page:

```json
{ "generated": "...", "machine": { "os": "...", "cpu": "...", "ramGB": 16 },
  "metrics": [{ "id": "idleMB", "label": "Idle memory", "unit": "MB", "better": "lower" }],
  "rows": [{ "browser": "Hune", "version": "0.9.0", "metric": "idleMB",
             "median": 410, "unit": "MB", "min": 400, "max": 420, "rounds": 5 }] }
```

## Safety

- Only processes the bench started are stopped (its pid tree, a root counted
  only under its own image name), never another Chrome or Edge of the user.
- Every profile and home is made in the system temp folder, registered, and
  deleted after the run; nothing registered outside that folder is ever removed.
- `startGuard` fingerprints the real browser profile lists before and after and
  fails the run if one changed. Ctrl+C stops the browser and cleans up.
- Nothing is installed or changed in a browser's settings; flags and prefs apply
  to the throwaway profile only.

## Caveats

- Edge and Chrome may run "startup boost" or background processes of the user's
  real profile; they are other roots, not in the tree, but they load the machine
  (a note says how many browser processes were already running).
- Hune sleeps inactive tabs by design, so its 10-tab memory is what it ships,
  not a like-for-like count of loaded pages.
- A run of a foreground tab needs the window visible: do not lock the PC. On
  battery the results are skewed (a note is added).
