# Hune on macOS — tester checklist

Thanks for trying Hune on your Mac. This is an early, **unsigned** build: it
is not polished yet, and reports are what make the next build better.

## Installing an unsigned build

1. Download `Hune-<version>-macos-universal.zip` from the latest run of the
   **Hune Gecko: macOS package** workflow (Actions tab, artifacts:
   `hune-macos`). Unzip it, drag `Hune.app` to Applications.
2. If macOS says "Hune cannot be opened because the developer cannot be
   verified" (normal: the build is ad-hoc signed, not notarised):
   - macOS 15 Sequoia and later: first try to open `Hune.app`, then go to
     **System Settings > Privacy & Security**, scroll down to **Security**
     and click **Open Anyway**, confirm and enter your Mac password (once
     per app). Right-click > Open no longer bypasses Gatekeeper there.
   - Or in Terminal: `xattr -dr com.apple.quarantine /Applications/Hune.app`
     (removes the quarantine flag so Gatekeeper does not check at launch).
3. The first launch shows the welcome tour. Import from your browser on the
   Import step if you want your bookmarks and history.

## What to try (5–10 minutes)

- [ ] Launch, then quit (Cmd+Q) and launch again: does the window come back
      with the same sidebar mode, spaces and folders?
- [ ] Sidebar: open, close (Ctrl/Cmd+B), compact mode, icons only, resize it.
- [ ] Spaces: create a new space, switch, rename, give it a colour; do tabs
      stay in their space?
- [ ] Tabs and folders: open 10 tabs, fold one, close a tab with the x and
      with Cmd+W, reopen with Cmd+Shift+T.
- [ ] Pinned tabs: pin a site, quit and reopen.
- [ ] Full screen: a video on YouTube, then Cmd+T and Cmd+L.
- [ ] Address bar: search, a typed address, bookmarks, history.
- [ ] Settings: open Hune's settings, change theme (day/night), language.
- [ ] Menu bar: the Hune menu, Cmd+C/V/X/A/Z in a text field.
- [ ] Import from Firefox, Chrome or Arc if you use one.
- [ ] Default browser: does macOS offer Hune in System Settings > Desktop &
      Dock?

## What to report

Open an issue with the **Task** template, or send Thomas a short note, with:

- the Hune version and macOS version (in `Hune.app/Contents/Resources/HUNE-BUILD.txt`,
  or from Settings > About), and your Mac model and chip (Apple silicon or
  Intel);
- what you did, what you expected, what happened;
- a screenshot if it is visible (avoid screenshots that show personal data:
  emails, names, accounts, addresses — crop or describe instead);
- any message from the page, if you can open the Browser Console with
  Cmd+Option+Shift+J, and the steps to reproduce.

Never attach your profile folder, `cookies.sqlite`, `logins.json`, passwords
or exported CSV files.
