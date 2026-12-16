# Hune on macOS (experimental, issue #140)

State: **first packaging helpers only**. There is no working Hune.app yet:
`hune/package.ts --target macos` does not exist, no workflow builds it, and
nothing in this folder has run on a Mac.

## What is in place

- `gecko/floorp-runtime.lock.json` holds the universal runtime
  (`floorp-macOS-universal-moz-artifact.dmg`, policy `dmg-floorp-app`).
- `gecko/hune/macos.ts` (tested on any host by `hune/macos_test.ts`):
  - the Hune.app bundle layout (`Contents/MacOS`, `Contents/Resources`,
    `Info.plist`, `application.ini`);
  - `hdiutil` attach/detach arguments for the runtime dmg;
  - the `Info.plist` rewrite (bundle name, display name, executable
    `hune`, bundle id `app.hunebrowser.hune`, icon `hune.icns`, version);
  - the `application.ini` rewrite (Vendor, Name, RemotingName, Profile) and
    the removal of Floorp's update URL;
  - `rewriteMacBundle()`, which renames `Contents/MacOS/<old executable>`
    to `hune` and rewrites the two files in place, keeping the rest of the
    bundle;
  - the runtime artifact lookup (`macRuntimeArtifact`) and the zip name
    (`Hune-<version>-macos-universal.zip`).
- Floorp's runtime patches are all common `.patch` files (none is
  Windows- or Linux-only for now), so `applyFloorpPatches` can run on
  `Contents/Resources` once the bundle is mounted and renamed.

## What remains

1. `hune/package.ts --target macos` on a GitHub `macos` runner:
   - `hdiutil attach` the locked dmg read-only, copy `Floorp.app` to
     `Hune.app`, `hdiutil detach`;
   - `rewriteMacBundle()` (above), build `hune.icns` from
     `hune/branding/icons/icon*.png` with `iconutil` and copy it to
     `Contents/Resources/hune.icns`;
   - run the common steps on `Contents/Resources` (patches, prefs, UI,
     langpacks, `applyHune` with `target: "macos"`, minify, omni). `apply.ts`
     needs a `macos` branch for the launcher (the executable is
     `Contents/MacOS/hune`, not `hune-bin` in the resource folder) and the
     cleanup list (`.app` bundle contents);
   - zip `Hune.app` (keeping executable bits and symlinks: `ditto -c -k
     --keepParent`) as `Hune-<version>-macos-universal.zip`.
2. Gatekeeper and signing:
   - unsigned: testers right-click the app and choose **Open**, or run
     `xattr -dr com.apple.quarantine /Applications/Hune.app`;
   - later: Apple Developer ID, hardened runtime and notarisation
     (`codesign`, `notarytool`, `stapler`).
3. Updates: the signed update manifest check is portable (WebCrypto), but
   `HuneUpdate`'s swap step is Windows-only; until a macOS swap exists, Mac
   testers download the new zip by hand.
4. CI: a `macos` runner smoke test (launch, Marionette, one page, console
   clean), plus the checks that need no Windows input.
5. What cannot be checked here (needs a real Mac): window chrome and theme,
   spaces, split view, tab folders, keyboard shortcuts (Cmd), media, drag and
   drop, menu bar, full screen, Dock icon, default browser registration.

## Tester checklist

See [`gecko/TESTER-mac.md`](../TESTER-mac.md).
