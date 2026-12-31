# Hune on macOS (experimental, issue #140)

State: **built and smoke-tested headless in CI, not yet opened on a real
Mac**. The workflow `.github/workflows/hune-gecko-macos.yml` builds
`Hune-<version>-macos-universal.zip` on a `macos-15` GitHub runner, checks its
signature and both architectures, and starts the unzipped app. The app is
ad-hoc signed only.

## Upstream names

The bundle shows Hune's name and icon: permission prompts, "Get Info",
localized names, helper apps, document icons; Floorp's `Assets.car` is
removed. `hune/residue.ts` fails the build on an upstream name in a file
name, plist or `.strings` outside `MAC_EXCEPTIONS`: the executables and
identifiers that Gecko finds by a fixed name (`floorp-app-shim`, the GPU and
media plugin helpers), which Activity Monitor may still show.

## How it is built

1. `hune/package.ts --target macos` (on macOS only: `hdiutil`, `ditto`,
   `sips`, `iconutil`):
   - downloads/checks the locked universal runtime
     (`floorp-macOS-universal-moz-artifact.dmg`), `hdiutil attach` read-only,
     finds the `.app`, copies it to `_dist/hune-package/macos/Hune.app` with
     `ditto`, detaches;
   - unpacks the bundle's two `omni.ja` archives (`Contents/Resources/omni.ja`
     and `Contents/Resources/browser/omni.ja`): the dmg ships the packaged
     app, unlike the loose Windows/Linux runtime folders;
   - applies the common runtime patches, prefs override, UI copy, language
     packs, `applyHune()` with `target: "macos"` on the loose
     `Hune.app/Contents/Resources` folder, minify, strings check, omni
     repack (the native `res/cursors` and `res/MainMenu.nib` stay loose),
     residue check;
   - builds `Contents/Resources/hune.icns` from
     `hune/branding/icons/icon*.png` with `sips` + `iconutil` (512 and 1024
     sizes are upscaled from `icon256.png` for now);
   - `rewriteMacBundle()`: `Info.plist` (names, executable `hune`, bundle id
     `app.hunebrowser.Hune`, icon `hune.icns`, version), `en.lproj/InfoPlist.strings`,
     `application.ini` (Vendor, Name, RemotingName, Profile, update URL
     removed), executable renamed `Contents/MacOS/<floorp> -> hune`;
   - zips `Hune.app` with `ditto -c -k --keepParent` (executable bit and
     symlinks kept) and writes `package-name.txt`.
   - runs `codesign --force --deep --sign - Hune.app` (ad-hoc, free) before
     the zip: the bundle was modified, and Apple silicon refuses arm64 code
     without a valid signature. It stays un-notarised, so Gatekeeper still
     asks the tester to confirm the first open.
2. `hune/apply.ts`: the `macos` target patches the universal launcher in
   `Contents/MacOS` (name read from `Info.plist`; one copy of each app-data
   string per architecture slice), removes `updater.app`, `pingsender` and
   the runtime's `.icns` names, and keeps the common `Runtime Fixes`.
   `rebrandLauncher` patches `Ablaze`/`Floorp`/`floorp` app-data strings in
   the Mach-O executable, as on Windows/Linux.
3. `hune/smoke.ts --target macos`: starts `Hune.app/Contents/MacOS/hune`
   headless, takes a screenshot, checks that a content process runs, and checks the profile went to
   `~/Library/Application Support/Hune` and never to Floorp's folder.

## Signing and Gatekeeper

- Unsigned (ad-hoc signed) build: first try to open `Hune.app`, then
  **System Settings > Privacy & Security > Open Anyway** (macOS 15 Sequoia
  and later; right-click > Open no longer bypasses Gatekeeper), or
  `xattr -dr com.apple.quarantine /Applications/Hune.app` in Terminal.
  Testers need one of these once per app.
- Later: Apple Developer ID, hardened runtime and notarisation
  (`codesign`, `notarytool`, `stapler`, 99 USD a year). No free Developer ID
  certificate or notarisation exists in 2026; a self-signed certificate does
  not remove the Gatekeeper warning.

## What remains / what needs a real Mac

- `HuneUpdate` still has only the Windows swap step: Mac testers download
  the new zip by hand until a macOS swap exists.
- What cannot be checked from a Mac runner headless: window chrome and
  theme, spaces, split view, tab folders, keyboard shortcuts (Cmd), media,
  drag and drop, menu bar, full screen, Dock icon, default browser
  registration. The testers checklist covers them.

## Tester checklist

See [`gecko/TESTER-mac.md`](../TESTER-mac.md).
