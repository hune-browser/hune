// Posts for /blog. Plain content, no MDX.
// `posts` holds what does not depend on the language (slug, dates, draft, header motif); `text[locale][slug]` holds the
// words. To add a language, add a locale key under `text` (and a route prefix); a post missing in a locale falls back to
// English. Reading time is counted from the words, never typed. The first post of `posts` is featured on the index.
//
// Each post has one cover, drawn by components/blogArt.js (`motif`), inline on the card and the post, and rendered to
// public/blog/<slug>-og.png (the share card) by scripts/render-blog.mjs.
//
// Voice: we, plain sentences, what we did and saw. Every claim carries its proof: a source link, a measurement of ours
// (content/compare.js, gecko/docs, a commit), or a figure the reader can check.
//
// A body is a list of blocks, drawn by components/BlogBody.js:
//   ['p', text]                          a paragraph
//   ['h', text]                          a section heading (h2), with an anchor
//   ['h3', text]                         a sub-heading
//   ['ul', [text, ...]]                  a bulleted list
//   ['points', [[title, text], ...]]     a numbered list with a bold lead per item
//   ['callout', { kind, title, text }]   kind: 'tip' | 'note' | 'warn'
//   ['keyfacts', { title, items }]       the TL;DR box, each line with its source
//   ['quote', { text, cite, href }]      a quotation from a source; { text, pull: true } sets a line of the post large
//   ['steps', [[title, text, tag]]]      numbered step cards
//   ['choose', [[who, pick, why]]]       which kind of browser fits whom
//   ['next', [[title, text, href]]]      next-step link cards
//   ['timeline', [[iso, title, text]]]   dated steps; the last one is marked
//   ['figure', { name, label, alt, caption }]  a drawing from components/blogArt.js
//   ['table', { head, rows, caption }]   a table
//   ['compare', { columns, rows, verdicts }]  one card per browser (columns: compare.js ids, Hune first); rows are
//                                        [compare.js row label, short label], read from content/compare.js (nothing
//                                        retyped); verdicts[id] is one line per browser, each fact in the post
//   ['minibars', { title, unit, items, caption }]  a few values from elsewhere, each given with its source
//   ['downloads', [[label, href, note]]] files to download
//   ['code', { title, text }]            a snippet with a copy button
// Inline text: {label|/path} is a link, **text** is bold.
//
// SEO: `seoTitle` is the <title> (under 60 characters), `description` the meta description (under 160). The FAQ is
// shown as-is and repeated in the page's FAQPage data, so both always say the same thing.
//
// Rules: no performance claim that is not in content/compare.js or a measurement linked in the post; no invented
// dates, quotes, prices or other browsers' features. Facts about another browser come from its maker's own page,
// linked where the fact is stated and listed in `sources`. Every link in `L` below was opened on 2026-12-09.

import { repo } from '../components/links.js';
export const defaultLocale = 'en';

// Newest first; on the same day, the order here decides (the first one is featured on the index)
export const posts = [
  { slug: 'switch-from-chrome-to-hune', date: '2026-12-22', updated: '2026-12-22', motif: 'crossing', related: ['how-to-organize-browser-tabs', 'arc-browser-closing-alternatives'] },
  { slug: 'how-to-organize-browser-tabs', date: '2026-12-09', updated: '2026-12-09', motif: 'tabs', related: ['arc-browser-closing-alternatives'] },
  { slug: 'arc-browser-closing-alternatives', date: '2026-12-09', updated: '2026-12-22', motif: 'calendar', related: ['how-to-organize-browser-tabs'] },
];

// Drafts are listed (with their badge) only in development; a built site keeps them out of the index, the feed and the
// sitemap. Their page is still built, with noindex, so a preview link can be shared.
export const listed = (p) => !p.draft || process.env.NODE_ENV !== 'production';

// Primary sources, read on 2026-12-09
const L = {
  arc: 'https://arc.net/', // the timeline, the export, what Dia imports
  farewell: 'https://arc.net/farewell', // The Browser Company's announcement: "We've decided to sunset Arc on December 22, 2026."
  dia: 'https://www.diabrowser.com/', // by The Browser Company of New York, macOS and Windows, free download
  chromium: 'https://www.chromium.org/chromium-projects/', // the open-source projects behind Google Chrome
  gecko: 'https://developer.mozilla.org/en-US/docs/Glossary/Gecko', // Mozilla's engine, used in Firefox
  braveCore: 'https://github.com/brave/brave-core', // customizing Chromium to make the Brave browser
  zenRepo: 'https://github.com/zen-browser/desktop', // a Firefox-based browser, MPL-2.0
  zen: 'https://zen-browser.app/', // workspaces, split view
  firefoxTabs: 'https://www.firefox.com/en-US/features/vertical-tabs/', // vertical tabs in the sidebar (right-click the toolbar, or Settings > General > Browser layout), panel collapses, "simple tab grouping in each window", collapse groups
  firefoxGroups: 'https://www.firefox.com/en-US/firefox/137.0/releasenotes/', // tab groups: "drag a tab onto another, pause until you see a highlight, then drop"; "Groups can be named, color-coded, and are always saved"
  chromeTabs: 'https://blog.google/products-and-platforms/products/chrome/new-chrome-productivity-features/', // vertical tabs, 2026-04-07
  chromeHelp: 'https://support.google.com/chrome/answer/2391819?hl=en&co=GENIE.Platform%3DDesktop', // Manage tabs in Chrome (computer): groups (name, colour, collapse, closed groups kept, synced), Show Tabs Vertically, pinned tabs
  chromeMemory: 'https://support.google.com/chrome/answer/12929150?hl=en', // Memory Saver: "Chrome deactivates tabs that you aren't currently using", reloads on return, "Always keep these sites active"
  edgeTabs: 'https://explore.microsoft.com/en-gb/edge/features/vertical-tabs', // vertical tabs; Ctrl+Shift+, switches layouts
  edgeWorkspaces: 'https://support.microsoft.com/en-us/edge/getting-started-with-microsoft-edge-workspaces', // Edge 144+, signed in with a Microsoft or Azure AD account, Windows 10/11 or macOS; sync
  edgeSleep: 'https://support.microsoft.com/en-us/edge/learn-about-performance-features-in-microsoft-edge', // sleeping tabs after two hours by default, adjustable, "Always keep these sites active"
  vivaldiTabs: 'https://help.vivaldi.com/desktop/tabs/tab-bar/', // the tab bar on any side of the window
  mpl: 'https://www.mozilla.org/en-US/MPL/2.0/', // the licence text
};
// Hune's own proofs, in the public repository
const H = {
  features: `${repo}/blob/gecko/gecko/FEATURES.md`, // spaces (icon, colour, own container, snapshots), folders that sleep when folded, Essentials, sleeping tabs (grey favicon, moon), Today / Earlier
  shortcuts: `${repo}/blob/gecko/gecko/docs/shortcuts.md`, // Ctrl+B compact mode, Ctrl+Alt+Right/Left, Ctrl+1 to 9, right-click the space bar for snapshots
  light: `${repo}/blob/gecko/gecko/docs/light.md`, // hune.tabs.autoUnload (gecko branch, since 2026-12-07): 30 min unused, or one tab per 30 s unused for a minute above 1.5 GB; keeps history, scroll position and form data; low-memory unloading; sites that never sleep
  importer: `${repo}/blob/main/gecko/hune/chrome/pages/import.js`, // what each browser brings, the CSV step and the file deletion, extension list in Settings, Import, "nothing is sent anywhere"
  core: `${repo}/blob/main/gecko/hune/chrome/modules/HuneImportCore.mjs`, // AMO_EQUIVALENTS (extensions with a version on addons.mozilla.org), per-browser notes
  importDoc: `${repo}/blob/main/gecko/docs/arc-import.md`, // section 7: the other browsers
  tabsPr: `${repo}/pull/285`, // open tabs, pinned tabs, named groups from Chromium browsers; ships in 1.0.4
  arcImport: `${repo}/blob/v1.0.3/gecko/docs/arc-import.md`, // Hune 1.0.3: what the Arc import reads and brings (section 4), and what was not verified (section 5)
};
const issue = (n) => `${repo}/issues/${n}`;
const ARC = '/blog/arc-browser-closing-alternatives';

const en = {
  'how-to-organize-browser-tabs': {
    title: 'How to keep 50 tabs under control: spaces, folders and sleeping tabs.',
    seoTitle: 'How to organize browser tabs when you have too many',
    description: 'Too many tabs? A method that works in any browser: spaces, tab groups, vertical tabs and sleeping tabs, each from its maker’s docs. Then how Hune does it.',
    lead: 'Count your open tabs. If the number has two digits and you could not say what half of them are for, we have been there: a strip so crowded the titles were gone, and the one page we needed buried among forty we did not. This is the method that got us out, step by step, in the browser you already use. Then, since we make a browser, how Hune does it, and where it does not.',
    tag: 'Guide',
    alt: 'A stack of three coloured tab panels at dusk, the front one showing a folder, tabs and sleeping tabs, with loose tabs drifting into it.',
    body: [
      ['keyfacts', { title: 'The short version', items: [
        '**Split by context first**: one space, window or workspace for work, one for home, one for the research rabbit hole of the week. Edge calls them Workspaces, and they need a signed-in Microsoft account ({Edge|' + L.edgeWorkspaces + '}).',
        '**Then group what belongs together.** Chrome’s tab groups take a name and a colour and collapse to a label ({Chrome|' + L.chromeHelp + '}); Firefox’s can be named and colour-coded ({Firefox|' + L.firefoxGroups + '}).',
        '**Put tabs down the side** once the titles stop fitting: Firefox, Chrome and Edge all offer vertical tabs ({Firefox|' + L.firefoxTabs + '}, {Chrome|' + L.chromeHelp + '}, {Edge|' + L.edgeTabs + '}).',
        '**Let idle tabs sleep.** Chrome’s Memory Saver and Edge’s sleeping tabs free up resources from tabs you are not using, and both keep a list of sites that stay awake ({Chrome|' + L.chromeMemory + '}, {Edge|' + L.edgeSleep + '}).',
        'In **Hune**, spaces (each with its colour, and its own cookies if you want), folders, Essentials, compact mode and sleeping tabs are built in. It runs on Windows only for now, with no sync ({what it does|' + H.features + '}).',
      ] }],
      ['p', 'A tab is a promise to your future self: read this, answer that, compare those two. One promise is easy to keep. Fifty is a pile of notes with no folder, and every new one makes the others harder to find.'],
      ['p', 'In a strip along the top, every new tab squeezes the rest. Past a few dozen, ours were down to their icons, and a row of identical icons tells you nothing. So we stopped trying to remember and started sorting.'],
      ['quote', { pull: true, text: 'A tab is a promise to your future self. Fifty of them is a pile of notes with no folder.' }],
      ['figure', { name: 'pile', label: 'Before and after', alt: 'Left, a crowded strip of tabs over a heap of tabs; right, the same tabs in three coloured columns named Work, Home and Research, each with a folder and some tabs asleep. One tab is orange on both sides.', caption: 'The same tabs, twice. The one you were looking for is orange on both sides; only on the right can you find it.' }],

      ['h', 'Three piles we all know'],
      ['p', 'Before any method, look at where your tabs come from. Ours fell into three piles, and yours probably will too.'],
      ['points', [
        ['Work', 'The project you are on: a document, a tracker, a chat, the mail, the page someone shared in a meeting. You need them all day, and you need them together.'],
        ['Home', 'The bank, a recipe, a parcel to track, the holiday you are half booking. Each one matters for ten minutes a week, and none of them belongs next to work.'],
        ['The rabbit hole', 'You wanted one review of a laptop. Now there are twelve reviews, three shops, an old forum thread and a spreadsheet. This pile grows fastest, and it is the one to close once the question is answered.'],
      ]],
      ['p', 'Mixing the three is what hurts. Work buries the recipe; the rabbit hole buries the work. So the first step is not a feature. It is a split.'],

      ['h', 'The method, in any browser'],
      ['p', 'You do not need a new browser for this. Here is what works in the one you have, with each maker’s own page linked so you can check the details.'],
      ['steps', [
        ['Split by context', 'One place per pile. In Microsoft Edge, Workspaces group the tabs of a task and open from the top left of the window; they need Edge 144 or later and a signed-in Microsoft account ({Edge Workspaces|' + L.edgeWorkspaces + '}). In any browser, one window per pile does the same job with no feature at all.', 'Day one'],
        ['Group what belongs together', 'Inside each pile, group the tabs of one job. In Chrome, right-click a tab, choose Add tab to group, then New group; name it, pick a colour, and collapse it so only its name or coloured circle shows ({Chrome help|' + L.chromeHelp + '}). In Firefox, drag a tab onto another, pause until you see a highlight, and drop; groups can be named and colour-coded ({Firefox release notes|' + L.firefoxGroups + '}).', 'Day one'],
        ['Move the tabs down the side', 'A list down the side has room for each title, where a crowded strip shows icons. In Firefox, right-click the toolbar to turn the sidebar on, or switch in Settings, General, Browser layout ({Firefox|' + L.firefoxTabs + '}). In Chrome, right-click the tab strip and choose Show Tabs Vertically ({Chrome help|' + L.chromeHelp + '}). In Edge, Ctrl+Shift+Comma switches between the two layouts ({Edge|' + L.edgeTabs + '}).', 'Day one'],
        ['Pin the few you always use', 'Mail, calendar, the team chat. In Chrome, pinned tabs are smaller and show only the site’s icon ({Chrome help|' + L.chromeHelp + '}), so they stop competing with everything else.', 'Day two'],
        ['Let the rest sleep', 'Chrome’s Memory Saver deactivates tabs you are not using and reloads them when you come back ({Chrome|' + L.chromeMemory + '}). Edge puts background tabs to sleep after two hours of inactivity by default, and you can change the delay ({Edge|' + L.edgeSleep + '}). Both keep a list of sites that are always active: put your music and your calls there.', 'Day two'],
        ['Close with a rule, not with guilt', 'Once a week, every tab outside a group gets a choice: join a group, become a bookmark, or close. If you cannot say why a tab is open, that is your answer.', 'Every Friday'],
      ]],
      ['callout', { kind: 'tip', title: 'The rule that did the most for us', text: 'A tab with no group gets one week. No feature fixed our pile on its own; that rule did, and the groups made it easy to keep.' }],

      ['h', 'Vertical tabs or horizontal tabs?'],
      ['p', 'This one starts arguments, so here is our honest take: it depends on how many tabs you keep and how wide your screen is.'],
      ['table', {
        head: ['', 'Tabs along the top', 'Tabs down the side'],
        rows: [
          ['Titles', 'Shrink as you add tabs', 'One per line, with room to read'],
          ['Room taken', 'A strip of height', 'A column of width, which Firefox and Chrome can collapse'],
          ['Best with', 'A few tabs, a narrow window', 'Many tabs, a wide screen'],
          ['Habit', 'Familiar', 'Takes a few days to get used to'],
        ],
        caption: 'Our take, not a measurement. Collapsing the side column: {Firefox|' + L.firefoxTabs + '}, {Chrome|' + L.chromeHelp + '}.',
      }],
      ['p', 'Our rule of thumb: if you can still read every title along the top, stay there. If you cannot, the side is where tabs become readable again. Firefox, Chrome and Edge all switch back in a click or a shortcut, so the experiment costs you nothing.'],

      ['h', 'How Hune does it'],
      ['p', 'We make Hune, a Windows browser built on Gecko, the engine behind Firefox. We built the same ideas in, so they are there from the first launch. Here is each one, and where it is written down.'],
      ['figure', { name: 'spaces', label: 'Spaces in Hune', alt: 'Three coloured tiles named Work, Home and Research, each with a folder and tabs; a row of Essentials above is linked to all three; the Work tile is marked own cookies.', caption: 'Essentials stay in every space; each space keeps its own tabs, folders and colour, and can keep its own cookies. From {FEATURES.md|' + H.features + '}.' }],
      ['h3', 'Spaces'],
      ['p', 'A space is a pile with a name. Creating one asks what it is for, then a name, an icon (16 of Hune’s own) and a colour (8 to choose from). The window takes the colour, and it glides when you switch ({FEATURES.md|' + H.features + '}).'],
      ['p', 'A space can also keep its own cookies and sign-ins, in a container of its own. Your work sign-ins stay in the work space; the rest of your browsing does not carry them.'],
      ['p', 'To switch, scroll or click the switcher at the bottom of the tab list, press Ctrl+Alt+Right or Ctrl+Alt+Left, or Ctrl+1 to Ctrl+9 for a space by its number ({shortcuts|' + H.shortcuts + '}).'],
      ['h3', 'Folders and Essentials'],
      ['p', 'Tabs run down the side, in folders you name. Fold a folder and its tabs go to sleep with it. Essentials are the few sites you want everywhere, mail or calendar for instance: pinned tiles that stay in every space ({FEATURES.md|' + H.features + '}).'],
      ['p', 'New tabs sit under Today, older ones under Earlier, and old sleeping tabs fold away under “Earlier · n asleep”, unless they live in a folder.'],
      ['h3', 'Compact mode'],
      ['p', 'Ctrl+B hides the tab list, or the top bar too, and the page takes the whole window. Move the pointer to the edge and the list slides back over the page. A page that uses Ctrl+B itself, for bold in an editor, keeps it ({shortcuts|' + H.shortcuts + '}).'],
      ['h3', 'Sleeping tabs'],
      ['figure', { name: 'sleep', label: 'A tab asleep', alt: 'Three pages in a row: open; asleep, faded, with a moon; then back, with the same scroll position and the same half-typed field.', caption: 'Asleep, a tab keeps its history, scroll position and form data ({light.md|' + H.light + '}). In the list, its icon turns grey, with a small moon.' }],
      ['p', 'A tab you have not used for 30 minutes goes to sleep. When Hune as a whole holds more than 1.5 GB of memory, it goes further: every 30 seconds, one more tab left unused for a minute goes to sleep. Never the tab in front, a tab playing sound, holding a call or showing picture-in-picture, or a site you asked to keep awake. And when Windows runs low on memory, the tabs used least recently sleep first ({light.md|' + H.light + '}).'],
      // TODO(owner): light.md's Windows plan (step 4) checks that scroll position and a half-filled form come back after a
      // sleep; confirm it on the RC before publishing. The claim rests on gBrowser.discardBrowser keeping both.
      ['p', 'Asleep, a tab gives its memory back and keeps its place: its history, where you had scrolled, and what you had typed in a form are there when you click it ({light.md|' + H.light + '}).'],
      ['p', 'Some sites should never sleep. List them in Settings, Tabs & spaces, or click Keep this site awake on the memory page, which also shows what each tab and extension costs ({light.md|' + H.light + '}).'],
      ['callout', { kind: 'note', title: 'No figure yet', text: 'We have not published how much memory sleeping tabs give back on Windows. We will once we have measured it properly, and we will say so here and on {the compare page|/compare}.' }],

      ['h', 'Your rabbit hole, start to finish'],
      ['p', 'Here is the laptop hunt from earlier, in Hune. Open a Research space and give it a colour you will not confuse with work. Make one folder per question: reviews, shops, that forum thread.'],
      ['p', 'Once the question is answered, save a snapshot of the space’s tabs (right-click the space bar), then close them. If the question comes back a month later, open the snapshot: the tabs return asleep, and each one wakes when you click it ({FEATURES.md|' + H.features + '}, {shortcuts|' + H.shortcuts + '}).'],
      ['p', 'Work keeps its space all week, home keeps its own, and nothing from the rabbit hole spills into either.'],
      ['quote', { pull: true, text: 'Sorting beats remembering. Give every tab a place, and the pile stops growing.' }],

      ['h', 'Where Hune does not fit, yet'],
      ['p', 'We would rather you hear the limits from us.'],
      ['ul', [
        '**Windows only.** Hune v1 runs on Windows; macOS and Linux come after v1 ({compare page|/compare}).',
        '**No sync, no phone.** There is no sync service, and none is planned for now. If you need your groups on several devices, Chrome syncs tab groups across the devices where you are signed in ({Chrome help|' + L.chromeHelp + '}), and Edge keeps Workspaces up to date across devices with sync on ({Edge|' + L.edgeWorkspaces + '}).',
        '**The Arc import is experimental.** It reads Arc’s spaces, pinned tabs and folders, but was tested on hand-made files only: check what came over ({our Arc post|' + ARC + '} has the details).',
        '**A first version.** v1 is Hune’s first public build, with everything that implies.',
      ]],

      ['h', 'Next steps'],
      ['next', [
        ['Compare browsers', 'Tabs, spaces and sleeping tabs, cell by cell, with sources.', '/compare'],
        ['Follow the work', 'What is done, what comes next.', '/roadmap'],
      ]],
      ['p', 'Try the method for a week in the browser you use today. If you try Hune, tell us what your tabs still get wrong in {an issue|' + repo + '/issues}.'],
    ],
    faq: [
      ['How do I organize too many browser tabs?', 'Split them by context first (work, home, research), then group the tabs of each job, move the list down the side once titles stop fitting, pin the few you always use and let the rest sleep. Once a week, close or bookmark anything outside a group.'],
      ['Are vertical tabs better than horizontal tabs?', 'With many tabs on a wide screen, usually: each title gets a line of its own. With a few tabs or a narrow window, a strip along the top takes less room. Firefox, Chrome and Edge all let you switch, so try a week of each.'],
      ['What are browser spaces?', 'Separate sets of tabs for separate parts of your life, such as work and home. Edge calls them Workspaces ({Edge|' + L.edgeWorkspaces + '}). In Hune, each space has its own colour and icon, and can keep its own cookies and sign-ins.'],
      ['Do many open tabs slow down my computer?', 'Open tabs hold memory and can keep working in the background, which is why browsers put idle ones to sleep: Chrome’s Memory Saver deactivates tabs you are not using ({Chrome|' + L.chromeMemory + '}), and Edge’s sleeping tabs free up resources ({Edge|' + L.edgeSleep + '}). How much it matters depends on the sites.'],
      ['What is a sleeping tab?', 'A tab the browser has unloaded to give its memory back, while keeping it in your list. In Hune it shows a grey icon and a small moon, and wakes when you click it. Edge calls them sleeping tabs; Chrome’s Memory Saver does a similar job.'],
      ['Will a sleeping tab lose my place?', 'In Hune, no: a sleeping tab keeps its history, scroll position and form data. Chrome says an inactive tab reloads automatically when you go back to it ({Chrome|' + L.chromeMemory + '}). For sites that must never sleep, such as music or calls, Hune, Chrome and Edge each keep a list of sites to leave awake.'],
      ['How do I make a tab group in Chrome or Firefox?', 'In Chrome, right-click a tab, choose Add tab to group, then New group, and give it a name and a colour ({Chrome|' + L.chromeHelp + '}). In Firefox, drag a tab onto another, pause until you see a highlight, and drop ({Firefox|' + L.firefoxGroups + '}).'],
      ['Does Hune sync tabs between devices?', 'No. Hune runs on Windows only for now, and there is no sync service, none planned for now. Its spaces, folders and sleeping tabs stay on your PC.'],
    ],
    cta: { text: 'Hune has spaces, folders and sleeping tabs built in, from the first launch.', link: ['Discover Hune', '/'] },
    sources: [
      ['Vertical tabs and tab groups in Firefox, firefox.com', L.firefoxTabs],
      ['Firefox 137 release notes: tab groups, firefox.com', L.firefoxGroups],
      ['Manage tabs in Chrome (computer), Google Chrome Help', L.chromeHelp],
      ['Customize Chrome performance (Memory Saver), Google Chrome Help', L.chromeMemory],
      ['Vertical tabs in Microsoft Edge, microsoft.com', L.edgeTabs],
      ['Getting started with Microsoft Edge Workspaces, Microsoft Support', L.edgeWorkspaces],
      ['Performance features in Microsoft Edge (sleeping tabs), Microsoft Support', L.edgeSleep],
      ['What Hune adds: tabs, spaces, folders, Essentials (FEATURES.md)', H.features],
      ['Hune’s shortcuts: compact mode, spaces, snapshots (shortcuts.md)', H.shortcuts],
      ['Light by default: sleeping tabs and sites that never sleep (light.md)', H.light],
      ['Hune next to other browsers, with sources per column', '/compare'],
      ['Issue #80, import from Arc', issue(80)],
    ],
  },

  'arc-browser-closing-alternatives': {
    title: 'Arc is shutting down. Where to go next.',
    seoTitle: 'Arc browser shutting down? Alternatives and how to move',
    description: 'Arc stops working on 22 December 2026. What stops, how to export your data, what to look for in an Arc alternative, and how to move.',
    lead: 'On 22 December 2026, the browser a lot of us opened first every morning stops working. We read the farewell line by line, checked every alternative against its own pages, and wrote down what we found: what ends, what you can still save, and where to go next.',
    tag: 'Switching',
    alt: 'A desk calendar showing 22 December 2026, the day Arc stops working, with Arc’s logo on its page and the sun setting behind a dune.',
    body: [
      ['keyfacts', { title: 'The short version', items: [
        'Arc stops working on macOS and Windows on **22 December 2026**. Accounts are deactivated and personal data is deleted within 30 days ({arc.net|' + L.arc + '}).',
        'Until then, **Arc can export all of your data** from its settings, and open tabs can be saved as a list of links ({arc.net|' + L.arc + '}).',
        'The Browser Company’s successor is **Dia**, free for macOS and Windows, and it imports Arc’s data ({Dia|' + L.dia + '}, {the announcement|' + L.farewell + '}).',
        'Arc’s signature, **tabs down the side**, is now in Firefox, Chrome and Edge ({Firefox|' + L.firefoxTabs + '}, {Chrome|' + L.chromeTabs + '}, {Edge|' + L.edgeTabs + '}).',
        'Hune, our Gecko browser for Windows, has tabs down the side and spaces, and has had an **experimental Arc import** since 1.0.2. It was tested on hand-made files, not on a real signed-in Arc, so export from Arc and check what came over before you rely on it ({what it does|' + H.arcImport + '}).',
      ] }],
      ['p', 'The news came the way most news does now: a farewell page, a calm tone, and one sentence that does not leave much room for hope.'],
      ['quote', { text: 'We’ve decided to sunset Arc on December 22, 2026.', cite: 'The Browser Company, A farewell to Arc', href: L.farewell }],
      ['p', 'So we did what we do with any claim: we went to the source. We read {arc.net|' + L.arc + '} and {the announcement|' + L.farewell + '} line by line, then checked what each alternative says on its own pages. Some of it is good news. Some of it is a deadline.'],

      ['h', 'What happens, and when'],
      ['p', 'Three dates. Two are already behind us.'],
      ['timeline', [
        ['2026-10-22', 'No new accounts', 'New Arc accounts can no longer be created. The latest version of Arc adds an option to export all of your data.'],
        ['2026-11-23', 'Arc Search winds down', 'On iOS and Android, Browse for Me and the other AI features are turned off, and you can no longer sign in or sync tabs.'],
        ['2026-12-22', 'Arc stops working', 'Arc stops working on macOS and Windows. Arc accounts are deactivated, and their personal data is deleted within 30 days.'],
      ]],
      ['p', 'As endings go, this one is tidy: a date, an export, a named successor. Most software does not say goodbye this politely.'],
      ['p', 'It still taught us something. A browser you live in holds years of small decisions, and the company that runs it decides how long it lasts.'],
      ['quote', { pull: true, text: 'A browser you live in holds years of small decisions. The company that runs it decides how long it lasts.' }],
      ['callout', { kind: 'warn', title: 'Export first, decide later', text: 'Whatever you choose next, export your data while Arc still opens. Arc’s export is a feature of Arc: once Arc stops working, it is gone too.' }],

      ['h', 'Why the end of Arc matters'],
      ['figure', { name: 'sidebar', label: 'Tabs down the side', alt: 'A tall tile with a list of tabs down its left edge, one of them marked in orange.', caption: 'Arc made tabs down the side feel normal. That habit is the part that survives.' }],
      ['p', 'Arc changed what we expect from a browser. Tabs ran down the side. Spaces kept work away from everything else. Pinned tabs and folders turned a pile of pages into something closer to a desk.'],
      ['p', 'The good news is that the ideas are everywhere now. {Firefox|' + L.firefoxTabs + '} has vertical tabs, {Chrome|' + L.chromeTabs + '} added them in April 2026, {Edge|' + L.edgeTabs + '} has them, and {Vivaldi|' + L.vivaldiTabs + '} will put its tab bar on any side of the window you like.'],
      ['p', 'The bad news is that none of them will bring back your setup: which site lived in which space, what you pinned, which folder held the tabs you swore you would read later. That is the part worth planning for.'],

      ['h', 'Seven questions we ask any browser'],
      ['figure', { name: 'checklist', label: 'Seven questions', alt: 'A tile with seven ticked lines; the fifth, import, is marked in orange.', caption: 'We ask all seven of every browser, ours included. The fifth, import, is the hard one when you leave Arc.' }],
      ['p', 'No browser wins every line, and anyone who says otherwise is selling one. (So are we. Read on with that in mind.)'],
      ['points', [
        ['Engine', 'The browsers here are built on {Chromium|' + L.chromium + '} (Chrome, Edge, {Brave|' + L.braveCore + '}, Vivaldi, and Arc itself) or on {Gecko|' + L.gecko + '}, Mozilla’s engine (Firefox, {Zen|' + L.zenRepo + '}, Hune). The engine decides which extension store you use and whose code runs under every page.'],
        ['Privacy', 'What does it block before you touch a setting? What does it send home, and can you turn that off? Read its privacy notice, not its landing page.'],
        ['Tab model', 'A vertical list, a strip along the top, or both? Folders, groups, pinned tabs? Try a week with your real tabs, not a demo with five.'],
        ['Spaces', 'Can you split work from the rest? Does each space keep its own cookies and sign-ins, or only its own tabs?'],
        ['Import', 'What comes over: bookmarks, history, passwords, open tabs, extensions? Arc’s own layout (spaces, pinned tabs, folders) is the hard part. Check whether a browser reads it, or only the Chromium basics.'],
        ['Price', 'Free, paid, or free with paid extras? If it costs nothing, how does the company behind it pay its people?'],
        ['Who runs it', 'A company, a foundation, a small team? Is the code open? What happens to your data, and your setup, if it stops?'],
      ]],

      ['h', 'Which kind of browser fits you?'],
      ['p', 'Four kinds of Arc users kept coming up when we talked this through. Here is where each would probably land, and what that rests on.'],
      ['choose', [
        ['You loved Arc exactly as it was', 'Dia', 'Same team as Arc. It imports Arc’s passwords, bookmarks, history, extensions, spaces and folders, on macOS and Windows ({arc.net|' + L.arc + '}, {Dia|' + L.dia + '}).'],
        ['You want the lightest browser we measured', 'Chrome or Edge', 'They used the least memory and started fastest in {our measurements|/compare}, and both now have vertical tabs ({Chrome|' + L.chromeTabs + '}, {Edge|' + L.edgeTabs + '}).'],
        ['You are on a Mac and like Firefox’s engine', 'Zen or Firefox', '{Zen|' + L.zen + '} has workspaces and split view; {Firefox|' + L.firefoxTabs + '} has vertical tabs and tab groups. Both run on macOS ({compare page|/compare}).'],
        ['You are on Windows and want private by default', 'Hune', 'Trackers blocked from the first launch, no telemetry, open source, tabs down the side ({compare page|/compare}). Its Arc import is experimental: check it against your export ({what it does|' + H.arcImport + '}).'],
      ]],

      ['h', 'Arc browser alternatives, side by side'],
      ['p', 'If you want Arc’s way of working with the least friction, start with {Dia|' + L.dia + '}. It comes from the same team.'],
      ['p', '{arc.net|' + L.arc + '} says Dia keeps vertical tabs, spaces (now called Profiles), pinned tabs, folders (now nestable tab groups) and split view. It also brings over your passwords, history, tabs, folders, bookmarks and extensions.'],
      ['p', 'Dia runs on macOS and Windows and is a free download. {The announcement|' + L.farewell + '} adds that the features you use in Arc are free in Dia, and that its AI is optional.'],
      ['p', 'For everyone else we keep one table where every cell has a source: {the compare page|/compare}. Here is the short version. {Link to it|#comparison} if you quote it.'],
      ['compare', {
        columns: ['hune', 'arc', 'zen', 'firefox', 'chrome'],
        rows: [['Vertical tabs', 'Vertical tabs'], ['Spaces', 'Spaces'], ['Import from other browsers', 'Import'], ['Tracker and ad blocking by default', 'Blocking by default'], ['Windows, macOS, Linux', 'Windows, macOS, Linux']],
        verdicts: {
          hune: 'Tabs down the side and spaces, trackers blocked from the first launch. Windows only, with an experimental Arc import.',
          arc: 'Stops working on 22 December 2026. Dia, from the same team, carries on ({arc.net|' + L.arc + '}).',
          zen: 'Firefox’s engine, with workspaces and folders. Pre-release builds for all three systems.',
          firefox: 'Vertical tabs and tab groups on all three systems. Blocks trackers by default, not ads.',
          chrome: 'Vertical tabs since April 2026, and among the lightest we measured ({compare page|/compare}).',
        },
      }],
      ['p', '“Unclear” means the page we read did not say, so we did not guess. Spot something out of date? {Open an issue|' + repo + '/issues} and we will fix it, with the source.'],

      ['h', 'Where Hune fits, and where it does not'],
      ['p', 'We make Hune, so take this section with the salt it deserves. We have tried to keep it boring and true.'],
      ['p', 'Hune is a Windows browser built on {Gecko|' + L.gecko + '}, the engine behind Firefox, with an interface of its own. Tabs run down the side, in folders you name. Spaces keep work apart, each with its own colour, and can keep their own cookies and sign-ins.'],
      ['p', 'Trackers are blocked from the first launch, uBlock Origin is offered in the welcome tour, and no usage data is sent. The code is open under the {MPL-2.0|' + L.mpl + '}, and there is no account.'],
      ['p', 'It does not fit yet if you are on a Mac (Hune is Windows only for now), if you need tabs synced across devices (there is no sync service, and none is planned for now), if you need your Arc layout back without checking (the Arc import is experimental), or if you rely on extensions that exist only for Chrome. And Hune v1 is a first version, with everything that implies.'],
      ['callout', { kind: 'note', title: 'On a Mac?', text: 'Then Hune is not your answer yet. Look at {Dia|' + L.dia + '}, {Zen|' + L.zen + '} or {Firefox|' + L.firefoxTabs + '} first, and come back when Hune runs on macOS.' }],

      ['h', 'How to move from Arc to another browser'],
      ['figure', { name: 'move', label: 'Arc to Hune', alt: 'Arc’s logo in one tile, an orange arrow, Hune’s logo in another tile.', caption: 'Export from Arc first. Everything else can wait a day; that cannot.' }],
      ['p', 'Arc is built on Chromium, and Hune already imports from Chromium browsers: bookmarks, history, and passwords through a CSV file. Check that your history came over before you remove the old browser.'],
      ['p', 'Hune also reads Arc itself, as an **experimental** import, since Hune 1.0.2. On Windows it looks for Arc in its Store package folder. It brings bookmarks, history and passwords (through a CSV file) the way it does for other Chromium browsers, and it reads Arc’s sidebar file, `StorableSidebar.json`, to bring your spaces (name and colour, up to six), Favorites as pinned tabs of the first space, pinned tabs of each space, and folders as folded groups, one level deep ({what it does|' + H.arcImport + '}).'],
      ['callout', { kind: 'warn', title: 'Experimental: export first, then check', text: 'We tested the Arc import on hand-made files and on one sidebar we made ourselves, not on a real Arc install with signed-in spaces. Space colours may not come over, Arc’s icons are not brought, and the spaces row is offered only when Hune finds the sidebar file ({what it does|' + H.arcImport + '}). Keep your Arc export, and compare what came over with it before you rely on it.' }],
      ['steps', [
        ['Export everything from Arc', '{arc.net|' + L.arc + '} says Arc’s latest version can export all of your data, from its settings, and that open tabs can be saved as a list of links. Do it while Arc still opens, and keep the files somewhere you back up.', 'Before 22 December'],
        ['Install Hune and follow the tour', 'Pick day or night, a search engine and your first spaces. The tour finds the browsers on your computer, Arc included when Hune sees its profile, and offers to import from them. Choose Arc and read what each row says.', 'Day one'],
        ['Bring passwords over last', 'If Arc lets you export passwords to a file, do it just before you import. Hune reads the file and then offers to delete it: it holds every password in clear text.', 'Day one, last'],
        ['Check your spaces against your export', 'Open each Hune space next to what you exported from Arc. Fix by hand what did not come over: a colour, an icon, a missing tab. Arc spaces beyond the sixth are not brought as spaces.', 'First week'],
        ['Keep Arc’s export until you are sure', 'Once Hune holds what you need, delete the passwords file. Keep the rest until you stop reaching for something that is not there.', 'Until you are sure'],
      ]],
      // TODO(owner): confirm from an official Arc page that Arc can export passwords to a CSV file, and what format
      // its "export all of your data" option writes (and whether Hune can read it, for example bookmarks as HTML).
      ['p', 'Arc’s words map onto Hune’s like this, when the import works as designed. Spaces stay spaces. Favorites become pinned tabs of the first space. Pinned tabs become pinned tabs of their space, and folders become folded groups, one level deep. Split View is still split view: drag a tab onto the page. Air Traffic Control has no equivalent in v1.'],

      ['h', 'Next steps'],
      ['p', 'Arc ends on 22 December 2026. Whatever you pick, export before that day. Then:'],
      ['next', [
        ['Export your Arc data', 'From Arc’s settings, while it still opens.', L.arc],
        ['Compare the browsers', 'Every cell sourced against each browser’s own pages.', '/compare'],
      ]],
      ['p', 'If you try Hune, tell us what you miss from Arc in {an issue|' + repo + '/issues}. It decides what we build next.'],
    ],
    faq: [
      ['When does Arc stop working?', 'On 22 December 2026, on macOS and Windows, according to {arc.net|' + L.arc + '}. Arc accounts are deactivated that day, and their personal data is deleted within 30 days. On iOS and Android, Arc Search lost sign-in, tab sync and its AI features on 23 November 2026.'],
      ['Can I still use Arc after 22 December 2026?', 'No. {arc.net|' + L.arc + '} says Arc for macOS and Windows stops working on that day, and Arc accounts are deactivated. Plan the move before then.'],
      ['Can I still export my data from Arc?', 'Yes, until 22 December 2026. {arc.net|' + L.arc + '} says the latest version of Arc can export all of your data, from its settings, and that open tabs can be saved as a list of links. The export is a feature of Arc itself, so it goes when Arc stops working.'],
      ['What happens to my bookmarks, passwords and history?', 'They stay inside Arc, and Arc stops working on 22 December 2026, so export them before. Dia, Arc’s successor, says it brings over Arc’s passwords, history, tabs, folders, bookmarks and extensions. Other browsers read Chromium data to different degrees: check what each one imports before you rely on it.'],
      ['What should I look for in an Arc browser alternative?', 'Seven things: the engine, what it blocks by default and what it sends home, the tab model, spaces, what it imports, the price, and who runs it. Ask them of every candidate, Hune included, and try a week with your real tabs.'],
      ['Does Hune import from Arc?', 'Yes, as an experimental import since Hune 1.0.2, on Windows. It brings bookmarks, history and passwords (through a CSV export), and reads Arc’s sidebar file for spaces, Favorites, pinned tabs and folders. It was tested on hand-made files, not on a real signed-in Arc, so export from Arc first and check what came over ({what it does|' + H.arcImport + '}).'],
      ['Is Hune free and open source?', 'Yes. Hune is free, its code is open under the {MPL-2.0|' + L.mpl + '}, and it asks for no account.'],
      ['Does Hune run on a Mac?', 'Not yet. Hune v1 runs on Windows only; macOS and Linux come after v1.'],
      ['What is Dia?', 'The Browser Company’s successor to Arc, made by the same team. {Dia’s site|' + L.dia + '} says it is available for macOS and Windows and free to download; {arc.net|' + L.arc + '} says it keeps Arc’s main features and brings over Arc’s data.'],
      ['Arc vs Dia: what changes?', 'Both come from The Browser Company. Per {its announcement|' + L.farewell + '}, Dia was built from the ground up to meet today’s security standards, the browser features you use in Arc are free in Dia, and its AI is optional. Spaces become Profiles and folders become nestable tab groups, according to {arc.net|' + L.arc + '}. Arc stops working on 22 December 2026; Dia carries on.'],
    ],
    cta: { text: 'Hune keeps tabs down the side and spaces apart, and blocks trackers from the first launch.', link: ['Discover Hune', '/'] },
    sources: [
      ['A farewell to Arc, arc.net (timeline, export, Dia)', L.arc],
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
      ['What the Arc import brings, and what is unverified (arc-import.md, Hune 1.0.3)', H.arcImport],
      ['Issue #80, import from Arc', issue(80)],
      ['Issue #76, checking the history import on real Chromium profiles', issue(76)],
    ],
  },
  'switch-from-chrome-to-hune': {
    title: 'From Chrome to Hune without losing your tabs.',
    seoTitle: 'Switch from Chrome to Hune: bring your tabs and data',
    description: 'How to move from Chrome to Hune on Windows: bookmarks, history, open and pinned tabs, tab groups and passwords come over; cookies do not. Step by step.',
    lead: 'Leaving a browser is easy. Leaving it with forty tabs open, six of them pinned and three in a group you named last spring, is the part people put off. This is how the move to Hune works on Windows, step by step: what comes over, what does not, and what we have not checked yet.',
    tag: 'Switching',
    alt: 'A row of coloured tabs on a dotted path crossing the dunes toward a tile that carries Hune’s two strokes, under a pale morning sun.',
    body: [
      ['keyfacts', { title: 'The short version', items: [
        'Hune imports from **Chrome, Edge, Brave, Vivaldi and Opera**: bookmarks with their folders, and history ({the importer|' + H.importer + '}).',
        '**Since Hune 1.0.4**, it also brings the tabs you had open: pinned tabs stay pinned, and named tab groups become folders, folded ({pull request #285|' + H.tabsPr + '}).',
        '**Passwords come through a file** you export from the browser. On Windows that is always the case, and Hune offers to delete the file once it has read it ({the importer|' + H.importer + '}).',
        '**Cookies do not come over**, so you sign in to your sites again ({the importer|' + H.importer + '}).',
        'Everything is read on your computer and written into your Hune profile. Nothing is sent anywhere, and the temporary copies are deleted ({the importer|' + H.importer + '}).',
      ] }],
      ['p', 'A browser is where your small decisions pile up: the tabs you keep for later, the pages you pinned so they stop moving, the passwords you stopped typing years ago. Moving them is what makes people stay on a browser they no longer like.'],
      ['p', 'We wanted that move to cost an afternoon at most. So we built the import to bring the things you would miss first, and to say plainly what it leaves behind.'],
      ['figure', { name: 'carry', label: 'The move, in one look', alt: 'Two tiles. The left one, titled comes over, lists ticked lines. The right one, titled stays behind, lists dotted circles, the first of them marked in orange.', caption: 'What crosses and what stays. The orange one, cookies, is the one you will notice on day one: you sign in again.' }],

      ['h', 'What you need before you start'],
      ['ul', [
        'Hune on Windows. It does not run on macOS or Linux yet ({the compare page|/compare}).',
        'Your old browser still installed. Hune reads its files on your computer and writes into your Hune profile only.',
        'A few minutes for the passwords file, if you want your passwords.',
      ]],

      ['h', 'The move, step by step'],
      ['p', 'Hune offers the import in its welcome tour on first launch, and again in Settings, Import, so nothing here is a one-time chance. The steps are the same in both places.'],
      ['steps', [
        ['Export your passwords, if you want them', 'Chrome’s password export is in Settings, Passwords, Export passwords, and it writes a .csv file ({the importer|' + H.importer + '}). Hune has to ask for that file: on Windows, Chrome and Edge lock their saved passwords so that other programs cannot read them directly. Save the file somewhere you will find it, and keep in mind it holds every password in clear text.', 'Before you install'],
        ['Install Hune and open the tour', 'The tour finds the browsers on your computer. It puts your default browser first, then the ones you used most recently, and the first is already chosen ({the importer|' + H.importer + '}). Pick Chrome, or your own.', 'Day one'],
        ['Choose what to bring', 'A row per kind of data: bookmarks, history, open tabs, passwords and form data when the browser has some. Tick what you want. The open tabs row needs Hune 1.0.4 or later.', 'Day one'],
        ['Bring the passwords last', 'Tick passwords and run the import. A button then asks for the file you exported. Hune tells you how many passwords were added and how many updated, and offers a button to delete the file. Press it.', 'Day one, last'],
        ['Look at the extensions in Settings', 'In Settings, Import, Hune lists the extensions it found in your browser. For the ones that have a version on addons.mozilla.org, it ticks the box, and nothing installs until you confirm. The rest are greyed, with the reason ({the importer|' + H.importer + '}).', 'Day one'],
        ['Sign in again', 'Hune does not bring cookies from Chromium browsers. The first visit to each site you use asks you to sign in. Your password manager, if it is in the list above, makes that a few clicks.', 'First day'],
      ]],

      ['h', 'What happens to your tabs'],
      ['p', 'This part is new in Hune 1.0.4. Chrome keeps your open tabs in session files in its profile. Hune reads copies of them, in a temporary folder it deletes after, and logs no address or title ({pull request #285|' + H.tabsPr + '}).'],
      ['figure', { name: 'groups', label: 'Tabs, before and after', alt: 'Left, a strip of tabs with two pinned ones and a coloured group. Right, the same tabs down the side of Hune: two pinned, a folded folder, and the other tabs asleep.', caption: 'Pinned tabs stay pinned and a named group becomes a folded folder. The tabs sleep until you click them. A drawing with invented tabs.' }],
      ['ul', [
        '**Open windows only.** Hune takes the normal windows still open when you last used the browser, in the order of the windows and their tabs ({pull request #285|' + H.tabsPr + '}).',
        '**Pinned tabs stay pinned.** They go to the pinned row of the tab list.',
        '**Named tab groups become folders.** Each one comes in folded, under the name you gave it. Chrome groups tabs the same way, with a name and a colour ({Chrome help|' + L.chromeHelp + '}), but Hune’s folders do not keep the colour.',
        '**Every tab comes in asleep.** It loads when you click it, so importing forty tabs does not open forty pages at once ({pull request #285|' + H.tabsPr + '}).',
        '**Only web pages.** Addresses that start with http, https, ftp or file come over; internal pages of the old browser do not.',
        '**At most 300 tabs.**',
      ]],
      ['callout', { kind: 'note', title: 'If a row says the tabs cannot be read', text: 'Two cases are spelled out on the row. If the browser encrypts its session, Hune says so and brings nothing. If the files could not be read, it says to close the browser and try again. We never show “done” with zero tabs.' }],

      ['h', 'What comes over, and what does not'],
      ['table', {
        head: ['', 'Comes over', 'Good to know'],
        rows: [
          ['Bookmarks', 'Yes', 'With their folders, from the bar and from other bookmarks.'],
          ['History', 'Yes', 'Pages without a visit are not imported.'],
          ['Open tabs', 'Yes, since 1.0.4', 'Asleep, pinned ones pinned, at most 300.'],
          ['Tab groups', 'Named ones, as folded folders', 'Colours and saved groups are not kept. A group with no name opens as ordinary tabs.'],
          ['Passwords', 'Through a .csv file', 'On Windows, always. Delete the file afterwards.'],
          ['Extensions', 'A short list, with your confirmation', 'From addons.mozilla.org. The others are listed, greyed.'],
          ['Cookies', 'No', 'You sign in again.'],
        ],
        caption: 'From the importer’s own notes, in {import.js|' + H.importer + '}, and from {pull request #285|' + H.tabsPr + '}.',
      }],
      ['p', 'On extensions: Chrome’s extensions are not Firefox’s. Hune checks the ones it found against a short list of well-known ones that have a version on addons.mozilla.org, among them uBlock Origin, Bitwarden, 1Password and Dark Reader ({the importer|' + H.core + '}). An extension that is not on that list is shown, but cannot be installed from there.'],

      ['h', 'Where it falls short'],
      ['p', 'We would rather you hear this from us.'],
      ['ul', [
        '**Not tried on every real profile.** The tab import was tested on hand-made profiles and session files, and by a Windows check on a hand-made Chrome profile. We have not yet checked it on real installs of each browser, and we have not confirmed whether current versions encrypt their sessions ({pull request #285|' + H.tabsPr + '}).',
        '**Edge workspaces and collections, Vivaldi workspaces and stacks, and Opera workspaces are not kept.** Their tabs come over; the structure around them does not ({pull request #285|' + H.tabsPr + '}).',
        '**Hune stays on Windows for now.** macOS and Linux come after ({the compare page|/compare}).',
        '**No sync.** Nothing keeps your tabs in step between devices, and none is planned for now.',
      ]],
      ['p', 'If something you rely on does not cross, tell us in {an issue|' + repo + '/issues}, with the browser and its version. It decides what we fix next.'],

      ['h', 'Next steps'],
      ['next', [
        ['Download Hune', 'Free, for Windows, with no account.', '/download'],
        ['See how Hune compares', 'Cell by cell, each with its source.', '/compare'],
      ]],
    ],
    faq: [
      ['Can I move from Chrome to Hune without losing my tabs?', 'Yes, from Hune 1.0.4. The importer reads the tabs open in your Chrome windows and brings them in asleep, with pinned tabs pinned and named tab groups as folded folders. It takes at most 300 tabs. See {pull request #285|' + H.tabsPr + '} for the details.'],
      ['Does Hune import Chrome bookmarks and history?', 'Yes. Bookmarks come with their folders, and history comes over, except pages that have no visits ({the importer|' + H.importer + '}).'],
      ['How do I move my Chrome passwords to Hune?', 'Export them from Chrome (Settings, Passwords, Export passwords, a .csv file), then choose that file when Hune asks for it. On Windows this is always how it works. Hune then offers to delete the file, which holds every password in clear text ({the importer|' + H.importer + '}).'],
      ['Do I stay signed in to my sites after the move?', 'No. Cookies do not come over from Chromium browsers, so you sign in to each site once more ({the importer|' + H.importer + '}).'],
      ['Do my Chrome extensions work in Hune?', 'Some have a version for Hune. Hune lists the extensions it finds and matches them against a short list of well-known ones that are on addons.mozilla.org, among them uBlock Origin and Bitwarden; it installs only what you confirm. A Chrome extension is not a Firefox extension, so only the ones with a version on addons.mozilla.org can be installed from there.'],
      ['Which browsers can Hune import from?', 'Chrome, Edge, Brave, Vivaldi and Opera, among the Chromium browsers; Firefox, LibreWolf, Waterfox and Zen among the Firefox family ({the importer|' + H.importer + '}). For the Chromium ones, open tabs need Hune 1.0.4.'],
      ['Is my data sent anywhere during the import?', 'No. The importer reads your old browser’s files on your computer and writes into your Hune profile. Copies it makes are temporary and deleted ({the importer|' + H.importer + '}). The only network use is installing an extension you confirmed, from addons.mozilla.org.'],
      ['Does the import change anything in Chrome?', 'No. The importer reads your old browser’s files and writes into your Hune profile ({the importer|' + H.importer + '}).'],
    ],
    cta: { text: 'Hune brings your bookmarks, history, passwords and, from 1.0.4, your open tabs, and keeps what it reads on your computer.', link: ['Discover Hune', '/'] },
    sources: [
      ['Hune’s importer: what each browser brings (import.js)', H.importer],
      ['Hune’s importer: extension matching and notes (HuneImportCore.mjs)', H.core],
      ['Pull request #285: open tabs, pinned tabs and tab groups from Chromium browsers', H.tabsPr],
      ['Import from other browsers: investigation notes (arc-import.md)', H.importDoc],
      ['Manage tabs in Chrome (computer), Google Chrome Help', L.chromeHelp],
      ['Hune next to other browsers, with sources per column', '/compare'],
    ],
  },
};

export const text = { en };

// Words a reader reads, for the reading time (a link counts by its label; URLs, dates and code do not count)
const words = (v) => {
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return 0;
    return v.replace(/\{([^|}]+)\|[^}]+\}/g, '$1').replace(/\*\*/g, '').split(/\s+/).filter(Boolean).length;
  }
  if (Array.isArray(v)) return v.reduce((n, x) => n + words(x), 0);
  if (v && typeof v === 'object') return Object.values(v).reduce((n, x) => n + words(x), 0);
  return 0;
};
const SKIP = new Set(['figure', 'code', 'downloads', 'minibars', 'compare']);
const readable = (t) => [t.lead, ...t.body.map(([type, ...v]) => (SKIP.has(type) ? (v[0]?.caption ?? '') : v)), ...t.faq];
export const wordCount = (t) => words(readable(t));
const minutes = (t) => Math.max(1, Math.round(wordCount(t) / 230));

export const localePosts = (locale = defaultLocale) =>
  posts.map((p) => {
    const t = text[locale]?.[p.slug] ?? text[defaultLocale][p.slug];
    return { ...p, ...t, minutes: minutes(t), words: wordCount(t) };
  });
export const bySlug = (slug, locale = defaultLocale) => localePosts(locale).find((p) => p.slug === slug);
