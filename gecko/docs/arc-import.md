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
