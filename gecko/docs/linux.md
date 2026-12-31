# Hune on Linux

Linux x86_64 is not a supported platform yet (the README says so). This page
is the base it will stand on: a tarball that keeps its permissions, the files
a Linux desktop reads, and a Flatpak made from that tarball. Nothing is
compiled: like the Windows package, it is Floorp's prebuilt runtime
(`floorp-runtime.lock.json`) plus Hune's layer.

## What is built

| File | Made by | What it is |
| --- | --- | --- |
| `_dist/hune-package/linux/Hune/` | `hune/package.ts --target linux` | The folder: `hune-bin`, the libraries, `omni.ja`, `browser/omni.ja` |
| `_dist/hune-package/Hune-<version>-linux-x86_64-portable.zip` | same | The folder zipped (development; kept for the tools that read it) |
| `_dist/hune-package/Hune-<version>-linux-x86_64.tar.xz` | `hune/linux.ts` | The base: the folder with its executable bits and a `hune` command, about 93 MB, with its `.sha256` |
| `_dist/hune-package/flatpak/` | `hune/linux.ts` | The Flatpak sources: manifest, command, desktop entry, AppStream data, icons |
| `Hune.flatpak` | `flatpak-builder` (CI) | The bundle, installed with `flatpak install --user Hune.flatpak` |

```sh
cd gecko
deno install
deno run -A hune/package.ts --target linux
deno run -A hune/linux.ts
```

`linux.ts` refuses a folder that is not a packed Linux Hune (`folderFaults`:
no `hune-bin`, not executable, loose resources, window icons inside
`omni.ja`) and a host that is not Linux: a Windows file system keeps neither
the executable bits nor the link.

The tarball unpacks to `Hune/`; `Hune/hune` starts the browser. Its profile
is in `~/.hune`.

`Hune/install.sh` adds, for the current user only and without `sudo`, the
applications menu entry, its icon and the `hune` command
(`~/.local/bin/hune`), all pointing at the folder where it is (run it again
after moving the folder). With a space in
that path the entry must quote its command, which Gecko does not recognise:
"Make default" then writes an entry of its own (`userapp-Hune-*.desktop`). `Hune/uninstall.sh` removes what it added. Neither
touches a file it did not create, nor the profile.

## What differs from the Windows package

- **The command.** The runtime ships its launcher twice (`floorp`,
  `floorp-bin`). `hune-bin` is the rebranded one (`apply.ts`,
  `rebrandLauncher`). The second cannot be named `hune` while the folder is
  being built, because `hune/` is the folder of Hune's own resources until
  `omni.ja` holds it: `linux.ts` adds `hune`, a script that starts
  `hune-bin` (`hune/linux/hune`), to the packed folder.
- **Window icons.** GTK reads `browser/chrome/icons/default/default<size>.png`
  from the disk, never from `browser/omni.ja`. `omni.ts` keeps that folder
  loose on Linux (`LINUX_LOOSE`), as Mozilla's own packages do; without it an
  X11 window has no icon.
- **Updates.** Hune's updater is Windows only (`releases.md`); on Linux it
  says so in the console and asks for nothing. A Flatpak is updated by
  Flatpak.
- **Optional packs** (`package.ts --packs`) are Windows only.

## Desktop files (`hune/linux/`)

| File | Role |
| --- | --- |
| `app.hunebrowser.Hune.desktop` | Desktop entry: name, command, the http and https schemes (what "default browser" asks for), "New window" and "New private window" actions; English and French |
| `app.hunebrowser.Hune.metainfo.xml` | AppStream data for software centres. `linux.ts` writes the release line from `hune/version.json` and the day's date (`--date`) |
| `install.sh`, `uninstall.sh` | Shipped in the tarball's folder: the menu entry, icon and `hune` command of the current user |
| `hune.sh` | The command inside the Flatpak: starts `hune-bin` with `--name` and `--class` set to the application id, so windows get Hune's icon and name from the desktop entry |
| `app.hunebrowser.Hune.yml` | The Flatpak manifest, a template: `linux.ts` fills in the tarball and its SHA-256 |

The application id is `app.hunebrowser.Hune`, the reverse of the project's
domain. It names the desktop entry, the icon, the windows and the Flatpak,
and cannot change once people have installed it (`APP_ID` in `linux.ts`).

Icons are Hune's own: `hune/branding/icon.svg` and the PNG sizes of
`hune/branding/icons/` (16 to 256).

## Flatpak

Runtime `org.freedesktop.Platform` 25.08 with `org.mozilla.firefox.BaseApp`
25.08 (the libraries Gecko needs and the runtime lacks). The one module
copies the tarball's folder to `/app/lib/hune` and installs the command, the
desktop entry, the AppStream data and the icons. The binaries are not
stripped or split.

The sandbox, each line with its reason in the manifest:

| Permission | Why |
| --- | --- |
| `--socket=wayland`, `--socket=fallback-x11`, `--share=ipc` | Windows; X11 only without Wayland |
| `--share=network`, `--socket=pulseaudio` | The web, sound |
| `--socket=cups`, `--socket=pcsc` | Printing, smart cards |
| `--device=all` | Cameras, game pads, security keys; no portal covers them all |
| `--persist=.hune` | The profile, kept in `~/.var/app/app.hunebrowser.Hune/.hune` |
| `--filesystem=xdg-download:rw` | Downloads without a dialog each time; other folders through the file chooser portal |
| `--own-name=org.mozilla.hune.*` | A link opened from another program reaches the running Hune |
| `--own-name=org.mpris.MediaPlayer2.firefox.*` | Media keys (the name is Gecko's) |

Not given: the home folder, the host file system, the session bus as a
whole, `--allow=devel`. `linux_test.ts` fails if one is added.

Build by hand, on a machine with `flatpak` and `flatpak-builder`:

```sh
cd gecko/_dist/hune-package/flatpak
flatpak-builder --user --install-deps-from=flathub --force-clean --repo=repo build-dir app.hunebrowser.Hune.yml
flatpak build-bundle repo Hune.flatpak app.hunebrowser.Hune
flatpak install --user Hune.flatpak
flatpak run app.hunebrowser.Hune
```

`deno run -A hune/linux.ts --url <address of the tarball in a release>`
writes the manifest that downloads the tarball instead of reading the file
next to it: the form a Flathub submission needs.

## CI

`.github/workflows/hune-gecko-linux.yml` (dispatch; pushes to `main` and
`release/*` that touch the Linux packaging; pull requests that touch
`hune/linux*`, `package.ts`, `apply.ts`, `omni.ts` or the workflow):

1. **tarball**: format, lint and types, the package, the headless smoke test
   and the session smoke test (the same two as on Windows), then `linux.ts`.
   Artifact `hune-linux`: the tarball, its `.sha256`, the Flatpak sources.
2. **flatpak**: `flatpak-builder` in Flathub's image on those sources.
   Artifact `Hune.flatpak-x86_64`.

## Checked, and not

Checked on 2026-12-14 (WSL, AlmaLinux 10, Firefox 162 runtime, no display):
`package.ts --target linux` builds (no file name says Firefox or Floorp, 0
visible string left in 12 languages); the tarball holds `hune-bin` as
executable, the `hune` command and the loose window icons; `Hune/hune
--headless --screenshot` starts and puts its profile in `~/.hune`;
`hune/smoke.ts` and `hune/session-smoke.ts --target linux` pass (page,
settings, 0 console error, clean quit); the Flatpak sources are complete
(`deno test -A hune/linux_test.ts hune/omni_test.ts`).

Checked by hand on 2026-12-14 (Erwan's laptop, Fedora 44, Wayland), from
the tarball and the Flatpak sources built in that WSL: the tarball unpacks
and `Hune/hune` starts; `flatpak-builder` builds the Flatpak at the first
try, it installs and runs. Tried in that session, all working: the icon and
the name in the dock and the applications menu, a link opened from another
program while Hune runs, the default browser switch, a download, a video
with sound.

A start of `hune-bin` alone creates an empty `~/Hune` next to `~/.hune`: the
runtime's compiled profile name is `Hune`, and Gecko takes that folder, which
it creates, as the sign that the profile is `~/.hune`
(`nsXREDirProvider::GetLegacyOrXDGHomePath`; never delete it while Hune
runs). The tarball's `hune` command sets `MOZ_LEGACY_HOME=1`, which gives
`~/.hune` without it, and Hune takes it (and `MOZ_APP_LAUNCHER`) out of its
environment once started, so the programs it opens do not get them
(`hune/linux-env-check.ts`, run on CI). In the Flatpak the folder lands in the sandbox's own
home and is not kept.

This is part of issue #36 ("Linux and macOS builds"). Its Linux list: the
desktop file, the icon and the default browser are checked (above); the
package is not attached to a release yet (point 3 below). The issue names
the portable zip; the tarball is the file to publish, because the zip loses
the executable bits and the `hune` command.

Not checked, in the order to do it:

1. **The Flatpak made by the workflow has never been started.** The workflow
   is green (run 53024379271: the tarball starts headless and passes both
   smoke tests, the Flatpak builds); only a Flatpak built by hand was run
   (above).
2. **The rest of a real Linux session**: an X11 session, other desktops
   than Fedora's, media keys, the file chooser, a camera.
3. **Flathub.** The AppStream data has no screenshot yet (Flathub asks for
   PNG ones at a public address), the release workflow does not publish the
   Linux tarball, and Flathub reviews how a browser that repackages a
   prebuilt engine is built. `aarch64` runtimes exist in the lock and are
   not packaged.
