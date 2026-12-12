# Cutting v1.0.0

Superseded in its ordering by `v1-issue-audit.md` section C (2026-12-12: RC19
declared stable, R2 secrets set, an unsigned v1.0.0 first, signed 1.0.1 later,
no `release/1.x` branch for now, merge through a local branch named without
`release/`). Read both; this file keeps the detail of each step. Facts below
were checked on 2026-12-08: re-check anything marked "check" right before
running it. How a release works in general: `docs/releases.md`.

Placeholders: `$R` is `hune-browser/hune`.

## 0. What must be true first

| Gate | Where | State on 2026-12-08 |
| --- | --- | --- |
| Thomas's hand test of the last candidate installer, then "go" | #54, #66, #57, #1 | waiting |
| Milestone `v1.0` has nothing open but #54 (and the items Thomas chose to carry) | `gh issue list -R $R --milestone v1.0` | #66, #57, #49, #48, #47, #37, #32, #30, #1, #54 open |
| #37 / #4: no Floorp runtime with Firefox 161.0.1 exists, so v1.0.0 ships Firefox 161.0 | `docs/upstream.md` "State on 2026-12-08" | decided: release on 161.0 and say so |
| #30 Chromium import proven on a real profile, or listed as a known limit | #30 | not proven |
| Signed installer (SignPath, #2, #3) | milestone `v1.0 announcement` | not part of the tag: decide below |

Decision for Thomas: v1.0.0 tagged with `HUNE_SIGNPATH` off ships an unsigned
installer (SmartScreen warns). The plan in the milestones puts the first
signed release in `v1.0 announcement`, so the announcement waits for a
`1.0.1` signed build, and v1.0.0 is a quiet release.

## 1. Pre-flight (read-only)

```
cd gecko
git fetch origin
git status                                   # clean, on gecko, at origin/gecko
deno run -A hune/upstream.ts status          # exit 10 = Firefox ahead of the runtime
deno run -A hune/check.ts
deno task test:host
deno run -A hune/strings.ts --check
deno test -A hune/branding_residue_test.ts   # the residue guard (ratchet: hune/residue-baseline.json)
gh run list -R $R --branch gecko -L 3        # the tip's checks: green, no "in progress"
```

- The release workflow's guard refuses a commit with a failed or running
  check run, and the flaky checks of #49 (retried once since this branch)
  can still turn a run red: re-run until the tip of the merged `main` is
  green, do not tag a red tip.
- Installer smoke on the exact commit: one run of
  `gh workflow run hune-gecko-windows.yml --ref gecko -f test=true` (the
  Windows test pass builds the installer and runs `hune/installer/smoke.ps1`),
  or take the run of the commit's CI. Thomas installs that installer by hand
  once (`TESTER.md` short list).
- Release plumbing (`docs/releases.md` "Setup"):
  - `gecko/hune/release-public-key.txt` is not `NONE-YET` (it is set).
  - Environment `release` has the required reviewer and the branch policies
    `v*`, `main`, `release/*`:
    `gh api repos/$R/environments/release/deployment-branch-policies --jq '.branch_policies[]|[.type,.name]|@tsv'`.
  - Its secrets: on 2026-12-08 `gh secret list --env release -R $R` showed
    only `HUNE_RELEASE_KEY`. **`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
    `R2_SECRET_ACCESS_KEY` are missing**: the release job would fail at the
    upload. Create the R2 token ("Object Read & Write" on `hune-dl` only) and
    `gh secret set <name> --env release -R $R` for each. Check the bucket
    answers on `https://dl.hunebrowser.app/` (domain setup in the releases doc).
  - Rulesets: `gh api repos/$R/rulesets --jq '.[]|[.id,.name,.enforcement]|@tsv'`
    shows "Protect gecko and main", "Protect release branches" and "Protect
    release tags".
  - Signing: leave `HUNE_SIGNPATH` unset unless #2 and #3 are done.

## 2. Version bump

One source of truth: `gecko/hune/version.json` (`{ "version": "0.1.0-gecko.1" }`
now). Read by `hune/package.ts` (the package and `hune-release.json`),
`hune/installer.ts` (Inno Setup, file properties `1.0.0.0` from `1.0.0`) and
the release workflow's guard (the tag must be `v` + this version). The update
code orders versions semantically, so `1.0.0` is newer than every
`0.1.0-gecko.N`.

Change, in one commit on `gecko` (before the merge), message
`release: 1.0.0`:

| File | What |
| --- | --- |
| `gecko/hune/version.json` | `"1.0.0"` |
| `gecko/TESTER.md:450` | "version `0.1.0-gecko.N`" becomes "version `1.0.0`" |
| `gecko/docs/signpath-application.md:123` | the sentence "Versions follow `0.1.0-gecko.N` while pre-alpha" becomes the 1.x rule of `docs/releases.md` |
| `README.md` ("Pre-alpha. There is no public release yet...") | only when Thomas does the README with the GIFs (postponed): say so, do not edit it for the cut |
| `AGENTS.md` Status paragraph and roadmap item 3 | tag done, `main` is the branch, `gecko` gone (step 7) |
| `gecko/docs/releases.md` header (status lines) | "no release made yet" becomes the v1.0.0 date once published |
| `gecko/JOURNAL.md`, `gecko/PROGRESS.md`, `gecko/HANDOFF.md` | one dated entry for the cut (the release tag rules in `docs/releases.md` ask for JOURNAL.md) |

Do not change (found with `grep -rIn "0\.1\.0"`):

- `gecko/package.json` (`12.21.4`) is Floorp's version, not Hune's.
- `gecko/static/installers/stub-win64-installer/` (`package.json`,
  `Cargo.toml`, `tauri.conf.json`, `0.1.0`): Floorp's stub installer, not
  shipped by Hune.
- Test fixtures (`release_test.ts`, `update_test.ts`, `installer_test.ts`,
  `packs_test.ts`): arbitrary versions for the code under test.
- Measurements and history that name the build they were taken on
  (`docs/light.md`, `docs/connections.md`, `docs/releases.md` "Measured on
  0.1.0-gecko.1", `docs/verification-v09.md`, `BACKLOG.md`,
  `HuneUpdateCore.mjs:272` comment, `JOURNAL.md`, `PROGRESS.md`, `HANDOFF.md`).
- The site has no version string (check: `grep -rIn "0\.1\.0" site/`
  finds none); the release notes line reaches it through step 5.

Check after the bump: `deno run -A hune/check.ts` and `deno task test:host`
(`installer_test.ts` covers the file version), then
`deno run -A hune/package.ts` is not needed locally: the workflow builds it.

## 3. Merge `gecko` into `main`

State: `main` holds the old Servo tree plus 4 commits of private notes and
git-crypt'ed research that `gecko` does not have; `gecko` is 591 commits
ahead. The repository's default branch is `gecko` today. A dry merge shows
two conflicts: `README.md` and `.private/NOTES.md` (git-crypt).

1. Open a pull request `gecko` into `main` (the checks run on
   `pull_request` for both branches):
   `gh pr create -R $R --base main --head gecko --title "v1.0.0: gecko into main"`.
   A pull request cannot be merged with a red check; fix or re-run first.
2. Resolve in a local merge, not on the web, because of git-crypt (the filter
   flags are the ones this machine uses without the key):
   ```
   git switch -c release/merge-gecko origin/main
   git -c filter.git-crypt.smudge=cat -c filter.git-crypt.clean=cat -c filter.git-crypt.required=false merge --no-ff origin/gecko
   ```
   Keep `gecko`'s `README.md` (the Servo one is obsolete); for
   `.private/NOTES.md` keep the newest content (`main`'s two notes commits are
   private notes), decrypted by Thomas with `git-crypt unlock` if he wants a
   real merge. Push the branch and merge by pull request, **merge commit, no
   squash** (history stays for the tag's release notes).
3. Merge `origin/site` too, or decide it stays a separate line. `site` is a
   full-tree branch with 29 commits that `gecko` does not have (compare and
   docs pages, #68) and `gecko` has 282 that `site` does not. Cloudflare's
   production branch is `site` (below). Before the cut:
   `git merge origin/site` into the merge branch (resolve `site/` only) so
   `main`'s `site/` is current, then keep Cloudflare on `site` until step 6.
4. What moves, and it moves by itself with the merge, because the workflows
   exist only on `gecko` (`main` has `.github/assets` only):
   `hune-gecko-checks.yml`, `hune-gecko-test.yml`, `hune-gecko-windows.yml`,
   `pr-review*.yml` (and `.github/review/`), `release.yml`,
   `release-rollout.yml`, `upstream-watch.yml`, issue and PR templates, and all
   of `gecko/`, `docs/`, `design/`, `site/`. After the merge:
   - Scheduled workflows (`upstream-watch.yml`) and `workflow_dispatch` run
     from the default branch: switch it (step 4).
   - The checks and review workflows already list `branches: [gecko, main]`.
     In a follow-up commit on `main` after `gecko` is gone, reduce them to
     `[main]` (`hune-gecko-checks.yml`, `pr-review-tests.yml`,
     `pr-review-trigger.yml`) and rename the `hune-gecko-*` workflows only if
     Thomas wants the churn (`docs/releases.md` and the issues name them).
   - The environment `release` already allows `main`. `release-rollout.yml`
     runs from `main`.
5. Branch protection: the ruleset "Protect gecko and main" already covers
   `main` (no deletion, no force push). After step 7 remove `refs/heads/gecko`
   from its condition. Optional, Thomas's call: require status checks and a
   review on `main`; do it after the tag, or the release commit cannot be
   pushed without a pull request.

## 4. Default branch

After the merge and a green run on `main`:

```
gh api -X PATCH repos/$R -f default_branch=main
gh repo view $R --json defaultBranchRef -q .defaultBranchRef.name   # main
```

The release guard "Commit is on the default branch or a release branch" reads
`default_branch`: tagging before this fails with a plain message.

Open pull requests and branches based on `gecko` (`features/*`, `fix-*`):
none is open on 2026-12-08 (`gh pr list`); the older branches stay.

## 5. Tag and release

On `main`, at the merge commit (green checks), with the notes head below
saved in a file (`releases.md`, "How to ship 1.0.1", for what it does):

```
git switch main && git pull --ff-only
cd gecko
deno task release 1.0.0 --notes ../notes-1.0.0.md --dry-run   # read it
deno task release 1.0.0 --notes ../notes-1.0.0.md --yes
```

It bumps `version.json` (step 2's table: `TESTER.md` too; `AGENTS.md`,
`signpath-application.md` and the releases doc header stay by hand),
writes `CHANGELOG.md`, waits for the release commit's checks and tags
`v1.0.0` with `rollout: 100`. By hand it would be:

```
jq -r .version gecko/hune/version.json         # 1.0.0
git tag -a v1.0.0 -m "Hune 1.0.0" -m "rollout: 100"
git push origin v1.0.0
```

A first release has no previous release, so no update test (`docs/releases.md`
step 3) and no `files/` diff: everything goes up. The `rollout:` line is
optional (a first release goes to everyone; keep 100).

The workflow then (`docs/releases.md` "How a release is made"):

1. Guards (public key, tag equals version, commit on `main`, checks green).
2. Windows build: checks, package, per-file set, installer, smoke tests, a
   **draft** GitHub release.
3. **Wait for Thomas** in the environment `release`: download the draft,
   install it, run `TESTER.md`'s short list, then approve the job. The job
   signs the manifest (`release.ts sign`), uploads to `hune-dl`, publishes the
   release, writes `updates/hune-release.json` last and reads it back from
   `https://dl.hunebrowser.app/updates/hune-release.json`.
4. A pull request on the `site` branch with the release notes line
   (`site/content/roadmap.js`): reword it for people, merge it.

Release notes draft (the workflow writes commit subjects grouped by area;
replace the head with this, from the closed milestone issues and
`gecko/PROGRESS.md`):

> Hune 1.0.0, first public release, Windows x64. A browser built on Gecko with
> its own interface: vertical tabs with folders, spaces, compact mode, split
> view, a command palette (F2), day and night themes, strict tracking
> protection with uBlock Origin offered at first start, import from Firefox
> and Chromium browsers, 12 interface languages, mods, signed updates.
> Built on Firefox 161.0; Floorp's runtime has no 161.0.1 yet, the update
> follows when it does (#37). Known limits: import from Chromium browsers has
> not been checked on a large real profile (#30); the installer is not
> code-signed yet (SmartScreen will ask; #2, #3); a first launch can
> rarely stay blank on some machines and is retried by the QA only (#49).
> Memory and speed figures: `docs/light.md`.

Trim the last three limits to what is true on the day.

## 6. Site and domain (Cloudflare)

- `hunebrowser.app` is served by Cloudflare from the `site` branch (the
  release workflow opens its pull requests there). Keep it that way for the
  cut: the site does not depend on the merge. Merge the release-notes pull
  request on `site`, check `https://hunebrowser.app/`.
- Optional, after the tag: move Cloudflare's production branch to `main`
  (Workers and Pages, the project, Settings, Builds, production branch, root
  directory `site`), then retire the `site` branch and point the release
  workflow's site job at `main`. Not needed for v1.
- Download page: it must point at the GitHub release asset or at
  `dl.hunebrowser.app`; check the link after publishing.
- Check by hand after publishing: the manifest signature is checked by the
  browser itself; open `https://dl.hunebrowser.app/updates/hune-release.json`
  and see `"version": "1.0.0"`.

## 7. After the tag: delete `gecko`

Only when `main` has the tag, a green run and the default branch is `main`:

```
git push origin --delete gecko      # allowed only after removing "gecko" from the ruleset
git fetch --prune
```

1. Edit the ruleset "Protect gecko and main": remove `refs/heads/gecko`
   (Settings, Rules, Rulesets). The ruleset forbids the deletion until then.
2. Workflows: `branches: [gecko, main]` becomes `[main]` (step 3.4).
3. Docs that name `gecko` as a branch (`AGENTS.md`, `gecko/docs/*.md`,
   `HANDOFF.md`): a grep for "`gecko` branch" and one pass; the folder
   `gecko/` keeps its name.
4. `upstream.ts` and the upstream watch read the default branch: no change.

## 8. Issues to close

After the release is published and checked:

- Close: #54, #66, #57, #48, #47, #32, #1 (comment each with the release
  link; #1 and #32 say "closes when gecko lands in main"), #49 and #37 only
  if resolved (otherwise move them to `v1.1` with a comment), #30 (or move it
  to `v1.1` with the limit stated), #4.
- Then close the milestone `v1.0`: `gh api -X PATCH repos/$R/milestones/1 -f state=closed`.
- Milestone `v1.0 announcement` (#35 domain and pages, #2 and #3 SignPath and
  first signed release, #69 Open Graph image) stays open.
- Open an issue for 1.0.1: Firefox runtime update when Floorp ships it.

## 9. Announcement prerequisites (milestone `v1.0 announcement`)

Do not announce before:

1. #35: domain and the missing site pages live.
2. #2 and #3: SignPath approved and a signed installer published (probably
   `1.0.1`, tagged the same way from `main`).
3. #69: the Open Graph image redone (links shared on social networks).
4. The landing page says "Download" and not "Soon"; the README updated with
   GIFs (postponed by Thomas).
5. A clean install and an update from v1.0.0 to the next release tested once
   (the first update test runs with the second release).

## 10. Rollback

Hune never installs an older version, so a rollback is a new higher version
(`docs/releases.md` "Rollback"):

| Where it went wrong | Action |
| --- | --- |
| The workflow failed before approval | Nothing is public: delete the draft release, fix on `main`, delete **no** tag (tags `v*` cannot be deleted or moved by the ruleset), tag `v1.0.1` instead. Bump `version.json` first. |
| Failed after approval, before `hune-release.json` was written | Installs still see no release. Fix and tag `v1.0.1`. Files already under `files/` and `packs/` stay. |
| Published and bad | `gh workflow run release-rollout.yml --ref main -f version=1.0.0 -f rollout=0` (stops the spread), then `1.0.1` as in the releases doc: branch `release/1.0.1` from the good commit, `version.json`, tag `v1.0.1` with `rollout: 100`. For a first release there is no older build: the fix goes forward. |
| The merge into `main` was wrong | `main` is protected against force pushes: revert with `git revert -m 1 <merge>` on a branch and a pull request; `gecko` is still there until step 7, so delete it last. |
| Default branch switched too early | `gh api -X PATCH repos/$R -f default_branch=gecko` (works while `gecko` exists). |

Do not delete `gecko` until `v1.0.0` has run for a few days on real installs;
it is the cheapest rollback path for the merge.
