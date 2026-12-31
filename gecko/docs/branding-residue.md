# Branding residue: what still says Floorp, Ablaze, Noraneko or Firefox

Inventory of 2026-12-07 on the CI build of `fix/v09-rc4` (run 47842893573,
portable zip unpacked in a folder of its own, `omni.ja` and `browser/omni.ja`
unzipped, nothing launched for it). Every file was searched for the four words,
as single-byte and UTF-16 text, in its name and in its content. The words that
the credits keep on purpose (`brand.ftl`, `THIRD-PARTY-NOTICES.md`,
`HUNE-BUILD.txt`, the licence pages) are not residue.

Classes: **visible** (a user can read it in the interface or in Windows'
properties), **detectable** (regedit, file explorer, `strings`, about:buildconfig),
**internal** (only code reads it; changing it needs a compile, or breaks user
data or the signing of extensions).

## Fixed in this change

Each has a host test (`hune/branding_residue_test.ts`, in `hune/check.ts`) and
the package fails (`hune/package.ts`, `assertEngineNames`, also `--check-names`)
if one is left in a build.

| Where | What | Class | Fix |
| --- | --- | --- | --- |
| every Mozilla `.dll` (`xul.dll`, `nss3.dll`, `mozglue.dll`... 20 files) | VERSIONINFO `ProductName` "Floorp": Explorer's Details tab | visible | `apply.ts` `huneLibraryValue`: ProductName, FileDescription and InternalName say Hune; company, copyright and trademark of Mozilla and Microsoft files are kept |
| `xul.dll` | toast ids `FloorpToast-`, `FloorpPortableToast-`, description "Floorp toast registration" (Windows notification settings, `HKCU\Software\Classes\AppUserModelId`) | detectable | same length text rewrite, `ENGINE_NAME_FIXES` |
| `xul.dll` | "Floorp Default Browser Agent" (scheduled task name; the agent is off by policy), shortcut name `Floorp.lnk`, error text "Maybe try to reinstall Floorp?", mutex prefix `Noraneko-...` | visible (rare) or detectable | same |
| `notificationserver.dll` | "Floorp Notification Server" | detectable | same |
| `hune.exe` | "Floorp Launcher", debug file name `floorp.pdb` | detectable | same |
| `chrome/toolkit/content/global/buildconfig.html` (about:buildconfig) | "options used to build Floorp", "code in Floorp", `--with-app-basename=Floorp`, `branding/floorp-official` | visible | `RUNTIME_FIXES` text replacement |
| `noraneko/` in `omni.ja` | 88 source maps (they name Floorp's source tree) and 38 unit tests of Floorp's modules: 139 files, 7.74 MB of the 61.5 MB `omni.ja`, never loaded | detectable | `package.ts` `isUiShipped`: no `*.map`, no `*.test.m?js`, no `test/` folder |

RC6 (F1): `noraneko/` and `hune/` in `omni.ja` are now stored like Firefox's
own scripts (`hune/minify.ts`: no comments, no indentation, nothing renamed).
On the RC5 package that drops 121 of the 3,150 Floorp, Noraneko and Ablaze
words of `noraneko/` (the ones in comments) and 1.5 MB of its 7.8 MB; the
rest are code names (shortcut ids kept in users' prefs, CSS attributes,
module paths) listed below. Measured with the method at the end of this
page on an unpacked `omni.ja`, nothing launched.

RC6 G9 (F1, O8): re-measured with `hune/residue.ts` on the CI portable zip
of 2026-12-07 23:05 UTC (test page, full packs; no shipped file gained or
lost one of the words up to gecko 243e1ad), every file, `omni.ja` and
`browser/omni.ja` opened, single-byte and UTF-16, any case:

| Count | Before | After G9 | What it is |
| --- | --- | --- | --- |
| binaries | 2733 | 2733 | `.exe`/`.dll`; 2000+ are compiled build paths, the rest is listed below |
| names | 20 | 17 | paths whose own name says floorp, noraneko or ablaze |
| text | 3256 | 3243 | every other file; 2,900 are code names in `noraneko/` |

"After" is G9 replayed on that package with the real functions
(`isUiShipped`, `renameUiFiles`, `BRANDING_DROPPED`, `RUNTIME_FIXES`,
`packOmni`), then `package.ts --check-names`. What G9 removed:

| Where | What | Class | Fix |
| --- | --- | --- | --- |
| `chrome://branding/content/` (Gecko lists the folder) | `floorp-background.png`, the About backdrop | visible | `about-background.png`; its one reference in the branding's `aboutDialog.css` is a runtime fix |
| same folder | `floorp-pb-toolbar-icon.ico`, read by nothing (searched in `xul.dll`, `hune.exe`, `private_browsing.exe`, both `omni.ja`) | visible | removed (`apply.ts` `BRANDING_DROPPED`) |
| `chrome://noraneko-pages-aboutdialog/content/` | `floorp-theme.css` | visible | `about-theme.css`, its one link in `aboutDialog.html` (`package.ts` `UI_RENAMES`) |
| `noraneko/skin/` | `README.md` (2), `lepton/UPSTREAM.json`: Floorp's developer notes, never loaded | detectable | not packaged (`isUiShipped`) |

The ratchet: `hune/residue-baseline.json` holds the highest counts.
`package.ts` counts the packed folder (Windows) and the QA step `file-names`
(`--check-names` on the installed folder, Inno Setup's `unins000.*` left
out) counts it again; either fails above the baseline. A lower count:
lower the baseline in the same change. A new name: remove it; never raise
the baseline without a line here saying why. A comment in Hune's own CSS
or prefs that says Floorp is counted too (they are shipped as written).

Baseline raised from 3243 to 3252 text names on 2026-12-08 (split view fix, `hune/chrome/theme/misc.css`): the split view pane selectors must match Floorp's own split view DOM, `[data-floorp-split]` and `.floorp-split-handle` (7 rules, 9 names). They are CSS selectors in a stylesheet the user never reads; renaming them would need a change in Floorp's split view code that Hune does not own.

Checked and clean (no word): window class names (none among `xul.dll`'s
strings), process names, `application.ini`, `platform.ini`, the installer
(`hune.iss`, Hune's), profile folders, file properties (version values,
RC4), the Start menu shortcut (Inno Setup, `hune.iss`).

Earlier rounds (RC3, RC4), unchanged: `Software\Ablaze\Floorp` registry paths
(`Software\Hune\Hune-Web`), `floorp.exe` launcher and its app data,
`private_browsing.exe` target, `.exe` version info, `Installer\<hash>` key.

## Left, and why

| Where | What | Class | Why it stays |
| --- | --- | --- | --- |
| `xul.dll`, `hune.exe` and every `.dll` | Build paths in panic and assert strings (`\home\runner\work\Floorp-Runtime\...`, 2000 in `xul.dll`) | internal | compiled in; only a Gecko build changes them |
| `xul.dll` | XPCOM contract `@floorp.app/private-profile-token;1`, interface `nsIFloorpPrivateProfileToken`; JS reads both in `token-file.sys.mjs` | internal | a rename must change binary and script together, and the token files of existing profiles use them |
| `xul.dll` | `floorp-os-server`, `os-server-token` | internal | Floorp OS, off by default; its script holds the same names |
| `xul.dll`, `hune.exe` | `SOFTWARE\Policies\Mozilla\Floorp`: read only (group policies), never created | internal | nothing written; renaming would only change which policies are read |
| `xul.dll` | `AblazeFloorpDefaultBrowserAgentRegistryMutex`, `Floorp`, `Ablaze`, `floorp.exe` as default-browser-agent strings | internal | the agent is off and its executable is not packaged; the name is not read by Hune |
| `hune.exe` | `floorp.exe` (narrow, once) | internal | in the launcher's own data; the launcher is already `hune.exe` |
| `private_browsing.exe` | wide text "floorp private_browsing.exe" | internal | not read back; the launch target is already `hune.exe` |
| `omni.ja` | `resource://noraneko/`, `chrome://noraneko-*`, `noraneko/` folder, `NR*` actors, `floorp.*` prefs, `AppConstants` `MOZ_APP_NAME: "floorp"`, `@floorp.app` | internal | code paths and pref names; prefs are renamed to `hune.*` at packaging where Hune uses them (`rename.json`); the folder name is a resource root every Floorp module imports |
| `omni.ja` | `one.ablaze.floorp` (macOS, Flatpak), `floorp-*.png` icon picker files | internal | other platforms; the icon picker is off |
| `omni.ja` | `floorpWebPanelId`, `floorp-browser-quit-requested` | internal | event and parameter names |
| `xul.dll` | `resource://noraneko/modules/pwa/SsbCommandLineHandler.sys.mjs` (twice) | internal | compiled in: renaming the `noraneko` resource root breaks the web app command line; the `chrome://noraneko*` packages stay with it (devtools only) |
| `omni.ja` `noraneko/resource/` | 14 module files named `Floorp*`, `Noraneko*`, `migrate-floorp-names` (and `noraneko/`, `noraneko.manifest`, `skin/noraneko`) | detectable (devtools, chrome:// listing) | Floorp's module names: a rename touches every import in Floorp's tree, and each upstream merge |
| `nmhproxy.exe` | narrow `floorp` (the program it starts) | internal | Firefox Bridge's native messaging proxy, not used by Hune; compiled in |
| `browser/omni.ja` | `browserIcon.ftl`: 34 labels "Floorp ..." of the taskbar icon picker | visible only if the picker shows | the picker is off (`browser.shell.customIcon.enabled` false); the file is the runtime's |
| `browser/omni.ja` `defaults/preferences/hune.js` | `app.feedback.baseURL` = docs.floorp.app (runtime line), comments of Hune's prefs | detectable (about:config shows the value Hune sets, "") | overridden later in the same file; comments ship as written |
| `omni.ja` `hune/theme/*.css` | 20 words in comments and Floorp's ids (`.floorp-split-handle`, `#floorp-split-drop-overlay`) | detectable | the ids are Floorp's elements; comments ship as written |
| `application.ini`, `platform.ini` | no Floorp text: `Vendor=Hune`, `Name=Hune`; `ID` is Firefox's (extension compatibility) | n/a | by design |
| user agent | `Firefox/162.0`: sites decide on it | visible to sites | compatibility, not branding |
| `brand.ftl` (all languages), `THIRD-PARTY-NOTICES.md`, `HUNE-BUILD.txt`, `about:license` | credits and licences | visible | wanted: MPL-2.0 attributions |
| `distribution/policies.json`, profile folders | no Floorp name | n/a | profile paths under `%APPDATA%\Hune` are not renamed |

Not renamed, ever: extension signing keys and the profile paths of existing
users.

## Method

```
deno run -A hune/residue.ts <unpacked Hune folder> [--top 40] [--json]
```

It opens every `.ja` archive in a temporary folder, counts the three words
(single-byte and UTF-16, any case) per file and per path, prints the top
files and every path, and exits 1 above `hune/residue-baseline.json`.

Registry names at launch are checked by `hune/installer/registry-names.ps1`
(QA `registry-names`, green since RC4).

Baseline raised from 3252 to 3267 text names on 2026-12-08 (X1, split view grips, `hune/chrome/theme/misc.css`): 7 more rules repeat the selectors `[data-floorp-split]` and the grip class of Floorp's split view (15 names), because the grips must be placed by Floorp's own split view DOM. Same reason as the 3243 to 3252 raise: stylesheet selectors the user never reads, renaming would need a change in Floorp's split view code that Hune does not own.

Baseline raised from 3336 to 3337 text names on 2026-12-16 (Arc and Zen import, #80 and #171, Windows CI run 49926008319): `hune/chrome/modules/HuneFirstRun.sys.mjs` names the tab attribute `floorpWorkspaceId` that Floorp's workspaces read to know a tab's space, so that imported tabs open in their space. It is a DOM attribute the user never sees (memory.js and hune-media already read it); renaming it would need a change in Floorp's workspaces code that Hune does not own.

Baseline raised on 2026-12-09 (Floorp v12.21.5, runtime daily-1220, Firefox 162.0; Windows CI run 48299229227) from 2733 to 4843 binary names and from 3267 to 3336 text names; file names unchanged (17). Measured file by file against the RC10 package (daily-1188); nothing new is visible:

- Binaries, +2110: build paths of the runtime build (`/home/runner/work/Floorp-Runtime/...` in panic and assert strings): `xul.dll` +1157 (2058 to 3215), `crashreporter.exe` +914, `crashhelper.exe` +26, `mozwer.dll` +10; daily-1188's crash reporter files had none. Plus one internal command line argument in `crashreporter.exe` (`floorp--backgroundtask...`) and the product and vendor names in `crashhelper.exe`'s crash annotations (`Floorp`, `Ablaze`): crash reports stay on the device, no server is set. Compiled in; only a Gecko build changes them.
- Text, +69, all from Floorp's new runtime patches (`tools/patches`): `ContextualIdentityService.sys.mjs` +27 (private container identity: `_floorpPrivateContainers`, `floorpRemovalOperations`...), `CustomIconManager.sys.mjs` +17 (`floorpOwnedIcons`, `LEGACY_FLOORP_ICON_RESOURCE_*`; the icon picker stays off), `session.schema.json` +10 (the session attributes `floorpWorkspaceId`, `floorpSSB`... and their `$comment` lines), `Tabbrowser.sys.mjs` +2, `containers.mjs` +1 (`isFloorpRemovalCurrent`), `UpdateService.sys.mjs` +1 (a `noraneko debug` console line), `browserIcon.ftl` +1 (one more label of the hidden picker), Floorp's UI bundles +10 (code names). Identifiers, comments and session keys: renaming them means patching Floorp's runtime patches at every merge, and the session keys must stay so saved sessions restore.

Baseline raised on 2026-12-16 (runtime daily-1237, Firefox 162.0.1, #173) from 17 to 18 file names and from 3336 to 3376 text names; binaries not raised (4822 locally, under 4843). Measured file by file on two local Windows packages of the same tree, one on daily-1220, one on daily-1237. Everything new is in Firefox's updater, which Hune turns off (`DisableAppUpdate` policy, `updater.exe` not packaged): Floorp-Runtime added its channel version ordering to it. File names +1: `modules/FloorpUpdateVersion.sys.mjs` (version comparison only, no request). Text +40: that file +8, `modules/UpdateService.sys.mjs` +29 (`classifyFloorpUpdate`, `FLOORP_UPDATE_PRODUCT`...), `chrome/toolkit/content/mozapps/update/updateElevation.js` +3; the other changes are build paths in the binaries (`hune.exe`, `nss3.dll`, `freebl3.dll`, `libGLESv2.dll`, `plugin-container.exe` +2 each, `xul.dll` -32). Nothing visible; compiled into the runtime's omni.ja, renaming it would mean patching Floorp's updater code.

Baseline raised from 3415 to 3448 text names on 2026-12-25 (the command palette in Hindi, #424, CI run 51695135844): `i18n/hi-IN/browser-chrome.json` is new and names Floorp's own commands by their ids (`floorp-toggle-zen-mode`, `floorp-split-view-*`...), 32 keys under `mouseGesture` and the palette category `floorp`, as every other language's file already does. Ids the user never reads; Floorp's command registry looks them up by these names.

Baseline raised on 2026-12-22 (Floorp v12.21.6, runtime daily-1240, Firefox 162.0.1 with PGO, #173) from 4843 to 4844 binary names and from 3377 to 3415 text names; file names unchanged (18). Measured file by file (`residue.ts --json`) against the installed Hune 1.0.3 (daily-1237, 4821 / 18 / 3376). Binaries, +23: build paths of the PGO runtime, `xul.dll` +32 (3183 to 3215, the same count as daily-1220), `hune.exe` -1, `nss3.dll`, `freebl3.dll`, `libGLESv2.dll`, `plugin-container.exe` -2 each. Text, +39: Floorp's workspace icon picker in the modal page (`pages-modal-child` bundle, 1 to 36: the internal `chrome://noraneko-modal-child/` URLs of its icons and the icon id scheme `floorp-icon:v1:`), and `startup/about-preferences.js` +4 (the internal names `applyFloorpStartWarningTexts` and `floorpStartObserver` in Floorp's new unload cleanup). Nothing visible: code, URLs and ids the user never reads; renaming them means patching Floorp's pages at every merge.

Baseline raised from 3448 to 3465 text names on 2026-12-25 (#434): the inherited texts are now translated or present in every language, so the Hindi and About files hold more of Floorp's own key ids (`floorp-os-sidebar`, `floorpHubWarning`, `floorpStartWarning`, `addToFloorp`) and the Hindi credit line names Floorp like the other languages. The locale files are bundled more than once, hence about twice the keys added (measured by CI run 51709783825). Ids the user never reads, and the credits.

macOS baseline (2026-12-31): 21 file names and 12447 text names, 0 binaries (only `.exe` and `.dll` count there, so Mach-O files are text). The whole `Hune.app` is counted, measured on the package of CI run 53026123190 with the macOS rewrite replayed on it. What a user can see is checked apart and strictly (`macVisibleResidue`, `MAC_EXCEPTIONS`).
