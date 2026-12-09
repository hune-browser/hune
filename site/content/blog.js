// Posts for /blog. Plain content, no MDX.
// `posts` holds what does not depend on the language (slug, dates, draft, header motif); `text[locale][slug]` holds the
// words. To add a language, add a locale key under `text` (and a route prefix); a post missing in a locale falls back to
// English. Reading time is counted from the words, never typed. The first post of `posts` is featured on the index.
//
// Each post has one header illustration, drawn by components/blogArt.js (`motif`), inline on the card and the post,
// and rendered to public/blog/<slug>-og.png (the share card) by scripts/render-blog.mjs.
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
//   ['compare', { columns, rows }]       rows of the /compare table, read from content/compare.js (nothing retyped)
//   ['measured', { set, labels, id }]    measured rows (content/bench.js), set 'warm' (normal use) or 'first'
//   ['bars', { set, label, title }]      one measured row as bars
//   ['pairs', { label, title }]          one measured row, first start against normal use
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
import { SETS, row, DATA, machine } from './bench.js';

export const defaultLocale = 'en';

export const posts = [
  { slug: 'browser-memory-startup-measured', date: '2026-12-09', updated: '2026-12-09', motif: 'stopwatch', related: ['arc-browser-closing-alternatives'], dataset: true },
  { slug: 'arc-browser-closing-alternatives', date: '2026-12-09', updated: '2026-12-09', motif: 'calendar', related: ['browser-memory-startup-measured'] },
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
  firefoxTabs: 'https://www.firefox.com/en-US/features/vertical-tabs/', // vertical tabs, tab groups
  chromeTabs: 'https://blog.google/products-and-platforms/products/chrome/new-chrome-productivity-features/', // vertical tabs, 2026-04-07
  edgeTabs: 'https://explore.microsoft.com/en-gb/edge/features/vertical-tabs', // vertical tabs
  vivaldiTabs: 'https://help.vivaldi.com/desktop/tabs/tab-bar/', // the tab bar on any side of the window
  mpl: 'https://www.mozilla.org/en-US/MPL/2.0/', // the licence text
};
// Hune's own proofs, in the public repository
const H = {
  agents: `${repo}/blob/main/AGENTS.md`, // "Every performance claim is measured before it is published."
  bench: `${repo}/blob/gecko/gecko/hune/bench-browsers-core.ts`, // the bench: pages, metrics, the JS micro-benchmark
  light: `${repo}/blob/gecko/gecko/docs/light.md`, // startup caches deleted at every start: next start 1.63 s to 1.02 s (laptop)
  prefs: `${repo}/blob/gecko/gecko/hune/prefs/hune.js`, // privacy.fingerprintingProtection = true
  jsGap: `${repo}/commit/7b4e7164c33a1770ad5362743a17565721e796b2`, // issue #89: the JS gap is JSMathFdlibm; Firefox 161 control
};
const issue = (n) => `${repo}/issues/${n}`;
const BENCH = '/blog/browser-memory-startup-measured';
const ARC = '/blog/arc-browser-closing-alternatives';

// The embeddable table of the benchmark post, from the data itself
const w = (label) => row('warm', label);
const embed = `<table>
  <caption>Five browsers on one Windows 11 PC, normal use (Hune blog, ${SETS.warm.date})</caption>
  <tr><th>Browser</th><th>Memory, idle</th><th>Memory, 10 tabs</th><th>Start to first page</th></tr>
${SETS.warm.columns.map((name, i) => (w('Memory, idle').values[i] === null ? null : `  <tr><td>${name}</td><td>${w('Memory, idle').values[i]} MB</td><td>${w('Memory, 10 tabs').values[i]} MB</td><td>${w('Start to first page').values[i]} ms</td></tr>`)).filter(Boolean).join('\n')}
</table>
<p>Source: <a href="https://hunebrowser.app${BENCH}">We measured five browsers on one PC, Hune</a></p>`;

const en = {
  'browser-memory-startup-measured': {
    title: 'We measured five browsers on one PC: memory, startup, CPU.',
    seoTitle: 'Browser memory and startup, measured on one Windows PC',
    description: 'We measured Hune, Zen, Firefox, Chrome and Edge on one Windows 11 PC: memory, start time and idle CPU, first start and normal use. Data included.',
    lead: 'On a brand new profile, our own browser sat there doing nothing and used 8.3 % of a processor core. Once it had run once, the same browser idled at 0.1 %. That gap taught us more than any ranking, so this is the story of how we measured, where Hune loses, and the one number that turned out to be a privacy setting.',
    tag: 'Measured',
    alt: 'A stopwatch with its hand stopped short of the top, the first stretch of its dial in orange.',
    body: [
      ['keyfacts', { title: 'The short version', items: [
        'In normal use (each browser had run once before), **Edge and Chrome used the least memory** at idle: 104 and 119 MB. Firefox 133 used 219 MB, Hune 287 MB, Zen 329 MB.',
        '**Chrome reached its first page fastest**, in 330 ms. Hune took 1,128 ms, Zen 1,659 ms.',
        'The first start is a different browser: Hune went from 8.3 % of a core at idle to 0.1 %, and from 1.8 s to 1.1 s to the first page, once it had run once.',
        'Hune’s slow JavaScript score comes from a fingerprinting protection we keep on: without it, 355 ms becomes 248 ms ({the measurement|' + H.jsGap + '}).',
        'One PC, five rounds per browser, medians. {Download the data|#download-the-data}.',
      ] }],

      ['h', 'Why we measured at all'],
      ['p', 'Hune has a rule: every performance claim is measured before it is published ({it is in our AGENTS.md|' + H.agents + '}). Which is a polite way of saying we were not allowed to write “light” on the website until we had numbers.'],
      ['p', 'So we wrote a small bench ({bench-browsers-core.ts|' + H.bench + '}). It starts each browser on a throwaway profile, serves it the same pages from the same PC, and reads memory, processes and processor time. Five browsers, five rounds each, and we keep the median.'],
      ['p', 'We expected to learn where Hune stood. We did not expect the most telling difference to be between a browser and itself.'],

      ['h', 'The surprise: the first start lies'],
      ['p', 'Our first table was a first start: a brand new profile, exactly what a new user gets. Hune idled at 8.3 % of a core. Zen at 9.5 %. Firefox at 12.3 %. Chrome and Edge at 0.7 %. It looked damning.'],
      ['p', 'Then we remembered what a first start does. It builds the profile, fills caches, sets things up once. Nobody lives in that browser. So we ran every browser once for 90 seconds, quit, and measured again on the same profile. We call that normal use.'],
      ['pairs', { label: 'Start to first page', title: 'Start to first page, first start against normal use' }],
      ['p', 'Every browser got faster. Hune went from 1.8 s to 1.1 s to its first page. Firefox 133 went from 2.2 s to 0.85 s. And Hune’s idle processor fell from 8.3 % of a core to 0.1 %.'],
      ['quote', { pull: true, text: 'The most telling difference we measured was between a browser and itself.' }],
      ['p', 'So, a tip for reading any browser benchmark, ours included: ask which start you are looking at. We now publish both, normal use first, on {the compare page|/compare}.'],

      ['h', 'Where Hune loses'],
      ['p', 'We make Hune, so we would love this to be the part where it wins. It is not.'],
      ['bars', { set: 'warm', label: 'Memory, idle', title: 'Memory at idle, normal use, MB (shorter is better)' }],
      ['p', 'At idle, Edge used 104 MB and Chrome 119 MB. Hune used 287 MB, about two and a half times as much. With ten small tabs open the gap narrows, 337 MB for Hune against 231 and 235 MB, but it does not close.'],
      ['p', 'Chrome also reaches its first page about three times sooner: 330 ms against Hune’s 1,128 ms.'],
      ['p', 'Firefox 133 is leaner than Hune too: 219 MB at idle, 849 ms to the first page. One caveat we owe you: that Firefox runs an older engine (133) than Hune (161), so it is not the same build. When we later measured Firefox 161 itself on the same PC, it idled at 344 MB against Hune’s 286 MB ({the issue #89 run|' + H.jsGap + '}). That was another session with three rounds for Firefox, so it stays out of the charts.'],
      ['p', 'Where Hune does fine: it beat Zen on memory and start time, used the fewest processes with ten tabs (12, against 17 for Edge and 18 for Chrome), and loaded our heavy test page fastest, in 92 ms.'],
      ['callout', { kind: 'note', title: 'Not quite like for like', text: 'Memory here is the private working set of every process, on small local pages. Chrome and Edge may freeze background tabs and count shared memory differently, as {the compare page|/compare} notes.' }],

      ['h', 'The JavaScript mystery'],
      ['p', 'One number bugged us. Our JavaScript test is seven small loops: integers, floats, arrays, objects, strings, sorting and maps. Hune took 358 ms. Zen took 241 and Firefox 253. Same engine family. Where did a hundred milliseconds go?'],
      ['p', 'The bench times each loop on its own, so we looked closer. One function stood out: Math.sin took 137 ms in Hune, against 23 ms without one setting. The setting is a privacy default: Hune turns on Firefox’s fingerprinting protection ({the pref|' + H.prefs + '}), and one of its targets, JSMathFdlibm, covers functions like Math.sin.'],
      ['minibars', {
        title: 'JavaScript test, ms, same session (shorter is better)',
        items: [['Hune', 355, true], ['Hune without JSMathFdlibm', 248], ['Firefox 161, strict mode', 378]],
        caption: 'From {the issue #89 measurement|' + H.jsGap + '}, a separate session from the charts above, which is why Hune reads 355 ms here and 358 ms there.',
      }],
      ['p', 'Turn that one target off and Hune drops from 355 ms to 248 ms. Turn on Firefox 161’s own strict privacy mode and it takes 378 ms, slower than Hune. So we kept it. It is a privacy default Hune shares with Firefox’s strict mode, and a hundred milliseconds on a synthetic loop is a price we will pay for it.'],

      ['h', 'What we are doing about it'],
      ['p', 'Start time first. While chasing slow starts we found that Hune threw away Gecko’s startup caches at every single start: a patch in the runtime we build on declared them invalid, so every start recompiled the interface from scratch. We fixed it. On the laptop we tested, the next start went from 1.63 s to 1.02 s ({the write-up|' + H.light + '}).'],
      ['p', 'Memory is next, and nothing here is a final figure. We have not yet published how much memory sleeping tabs give back on Windows; we will once we have measured it.'],
      ['p', 'When that work lands, we will run the same bench again and publish the result here, whichever way it goes.'],

      ['h', 'How we measured'],
      ['ul', [
        `**The PC.** ${machine}. One PC: a snapshot, not a verdict.`,
        '**The browsers.** ' + SETS.warm.versions.join(', ') + '. DuckDuckGo 0.183.3 joins the first start only.',
        '**The pages.** All local, the same for everyone: a start page, ten tabs, a heavy page (12,000 elements plus 3,000 added by a script, then a forced layout), and the JavaScript test (seven loops, one warm-up, the median of three).',
        '**The readings.** Memory is the private working set summed over the browser’s processes. Processor time is a share of one core, while the browser sits idle.',
        '**The rounds.** Five per browser, the median kept. Normal use: each browser first ran for 90 seconds on its profile, quit, and was then measured on that same profile.',
        '**The noise.** Six browser processes of other apps were already running on the PC, so every figure carries a little noise. Zen’s start time includes its page being loaded through the test driver.',
      ]],
      ['measured', { set: 'warm', id: 'results', labels: ['Memory, idle', 'Memory, 10 tabs', 'Processes, 10 tabs', 'Processor, idle (one core)', 'Start to first page', 'Heavy page load', 'JavaScript test'] }],
      ['p', 'The first-start table, with DuckDuckGo, and every note are on {the compare page|/compare}. The bench itself is {in the repository|' + H.bench + '}: run it on your PC and tell us what you get.'],

      ['h', 'Download the data'],
      ['p', 'Every number in this post is in two files, built from the same source as our compare page: one row per value, with the browser, its version, the metric, the unit and the condition.'],
      ['downloads', [['browser-benchmark.json', DATA.json, 'JSON, both conditions'], ['browser-benchmark.csv', DATA.csv, 'CSV, one row per value']]],
      // TODO(owner): pick a licence for the data (for example CC BY 4.0), say it here, and add it to the Dataset data.
      ['p', 'If you reuse it, please link back to this page. Or paste this table into your own post; it carries its source with it.'],
      ['code', { title: 'Embeddable table (HTML)', text: embed }],

      ['h', 'Next steps'],
      ['next', [
        ['See both tables', 'Normal use and first start, with every note.', '/compare'],
        ['Run the bench yourself', 'The same pages and readings, on your PC.', H.bench],
        ['Leaving Arc?', 'What ends on 22 December, and where to go.', ARC],
        ['Follow the work', 'Start time, memory and the rest, in the open.', '/roadmap'],
      ]],
    ],
    faq: [
      ['How much RAM does a web browser use?', 'On our test PC, in normal use with one small page open, between 104 MB (Edge) and 329 MB (Zen). With ten small tabs, between 231 MB (Chrome) and 368 MB (Zen). Real sites and extensions use more: these were small local pages.'],
      ['Which browser starts fastest?', 'Chrome, at 330 ms to the first page in normal use, then Edge (399 ms), Firefox 133 (849 ms), Hune (1,128 ms) and Zen (1,659 ms). On a brand new profile every one of them was slower.'],
      ['Is Chrome lighter than Firefox?', 'On our PC, in normal use, yes: Chrome used 119 MB at idle against 219 MB for Firefox 133, and 231 MB against 288 MB with ten tabs. Chrome ran more processes (18 against 13), and Chrome and Edge count shared memory differently, so it is not strictly like for like.'],
      ['What is a warm profile, or normal use?', 'A browser that has already run once on its profile, as yours has. We started each browser for 90 seconds, quit, then measured on the same profile. A first start also does one-time set-up work, which is why it is slower.'],
      ['Is Hune lighter than Zen and Firefox?', 'Lighter than Zen (287 against 329 MB at idle), heavier than Firefox 133 (219 MB) in normal use. In a later run on the same PC, Firefox 161, the engine version Hune uses, idled at 344 MB against Hune’s 286 MB.'],
      ['Why is Hune slower on JavaScript tests?', 'Because of a fingerprinting protection Hune turns on by default. Its JSMathFdlibm target slows functions like Math.sin: without it our test drops from 355 ms to 248 ms. Firefox 161 in strict mode took 378 ms. We keep it on.'],
      ['Can I reuse the data?', 'Yes. Download it as JSON or CSV from this page; each value carries its browser, version, metric, unit and condition. Please link back to this page.'],
      ['Why is DuckDuckGo only in the first-start table?', 'Our bench cannot drive it the way it drives the others, so we could not run it once and measure again on the same profile. It is in the first-start table on the compare page, with a note on how it was launched.'],
    ],
    cta: {
      title: 'Measure it yourself.',
      text: 'The bench is open source. Run it, send us your numbers, and we will add what we learn.',
      links: [['See both tables', '/compare'], ['Get the bench', H.bench]],
    },
    sources: [
      ['Hune next to other browsers: both tables and every note', '/compare'],
      ['The bench: bench-browsers-core.ts', H.bench],
      ['Issue #89 measurement: the JavaScript gap, Firefox 161', H.jsGap],
      ['Startup caches deleted at every start: the fix (light.md)', H.light],
      ['Hune’s privacy prefs (fingerprinting protection)', H.prefs],
      ['AGENTS.md: every performance claim is measured before it is published', H.agents],
      ['Gecko, MDN Web Docs glossary', L.gecko],
    ],
  },

  'arc-browser-closing-alternatives': {
    title: 'Arc is shutting down. Where to go next.',
    seoTitle: 'Arc browser shutting down? Alternatives and how to move',
    description: 'Arc stops working on 22 December 2026. What stops, how to export your data, what to look for in an Arc alternative, and how to move.',
    lead: 'On 22 December 2026, the browser a lot of us opened first every morning stops working. We read the farewell line by line, checked every alternative against its own pages, and wrote down what we found: what ends, what you can still save, and where to go next.',
    tag: 'Switching',
    alt: 'A calendar page for 22 December 2026, the day Arc stops working, with Arc’s logo on it.',
    body: [
      ['keyfacts', { title: 'The short version', items: [
        'Arc stops working on macOS and Windows on **22 December 2026**. Accounts are deactivated and personal data is deleted within 30 days ({arc.net|' + L.arc + '}).',
        'Until then, **Arc can export all of your data** from its settings, and open tabs can be saved as a list of links ({arc.net|' + L.arc + '}).',
        'The Browser Company’s successor is **Dia**, free for macOS and Windows, and it imports Arc’s data ({Dia|' + L.dia + '}, {the announcement|' + L.farewell + '}).',
        'Arc’s signature, **tabs down the side**, is now in Firefox, Chrome and Edge ({Firefox|' + L.firefoxTabs + '}, {Chrome|' + L.chromeTabs + '}, {Edge|' + L.edgeTabs + '}).',
        'Hune, our Gecko browser for Windows, has tabs down the side and spaces, but **does not read Arc yet**: that is planned in {issue #80|' + issue(80) + '}.',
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
        ['You want the lightest browser we measured', 'Chrome or Edge', 'They used the least memory and started fastest in {our measurements|' + BENCH + '}, and both now have vertical tabs ({Chrome|' + L.chromeTabs + '}, {Edge|' + L.edgeTabs + '}).'],
        ['You are on a Mac and like Firefox’s engine', 'Zen or Firefox', '{Zen|' + L.zen + '} has workspaces and split view; {Firefox|' + L.firefoxTabs + '} has vertical tabs and tab groups. Both run on macOS ({compare page|/compare}).'],
        ['You are on Windows and want private by default', 'Hune', 'Trackers blocked from the first launch, no telemetry, open source, tabs down the side ({compare page|/compare}). No Arc import yet.'],
      ]],

      ['h', 'Arc browser alternatives, side by side'],
      ['p', 'If you want Arc’s way of working with the least friction, start with {Dia|' + L.dia + '}. It comes from the same team.'],
      ['p', '{arc.net|' + L.arc + '} says Dia keeps vertical tabs, spaces (now called Profiles), pinned tabs, folders (now nestable tab groups) and split view. It also brings over your passwords, history, tabs, folders, bookmarks and extensions.'],
      ['p', 'Dia runs on macOS and Windows and is a free download. {The announcement|' + L.farewell + '} adds that the features you use in Arc are free in Dia, and that its AI is optional.'],
      ['p', 'For everyone else we keep one table where every cell has a source: {the compare page|/compare}. Here is the short version. {Link to it|#comparison} if you quote it.'],
      ['compare', {
        columns: ['hune', 'arc', 'zen', 'firefox', 'chrome'],
        rows: ['Vertical tabs', 'Spaces', 'Import from other browsers', 'Tracker and ad blocking by default', 'Windows, macOS, Linux'],
      }],
      ['p', '“Unclear” means the page we read did not say, so we did not guess. Spot something out of date? {Open an issue|' + repo + '/issues} and we will fix it, with the source.'],

      ['h', 'Where Hune fits, and where it does not'],
      ['p', 'We make Hune, so take this section with the salt it deserves. We have tried to keep it boring and true.'],
      ['p', 'Hune is a Windows browser built on {Gecko|' + L.gecko + '}, the engine behind Firefox, with an interface of its own. Tabs run down the side, in folders you name. Spaces keep work apart, each with its own colour, and can keep their own cookies and sign-ins.'],
      ['p', 'Trackers are blocked from the first launch, uBlock Origin is offered in the welcome tour, and no usage data is sent. The code is open under the {MPL-2.0|' + L.mpl + '}, and there is no account.'],
      ['p', 'It does not fit yet if you are on a Mac (Hune is Windows only for now), if you need tabs synced across devices (there is no sync service, and none is planned for now), if you want your Arc layout back in one click, or if you rely on extensions that exist only for Chrome. And Hune v1 is a first version, with everything that implies.'],
      ['callout', { kind: 'note', title: 'On a Mac?', text: 'Then Hune is not your answer yet. Look at {Dia|' + L.dia + '}, {Zen|' + L.zen + '} or {Firefox|' + L.firefoxTabs + '} first, and come back when Hune runs on macOS.' }],

      ['h', 'How to move from Arc to another browser'],
      ['figure', { name: 'move', label: 'Arc to Hune', alt: 'Arc’s logo in one tile, an orange arrow, Hune’s logo in another tile.', caption: 'Export from Arc first. Everything else can wait a day; that cannot.' }],
      ['p', 'Arc is built on Chromium, and Hune already imports from Chromium browsers: bookmarks, and passwords through a CSV file. History from Chromium browsers comes in v1.1.'],
      // TODO(owner): confirm on a real Arc install before publishing. As of 2026-12-09 the import page
      // (gecko/hune/chrome/pages/import.js, CHROMIUM_NAMES and chromiumSources) only lists browsers that Firefox's
      // migrators know (Chrome, Edge, Brave, Vivaldi, Opera...): Arc is not among them, so the tour would not offer it.
      // Until that is checked, the wording below says reading Arc is planned, not that it works. Issue #80.
      ['p', 'The honest catch: Arc is not on Hune’s import list yet. Reading Arc like any Chromium profile, then its spaces, pinned tabs and folders, is planned after v1, in the open, in {issue #80|' + issue(80) + '}. Until it lands, this is how we would do it.'],
      ['steps', [
        ['Export everything from Arc', '{arc.net|' + L.arc + '} says Arc’s latest version can export all of your data, from its settings, and that open tabs can be saved as a list of links. Do it while Arc still opens, and keep the files somewhere you back up.', 'Before 22 December'],
        ['Install Hune and follow the tour', 'Pick day or night, a search engine and your first spaces. If you also use Chrome, Edge, Brave or Firefox, the tour finds them and offers to import from them.', 'Day one'],
        ['Bring passwords over last', 'If Arc lets you export passwords to a file, do it just before you import. Hune reads the file and then offers to delete it: it holds every password in clear text.', 'Day one, last'],
        ['Rebuild your spaces by hand', 'One Hune space per Arc space, each with its colour and icon. Your Arc favourites become Essentials, and each set of pinned tabs becomes a folder.', 'First week'],
        ['Keep Arc’s export until you are sure', 'Once Hune holds what you need, delete the passwords file. Keep the rest until you stop reaching for something that is not there.', 'Until you are sure'],
      ]],
      // TODO(owner): confirm from an official Arc page that Arc can export passwords to a CSV file, and what format
      // its "export all of your data" option writes (and whether Hune can read it, for example bookmarks as HTML).
      ['p', 'Arc’s words map onto Hune’s like this. Spaces stay spaces. Favorites become Essentials. Pinned tabs become a folder at the top of the space, and folders stay folders (they sleep when folded). Split View is still split view: drag a tab onto the page. Air Traffic Control has no equivalent in v1.'],

      ['h', 'Next steps'],
      ['p', 'Arc ends on 22 December 2026. Whatever you pick, export before that day. Then:'],
      ['next', [
        ['Export your Arc data', 'From Arc’s settings, while it still opens.', L.arc],
        ['Compare the browsers', 'Every cell sourced against each browser’s own pages.', '/compare'],
        ['See what we measured', 'Memory, start time and processor, on one PC.', BENCH],
        ['Try Hune', 'Windows, open source, no account.', '/'],
      ]],
      ['p', 'If you try Hune, tell us what you miss from Arc in {an issue|' + repo + '/issues}. It decides what we build next.'],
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
      ['Issue #80, import from Arc', issue(80)],
      ['Issue #76, history from Chromium browsers (v1.1)', issue(76)],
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
const SKIP = new Set(['figure', 'code', 'downloads', 'measured', 'bars', 'pairs', 'minibars', 'compare']);
const readable = (t) => [t.lead, ...t.body.map(([type, ...v]) => (SKIP.has(type) ? (v[0]?.caption ?? '') : v)), ...t.faq];
export const wordCount = (t) => words(readable(t));
const minutes = (t) => Math.max(1, Math.round(wordCount(t) / 230));

export const localePosts = (locale = defaultLocale) =>
  posts.map((p) => {
    const t = text[locale]?.[p.slug] ?? text[defaultLocale][p.slug];
    return { ...p, ...t, minutes: minutes(t), words: wordCount(t) };
  });
export const bySlug = (slug, locale = defaultLocale) => localePosts(locale).find((p) => p.slug === slug);
