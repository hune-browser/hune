# In-app update: the card (issue #91)

Decisions for the update people see, made 2026-12-12 without asking Thomas
(he asked for it: "le modal des mises à jour auto : fais-le"). The
machinery under it (signed manifest, per-file download, install script) was
already built and is in `docs/releases.md`, "How Hune updates" and
"Updates that download only changed files"; this page says what was added
on top and why.

## What already existed

- `HuneUpdate.sys.mjs` / `HuneUpdateCore.mjs`: the check at every launch,
  Ed25519 signature, replay guard (`seq`), staged rollout, the per-file
  download from `hune.update.baseUrl` (`files/<sha256>.gz`, each hashed
  against the signed list), the zip fallback, the install script with its
  rollback, the Program Files case (installer offered).
- A dot on the main menu button and a first menu entry "Update ready,
  restart to update".
- Settings, General, Updates: the version, a Check button, a hint, and the
  switch `hune.update.enabled`.
- Tests: `update_test.ts`, `update_check_test.ts`, `update-smoke.ts` (the
  release workflow's N-1 to N test; `--diag` and the workflow
  `update-real.yml` run it by hand on a published release and a release
  build). The updater's lines are console API events: a test reads them
  from `nsIConsoleAPIStorage`, not `nsIConsoleService`.

## What was added

1. **The card** (`HuneUpdate.sys.mjs` draws it, `HuneUpdateCard.mjs` says
   what, `theme/update.css`). Bottom right of every window, 300 px, one
   ring, Hune's neutral card surface and ink (sand at night) action day and
   night, no logo tile and no notes: the question is only update or not (the
   notes are on the release page and in What's new). States:
   - *Downloading Hune X*: a progress bar with "6.2 MB of 12.4 MB" (a
     running gust while the install folder is compared and the total is not
     known yet). No "Later": the user has accepted. A small close mark
     stays, for people who cannot press Escape in a card that takes no focus.
   - *Hune X is ready*: "It installs when you restart Hune.", "Later" and
     "Restart to update".
   - *Hune X is available* (an install Hune cannot replace): "Later",
     "Download" (the release page).
   - *Update stopped*: only when a failure comes after the card showed
     (a file that does not match the signed list, a download cut off);
     "Hune will try again the next time it starts.", "Close" and "Try again"
     (a new check now).
2. **Signed notes.** The manifest may carry `notes: { en: [...], fr: [...] }`,
   at most 4 lines of 140 characters per language, plain text, English
   required (`validNotes`). They are inside the signed body, so nobody
   between the server and the browser can change them. They come from the
   tag message: `note: <text>` and `note.fr: <text>` lines (see "Release
   notes" in releases.md for the typed form, `note: fixed: <text> (#123)`)
   (`release.ts sign --notes`, `release.yml`). A release without such lines
   has a What's new page without notes (the card never shows them).
3. **Progress**: `state.done` and `state.total` (bytes downloaded, as they
   come over the network: compressed for single files, the zip's size);
   repainted at most every 200 ms, without a timer. The settings row
   listens to `hune-update-state` instead of polling every 2 s, shows the
   percentage, and turns its Check button into "Restart to update" (or
   "Download") once there is something to install.
4. **One check at a time**: "Check" while a check runs waits for it; a
   release already downloaded stays as it is until the restart.

## The flow

1. Launch, idle: one request for `hune-release.json` under
   `hune.update.baseUrl`. Not newer, refused, offline: nothing on screen
   (one console line).
2. Newer and signed: the card appears and asks first (state `offered`):
   "Hune <v> is available", "Download it now. It installs when you
   restart Hune.", with "Later" and "Download and update". Nothing but the
   manifest has been fetched at this point (test: `update_check_test.ts`,
   "#132"). A release whose signed `changes` has a `security` line reads
   "Security update for Hune <v>" with the security wording instead. The
   main menu button gets its dot and an entry "Update available, download
   it" as soon as a release is offered; "Later" hides the card until the
   next launch and the entry stays. Settings > General > Updates has
   "Download updates without asking" (`hune.update.auto`, off by default):
   on, the offer step is skipped and the download starts by itself; the yes
   is kept per version (`hune.update.accepted`), so the staged files are
   checked again at the next launch without asking a second time;
   "Check for updates automatically" (`hune.update.enabled`) off checks
   nothing by itself (but an accepted update that still waits, see "Off
   switch"); "Check" then offers, and downloads only after the yes. The yes runs the whole check again (manifest, signature, order,
   rollout): a release withdrawn since the offer is not installed, another
   one is offered in its turn. Then the card says "Downloading", and only the
   files that differ from the install folder are fetched (next section).
3. Every file checked: the card says "ready". Nothing else happens. The
   update waits for the user, across launches if need be (the staged files
   are checked again at each launch).
4. "Restart to update" (card, menu entry or settings): the pages are asked
   if Hune may quit ("Leave page?" can cancel it), Hune quits, the install
   script swaps the files and starts Hune again with the same profile.
5. The next start reports the result in the console, removes what was
   downloaded, and opens **What's new** once (`about:whatsnew`, page
   `whatsnew.html`): `HuneWhatsNew.sys.mjs` compares `HuneBuild.mjs`'s
   version with `hune.whatsNew.seenVersion` (empty on a fresh profile: the
   version is recorded and nothing opens, unless the profile is older than a
   day and the build has its own notes: an update from a build before this
   page, which saved none, opens it once). The page is a local release page,
   drawn at once with no network: a header with `v<version>`, the three
   signed links (GitHub Release, Workflow run, Compare changes) and the
   date, a line pointing to the Report a problem page, then one row per
   kind of change (Security, Fixed, Added, Changed, Removed) with one
   sentence per line and, when there is one, its issue number as a link.
   It reads the signed `changes` saved in `hune.update.notes` when
   `HuneUpdate` offered the release (the user's language, English
   fallback); older manifests that only carry plain `notes` show them as
   "Changed". When nothing was saved (an update from a version that did not
   save the notes, a manual install) it uses the notes built into this
   version (`HuneReleaseNotes.mjs`, written by `deno task release`; no
   workflow run link), else just the new version. The page is only the
   list (no button): the saved notes stay until the next release replaces
   them, and the version is recorded so the page never opens again for that
   version. Its rows come from one `{ links, lines }` object per release, so
   the same data can later feed a site page of every release.
   `hune.whatsNew.enabled` (default true) turns the page off: the version
   is still recorded and no notes are saved.

## Quiet by design

- The card never takes the focus (not a dialog, `role=region`), never
  covers the page centre, and never comes back after "Later" in that
  launch; the menu dot and entry stay. At the next launch, an update still
  waiting shows its card once more.
- Hune never restarts by itself, not even when idle: a restart loses
  unsent forms and media position, and the user decides when.
- A failure before the card showed (offline, 404 while no release is
  published, refused manifest) shows nothing at all.

## Delta strategy

Unchanged from issue #45: the signed manifest lists a per-file list (path,
size, SHA-256, compressed size of every file); Hune compares it with its
install folder and downloads `files/<sha256>.gz` only for the files that
differ, 4 at a time, unpacking while it hashes. The full zip is used
instead when more than 2,000 files change or the changed files weigh more
than half the zip (a Firefox runtime update), or when the folder holds
something the per-file swap cannot handle.

What that means in practice: every change to Hune's own layer changes
`omni.ja` (Hune's chrome, modules and pages are packed in it), plus
`HUNE-BUILD.txt`, `browser/buildid2` and the few files that changed.
The `update-popup` QA check measures it on the real package
(`d.requests.share` in its report): the download is the compressed size of
those files, never the 175 MB zip. Measured on CI 48991079784 (the RC19
package, omni packed: 59 files, 140.2 MB compressed one by one): a change
to Hune's layer is 4 requests for 16.4 MB, 11.7 % of the package, almost
all of it `omni.ja` (52.6 MB, 16.4 MB compressed). A smaller unit than a whole `omni.ja`
(binary diffs) is not worth its complexity yet: the server would have to
keep a diff per pair of versions.

## Failure modes

| Case | What happens |
| ---- | ------------ |
| Offline, server down, 404 | Console warning, no card, next launch tries again. |
| Manifest changed or signed by another key | Refused before any download, console error, no card. |
| Manifest older than one seen (`seq`) | Refused, no card. |
| A file whose bytes differ from the signed list | Download stopped, everything downloaded deleted, card "Update stopped". |
| Download cut off | Same. |
| Staged file changed on disk before the restart | Hashed again just before Hune quits: refused, nothing installed. |
| "Leave page?" cancelled | Nothing happens, the card stays "ready". |
| Swap fails (file in use) | The install script moves every file back, starts the old Hune; the next start offers the installer for that version. |
| Install for all users (Program Files) | Nothing downloaded; "Download" opens the release page. |

## Rollback

- In the install: any failed step restores the previous files
  (`docs/releases.md`, step 7); nothing half-updated is left.
- For a bad release: the staged rollout can be set to 0
  (`release-rollout.yml`); a copy already downloaded but not installed is
  then removed at the next launch. An installed bad release is fixed by a
  newer one (Hune never installs an older version).

## Privacy

- One request per launch to the base URL (`hune-release.json`), without
  cookies, with no identifier, no version in the address, no telemetry.
  The download requests only name content hashes. The staged rollout is
  drawn on the device and never sent.
- Off switch: Settings, General, Updates, "Check for updates
  automatically" (`hune.update.enabled`): no request by itself. The "Check"
  button still asks; a newer release is offered with "Download and update",
  nothing is downloaded before that yes (whatever `hune.update.auto` says),
  and the setting stays off. An update accepted that way is still finished
  after a restart without "Restart to update": as long as it waits
  (`hune.update.accepted` newer than this build, `hune-update/` present), the
  launch reads the manifest again, so a withdrawn release is dropped, and the
  card comes back (#366). A newer release found then is offered once, and so
  is the installer when the update failed to install.
- A build without a release key (`NONE-YET`) makes no request either.

## Checked

- `hune/update_ui_test.ts`: notes (shape, from the tag, signed with the
  rest), the card's model in every state (no notes, no "Later" while downloading, "Try again" on a failure), 12 languages.
- QA `update-popup` (`hune/qa-update.ts`, CI, Windows): a scratch copy of
  the build under test with a throwaway key, a local server, a tampered
  manifest and a tampered file refused quietly, the card's progress and
  ready state day and night in English and French, only the changed files
  fetched (requests and bytes counted), "Restart to update" applied and the
  new version started.

## What Thomas does once for production

1. **R2**: the bucket `hune-dl` exists (2026-12-06); check that
   `dl.hunebrowser.app` is attached to it with public read, then set the
   secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` in
   the environment `release` (`gh secret set <name> --env release --repo
   hune-browser/hune`; an R2 token with "Object Read & Write" on `hune-dl`
   only), as `docs/releases.md` "Setup (once)" says. Until then the base
   URL answers nothing and Hune stays quiet (one console warning).
2. **Signing key**: the release key is already in the GitHub environment
   `release` (`HUNE_RELEASE_KEY`, public half in
   `hune/release-public-key.txt` since 2026-12-06): every build carries it.
   Keep the private half safe; losing it means a reinstall for everyone.
3. Write the notes in the tag message of each release:
   `note: ...` and `note.fr: ...` lines.

## What's new after an update

Before it quits to update, the updater writes `hune.update.pendingWhatsNew` (the new version). The start that runs that version opens What's new once whatever the profile's age, then clears the pref. Every start logs one `[hune-whats-new] decision:` line with its inputs (seen, version, pending, enabled, existingProfile, buildNotes, show). Only builds that contain this code write the pref: an update from 1.0.1 still relies on the profile-age rule and the log.
