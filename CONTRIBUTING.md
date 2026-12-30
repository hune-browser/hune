# Contributing to Hune

Thank you for helping. Hune is at version 1 and moves quickly, so for anything
larger than a small fix, open an issue first and say what you want to change.

## Language

Code, comments, commits, issues and documentation are in English.

## Quick start

1. Fork the repository and clone your fork. Install [Deno](https://deno.com).
2. Read [`AGENTS.md`](AGENTS.md) (what Hune is and its rules) and
   [`design/README.md`](design/README.md) if you touch the look.
3. Find your way around: `deno task map` (in `gecko/`) writes a note per file
   in `.mission/map`; read the note of a file before changing it.
4. Make one change on its own branch, run the checks below, open a pull
   request against `main`.

Where things are: Hune's own code in `gecko/hune/` (branding, prefs, pages,
scripts), its features in `gecko/browser-features/chrome/common/hune-*`, the
website in `site/`, the design in `design/`, the docs in `docs/` and
`gecko/docs/`.

## Building

See [docs/building.md](docs/building.md). Hune never compiles Gecko: it
packages a prebuilt runtime. If a step seems to need a Gecko build, stop and
open an issue.

The `gecko/` folder is the base source tree Hune is built on. Edit as few of
its files as possible, and list each file you touch in
`gecko/hune/TOUCHED.md`. Hune's own code lives in `gecko/hune/` and in
`browser-features/chrome/common/hune-*`.

## Checks before a pull request

From `gecko/`, both must pass:

```
deno run -A hune/check.ts
deno task test:host
```

They also run on every push and pull request. If you change the interface,
run the packaged browser at least once and attach screenshots.

## Commits

- Subject: `area: what changes (#issue)`, imperative, 72 characters at most.
  Usual areas: `sidebar`, `settings`, `newtab`, `import`, `i18n(ko)`, `qa`,
  `installer`, `ci`, `docs`, `site`.
- One logical change per commit. The why goes in the body when it is not
  obvious.
- Cite the issue as `(#n)`, or `Fixes #n` in the last commit of the pull
  request.
- Bring a branch up to date with `git rebase origin/main` rather than a
  merge, unless the conflicts are complex. No WIP commits on a shared branch.
- Examples: `i18n(ko): native review of Hune's Korean pages (#58)`,
  `import: show progress per data type (#57)`.

## Rules

- Never commit profile data, cookies, passwords or any file read from a real
  browser profile, not even as a test fixture. Build fixtures by hand.
- Secrets stay on the device: never log them, wipe them after use, delete
  temporary copies. Never commit keys or tokens.
- No upstream product name ("Firefox" and the base tree's own name) visible in the interface, except in the credits
  (`deno run -A hune/strings.ts --check`).
- Original work only: no other product's assets, icons or wallpapers.
- Every screen is designed in day and night; see `design/README.md`.
- Every performance claim is measured before it is published.
- Add a dependency only if it is well maintained, and say why in the pull
  request.

## Issues and labels

Issues follow a fixed format (Category, Context, What blocks it, To do,
Depends on, Done when, References); the templates provide it. Labels:
`bug`, `feature`, `docs`, `ci`, `privacy`, `performance`, `i18n`, `import`,
`packaging`, `design`, `a11y`, plus a priority `p1` to `p3`.

Issues suited to a first contribution carry **good first issue**; ones where
help is wanted carry **help wanted**. Comment on an issue before starting so
work is not duplicated.

## Pull requests

- Fill the template. Link the issue with `Part of #n`, or `Fixes #n` if the
  pull request closes it.
- Labels and milestone follow the issue's (a maintainer sets them if you
  cannot): a type (`bug`, `enhancement`, `documentation`), an `area:*`, a
  priority `p1` to `p3`, and the milestone (`v1.0.x` for a patch, `v1.1` for
  a feature).
- An AI reviewer (`.github/workflows/pr-review.yml`) comments on every
  non-draft pull request. It is advice; a maintainer reads and merges.
- Every run of your workflows waits for a maintainer's approval, for
  every pull request from a fork. This is a safety rule, not a judgement of
  your work: it keeps anyone from using the project's runners for something
  else. It can take a day.
- Pull requests that change `.github/`, packaging, import code or agent files
  always get a human review.

## Working with Claude Code (optional)

The maintainer's own `leashr-ship` plugin
([Leashr/leashr-skills](https://github.com/Leashr/leashr-skills), Apache-2.0)
can help: `lsh-prd` (an idea into a spec), `lsh-ship`, `lsh-prove` (check it
in a browser), `lsh-review` and `lsh-pr` (the pull request). It is not enabled
by the repository; install it yourself if you want it
(`claude plugin marketplace add Leashr/leashr-skills`, then
`claude plugin install leashr-ship@leashr`). Nothing in the project needs it.

## Conduct and security

Be kind: see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Report vulnerabilities
privately, as described in [SECURITY.md](SECURITY.md).
