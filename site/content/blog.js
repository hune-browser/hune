// Posts for /blog. Plain content, no MDX.
// Structure: `posts` holds what does not depend on the language (slug, visual, date, reading time, draft);
// `text[locale][slug]` holds the words. To add a language, add a locale key under `text` (and a route prefix);
// a post missing in a locale falls back to English.
//
// A body is a list of blocks:
//   ['h', text] heading, ['p', text] paragraph, ['note', text] aside,
//   ['memory'] memory bars drawn from content/compare.js (no number is typed here),
//   ['diagram', name] an original SVG diagram from components/BlogDiagram.js.
// A link inside text is written {label|/path}.
//
// Rules: no performance claim that is not in content/compare.js; no invented dates, quotes or other browsers'
// features; facts about Hune come from content/features.js, content/compare.js and the roadmap.

export const defaultLocale = 'en';

export const posts = [
  { slug: 'arc-is-closing', visual: 'arc', date: '2026-12-09', minutes: 4 },
  { slug: 'spaces-and-folders', visual: 'spaces', date: '2026-12-09', minutes: 3 },
  { slug: 'private-by-default', visual: 'shield', date: '2026-12-09', minutes: 3 },
  { slug: 'how-we-measure-memory', visual: 'gauge', date: '2026-12-09', minutes: 3 },
  { slug: 'hune-v1', visual: 'mast', date: '2026-12-09', minutes: 1, draft: true },
];

const en = {
  'arc-is-closing': {
    title: 'Arc is closing. Where to go next.',
    description: 'Arc stops at the end of December 2026. How to choose a new browser, and what Hune plans for people coming from Arc.',
    tag: 'Switching',
    body: [
      ['p', 'Arc is closing at the end of December 2026. If it is your daily browser, you have a few weeks to pick a new one and take your bookmarks and habits with you.'],
      // TODO(owner): confirm the exact closing date and wording before publishing. /compare cites 2026-12-22 (TechCrunch, 2026-10-22).
      ['h', 'What to look for in a replacement'],
      ['p', 'Start from what you use every day, not from a feature list. For most people coming from Arc it comes down to four questions.'],
      ['diagram', 'choose'],
      ['h', 'The alternatives'],
      ['p', 'Arc’s own successor is Dia, from the same company. Other options include Zen and Firefox (both on Gecko), and Chrome, Edge and Brave (all Chromium). Rather than repeat their features here and risk getting one wrong, we keep one table with a source for every cell: {Hune next to the others|/compare}.'],
      ['h', 'Where Hune stands'],
      ['p', 'Hune is a browser built on Gecko, with a vertical tab list, spaces and folders, tracker blocking on by default and no telemetry. It is pre-release: there is no public build yet, and {the roadmap|/roadmap} shows what is done and what is next. If you need something to install today, Hune is not it yet.'],
      ['h', 'Importing from Arc'],
      ['p', 'An Arc import is planned, not built. Hune already plans to import from Firefox and from Chromium browsers; reading Arc’s own export is a separate piece of work that we track in the open. We will say so here, and in the changelog, the day it exists.'],
      // TODO(owner): link issue #80 once its public URL is settled, and update this post when the import ships.
      ['note', 'Until then, export your bookmarks from Arc as a file and keep them: any browser can read them back in.'],
      // TODO(owner): verify that Arc can export bookmarks to a file. Not confirmed from an official page.
    ],
  },
  'spaces-and-folders': {
    title: 'What spaces and folders are.',
    description: 'Two ways to keep a lot of tabs calm: spaces for the big split, folders for the small one.',
    tag: 'Explainer',
    body: [
      ['p', 'A browser with forty tabs is a drawer with no dividers. Hune gives you two dividers, one large and one small.'],
      ['diagram', 'spaces'],
      ['h', 'Spaces'],
      ['p', 'A space is a set of tabs of its own: one for work, one for the rest. Each space has its own colour, and can keep its own cookies and sign-ins. Essentials, the sites you always need, stay in every space.'],
      ['h', 'Folders'],
      ['p', 'Your tabs run down the side, in folders you name. A folder groups the tabs of one job, one trip or one topic.'],
      ['h', 'Compact mode'],
      ['p', 'When you want the page and nothing else, Ctrl+B hides the tab list, or the top bar too. Move the pointer to the edge and the list slides back over the page.'],
      ['note', 'Arc users will recognise the idea. Importing an Arc layout into Hune is planned, not built; see {the Arc post|/blog/arc-is-closing}.'],
    ],
  },
  'private-by-default': {
    title: 'Private by default.',
    description: 'What Hune does, and does not do, before you change a single setting.',
    tag: 'Explainer',
    body: [
      ['p', 'Privacy that you have to switch on is a privacy most people never get. Hune starts from the other end.'],
      ['diagram', 'private'],
      ['h', 'What is already on'],
      ['p', 'Hune blocks trackers by default. It sends no usage data. There is no account to create and no sync service.'],
      ['h', 'What stays apart'],
      ['p', 'Spaces can keep their own cookies and sign-ins, so work and the rest do not mix.'],
      ['h', 'What is not claimed'],
      ['p', 'Hune is pre-release. We do not claim that it makes you anonymous, and the figures on {the compare page|/compare} are a snapshot, not a verdict. What Hune sends, and when, is written down in {the documentation|/docs#privacy}.'],
      ['note', 'Found a claim without a source? {Open an issue|https://github.com/hune-browser/hune/issues}.'],
    ],
  },
  'how-we-measure-memory': {
    title: 'How we measure memory.',
    description: 'The method behind the memory figures on the compare page, with the numbers and their limits.',
    tag: 'Measures',
    body: [
      ['p', 'Every browser is measured on one PC, with the same local pages and one throwaway profile each. Five rounds are interleaved and the median is kept. The figures below are the ones on {the compare page|/compare}; nothing here is a final result.'],
      ['h', 'What is counted'],
      ['p', 'Memory is the private working set of every process of the browser, on small local pages. Chrome and Edge may freeze background tabs and count shared memory differently, so the comparison is not strictly like for like.'],
      ['memory'],
      ['h', 'How to read it'],
      ['p', 'Hune is ahead of Zen and Firefox on memory. Chrome and Edge use less memory than Hune at idle and with ten tabs. We say so on the compare page and repeat it here.'],
      ['note', 'One PC, a video call open: a snapshot, not a verdict. The full method is in bench-browsers.md in the repository.'],
    ],
  },
  'hune-v1': {
    title: 'Hune v1',
    description: 'A short note on the first public version of Hune.',
    tag: 'Announcement',
    body: [
      ['p', 'Draft. This announcement is a placeholder and is not published yet.'],
      // TODO(owner): write the announcement when v1 ships (version, date, download link, what is in, what is not).
      ['p', 'Until v1 is out, {the roadmap|/roadmap} and {the changelog|/changelog} are the current source of truth.'],
    ],
  },
};

export const text = { en };

export const localePosts = (locale = defaultLocale) =>
  posts.map((p) => ({ ...p, ...(text[locale]?.[p.slug] ?? text[defaultLocale][p.slug]) }));
export const bySlug = (slug, locale = defaultLocale) => localePosts(locale).find((p) => p.slug === slug);
