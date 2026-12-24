# Dev loop and CI

How to see a change working fast, which CI run to start for what, and what
cannot be made faster. The rules every push follows (and why): `ci-rules.md`. Shipping a version: `releases.md`, "How to ship
1.0.1".

## On your machine

| Change | Command | Time |
| --- | --- | --- |
| Any TypeScript under `hune/` or Hune's features | `deno task check:fast` | 10 to 30 s |
| Before a commit | `deno run -A hune/check.ts` and `deno task test:host` | 2 to 3 min |
| Hune's chrome layer (`hune/chrome/`: theme CSS, pages, modules, actors) | `deno task dev:chrome`, then restart Hune with `-purgecaches` | under 1 s |
| Floorp's features (`browser-features/`, Vite and SolidJS) | the loose package build below, again | about 2 min |

`check:fast` (`hune/check.ts --fast`) checks format, lint and types of the
files changed since `origin/main` (`--base <ref>` for another), plus the
uncommitted ones, and runs only the test steps whose name matches a changed
file, four at a time. It is for the edit loop: a commit still needs the
full `check.ts`, and CI runs it.

`dev:chrome` (`hune/dev-chrome.ts`) copies `hune/chrome` into an unpacked
Hune folder the way `apply.ts` does. That folder must hold loose files, so
build it once with:

```
deno run -A hune/package.ts --target windows --no-omni --skip-langpacks --test-page
```

(English only, no omni.ja; never compiles Gecko: the Firefox runtime is the
prebuilt one, cached in `_dist/hune-cache`). Then, after each change:

```
deno task dev:chrome
"_dist/hune-package/windows/Hune/hune.exe" -purgecaches -no-remote -profile _dist/dev-profile
```

`-purgecaches` makes Gecko read the chrome files again instead of its
startup cache. Prefs in `hune/prefs/hune.js` and policies are written by
`package.ts` only: after changing them, build the folder again.

## On CI

"Windows QA (on demand)" (`hune-gecko-test.yml`) builds the package and
the installer once, then runs the test steps, the QA checks and the visual
bench on parallel runners that install that same build.

| Run | Command | Time |
| --- | --- | --- |
| Every QA check | `gh workflow run hune-gecko-test.yml --ref <branch>` | about 17 min (was about 28) |
| Every QA check and the visual bench | `... -f visual=true` | about 19 min |
| One area | `... -f qa_preset=zoom` | about 13 min on 1 QA runner (was about 16 on 5) |
| A few named checks | `... -f qa_only=urlbar-typed,rc18-fades` | about 10 min |
| A flake, measured | `... -f qa_only=<check> -f repeat=8 -f times=3 -f retry=false` | see `ci-rules.md` |
| On a pull request | label it `qa:smoke` or `qa:full` | as above |
| Every night on the default branch | `hune-gecko-nightly.yml` (only when it moved) | about 17 min |

Presets (`hune/qa-presets.ts`, matched by check name, so a new check joins
its area by itself): `ui` (everything of the interface below), `urlbar`,
`folders`, `sidebar`, `private`, `theme`, `zoom`, `import` (onboarding and
import), `pages` (Hune's pages and the new tab), `system` (network, prefs,
memory, startup), `smoke` (eleven main surfaces), `flaky` (the checks seen
flaky). `deno run -A hune/qa-presets.ts list --preset ui` lists one.
`qa_only` and `qa_preset` together run both; a typo fails the build job in
its first minute instead of running nothing.

The build job sizes the QA: as many runners as the chosen checks need
(about 10 minutes of checks each, at most 8), so a run of three checks
takes one runner. The weights are the seconds measured per check
(`hune/qa-weights.json`); after a full run, `deno run -A hune/qa.ts weights
--out <unzipped hune-qa artifact>` refreshes them.

### Flaky checks

A check that fails runs once more, alone, at the end of its shard. Passing
then, it is **flaky**: green, marked `"flaky": true` in its result, its
first failure kept in `details.firstRun`, and listed in the run's summary
(the qa-merge job's page) and in `qa-report.json` `flaky`. Failing twice,
it is red (`"retried": true`). The installer, HKCU and session steps do
the same (`qa.ts step --retry`, 15 s apart). So a known flake
(`rc14-import-icons`, `onboarding-spaces`, `import-extensions`,
`engines-brands`, `logo-plates`, `urlbar-typed`, `rc18-fades`, the
installer and HKCU steps) no longer turns a run red, and a real failure
still does. Read the flaky list of each run: a check flaky in most runs
is a bug to fix (in the check or in Hune), not noise.

### What made it faster (measured)

Before: the last 21 runs of the Windows test (2026-12-11 and 12), full runs
26.9 to 29.1 min (median 28.0), runs of a few checks about 16 min, 14 of 21
red. After, on `ci-release-automation`: full run 17.2 min, green with one
flaky check caught (`logo-plates`), run 48988884467; one area without the
visual bench (`qa_preset=zoom`, 6 checks) 12.7 min on one QA runner
instead of five, run 48991313618. A fast run is bounded by the build
(3 min) and the test job's own steps (check.ts, installer, session: 5.5
min), not by the QA.

| Where the time went (before) | Change | Now |
| --- | --- | --- |
| QA: 5 shards of 13 to 22 min, each about 1 000 s of checks | 8 shards planned from measured weights | 8 shards of 15.5 to 16.7 min (about 650 s of checks each) |
| Installer for the test build: 130 s (lzma2/ultra64) | packed with zip for test runs; the release and "Windows portable" keep the shipping packing | 23 s |
| A runner installing for a 3-check run: 5 shards | as many shards as needed | 1 shard |
| qa-merge on Windows: 90 s, of which 9 s of work | on Linux | 25 s |
| Re-dispatching a branch: both runs go on | concurrency: the newer run cancels the older one | |
| A flake: the whole run red, run it again | retried once alone, reported as flaky | |
| Five shards writing the same `qa-real-folders.json`: a torn file, red (run 48909046749) | one file per shard | |
| Build job 5.7 min | the above, Defender's real-time scan off while building | 3.6 min |

### What cannot be made faster here

- **The package build** (about 95 s): the UI build (Vite), the language
  packs, the runtime patches, omni.ja and the zip. The Firefox runtime is
  never compiled; its download is cached by the lock file's hash.
- **Each QA check starts a real browser** on a fresh profile (10 to 300 s
  per check, about 85 minutes of checks in all): only more runners divide
  it, and GitHub gives a free public repository 20 Windows runners at
  once, shared by every run in progress. Two full runs at the same time
  queue.
- **Deno's cache on a Windows runner** takes about 50 s to restore in every
  job (94 MB of small files), with or without Defender. Skipping it means
  downloading the same packages, which measured no faster.
- **The visual bench** (about 11 min per theme and scale on one runner,
  split over two) captures every screen; it runs when asked (`visual=true`, the nightly, `qa:full`).
- **The release build** keeps the shipping installer packing (about 2 min
  of lzma2/ultra64) and runs every check before signing: a release is not
  the place to save minutes.

## Repository settings (Thomas's call, not changed by any script)

- **Require status checks before merging** on `main` (ruleset "Protect
  gecko and main"): "checks (windows)" and "checks (linux)" (not actionlint)
  from "Hune Gecko: checks". Do it after v1.0.0 is tagged, or the release
  commit cannot be pushed without a pull request (`deno task release`
  then prints the pull request steps).
- **Require a pull request** on `main` once a second person works on Hune;
  alone, the checks above are enough.
- **Do not** require "Windows QA (on demand)": it runs on demand, a
  required check that never runs blocks every merge.
- **Labels** used by the workflows and the template: `qa:full`,
  `qa:smoke` (start the Windows test on a pull request), `ready to ship`
  (merged changes waiting for the next release).
- **Auto-merge** (Settings, General): lets a pull request merge itself when
  its checks are green.
- **Dependabot** is configured (`.github/dependabot.yml`, actions only, one
  grouped pull request a week); **CODEOWNERS** asks Thomas's review on
  everything.

## Website previews (Cloudflare)

Cloudflare builds the website from `site/` for the production branch `site`
only. Builds for other branches ("Builds for Preview branches") are off: they
failed on every browser change and showed up as a red check that blocks the
release guard. To preview a site change, push it to `site`, or turn the
setting back on with "Include paths" set to `site/**`.
