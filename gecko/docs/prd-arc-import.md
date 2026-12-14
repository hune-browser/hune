# PRD: import from Arc (issue #80)

Source: Thomas, 2026-12-14. Arc stops at the end of December 2026 and no new account can be created, so people who use it will look for a browser now. Hune's LinkedIn post drew several Arc and Zen users. Goal: one pull request after which an Arc user on Windows can import their browser into Hune from the welcome tour or from Settings.

You work on your own branch from `main` (`arc-import`), in a clone of the repository, and open one pull request. Read `AGENTS.md` and `CONTRIBUTING.md` first.

## Rules (they are not negotiable)

- Gecko is never compiled. Checks to pass before any push, from `gecko/`: `deno run -A hune/check.ts` and `deno task test:host`.
- Never commit anything read from a real profile, not even as a test fixture: no URLs, titles, cookies, passwords or file copies from Thomas's Arc. Build the test fixtures by hand, with invented data of the same shape.
- Passwords, cookies and tokens stay on the device: never log them, wipe them from memory after use, delete temporary copies.
- The interface never shows "Firefox" or "Floorp" (`deno run -A hune/strings.ts --check`). New texts go through the same string process as the existing import texts, in the 12 languages Hune has (see how `hune/strings.ts` and `gecko/i18n` handle the import step).
- Day and night, RTL and a narrow window: every new screen element is checked in both themes (`gecko/docs/design-rules.md`).
- Code, comments and commits in English. No comment that only repeats the code.
- Read the code map note of each file before changing it (`deno task map`, then `.mission/map/files/<note>.md`).

## What exists

Hune imports through Firefox's migration framework and its own page code:

- `gecko/hune/chrome/pages/import.js`: the list of sources. Chromium browsers are described by `CHROMIUM_DATA` and `CHROMIUM_EXT_DATA` (the folder of their profiles under LocalAppData on Windows, Application Support on macOS, `~/.config` on Linux) and named in `CHROMIUM_NAMES`. Kinds: bookmarks, history, open tabs, cookies, passwords (through a CSV), form data.
- `gecko/hune/chrome/modules/HuneImportCore.mjs`: the pure logic (history window, bookmark tree, extensions and their addons.mozilla.org equivalents, icon fetch limits).
- `gecko/hune/chrome/pages/welcome.js`: the tour's import step and the spaces step.
- Tests: `gecko/hune/import_test.ts` (unit), `gecko/hune/autotest-import.ts` (QA `import-progress`).
- Spaces and folders live in `gecko/browser-features/chrome/common/hune-spaces` and `hune-tabs`; read how a Zen import creates spaces and pinned tabs before writing the Arc mapping.

## What to build

### 1. Arc as a Chromium source (bookmarks, history, passwords by CSV, extensions)

Arc is Chromium based, so most of a profile is read by the existing Chromium code. Add Arc to `CHROMIUM_NAMES`, `CHROMIUM_DATA` and `CHROMIUM_EXT_DATA`.

Where Arc keeps its data on Windows is not certain; find it on the machine where Arc is installed (Thomas installed it for this work; it is read-only for you, never modify it). Expected: Arc for Windows is a packaged app, so the profile should be under `%LOCALAPPDATA%\Packages\TheBrowserCompany.Arc_<hash>\LocalCache\Local\Arc\User Data`. The hash part of the folder name must not be hard-coded: list `Packages` and match the prefix `TheBrowserCompany.Arc_`. Check also a non-packaged location (`%LOCALAPPDATA%\Arc\User Data`) in case some builds use it. Write what you find, with the exact layout, in `gecko/docs/arc-import.md` (no real data in it).

Cookies and saved passwords of recent Chromium are encrypted with a key bound to the app, which Hune cannot read from outside. Keep the existing behaviour: passwords come in through the CSV export that Arc offers, and say so in the step. Do not try to decrypt.

### 2. Arc's own data: spaces, pinned tabs, folders

Arc keeps its sidebar in a JSON file next to the profile data (named `StorableSidebar.json` on macOS; confirm the name and place on Windows). It holds, in a flat list of items linked by parent and children ids: the spaces (name, emoji or icon, colour), the pinned tabs of each space, folders (nested), and Favorites (the top row). Unpinned "Today" tabs are not worth keeping.

Map it to Hune:

| Arc | Hune |
|---|---|
| Space (name, icon, colour) | Space (name, icon, a gradient from the colour) |
| Pinned tab of a space | Pinned tab of the matching space |
| Folder of pinned tabs (nested) | Tab folder in the matching space, same nesting |
| Favorites | Pinned tabs of the first space |
| Unpinned tabs | Not imported (offer them as bookmarks in one "Arc" folder only if cheap) |

Parse defensively: an unknown field, an item type you do not know or a broken link must skip that item, never fail the import. The file can be large; read it once, bounded.

Out of scope: Arc's account and sync, Boosts, Easels, Notes, Little Arc, Max, macOS and Linux paths (leave the table entries for macOS you can state with confidence, none otherwise).

### 3. Interface

- Arc appears in the import step of the welcome tour and in Settings > Import, with its icon taken from `gecko/hune/chrome` assets (draw nothing of Arc's own logo: use a neutral generic mark unless the licence allows it; see "Original work only" in `AGENTS.md`; the search engines' marks in pickers are the only exception).
- A new kind "Spaces and pinned tabs", ticked by default for Arc, with the same progress rows as the other kinds.
- If Arc is not found: the same empty state as for other browsers, with a line that explains where Hune looked.
- If Arc is found but a data type fails: the other types still import, the failed one shows a short reason.

### 4. Tests

- Unit tests in `import_test.ts` for the sidebar parser and the mapping, with hand-built JSON (several spaces, nested folders, a tab with no URL, a cycle in parent ids, an unknown item type).
- A QA scenario in `autotest-import.ts` for the whole flow with a hand-built Arc profile folder.
- Update the code map note if the files' roles change.

## Acceptance

1. With a real Arc install on Windows, Hune's import page lists Arc and imports bookmarks, history and extensions' offer; the password step explains the CSV.
2. The spaces and pinned tabs of that Arc appear as Hune spaces, folders and pinned tabs, with their names and colours; nothing duplicated if the import runs twice.
3. `deno run -A hune/check.ts` and `deno task test:host` pass; the new tests fail without the change.
4. No real data in the repository (search the diff for any URL or title from the real profile).
5. `gecko/docs/arc-import.md` documents where Arc's data is, the format of the sidebar file and the mapping, for the next person.

## Pull request

- Title: `import: Arc (spaces, pinned tabs, folders, bookmarks, history) (#80)`. Body: the PR template, `Part of #80` or `Fixes #80`.
- Labels `feature`, `import`, `area:import`, `p1`; milestone `v1.0.x`. The AI review runs by itself; a maintainer approves the workflows and merges.
- Screenshots of the import step and of the imported spaces in day and night, with every personal detail blurred or invented.
- If anything blocks you (Arc's files hold something unexpected, a Gecko API is missing), stop, write it in the PR description and in `gecko/docs/arc-import.md`, and ask. Never work around by compiling Gecko.
