// Static data for the roadmap, the release notes and the "where it stands" block. No API call at runtime:
// add a release note by hand when something public lands, with the commit it points to.

import { repo } from '../components/links';
import { onFirefox } from './site';
import list from './releases.json';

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
    outcome: 'The first public build, for Windows.',
    summary: 'Version 1 is the first public Windows build.',
    status: 'done',
    items: ['A Windows installer and a portable zip', 'Updates that download only what changed', 'The SHA-256 of each file'],
  },
  {
    n: 4,
    name: 'After v1',
    outcome: 'A browser good enough to switch to for everyday browsing.',
    summary: 'A code-signed installer, import from more browsers, macOS and Linux, user scripts.',
    status: 'now',
    items: ['A code-signed installer', 'Import from more browsers', 'macOS and Linux', 'User scripts'],
  },
];

// The trail of the roadmap page: what is behind (dates from the release list below), the version that is out, what is ahead.
// x and y are percents of the drawing. Nothing ahead has a date.
export const stops = [
  { name: 'First window', when: '2 December 2026', text: 'A prototype in Rust, on Servo.', x: 6, y: 78, done: true },
  { name: 'Gecko', when: '3 December 2026', text: 'Hune moves to Firefox’s engine.', x: 20, y: 66, done: true },
  { name: 'Redesign', when: '6 December 2026', text: 'Vertical tabs, spaces with colours, twelve languages.', x: 35, y: 74, done: true },
  { name: 'Version 1', when: '12 December 2026', text: 'The first public build, for Windows.', x: 50, y: 59, done: true },
  { name: `Hune ${list[0].version}`, when: 'Out now', text: `The current version${onFirefox(list[0].version)}.`, x: 64, y: 66, done: true },
  { name: 'Signed installer', when: 'Ahead', text: 'No more warning from Windows.', x: 79, y: 52 },
  { name: 'macOS and Linux', when: 'Further', text: 'The same Hune on other systems.', x: 93, y: 60 },
];

// What is ahead, in order. Each line is an open issue: when it closes, take it out or move it. None is in a release yet.
export const ahead = [
  {
    name: 'In progress', text: 'Being worked on for the next versions.',
    items: [
      ['A faster start-up', 357],
      ['Sites that lose your sign-in', 174],
      ['Import from every browser, with its folders and spaces', 171],
      ['The next Firefox update', 173],
      ['Mods on a page of their own', 353],
    ],
  },
  {
    name: 'Next', text: 'Wanted, not started or not ready to show.',
    items: [
      ['A signed installer', 2],
      ['macOS', 140],
      ['Linux, as a Flatpak', 155],
      ['Folders inside folders', 169],
      ['Shortcuts you can change, all of them', 96],
    ],
  },
  {
    name: 'Later', text: 'Studied, not decided.',
    items: [
      ['Sync between your computers', 239],
      ['User scripts', 26],
      ['A place to share mods', 98],
      ['A proxy per space', 8],
      ['A phone version', 243],
    ],
  },
];

export const statusLabel = { done: 'Done', now: 'In progress', next: 'Up next', later: 'Planned' };

// Newest first. Seeded from the repository history, in public wording.
// Release notes, newest first, grouped by milestone. Written for people, not as a commit list:
// what changed and why it matters, with one link to the change on GitHub.
export const releases = [
  {
    milestone: 'Hune 1.0',
    date: '2026-12-25',
    title: 'Hune 1.0.5',
    summary: 'Hune 1.0.5 blocks ads and trackers by itself, offers to translate pages in another language, keeps more sign-ins after an import, and fixes many small faults.',
    points: [
      'Hune blocks ads and trackers by itself, on by default. Ads in YouTube videos can still show. uBlock Origin, if you have it, takes over. Turn it off in Settings, or for one site from the shield. (#407)',
      'Pages in another language now offer a translation, with a button beside the domain in site tools. It stays on your device. (#101)',
      'Settings has a Translation section: turn the offer off, or remove languages translated automatically. (#101)',
      'The translation panel now opens at the top right, with switches to always or never translate. (#101)',
      'Sleeping tabs take a little less memory. (#374)',
      'The window\'s text and icons are there as soon as it shows, and it shows sooner when the bookmarks bar is always on. (#357)',
      'Hune is translated more completely in its other languages. Tell us about a translation that sounds wrong. (#434)',
      'Backups of tabs and spaces are listed by day, and old automatic ones are thinned out. (#411)',
      'More built-in pages, such as the PDF tools and translation pages, follow Hune\'s colors. (#412)',
      'Sign-ins brought over by an import, from Firefox, Zen, a close relative or a Chromium-based browser, are no longer lost later to tracking protection for services you had clicked in your old browser. Chrome locks its cookies, so those do not come over. (#174)',
      'Import from Opera now brings the bookmarks kept outside its bookmarks bar. (#171)',
      'A closed tab leaves the list at once. (#184)',
      'Opening Ctrl+T no longer shifts the interface up. (#391)',
      'The site tools button no longer opens the address suggestions too. (#370)',
      'The site tools icon is drawn correctly on bookmarked pages. (#368)',
      'At start, things that are turned off no longer flash, and the new tab page\'s buttons no longer look pressed. (#372)',
      'With icons only, the space menu shows the names, and tooltips no longer cover it. (#371)',
      'The memory page translates its counts, with the right plurals. (#376)',
      'After an update from inside Hune, PDF and web page files get their own icons. (#153)',
      'With automatic updates off, a failed download no longer blocks the update check, and an accepted update is not forgotten. (#366)',
      'The New tab button answers over its whole height when the bookmarks bar is shown. (#423)',
      'Opening a link while Hune is closed no longer opens a new tab page as well. (#405)',
      'Settings lists your spaces again. (#403)',
      'The address list shows your usual sites with their icons from the first click, and the Ctrl+T field stays empty while a page loads. (#408)',
      'Ctrl+Shift+Tab opens the tab switcher, and the command palette is translated. (#424)',
      'When a site and Hune share no secure way to connect, the page now says so, and Go back also works in a tab opened by a link. (#432)',
      'As a window opens, the page area no longer flashes white or grey, and private windows no longer start in day colors. (#372)',
      'A closed window gives its memory back. (#425)',
    ],
    sha: 'e3614ea12abacd1322643d1cab393d051f2bc476',
  },
  {
    milestone: 'Hune 1.0',
    date: '2026-12-23',
    title: 'Hune 1.0.4',
    summary: 'Hune 1.0.4 brings a tidier design, a site tools button, a primary password, more of your old browser when you import, faster waking of sleeping tabs, and many fixes.',
    points: [
      'Site tools: one button by the address for the link, screenshots, bookmarks, extensions and permissions. (#108)',
      'Primary password: offered in the welcome tour and passwords page. Saved passwords lock after 15 minutes idle or on sleep. (#104)',
      'Import from Chrome, Edge, Brave, Vivaldi and Opera can now bring your open tabs, pinned tabs and tab groups. (#171)',
      'Translate page is now in the main menu and in the page\'s right-click menu. (#101)',
      'Hune now asks before downloading an update, and says when it fixes security problems. Automatic downloads can be turned on in Settings. (#132)',
      'Import brings more of your sign-ins, from Zen, Firefox, LibreWolf, Waterfox and Chromium browsers. Those a browser locks to itself, as recent Chrome does, stay behind. (#174)',
      'New spaces share your sign-ins by default. When a space keeps its own and you are signed in from another one, Hune offers to open the page there. (#315)',
      'The tab, link and page right-click menus are shorter and grouped. Tab menu entries you miss can be turned back on in Settings. (#104)',
      'Slimmer top bar, optional bookmarks bar. With the address in the sidebar, bookmarks move up. (#104)',
      'Dialogs, panels, notices, find, error pages, video and PDF now match Hune. Confirmations show at the page\'s bottom. (#104)',
      'Hune\'s pages can undo removals, and empty lists say what to do. (#104)',
      'Sidebar and spaces: unread counts on icons, easier tab buttons, the space\'s name when you switch, and a compact sidebar that leaves when you press Escape or click the page. (#104)',
      'Shortcuts for History, Bookmarks and Downloads open Hune\'s own pages. The old side panels can be turned back on in Settings. (#281)',
      'Closing one of two windows now moves its tabs into the window that stays. (#303)',
      'Waking a sleeping tab and loading pages are faster, for a little more memory. (#203)',
      'Hune now runs a fully optimized build of its engine, Firefox 162.0.1. (#173)',
      'A slow memory leak when closing tabs is fixed. (#203)',
      'The passwords page shows, copies, edits, deletes and exports again, and the primary password can be changed. (#104)',
      '"Site access" now shows for more extensions and applies at once. (#328)',
      'Buttons, the address bar and bookmarks no longer overlap when the sidebar shows icons only or is compact. (#121)',
      'Pop-up windows open without the sidebar, and drop-down lists on web pages keep the page\'s colours. (#134)',
      'Extensions you allow in private windows now show there. (#201)',
      'Importing history from a Chromium browser no longer misses the most recent visits. (#76)',
      'Uploads could arrive empty on some sites when certain extensions were installed. This is fixed. (#338)',
      'The full screen message now fades and slides in. (#136)',
      'PDF and web page files now have their own icons in File Explorer. (#153)',
      'Some site icons, extension icons, the sidebar\'s glow and the Ctrl+T suggestions now display correctly. (#159)',
    ],
    sha: 'ed1a4a056f34c5c9bd59fa2aa5ed9088f8c4f2a2',
  },
  {
    milestone: 'Hune 1.0',
    date: '2026-12-21',
    title: 'Hune 1.0.3',
    summary: 'Hune now runs on Firefox 162.0.1, with its security fix. Tabs fall asleep only when Settings says so, the window opens in the state you left it, and sleeping tabs no longer slow the start-up.',
    points: [
      'Security: Firefox 162.0.1, which fixes a serious flaw a web page could trigger',
      'Tabs fall asleep only after the delay set in Settings; the memory rule and its setting are gone (#259)',
      'The tab in front shows the same small close mark as the others in the icons-only sidebar, not a big x (#250)',
      'At launch the interface appears at once, in the state you left it: no more jump of the bookmarks bar or of the wide sidebar (#260, #258)',
      'Strict tracking protection applies from the first window of a new profile, and a Standard choice is kept (#188)',
      'The dot of a Never sleep tab no longer sits on a box of another colour (#251)',
      'Opening Hune with many sleeping tabs is much faster and lighter: in a test with 150 sleeping tabs, start-up took 1.4 s and 0.6 GB instead of 6.7 s and 3.9 GB (#203)',
      'Interface size now says that a fixed size ignores the Windows scale, and Settings warns when it would make the interface too small or too big (#261)',
      'What\'s new opens by itself after Hune updates itself (starting with updates from 1.0.3), and the release notes come in your language (#252, #249)',
    ],
    sha: '60f015ae5b7076a784f57b2bf714d12e4a36351b',
  },
  {
    milestone: 'Hune 1.0',
    date: '2026-12-17',
    title: 'Hune 1.0.2',
    summary: 'Hune 1.0.2 brings a Report a problem page, the Arc import, an Interface size setting, and a round of fixes to tabs, split view and full screen.',
    points: [
      'A Report a problem page: describe what went wrong, add a screenshot if you like, and send it with no GitHub account (#186)',
      'Import from Arc and from Zen (experimental): spaces, pinned tabs and folders come across, and the browser you really use is listed first (#170)',
      'An Interface size setting: follow Windows, or fix it from 100 to 200 % (#228)',
      'Never sleep for a tab or a folder, marked by a small dot (#224)',
      'Tab sleeping follows the delay and the exceptions set in Settings, and pinned tabs never sleep (#208)',
      'Fixes to tabs, split view and full screen: a click to select a tab no longer closes it, a split view lines up in the sidebar, and a tab in a folder can be closed again (#213, #214, #215, #177, #179, #218)',
      'The saved layout, compact mode included, is on the window from its first frame, and tab icons are sharp at fractional scales such as 90 % (#150)',
    ],
    sha: '56ff847b5928fd54e11a097dc0e3fb4dc4329660',
  },
  {
    milestone: 'Hune 1.0',
    date: '2026-12-13',
    title: 'Hune 1.0.1',
    summary: 'Hune now runs on Firefox 162.0, with Mozilla’s security fixes since 161.0. Nothing else changes: same interface, same settings, same profile.',
    points: ['Firefox 162.0 and Floorp 12.21.5', 'Hune 1.0.0 offers this update itself: a card at the bottom right, then Restart to update', 'The update path from 1.0.0 to 1.0.1 is tested on every release'],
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
    points: ['A per-user installer: Start menu shortcut, listed in Default apps, never set as the default on its own, and a clean uninstall that keeps your profile', 'Updates that download only the files that changed, built and tested, with no update server live yet', 'Every connection Hune makes by itself is listed in the repository, with how to turn it off'],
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
