# Releases and updates (Hune on Gecko)

Status: decided (G11), CI part written, browser side built (2026-12-03),
installer built and tested silently in CI (2026-12-03), updates that
download only changed files built (2026-12-03, no update server yet),
release workflow on `v*` tags with publishing to R2, update test,
staged rollout and upstream watch written (2026-12-06), release key made
(2026-12-06: private key only in the environment `release`, public key in
`hune/release-public-key.txt`). Releases 1.0.0 to 1.0.4 are out. `main`
takes pull requests only: see "How to ship" for the release commit.

## What Hune ships

- A **portable zip** for Windows x64 (`Hune-<version>-windows-x86_64-portable.zip`),
  built by `hune/package.ts` on Floorp's prebuilt Firefox runtime. No
  Gecko compile.
- A **Windows installer** (`Hune-<version>-windows-x86_64-setup.exe`),
  built from the same folder by `hune/installer.ts` with Inno Setup
  (see "Installer" below).
- With each release, `hune-release.json`: version, date, file names,
  sizes, SHA-256 of the zip, the installer and the per-file list, and an
  Ed25519 signature over all of it. The installer is listed so its
  SHA-256 is signed too; the browser's updater downloads the zip
  (`pickFile`), or with an update server only the changed files (see
  "Updates that download only changed files").
- The **per-file set** (`release.ts files`): every file of the package
  compressed on its own (`files/<sha256>.gz`) and the list
  `Hune-<version>-windows-x86_64-files.json.gz` (path, size, SHA-256,
  compressed size of each file).

## Installer

`hune/installer/hune.iss` (Inno Setup 6.7.4, pinned by SHA-256 in the
workflows), compiled by `hune/installer.ts`, which passes the version from
`hune/version.json` (file properties `0.1.0.N` for `0.1.0-gecko.N`), the
package folder and Hune's icons. Tested by `hune/installer_test.ts` (in
`check.ts`) and, on a real install, by `hune/installer/smoke.ps1` in the
Windows workflow.

- **Where.** Per user by default, without admin rights:
  `%LOCALAPPDATA%\Programs\Hune`. A first dialog offers "for all users"
  (Program Files, needs admin). Command line: `/CURRENTUSER` or
  `/ALLUSERS`; silent: `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`.
- **What it shows.** Name Hune, publisher Flukx Studio, Hune's icon,
  English or French (Windows' language). AppId
  `{B4E19A20-D627-4B9B-AA4E-DCB279E2A1D9}`, never to change (also in
  `HuneUpdateCore.mjs`). A Start menu shortcut; a desktop one only if
  ticked.
- **Registration as a browser.** Under HKCU (per user) or HKLM (all
  users), the minimum of what Firefox's installer writes
  (`browser/installer/windows/nsis/shared.nsh`, `SetStartMenuInternet`,
  `SetHandlers`) under Hune's names: ProgIDs `HuneHTML`, `HunePDF`,
  `HuneURL` (`"<folder>\hune.exe" -osint -url "%1"`),
  `Software\Clients\StartMenuInternet\Hune` with `Capabilities` (http,
  https, .htm, .html, .shtml, .xht, .xhtml, .pdf), the
  `RegisteredApplications` value `Hune`, "Open with" entries
  (`OpenWithProgids`) and `Applications\hune.exe`. That is what makes
  Hune appear in Settings > Default apps. Nothing chooses a default: no
  value on `.html` or `http` themselves, no UserChoice. The taskbar id
  `FlukxStudio.Hune` is written to `Software\Mozilla\Hune\TaskBarIDs`
  (read by `hune.exe` for its install folder) and set on the shortcut.
- **Document icons after an in-app update** (#153). Only the installer writes
  the registry, and before 1.0.4 it gave PDF and HTML files `hune.exe,0`. At
  each launch `HuneDefaultBrowser.fixFileIcons` replaces that exact value by
  `hune-html.ico` and `hune-pdf.ico` and tells Windows (`SHChangeNotify`),
  for a per-user install only: nothing is written for an install for all
  users (running its installer again does it), and an icon the user picked
  stays. No new key, so the uninstaller removes the same ones.
- **"Make default" in Hune** (welcome, settings) opens Settings > Default
  apps on Hune's entry (`ms-settings:defaultapps?registeredAppUser=Hune`,
  `HuneDefaultBrowser.sys.mjs`) when this `hune.exe` is the registered
  one; a portable copy says to use the installed version. Firefox's own
  call runs `uninstall\helper.exe`, the runtime's NSIS helper, which would
  register the runtime's names for an `.exe` Hune does not have: it is not
  packaged (`hune/apply.ts`, `UNUSED_FILES`).
- **Upgrade.** Running a newer (or the same) installer over an install
  empties the folder first, except the uninstaller (`unins000.*`), so no
  file of the old version stays. Only a folder named `Hune` that holds
  `hune.exe` is ever emptied. The profile is in `%APPDATA%\Hune`, outside
  the folder: never touched.
- **Uninstall.** Removes the folder (also files an automatic update
  added, and `Hune.old` / `Hune.update` leftovers), the shortcut and every
  registry entry it wrote. Whether the folder is Hune's (named Hune, with
  hune.exe) is decided before the logged files are deleted: decided after,
  hune.exe was already gone and files an update added stayed (fixed
  2026-12-03, `smoke.ps1` adds such files before each uninstall). It asks whether to delete the user's Hune data
  (`%APPDATA%\Hune`, `%LOCALAPPDATA%\Hune`); the answer by default, and
  always in silent mode, is to keep it.
- **Licence.** Inno Setup's licence allows any use, commercial included;
  the compiler prints "Non-commercial use only" when no commercial
  licence is registered, which Hune (free, open source) does not need.
- **Limits.** Inno Setup reads paths up to 260 characters: the package's
  longest path is about 150 characters, so the source folder must be
  short (true in CI). Signing: see "Signing" below.

## How Hune updates

**Hune does not use Firefox's updater.** Mozilla's updater
(`updater.exe`, MAR files) only installs MAR files signed with
certificates compiled into it; the runtime's copy trusts Floorp's or
Mozilla's keys, not Hune's. Using it would mean building the updater, which
is compiling Gecko code. All of Firefox's update machinery is off
(`DisableAppUpdate` policy, `app.update.*` prefs) and `updater.exe` is not
in the package (`hune/apply.ts`, `UNUSED_FILES`).

Hune's own updater, `hune/chrome/modules/HuneUpdate.sys.mjs` (the parts
without the browser in `HuneUpdateCore.mjs`, tested by
`hune/update_test.ts`), registered in `hune/chrome/hune.manifest`:

1. **Check, at every launch.** Once the first window is up and the browser
   is idle (`browser-idle-startup`), Hune fetches the manifest at
   `hune.update.manifest` (default
   `https://github.com/hune-browser/hune/releases/latest/download/hune-release.json`),
   without cookies. Only a build that carries a release key checks: with
   `NONE-YET` the updater stays off and makes no request.
   One try per launch, never a retry or a timer. When the manifest cannot be
   read (offline, or a 404 while no release is published yet) the updater
   writes one warning in the browser console, shows nothing and looks again
   at the next launch (`hune/update_test.ts` keeps it so).
2. **Signature.** The manifest must have the shape `release.ts` writes
   (product `hune`, version, files with name, size and SHA-256) and an
   Ed25519 signature by the key the build carries. The key comes from
   `hune/release-public-key.txt`, written with the version from
   `hune/version.json` into `hune/modules/HuneBuild.mjs` at packaging
   (`hune/apply.ts`, `buildModule`). WebCrypto checks it; no pref can
   change the key.
3. **Order and version.** The manifest carries a signed `seq`, the time
   it was signed (UTC milliseconds, set by `release.ts sign`, higher at
   every signing). Hune keeps the highest it has seen in `hune.update.seq`
   and refuses a manifest with a lower one (one console line): an older
   signed manifest served again, such as the one at 100 % after a rollout
   was stopped at 0, is not taken. A manifest without `seq` is refused.
   Then semantic version order: `0.1.0-gecko.2` > `0.1.0-gecko.1`. Not
   newer: nothing happens, an old download is removed. A signed `rollout`
   under 100 may hold the release back for this install, and a copy it
   had already downloaded is then removed (see "Staged rollout").
4. **Download.** The release's `…-windows-x86_64-portable.zip` (next to
   the manifest) is streamed into `<profile>/hune-update/`, never past the
   size the manifest gives, then read back to check its size and SHA-256.
   A mismatch deletes it.
5. **Alert.** Only then: a dot on the main menu button (sunset orange by
   day, violet by night) and a first entry in the main menu, "Update ready,
   restart to update" (12 languages; English and French written, the
   others machine-drafted). Since 2026-12-12 a card at the bottom right
   also shows the download's progress and the release's signed notes, then
   "Restart to update" and "Later" (`docs/auto-update.md`).
6. **Install, on the user's restart.** The entry asks the open pages if
   Hune may quit; once the quit is certain (`quit-application-granted`) it
   starts `<profile>/hune-update/hune-update.cmd` hidden, and Hune quits.
   The script (`INSTALL_SCRIPT`) waits for that Hune process to exit (at
   most 2 minutes), checks the zip's SHA-256 again (`certutil`), unpacks it
   next to the install folder (`<folder>.update`, same drive), renames the
   install folder to `<folder>.old`, moves the new one in its place,
   deletes the old folder and the zip, then starts
   `hune.exe -profile <same profile>` (its last command: see "Found on
   2026-12-03" below). Any failure puts the old folder back and starts it
   again. With an update server, only changed files are swapped (next
   section). Paths
   reach the script only as arguments (a path with `%` or `"` is refused);
   Windows commands are called by their full System32 path.
7. **Report.** The script writes one line per step to `install.log`
   (fixed messages, no path); the next start prints it in the browser
   console (`[hune-update] update installed: Hune …` or the failure) and
   deletes it.

A running program's folder cannot be replaced on Windows, hence the
script that waits for Hune to exit. It needs write access to the folder
that holds the install folder: true for a portable copy in the user's
folders and for the installer's default, per-user folder
(`%LOCALAPPDATA%\Programs`, checked 2026-12-03: the script replaced an
installed `Hune` folder there, kept `unins000.exe` and `unins000.dat`,
and set the version in Installed apps). In an installed folder the script
copies the uninstaller (`unins???.*`, not in the zip) into the new folder
and, when the per-user uninstall key's `InstallLocation` is this folder,
updates its `DisplayVersion` (7th argument, the new version).

An install **for all users** (Program Files) cannot update itself: the
script could not create `<folder>.update` there or rename the folder
without admin rights. Before any download, Hune tries to create and
remove `<folder>.hune-write-test` next to the install folder. When it
cannot, nothing is downloaded: the dot and a first menu entry "Update
available, download the installer" ("Mise à jour disponible, télécharger
l'installeur") open `hune.update.page` (default
`https://github.com/hune-browser/hune/releases/latest`, https only) in a new
tab, where the user downloads the new installer and runs it as an
administrator. Checked 2026-12-03 headless on a Windows test build with a
throwaway key and a local server, the folder holding Hune denied
"create folders" with `icacls`: status `available`, only the manifest
requested (no zip), French label, the entry opened the page; the same
build in a writable folder downloaded the zip and offered "restart to
update" as before.

The install script also checks that a leftover `<folder>.old` is really
gone before moving the install folder: one that cannot be deleted (a file
in use or denied) used to make the script believe the folder had moved
and report "installed" while nothing changed; it now stops with "could
not replace the install folder, nothing changed". `hune/update_test.ts`
runs the real script with `cmd.exe` on Windows (folder with a space and
an accent; good zip, wrong SHA-256, undeletable `.old`).

Every failure (network, bad shape, bad signature, wrong size or SHA-256,
unpack, swap) is one `[hune-update]` line in the browser console and shows
nothing in the window, except a failure after the update card showed,
which turns it into "Update stopped". `hune.update.enabled` = `false` turns off
the check at launch; "Check" in Settings still asks and offers the release,
downloaded only after "Download and update"; once accepted, the next launches
finish it (`docs/auto-update.md`, "Off switch").

## Linux and macOS

The same signed manifest, the same Ed25519, replay and rollout checks, the
same card, Settings and "Restart to update". No changed-files updates: the
whole archive is downloaded and checked against the manifest. What the
release must attach, listed in the manifest's `files` (`name`, `size`,
`sha256`; no other new field, Windows' entries unchanged, served next to
the manifest like the zip):

| System | Name | Holds |
|---|---|---|
| Linux | `Hune-<version>-linux-x86_64.tar.xz` | `Hune/` with an executable `hune-bin` |
| macOS | `Hune-<version>-macos-universal.zip` | `Hune.app`, signed at least ad hoc |

`UNIX_INSTALL_SCRIPT` (`HuneUpdateCore.mjs`) replaces the whole folder, so it
refuses, and Hune only announces the release, when a user file could be lost:

- asked before any download (`script check`) and again before the swap: the
  profile or the home folder inside the install folder (links resolved); a
  file the package did not ship (Linux: `hune-files.txt`, written by
  `package.ts`, `hune/files-list.ts`; macOS: `codesign --verify` of the
  installed app) or another user's file; a mount point; a parent that cannot
  be written; a `<install>.hune-update` folder that is not Hune's;
- it waits until no process of the folder runs, one script at a time (lock),
  checks the SHA-256 again, refuses any entry or link leaving the folder,
  checks the new copy (`codesign` on macOS) and that it answers `--version`,
  then `sync` and swaps;
- the previous version stays in `<install>.hune-update` until the new one has
  started (`script clean`). Another Hune of the folder, or one reopened during
  the wait, only postpones the update to a later restart;
- on Linux with coreutils 9.5 or later, `mv --exchange` swaps the two folders
  at once. On older Linux and on macOS it takes two renames: a watchdog, or a
  later run, puts the previous version back if the script dies in between, but
  a power cut in that instant is not recovered by itself (the previous version
  is `<install>.hune-update/old`, `old.app` on macOS).

A Linux package without `hune-files.txt`, or holding a file it does not list,
never updates itself: `linux.ts` must call `writeFileList` once its own files
(`hune`, `install.sh`, `uninstall.sh`, the desktop entry) are in the folder,
right before the tarball. The script starts Hune through `hune`, and the
folder keeps its path, so the menu entry still points at it. Tests:
`hune/update_unix_test.ts` (Ubuntu and macOS in CI).

Where Hune cannot replace itself (Flatpak, `.deb`, a system install, a
non-writable `/Applications`, App Translocation), or a release has no file
for the system, the card only announces the version and opens
`https://hunebrowser.app/download`, fixed in the code. Automatic updates for
the Flatpak would need a hosted Flatpak repository, for the `.deb` an apt
repository.

The release workflow fails if the tag's version differs from
`hune/version.json`: a build that reported an older version than its
release would offer that release again at every launch.

## Updates that download only changed files

Issue #45. Most releases change a few files of Hune's layer, not the
runtime; the zip is 175 MB. With an **update server**, Hune downloads only
the files that differ from its install folder.

**Where.** `hune.update.baseUrl` (default `https://dl.hunebrowser.app/updates/`). Set (https, or http on
127.0.0.1 for tests), everything is read under it: `hune-release.json`
(instead of `hune.update.manifest`), the zip, the per-file list and
`files/<sha256>.gz`. It is `https://dl.hunebrowser.app/updates/`: a
Cloudflare R2 bucket on the custom domain `dl.hunebrowser.app` (no Worker:
the bucket's keys are the paths). Empty, Hune behaves as before:
the manifest of the latest GitHub release and the full zip (a GitHub
release holds at most 1,000 files, the package has 12,958). A build
without a release key still makes no request at all.

**What the release makes.** `release.ts files <version> <Hune folder>
<out>`, run by the release workflow right after packaging (before any
smoke test starts Hune from the folder): each file compressed on its own
with gzip into `<out>/files/<sha256>.gz` (one object per content: files
with the same bytes share it, and an object stays valid for every later
release that has the same file), and the list
`Hune-<version>-windows-x86_64-files.json.gz`:
`{ product, version, target, files: [{ path, size, sha256, compressed }] }`.
The list is not signed on its own: it is a file of the signed manifest,
so its size and SHA-256 are signed, and with them every file's SHA-256.
The manifest fetched at each launch holds the notes of every language and
stays under 64 KiB: an installed Hune reads no further ("manifest is too
large") and would never update, so `release.ts sign` writes it on one line and
refuses a longer one (shorten the notes; `release_test.ts` checks the notes
file of the next release). The
workflow adds the list to the manifest, attaches it to the draft release,
copies the zip and the manifest next to it and keeps `_dist/hune-updates/`
as the artifact `hune-updates` (30 days): that folder is the server's
tree, to copy to the bucket as is (older `files/` objects can stay):
**`files/`, the list and the zip first, `hune-release.json` last**, so a
manifest never names a file that is not there yet.
`release.ts files` stops the release when the folder has an empty folder
or a path the updater would refuse, so a list never ships that the
browser cannot use. Measured on 0.1.0-gecko.1: 12,958 files, 174.8 MB if
all were downloaded one by one (the zip: 175.4 MB), 12,430 objects
(168.7 MB stored), list 688 KB, 33 s on this PC.

**In the browser** (`HuneUpdate.stageFiles`, logic in `HuneUpdateCore.mjs`):

1. Manifest, signature and version as before; a version that is not
   newer is never installed (downgrade refused).
2. A zip already downloaded and checked for this release is used as is.
   Otherwise, when the manifest lists a per-file list: it is downloaded
   in memory (never past its signed size), its SHA-256 checked, then
   unpacked (at most 32 MB) and read (`parseIndex`): product, target and
   **version equal to the manifest's** (an older list cannot be replayed),
   every path checked (`safeRelativePath`: relative, `/` between folders,
   no `.` or `..` part, no drive or leading `/`, letters, digits and
   `._+@-` only, no Windows device name, at most 200 characters), no path
   twice ignoring case, no file where another entry needs a folder,
   `hune.exe` present.
3. Compare with the install folder: every file on disk is listed; a file
   whose size matches the list is hashed (SHA-256, 4 MB chunks), others
   are changed without reading them. Files of the list missing or
   different are to download; files on disk the list does not have are to
   remove, except the installer's `unins000.*`. A symbolic link or
   junction (`FILE_ATTRIBUTE_REPARSE_POINT` from `GetFileAttributesW`;
   `nsIFile.isSymlink()` is false for a junction) is never followed.
4. **Full zip instead** when more than 2,000 files change or the changed
   files weigh more than half the zip (a runtime update), or when a path
   on disk cannot be handled file by file (a name with a space, a folder
   where the release has a file, a link or junction anywhere in the
   folder: following it could loop or copy a file outside the folder):
   the zip swap replaces everything.
5. Each changed file is downloaded from `files/<sha256>.gz`, 4 at a time,
   unpacked while it streams (`DecompressionStream`), never past its
   signed compressed size nor its signed size, hashed while written, and
   compared with the list: any difference deletes everything downloaded
   and the update is refused for this launch (one console line, no dot).
   Staged as `<profile>/hune-update/files/<sha256>`, with `changes.txt`
   (`del - - <path>` lines first, then `put <sha256> <size> <path>`),
   written by `changesText`, which refuses any path `safeRelativePath`
   refuses.
6. Dot and "Update ready, restart to update" as before. Nothing on disk
   is trusted at the next launch: the signed list is fetched again, the
   folder compared again and `changes.txt` written again from that plan;
   a staged file is reused only when the new plan needs its SHA-256 and
   it still hashes to it, anything else in the staging folder is deleted.
   The cost: the folder is hashed at each launch while an update waits.
7. **Restart**: `changes.txt` is written again from memory and every
   staged file hashed again against the plan in memory, just before Hune
   quits; the install script gets the staging folder, the SHA-256 of
   `changes.txt` (kept in memory since the plan) and the mode `files`
   (8th argument). The script checks
   `changes.txt` with `certutil`, then that every staged file is there with
   its size; then, line by line, moves the installed file aside to
   `<folder>.old\<path>` (10 tries a second apart: a file in use) and
   copies the staged one in. Any failure moves every file back and removes
   the files it added ("could not replace the install files, nothing
   changed"); if even that fails, `<folder>.old` is kept and the log says
   "reinstall Hune". `unins000.*` is never listed, so it stays, and the
   version in Installed apps is set as for the zip. At the end, whatever
   happened, the staging folder is deleted; on success also `<folder>.old`
   and the folders that removed files left empty, up to the install
   folder (on a rollback, the folders made for added files): no other
   folder is touched, empty or not. Then Hune starts. The next start
   reports the result and, up to date, removes `hune-update/` entirely:
   nothing downloaded is left.

**Accepted limit: the script checks sizes, not SHA-256, of staged
files.** It checks `changes.txt` against the SHA-256 Hune passes, then
only that each staged file exists with its size. `certutil` takes about
30 ms per file and cannot hash an empty file (74 in the package), so 500
changed files would add 15 s to the restart. Hune hashes every staged
file a moment before it quits. Between that and the swap, a process
running as the same user could replace a staged file with one of the
same size; such a process can already change `hune.exe` itself in a
portable or per-user install (`%LOCALAPPDATA%\Programs\Hune`), so the
check would not protect anything more. An install for all users never
updates itself (see above).

**Checked 2026-12-03** (Windows test build 0.1.0-gecko.1 from CI,
headless, a local Deno server, throwaway keys made in memory and never
written; JOURNAL.md "Updates that download only changed files"):
`hune/update_test.ts` (23, of which 6 for per-file updates: paths, list,
plan, addresses, `release.ts files`, and the real script with `cmd.exe`:
changes only the listed files, a tampered list or file changes nothing, a
file held open rolls back); end to end on a scratch install: one changed
file downloaded alone (3 requests: manifest, list, one `.gz`), a tampered
file refused, a failed swap rolled back, the full zip used for 2,930
changed files, `unins000.*` kept, nothing left after install.

**Found on 2026-12-03.** Started from Hune (headless test run, environment
inherited), the install script was ended as soon as it had started the new
Hune: the 3 s wait and the deletion of `<folder>.old` after it never ran,
in both modes, so `<folder>.old` stayed (the next update deleted it
first). Started from a plain console the same script runs to its end; the
cause (likely Firefox's launcher process and Windows job objects) is not
proven. The script now deletes everything before starting Hune, its last
command; checked end to end in both modes.

## Signing

- **Manifests:** Ed25519 key pair made with
  `deno run -A hune/release.ts keygen`. The private key goes only into the
  secret `HUNE_RELEASE_KEY` of the GitHub environment `release` (never a
  repository secret: a job outside that environment, run without
  approval, must not be able to read it); the public key into
  `hune/release-public-key.txt` (set 2026-12-06). Only the `release` job
  of `release.yml` and `release-rollout.yml`, both in that environment,
  sign. Losing the private key means shipping a new public key in a
  release signed with the old one, or asking users to reinstall.
- **Windows binaries (Authenticode):** not signed yet. Without a signature
  SmartScreen warns on first launch. Options, in order of preference:
  SignPath Foundation (free code signing for open-source projects, check their current terms; their
  certificate, signing happens in their service from the CI artifact),
  then a paid OV certificate on a hardware token. No Microsoft signing
  service (project rule). To decide with Thomas before the first public
  build. `release.yml` holds the SignPath step, off: once SignPath
  approves the project, set the repository variables `HUNE_SIGNPATH` =
  `on`, `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`,
  `SIGNPATH_POLICY_SLUG` and the secret `SIGNPATH_API_TOKEN`. It signs the
  installer before the smoke test and the manifest, and checks the
  signature; `hune.exe` inside the zip stays unsigned until the SignPath
  project also signs files inside an archive.
- **The installer** is the first file to sign: it is built by CI from
  Hune's own script (`hune/installer/hune.iss`), and it is what people
  download and run. Signing it after the build (SignPath signs the CI
  artifact) covers `Hune-…-setup.exe` only: the uninstaller Inno Setup
  writes at install time (`unins000.exe`) is signed only when `ISCC`
  itself runs a sign tool during the compile (`SignTool=` and
  `SignedUninstaller=yes` in `hune.iss`), which a remote signing service
  may or may not allow. Ask SignPath (`docs/signpath-application.md`).
  Authenticode changes the file's bytes: the signing step must come
  before the manifest step, so the SHA-256 in `hune-release.json` is the
  signed file's.
- Firefox's own DLLs in the runtime keep their Mozilla/Floorp signatures.

## Optional packs (light packages)

`hune/package.ts --packs` makes a **light package**: WebGPU's shader
compiler (`dxcompiler.dll`) and the local AI libraries (`onnxruntime.dll`,
`mozinference.dll`) leave it, as they are, into
`_dist/hune-package/packs/<sha256>.dll` (named by each file's SHA-256;
not compressed, because the installer fetches the same files and Inno
Setup cannot unpack gzip). Their size and SHA-256 are written into the
build itself (`HuneBuild.mjs` `PACKS`, and `hune-packs.txt` next to
`hune.exe`): no release key is involved, and a file of another build is
never used. A per-user install: Hune fetches the missing ones at its first
start. An install for all users: the setup fetches them (below).
Details: `docs/light.md`, "Optional packs"; `docs/connections.md`.

- **Default: full packages.** `PACKS_BY_DEFAULT = false` in
  `hune/package.ts` until the packs are online. To make every build light,
  set it to `true` (one line; `--full` still builds a full one). Before
  that, the bucket must hold the packs of the builds people will run.
- **Publishing.** The Windows and release workflows upload the folder as
  the artifact `hune-packs` when the package is light; the release
  workflow's release job copies its files as they are under `packs/` in
  the R2 bucket (`https://dl.hunebrowser.app/packs/`,
  `hune.packs.baseUrl`) **before** publishing the release. A build whose
  runtime did not change has the same packs (same SHA-256, same names),
  so most releases upload nothing new; never delete a pack an installed
  build may still ask for.
- **Updates and upgrades keep them.** The zip update moves the old
  folder's pack files with the new list's size and SHA-256 into the new
  folder (install script, `:packs`); the per-file list carries the pack
  list (`packs`) and `planUpdate` keeps pack files with the release's
  SHA-256; the installer's upgrade keeps them too (`IsKeptPack`,
  `GetSHA256OfFile`). Any other copy is removed and fetched again.
- **Installs for all users.** One setup for both modes, as Firefox's stub
  and Chrome's online installer. Program Files cannot be written by Hune,
  so in an install for all users the setup fetches each missing pack file
  itself after installing (`hune.iss` `InstallPacks`:
  `DownloadTemporaryFile` from the build's `hune.packs.baseUrl`, the
  build's SHA-256 checked, then copied into the folder). A pack it cannot
  fetch (no network, bucket not filled) is a line in the setup log
  ("Hune pack not installed: ..."); the install goes on, and WebGPU or
  local AI stay off until the next upgrade, which tries again. Hune asks
  for nothing there. For tests, `/PACKSURL=<url>` replaces the address
  (`hune/installer/smoke.ps1`).

## How a release is made

**Versions.** Semantic versions, as `HuneUpdateCore.mjs` orders them:
`1.0.1` a fix or a Firefox security update without other change, `1.1.0`
new features or a new Floorp or Firefox major, `2.0.0` a redesign or a
profile break. Tags are `v<version>` on the default branch (`main` from
v1); a `release/1.x` branch only for a maintenance fix or a rollback (see
"Rollback"). One stable channel; no beta channel yet.

**One command**: `deno task release patch --yes` (next section). It writes
the tag by itself; by hand it would be `git tag -a v1.0.1 -m "Hune 1.0.1"
-m "rollout: 100" && git push origin v1.0.1`, after the version bump in a
green commit on the default branch.

The tag's line `rollout: <0-100>` chooses the first share of installs (see
"Staged rollout"); `deno task release` always writes one (`--rollout N`,
else 100 for a patch release and 10 for a minor or major one, the same
defaults as without the line). A **security
release** always starts at 100 % (a `rollout:` line under 100 in its tag
message stops the workflow with a plain message). A release is a security
release when, since the previous release (`notes.ts securityReasons`):

- a commit is in the area `security` (`security: what changes`);
- or the tag's message has a line `security: true`;
- or the Firefox runtime changed (`floorp-runtime.lock.json`, as the
  upstream watch's `upstream: Floorp vX` pull requests do): it carries
  Firefox's security fixes. A new Firefox major goes to 100 % too; lower
  it afterwards with `release-rollout.yml` if needed.

`.github/workflows/release.yml` then runs, on that tag only:

1. **Guards** (Linux, about a minute), each failing with a plain message:
   `release-public-key.txt` still `NONE-YET`; the tag is not `v` +
   `hune/version.json`; the commit is on neither the default branch nor a
   `release/*` branch; a check run on the commit failed or is still
   running (wait, then re-run the workflow). It finds the previous
   release (the latest published one), the first rollout share
   (`release.ts initial-rollout`, which prints why a release is a security
   release) and writes the notes (`hune/notes.ts markdown`: commit
   subjects since the previous tag, grouped by `area:`, people-facing
   areas first, `ci`/`docs`/`qa`/`site` last, and "Built on Firefox X"
   when the runtime changed).
2. **Build** (Windows, no secret of the release): `check.ts` and
   `test:host`, the package, the per-file set, the installer (signed by
   SignPath when that is on, see "Signing"), the smoke tests,
   `strings.ts --check`, the installer's silent test and the manifest's
   body with its `rollout`, **not signed**. Then a **draft** GitHub
   release with the notes, the installer, the zip and the per-file list.
3. **Approve**, only when the release needs it (see "Who approves what"):
   the job `approve`, in the environment `release-approval` (required
   reviewer, no secret). Download the draft, run `TESTER.md`'s short list,
   then approve the job in the run. A patch release skips it.
   **Release**, in the environment `release` (the secrets, no reviewer),
   after `approve` or when it was skipped. Only then is the release key
   read: the job
   (Windows) signs the manifest (`release.ts sign`, which stamps `seq`)
   and checks the signature, then runs the **update test**: the previous
   release's portable zip, unpacked, updates itself to this one from a
   local copy of the update server (`hune/update-smoke.ts`: manifest,
   signature, download or changed files, restart, folder swapped, no
   leftover, "update installed", and the new Hune asks for the manifest
   again and finds itself up to date); not for the first release. That the
   user's **profile** survives is checked earlier, by the QA checks `upgrade`
   and `upgrade-variants` of every full Windows run (`hune/qa-upgrade.ts`):
   the latest published release fills a profile (spaces and their cookies,
   folders, split view, windows, settings, saved passwords, extension...) and
   the new build must show every item of it, then after two more restarts.
   By hand: `deno run -A hune/qa.ts --bin <new Hune folder> --old <previous
   Hune folder> --only upgrade,upgrade-variants`. It adds the
   manifest to the draft, copies to the R2 bucket (`hune/release-upload.ts`)
   `packs/` (light builds), `updates/files/`, the list and the zip, the
   installer, zip, list and `SHA256SUMS` under `releases/<version>/`,
   publishes the GitHub release, and writes `updates/hune-release.json`
   **last** (a manifest never names a file not there yet). A failed update
   test stops it before anything is published. Its job summary ends with
   the rollback commands.
4. **Verify** (Linux, no secret, `hune/release-verify.ts`): downloads
   `https://dl.hunebrowser.app/updates/hune-release.json` as an install
   does (waiting up to 5 minutes for the CDN), checks the signature with
   the committed public key, the version and the rollout share, downloads
   every file it lists (size and SHA-256), checks that every
   `files/<sha256>.gz` of the per-file list is there with its size, and
   that `SHA256SUMS` agrees. Red here: installs may fail to update; see
   "Rollback".
5. **Site**: after `verify`, a pull request on the `site` branch adds the
   release on top of the site's "Every release" page (`releases.json`) and
   its Changelog (`roadmap.js`), written by `hune/site-release.ts` from the
   English `note:` lines of `gecko/docs/notes-<version>.md`, never from
   commit subjects. It also moves the version the site shows (`builtOn` in
   `site/content/site.js`, `PIN` of the docs page), never back. A second run changes nothing (branch or entry already
   there); the compare page is not touched. The pull request is merged by
   hand; with the repository variable `SITE_AUTOMERGE=true` the job merges
   it and then waits up to 15 minutes for `hunebrowser.app/releases` to
   list the version, and fails with the branch to check if it does not.

Nothing is published without such a tag. A re-run replaces its own draft
and never touches a published release. The draft is made by a small Linux
job; the Windows build runs with a read-only token. When `HUNE_SIGNPATH`
is not `on`, the notes start with "This installer is not code-signed yet:
Windows SmartScreen will warn; verify SHA-256", with the installer's
SHA-256 and how to check it; every release has a `SHA256SUMS` asset.

**Dry run** (no tag, no approval, no secret, nothing published):
`gh workflow run release.yml --ref <branch>` (or "Run workflow" on the
Actions page). The same guard, build, installer and smoke tests, then the
manifest signed with a throwaway key (and, having no tag, with the
message `deno task release` would put on it), copied to a local folder under
`ci-selftest/<run id>/` laid out like the bucket, and checked there by
`release-verify.ts`. Its summary shows the notes as they would be
published and the exact `aws` commands of the real upload. A dispatch
can only be a dry run: `dry_run=false` stops at the first step.

### Who approves what

The guard job compares the tag's version with the latest published release
and shows the decision in the run's summary (outputs `bump` and
`needs_approval`):

| Release | Example after 1.0.0 | Approval click |
| --- | --- | --- |
| Patch: same major.minor, higher patch, no security reason | 1.0.1 | none |
| Patch with a security reason (`security: true` in the tag message, a `security:` commit, a new Firefox runtime) | 1.0.1 | one |
| Minor | 1.1.0 | one |
| Major, or the first release | 2.0.0 | one |

Anything that does not parse, or is not above the previous release, counts
as major. The click is the job `approve` (environment `release-approval`,
required reviewer, no secret). The job `release` (environment `release`,
the secrets, no reviewer) runs after it, or when it was skipped, and never
after a rejected, failed or cancelled `approve`. The `verify` job still
runs after every real release. A dry run needs neither environment.

### How to ship 1.0.1

From `gecko/`, on the default branch, clean and up to date
(`git switch main && git pull`), when its checks are green:

```
deno task release patch --dry-run   # what it would do: version, CHANGELOG, tag; changes nothing
deno task release patch --yes       # do it
```

`patch` is the last tag + 0.0.1 (`minor`, `major`, or `1.0.1` itself also
work). The command (`hune/release-cut.ts`):

1. refuses a dirty tree, another branch than the default one or
   `release/*`, a tip not at the remote, a version not above the last tag,
   an existing tag, a red or running check on the tip;
2. writes `hune/version.json`, TESTER.md's version line, a line in
   `JOURNAL.md` and the version's section at the top of `CHANGELOG.md`
   (repository root: the commit subjects since the last tag grouped by
   area, plus the merged pull requests; with `--notes <file>`, its
   paragraph, then its English `note:` lines under Security, Fixed, Added,
   Changed and Removed, the commits and pull requests folded below), runs `check.ts` and `test:host`, then commits
   `release: 1.0.1`; failing tests leave the tree as it was;
3. pushes it (only with `--yes`), waits for that commit's checks, runs the
   tests again on it, tags `v1.0.1` (annotated, `rollout: N`; `--rollout
   50`, or `--security` for 100 and `security: true`) and pushes the tag.

Then the release workflow runs: download the draft from the run, install
it, `TESTER.md`'s short list, and watch the verify job go green. A plain
patch needs no approval; a security patch, a minor or a major waits for
the click in `approve` (environment `release-approval`). To reword the GitHub release, edit `CHANGELOG.md`
(the signed notes come from the notes file) before step 3 (run without `--yes` first: the commit stays local) or in a
pull request; the workflow publishes CHANGELOG.md's section.

If `main` requires pull requests, the push in step 3 is refused: the
command prints how to open the pull request with the release commit; once
merged, `git pull && deno task release 1.0.1 --yes` goes on from the tag.
Any stop (red check, failing test, timeout) is safe to run again: it picks
up where it was. Never re-tag: a tag cannot be moved or deleted; fix and
ship the next number.

### Release notes

The notes of a release are written once, in a file passed to the command:
`deno task release 1.0.2 --notes docs/notes-1.0.2.md` (the file also
makes CHANGELOG.md's section and the GitHub release). The file must be
`gecko/docs/notes-<version>.md`, committed: a unit test (`whats_new_test.ts`)
reads it and fails if it is missing or differs from `HuneReleaseNotes.mjs`. Its `note:` lines
become the signed notes of the manifest:

- `note: fixed: A tab in a folder closes again (#217)`, in English, and
  `note.fr: fixed: ...` in French (any two-letter language; English is
  required). The type is one of `security`, `fixed`, `added`,
  `changed`, `removed`; the issue or pull request number is optional and
  becomes a link. At most 30 lines per language, 400 characters each,
  plain text, no `<` or `>`. A line with no type (`note: Firefox 162
  security fixes`) is a plain line, shown as "Changed".
- These lines go into the signed `changes.lines` (what the What's new page
  groups by type). `release.ts sign` also signs `changes.links`: the GitHub
  release, the workflow run and the comparison with the previous release,
  built from the version, `--previous`, `--run` and the repository, never
  typed by hand. A link that is not a github.com address of those three
  shapes makes the browser refuse the manifest.
- Write the notes in every interface language (`ar de en es fr hi it ja ko
  pt ru zh`), the same lines in the same order. The manifest carries them
  all; the browser saves only English and the user's language in
  `hune.update.notes` (`savedNotesFor`, HuneUpdateCore.mjs) to keep that
  string pref short. A tag such as `pt-BR` or `zh-CN` picks `pt` or `zh`;
  an unknown language shows English.
- Hune 1.0.1 and earlier refuse a manifest whose `notes` are not at most
  4 plain lines of 140 characters, so `notes` is always written too, from
  the typed lines (security, added, changed, then fixed): the update card
  shows them, and those versions ignore `changes`.
- `deno task release` also writes `gecko/hune/chrome/modules/
  HuneReleaseNotes.mjs` (the same lines and the release and comparison
  links, no run link) so the page still has its notes after an update from
  a version that did not save the signed ones. Do not edit it by hand.
- The tag message carries the notes of this file in every language
  (`deno task release <v> --yes` reads `gecko/docs/notes-<v>.md`, and stops
  if it is missing); CHANGELOG.md stays English. `release.ts sign` prints the
  languages of the manifest and refuses one that has fewer than the build's
  `HuneReleaseNotes.mjs`. After the release, read `changes.lines` of
  `hune-release.json` and check that it lists all twelve languages.

### Setup (once)

- **Release key** (done 2026-12-06). `deno run -A hune/release.ts
  keygen`; the private key into the secret `HUNE_RELEASE_KEY` of the
  environment `release` (`gh secret set HUNE_RELEASE_KEY --env release
  --repo hune-browser/hune`, pasted at the prompt, never in a file or a
  chat; never a repository secret, and `gh secret delete
  HUNE_RELEASE_KEY --repo hune-browser/hune` if one was ever set), the
  public key into `hune/release-public-key.txt`, committed. Keep a copy
  of the private key in the password manager.
- **Environment `release-approval`**: required reviewer TomaTV, no secret,
  deployments only from tags `v*` and the branches `main` and `release/*`
  (custom policy, nothing else). The human gate of `release.yml`'s job
  `approve`. Set with:
  ```
  gh api -X PUT repos/hune-browser/hune/environments/release-approval --input - <<'EOF'
  {"reviewers":[{"type":"User","id":<TomaTV's user id: gh api users/TomaTV --jq .id>}],
   "deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
  EOF
  gh api -X POST repos/hune-browser/hune/environments/release-approval/deployment-branch-policies -f name='v*' -f type=tag
  gh api -X POST repos/hune-browser/hune/environments/release-approval/deployment-branch-policies -f name=main -f type=branch
  gh api -X POST repos/hune-browser/hune/environments/release-approval/deployment-branch-policies -f name='release/*' -f type=branch
  gh api repos/hune-browser/hune/environments/release-approval/deployment-branch-policies --jq '.branch_policies[] | [.type, .name] | @tsv'
  ```
- **Environment `release`**: the secrets, **no required reviewer** (the
  approval is the job `approve` above), deployments only from tags `v*`
  and the branches `main` and `release/*`. To remove the reviewer of an
  environment set up with one:
  ```
  gh api -X PUT repos/hune-browser/hune/environments/release --input - <<'EOF'
  {"reviewers":[],"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
  EOF
  gh api repos/hune-browser/hune/environments/release --jq '.protection_rules'
  ```
  Branch policies are set as for `release-approval` (same three
  commands with `release`). Until `release` has no reviewer, a patch
  release still waits at `release`.
  Its secrets: `HUNE_RELEASE_KEY` (above), `R2_ACCOUNT_ID`,
  `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (`gh secret set <name> --env
  release --repo hune-browser/hune`). The R2 key is an R2 API token with
  "Object Read & Write" on the bucket `hune-dl` only. Variable
  `R2_BUCKET` if the bucket is not `hune-dl`. Variable `HUNE_R2` set to `off`
  makes a release go to GitHub only (no R2 steps, no R2 secrets needed; installed
  browsers do not see it): an emergency switch, unset in normal use.
- **Rulesets** (set 2026-12-06, no bypass): "Protect gecko and main",
  "Protect release tags" (tags `v*`: no deletion, no update) and "Protect
  release branches" (`release/*`: no deletion, no force push). A tag that
  could be moved would let a release run on another commit under a name
  already approved; a wrong tag means a new version number. Check: `gh api repos/hune-browser/hune/rulesets --jq '.[] |
  [.id, .name, .target, .enforcement] | @tsv'`.
- **Site pull requests** and the upstream watch's pull requests: either
  the repository setting "Allow GitHub Actions to create and approve pull
  requests", or a fine-grained token (contents and pull requests: write,
  this repository) in the secret `HUNE_BOT_TOKEN`, which also lets those
  pull requests start the checks.

### Staged rollout

The manifest may carry `rollout`, 0 to 100, signed with the rest (absent:
100). Each install draws a number from 1 to 100 once per version, keeps it
in `hune.update.rolloutDraw` (`<version>:<n>`), and takes the release only
when that number is at most `rollout`; otherwise nothing is downloaded, a
copy already downloaded (before the share was lowered) is removed, and
the console says so. Nothing is sent anywhere. Installs older than the
first build with this code ignore the field and take every release.

To widen it (or stop it with 0), after the release is published:

```
gh workflow run release-rollout.yml --ref main -f version=1.1.0 -f rollout=50
```

`release-rollout.yml` runs only from `main` or a `release/*` branch, in
the environment `release` (once `release` has no reviewer, it runs without a click: it only widens or stops a share, never publishes a new version), in its own
concurrency group: a rollout to 0 never waits behind a release workflow
waiting for its own approval. It reads the manifest from the bucket,
checks it is that version and signed by the release key, signs it again
with the new share (a new, higher `seq`: installs that saw it refuse the
earlier manifest if it is served again), checks the bucket's manifest has
not changed meanwhile, and writes it back to the bucket and to the GitHub
release. Usual course for a minor: 10 % for a day, then 50 %, then 100 %.
Security releases (see "How a release is made"): 100 % from the start.

### Rollback

Hune never installs an older version (`compareVersions`), so going back
is a new, higher version. Pointing `updates/hune-release.json` back at the
previous manifest does not work either: installs that saw the new one
refuse an older `seq` (replay guard). The release job's summary prints
the commands below with the version filled in.

1. **Stop the spread**: `gh workflow run release-rollout.yml --ref main
   -f version=<N> -f rollout=0`. Installs that have not taken N yet stop
   there; a copy already downloaded is removed at their next launch.
2. **Republish N-1's content as N+1**:
   ```
   git switch -c release/<N+1> v<N-1>
   # hune/version.json: N+1; JOURNAL.md: why
   git commit -am "release: <N+1> brings back <N-1> (rollback of <N>)"
   git tag -a v<N+1> -m "Hune <N+1>, rollback of <N>" -m "rollout: 100"
   git push origin release/<N+1> v<N+1>
   ```
   The guard accepts a commit on a `release/*` branch. Installs on N and
   those still on N-1 both move to N+1.
3. **Not when N changed the Firefox runtime.** A profile used by a newer
   Firefox refuses an older one (Firefox's downgrade protection makes a
   new, empty profile). If N moved `floorp-runtime.lock.json`, keep N's
   lock in N+1 and revert only Hune's own files, or fix forward.
4. Then fix on the default branch, and release N+2 from there as usual.
   Never delete anything under `files/` or `packs/` in the bucket: an
   installed build may still ask for it.

### Upstream watch

`.github/workflows/upstream-watch.yml` runs `hune/upstream.ts status` every
6 hours: one open issue labelled `upstream` says when Firefox shipped a
release newer than the runtime (`security: Firefox X is out`) or Floorp a
newer release, and a pull request `upstream: Floorp vX` is opened when
Floorp published one (`docs/upstream.md`), once per Floorp release: a pull
request from that branch, open or closed, is never opened again.

### Stable download links

`https://dl.hunebrowser.app/Hune-setup.exe` always downloads the latest
installer (no version in the address), `/Hune-portable.zip` the latest
portable zip, and the bare `https://dl.hunebrowser.app/` redirects (302)
to the installer. The two files are copies of the release's installer and
zip at the bucket's root, `Cache-Control: no-cache` and
`Content-Disposition: attachment`; they are written by
`hune/release-upload.ts` at the end of the `files` phase, so every release
refreshes them, and the `verify` job fails if `/Hune-setup.exe` does not
serve the SHA-256 the signed manifest lists (a link that lags is an error).

- A release made before the links existed, or a rollback that must point
  them at an older installer: `gh workflow run release-latest.yml --ref main
  -f version=1.0.0` (environment `release`, approval; it downloads that
  GitHub release's installer and zip, runs `release-upload.ts --phase
  latest`, then checks what the domain serves).
- The redirect of `/` is one Cloudflare Redirect Rule on the zone
  `hunebrowser.app` (ruleset "Hune download redirects", phase
  `http_request_dynamic_redirect`): if the host is `dl.hunebrowser.app` and
  the path is exactly `/`, redirect to
  `https://dl.hunebrowser.app/Hune-setup.exe`, status 302, query string not
  kept. To recreate it in the dashboard: Rules > Redirect Rules > Create
  rule, with that expression and target. The bucket has no Worker.

### Domain setup (once)

`hunebrowser.app` at Cloudflare (registrar and DNS):

1. `hunebrowser.app`: the site (`site/`, every route static; `SITE_URL`
   defaults to it).
2. R2 bucket `hune-dl` (created 2026-12-06, Western Europe) with the
   custom domain `dl.hunebrowser.app`, public read through that domain
   only (no `r2.dev` address): `npx wrangler r2 bucket domain add hune-dl
   --domain dl.hunebrowser.app --zone-id <hunebrowser.app's zone ID>
   --min-tls 1.2`. Paths: `updates/` (this file), `packs/` (optional
   packs of light builds, "Optional packs" above) and `wallpapers/`
   (`hune.wallpaper.packUrl`, empty until photos are chosen). The free
   tier holds 10 GB: every runtime update adds about 170 MB under
   `files/`, which is never pruned.
3. No database, no account service: everything served is a static file
   checked by its signature or hash.

## Checked in the session

- `deno test -A hune/release_test.ts`: canonical form, signature ok,
  tampered manifest rejected, wrong key rejected (4 passed).
- End to end on the Linux zip with a throwaway key: `manifest` → `sign` →
  `verify` printed `signature ok`. The throwaway key was not kept.
- In the running Hune build (Firefox 161), WebCrypto verified a manifest
  signed by `release.ts` (`true`) and rejected a tampered body (`false`):
  the browser side can check signatures without new code in the engine.
- The release workflow itself has not run (no tag pushed).
- 2026-12-06, after an independent review: the release key moved to the
  environment `release` (`hune/release_workflow_test.ts` checks that no
  job outside it reads it or the R2 keys, that signing, the update test
  and publishing run in that order in one approved job, the rollout
  workflow's own group and refs, the upstream watch's `gh pr list --state
  all`, and checkouts without credentials unless the job pushes; it fails
  on the workflows before the fix). `hune/update_check_test.ts` runs the
  real `HuneUpdate.sys.mjs` check with faked browser services: a replayed
  manifest (lower `seq`) is refused, an install held back by a rollout
  removes its downloaded copy (both fail on the module before the fix).
  `actionlint` 1.7.12 clean on the three workflows (without shellcheck).
- 2026-12-03, updater in the browser (Windows test build, headless, local
  server, throwaway key made in the session's scratchpad and not kept):
  a manifest signed by another key is refused with one console line, no
  zip request, no dot; a signed manifest with a zip whose SHA-256 differs
  is refused after the download, the file deleted; a good one gives the
  dot and the menu entry (French label, first in the menu, day and night
  colours); "restart to update" on a throwaway copy replaced the folder
  (version 0.1.0-gecko.1 to 0.1.0-gecko.2), started the new Hune on the
  same profile, which then said "update installed" and "up to date";
  `hune.update.enabled` = false makes no request; a build without a key
  makes none either. The script alone: waits for a running process,
  refuses a zip with a wrong SHA-256 and starts the old Hune again.
