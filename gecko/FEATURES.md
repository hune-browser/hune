# What Hune adds to Floorp

A feature overview of Hune on Gecko, by area. The day-by-day history is in
`JOURNAL.md`, milestones in `PROGRESS.md`, open items in `HANDOFF.md` and
the Windows checklist in `TESTER.md`. Everything below was checked on the
Linux package; Windows checks are pending (TESTER.md).

## Identity and privacy

- Hune's name, icons, logo and pictures everywhere; no visible "Floorp"
  or "Firefox" except in the credits (`hune/strings.ts --check`).
- Privacy at LibreWolf's level: strict tracking protection, no telemetry,
  no Google or Microsoft services, Floorp's own services off; an empty
  profile left idle talks to 7 hosts (Windows, 25 December 2026), then to the
  2 of the blocker's lists once the welcome tour is past that step; all are
  listed in `docs/connections.md`.
- Ads and trackers blocked by Hune itself, on by default, without an
  extension; off in Settings, or for one site from the shield. Ads in
  YouTube videos are taken out; YouTube makes such a video wait, 4 to 5 s
  in 15 loads of 26, 12 to 21 s in ten (`docs/blocker.md`).
- uBlock Origin offered in the welcome tour (ticked by default) and in
  settings; cookie banners hidden; "Forget this site"; DRM off until the
  user turns it on.
- Mozilla account, Sync, referrals, Firefox Suggest and Mozilla's
  recommendations hidden from All settings.
- Default browser reminder: one small card on the 3rd launch if Hune is not
  the default (Make default / Not now), never again after, off with
  `hune.defaultReminder.enabled` (`HuneDefaultReminder.sys.mjs`).
- Signed releases (Ed25519 manifests, `docs/releases.md`) instead of
  Firefox's updater; upstream tracking of Floorp and Firefox security
  releases (`hune/upstream.ts`).

## Window and theme

- Day (sand) and night (desert at dusk) themes, or follow the system;
  the switch cross-fades. Private windows are always night, tinted violet.
- The page is an inset card; vertical tabs on the left; a quiet top bar
  with one menu at the top right (Hune's settings menu: settings, theme,
  history, bookmarks, downloads, passwords, extensions, memory, import,
  zoom, find, reader view, translate, print, help, quit). Help keeps
  only help, troubleshooting and About Hune.
- Address field aligned with the page, address on the left, few icons:
  the shield (safety only: connection, tracking protection, the site's
  permissions with Remove buttons), and one button for the site's tools:
  link, screenshot, eyedropper, bookmark, extensions and permissions. A
  bookmarks bar under the field, as wide as it, can be turned off.
- Compact modes on Ctrl+B: everything hidden, top bar only or tab list
  only; they slide back on hover at the window's edge.
- Window controls in Hune's style; Hune's fonts (Red Hat Display,
  JetBrains Mono, Instrument Serif).
- Firefox's pages (All settings, add-ons, passwords, downloads, errors,
  hune://config) restyled in Hune's colours; reader view in Hune's
  colours and font.

## Tabs

- New Tab at the top; tabs grouped under "Today" and "Earlier".
- The selected tab takes the space's colour as its background.
- Sleeping tabs (memory given back): grey favicon and a small moon.
  Old sleeping tabs fold under "Earlier · n asleep" (click the heading,
  or the tab menu), except those in a folder.
- Tab folders that sleep when folded; Essentials (pinned tiles shared by
  every space); sound badge with a click to mute.
- Split view by dragging a tab onto the page (2 to 4 panes), fill and
  take-out buttons, split tabs held together in the list.
- Glance: Alt+click a link to open it in a card over the page; "Open in a
  tab" moves the live page (typed text, scroll and sign-in kept).
- Ctrl+Tab with previews; Ctrl+K command palette (F2).

## Spaces

- A switcher at the bottom of the tab list; scroll or click to change.
- Creating a space asks what it is for, a name, an icon (16 of Hune's
  own) and a colour (8); the window takes the colour, which glides on
  switch.
- Spaces share cookies and sign-ins; one can keep its own (its own
  container), a box to tick when it is made; its card says which. Under a sign-in
  field, and in the site panel, Hune offers the space where the site is
  already signed in ("Signed in from Work · Open there"; it keeps only
  the site and the space). A tab moved to a space with other cookies is
  reopened in them ("Reopen in Work").
- Space snapshots: save the tabs, open them later asleep.

## New tab and launcher

- New tab page: a dune picture (Hune's own, or the user's), clock, logo,
  a search field with the user's engine, frequent sites, recently closed,
  recent pages, Tasks, optional weather.
- Ctrl+T: a launcher over a blurred window (search, open tabs, history).

## Daily tools

- Real zoom at the pointer (Ctrl+Alt+wheel or "Zoom here").
- Copy the address from the field (optionally a clean link without
  trackers).
- Import from Firefox-family browsers (bookmarks, history, cookies,
  passwords, open tabs, including Firefox from the Microsoft Store) and
  from Chromium browsers (bookmarks, history, open and pinned tabs, tab
  groups, passwords through a CSV);
  in onboarding and settings. Copies are temporary and deleted.
- Passwords page, with an optional primary password that locks saved
  passwords after 15 minutes idle or on sleep.
- `hune://memory`: what each tab and extension costs in memory.
- Hune's history and bookmarks pages.
- Customisable context menus, short by default (no external browser,
  containers, select all or bookmark tab); access keys without
  duplicates.
- Mods: CSS files for the interface or for sites, managed in settings.

## Onboarding and settings

- `about:welcome`: 7 steps (theme, search engine, spaces, import...).
- `about:settings`: Hune's own settings with search; "All settings" stays
  available. Hune's words in 12 languages (10 machine-drafted, to
  review); Firefox's menus in the same 12, built in (Mozilla's language
  packs, nothing downloaded), in the system's language on first start.

## Motion

- Loading: a dusk arc in the tab and a gust of light under the address
  field.
- Downloads: the arrow drops in, a dusk ring fills, a check rises.
- Tabs slide in; the tab list slides in on a space switch; buttons give a
  little when pressed; Hune's "Saved" note. Nothing moves with reduced
  motion.

## Left out

Floorp features Hune does not use are not in the bundle (list in
`hune/TOUCHED.md`, `mod.ts`): web panel sidebar, web apps, status bar,
mouse gestures, QR code, share mode, zen mode, tab stacks, Floorp's tab
bar styles and others. Nothing of them runs at startup.

## Not done yet

See `HANDOFF.md`: Windows tests, import on real profiles, memory
measured, user scripts, Firefox's own words on the passwords page, the first signed
public release.
