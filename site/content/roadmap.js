// Static data for the roadmap, the release notes and the "where it stands" block. No API call at runtime:
// add a release note by hand when something public lands, with the commit it points to.

import { repo } from '../components/links';

// The phases from AGENTS.md (Roadmap). Each one ends with something that can be shown publicly.
// status: 'done' | 'now' | 'next' | 'later'
export const phases = [
  {
    n: 1,
    name: 'Prototype and Gecko switch',
    outcome: 'Hune on Gecko, the engine behind Firefox, with its own interface.',
    summary: 'A first prototype, then the move to Gecko with Hune’s theme, layout, spaces, onboarding, settings and mods.',
    status: 'done',
    items: ['Gecko with Hune’s interface', 'Day and night themes', 'Mods', 'A Windows installer and signed-release tooling'],
  },
  {
    n: 2,
    name: 'Redesign',
    outcome: 'An interface designed for daily use, in day and night.',
    summary: 'Vertical tabs, spaces with colours, compact mode, new settings, extensions, history and bookmarks pages, and an onboarding that imports from Zen, Firefox and Chromium browsers. Twelve languages, and the first outside contribution: a native review of the Korean pages.',
    status: 'done',
    items: ['Vertical tabs and spaces with colours', 'Compact mode', 'Settings, extensions, history and bookmarks pages', 'Onboarding with import from Zen, Firefox and Chromium browsers', 'Twelve languages'],
  },
  {
    n: 3,
    name: 'Version 1',
    outcome: 'The first public build: Windows, with this site pointing at the latest release.',
    summary: 'Version 1 is the first public Windows build. Its installer is not code-signed yet: SmartScreen warns (More info, then Run anyway), and the SHA-256 of each file is in SHA256SUMS on the release page.',
    status: 'done',
    items: ['A Windows installer and a portable zip', 'SHA-256 of each file in SHA256SUMS', 'This site pointing at the latest release'],
  },
  {
    n: 4,
    name: 'After v1',
    outcome: 'A browser good enough to switch to for everyday browsing.',
    summary: 'A code-signed installer, automatic updates, macOS and Linux, import checked on more real profiles, memory measured, user scripts.',
    status: 'now',
    items: ['A code-signed installer and automatic updates', 'macOS and Linux', 'Import checked on more real profiles', 'Memory measured', 'User scripts'],
  },
];

// What is being worked on right now, shown at the top of the roadmap
export const focus = 'After version 1: a code-signed installer, automatic updates, and import checked on more real profiles.';

export const statusLabel = { done: 'Done', now: 'In progress', next: 'Up next', later: 'Planned' };

// Newest first. Seeded from the repository history, in public wording.
// Release notes, newest first, grouped by milestone. Written for people, not as a commit list:
// what changed and why it matters, with one link to the change on GitHub.
export const releases = [
  {
    milestone: 'Hune 1.0',
    date: '2026-12-13',
    title: 'Hune 1.0.1',
    summary: 'Built on Firefox 162.0 (was 161.0), with its security fixes: https://www.mozilla.org/security/known-vulnerabilities/firefox/',
    points: ['Session-smoke: Marionette opens its own tab and takes its handle (a run failed with \'the new tab has no window handle\'), bounded reopen', 'Session-smoke: Wait for the first-run welcome tab, then work in a tab of its own (the step failed with \'Browsing context has been discarded\')', 'Update-real: Dispatch only (the push trigger was for the branch)', 'Update-real: Runs on a push to update-162fix until it is on main', 'Update-smoke: Read the console API, require a second manifest request; real update workflow with --diag', 'Windows portable: the session smoke step is retried once and reported as flaky, like the other steps', 'Firefox 162.0 and Floorp 12.21.5 (runtime daily-1220, language packs, split-view gap)', 'QA docs-video: pages on localhost, shorter scenes', 'QA docs-video: the demo certificate is a CA with key usages', 'QA docs-video: drop an unused import', 'QA docs-video: HTTPS on notes.test through a trusted local certificate, one Field notes tab', 'QA docs-video: the real window recorded with gdigrab, one clip per feature', 'CI bench: a warm and a first-start job, one runner each', 'Release.yml: the approve step\'s run is a block scalar (a colon in a plain scalar made the file invalid)', 'QA docs-matrix: tabs of each space kept apart', 'QA docs-matrix: close the space card before the spaces states', 'QA docs-matrix: the real space card with each colour picked', 'QA docs-matrix: a .test host (.app is on the HSTS preload list)', 'QA docs-matrix: a matrix of real window states (tabs, spaces, sidebar, colours) with click rectangles', 'QA docs-media: frames by screenshot loop, icons-only scene'],
    sha: '6a5da626fb242ae3dae408b7543cb40a96456541',
  },
  {
    milestone: 'Hune 1.0',
    date: '2026-12-12',
    title: 'Hune 1.0.0',
    summary: 'Built on Firefox 161.0, with its security fixes: https://www.mozilla.org/security/known-vulnerabilities/firefox/',
    points: [],
    sha: '585adb501d0039a00ad43c608b6a775a4c8c2037',
  },
  {
    milestone: 'Redesign',
    date: '2026-12-06',
    title: 'The redesigned interface, in twelve languages',
    summary: 'Hune’s interface was redesigned after the first real-use test: vertical tabs, spaces with colours and a compact mode, with new settings, extensions, history and bookmarks pages. The first outside contribution landed too, a native review of the Korean pages.',
    points: ['Vertical tabs, and spaces with their own colours', 'Compact mode', 'New settings, extensions, history and bookmarks pages', 'Onboarding that imports from Zen, Firefox and Chromium browsers', 'Twelve languages, picked at first start', 'The repository now lives at github.com/hune-browser/hune, and the site at hunebrowser.app'],
  },
  {
    milestone: 'Gecko',
    date: '2026-12-04',
    title: 'A Windows installer and a full test pass',
    summary: 'Hune now has a Windows installer that needs no administrator rights, and the whole Windows test pass runs green. No signed release is published yet, so there is nothing to download for now.',
    points: ['A per-user installer: Start menu shortcut, listed in Default apps, never set as the default on its own, and a clean uninstall that keeps your profile', 'The installer is not signed yet, so Windows SmartScreen warns', 'Updates that download only the files that changed, built and tested, with no update server live yet', 'Every connection Hune makes by itself is listed in the repository, with how to turn it off'],
    sha: '2798738',
  },
  {
    milestone: 'Gecko',
    date: '2026-12-03',
    title: 'Hune moves to Gecko',
    summary: 'Hune now runs on Gecko, the engine behind Firefox, with Hune’s own interface on top. The first prototype could not yet play adaptive video, hold calls or play DRM, so the engine changed.',
    points: ['Vertical tabs, spaces, Glance and split view, day and night themes', 'Strict tracking protection by default, uBlock Origin set to install on first start', 'Tabs that sleep and give their memory back', 'Twelve languages built in, picked at first start', 'Import from Firefox and Chromium browsers, tried on a real Zen profile and hand-made ones; real Firefox and Chrome profiles still to try', 'A Windows build made and checked automatically; hand tests on Windows come next'],
    sha: '417492f',
  },
  {
    milestone: 'Prototype',
    date: '2026-12-02',
    title: 'A prototype you can use',
    summary: 'The prototype grew into something usable: pages can ask and confirm again, Ctrl+Tab shows your recent tabs, compact mode hands the whole window to the page, and a profile on disk keeps your sign-ins and settings across restarts.',
    points: ['Alert, confirm and prompt in Hune’s own style, per tab', 'Ctrl+Tab cards in the order you used them', 'Compact mode with Ctrl+Shift+S, panels on hover', 'Cookies, site storage and settings kept across restarts'],
    sha: 'dfd2a00',
  },
  {
    milestone: 'Prototype',
    date: '2026-12-02',
    title: 'A window, an address bar and tabs',
    summary: 'Hune draws its own window, with a sidebar for tabs and an address bar that takes you places. The interface is HTML and CSS, drawn over the page with real transparency.',
    points: ['A frameless window you can move, resize and maximise', 'A see-through sidebar and toolbar over a live page', 'Addresses and searches from one field, with bangs', 'A vertical tab list: open, close, switch, drag to reorder'],
    sha: '881bb90',
  },
  {
    milestone: 'Prototype',
    date: '2026-12-02',
    title: 'The first window',
    summary: 'The first Hune code: a Rust workspace that opens a real page in its own window on Windows, with audio, video and WebGL. Every library shipped next to the browser comes with its licence.',
    points: ['A page rendered in a Hune window', 'Audio and video', 'A build guide for contributors', 'Third-party notices next to the program'],
    sha: '350cdee',
  },
  {
    milestone: 'Identity',
    date: '2026-12-02',
    title: 'The site and the roadmap',
    summary: 'Hune has a home: the dune and the wordmark, the idea in one statement, light, fast and private from day to night, with a roadmap and these notes.',
    points: ['Day by default, night one click away', 'A new typeface, Red Hat Display', 'Roadmap and release notes pages', 'Open source under MPL-2.0'],
    sha: '9c82710',
  },
  {
    milestone: 'Groundwork',
    date: '2026-11-30',
    title: 'Hune starts',
    summary: 'Hune started on Servo, a Rust engine; it moved to Gecko because Servo could not yet play adaptive video, hold calls or play DRM. The project began on paper: what Hune should be, how it should look and what the browser landscape looks like.',
    points: ['The product brief', 'The design direction: colours, type, the logo', 'Research notes on engines, privacy, memory and other browsers', 'Original desert images, by day and by night'],
    sha: 'ec0bba8',
  },
];

export const commitUrl = (sha) => (sha ? `${repo}/commit/${sha}` : null);
