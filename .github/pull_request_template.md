## What and why

<!-- One or two sentences. -->

Closes #

## Checks run

From `gecko/`:

- [ ] `deno run -A hune/check.ts`
- [ ] `deno task test:host`
- [ ] Other (package built, `hune/smoke.ts`, `hune/strings.ts --check`):

Windows test pass: add the label `qa:smoke` (smoke preset, about 13 min) or
`qa:full` (every check and the visual bench, about 17 min). A check that
failed once and passed when run again alone is listed as flaky in the run's
summary: say here if this change could touch it.

## Screenshots

<!-- Interface changes only: day and night. -->

| Day | Night |
| --- | --- |
|  |  |

## Checklist

- [ ] No profile data, secrets or real browser files committed
- [ ] No upstream product name visible in the interface
- [ ] Files touched in the base tree listed in `gecko/hune/TOUCHED.md`
- [ ] Commit subjects read as release notes (`area: what changes`): they
      become the CHANGELOG.md section of the next release

Ready for the next release: label it `ready to ship`. Once merged and the
default branch is green, shipping is `deno task release patch --yes`
(`gecko/docs/releases.md`, "How to ship 1.0.1").
