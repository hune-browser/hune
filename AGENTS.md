# Hune

> Hune (/yn/), the top of the mast.

Hune is an open-source desktop web browser built on Gecko, Firefox's
engine: a fork of [Floorp](https://floorp.app) with Hune's own interface,
pages and privacy defaults. It aims to be fast, light on memory, beautiful
and private, and good enough to be someone's main browser. It began on
[Servo](https://servo.org) in Rust; that code was removed (git history).

Code, comments, commits and documentation are in English.

## Status

Hune 1.0.4 is the current release (2026-12-23; 1.0.0 was 2026-12-12), unsigned: GitHub release `v1.0.0` and
the update server at `dl.hunebrowser.app`. `main` is the default branch and
holds everything; the `gecko` branch stays a few days, then goes. `gecko/`
holds Floorp v12.21.6 plus Hune's layer, packaged on Floorp's prebuilt Firefox
162.0.1 runtime with no Gecko compile (milestones G0 to G15 of
`docs/plans/gecko.md`, results in `gecko/PROGRESS.md`, history in
`gecko/JOURNAL.md`, state in `gecko/HANDOFF.md`, Windows checks in
`gecko/TESTER.md`). Build instructions: `docs/building.md`. Releases are made
with `deno task release <version>` (`gecko/docs/releases.md`: patch releases
need no click, minor, major and security releases one approval). The installer is not
code-signed: the SignPath Foundation declined on 2026-12-13 (too little public
visibility), so a paid certificate or a later reapplication is the way to sign. The
site (`site` branch, built by Cloudflare; previews of other branches are off)
is live with a compare page and a blog.

The repository also holds the design direction (`design/`), research notes
(`docs/research/`), plans (`docs/plans/`) and the site (`site/`).

## Principles

1. **Fast and frugal.** Low memory, a responsive interface, nothing loaded
   that is not needed. Every performance claim is measured before it is
   published.
2. **Beautiful.** A designed interface, not a default one. See `design/`.
3. **Useful.** Features that change daily browsing, not a checklist.
4. **Private.** Tracking blocked by default; user data stays on the device.

## Product scope

- **Engine: Gecko, through Floorp.** Servo cannot yet play adaptive
  video (MSE), hold calls (WebRTC) or play DRM, so Hune moved to a Floorp
  fork with Hune's interface (research notes 18 and 19, plan
  `docs/plans/gecko.md`). Nothing from Microsoft or Google: no WebView2,
  no CEF. DRM (Widevine) is off by default and downloaded only if the user
  turns it on.
- **Light by design.** Sessions restore only the active tab; hidden tabs are
  throttled; inactive tabs sleep and give their memory back, keeping scroll
  position and form state.
- **Ad and tracker blocking** by default: Firefox's strict tracking
  protection plus uBlock Origin, offered in the welcome tour (ticked by
  default) and installed from addons.mozilla.org.
- **Switching costs nothing.** One-shot import from Firefox (bookmarks,
  history, cookies, passwords, open tabs) and from Chromium browsers
  (bookmarks, history, and passwords through a CSV export). No sync service
  is planned for now.
- **Extensions.** Gecko runs WebExtensions as they are. Mods (CSS files
  for the interface or for sites) are managed in Hune's settings; user
  scripts come later.

## Architecture

- **Runtime.** Floorp's prebuilt Firefox runtime, pinned in
  `gecko/floorp-runtime.lock.json` (sha256 checked). Hune never compiles
  Gecko: a step that would need it is stopped and written down.
- **Floorp's tree.** `gecko/` is Floorp's source at the release pinned in
  `gecko/hune/upstream.json` (Deno, Vite, SolidJS features in
  `browser-features/chrome/common/`, React pages). Hune edits as few of
  Floorp's files as possible and lists each one in `gecko/hune/TOUCHED.md`.
- **Hune's layer.** `gecko/hune/`: branding, prefs (`prefs/hune.js`, each
  with its reason), enterprise policies, the theme and Hune's own pages
  (`chrome/`: new tab, welcome, settings, served as `chrome://hune-*`),
  and the scripts that package, check and test (`package.ts`, `apply.ts`,
  `check.ts`, `smoke.ts`, `session-smoke.ts`, `prefcheck.ts`,
  `strings.ts`, `netlog.ts`). Hune's features live next to Floorp's as
  `browser-features/chrome/common/hune-*`.
- **Updates and upstream.** Releases are signed manifests (Ed25519,
  `gecko/docs/releases.md`), not Firefox's MAR updater.
  `gecko/hune/upstream.ts` tracks Floorp and Firefox security releases
  (`gecko/docs/upstream.md`).

## Roadmap

Each phase ends with something that can be shown publicly.

1. **Prototype** (Servo, done): one window, an address bar, tabs, the
   transparency test.
2. **Gecko switch** (G0 to G15, done on `gecko`, to be tested on Windows):
   Floorp fork, Hune's theme day and night, layout, spaces, onboarding,
   settings, mods, signed releases, upstream tracking.
3. **Redesign, then the first public build.** The redesign of
   `design/refonte/` (T0 to T12), one installer tested by Thomas, then
   Windows tests passed, a signed release, the landing page updated.
   Release plan: merge `gecko` into `main`, tag `v1.0.0` (a `release/1.x`
   branch only if a maintenance fix needs one), delete `gecko`, move the
   workflows and docs from `gecko` to `main`.
4. **Daily use.** Import checked on real profiles, memory measured
   (`gecko/docs/light.md`), French menus (language pack), user scripts.

## Design direction

The reference is [`design/`](design/README.md). The browser's
`gecko/hune/chrome/theme/tokens.css` is the source of truth for colours, type,
radii and motion; `design/brand/` holds the identity (logo, brand sheet,
pictures) and `design/refonte/` the screen mock-ups.

- **Feeling:** wind over a desert at dusk. Light, fast, fluid, calm.
- **Colour:** light sand by day, a truly dark desert night with stars. Colour
  is present (tinted cards in sand, dune rose and sage); actions are ink by
  day and sand by night; details tinted sunset orange by day, violet by night.
- **Type:** Red Hat Display (main), JetBrains Mono (technical details),
  Instrument Serif italic (a rare signature).
- **Shape:** soft rounding (12 / 16 / 24 / 28 px), subtle blur and gradients.
- **Logo:** two mirrored flowing strokes next to the "Hune" wordmark
  (`design/brand/logo*.svg`). Check it at 16 and 32 px.
- **Motif:** the gust line, used for loading, new tabs and empty states.
  No mascot.
- **Day and night are equal:** every screen is designed in both.
- **Original work only:** never reuse another product's assets, icons or
  wallpapers.
  The one exception is the marks of the search engines in the pickers, shown
  to name the engine (`THIRD-PARTY-NOTICES.md`).

## Working rules

- Primary development platform: Windows. Keep everything building there.
- Gecko: `deno run -A hune/check.ts` and `deno task test:host` pass before
  any commit (in `gecko/`). Never compile Gecko.
- Never commit profile data, cookies, passwords or any file read from a real
  browser profile, not even as a test fixture. Build fixtures by hand.
- Import code handles secrets: keep them on the device, never log them, wipe
  them from memory after use, and delete temporary copies.
- Dependencies: prefer well-maintained packages; record why each
  one is added.
- No "Floorp" or "Firefox" visible in the interface, except in the credits
  (`hune/strings.ts --check`).
- Read [`docs/research/`](docs/research/README.md) before designing a subsystem.
- Run `deno task map` (in `gecko/`) for the code map in `.mission/map`, and
  read a file's note before changing it (`gecko/docs/codemap.md`).

## Issues

One issue per problem, written with the "Task" template. Each states:
Summary; where it was found (version, screenshot path); Area; Files and
dependencies (paths checked against `main`); what else it touches
(features, prefs, QA checks); how to reproduce or verify on CI (a check
that fails before the fix); Acceptance. Add the `area:*` label, the
milestone, links to related issues and the code map note
(`.mission/map/files/<note>.md` after `deno task map`). Screenshots with
personal data (emails, names, accounts) are never attached or quoted:
describe them. Close an issue only with the evidence (a commit, a release
or a check). Details: `gecko/docs/codemap.md`, "Writing an issue".

## Pull requests

Outside contributors rarely set labels, so whoever opens, triages or reviews
a pull request (human or agent) sets them before anything else:

- Copy the labels and the milestone of the issue it belongs to (`gh issue
  view <n> --json labels,milestone`). If it has no issue, set a type label
  (`bug`, `enhancement`, `documentation`), one `area:*`, a priority (`p1` for
  the next release, `p2` after, `p3` later) and a milestone.
- Milestones (`gh api repos/hune-browser/hune/milestones`): the next patch milestone (`v1.0.5`) for a
  patch that changes nothing a user must be told about (no approval click to
  release), `v1.1` for a feature or a platform, `v1.0 announcement` for the
  launch only.
- Link the issue (`Part of #N`, or `Fixes #N` only when it closes it).
- The AI review (`.github/workflows/pr-review.yml`) runs by itself on every
  non-draft pull request, forks included. Every run of a fork pull request
  waits for a maintainer to approve the workflows (Actions tab or
  `gh api -X POST repos/hune-browser/hune/actions/runs/<id>/approve`); do not
  approve the CI of a fork before its diff has been read.
- Proof screenshots for a pull request live on the single branch `proofs`, in a
  `pr-<n>/` folder (`pr-<n>-<name>/` for a variant); embed them with
  `https://github.com/hune-browser/hune/blob/proofs/pr-<n>/<file>.png?raw=true`.
  Never open a `proof/*` branch per pull request; `proofs` is kept forever.

## CI rules

Every failed run e-mails Thomas: fail less, never by skipping or loosening
a check. Full text: [`gecko/docs/ci-rules.md`](gecko/docs/ci-rules.md).

- Before every push (in `gecko/`): `deno run -A hune/check.ts` and `deno task test:host`.
- The code map picks a PR's QA checks (`deno task qa:affected`, label `qa:smoke`), comments on it (`pr-map.yml`) and gates code health (`deno task health:gate`, baseline `gecko/hune/health-baseline.json`).
- Push a branch only when its targeted check passes locally; then one
  targeted Windows run (`-f qa_only=<checks>`), one full run at the end, the whole report read.
- Never rerun a failing check hoping it passes (one retry is automatic);
  never hide an area with `qa_only`; never merge on a red tip.
- One worktree and one short-lived branch per task, deleted once merged.
- A pull request that touches only files outside `gecko/` and `.github/` still gets the two required checks, from `hune-gecko-checks-docs.yml`.
