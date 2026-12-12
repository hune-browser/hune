# v1 audit: issues, branches, cut plan

Written 2026-12-12 on RC19 (gecko d62fbcb9), for Thomas's go. Nothing in it was
run against GitHub: no issue touched, no branch deleted, no tag. "Verified"
means checked in the code or with `gh`; "unverified" means judged from the
issue text and left for a quick look. `$R` is `hune-browser/hune`.

Facts checked with `gh` on 2026-12-12: default branch `gecko`; rulesets
"Protect gecko and main" (no deletion, no force push, **no required pull
request**), "Protect release branches" (`release/*`), "Protect release tags"
(`v*`: no deletion, no update); environment `release` secrets
`HUNE_RELEASE_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
(names only, values never read); `HUNE_SIGNPATH` unset; one open pull request
(#78, `upstream-162`); no release yet; milestones `v1.0` (3 open),
`v1.0 announcement` (3 open), `v1.1` (25 open).

## A. Issues (78 open)

Proposed new milestone: **`v1.0.x`** (fixes and the Firefox 162 runtime,
`1.0.1`, `1.0.2`...). Whatever is not listed below stays where it is.

### Close after the v1.0.0 release (done)

| # | Why (evidence) |
| --- | --- |
| 54 | The cut itself: close once the tag and release are public and `main` is the default branch. |
| 71 | RC11 list: superseded by RC11 to RC19 (`gecko/HANDOFF.md`, `gecko/docs/prd-rc11.md`) and Thomas's RC19 verdict. |
| 109 | RC13 list: shipped in RC13, then RC14 to RC19 on `gecko`. Firefox 162 and perf-v2 were left out on purpose: they live on in #37 and #89. |
| 75 | Warm-profile bench done 2026-12-09 (`hune/bench-browsers.ts --warm`, compare page leads with it, comment on the issue). Leftover (DuckDuckGo warm, re-run on the v1 build): note it in #89. |
| 82 | Blog section live since 2026-12-10, two posts (`HANDOFF.md`). |
| 81 | The "Arc is closing" post exists (`HANDOFF.md`). Close unless Thomas wants a separate page. |
| 87 | Setting exists: `hune.compact.sidebarMode` push or float, default push (`hune/prefs/sidebar.js:30`, `hune/rc13_test.ts`). |
| 33 | Sleeping tabs settings: commit 77c8aca5 "(#33)". |
| 34 | Startup: merge 22b40b21 "(#34, #5)", then the perf passes. Further work goes in #89. |
| 31 | Accessibility pass on Hune's pages: commit a53c0bef "(#31)", `docs/accessibility.md`. The browser chrome is not covered: say so when closing, or keep it open. |
| 104 | Duplicate of #52 (it says "extends #52"): close, keep #52. |
| 105 | Duplicate of #24 (feedback without telemetry): close, keep #24 and add "no GitHub account" to it. |

Probably done, unverified (look, then close): #6 (the `photos` wallpaper and
pack exist, `hune/prefs/hune.js`), #101 (the page translator is enabled,
`browser.translations.enable`, and sits in the main menu, see the header of
`hune-site/index.ts`), #102 (`hune/chrome/pages/downloads.js` exists), #35
(domain live, compare and docs published: check the remaining pages).

### For 1.0.x (move to `v1.0.x`, or keep in the announcement milestone)

| # | Note |
| --- | --- |
| 37 | Firefox 162 runtime: PR #78 (`upstream-162`) is ready. Merge after v1.0.0 is out and tag 1.0.1 (a runtime change is a security release, starts at 100 %). |
| 4 | Standing task "follow Firefox releases": keep open, milestone `v1.0.x`. |
| 2, 3 | SignPath and the first signed release: `dl.hunebrowser.app` now exists, so the application can go in. The signed build is 1.0.1. Keep in `v1.0 announcement`. |
| 91 | In-app update: the code exists (`HuneUpdate.sys.mjs`, signed manifest, staged rollout, `update-smoke.ts` in the release job). Only a real 1.0.0 to 1.0.1 update proves it: keep open until tested by hand. |
| 44 | Optional packs are merged (f52fce9d); `PACKS_BY_DEFAULT` stays false until the packs are on R2. |
| 76 | Chromium import history reads 0 (not fixed, `HANDOFF.md`): list it as a known limit in the 1.0.0 notes. |
| 52 | What's new: the menu item "Help and what's new" only opens the GitHub releases page (`hune-theme/appmenu.ts:309`). Still needed. |
| 114 | Site colour audit (P1): not a blocker for friends, a blocker for the announcement. Move to `v1.0 announcement`. |
| 115 | Repo tidy: this document is most of it. Left: delete the branches (B), the README status line (C step 2), then close. |
| 92 | Every change by pull request after v1: do it right after the tag (C step 9). |

### Still needed, after v1 (leave as they are)

- Native reviews #12 to #21 (help wanted; #18 has a partial review, PR #58, so the issue rightly stays open).
- Platform and packaging: #36, #39, #40, #41, #62, #63 (nine Windows App SDK files, listed open in `docs/verification-v09.md:217`), #61, #90.
- Privacy and research: #8, #9, #10, #11, #23, #24, #25, #26, #98, #99 (the site panel exists, the per-site report does not), #100 (undo exists for tabs and folders, not for spaces).
- Features: #67, #84 (a command palette exists, Floorp's, on **F2**, `hune/prefs/hune.js:461`; Ctrl+K and switch-space and find-tab commands do not), #85, #86, #88, #94, #95 (Glance exists on Alt+click, not Ctrl+click), #96, #97, #103 (reader view is themed, notes are not), #108, #79, #80 (Arc import: only an icon mapping exists, `import.js:836`; Arc closes at the end of December 2026, so this is the first after-v1 feature).
- Site and docs: #73 (unverified, on the `site` branch), #83, #106, #107, #110, #111, #112, #113.
- #89 performance, with `perf-v1` and `perf-v2` waiting (B).

## B. Branches (remote, 29)

"Merged" = an ancestor of `origin/gecko` (checked with `git merge-base --is-ancestor`).

| Branch | State | Recommendation |
| --- | --- | --- |
| `gecko` | tip d62fbcb9, default | Keep until v1.0.0 has run a few days, then delete (C step 11). |
| `main` | 4 notes commits, old Servo tree | Keep: becomes the default. |
| `site` | 68 ahead, Cloudflare's production branch | Keep. |
| `site-og` | 40 ahead of gecko, 0 ahead of `site` (an ancestor of `site`) | Delete: nothing unique. |
| `upstream-162` | 3 ahead, PR #78 open | Keep, merge after v1.0.0. |
| `upstream/floorp-v12.21.5` | bot branch, 1 ahead | **Keep until #78 is merged.** `upstream-watch.yml` (lines 164 to 170) opens a new pull request when this branch is gone and no pull request names it as head. Delete after #78. |
| `perf-v1` | 1 unique commit: bench tools (`bench-ab.ts`, `peek-probe.ts`, `startup-probe.ts`, `light.md`); its earlier work is merged | Keep, pull request after v1 (#89), then delete. |
| `perf-v2` | 2 unique commits: two built-in add-ons no longer shipped, `light.md` plan | Keep: needs the bench A/B (`HANDOFF.md`). Pull request after v1. |
| `features/v09-p7-mockup` | 1 unique commit (mock-up 08, new tab) | Delete: superseded by the redesign (Thomas's call, it is unmerged work). |
| `spike/v09-p4-mica` | 2 unique commits, "not for merge" | Delete. |
| `fix-v1-closeout`, `fix-x1`, `rc10-a`, `rc10-b`, `rc10-c`, `rc10-d`, `rc13`, `rc13-pages`, `rc13-ui`, `rc14-fix`, `rc14-pages`, `rc14-review`, `rc14-ui`, `rc15-ui`, `rc15-zoom`, `rc16-folders`, `rc16-misc`, `rc16-pages`, `rc17-pages`, `rc17-spacing`, `rc17-urlbar`, `rc18-fix`, `rc19-fix` | all merged | Delete. |
| `release-prep` | this work | Keep until its pull request is merged. |

No `release/*` branch exists. Do not name a throwaway merge branch
`release/...`: the ruleset would stop its deletion.

Delete commands (not run). Run them after the gecko to main merge:

```
for b in fix-v1-closeout fix-x1 rc10-a rc10-b rc10-c rc10-d rc13 rc13-pages rc13-ui \
  rc14-fix rc14-pages rc14-review rc14-ui rc15-ui rc15-zoom rc16-folders rc16-misc \
  rc16-pages rc17-pages rc17-spacing rc17-urlbar rc18-fix rc19-fix site-og \
  spike/v09-p4-mica features/v09-p7-mockup; do
  git push origin --delete "$b"
done
git fetch --prune
# after #78 is merged
git push origin --delete upstream/floorp-v12.21.5 upstream-162
# after the perf pull requests are merged
git push origin --delete perf-v1 perf-v2
```

Local worktrees named in #115 (`hune-bench`, `hune-closeout`, `hune-site-*`,
`hune-upstream-wt`, `hune-wt`, `hune-rc13-*`): `git worktree list`, then
`git worktree remove <path>` for those no longer used.

## C. The v1 cut, against today's reality

What changed since `release-v1.md` (2026-12-08):

- The R2 secrets are set and `dl.hunebrowser.app` answers (404 while empty).
  The release job can upload. `HUNE_SIGNPATH` stays unset: every SignPath
  step is `if: vars.HUNE_SIGNPATH == 'on'`, so an unsigned tag builds,
  smoke-tests and releases normally. No manual `gh release create` is needed.
- `release.yml` gets one escape hatch (this branch): the repository variable
  `HUNE_R2=off` skips the three R2 steps and the R2 secrets check and
  publishes on GitHub only. Unset keeps today's behaviour (upload on, secrets
  required). Tested in `hune/release_workflow_test.ts`. Use it only if the
  upload fails on the day: a release made with it off is invisible to installed
  browsers, which read `https://dl.hunebrowser.app/updates/hune-release.json`.
- The rulesets do not require a pull request on `main`. A pull request is
  still the way to run the checks first and keep history readable.
- `hune-gecko-windows.yml` builds on pushes to `gecko` only (line 49).
- The first release has no previous one: no update test, everything uploaded.
- The command palette is **F2**, not Ctrl+K (fixed in `release-v1.md`).

### Do not tag a friends' installer `v*`

A `v*` tag starts the release workflow and can never be deleted or moved. A
stopgap for friends before the cut needs another tag name:

```
R=hune-browser/hune; TMP=$(mktemp -d)
gh run download 48982060078 -R $R -n Hune-0.1.0-gecko.1-windows-x86_64-setup.exe -D "$TMP"
gh release create preview-rc19 -R $R --target d62fbcb9 --prerelease \
  --title "Hune RC19 (preview, unsigned)" \
  --notes "Unsigned preview of the v1 candidate. SmartScreen will warn: More info, Run anyway." \
  "$TMP"/*.exe
```

The artifact is from run 48982060078 (RC19, success, expires 2026-12-26). It
reads 0.1.0-gecko.1 inside and does not update by itself; 1.0.0 is newer by
version order. The proper cut below is about an hour of CI, so the stopgap is
only worth it if friends need the installer today.

### Exact sequence (unsigned v1.0.0, signed 1.0.1 later)

Recommendation on `release/1.x`: **not now.** A tag can be cut from `main` at
any commit; the branch is for when `main` has moved on to 1.1 work and 1.0
needs a fix (the workflow guard already accepts `release/*`). The signed 1.0.1
is tagged from `main` the same way.

1. **Pull request `release-prep` into `gecko`** (docs, workflow switch, this
   audit): `gh pr create -R $R --base gecko --head release-prep`. Merge when
   green (merge commit).
2. **Version bump**, branch `release-1.0.0` from `gecko`, pull request, merge:
   `gecko/hune/version.json` to `{ "version": "1.0.0" }`; `gecko/TESTER.md:450`
   ("version `1.0.0`"); `gecko/docs/signpath-application.md:123` (the 1.x rule);
   `README.md` status paragraph ("Pre-alpha. There is no public release yet",
   line 26: say there is an unsigned v1 and SmartScreen warns);
   `branches: [gecko]` to `[gecko, main]` in `hune-gecko-windows.yml:49`.
   Check: `cd gecko && deno run -A hune/check.ts && deno task test:host`.
3. **Merge branch for `main`**, local because of git-crypt, name without `release/`:
   ```
   git fetch origin
   git switch -c merge-gecko-into-main origin/main
   git merge --no-ff origin/gecko
   ```
   Two conflicts: `README.md` (take gecko's) and `.private/NOTES.md`
   (encrypted on both sides; main's 4 commits add 4 lines and remove 2 in all
   of the files). Thomas does that one with the key: `git-crypt unlock`,
   `git checkout --theirs .private/NOTES.md`, re-add by hand what
   `git diff b17615c0 origin/main -- .private/NOTES.md` shows, `git add`,
   commit. `docs/research/*` is encrypted on both sides: no conflict.
   `git push origin merge-gecko-into-main`.
4. **Pull request `merge-gecko-into-main` into `main`**, merge commit, no
   squash, once `hune-gecko-checks` is green on it. `site` stays its own
   branch (the cut does not need it).
5. **Default branch**: `gh api -X PATCH repos/$R -f default_branch=main`, then a
   green run on `main` (`gh workflow run hune-gecko-windows.yml --ref main -f test=true`).
6. **Pre-flight on `main`**: `deno run -A hune/upstream.ts status` (exit 10 is
   expected, Firefox 162 is ahead: ship 161.0 and say so);
   `jq -r .version gecko/hune/version.json` is 1.0.0;
   `gh secret list --env release -R $R` shows the four names;
   `gh variable list -R $R` shows neither `HUNE_SIGNPATH` nor `HUNE_R2=off`.
7. **Tag**, on `main` at the merge commit:
   ```
   git switch main && git pull --ff-only
   git tag -a v1.0.0 -m "Hune 1.0.0" -m "rollout: 100"
   git push origin v1.0.0
   ```
   The workflow: guard, Windows build (checks, package, installer, smoke
   tests), a draft release; then `release` **waits for Thomas** in the
   environment `release`: install the draft's installer, run `TESTER.md`'s
   short list, approve. It signs the manifest, uploads to R2, publishes,
   writes `hune-release.json` last and reads it back from
   dl.hunebrowser.app. The `site` job then opens a pull request on `site`
   with the release notes: reword and merge. If the R2 upload fails:
   `gh variable set HUNE_R2 -R $R --body off`, re-run the failed jobs, then
   `gh variable delete HUNE_R2 -R $R`.
8. **Release notes**: `gh release edit v1.0.0 -R $R --notes-file <file>`: not
   code-signed (SmartScreen: More info, Run anyway), Firefox 161.0 (162 in
   1.0.1), command palette on F2, known limit: Chromium import history count.
9. **Process (#92)**: add "require a pull request" for `main` to the ruleset
   "Protect gecko and main".
10. **Issues**: close the list in A, create `v1.0.x`, move #37 #4, comment with
    the release link, `gh api -X PATCH repos/$R/milestones/1 -f state=closed`.
11. **After a few days on real installs**: remove `refs/heads/gecko` from the
    ruleset, `git push origin --delete gecko`, reduce the checks and review
    workflows to `[main]`, one pass over docs naming the `gecko` branch, then
    the delete list of B.
12. **1.0.1 signed**: merge #78 (Firefox 162), apply to SignPath, set
    `HUNE_SIGNPATH=on` with `SIGNPATH_*` and the secret `SIGNPATH_API_TOKEN`,
    bump `version.json`, `git tag -a v1.0.1 -m "Hune 1.0.1"`. That run does
    the update test 1.0.0 to 1.0.1 for the first time; check it by hand on an
    installed 1.0.0.

Rollback: `release-v1.md` section 10. Tags `v*` are permanent, so a bad tag
is never deleted: the fix is the next version.

## Decisions Thomas must confirm

1. Unsigned v1.0.0 as the stable release now (SmartScreen warns), signed 1.0.1 later.
2. No `release/1.x` branch for now.
3. Merge by pull request with a merge commit; `site` stays a separate branch.
4. Delete the merged branches, `site-og`, the spike and the mock-up branch; keep `perf-v1`, `perf-v2`, `upstream-162`, its bot branch, `site`.
5. The closing list in A (and the duplicates #104, #105).
6. Whether friends need the `preview-rc19` stopgap today.
7. Merging `.private/NOTES.md` is his (needs the git-crypt key).
