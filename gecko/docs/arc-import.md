# Arc import (issue #80)

Investigation notes from inspecting the Windows Arc installation (read-only) and Hune's packaged runtime (`omni.ja`). No real profile data (URLs, titles, names, cookies, or passwords) appears in this document.

## 1. Windows installation and profile layout

Inspected on Windows (`TheBrowserCompany.Arc`, Microsoft Store / MSIX version `1.136.0.599`).

- **Package folder:** `%LOCALAPPDATA%\Packages\TheBrowserCompany.Arc_<hash>\`
  - Must be matched by the prefix `TheBrowserCompany.Arc_`, never by a hard-coded hash.
- **Non-packaged path:** `%LOCALAPPDATA%\Arc\User Data` does not exist on this machine.
- **Arc data root:** `<package>\LocalCache\Local\Arc\`
  - `User Data\` — Chromium profile root:
    - `Local State` (has `profile.info_cache`, e.g. `Default`)
    - `Default\` — contains `History`, `Favicons`, `Login Data`, `Login Data For Account`, `Preferences`, `Secure Preferences`, `Top Sites`, `Web Data`, `Extensions\`, etc. (Note: `Bookmarks` is not present in this fresh profile.)
  - `StorableArchive.json` (present)
  - `SidebarItemsFaviconCache\`, `ArchiveItemsFaviconCache\`, `ArchiveSnapshotCache\`, `BoostsImageCache\`, `RemoteAssetDirectory\`
  - **`StorableSidebar.json` — NOT PRESENT on disk** in `<package>\LocalCache\Local\Arc\` (nor anywhere else under `%LOCALAPPDATA%\Packages\TheBrowserCompany.Arc_*`, `%LOCALAPPDATA%`, or `%APPDATA%`). This installation has only been launched to the initial state (`company.thebrowser.arc.plist` records `hasLaunchedBefore`, without signed-in spaces).
  - Inspecting `Arc.dll` in the installed package confirms that Arc on Windows 1.136.0 uses the filename `StorableSidebar.json` (alongside `StorableArchive.json`).

## 2. What Hune's packaged runtime already provides

Inspecting `omni.ja` in the packaged Hune runtime (`MigrationUtils.sys.mjs`, `ChromeMigrationUtils.sys.mjs`, `ChromeProfileMigrator.sys.mjs`, `ArcMigrationUtils.sys.mjs`) shows Firefox's built-in migrator already knows `"arc"`:

- **`ChromeMigrationUtils.sys.mjs` paths:**
  - Windows: `["LocalAppData", "Packages", { prefix: "TheBrowserCompany.Arc_" }, "LocalCache", "Local", "Arc", "User Data"]`
  - macOS: `["ULibDir", "Application Support", "Arc", "User Data"]`
- **`ArcProfileMigrator` (`ChromeProfileMigrator.sys.mjs`):**
  - `key`: `"arc"`, platforms `["macosx", "win"]`.
  - Sidebar file path: `PathUtils.join(PathUtils.parent(userDataPath), "StorableSidebar.json")`.
  - Note: Firefox's `ArcProfileMigrator.getResources()` filters out standard Chromium `BOOKMARKS` and replaces it with `_getSidebarResource()`, which converts `StorableSidebar.json` spaces and favorites into bookmark folders under the toolbar (and returns `null` if `StorableSidebar.json` is missing).
  - Currently `gecko/hune/chrome/pages/import.js` skips `"arc"` because `"arc"` is not in `CHROMIUM_NAMES` (and not in `CHROMIUM_DATA` / `CHROMIUM_EXT_DATA`).

## 3. Sidebar format (`StorableSidebar.json`)

### Observed in `ArcMigrationUtils.sys.mjs` (runtime)

- Top-level: `sidebar.containers` is an array of alternating `[kind, container]` pairs (Swift `Dictionary` serialized as flat `[k0, v0, k1, v1, ...]`).
- Containers where `kind?.global` is truthy hold:
  - `items`: alternating `[id, item]` pairs:
    - `id` (string), `parentID` (string | null), optional `childrenIds` (string[]), optional `title` (string)
    - `data`:
      - `tab`: `{ savedURL, savedTitle }`
      - `list`: folder container whose children come from `childrenIds` (or `parentID === item.id`)
      - `splitView`: split view wrapper whose children are flattened
  - `topAppsContainerIDs`: alternating `[profileMarker, containerId]` pairs for Favorites (profile basename at `marker?.custom?._0?.directoryBasename ?? "Default"`).
  - `spaces`: alternating `[spaceId, space]` pairs:
    - `id`, `title`, `profile` (`custom._0.directoryBasename ?? "Default"`)
    - `containerIDs`: alternating pairs such as `["pinned", pinnedContainerId, "unpinned", unpinnedContainerId]`

### Unverified on a real file (gap)

Because `StorableSidebar.json` does not exist on disk in this machine's Arc installation, the exact JSON encoding of space **icons** and **colours** inside `space.customInfo` could not be inspected from a real file:

- `Arc.dll` contains Swift `CodingKeys` strings:
  - Space model: `id`, `title`, `customInfo`, `profile`, `newContainerIDs`, `containerIDs`
  - Space customInfo: `iconType`, `windowTheme`, `windowThemeHash`, `pinned`, `unpinned`, `legacyContainerIDs`
  - Icon variants: `emoji`, `emoji_v2`, `icon`, `symbol`
  - Theme/colour keys: `primaryColorPalette`, `semanticColorPalette`, `blendedSingleColor`, `blendedGradient`, `baseColors`, `overlayColors`, `basicColor`, `color`
- However, without a real `StorableSidebar.json` file on disk, the exact nesting and value types (e.g. RGBA floats vs hex, Swift enum wrapping with `_0`) for `iconType` and `windowTheme` are not yet verified against actual output.

## 4. What Hune does with it

- Arc is a Chromium source in `import.js` (`CHROMIUM_NAMES`, `CHROMIUM_DATA`); on Windows its `User Data` folder is found by `arcUserDataCandidates` (`HuneImportCore.mjs`), matching the `TheBrowserCompany.Arc_` prefix; on macOS it is `~/Library/Application Support/Arc/User Data` (the path Firefox's own migrator uses). The sidebar file is `StorableSidebar.json` next to `User Data` (`arcSidebarBeside`) on both. Arc is listed only when Firefox's migrator finds its profile (`Local State` readable in `User Data`), as for the other Chromium browsers.
- Bookmarks, history and the password CSV step come through Firefox's own Arc migrator and the existing Chromium code. For Arc, the migrator's bookmarks are the sidebar itself (its spaces and Favorites as bookmark folders), so the "Bookmarks" and "Spaces and pinned tabs" rows exclude each other in the interface, and with the spaces ticked the bookmarks step is skipped: the same tabs would otherwise come in twice.
- The kind "Spaces and pinned tabs" is offered only when `StorableSidebar.json` sits next to `User Data`. `parseArcSidebar` reads it (bounded to `ARC_SIDEBAR_MAX_BYTES`, never throws, skips unknown item kinds, tabs without an http(s) address and cyclic or broken links); `mapArcSidebar` maps it:
  - each Arc profile's own spaces and Favorites (the sidebar's `profile` field, as Firefox's `ArcProfileMigrator` does: `custom._0.directoryBasename`; `custom.directoryBasename` and a flat `directoryBasename` are read too, in case Swift encodes the enum without its `_0` wrapper; a plain string such as `"default"` or anything else is "Default", never a guessed profile);
  - space (name, colour) to a Hune space (name, free colour);
  - Favorites to pinned tabs of the first space;
  - pinned tabs to pinned tabs of the matching space, opened asleep.
- Imported spaces are added to the ones Hune already has (missing names only, up to six, never renaming the first space); in the first-launch tour they come first and the tour's spaces follow without repeats.
- A second import brings only the tabs not already brought (`hune.import.arcTabs`, `unseenArcTabs`); a tab is marked brought only once it was really opened, and spaces already named the same are not made twice. What is kept is the first 128 bits of the SHA-256 of a per-profile random salt (`hune.import.arcSalt`, made at the first Arc import, never logged) and the tab's key (`arcKeyDigest`), at most 2,000 of them: no address, folder or space name of the sites the user had open in Arc sits in `prefs.js` in clear text, and a table of digests worked out in advance does not match. Someone who holds the whole profile (salt included) can still test an address they guess. The Arc import was not released before the salt, so no unsalted digest needs migrating. When the sidebar holds no space for the profile, the spaces row is not offered and the bookmarks row stays ticked; if a run still finds none, the bookmarks the migrator finds come in instead, and with none the row says "Nothing to import" (`arcSpacesOutcome`). Tabs whose space is not made after 10 s open in the current space, in a folder of its name.

## 5. Open points (to check on a real install with signed-in spaces)

- The file was not on this machine, so the encoding of space colours (`customInfo`) and icons is unverified. `arcSpaceColor` takes the first `{red, green, blue}` (0 to 1) or `#rrggbb` it finds and otherwise leaves the colour to Hune; Arc's icons (emoji or symbol) are not mapped.
- Folders: the tabs of an Arc folder open in their space as a collapsed tab group (a Hune folder) named after the folder. One level only (decision on #169: folders do not nest): the tabs of a folder inside a folder go into its top-level folder (`topFolder`). Pinned tabs cannot be grouped, so only tabs inside folders leave the pinned row. Not verified in a live window.
- The whole flow has no permanent scenario in `autotest-import.ts` yet. It was run once (2026-12-15) in a packaged Windows build on a hand-made sidebar in a sandbox profile: two spaces already made, two Arc spaces, Favorites, a folder and a tab with an `ftp:` address. The spaces were added without renaming the first one and with its look untouched, the tabs opened in their spaces (pinned, the folder as a collapsed group), the `ftp:` tab was left out, only digests were kept, and a second import brought nothing. Not run on a real Arc install with signed-in spaces.

## 6. Layouts seen in community exporters (no account needed)

`ivnvxd/arc-export` and `iamfitsum/arc-export-windows` read the same file and differ from the runtime's migrator: spaces carry `newContainerIDs` (`[{ "pinned": ... }, id, { "unpinned": ... }, id]`), items can be plain objects with an `id` and a `parentID`, a folder is any titled item that is not a tab, and the container is the one holding `spaces` and the most `items`. `parseArcSidebar` accepts both layouts. Neither exporter reads colours, icons or Favorites, so those stay unverified.

## 7. The other browsers (#171)

What each browser keeps and what Hune brings, as of 2026-12-22. "Tested" means a unit test on a hand-made fixture and, where named, a Windows QA check on a hand-made profile; nothing here was read from a real profile.

| Browser | Where (Windows) | Hune brings | Tests |
| --- | --- | --- | --- |
| Arc | `StorableSidebar.json` beside `User Data` | spaces, Favorites (pinned, first space), pinned tabs, folders (one level), bookmarks and history through Firefox's Arc migrator | unit tests on fixtures built from Firefox's migrator and two exporters; **no real file seen** |
| Zen | `zen-sessions.jsonlz4` (`spaces`, `folders`, `groups`, `tabs` with `zenWorkspace`, `zenEssential`, `groupId`), read from Zen's source (`ZenSessionManager.sys.mjs`, `ZenFolders.mjs`); a Zen older than that file keeps its spaces in `places.sqlite` (`zen_workspaces`: `uuid`, `name`, `position`, read in `created_at` order, as Zen's own migration does) and its tabs' `zenWorkspace` in `sessionstore` | spaces (Zen's order, six at most; a seventh space's tabs go into a folder of that name in the first space), essentials and pinned tabs pinned, folders one level and collapsed, split views as plain tabs; bookmarks, history, sign-ins (see below) | unit tests; QA `import-zen-spaces`, `import-signins` |
| Firefox, LibreWolf, Waterfox | `sessionstore` files (`windows[].groups`, tabs' `groupId`) | open tabs, pinned tabs, named tab groups as collapsed folders; bookmarks with their folders (Places nests them), history, sign-ins (see below) | unit tests; QA `import-signins` |
| Vivaldi, besides the next row | `Preferences`: `vivaldi.workspaces.list` (`id`, `name`); in the session file, Vivaldi's own data on a tab (command 21, JSON: `workspaceId`, `group` and `fixedGroupTitle` for its stack, `panelId` for a web panel) and on a window (command 22: `groupTitles`, where the stacks' names were before). Chromium's commands from 21 on are two higher there. Read from the source Vivaldi publishes (BSD, `components/sessions/vivaldi_session_service_commands.cc`, `browser/sessions/vivaldi_session_utils.cc`); the names of the workspaces are not in it: `name` comes from what users report of their own file | workspaces as spaces (Vivaldi's order; Hune holds six, its own counted: a workspace with no place becomes a folder of its name in the space on screen), pinned tabs, stacks with a name as collapsed folders, a tab in no workspace in the current space; no web panel, no icon of a workspace | unit tests on hand-made files; QA `import-vivaldi-spaces`; **no real file seen** |
| Chrome, Edge, Brave, Vivaldi, Opera | `Bookmarks`, `History` (Firefox's Chromium migrator); Opera and Opera GX: `roots.custom_root` of `Bookmarks` (`operaBookmarks`: the migrator reads only `bookmark_bar`, `other` and `synced`); `Sessions/Session_<time>` (SNSS version 3, read by `HuneImportCore.mjs`: `newestSessionFiles`, `readSnss`, `snssTabs`, `chromiumSessionTabs`) | bookmarks with their folders (bar and other bookmarks; Opera's all bookmarks, unsorted and speed dial, not its trash or pinboards), history; passwords through a CSV export; sign-ins on Windows (see below); open tabs of the normal windows still open, in order, pinned tabs pinned, named tab groups as collapsed folders | unit tests (`import_test.ts`, hand-made SNSS files, `snss_fixture.ts`); QA `import-chromium-tabs`, `import-opera-bookmarks`, `import-signins` (Chrome) |

Sign-ins of a Firefox-family profile (#174), with the "Cookies" row, measured on 2026-12-23 by QA `import-signins` (a first Hune stands in for Zen: same engine, same profile files). Before, only the unexpired cookies of the default container came in. Now:

| Kept by the source | Comes in |
| --- | --- |
| cookies of the default container (`cookies.sqlite`) | yes, as before |
| cookies of a container (a Zen space's own, `^userContextId=N`) | yes, into the default container, where Hune opens imported tabs and spaces |
| the same site in the default container and a container | the default container's only: one container per site (`chooseJars`), the default first, else the one used last, so two accounts are never mixed. A default container with nothing but cookies a page can read (a visit without an account) gives way to one with an HttpOnly cookie. The other container comes in whole as well, into a space with its own cookies (#332): the Zen space that uses it when Zen's spaces are imported too, else a new space with the container's name. A space that exists never changes cookies; with no room for one more space (six) the second account stays behind |
| session cookies (no expiry, kept by `sessionstore` and `recovery.jsonlz4` `cookies`) | yes, as session cookies; Hune's own session keeps them |
| partitioned cookies (an embedded site, `^partitionKey=`) | yes, in the same partition |
| storage access granted to an embedded site, cookie exceptions (`permissions.sqlite`: `3rdPartyStorage^`, `3rdPartyFrameStorage^`, `cookie`) | yes; other site permissions (camera, notifications...) do not |
| local storage (`storage/default/<origin>/ls/data.sqlite`, Snappy-compressed values included) | yes, written from an empty document of the origin in a windowless browser (nothing is loaded from the site); an embed's partitioned storage does not |
| when the user last clicked on a site (`bounce-tracking-protection.sqlite`, entry type 1) | yes, for the sites whose sign-in comes in, with the source's own time (it lapses after 45 days, as there). Without it, a sign-in provider that a site crosses by a redirect, before any click on it in Hune, counts as a tracker and loses its cookies about an hour later (QA `import-providers`); a site never clicked brings nothing |
| IndexedDB, Cache API, service workers | no: reading them means decoding Gecko's structured-clone records and their side files, and copying the files into a running profile would bypass its storage manager. A site that keeps its sign-in there asks to sign in again |

The same code reads every Firefox-family source: QA `import-signins` imports the same profile from each place the importer looks on Windows (Zen `%APPDATA%\zen`, Firefox `%APPDATA%\Mozilla\Firefox`, which also holds the Beta, Developer Edition and Nightly profiles, the Microsoft Store Firefox under `%LOCALAPPDATA%\Packages\Mozilla.Firefox_*`, LibreWolf `%APPDATA%\librewolf` with an absolute `Path=` in `profiles.ini`, Waterfox `%APPDATA%\Waterfox`), and every case above comes in from each. Floorp is not a source the importer offers (its folder, `%APPDATA%\Floorp`, is not in the list).

What Hune already has is newer and stays: a cookie it holds, the local storage of an origin that has any, a permission already decided. The same check signs in again in Hune, imports a second time, and finds the newer values (the row then counts the cookies added, 0).

Chromium browsers (Chrome, Edge, Brave, Vivaldi, Opera, Opera GX, Chromium, Arc), Windows only:

| Kept by the source | Comes in |
| --- | --- |
| cookies encrypted "v10" (AES-GCM with the key in `Local State`, protected by Windows for the user: DPAPI, the key Firefox's own migrator opens for Chromium passwords), persistent and session, database version 24 (value after a SHA-256 of its host) included | yes |
| cookies with no encryption (`value` column) | yes |
| cookies encrypted "v20", app-bound (Chrome 127 and later): only the browser's own elevated service can open the key | no, never tried; the row says how many stay locked, and the note says to sign in again on those sites |
| partitioned cookies (`top_frame_site_key`) | no |
| local storage (`Local Storage/leveldb`) | yes (#333): not encrypted; read in memory by a small LevelDB reader (`HuneLevelDB.mjs`), the latest value of each key, written from an empty document of the origin as above. An embed's own storage (`https://embed/^0https://top`) does not come. A site that also needs a locked cookie still asks to sign in |
| when the user last clicked or typed on a site, or signed in with a passkey (`DIPS`, table `bounces`: Chromium's own bounce tracking protection, `content/browser/btm/btm_database.cc`; same meaning, per site, and same 45 days as Gecko's) | yes, for the sites whose cookies or local storage come in (not a site of which neither comes, for example only locked cookies), with the source's own time, as from a Firefox-family profile above (QA `import-providers`). Checked on throwaway headless profiles of Chrome and Edge 159: a site clicked is there a few seconds later, browser open or closed, a site only visited is not. A file from before Chromium 134 brings nothing: its first dates came from a score of the site, not from a click. Brave, Vivaldi, Opera and Arc build on the same code; not checked on them |
| Chrome Beta, Dev, Canary, Edge Beta, 360 | no: the importer does not know their profile folders (their bookmarks and history still come through Firefox's migrators) |
| macOS and Linux | no: the key is in the Keychain or the desktop's secret store |

QA `import-signins` makes a Chrome profile by hand in the browser that imports it (a random test key protected with DPAPI, a v10 persistent and a v10 session cookie, a plain one, a v20 one): the three come in, the v20 one does not, and the row reads "3, 1 locked by the browser". Its LevelDB store is written by hand too (`leveldb-fixture.ts`); the reader was also checked on stores made by Chrome and Edge themselves, on throwaway headless profiles. Which real browsers use v20 for cookies (Chrome since 127; Edge, Brave, Vivaldi, Opera unknown) is not verified here.

How the session file is read, from Chromium's public source (`components/sessions/core`: `command_storage_backend.cc`, `session_command.cc`, `session_service_commands.cc`, `base_session_service_commands.cc`, `serialized_navigation_entry.cc`; `base/pickle.cc`, `base/token.cc`): a header (`SNSS`, version), then commands, each a 16-bit size (counting the id byte), an id and its payload, a `base::Pickle` or a plain struct. The newest `Session_` file holding the initial state marker (command 255) is replayed, as Chromium does; a file without it is passed over, a file cut short keeps the commands read before the cut; a newest file that cannot be copied or is too large (over 16 MB or 200,000 commands read) stops the read rather than falling back to an older one, which would bring back tabs closed since. Read: tab window (0), tab index (2), navigation (6: tab id, index, URL, title), history cut (5 from the back, 11 from the front past 50 entries, 24 in the middle: later entries and the current one move down, as Chromium's `ProcessTabNavigationPathPrunedCommand` does), selected navigation (7), window type (9, only normal windows), pinned (12), tab and window closed (16, 17), tab group (25) and its title (27). `Tabs_` (recently closed) and `Apps_` (app windows) files are never read. The files are copied into a temporary folder removed after; no address or title is logged. Chromium reads two versions (`ReadHeader` in `command_storage_backend.cc`): 3 in clear and 5, each command encrypted with the system's keys (OSCrypt, in `Sessions_Encrypted/`); 1 and 2 are no longer supported and 4 was never used in production, so Chromium refuses them. Hune reads 3; with 5 the open tabs row says the browser encrypts them; 1, 2 and 4 are unreadable. Group colours and saved groups are not kept; a group without a name gives plain tabs, as for Firefox. Arc's own session files are not read: its tabs are its sidebar.

Not brought (yet), and said in the note shown when the browser is picked: Edge workspaces and collections, Opera workspaces, Firefox and Zen containers (their tabs open as ordinary tabs; their sign-ins come in, above, and one with a second account of a site becomes a space), Chromium group colours and saved groups. Not checked on a real install: whether Chrome, Edge, Brave, Vivaldi and Opera write their sessions in version 3 or encrypt them, and how Edge workspaces appear in the file.

Which browsers are offered first (`rankSources`): the system's default browser (the https handler in `HKCU...UrlAssociationshttpsUserChoice` or `UserChoiceLatest`, `browserKeyOfProgId`), then the most recently used, by the dates of the files browsing changes (`places.sqlite`, session files, Chromium's `History`, `Bookmarks`, `Cookies`, `Preferences`, Arc's sidebar), never their content. A browser not used for `RECENT_USE_DAYS` (90) waits behind "Show all browsers", unless it is the default; when none is recent, all are shown. The first one is chosen.

After an import, Places recomputes frecency at once (`refreshFrecency`, #127): it otherwise does it 50 pages every one or two minutes, and the address bar would not autofill the sites the user typed most (origin frecency counts typed visits only) for a long while. QA `import-autofill`.
