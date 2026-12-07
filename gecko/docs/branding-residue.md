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
| `application.ini`, `platform.ini` | no Floorp text: `Vendor=Hune`, `Name=Hune`; `ID` is Firefox's (extension compatibility) | n/a | by design |
| user agent | `Firefox/161.0`: sites decide on it | visible to sites | compatibility, not branding |
| `brand.ftl` (all languages), `THIRD-PARTY-NOTICES.md`, `HUNE-BUILD.txt`, `about:license` | credits and licences | visible | wanted: MPL-2.0 attributions |
| `distribution/policies.json`, profile folders | no Floorp name | n/a | profile paths under `%APPDATA%\Hune` are not renamed |

Not renamed, ever: extension signing keys and the profile paths of existing
users.

## Method

```
unzip omni.ja browser/omni.ja into their own folders
deno run -A <scan> <folder> floorp,ablaze,noraneko     # narrow and UTF-16, per file
```

Registry names at launch are checked by `hune/installer/registry-names.ps1`
(QA `registry-names`, green since RC4).
