# CI rules

Every failed workflow run sends Thomas an e-mail. The goal is not fewer
e-mails by turning anything off: it is fewer runs that fail for an
avoidable reason, and a faster CI, without skipping or loosening a single
check. This page is the why (the failures of 10 to 12 December 2026), the
rules for people and agents, and what the workflows now enforce.
Day-to-day commands: `dev-loop.md`.

## The rules (people and agents)

1. Before every push, from `gecko/`: `deno task check:fast` while editing,
   then `deno run -A hune/check.ts` and `deno task test:host`. A push whose
   lint, format, types or unit tests fail is a red run for nothing.
2. Push a feature branch only when the checks you are working on pass
   locally. The automatic `Hune Gecko: checks` run on your push (about four
   minutes) must be green before you start any Windows run.
3. Test on Windows with the targeted run first:
   `gh workflow run hune-gecko-test.yml --ref <branch> -f qa_only=<checks>`
   or `-f qa_preset=<area>`. One full run at the end (`-f qa_only=` empty,
   `-f visual=true` if the interface changed), and read the whole report:
   failures, flaky checks, the slowest.
4. Never rerun a failing check hoping it passes. Every check is already
   retried once, alone, automatically; a second failure is a bug, in Hune
   or in the check. A check that passes on its retry is listed as flaky:
   if it is not already in an issue labelled `ci`, open one.
5. Never use `qa_only` or `qa_preset` to leave out an area that fails. It
   is for speed while working on one area, not for getting a green run.
6. Never merge on a red tip, and never merge with a flaky check you
   introduced.
7. One task, one worktree, one branch. Agent branches live for the task:
   merged, then deleted (`git push origin --delete <branch>`).
8. Measure a flake before and after a fix (below). A fix counts when the
   repeated run is green.
9. Never fix a flake by loosening an assertion, raising a tolerance or a
   timeout without a measured reason, or skipping the check. Fix the race:
   wait for the state the check needs, not for a time.
10. A check that moves the real cursor calls `activate()` (`qa-sidebar.ts`)
    first: after a check that typed or clicked, the runner's own terminal can
    stay in front of the next window and take its clicks.

## What the workflows enforce

| Rule | Where |
| --- | --- |
| A push to a branch other than `main` or `release/*` starts no Windows workflow | `hune-gecko-windows.yml` (push: main, release/**), `hune-gecko-test.yml` (dispatch, call), `hune-bench.yml` (dispatch only), `release.yml` (tags) |
| Every push to `main` (each merge) that touches `gecko/` builds the package and the installer, starts Hune (smoke, session smoke) and installs, upgrades and uninstalls it: a release needs it green | `hune-gecko-windows.yml` (push: main, release/**, paths gecko/**), checked by `workflows_test.ts` |
| The Linux tarball and the Flatpak are built and started on pushes to `main` and `release/*` that touch the Linux packaging, and on pull requests (not drafts) that touch the Linux files or `package.ts`, `apply.ts`, `omni.ts` | `hune-gecko-linux.yml` (`linux.md`); a push to another branch starts nothing |
| Windows passes on a pull request only when asked, never on a draft | `hune-gecko-pr-qa.yml`: labels `qa:smoke` (the checks of the change, `qa_preset=affected`), `qa:full` (everything) |
| The cheap gate runs on every push to any branch that touches `gecko/` or `.github/` | `hune-gecko-checks.yml`: the code health gate, check.ts and host tests on Windows and Linux, actionlint (about 4 min) |
| A change never adds an import cycle, a pref without a default or a reason, a pref defined twice, a stale doc path, a Floorp change outside TOUCHED.md, or a host test check.ts never runs | `deno task health:gate` in the checks job, against `hune/health-baseline.json` (below) |
| Every pull request says what it touches and which checks cover it | `pr-map.yml`: one comment, updated on each push |
| `check.ts` runs once per commit on Windows: the package run and the on-demand pass wait for "checks (windows)" of the commit and run it only when that run did not finish | job `checks-gate` in `hune-gecko-windows.yml` and `hune-gecko-test.yml`, checked by `workflows_test.ts` |
| A newer run on the same branch cancels the older one | `concurrency` in checks, Windows portable, Linux, Windows test |
| A format, lint or type error stops a Windows test run in its first minutes | build job, "Format, lint and types first" (`check.ts --only format,lint,types`) |
| Every workflow parses and holds together | `hune/workflows_test.ts` (in check.ts): YAML parse, `": "` or `" #"` in a plain `run:` line, a job reading an artifact's folder it never downloads, `needs` unknown or in a cycle, outputs read from a job or step that does not set them, unsafe caches, the triggers above |
| A failed job never saves a cache | Deno's cache: `actions/cache/restore`, then `actions/cache/save` with `success()`; setup-deno's own cache (saved even by a failed job) is refused by the test |
| A flaky check is retried once, alone, and reported | QA checks (`qa.ts`), the installer, HKCU and session steps (`qa.ts step --retry`, now also in the Windows portable): a warning on the run page and a line in the summary |
| A check flaky in 3 of the last 20 runs gets an issue | `ci-flaky-ledger.yml` (daily, and `gh workflow run ci-flaky-ledger.yml`): `hune/flaky-ledger.ts`, table in the job summary, counts in the `flaky-ledger` artifact, one issue per check (label `ci`) updated while it stays flaky |

## Code map in CI

The code map (`codemap.md`) knows which QA checks reach each file, who
depends on it and what its health analyses found. Three uses in CI, none
of which runs less on `main`:

**Affected checks.** `deno task qa:affected [--base origin/main] [--json]`
prints the QA checks a change needs (`hune/qa-affected.ts`). For each file
of `git diff --name-only <base>...HEAD`: the checks that exercise it or
whose QA file imports or calls it, the same for its direct dependents (one
level of "Used by", through code: imports, loads, calls, pages opened,
style sheets matching what it sets; a doc, test or QA file that only names
it is not a dependent), and the preset of its area (`AREA_PRESETS`: never
fewer checks than the area's preset of `qa-presets.ts`, `ui` for an area
without one); the smoke preset always (the test job also always runs the
installer and session smoke steps, so a change to `smoke.ts` or
`session-smoke.ts` needs nothing more). A prefs file adds the checks of the prefs on its
changed lines (their readers and the checks that name them). An image or
font stands in for the files that name it. **The full list** when any
changed file is a workflow, the QA runner (`qa.ts`, `qa-core.ts`,
`qa-shard.ts`, `qa-presets.ts`, a QA helper `qa.ts` imports),
`qa-weights.json`, `check.ts`, packaging and branding (`package.ts`,
`apply.ts`, `installer*`, `branding/`, `policies/`, `hune.manifest`,
`omni`, `minify`, `packs`, `langpacks`, `locales`, `rename`, `version`),
the runtime or upstream pins, `deno.json`/`deno.lock`, a Floorp file, a
file the map does not know, a pref only Firefox reads, or when more than
40 code files changed. Docs, the site and host tests need no QA check.

`qa_preset=affected` in `hune-gecko-test.yml` computes it in the build job
(the history is fetched without file contents) against the pull request's
base, `origin/main` on a dispatch, or the `qa_base` input, and writes
each file's reason in the job summary. The label `qa:smoke` uses it; `qa:full`, the nightly and pushes
to `main` and `release/*` run everything, as before.

`deno run -A hune/qa-affected.ts replay [--count 30] [--code]` replays the
last merged commits (or, with `--code`, the last commits that changed
Hune's code) with today's map, and checks every historic QA fix: a commit
that changed a QA file and the feature it guards must get that check from
the feature's files alone (`qa-affected_test.ts`, skipped in a shallow
clone).

Measured on 13 December 2026 (today's map): the last 30 merged commits of
`main` would have run 3067 of 5160 checks (59 %), 1861 instead of 3094
runner-minutes of QA by `qa-weights.json`; 17 of them fell back to the
full list (workflows, the QA runner, `deno.json`, version bumps, the
Floorp 12.21.5 import), the others are docs and QA-only commits (the smoke
set). The last 30 commits that changed Hune's code: 2650 of 5160 (51 %),
14 full. A change to one runtime file alone (176 files): median 59 checks
(p25 38, p75 105, none full), a median of 34 QA minutes instead of 103.
Historic QA fixes: 100 the map links, every guard in the list; 11 the map
cannot link (their QA file reaches none of the files they changed).

**PR comment.** `pr-map.yml` runs on every pull request from this
repository (read-only checkout, one write permission: the comment; no
secret): `deno task map --no-issues`, then `hune/pr-map.ts` writes one
comment (found again by its `<!-- hune-pr-map -->` marker) of at most 40
lines: areas touched, the changed files with their fan-in, the affected
checks, prefs touched, Floorp files outside `TOUCHED.md`, the open issues
that name the files, and the health gate against main's baseline.

**Health gate (ratchet).** `deno task health:gate` (a few seconds, in the
checks job before check.ts) counts the findings of `codemap-health.ts`
whose false positives were measured low (report of 2026-12-13: about 10 %
on A and B after the generator's fixes, these categories at none in the
second sample) and compares the items with `hune/health-baseline.json`:

| Category (gated) | From |
| --- | --- |
| `cycles` | import and load cycles |
| `pref-undefined` | a `hune.*` pref read or written by code and defined in no prefs file |
| `pref-no-reason` | a pref without a reason comment in its block |
| `pref-conflict` | a pref set in two prefs files with different values, or twice in one file |
| `doc-path` | a path in `gecko/docs` or a README that does not exist |
| `floorp-untracked` | a Floorp file naming Hune (or a `hune.*` pref) that no `TOUCHED.md` row covers |
| `touched-stale` | a `TOUCHED.md` row naming a file that does not exist |
| `host-test-orphan` | a `hune/*_test.ts` that `check.ts` never runs (also in `workflows_test.ts`) |

A new item fails the job with its file and line and how to fix it.
Listeners without removal, `:has()` selectors and long functions are
warnings in the job summary only (their findings are leads, not verdicts).
`--update` lowers the baseline after a fix and refuses to raise it; an item
that must stay needs `--allow "<category>|<item>" --reason "..." --issue
<n>` (an `allow` entry, reviewed in the pull request). Paths of a sparse
checkout are read from `git ls-tree`.

**What it cannot know.** The map reads files with regular expressions
(`codemap.md`, "Limits"): a check that drives Firefox's own elements, a
path built at run time or a computed call links nothing, so a change can
need a check the map does not tie to it. That is why the smoke set and the
area's preset are always added, why anything unmapped runs everything, and
why `main` keeps its full runs. The replay uses today's map on old diffs.
The health gate sees what the analyses see: a pref Firefox reads, a cycle
through callbacks, or a doc path in a code block escape it.

**On the CI (branch `ci-map`, 13 December 2026).** The checks job runs
the gate in 1.4 s (Linux) to 2.6 s (Windows), same counts on both
(49136248827). `PR code map` takes about 20 s and keeps one comment
(49136271905, 49141069441). Windows test with `qa_preset=affected`:
against a base where this branch's workflows changed, the full list as
designed, 172 checks on 8 QA runners, 24 min, green (49141150516, one known
flaky check, `urlbar-typed`, passed on its retry); against a base whose
diff touched no product file, the smoke set, 11 checks on 1 QA runner,
12.5 min, green (49143981003). The build and test jobs take the same 3 to 5
minutes either way: the saving is in the QA runners (8 to 1) and the
longest shard.

## Measuring a flake

```
gh workflow run hune-gecko-test.yml --ref <branch> \
  -f qa_only=<check>[,<check>...] -f repeat=8 -f times=3 -f retry=false
```

`repeat` runs the chosen checks on that many parallel runners (at most 8),
`times` runs them again in each, `retry=false` keeps first failures (the
real rate). Every result is kept as `<check>@r<runner>.<n>` in the
`hune-qa` report; count them with
`jq '[.checks[]|select(.check|startswith("<check>@"))|.ok]|group_by(.)|map({(tostring): length})' qa-report.json`.
`session-smoke` is a QA check for this purpose only (it runs when named).
Run it before the fix and after, with the same inputs.

## The failures of 10 to 12 December 2026 (data)

From `gh run list` (500 runs, 6 to 13 December) and the `hune-qa`
reports of every failed run; run ids in the second table.

| Workflow | Runs | Failed | Cancelled |
| --- | --- | --- | --- |
| Windows test (now "Windows QA (on demand)") | 98 | 60 | 6 |
| Windows portable (now "Windows package and smoke") | 36 | 8 | 9 |
| Release | 8 | 3 | 0 |
| Hune Gecko: checks | 32 | 0 | 2 |
| Everything else (PR review, bench, upstream, nightly) | 38 | 0 | 1 |

All 60 failed Windows test runs were dispatched by hand, 54 of them on
agent feature branches (`rc13` to `rc19-fix`, `update-popup`,
`media-shots`, `media-v2`); none came from a push.

| Cause | Failed runs | Avoidable how |
| --- | --- | --- |
| A check being written or a bug being fixed on its own branch, run again after each attempt (`rc17-site-panel`, `zoom-pan-select`, `folder-whole`, `rc18-*`, `update-popup`, ...) | 40 Windows test | Work locally until the targeted check passes, then one targeted CI run (rules 2 and 3); expected, but each attempt was a full red run |
| Lint, format or unit test error pushed (`check.ts` red): `media-shots` dispatched 5 times with the same unused variable, `rc17-urlbar` and `rc18-fix`/`rc19-fix` unit tests | 8 Windows test alone, 3 more with other failures | check.ts before the push (rule 1); now caught by the checks on every push and in the first minutes of the build job |
| Known flaky checks only, on branches that did not touch them: `rc14-import-icons` (7 runs: "click of null", "getComputedStyle: Argument 1 is not an object"), `onboarding-spaces` (3), `engines-brands` (3, plus `onboarding` "the search step lists no engine"), `urlbar-typed` (2, fullscreen sidebar click), `rc18-fades` (2, under load), `logo-plates`, `import-extensions` (1 each) | 11 Windows test | Root cause below (first-run welcome tab); the retry (since 12 December, 15:00) turns a pass on retry green |
| Installer and HKCU steps (a 93-line HKCU diff) | 1 Windows test alone, 4 more mixed | Retried since 12 December; not seen failing twice since |
| Session smoke "Browsing context has been discarded" (5) and "Read timeout (30000ms)" (1) | 5 Windows portable, 1 Release dry run | Root cause below; the step is now retried once like the QA steps |
| Installer smoke of the portable | 1 Windows portable | Retried in the test pass; not seen again |
| `@chakra-ui/react` unresolved by Vite in "Build UI and package", first two runs on `main` (49001876854, 49002358970); the third run of the same commit passed with the same cache | 2 Windows portable | The first run restored another job's partial cache (`checks`, 7 MB, through setup-deno's prefix fallback) and saved its own cache although it failed. Now: a job restores only its own cache and saves it only when green (tested). The exact Vite failure did not recur in 6 later runs on main; if it does, the cache cannot be the carrier any more |
| Workflow file error: `": "` in a plain `run:` line of `release.yml` on `release-semiauto` (49032712485, red in 0 s, no job) | 1 Release | `hune/workflows_test.ts` (YAML parse and the plain-scalar check) in the checks of every push |
| The release job read `_dist/notes/tag-message.txt` without downloading the `release-notes` artifact (first real release, 49024248536, "Sign the manifest") | 1 Release | Fixed in 585adb50; `hune/workflows_test.ts` now finds a job reading an artifact's folder it never downloads (checked against the old file) |
| Five QA shards writing the same `qa-real-folders.json` (torn JSON, 48909046749) | mixed with others | Fixed before (one file per shard) |

### Root causes fixed here

- **The first-run welcome tab** (session smoke, and the onboarding and
  import checks that were flaky). On a profile whose tour was never done,
  Hune loads `about:welcome` by itself 1.5 to 6.5 s after the window
  starts (hune-theme, `openWelcome`), into the first tab, and selects it.
  The session smoke navigated that very tab at the same moment: its
  browsing context was swapped to another process, "Browsing context has
  been discarded". The QA checks that open the welcome page themselves on
  such a profile (`rc14-import-icons`, `engines-brands`,
  `onboarding-spaces`, `logo-plates`, `import-extensions`, and the other
  import checks) had their own tab sent to the background when the
  automatic one opened after it: focus lost (`focusBack: false`), timers
  throttled, lists still empty when read. Fix: wait for the state, not for
  a time. `session-smoke.ts` waits until the welcome page has loaded and
  then works in a new tab of its own; `openWelcome()` (qa-onboarding.ts)
  lets the automatic welcome tab open first (or returns at once when the
  tour is done or the window is older than 12 s). `rc14-import-icons`
  waits for the planted browser's whole list (its bookmarks row and the
  Icons row) instead of any row. No assertion changed.
- **Read timeout (30000ms)** on the first command after the session
  started (1 run of 6): not reproduced; covered by the step's single
  retry, which records it as flaky.

Measured on the CI (same inputs before and after, `repeat=8 times=3
retry=false`): see "Results" at the end.

## Speed

Before (runs of 12 December): a full Windows test 19 min (build 4.1 min,
then the slowest of 8 QA shards 14.2 min; visual bench 4 more runners);
a targeted run 10 min (build 3.8 min, then the test job 6.3 min, of
which `check.ts` 2.4 min); a Windows portable 7 to 10 min.

| Change | Effect |
| --- | --- |
| `check.ts` in its own Windows job next to the build, out of the test job | a targeted run is bounded by build + install steps, not by check.ts |
| Format, lint and types first in the build job | a run with such an error is red in about 2 minutes instead of 10 to 14 |
| Visual bench only when asked (dispatch default `false`; the nightly and `qa:full` ask) | 4 Windows runners and about 9 minutes less per ordinary run |
| No Windows run on pushes to feature branches (portable, bench) | fewer queued runners: GitHub gives 20 Windows runners to the whole repository |
| `check.ts` once per commit on Windows (#263): the package run and the on-demand pass wait for "checks (windows)" of the same commit instead of running it again; they run it themselves only if no such run finished | Windows package run: `check.ts` (190 s) off its 593 s; on-demand pass: one Windows job of about 4 min less |
| Visual bench in 8 shards instead of 4: per theme and scale, the window screens on one runner, the pages and popups on another | 4 more Windows runners when the bench is asked; see "Results" |
| A docs-only pull request gets the two required checks (`hune-gecko-checks-docs.yml`) | no more merge without a required check (#257) |

Measured durations after: see "Results".

### Deno's cache and the package run (20 December 2026)

From 13 to 20 December no job restored or saved Deno's cache:
`DENO_DIR` was `<workspace>/../deno-dir`, and `actions/cache` refuses a
path with `..` (a warning, the run stays green). It is now
`<workspace>-deno`; `workflows_test.ts` fails on a cache path with a `.`
or `..` segment, in every workflow including `release.yml`. The package run (`hune-gecko-windows.yml`) also ran `check.ts` last,
after the smoke tests (197 to 233 s); it now runs in a `check` job beside
the package job.

Same targeted run (`qa_only=newtab-page,urlbar-focus`) on `ci/speed`,
first with no cache (50655741393), then warm (50656618697); before, the
median of four such runs of 17 December (7.0 to 7.8 min):

| | Before | Cold | Warm |
| --- | --- | --- | --- |
| Run, dispatch to end | 7.5 min | 7.5 min | 6.5 min |
| Run-minutes (sum of jobs) | | 12.2 | 11.1 |
| `check` job, check.ts step | 171 s (median of 15) | 166 s | 126 s |
| `build` job, install + format/lint/types + build UI | 11 + 10 + 98 s | 13 + 12 + 110 s | 5 + 3 + 94 s |
| Deno's cache restore (Windows, about 90 MB) | none | none | 12 to 19 s |

The QA, test and visual jobs gain little (their install is 12 to 15 s
cold, the restore of about 90 MB costs 16 to 19 s on Windows); the build
and check jobs gain the type check and module downloads. A cache is saved
once per `deno.lock` and job; a branch with main's `deno.lock` restores
main's cache and saves nothing.

### `check.ts` once and the visual bench in 8 shards (24 December 2026)

Before: 9 green Windows test runs with the bench in 4 shards. After: the two
runs of the change (51492153187, 51494220765).

| | Before (median) | After |
| --- | --- | --- |
| Longest visual shard (the bench's wall-clock time) | 576 s | 401 s, 391 s |
| Windows `check` job of the test pass | 229 s | skipped (`checks-gate` on Linux: 273 s when the checks run was still going, 5 s when it had finished) |
| Captures, errors | | 506, none, in both runs |

## Workflow audit (16 December 2026)

Every file of `.github/workflows/` on `main` (17): what starts it, its last
run and its mean wall-clock time over its last 30 runs (green and red runs
only), from `gh run list --workflow <file>`. "Required" is the ruleset
"Protect gecko and main" (`gh api repos/hune-browser/hune/rulesets/28874272`):
it requires `checks (linux)` and `checks (windows)`, two jobs of
`hune-gecko-checks.yml`, and nothing else. The first column is the name shown
in the Actions tab.

| Workflow (file) | Trigger | Last run | Mean | Required | Verdict |
| --- | --- | --- | --- | --- | --- |
| Hune Gecko: checks (`hune-gecko-checks.yml`) | push to any branch touching `gecko/` or `.github/`, pull request, dispatch | 16 Dec | 3.5 min, Windows and Linux | yes: `checks (linux)`, `checks (windows)` | keep; name and job names frozen |
| Hune Gecko: checks (docs only) (`hune-gecko-checks-docs.yml`) | pull request touching only files outside `gecko/` and `.github/` | new | seconds for docs only, else waits for the real job, Linux | yes: `checks (linux)`, `checks (windows)` (same names) | keep; green on a pull request with no file under `gecko/` or `.github/`, otherwise it copies the result of the real job of the checks workflow (#263) |
| Windows package and smoke (`hune-gecko-windows.yml`) | push to `main` and `release/*` touching `gecko/`, dispatch | 16 Dec | 9 min, Windows | no | keep; renamed (was "Hune Gecko: Windows portable") |
| Windows QA (on demand) (`hune-gecko-test.yml`) | dispatch, called by the two below | 16 Dec | 12.7 min, Windows (up to 8 QA runners) | no | keep; renamed (was "Hune Gecko: Windows test") |
| Deep sweep (`hune-deep-sweep.yml`) | dispatch only | new | about 30 min, Windows (16 shards, at most 8 at once) | no | keep; run by hand at the end of a version, never blocks (`autotest.md`, "Deep sweep") |
| Windows QA on a labelled PR (`hune-gecko-pr-qa.yml`) | pull request `labeled` (`qa:smoke`, `qa:full`) | 16 Dec | 30 of its last 30 runs were skipped (another label) | no | keep; renamed (was "Hune Gecko: PR test pass") |
| Nightly Windows QA (`hune-gecko-nightly.yml`) | schedule 02:17 UTC, dispatch | 16 Dec | 22 min | no | keep; renamed (was "Hune Gecko: nightly") |
| Browser bench (Hune against others) (`hune-bench.yml`) | dispatch | 12 Dec (2 runs ever, 1 green) | 81 min, Windows | no | keep (the compare page figures come from it); renamed (was "Hune: browser bench") |
| Real update test (N-1 to N) (`update-real.yml`) | dispatch | 13 Dec (1 run) | 2.3 min | no | keep for now; renamed (was "Hune Gecko: real update test"); its `n_run` default is a December run id |
| CI: flakiness ledger (`ci-flaky-ledger.yml`) | schedule 05:41 UTC, dispatch | 16 Dec | 1 min, Linux | no | keep |
| PR code map (`pr-map.yml`) | pull request | 16 Dec | 20 s, Linux | no | keep |
| PR review trigger (`pr-review-trigger.yml`) | pull request | 16 Dec | seconds | no | keep; its name is read by `pr-review.yml` and `.github/review/pr-risk.test.mjs` |
| PR review (`pr-review.yml`) | `workflow_run` of the trigger, dispatch | 16 Dec | 1.2 min, Linux | no | keep |
| PR review: tests (`pr-review-tests.yml`) | push, pull request touching `.github/review/` or `pr-review*.yml` | 16 Dec | 12 s, Linux | no | keep |
| Release (`release.yml`) | tag `v*`, dispatch (dry run) | 16 Dec | 56 min | no | keep |
| Release: rollout (`release-rollout.yml`) | dispatch | never | none | no | keep: the rollback tool (`releases.md`, "Rollback"), unused until a release goes wrong |
| Release: stable download links (`release-latest.yml`) | dispatch | 12 Dec (1 run) | 30 s | no | keep (re-points the links after a rollback) |
| Hune: reports (`hune-reports.yml`) | schedule every 5 minutes, dispatch | not measured here | not measured here | no | keep (opens the issues of the Report a problem form, #24); not named in the audit of 16 Dec, added when the file reached `main` |
| Upstream watch (`upstream-watch.yml`) | schedule every 6 hours, dispatch | 16 Dec | 25 s, Linux | no | keep |
| Dependabot Updates (`.github/dependabot.yml`, no workflow file) | weekly, Monday | n/a | n/a | no | keep |

GitHub also lists `hune-gecko-linux.yml` (#160, one run, `action_required`)
and `hune-gecko-macos.yml` (#180, 18 runs on `feat/macos-start`: 1 green, 9
red, 8 cancelled) although neither file is on `main`; they are judged with
their pull requests.

No workflow is dead: every file ran in December or is a documented manual
tool (`release-rollout.yml`, `release-latest.yml`).

**Decided on 24 December 2026 (#181):**

- The `test` input of `hune-gecko-windows.yml`, and the inputs only it used
  (`visual`, `lang`, `qa_only`, `qa_preset`), are removed: the full or
  targeted Windows pass is `hune-gecko-test.yml` only.
- `pr-review-tests.yml` stays its own workflow: folding it would add a Node
  step to a required check.
- `update-real.yml` (real update test) is kept.
- macOS: no `checks` matrix. A hosted macOS minute costs ten Linux minutes,
  the host tests are Deno and already run on Windows and Linux, and a
  required `checks (macos)` would block every merge while a macOS runner is
  down. `hune-gecko-macos.yml` stays a build and smoke test on the packaging
  files and on dispatch; reconsider when a macOS build ships.
- The visual bench keeps its 8 shards (4 more runners when it is asked).

Left as they are: the name `Hune Gecko: checks` (its jobs carry the required
checks), and the skipped run `hune-gecko-pr-qa.yml` creates for every other
label (a label cannot be filtered in the `on:` block).

`hune/workflows_test.ts` checks that every workflow file is named in this
section, so a new workflow cannot appear without a line here.

## Repository settings (recommendations; not changed by any script)

- Ruleset on `main` ("Protect gecko and main"): requires "checks (windows)"
  and "checks (linux)" from "Hune Gecko: checks", and nothing else (not
  actionlint). A pull request that only changes docs gets the same two names
  from "Hune Gecko: checks (docs only)".
- Do not require "Windows QA (on demand)": it runs on demand.
- The health gate runs inside "checks (windows)" and "checks (linux)":
  requiring them makes the ratchet binding. "PR code map" is informative
  and should not be required.
- Settings, Actions, General: "Fork pull request workflows from outside
  collaborators: require approval for all outside collaborators".
- Settings, General: "Automatically delete head branches" on, so merged
  agent branches go away by themselves (rule 7).
- Notifications stay as they are (Thomas's choice): the rules above are
  what makes them rarer.

## Results

Measured on 16 December 2026 on `main` (18fe243e) with the repeat matrix,
`-f repeat=8 -f times=3 -f retry=false`: 8 runners times 3 runs, 24 first
attempts per check, no retry. Counts from the `hune-qa` report of each run
(`qa-report.json`, entries `<check>@r<runner>.<n>`). One dispatch per
run: runs of one ref cancel each other (a first dispatch of the second run,
49920526318, was cancelled by that rule and counted nothing).

| Check | Passes in 24 | Rate | Run |
| --- | --- | --- | --- |
| `onboarding-spaces` | 24 | 100 % | [49922444022](https://github.com/hune-browser/hune/actions/runs/49922444022) |
| `engines-brands` | 24 | 100 % | [49922444022](https://github.com/hune-browser/hune/actions/runs/49922444022) |
| `rc14-import-icons` | 24 | 100 % | [49920532070](https://github.com/hune-browser/hune/actions/runs/49920532070) |
| `logo-plates` | 24 | 100 % | [49920532070](https://github.com/hune-browser/hune/actions/runs/49920532070) |
| `import-extensions` | 24 | 100 % | [49920532070](https://github.com/hune-browser/hune/actions/runs/49920532070) |
| `rc18-fades` | 20 | 83 % (4 failures: r0.1, r3.1, r4.1, r7.1) | [49923636912](https://github.com/hune-browser/hune/actions/runs/49923636912) |
| `urlbar-typed` | 24 | 100 % (24 December 2026) | [51489633809](https://github.com/hune-browser/hune/actions/runs/51489633809) |

Before the fixes, from the issue: `onboarding-spaces` 23 of 24,
`engines-brands` 21 of 24. Both are now 24 of 24: the welcome-tab fix
holds, with the same inputs.

- `urlbar-typed` was measured on 24 December 2026 with the same inputs, after
  the fix of #198 (PR #199): no failure left.
- `rc18-fades` stays open as #167 (4 flakes in 20 earlier, 4 in 24 now). The
  cause found there: gaps of more than 100 ms in the frame-by-frame
  sampling of `qa-rc18.ts` (lines 730 to 823). The fix is planned after
  1.0.2 and is not part of this change; the check is not loosened.
- Every other measured check is at 100 %, so no new issue is needed.
