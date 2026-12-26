# Upstream tracking and security releases

Hune on Gecko is three layers, each with its own upstream:

| Layer | Upstream | Pinned in |
| --- | --- | --- |
| Firefox runtime (Gecko, prebuilt) | Firefox, built by Floorp-Runtime | `floorp-runtime.lock.json` (Floorp's file) |
| Floorp's tree (UI, modules, patches) | `Floorp-Projects/Floorp` | `hune/upstream.json` |
| Hune's layer | this repository | `hune/`, `browser-features/chrome/common/hune-*`, edits in `hune/TOUCHED.md` |

Hune never compiles Gecko. The runtime moves when Floorp locks a newer
Floorp-Runtime build, which Hune gets by moving to that Floorp release.

## Check (any time, a few seconds)

```
deno run -A hune/upstream.ts status
```

It needs only `git` (it reads tags with `git ls-remote`; no GitHub API, no
token). It prints the pinned Floorp release against the latest, the locked
runtime against Floorp-Runtime's newest build, and the runtime's Firefox
version against Firefox's latest release tag
(`FIREFOX_<version>_RELEASE` in `mozilla-firefox/firefox`). Exit code 10
means Firefox has shipped a release newer than Hune's runtime.

Firefox ships security fixes as releases (dot releases between the
four-weekly majors), so **exit 10 is the security signal**. Then:

1. Read Mozilla's advisory for that version
   (mozilla.org/security/advisories). If it fixes nothing rated high or
   critical, note it in `JOURNAL.md` and wait for the next Floorp release.
2. Otherwise look for a Floorp release that locks a runtime with that
   Firefox version (`status` shows Floorp-Runtime's newest build; its
   `windows-x86_64-application-ini.zip` asset gives its Firefox version).
   If one exists, update to it (next section).
3. If Floorp has not built it yet, Hune cannot ship the fix without
   compiling Gecko. Say so in the release notes and in `HANDOFF.md`; do not
   relock the runtime to an unreleased Floorp build without testing
   Floorp's runtime patches against it (`tools/patches`).

## Update to a new Floorp release

```
deno run -A hune/upstream.ts update v12.22.0            # dry run, writes nothing
deno run -A hune/upstream.ts update v12.22.0 --write    # applies it
```

The tool shallow-clones the pinned Floorp release and the new one into
`_dist/upstream/` and compares, file by file, the old release (base), the
working tree (Hune) and the new release (upstream):

| Result | Meaning | What `--write` does |
| --- | --- | --- |
| unchanged | upstream did not change it | nothing |
| take | only upstream changed it | writes upstream's version |
| delete | upstream removed a file Hune never touched | removes it |
| keep | Hune's version already equals upstream's | nothing |
| merged | both changed it, `git merge-file` merged cleanly | writes the merge |
| conflict | both changed it and the merge failed, binary files, or added/deleted on one side | writes conflict markers (text) or leaves Hune's file; listed |

Paths that Hune's git ignores (Floorp's QA logs, editor settings) are
skipped. Hune's own files are never touched because they are not in
Floorp's tree.

After `--write`, on the `gecko` branch:

1. Resolve the listed conflicts (`<<<<<<< hune` markers). The usual ones
   are the files in `hune/TOUCHED.md` and the locale files renamed by
   `hune/strings.ts`.
2. `deno run -A hune/strings.ts` then `--check`: new Floorp strings get
   Hune's name.
   Then `deno run -A hune/rename.ts --check` (`--apply` first if it lists renamed
   prefs that are back): new Floorp prefs and log prefixes get Hune's name
   (`docs/rename.md`).
3. `deno install`, `deno run -A hune/check.ts`, `deno task test:host`.
4. `deno run -A hune/package.ts --target linux`: the log must show every
   `[hune] runtime fix` applied (or say why one was skipped) and the
   Floorp runtime patches checked.
5. `deno run -A hune/session-smoke.ts`, `deno run -A hune/smoke.ts`,
   `deno run -A hune/prefcheck.ts` against the running build, and
   `hune/strings.ts --check`.
6. Commit with the new `hune/upstream.json`, log it in `JOURNAL.md`, then
   one Windows CI run.

## Runtime fixes

`hune/apply.ts` `RUNTIME_FIXES` holds exact-text fixes to the runtime's
JavaScript (today: a Firefox 161 policies bug in `ServiceRequest.sys.mjs`).
After a runtime change the package log says `runtime fix skipped, text not
found` when upstream changed that code: check whether upstream fixed the
bug, and remove the entry if so. An entry marked `required` stops the package
instead: its fault would come back unseen.

## Scheduled watch

`.github/workflows/upstream-watch.yml` runs `hune/upstream.ts status --json`
every 6 hours on the default branch (Linux, about a minute; also by hand:
`gh workflow run upstream-watch.yml`):

- **One issue**, labelled `upstream`: `security: Firefox X is out, Hune's
  runtime is Firefox Y` when Firefox is ahead of the runtime (exit 10, the
  security signal), otherwise `upstream: Floorp X is out` when only Floorp
  moved. When the news changes the issue is retitled and commented (a
  notification); when Hune is up to date it is closed. Its body holds the
  three steps of "Check" above.
- **One pull request per Floorp release**: when Floorp published a release
  newer than the pin, `upstream.ts update <tag> --write` runs on a branch
  `upstream/floorp-<tag>` and a pull request `upstream: Floorp <tag>` is
  opened, a draft when files conflict (markers written, listed); never
  twice, even when the first was closed (`gh pr list --state all`). The
  steps after `--write` above stay with a person, then a patch release
  (`docs/releases.md`), a security release when the Firefox runtime moved
  (100 % at once).

Pull requests opened with the workflow's own token start no checks; see
`docs/releases.md`, "Setup", for `HUNE_BOT_TOKEN`. With neither that secret
nor the repository setting "Allow GitHub Actions to create and approve pull
requests", the branch is pushed but the pull request is refused and the run
fails with that hint; the next run finds the branch without a pull request
and opens it (a draft) once the setup is fixed.

## State on 2026-12-23: nothing newer than Floorp v12.21.6, for 1.0.4 (#173)

`deno run -A hune/upstream.ts status` with v12.21.6 pinned (exit 10):

| | Pinned in Hune | Newest upstream |
| --- | --- | --- |
| Floorp | v12.21.6 | [v12.21.6](https://github.com/Floorp-Projects/Floorp/releases/tag/v12.21.6) (2026-12-17); Floorp's `main` locks the same runtime |
| Runtime | daily-1240, Firefox 162.0.1 (build 20261216170733) | [daily-1246](https://github.com/Floorp-Projects/Floorp-Runtime/releases/tag/daily-1246), Firefox 162.0.1 (build 20261219114206) |
| Firefox | 162.0.1 | [162.0.2](https://www.firefox.com/en-US/firefox/162.0.2/releasenotes/) (2026-12-21) |

- **The newer runtimes bring nothing.** daily-1240, 1244 and 1246 are three
  builds of the same commit, `75ca0d64`. No reason to relock.
- **Advisories**: none is open for Hune. The newest is
  [MFSA 2026-142](https://www.mozilla.org/en-US/security/advisories/mfsa2026-142/)
  (CVE-2026-151049, high), fixed in 162.0.1 and shipped in Hune 1.0.3.
  Mozilla lists none for 162.0.2. That release also refreshes the built-in
  certificate revocation list, which Hune gets from Remote Settings anyway
  (`docs/connections.md`).
- **What Hune lacks without 162.0.2**: reversed letters in some right-to-left
  text, incoming WebRTC calls failing in some web phones, a tab crash on
  some SVG text, some blank pages after a link, and `fetch()` stream uploads
  that arrive empty when an extension reads request bodies
  ([bug 2106544](https://bugzilla.mozilla.org/show_bug.cgi?id=2106544)).
  For the last one Mozilla turned the pref `dom.fetch.streaming_upload` off;
  it is still on in daily-1240, so Hune turns it off itself
  (`hune/prefs/hune.js`, pull request 338), until the runtime is 162.0.2.
- **What is missing upstream**, in order: Floorp-Runtime merges Firefox
  162.0.2 (its sync pull request
  [131](https://github.com/Floorp-Projects/Floorp-Runtime/pull/131) is open;
  it reads 162.0.3, the number Mozilla's branch took after the 162.0.2 tag),
  a daily build of it succeeds on every platform (the PGO builds of
  2026-12-20, 21 and 22 failed on Linux or macOS), and a Floorp release
  locks that build.

To check again: the scheduled watch does it every 6 hours and comments on
#173. By hand, `status` as above, then the Firefox version of the newest
runtime (N is the number `status` prints):

```
gh release download daily-N -R Floorp-Projects/Floorp-Runtime -p windows-x86_64-application-ini.zip -D _dist/ini-N
unzip -p _dist/ini-N/windows-x86_64-application-ini.zip
```

`Version=162.0.2` or later in a build that a Floorp release locks means
"Update to a new Floorp release" above.

## State on 2026-12-13: Floorp v12.21.5, Firefox 162.0, for 1.0.1

The update of `upstream-162` is merged with `main` (Hune 1.0.0) on the
branch `ff162-main`, pull request to `main` open, not merged
(`JOURNAL.md`, 2026-12-13). Runtime daily-1220 (Firefox 162.0), sha256
checked against the release asset; language packs 162.0; every runtime
fix applies. One Firefox 162 difference fixed in Hune's layer: two panes
side by side keep the engine's splitter (6 px), now Hune's 8 px gap. Full
Windows QA and the portable build green. It ships as 1.0.1 after
Thomas's hand test (a runtime change: a security release, 100 %, one
approval, `docs/releases.md`).

## State on 2026-12-09: Floorp v12.21.5, Firefox 162.0

Floorp v12.21.5 (commit `b559d2cb`) locks Floorp-Runtime daily-1220
(Firefox 162.0). The scheduled watch ran `update v12.21.5 --write` and
pushed `upstream/floorp-v12.21.5`, then GitHub refused the pull request
(neither `HUNE_BOT_TOKEN` nor the Actions setting). The same update,
finished by hand, is on the branch `upstream-162` (`JOURNAL.md`,
2026-12-09): 171 files taken, 822 deleted (Floorp removed its QA logs
`docs/qa/`, its FDH tooling in `tools/` and the matching workflows), 15
merged, 20 conflicts resolved. Not merged: the real-window autotest and
Thomas's hand test (steps 4 and 5 below) are still to do.

## State on 2026-12-08 (#37, #4)

`deno run -A hune/upstream.ts status` (exit 10):

| | Pinned in Hune | Newest upstream |
| --- | --- | --- |
| Floorp | v12.21.4 (2026-12-01) | v12.21.4, nothing newer |
| Runtime | daily-1188, Firefox 161.0 (build 2026-11-24) | daily-1215, Firefox 162.0 (2026-12-06) |
| Firefox | 161.0 | 162.0 released; 161.0.1 exists as a Mozilla tag (`FIREFOX_161_0_1_RELEASE`) |

- **No Floorp runtime carries Firefox 161.0.1.** Floorp-Runtime went from
  daily-1188/1189 (161.0) straight to daily-1212 and daily-1215 (both
  162.0, read from each `windows-x86_64-application-ini.zip`). Nothing
  between them is 161.0.1.
- Floorp's `main` already locks daily-1212 (Firefox 162.0), but no Floorp
  release carries it yet: v12.21.4 still locks daily-1188. Hune follows
  Floorp releases, so it moves to 162.0 with the next Floorp release (12.22
  or later), not before.
- #4 said daily-1189 was the newest; it is daily-1215 now, and the target is
  a 162.0 runtime, a major step (new Gecko, not a dot fix).
- Decision for v1.0.0: ship on 161.0 unless a Floorp release locking 162.0
  is out and has passed the checks below. Say so in the release notes
  ("Firefox 161.0; 161.0.1 is not available in Floorp's runtime"). Re-run
  `status` right before the tag.

### If a Floorp release with a newer runtime appears

Never relock by hand to an untested runtime (rule above). Steps, none run
yet:

1. `deno run -A hune/upstream.ts status`: note the Floorp tag, the locked
   runtime and its Firefox version (`windows-x86_64-application-ini.zip` of
   the runtime's release, field `Version=`).
2. Branch from `gecko`; `deno run -A hune/upstream.ts update <tag>` (dry
   run), read the conflict list, then `--write`, resolve conflicts, and
   follow steps 1 to 6 of "Update to a new Floorp release" above.
3. For a major Firefox step (161 to 162), also: confirm every `RUNTIME_FIXES`
   entry in `hune/apply.ts` still matches (the package log must not say
   `runtime fix skipped, text not found`, or remove the entry if upstream
   fixed it); `deno run -A hune/rename.ts --check`;
   `deno run -A hune/prefcheck.ts` against the running build (prefs removed
   or renamed by Gecko); `deno task test:host`; `deno run -A hune/check.ts`.
   Move `hune/langpacks.lock.json` to Mozilla's language packs of the new
   version (`firefox`, the two URLs, each `size` and `sha256` from that
   release's `SHA256SUMS`): `package.ts` stops when they differ from the
   runtime.
4. One Windows CI run; every QA check (`hune/qa.ts`) green or the same
   known flakes (#49); the real-window autotest (qa, explore, monkey,
   import, compare) and the compare memory numbers against the previous
   build (`docs/light.md`).
5. Thomas hand-tests the installer. Only then merge, and log it in
   `JOURNAL.md`.
6. Crash reporter: daily-1189 only added crash reporter fixes (reports stay
   local without a server); confirm `crashreporter` policy and prefs in
   `hune/prefs/hune.js` still hold after the move.
