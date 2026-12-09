// Posts for /blog. Plain content, no MDX.
// `posts` holds what does not depend on the language (slug, dates, draft, header motif); `text[locale][slug]` holds the
// words. To add a language, add a locale key under `text` (and a route prefix); a post missing in a locale falls back to
// English. Reading time is counted from the words, never typed.
//
// Each post has one header illustration, drawn by components/blogArt.js (`motif`), inline on the card and the post,
// and rendered to public/blog/<slug>-og.png (the share card) by scripts/render-blog.mjs.
//
// A body is a list of blocks, drawn by components/BlogBody.js:
//   ['p', text]                          a paragraph
//   ['h', text]                          a section heading (h2)
//   ['h3', text]                         a sub-heading
//   ['ul', [text, ...]]                  a bulleted list
//   ['points', [[title, text], ...]]     a numbered list with a bold lead per item
//   ['callout', { kind, title, text }]   kind: 'tip' | 'note' | 'warn'
//   ['timeline', [[iso, title, text]]]   dated steps; the last one is marked
//   ['figure', { name, label, alt, caption }]  a section drawing from components/blogArt.js (one per major section)
//   ['table', { head, rows, caption }]   a table (any number of columns)
//   ['compare', { columns, rows }]       rows of the /compare table, read from content/compare.js (nothing retyped)
//   ['measured', [label, ...]]           rows of the measured table, read from content/compare.js
//   ['bars', label]                      one measured row as bars, read from content/compare.js
// Inline text: {label|/path} is a link, **text** is bold.
//
// SEO: `seoTitle` is the <title> (under 60 characters), `description` the meta description (under 160). The FAQ is
// shown as-is and repeated in the page's FAQPage data, so both always say the same thing.
//
// Rules: no performance claim that is not in content/compare.js; no invented dates, quotes, prices or other
// browsers' features. Facts about another browser come from its maker's own page, linked where the fact is stated
// and listed in `sources`. Every link in `L` below was opened on 2026-12-09 and says what the post says it does.
// Facts about Hune come from content/features.js, content/compare.js, AGENTS.md and gecko/docs.

import { repo } from '../components/links.js';

export const defaultLocale = 'en';

export const posts = [
  { slug: 'arc-browser-closing-alternatives', date: '2026-12-09', updated: '2026-12-09', motif: 'sunset', related: ['hune-v1'] },
  // TODO(owner): set the release date, then remove `draft` the day v1 is published.
  { slug: 'hune-v1', date: '2026-12-09', updated: '2026-12-09', motif: 'mast', draft: true, related: ['arc-browser-closing-alternatives'] },
];

// Drafts are listed (with their badge) only in development; a built site keeps them out of the index, the feed and the
// sitemap. Their page is still built, with noindex, so a preview link can be shared.
export const listed = (p) => !p.draft || process.env.NODE_ENV !== 'production';

// Primary sources, read on 2026-12-09
const L = {
  arc: 'https://arc.net/', // the timeline, the export, what Dia imports
  farewell: 'https://arc.net/farewell', // The Browser Company's announcement: sunset on 22 December 2026, Dia's features free, AI optional
  dia: 'https://www.diabrowser.com/', // by The Browser Company of New York, macOS and Windows, free download
  chromium: 'https://www.chromium.org/chromium-projects/', // the open-source projects behind Google Chrome
  gecko: 'https://developer.mozilla.org/en-US/docs/Glossary/Gecko', // Mozilla's engine, used in Firefox
  braveCore: 'https://github.com/brave/brave-core', // customizing Chromium to make the Brave browser
  zenRepo: 'https://github.com/zen-browser/desktop', // a Firefox-based browser, MPL-2.0
  zen: 'https://zen-browser.app/', // workspaces, split view
  firefoxTabs: 'https://www.firefox.com/en-US/features/vertical-tabs/', // vertical tabs, tab groups
  chromeTabs: 'https://blog.google/products-and-platforms/products/chrome/new-chrome-productivity-features/', // vertical tabs, 2026-04-07
  edgeTabs: 'https://explore.microsoft.com/en-gb/edge/features/vertical-tabs', // vertical tabs
  vivaldiTabs: 'https://help.vivaldi.com/desktop/tabs/tab-bar/', // the tab bar on any side of the window
  mpl: 'https://www.mozilla.org/en-US/MPL/2.0/', // the licence text
};
const arcSource = ['A farewell to Arc, arc.net (timeline, export, Dia)', L.arc];
const issue = (n) => `${repo}/issues/${n}`;

const en = {
  'arc-browser-closing-alternatives': {
    title: 'Arc is shutting down. Where to go next.',
    seoTitle: 'Arc browser shutting down? Alternatives and how to move',
    description: 'Arc stops working on 22 December 2026. What stops, how to export your data, what to look for in an Arc alternative, and how to move.',
    lead: 'On 22 December 2026, Arc stops working on macOS and Windows. If Arc is the first window you open every morning, the question is no longer whether to move, but where, and what you take with you.',
    tag: 'Switching',
    alt: 'A sun half set on the horizon at the end of a dotted arc, above the date 22 December 2026.',
    body: [
      ['p', 'The Browser Company says so plainly, in {its announcement|' + L.farewell + '} and on {arc.net|' + L.arc + '}: there is a date, an export and a successor. Here is what happens and when, seven questions to ask of the next browser, where Hune fits and where it does not, and how to move before the date.'],

      ['h', 'What happens, and when'],
      ['p', 'arc.net sets out three dates. Two have passed; the last one is the one that matters on a desktop.'],
      ['timeline', [
        ['2026-10-22', 'No new accounts', 'New Arc accounts can no longer be created. The latest version of Arc adds an option to export all of your data.'],
        ['2026-11-23', 'Arc Search winds down', 'On iOS and Android, Browse for Me and the other AI features are turned off, and you can no longer sign in or sync tabs.'],
        ['2026-12-22', 'Arc stops working', 'Arc stops working on macOS and Windows. Arc accounts are deactivated, and their personal data is deleted within 30 days.'],
      ]],
      ['p', 'As endings go, this is a clean one. It is still a reminder worth keeping: a browser you live in holds years of small decisions, and the company that runs it decides how long it lasts.'],
      ['callout', { kind: 'warn', title: 'Export first, decide later', text: 'Whatever you choose next, export your data while Arc still opens. Arc’s export is a feature of Arc: once Arc stops working, it is gone too.' }],

      ['h', 'Why the end of Arc matters'],
      ['figure', { name: 'sidebar', label: 'Tabs down the side', alt: 'A list of tabs along the left edge, one of them marked in orange.' }],
      ['p', 'Arc changed what many people expect from a browser: tabs down the side, spaces that keep work apart, pinned tabs and folders that turn a pile of pages into something closer to a desk. Those ideas will outlive Arc. Vertical tabs are now in {Firefox|' + L.firefoxTabs + '}, {Chrome|' + L.chromeTabs + '} and {Edge|' + L.edgeTabs + '}, and {Vivaldi|' + L.vivaldiTabs + '} puts its tab bar on any side of the window. What will not outlive the date is your own setup: which sites sit in which space, what is pinned, what lives in which folder. That is the part worth planning for.'],

      ['h', 'Seven questions for your next browser'],
      ['figure', { name: 'checklist', label: 'Seven questions', alt: 'Seven lines, each ticked; the fifth, import, is marked in orange.', caption: 'Ask all seven of every candidate. The fifth, import, is the hard one when you leave Arc.' }],
      ['p', 'No browser wins every line. What matters is that you know the answer to each of these before you move years of tabs. Ask them of every candidate, Hune included.'],
      ['points', [
        ['Engine', 'The browsers in this post are built on {Chromium|' + L.chromium + '} (Chrome, Edge, {Brave|' + L.braveCore + '}, Vivaldi, and Arc itself) or on {Gecko|' + L.gecko + '}, Mozilla’s engine (Firefox, {Zen|' + L.zenRepo + '}, Hune). The engine decides which extension store you use and whose code runs under every page.'],
        ['Privacy', 'What does it block before you touch a setting? What does it send home, and can you turn that off? Read its privacy notice, not its landing page.'],
        ['Tab model', 'A vertical list, a strip along the top, or both? Folders, groups, pinned tabs? Try a week with your real tabs, not a demo with five.'],
        ['Spaces', 'Can you split work from the rest? Does each space keep its own cookies and sign-ins, or only its own tabs?'],
        ['Import', 'What comes over: bookmarks, history, passwords, open tabs, extensions? Arc’s own layout (spaces, pinned tabs, folders) is the hard part. Check whether a browser reads it, or only the Chromium basics.'],
        ['Price', 'Free, paid, or free with paid extras? If it costs nothing, how does the company behind it pay its people?'],
        ['Who runs it', 'A company, a foundation, a small team? Is the code open? What happens to your data, and to your setup, if it stops?'],
      ]],

      ['h', 'Arc browser alternatives, side by side'],
      ['p', 'The Browser Company’s own answer is {Dia|' + L.dia + '}, made by the team that made Arc. {arc.net|' + L.arc + '} says Dia keeps vertical tabs in a sidebar, spaces (called Profiles), pinned tabs, folders (as nestable tab groups) and split view, and brings over Arc’s passwords, history, tabs, profiles, folders, bookmarks and extensions. Dia runs on macOS and Windows and is a free download, and {the announcement|' + L.farewell + '} adds that the browser features you use in Arc are free in Dia and that its AI is optional. If you want Arc’s way of working with the least friction, that is the obvious first look.'],
      ['figure', { name: 'engines', label: 'By engine', alt: 'Six dots under Chromium and three under Gecko, Hune’s dot in orange.', caption: 'The browsers on {the compare page|/compare}, by engine. Picking one also picks the engine, and with it the extension store.' }],
      ['p', 'For the rest, we keep one table with a source behind every cell, checked against each browser’s own pages: {the compare page|/compare}. Here are the rows that matter most when you leave Arc; {link to this table|#comparison} directly if you cite it.'],
      ['compare', {
        columns: ['hune', 'arc', 'zen', 'firefox', 'chrome'],
        rows: ['Vertical tabs', 'Spaces', 'Tab folders or groups', 'Import from other browsers', 'Tracker and ad blocking by default', 'Open source and licence', 'Windows, macOS, Linux'],
      }],
      ['p', '“Unclear” means the page we read that day did not say, so we did not guess. If a cell is out of date, {open an issue|' + repo + '/issues} and we will fix it, with the source.'],

      ['h', 'Where Hune fits, and where it does not'],
      ['figure', { name: 'fit', label: 'Fit, not yet', alt: 'Five ticked circles on the left, five dashed circles on the right, the first dashed one in orange.', caption: 'Five reasons it fits, five reasons it does not yet. The first of those: Hune runs on Windows only.' }],
      ['p', 'Hune is a desktop browser built on {Gecko|' + L.gecko + '}, the engine behind Firefox, with an interface of its own. Your tabs run down the side, in folders you name. Spaces split work from the rest, each with its own colour, and can keep their own cookies and sign-ins. Essentials, the sites you always need, stay in every space. Trackers are blocked from the first launch, uBlock Origin is offered in the welcome tour, and no usage data is sent. The code is open, under the {MPL-2.0|' + L.mpl + '}, and there is no account to create.'],
      ['h3', 'A good fit if'],
      ['ul', [
        'You want tabs down the side, in folders, with spaces that keep work apart.',
        'You want trackers blocked and no telemetry from the first launch.',
        'You are on Windows.',
        'You prefer a Gecko browser that runs Firefox extensions as they are.',
        'You want to read the code of the browser you use.',
      ]],
      ['h3', 'Not yet a fit if'],
      ['ul', [
        'You are on a Mac. Hune is Windows only for now; macOS is not set up yet.',
        'You need your tabs on several devices. There is no sync service, and none is planned for now.',
        'You want your Arc layout restored in one click. That is not in v1.',
        'You depend on extensions that exist only for Chrome.',
        'You need a browser with years of public releases behind it. Hune v1 is the first.',
      ]],
      ['callout', { kind: 'note', title: 'On a Mac?', text: 'Then Hune is not your answer yet. Look at {Dia|' + L.dia + '}, {Zen|' + L.zen + '} or {Firefox|' + L.firefoxTabs + '} first, and come back when Hune runs on macOS.' }],

      ['h', 'How to move from Arc to another browser'],
      ['figure', { name: 'move', label: 'Arc to Hune', alt: 'Arc’s logo, an orange gust of wind, and Hune’s logo.', caption: 'Export from Arc first, then bring what you can into the next browser.' }],
      ['p', 'Arc is built on Chromium, and Hune already imports from Chromium browsers. In v1 that means bookmarks, and passwords through a CSV file exported from the browser; history from Chromium browsers comes in v1.1. Hune’s welcome tour lists the browsers it finds on your PC and offers to import from them.'],
      // TODO(owner): confirm on a real Arc install before publishing. As of 2026-12-09 the import page
      // (gecko/hune/chrome/pages/import.js, CHROMIUM_NAMES and chromiumSources) only lists browsers that Firefox's
      // migrators know (Chrome, Edge, Brave, Vivaldi, Opera...): Arc is not among them, so the tour would not offer it.
      // Until that is checked, the wording below says reading Arc is planned, not that it works. Issue #80.
      ['p', 'Arc is not on that list yet. Reading Arc like any Chromium profile, and then its sidebar (spaces, pinned tabs and folders), is planned after v1 and tracked in the open in {issue #80|' + issue(80) + '}. Until it lands, these steps keep everything safe and get you most of the way.'],
      ['points', [
        ['Export from Arc before 22 December', '{arc.net|' + L.arc + '} says Arc’s latest version can export all of your data, from its settings, and that open tabs can be saved as a list of links. Do it now, while Arc still opens, and keep the files somewhere you back up.'],
        ['Install Hune and follow the tour', 'Pick day or night, a search engine and your first spaces. If you also use Chrome, Edge, Brave or Firefox, the tour finds them and offers to import from them.'],
        ['Bring passwords over last', 'If Arc lets you export passwords to a file, do it just before you import. Hune reads the file and then offers to delete it: it holds every password in clear text.'],
        ['Rebuild your spaces by hand', 'One Hune space per Arc space, each with its colour and icon. Your Arc favourites become Essentials, and each set of pinned tabs becomes a folder.'],
        ['Keep Arc’s export until you are sure', 'Once Hune holds what you need, delete the passwords file. Keep the rest until you have stopped reaching for something that is not there.'],
      ]],
      // TODO(owner): confirm from an official Arc page that Arc can export passwords to a CSV file, and what format
      // its "export all of your data" option writes (and whether Hune can read it, for example bookmarks as HTML).
      ['h3', 'Arc’s words, in Hune'],
      ['table', {
        head: ['In Arc', 'In Hune v1'],
        rows: [
          ['Spaces', 'Spaces, each with its own colour and icon, and optionally its own cookies and sign-ins'],
          ['Favorites', 'Essentials, shared by every space'],
          ['Pinned tabs', 'A folder at the top of the space'],
          ['Folders', 'Folders, which sleep when folded'],
          ['Sidebar', 'The tab list, hidden with Ctrl+B and back when the pointer reaches the edge'],
          ['Split View', 'Split view: drag a tab onto the page'],
          ['Air Traffic Control', 'No equivalent in v1'],
        ],
        caption: 'Arc’s feature names as listed on arc.net; Hune’s from its feature list. In v1 the matching is done by hand.',
      }],

      ['h', 'The short version'],
      ['p', 'Arc ends on 22 December 2026. Whatever you choose next, export before that day. If you want Arc as it was, look at Dia first. If you are on Windows and want a private, open-source browser with tabs down the side, {try Hune|/}, and tell us what you miss from Arc: it decides what we build next.'],
    ],
    faq: [
      ['When does Arc stop working?', 'On 22 December 2026, on macOS and Windows, according to {arc.net|' + L.arc + '}. Arc accounts are deactivated that day, and their personal data is deleted within 30 days. On iOS and Android, Arc Search lost sign-in, tab sync and its AI features on 23 November 2026.'],
      ['Can I still use Arc after 22 December 2026?', 'No. {arc.net|' + L.arc + '} says Arc for macOS and Windows stops working on that day, and Arc accounts are deactivated. Plan the move before then.'],
      ['Can I still export my data from Arc?', 'Yes, until 22 December 2026. {arc.net|' + L.arc + '} says the latest version of Arc can export all of your data, from its settings, and that open tabs can be saved as a list of links. The export is a feature of Arc itself, so it goes when Arc stops working.'],
      ['What happens to my bookmarks, passwords and history?', 'They stay inside Arc, and Arc stops working on 22 December 2026, so export them before. Dia, Arc’s successor, says it brings over Arc’s passwords, history, tabs, folders, bookmarks and extensions. Other browsers read Chromium data to different degrees: check what each one imports before you rely on it.'],
      ['What should I look for in an Arc browser alternative?', 'Seven things: the engine, what it blocks by default and what it sends home, the tab model, spaces, what it imports, the price, and who runs it. Ask them of every candidate, Hune included, and try a week with your real tabs.'],
      ['Does Hune import from Arc?', 'Not in v1. Hune imports from Chromium browsers such as Chrome, Edge and Brave (bookmarks, and passwords through a CSV export), but Arc is not on its list yet. Reading Arc, then its spaces, pinned tabs and folders, is planned after v1 in {issue #80|' + issue(80) + '}.'],
      ['Is Hune free and open source?', 'Yes. Hune is free, its code is open under the {MPL-2.0|' + L.mpl + '}, and it asks for no account.'],
      ['Does Hune run on a Mac?', 'Not yet. Hune v1 runs on Windows only; macOS and Linux come after v1.'],
      ['What is Dia?', 'The Browser Company’s successor to Arc, made by the same team. {Dia’s site|' + L.dia + '} says it is available for macOS and Windows and free to download; {arc.net|' + L.arc + '} says it keeps Arc’s main features and brings over Arc’s data.'],
      ['Arc vs Dia: what changes?', 'Both come from The Browser Company. Per {its announcement|' + L.farewell + '}, Dia was built from the ground up to meet today’s security standards, the browser features you use in Arc are free in Dia, and its AI is optional. Spaces become Profiles and folders become nestable tab groups, according to {arc.net|' + L.arc + '}. Arc stops working on 22 December 2026; Dia carries on.'],
    ],
    cta: {
      title: 'Leaving Arc? Start here.',
      text: 'Read the full comparison, see what Hune is, or follow the Arc import work.',
      links: [['Compare browsers', '/compare'], ['Discover Hune', '/'], ['Follow issue #80', issue(80)]],
    },
    sources: [
      arcSource,
      ['A farewell to Arc, The Browser Company’s announcement', L.farewell],
      ['Dia, by The Browser Company of New York', L.dia],
      ['Vertical tabs in Firefox, firefox.com', L.firefoxTabs],
      ['Vertical tabs in Chrome, Google blog, 7 April 2026', L.chromeTabs],
      ['Vertical tabs in Microsoft Edge, microsoft.com', L.edgeTabs],
      ['Tab bar position, Vivaldi help', L.vivaldiTabs],
      ['Zen, a Firefox-based browser (repository)', L.zenRepo],
      ['Brave Core, Chromium customised for Brave (repository)', L.braveCore],
      ['The Chromium projects, chromium.org', L.chromium],
      ['Gecko, MDN Web Docs glossary', L.gecko],
      ['Mozilla Public License 2.0', L.mpl],
      ['Hune next to other browsers, with sources per column', '/compare'],
      ['Issue #80, import from Arc', issue(80)],
      ['Issue #76, history from Chromium browsers (v1.1)', issue(76)],
    ],
  },

  'hune-v1': {
    title: 'Hune v1, a private browser for Windows.',
    seoTitle: 'Hune browser v1: a private Gecko browser for Windows',
    description: 'Hune v1 is the first public version of the Hune browser, a private Gecko browser for Windows: what is in it, what is not yet, and how to try it.',
    // TODO(owner): the release date, the version number on the day (1.0.0 or a signed 1.0.1, see gecko/docs/release-v1.md),
    // and the download link. Until then this post is a draft: not in the sitemap or the feed, noindex.
    lead: 'Hune v1 is out. It is the first public version of Hune, a desktop browser for Windows built on Gecko, the engine behind Firefox, with an interface of its own. It is open source, it asks for no account, and it starts private.',
    tag: 'Release',
    alt: 'A mast with a lookout platform near the top and an orange flag in the wind, standing on a dune.',
    body: [
      ['p', 'Hune (/yn/) is the top of the mast, the small platform high above the deck where you see furthest. This post says what v1 is, what it is not yet, who made it possible, and how to try it today.'],

      ['h', 'Why Hune exists'],
      ['p', 'Most of a working day happens in a browser. We wanted one that feels calm to live in, respects the person using it, and does not ask for trust it has not earned. Four principles shaped every choice in v1.'],
      ['points', [
        ['Fast and frugal', 'Low memory, a responsive interface, nothing loaded that is not needed. Every performance claim is measured before it is published.'],
        ['Beautiful', 'A designed interface, not a default one. Day and night are designed as equals.'],
        ['Useful', 'Features that change daily browsing, not a checklist.'],
        ['Private', 'Tracking blocked by default. Your data stays on your device.'],
      ]],
      ['p', 'Hune did not start on Gecko. Its first prototype ran on Servo, a young engine written in Rust. Servo could not yet play adaptive video, hold a video call or play protected content, and a browser that fails on the sites you use every day is not one you can switch to. So Hune moved to {Gecko|' + L.gecko + '}, through Floorp’s open-source tree, and kept its own interface on top. Nothing in it comes from Microsoft or Google: no WebView2, no Chromium Embedded Framework.'],

      ['h', 'What is in v1'],
      ['figure', { name: 'sidebar', label: 'Tabs down the side', alt: 'A list of tabs along the left edge, one of them marked in orange.' }],
      ['p', '**Tabs down the side.** Your tabs run down the side, in folders you name. Hidden tabs are throttled, idle ones sleep and give their memory back, and one page shows what each tab and extension costs.'],
      ['p', '**Spaces.** One place for work and one for the rest. Each has its own colour, and can keep its own cookies and sign-ins. Essentials, the sites you always need, stay in every space.'],
      ['p', '**Compact mode.** Ctrl+B hides the tab list, or the top bar too, and the page takes the whole window. Move the pointer to the edge and the list slides back over the page.'],
      ['p', '**Day and night.** Both are designed: light sand by day, a dark desert at dusk by night, or follow your system. Split view, a command palette on Ctrl+K and mods round it out. Firefox extensions run as they are, and mods restyle the interface or any site with a CSS file, managed in settings. The interface speaks 12 languages.'],

      ['h', 'Private before you change a setting'],
      ['figure', { name: 'padlock', label: 'Private by default', alt: 'A closed padlock with an orange keyhole.' }],
      ['p', 'Privacy you have to switch on is privacy most people never get. Hune starts from the other end.'],
      ['table', {
        head: ['On the first launch', 'In Hune v1'],
        rows: [
          ['Trackers', 'Blocked: strict tracking protection'],
          ['Ads', 'uBlock Origin offered in the welcome tour, ticked by default'],
          ['Usage data', 'None sent; telemetry is off'],
          ['Account', 'None needed, and no sync service'],
          ['Connections Hune makes on its own', 'Each one listed, with what triggers it and how to turn it off'],
          ['DRM', 'Off until you turn it on'],
        ],
        caption: 'From the compare page and the list of connections in the repository.',
      }],
      ['p', 'Every connection Hune makes without you asking is written down, with its reason, in {the connections list|https://github.com/hune-browser/hune/blob/gecko/gecko/docs/connections.md}. Data you import stays on the device: copies are temporary and deleted, and a passwords file is offered for deletion once it is read.'],

      ['h', 'Switching costs nothing'],
      ['figure', { name: 'transfer', label: 'On this computer', alt: 'A dashed box, an orange arrow, and a filled box: data moving from one browser to another on the same computer.' }],
      ['p', 'The welcome tour lists the browsers it finds on your PC and offers to import from them. Hune reads your data on this computer and writes it into Hune; nothing leaves your device.'],
      ['table', {
        head: ['From', 'What comes over in v1'],
        rows: [
          ['Firefox and Zen', 'Bookmarks, history, cookies (sites stay signed in), passwords through a CSV export, open tabs'],
          ['Chromium browsers (Chrome, Edge, Brave and others)', 'Bookmarks, and passwords through a CSV export. History comes in v1.1'],
        ],
        caption: 'Import has been checked on hand-made profiles and on copies of real ones; more real profiles come after v1.',
      }],
      // TODO(owner): trim the caption above to what is true on release day (issues #30 and #76).

      ['h', 'Light by design, measured in the open'],
      ['p', 'Sessions restore only the active tab. Hidden tabs are throttled. Inactive tabs sleep and give their memory back, keeping their scroll position and form state. Here is where Hune stands today, on one PC, next to the browsers we measured. Chrome and Edge use less memory than Hune; we say so here and on {the compare page|/compare}.'],
      ['bars', 'Memory, 10 tabs'],
      ['measured', ['Memory, idle', 'Processes, 10 tabs']],

      ['h', 'Signed releases'],
      ['figure', { name: 'seal', label: 'hune-release.json', alt: 'A list of files with an orange seal and a tick on its corner.' }],
      ['p', 'Every release comes with a manifest, hune-release.json, that lists each file with its size and SHA-256, signed with an Ed25519 key. Hune fetches it at launch, without cookies, and checks the signature with the key built into Hune before anything else. It then downloads the update, checks its size and SHA-256 against the list, and only then offers to restart. No account and no identifier are sent with the check.'],
      // TODO(owner): say whether the installer itself is code-signed on release day (SignPath, issues #2 and #3).
      // If it is not, add: "Windows SmartScreen may ask before the first install."

      ['h', 'What is not in v1'],
      ['table', {
        head: ['Not in v1', 'When'],
        rows: [
          ['History import from Chrome and other Chromium browsers', 'v1.1'],
          ['macOS and Linux', 'After v1'],
          ['Sync between devices', 'None planned for now'],
          ['User scripts', 'Later; mods (CSS) exist today'],
          ['Arc’s sidebar import', 'Planned after v1 ({issue #80|' + issue(80) + '})'],
        ],
      }],

      ['h', 'What comes next'],
      ['figure', { name: 'roadmap', label: 'After v1', alt: 'One filled step and three dashed ones, with an orange line rising over them.' }],
      ['p', 'v1 is a start line. The next steps are public, as issues in the v1.1 milestone, and anyone can follow them or join in.'],
      ['points', [
        ['History from Chromium browsers', 'Bring history over from Chrome, Edge and the others, checked on real profiles. {Issue #76|' + issue(76) + '}.'],
        ['Feedback without telemetry', 'A Send feedback entry in the menu that sends only what you choose: the Hune version and your system, nothing else. {Issue #24|' + issue(24) + '}.'],
        ['Sleeping tabs settings', 'Choose how long tabs wait before they sleep and which sites never sleep, and see the memory they give back. {Issue #33|' + issue(33) + '}.'],
        ['Accessibility pass', 'Keyboard use, screen readers and contrast, checked on every Hune page. {Issue #31|' + issue(31) + '}.'],
        ['Profile backup and export', 'Keep a copy of your profile, or move it to another PC, without a sync service. {Issue #25|' + issue(25) + '}.'],
        ['User scripts', 'Per-site scripts next to the CSS mods, once they have a permission model. {Issue #26|' + issue(26) + '}.'],
      ]],
      // TODO(owner): check the v1.1 milestone on release day; drop the items that moved.

      ['h', 'Thank you'],
      ['p', 'Hune stands on other people’s work. Gecko and Firefox, by Mozilla and its contributors. Floorp, by Ablaze, whose open-source tree Hune’s interface is built on. uBlock Origin, by Raymond Hill. Every project in our {third-party notices|' + repo + '/blob/main/THIRD-PARTY-NOTICES.md} made this version possible.'],
      ['p', 'Thank you to the first outside contributor, whose native review of the Korean pages landed before v1, and to everyone who tested the candidates and told us what broke.'],
      // TODO(owner): name the people you want to thank, with their consent.

      ['h', 'How to try it'],
      ['points', [
        ['Download the installer', 'Hune v1 for Windows x64, from the release page.'],
        ['Install it, no admin rights needed', 'By default Hune installs for your user only. A first dialog offers to install it for everyone instead.'],
        ['Follow the welcome tour', 'Pick day or night, a search engine, your first spaces, and import from the browsers it finds.'],
        ['Tell us what breaks', 'Open an issue on GitHub. Hune sends no usage data, so your reports are how we learn.'],
      ]],
      // TODO(owner): check the download link on release day (download.state 'live' in content/site.js points at the latest release).
    ],
    faq: [
      ['Which systems does Hune v1 run on?', 'Windows x64. macOS and Linux come after v1.'],
      ['Is Hune free and open source?', 'Yes. Hune is free, its code is open under the {MPL-2.0|' + L.mpl + '}, and it asks for no account.'],
      ['Does Hune send usage data?', 'No. Telemetry is off, and every connection Hune makes on its own is listed, with how to turn it off, in {the connections list|https://github.com/hune-browser/hune/blob/gecko/gecko/docs/connections.md}.'],
      ['Can I bring my things over from Chrome?', 'Yes: bookmarks, and passwords through a CSV export. History from Chrome and other Chromium browsers comes in v1.1. From Firefox and Zen, history, cookies and open tabs come too.'],
      ['Do Firefox extensions work?', 'Yes. Hune is built on Gecko and runs WebExtensions as they are.'],
      ['Do I need an account?', 'No. Hune has no account and no sync service.'],
    ],
    cta: {
      title: 'Try Hune v1.',
      text: 'Open source, for Windows. No account, no telemetry.',
      links: [['Download', repo + '/releases/latest'], ['Compare browsers', '/compare'], ['Read the code', repo]],
    },
    sources: [
      ['Hune next to other browsers, measured and sourced', '/compare'],
      ['Outgoing connections', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/connections.md'],
      ['Releases and updates', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/releases.md'],
      ['Light by default', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/light.md'],
      ['Gecko, MDN Web Docs glossary', L.gecko],
      ['Mozilla Public License 2.0', L.mpl],
    ],
  },
};

export const text = { en };

// Words a reader reads, for the reading time (a link counts by its label; URLs and dates do not count)
const words = (v) => {
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return 0;
    return v.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/\*\*/g, '').split(/\s+/).filter(Boolean).length;
  }
  if (Array.isArray(v)) return v.reduce((n, x) => n + words(x), 0);
  if (v && typeof v === 'object') return Object.values(v).reduce((n, x) => n + words(x), 0);
  return 0;
};
const readable = (t) => [t.lead, ...t.body.map(([type, ...v]) => (type === 'figure' ? v[0].caption ?? '' : v)), ...t.faq];
export const wordCount = (t) => words(readable(t));
const minutes = (t) => Math.max(1, Math.round(wordCount(t) / 230));

export const localePosts = (locale = defaultLocale) =>
  posts.map((p) => {
    const t = text[locale]?.[p.slug] ?? text[defaultLocale][p.slug];
    return { ...p, ...t, minutes: minutes(t), words: wordCount(t) };
  });
export const bySlug = (slug, locale = defaultLocale) => localePosts(locale).find((p) => p.slug === slug);
