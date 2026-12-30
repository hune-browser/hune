## What and why

<!-- One or two sentences. -->

Closes #

## Checks run

From `gecko/`:

- [ ] `deno run -A hune/check.ts`
- [ ] `deno task test:host`
- [ ] Other (package built, `hune/smoke.ts`, `hune/strings.ts --check`):

Windows test pass: add the label `qa:smoke` (the checks of the change, from
the code map: the `PR code map` comment lists them) or `qa:full`
(every check and the visual bench) once the pull request is ready (drafts
are skipped). A check that failed once and passed when run again alone is
listed as flaky in the run's summary: say here if this change could touch it.

CI rules (`gecko/docs/ci-rules.md`):

- [ ] `check.ts` and `test:host` passed locally before every push
- [ ] The targeted Windows run passed before the full one; the whole report read
- [ ] No failing check rerun by hand hoping it passes; no area left out with `qa_only`
- [ ] No flaky check introduced (a flaky one has an issue labelled `ci`)
- [ ] The tip is green; the branch is deleted once merged

## Rendering

<!-- Always show the rendered result: interface changes day and night; README, profile, site and docs changes light and dark. -->

| Light / day | Dark / night |
| --- | --- |
|  |  |

## Checklist

- [ ] The rendered result is shown above (light/dark, or day/night for the browser)
- [ ] No profile data, secrets or real browser files committed
- [ ] No upstream product name visible in the interface
- [ ] Files touched in the base tree listed in `gecko/hune/TOUCHED.md`
- [ ] Fixes #N, with the check that failed before and passes now; the issue
      is closed only with that evidence
- [ ] Code map: `deno task map` rerun and the notes of the changed files
      read; if the structure changed (new file, import, pref or QA check),
      the issue's "Code map" section updated
- [ ] No screenshot or quote with personal data (emails, names, accounts)
- [ ] Commit subjects read as release notes (`area: what changes`): they
      become the CHANGELOG.md section of the next release

Ready for the next release: label it `ready to ship`. Once merged and the
default branch is green, shipping is `deno task release patch --yes`
(`gecko/docs/releases.md`, "How to ship 1.0.1").
