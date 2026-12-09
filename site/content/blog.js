// Posts for /blog. Plain content, no MDX.
// Structure: `posts` holds what does not depend on the language (slug, art, date, draft);
// `text[locale][slug]` holds the words. To add a language, add a locale key under `text` (and a route prefix);
// a post missing in a locale falls back to English. Reading time is counted from the words, never typed.
//
// A body is a list of blocks, drawn by components/BlogBody.js:
//   ['lede', text]                      the opening paragraph, larger
//   ['h', text]                         a numbered section heading (also listed in the post's contents)
//   ['p', text]                         a paragraph
//   ['quote', text]                     a pull quote: a line from the post itself, never someone else's words
//   ['art', name, caption]              an original illustration from components/BlogArt.js
//   ['checks', [[title, text], ...]]    a checklist of questions
//   ['steps', [[title, text], ...]]     numbered steps
//   ['table', { head, rows, caption }]  a typed table
//   ['compare', { columns, rows }]      rows of the /compare table, read from content/compare.js (nothing retyped)
//   ['fit', { yes, no, yesTitle, noTitle }]  two lists side by side
//   ['timeline', { items, source }]     dated events with their source
//   ['memory']                          memory bars drawn from content/compare.js
//   ['note', text]                      an aside
//   ['cta', { title, text, links }]     the closing call to action
//   ['sources', [[label, url], ...]]    where the facts come from
// A link inside text is written {label|/path}.
//
// Rules: no performance claim that is not in content/compare.js; no invented dates, quotes, prices or other
// browsers' features. Facts about another browser come from its maker's own page, cited in `sources`.
// Facts about Hune come from content/features.js, content/compare.js, AGENTS.md and gecko/docs.

import { repo } from '../components/links';

export const defaultLocale = 'en';

export const posts = [
  { slug: 'arc-is-closing', art: 'arc', date: '2026-12-09' },
  // TODO(owner): set the release date, then remove `draft` the day v1 is published.
  { slug: 'hune-v1', art: 'v1', date: '2026-12-09', draft: true },
];

const arcSource = ['A farewell to Arc, arc.net (read 2026-12-09)', 'https://arc.net/'];

const en = {
  'arc-is-closing': {
    title: 'Arc is closing. Where to go next.',
    description: 'Arc stops working on 22 December 2026. Why that matters, what to look for in the next browser, where Hune fits and where it does not, and how to move.',
    tag: 'Switching',
    body: [
      ['lede', 'On 22 December 2026, Arc stops working on macOS and Windows. The Browser Company says so plainly on arc.net, with a timeline, an export and a successor. If Arc is the first window you open every morning, the question is no longer whether to move, but where, and what you take with you.'],
      ['p', 'This post is our honest answer. It covers why the end of Arc matters, a checklist for choosing the next browser, a side-by-side view with a source behind every cell, where Hune fits and where it clearly does not, and the steps to move before the date.'],

      ['h', 'Why the end of Arc matters'],
      ['p', 'Arc changed what many people expect from a browser. Tabs ran down the side instead of across the top. Spaces kept work apart from everything else. Pinned tabs and folders turned a pile of pages into something closer to a desk. Arc’s own farewell page lists the pieces people rely on: vertical tabs in the sidebar, spaces, pinned tabs, folders and split view.'],
      ['art', 'sunset', 'Original illustration: a sidebar browser at dusk.'],
      ['p', 'Those ideas will outlive Arc. The app itself will not. Here is what arc.net says happens, and when.'],
      ['timeline', {
        items: [
          ['22 October 2026', 'New Arc accounts can no longer be created. The latest version of Arc adds an option to export all of your data.'],
          ['23 November 2026', 'On iOS and Android, Browse for Me and the other AI features of Arc Search are turned off, and you can no longer sign in or sync tabs.'],
          ['22 December 2026', 'Arc stops working on macOS and Windows. Arc accounts are deactivated, and their personal data is deleted within 30 days.'],
        ],
        source: arcSource,
      }],
      ['p', 'As endings go, this is a clean one. There is a date, an export, and a named successor. It is still a reminder worth keeping: a browser you live in holds years of small decisions, and the company that runs it decides how long it lasts.'],
      ['quote', 'A browser you live in holds years of small decisions. Before you move them, know who will keep them.'],

      ['h', 'What to look for in the next browser'],
      ['p', 'There is no single right answer, and no browser wins every line. What matters is that you know the answer to each of these before you move years of tabs. Ask them of every candidate, Hune included.'],
      ['checks', [
        ['Engine', 'The browsers in this post are built on Chromium (Chrome, Edge, Brave, Vivaldi, and Arc itself) or on Gecko (Firefox, Zen, Hune). The engine decides which extension store you use and whose code runs under every page.'],
        ['Privacy', 'What does it block before you touch a setting? What does it send home, and can you turn that off? Read its privacy notice, not its landing page.'],
        ['Tab model', 'A vertical list, a strip along the top, or both? Folders, groups, pinned tabs? Try a week with your real tabs, not a demo with five.'],
        ['Spaces', 'Can you split work from the rest? Does each space keep its own cookies and sign-ins, or only its own tabs?'],
        ['Import', 'What comes over: bookmarks, history, passwords, open tabs, extensions? Arc’s own layout (spaces, pinned tabs, folders) is the hard part. Check whether a browser reads it, or only the Chromium basics.'],
        ['Price', 'Free, paid, or free with paid extras? If it costs nothing, how does the company behind it pay its people?'],
        ['Who runs it', 'A company, a foundation, a small team? Is the code open? What happens to your data, and to your setup, if it stops?'],
      ]],

      ['h', 'The options, side by side'],
      ['p', 'The Browser Company’s own answer is Dia, made by the team that made Arc. On arc.net it says Dia keeps vertical tabs in a sidebar, spaces (called Profiles), pinned tabs, folders (as nestable tab groups) and split view, and brings over Arc’s passwords, history, tabs, profiles, folders, bookmarks and extensions on macOS and Windows. It is free to download, and the page adds that the features you use in Arc are free in Dia and that its AI is optional. If you want Arc’s way of working with the least friction, that is the obvious first look.'],
      ['p', 'For the rest, we keep one table with a source behind every cell, checked against each browser’s own pages: {the compare page|/compare}. Here is the part that matters most when you leave Arc.'],
      ['compare', {
        columns: ['hune', 'arc', 'zen', 'firefox', 'chrome'],
        rows: ['Vertical tabs', 'Spaces', 'Tab folders or groups', 'Import from other browsers', 'Tracker and ad blocking by default', 'Open source and licence', 'Windows, macOS, Linux'],
      }],
      ['p', '“Unclear” means the page we read that day did not say, so we did not guess. If a cell is out of date, {open an issue|' + repo + '/issues} and we will fix it, with the source.'],

      ['h', 'Where Hune fits, and where it does not'],
      ['p', 'Hune is a desktop browser built on Gecko, the engine behind Firefox, with an interface of its own. Your tabs run down the side, in folders you name. Spaces split work from the rest, each with its own colour, and can keep their own cookies and sign-ins. Essentials, the sites you always need, stay in every space. Ctrl+B hides the tab list when you want the page and nothing else. Trackers are blocked from the first launch, uBlock Origin is offered in the welcome tour, ticked by default, and no usage data is sent. The code is open, under the MPL-2.0, and there is no account to create.'],
      ['art', 'window', 'Original illustration of the Hune window: tabs in folders down the side, a space switcher at the bottom, the page as an inset card.'],
      ['p', 'That is a good match for a lot of what Arc users liked. It is not a match for everyone, and we would rather say so now than after you have moved.'],
      ['fit', {
        yes: [
          'You want tabs down the side, in folders, with spaces that keep work apart.',
          'You want trackers blocked and no telemetry from the first launch.',
          'You are on Windows.',
          'You prefer a Gecko browser that runs Firefox extensions as they are.',
          'You want to read the code of the browser you use.',
        ],
        no: [
          'You are on a Mac. Hune is Windows only for now; macOS is not set up yet.',
          'You need your tabs on several devices. There is no sync service, and none is planned for now.',
          'You want your Arc layout restored in one click. That is not in v1.',
          'You depend on extensions that exist only for Chrome.',
          'You need a browser with years of public releases behind it. Hune v1 is the first.',
        ],
      }],
      ['quote', 'If you are on a Mac, Hune is not your answer yet. We would rather say it here than after you have moved.'],

      ['h', 'How to move from Arc'],
      ['p', 'Arc is built on Chromium, and Hune already imports from Chromium browsers. In v1 that means bookmarks, and passwords through a CSV file exported from the browser; history from Chromium browsers comes in v1.1. Hune’s welcome tour lists the browsers it finds on your PC and offers to import from them.'],
      // TODO(owner): confirm on a real Arc install before publishing. As of 2026-12-09 the import page
      // (gecko/hune/chrome/pages/import.js, CHROMIUM_NAMES and chromiumSources) only lists browsers that Firefox's
      // migrators know (Chrome, Edge, Brave, Vivaldi, Opera...): Arc is not among them, so the tour would not offer it.
      // Until that is checked, the wording below says reading Arc is planned, not that it works. Issue #80.
      ['p', 'Arc is not on that list yet. Reading Arc like any Chromium profile, and then its sidebar (spaces, pinned tabs and folders), is a possible addition after v1, tracked in the open in {issue #80|' + repo + '/issues/80}. Until it lands, these steps keep everything safe and get you most of the way.'],
      ['art', 'carry', 'What comes over from a Chromium browser in Hune v1, and what comes later.'],
      ['steps', [
        ['Export from Arc before 22 December', 'Arc’s farewell page says its latest version can export all of your data, and that open tabs can be saved as a list of links. Do it now, while Arc still opens, and keep the files somewhere you back up.'],
        ['Export your passwords to a CSV file', 'If Arc lets you export passwords to a file, do it last, just before you import. Hune reads the file and then offers to delete it: it holds every password in clear text.'],
        ['Install Hune and follow the tour', 'Pick day or night, a search engine and your first spaces. If you also use Chrome, Edge, Brave or Firefox, the tour finds them and offers to import from them.'],
        ['Rebuild your spaces by hand', 'One Hune space per Arc space, each with its colour and icon. Your Arc favourites become Essentials, and each set of pinned tabs becomes a folder.'],
        ['Keep Arc’s export until you are sure', 'Once Hune holds what you need, delete the passwords file. Keep the rest until you have stopped reaching for something that is not there.'],
      ]],
      // TODO(owner): confirm from an official Arc page that Arc can export passwords to a CSV file, and what format
      // its "export all of your data" option writes (and whether Hune can read it, for example bookmarks as HTML).
      ['p', 'Arc’s words and Hune’s do not map one to one. This is how the pieces line up today, done by hand.'],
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
        caption: 'Arc’s feature names as listed on arc.net; Hune’s from its feature list.',
      }],

      ['h', 'The short version'],
      ['p', 'Arc ends on 22 December 2026. Whatever you choose next, export before that day. If you want Arc as it was, look at Dia first. If you are on Windows and want a private, open-source browser with tabs down the side, try Hune, and tell us what you miss from Arc: it decides what we build next.'],
      ['cta', {
        title: 'Leaving Arc? Start here.',
        text: 'Read the comparison, follow the Arc import work, or tell us what your Arc setup looks like.',
        links: [['Compare browsers', '/compare'], ['Follow issue #80', repo + '/issues/80'], ['See the roadmap', '/roadmap']],
      }],
      ['sources', [
        arcSource,
        ['Hune next to other browsers, with sources per column', '/compare'],
        ['Issue #80, import from Arc', repo + '/issues/80'],
        ['Issue #76, history from Chromium browsers (v1.1)', repo + '/issues/76'],
      ]],
    ],
  },

  'hune-v1': {
    title: 'Hune v1.',
    description: 'The first public version of Hune, a private browser for Windows built on Gecko: what is in it, what is not yet, and how to try it.',
    tag: 'Announcement',
    body: [
      // TODO(owner): the release date, the version number on the day (1.0.0 or a signed 1.0.1, see gecko/docs/release-v1.md),
      // and the download link. Until then this post is a draft: not in the sitemap, noindex.
      ['lede', 'Hune v1 is out. It is the first public version of Hune, a desktop browser for Windows built on Gecko, the engine behind Firefox, with an interface of its own. It is open source, it asks for no account, and it starts private.'],
      ['p', 'Hune (/yn/) is the top of the mast, the small platform high above the deck where you see furthest. This post says what v1 is, what it is not yet, who made it possible, and how to try it today.'],

      ['h', 'Why Hune exists'],
      ['p', 'Most of a working day happens in a browser. We wanted one that feels calm to live in, respects the person using it, and does not ask for trust it has not earned. Four principles shaped every choice in v1.'],
      ['checks', [
        ['Fast and frugal', 'Low memory, a responsive interface, nothing loaded that is not needed. Every performance claim is measured before it is published.'],
        ['Beautiful', 'A designed interface, not a default one. Day and night are designed as equals.'],
        ['Useful', 'Features that change daily browsing, not a checklist.'],
        ['Private', 'Tracking blocked by default. Your data stays on your device.'],
      ]],
      ['p', 'Hune did not start on Gecko. Its first prototype ran on Servo, a young engine written in Rust. Servo could not yet play adaptive video, hold a video call or play protected content, and a browser that fails on the sites you use every day is not one you can switch to. So Hune moved to Gecko, through Floorp’s open-source tree, and kept its own interface on top. Nothing in it comes from Microsoft or Google: no WebView2, no Chromium Embedded Framework.'],
      ['quote', 'Every performance claim is measured before it is published. That rule shaped this post too.'],

      ['h', 'What is in v1'],
      ['p', 'Hune’s interface starts from how a day of browsing actually goes: many tabs, a few contexts, and moments where you want nothing but the page.'],
      ['art', 'window', 'Original illustration of the Hune window, with tabs in folders, the space switcher and the page as an inset card.'],
      ['p', 'Your tabs run down the side, in folders you name. Hidden tabs are throttled, idle ones sleep and give their memory back, and one page shows what each tab and extension costs.'],
      ['p', 'Spaces give you one place for work and one for the rest. Each has its own colour, and can keep its own cookies and sign-ins. Essentials, the sites you always need, stay in every space.'],
      ['p', 'Compact mode is one shortcut away. Ctrl+B hides the tab list, or the top bar too, and the page takes the whole window. Move the pointer to the edge and the list slides back over the page.'],
      ['p', 'Day and night are both designed: light sand by day, a dark desert at dusk by night, or follow your system. Split view, a command palette on Ctrl+K and mods round it out. Firefox extensions run as they are, and mods restyle the interface or any site with a CSS file, managed in settings. The interface speaks 12 languages.'],

      ['h', 'Private before you change a setting'],
      ['p', 'Privacy you have to switch on is privacy most people never get. Hune starts from the other end.'],
      ['art', 'shield', 'Hune’s defaults, from the first launch.'],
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
      ['p', 'A new browser is only worth it if your old one comes along. The welcome tour lists the browsers it finds on your PC and offers to import from them.'],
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
      ['memory'],

      ['h', 'Signed releases'],
      ['p', 'Every release comes with a manifest, hune-release.json, that lists each file with its size and SHA-256, signed with an Ed25519 key. Hune checks the signature and the files before it shows or installs an update. No account and no identifier are sent with the check.'],
      ['art', 'signed', 'How a Hune update is checked before it is installed.'],
      // TODO(owner): say whether the installer itself is code-signed on release day (SignPath, issues #2 and #3).
      // If it is not, add: "Windows SmartScreen may ask before the first install."

      ['h', 'What is not in v1'],
      ['p', 'A first version is also a list of what it does not do yet. Here is ours, plainly.'],
      ['fit', {
        yesTitle: 'In v1',
        noTitle: 'Not yet',
        yes: [
          'Windows, with an installer that needs no admin rights',
          'Vertical tabs, folders, spaces, compact mode, split view',
          'Day and night themes',
          'Strict tracking protection, uBlock Origin offered',
          'Import from Firefox and Chromium browsers',
          'Signed releases',
        ],
        no: [
          'History import from Chrome and other Chromium browsers: v1.1',
          'macOS and Linux: after v1',
          'Sync between devices: none planned for now',
          'User scripts: mods (CSS) exist, user scripts come later',
          'Arc’s sidebar import: a possible addition after v1 ({issue #80|' + repo + '/issues/80})',
        ],
      }],

      ['h', 'What comes next'],
      ['p', 'v1 is a start line. The next steps are public, as issues in the v1.1 milestone, and anyone can follow them or join in.'],
      ['checks', [
        ['History from Chromium browsers', 'Bring history over from Chrome, Edge and the others, checked on real profiles. {Issue #76|' + repo + '/issues/76}.'],
        ['Feedback without telemetry', 'A Send feedback entry in the menu that sends only what you choose: the Hune version and your system, nothing else. {Issue #24|' + repo + '/issues/24}.'],
        ['Sleeping tabs settings', 'Choose how long tabs wait before they sleep and which sites never sleep, and see the memory they give back. {Issue #33|' + repo + '/issues/33}.'],
        ['Accessibility pass', 'Keyboard use, screen readers and contrast, checked on every Hune page. {Issue #31|' + repo + '/issues/31}.'],
        ['Profile backup and export', 'Keep a copy of your profile, or move it to another PC, without a sync service. {Issue #25|' + repo + '/issues/25}.'],
        ['User scripts', 'Per-site scripts next to the CSS mods, once they have a permission model. {Issue #26|' + repo + '/issues/26}.'],
      ]],
      // TODO(owner): check the v1.1 milestone on release day; drop the items that moved.
      ['p', 'Further out, after v1: macOS and Linux, import checked on more real profiles, and memory measured on Windows with tabs asleep. Each one lands when it is checked, not before.'],

      ['h', 'Thank you'],
      ['p', 'Hune stands on other people’s work. Gecko and Firefox, by Mozilla and its contributors. Floorp, by Ablaze, whose open-source tree Hune’s interface is built on. uBlock Origin, by Raymond Hill. Every project in our {third-party notices|' + repo + '/blob/main/THIRD-PARTY-NOTICES.md} made this version possible.'],
      ['p', 'Thank you to the first outside contributor, whose native review of the Korean pages landed before v1, and to everyone who tested the candidates and told us what broke.'],
      // TODO(owner): name the people you want to thank, with their consent.

      ['h', 'How to try it'],
      ['steps', [
        ['Download the installer', 'Hune v1 for Windows x64, from the release page.'],
        ['Install it, no admin rights needed', 'By default Hune installs for your user only. A first dialog offers to install it for everyone instead.'],
        ['Follow the welcome tour', 'Pick day or night, a search engine, your first spaces, and import from the browsers it finds.'],
        ['Tell us what breaks', 'Open an issue on GitHub. Hune sends no usage data, so your reports are how we learn.'],
      ]],
      // TODO(owner): check the download link on release day (download.state 'live' in content/site.js points at the latest release).
      ['cta', {
        title: 'Try Hune v1.',
        text: 'Open source, for Windows. No account, no telemetry.',
        links: [['Download', repo + '/releases/latest'], ['Read the code', repo], ['See the roadmap', '/roadmap']],
      }],
      ['sources', [
        ['Hune next to other browsers, measured and sourced', '/compare'],
        ['Outgoing connections', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/connections.md'],
        ['Releases and updates', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/releases.md'],
        ['Light by default', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/light.md'],
      ]],
    ],
  },
};

export const text = { en };

// Words a reader reads, for the reading time (a link counts by its label)
const words = (v) => {
  if (typeof v === 'string') return v.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').split(/\s+/).filter(Boolean).length;
  if (Array.isArray(v)) return v.reduce((n, x) => n + words(x), 0);
  if (v && typeof v === 'object') return Object.entries(v).reduce((n, [k, x]) => n + (k === 'links' || k === 'source' ? 0 : words(x)), 0);
  return 0;
};
const readable = (body) => body.filter(([t]) => t !== 'sources' && t !== 'art').map(([, ...v]) => v);
const minutes = (body) => Math.max(1, Math.round(words(readable(body)) / 230));

export const localePosts = (locale = defaultLocale) =>
  posts.map((p) => {
    const t = text[locale]?.[p.slug] ?? text[defaultLocale][p.slug];
    return { ...p, ...t, minutes: minutes(t.body) };
  });
export const bySlug = (slug, locale = defaultLocale) => localePosts(locale).find((p) => p.slug === slug);
