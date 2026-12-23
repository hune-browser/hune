<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-night.webp">
    <img src=".github/assets/banner-day.webp" alt="Hune: the wordmark behind a desert dune at dusk">
  </picture>
</p>

# Hune

Hune (/yn/, the top of the mast) is an open-source desktop browser built on
Gecko, the engine behind Firefox, with an interface of its own: vertical tabs,
spaces with their own colours, folders, a compact mode, day and night themes,
and tracking blocked by default. It aims to be light, private, and good enough
to be your main browser.

<p align="center"><a href="https://hunebrowser.app"><img src="docs/media/live-demo.webp" alt="The Hune window playing a loop: changing space, picking a colour, dragging a tab, finding an open page from the address bar, counting blocked trackers, tabs falling asleep, compact mode, then day turning to night" width="860"></a></p>

<p align="center"><sub>A recording of the interactive preview on <a href="https://hunebrowser.app">hunebrowser.app</a>. Sample sites and sample counts, not a measurement.</sub></p>

## Status

**Version 1.** The current release is Hune 1.0.4
([changelog](CHANGELOG.md)). Hune is ready for daily use and passes the project's checks on
Windows (more than 190 automated checks, run in a real window on CI).
Download the installer from the
[latest release](https://github.com/hune-browser/hune/releases/latest).

**The installer is not code-signed yet.** Windows SmartScreen will warn:
choose *More info*, then *Run anyway*. The SHA-256 of each file is in
`SHA256SUMS` on the release page, so you can check what you downloaded. A
code-signed installer is planned. Hune updates itself afterwards: a small card
tells you when a new version is ready, and only the changed files are
downloaded.

- Windows 10 and 11 (x86_64) is the main platform.
- Linux builds for development and is not supported. macOS is not set up.
- Known gaps are listed in [`gecko/HANDOFF.md`](gecko/HANDOFF.md).

## What it looks like

<p align="center"><img src="docs/media/tour.gif" alt="A new tab and an address typed in, a tab dragged onto another to make a folder that is named, folded and unfolded, then a switch to another space and back" width="860"></p>

**A day of tabs.** Tabs run down the side. Group them in a folder, fold it and its tabs sleep, switch space.

<p align="center"><img src="docs/media/spaces.gif" alt="The space menu opens the space card, five colours are picked in turn, then saved, and the sidebar and window frame take the colour" width="860"></p>

**Spaces and colour.** Each space has its own icon and colour; the sidebar and the window frame follow it.

<p align="center"><img src="docs/media/compact.gif" alt="The sidebar edge dragged in to fold the tab list to icons only and out again, then the sidebar hidden and shown again from the left edge of the window" width="860"></p>

**Compact modes.** Fold the tab list to icons, or hide everything and let the page take the window (Ctrl+B).

<p align="center"><img src="docs/media/panel.gif" alt="The shield in the address bar opens the site panel, and the tracking protection switch is turned off then on" width="860"></p>

**Site panel.** The shield shows the connection and what was blocked, and holds the switch for this site.

<p align="center"><img src="docs/media/theme.gif" alt="In Settings, Day or night is set to Night, then back to Day, and the whole window follows" width="860"></p>

**Day and night.** Light sand by day, a dark desert by night, or follow Windows.

<sub>These clips were recorded from the real browser on the project's Windows test run (<code>gecko/hune/qa-video.ts</code>). The pages inside them are test pages written for the run.</sub>

## Features

The full list is in [`gecko/FEATURES.md`](gecko/FEATURES.md).

- **Tabs.** Vertical tabs in a list with an inset page card. Folders that
  sleep when folded. Pinned Essentials shared by every space. Hidden tabs are
  throttled and inactive tabs sleep, giving their memory back.
- **Spaces.** One per part of your life, each with its own colour, tabs and,
  if you want, its own cookies and sign-ins.
- **Layouts.** Day, night, or follow Windows. Icons only, or compact mode on
  Ctrl+B with the list sliding back over the page. Split view (2 to 4 panes)
  and Glance, to peek at a link in a card.
- **Quick access.** A launcher (Ctrl+T), a command palette (Ctrl+K) and
  Ctrl+Tab with page previews. One button by the address holds the tools of a
  site: link, screenshot, bookmarks, extensions and permissions. Shortcuts are in
  [`gecko/docs/shortcuts.md`](gecko/docs/shortcuts.md).
- **Privacy.** Strict tracking protection, no telemetry, uBlock Origin offered
  on first start, a site panel (the shield) with a switch for tracking
  protection, "Forget this site". A primary password can lock saved passwords. `hune://memory` shows what each tab and
  extension costs.
- **Switching.** One-shot import of bookmarks, history, cookies, passwords and
  open tabs from Firefox-family browsers; from Arc and Zen (experimental) with
  their spaces, pinned tabs and folders; from Chromium browsers, bookmarks,
  history, open and pinned tabs and tab groups, and passwords through a CSV
  export. Sign-ins a browser locks to itself, as recent Chrome does, stay
  behind.
- **Extensions and mods.** Firefox extensions run as they are. Mods (CSS for
  the interface or for sites) are managed in settings.
- **Languages.** 12. Ten are machine drafts that need a native review.

## What it does not have

- A code-signed installer yet (see Status).
- Sync between devices. No sync service is planned.
- User scripts. Mods (CSS) exist; scripts come later.
- Google Safe Browsing is off, so Hune does not warn about dangerous sites the
  way Firefox does.
- Widevine (DRM) is off by default and downloaded only if you turn it on.
- macOS, and a supported Linux build.

## Install

Download the installer from
[dl.hunebrowser.app](https://dl.hunebrowser.app/Hune-setup.exe) (always the
latest; the [releases page](https://github.com/hune-browser/hune/releases/latest)
has the same files) and run it (SmartScreen will warn: *More info*, then *Run anyway*). It
installs for the current user and needs no administrator rights. A portable
zip is published next to it.

## Performance

Measured on 2026-12-12 on a GitHub Actions Windows runner (Xeon Platinum
8370C, 4 vCPU, 16 GB, Windows Server 2025), not a desktop PC: every browser
in the same job, one after the other, on the same local pages. Each browser
had already run once on its profile; medians of five rounds
([run](https://github.com/hune-browser/hune/actions/runs/49033014356)):

| | Hune 1.0.0 | Zen 1.26b | Firefox 162.0 | Chrome 158 | Edge 158 |
|---|---|---|---|---|---|
| Memory, idle | 304 MB | 320 MB | 320 MB | 109 MB | 80 MB |
| Memory, 10 tabs | 343 MB | 358 MB | 364 MB | 216 MB | 205 MB |
| Processes, 10 tabs | 12 | 14 | 15 | 18 | 17 |
| Start to first page | 1.43 s | 2.09 s | 1.09 s | 0.50 s | 0.53 s |
| Heavy page load | 161 ms | 174 ms | 135 ms | 155 ms | 175 ms |
| JavaScript test | 550 ms | 460 ms | 392 ms | 615 ms | 620 ms |

Hune uses a little less memory than Zen and Firefox 162 and the fewest
processes with ten tabs. Firefox 162 starts faster, loads the heavy page
faster and wins the JavaScript test; Zen is also faster on that test. Chrome
and Edge use about a third of Hune's memory at idle and start nearly three
times faster. On a brand new profile (another runner of the same run) Firefox
uses slightly less memory than Hune (328 MB against 338 MB at idle). Hune
1.0.0 runs Gecko 161, one version behind Firefox 162 (Hune 1.0.4 is built on
Firefox 162.0.1). The method, both tables
and what they do not show are on the
[compare page](https://hunebrowser.app/compare) and in
[`gecko/docs/bench-browsers.md`](gecko/docs/bench-browsers.md); the workflow
is [`hune-bench.yml`](.github/workflows/hune-bench.yml).

## Privacy

Hune sends nothing to a Hune server. An empty profile talks to a handful of
hosts, all listed with their reason in
[`gecko/docs/connections.md`](gecko/docs/connections.md). Import code runs on
your computer, keeps secrets on the device and never logs them. Report a
security problem privately, as described in [`SECURITY.md`](SECURITY.md).

## Build

Hune does not compile Gecko. It downloads a prebuilt runtime (pinned and
checksummed), builds the interface with Deno, and applies Hune's branding,
settings and theme.

```powershell
cd gecko
deno install
deno run -A hune/package.ts --target windows
```

Requirements, the installer, checks and CI are in
[`docs/building.md`](docs/building.md). Before a commit, run
`deno run -A hune/check.ts` and `deno task test:host` in `gecko/`.

## Repository layout

- [`gecko/`](gecko): the source tree Hune is built on. Hune's own code is in
  [`gecko/hune/`](gecko/hune); the files changed in the upstream tree are
  listed in [`gecko/hune/TOUCHED.md`](gecko/hune/TOUCHED.md).
- [`design/brand/`](design/brand/README.md): design tokens, logo and brand sheet.
- [`design/`](design): interface mock-ups.
- [`site/`](site): the website, [hunebrowser.app](https://hunebrowser.app).
- [`AGENTS.md`](AGENTS.md): product scope, architecture and working rules.

News and releases also go to Hune's [LinkedIn page](https://www.linkedin.com/company/hune-browser).

## Contributing

Issues and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md)
first, and open an issue before anything larger than a small fix. The project
follows a [code of conduct](CODE_OF_CONDUCT.md).

## License

Hune is licensed under the [Mozilla Public License 2.0](LICENSE). The
components in a build are listed in
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).

## Credits

Hune is a fork of [Floorp](https://floorp.app) and runs on the Mozilla Firefox
runtime and the Gecko engine, with their licenses kept. It is not affiliated
with or endorsed by Mozilla or Floorp.
