// The live preview of the home page (components/sections/LiveDemo.js): its spaces, its sample sites and its captions.
// Colours, icons and the look of each purpose are the browser's own (gecko/browser-features/chrome/common/hune-spaces/looks.ts).
// Every caption states something the repository shows; `proof` says where. No figure is a measurement: the tracker counts
// belong to sample sites and the page says so.
export const COLORS = [
  ['dusk', '#E0763A', 'Dusk'], ['rose', '#D2697D', 'Rose'], ['ochre', '#C8962C', 'Ochre'], ['sage', '#6F9A6B', 'Sage'],
  ['teal', '#2F9A92', 'Teal'], ['sky', '#4C8CC4', 'Sky'], ['violet', '#8C7BD6', 'Violet'], ['ink', '#7A6A58', 'Ink'],
];

export const SPACE_ICONS = {
  home: 'M4.5 11 12 5l7.5 6v8.5h-15zM10 19.5v-5h4v5',
  briefcase: 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16',
  book: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H18v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 1 7.5 18H18',
  gust: 'M3 15c4-5 8-5 12-2s5 2 6 1M3 19c4-3 8-3 12-1M7 9c3-3 6-3 9-1',
  leaf: 'M5 19C5 11 11 5 19 5c0 8-6 14-14 14zM5 19l8-8',
  star: 'm12 4 2.3 4.9 5.4.6-4 3.7 1.1 5.3L12 15.8l-4.8 2.7 1.1-5.3-4-3.7 5.4-.6z',
  code: 'm9 8-4 4 4 4M15 8l4 4-4 4M13 6l-2 12',
  coffee: 'M5 9.5h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.3a2.2 2.2 0 0 1 0 4.4H16M8.5 4.5v2M11.5 4.5v2',
};

export const spaces = [
  {
    id: 'personal', name: 'Personal', icon: 'home', color: '#E0763A', cur: 'notes',
    tabs: [
      { id: 'notes', title: 'Field notes', url: 'fieldnotes.example/day-12', page: 'journal', hue: '#D9713A', blocked: 3 },
      { id: 'gazette', title: 'The Evening Dune', url: 'eveningdune.example', page: 'news', hue: '#A8485E', blocked: 14 },
      { id: 'trail', title: 'Trail map', url: 'trails.example/ridge-loop', page: 'route', hue: '#8A6534', blocked: 5 },
      { id: 'tides', title: 'Tide table', url: 'tides.example/west-bay', page: 'tides', hue: '#3D7F8C', blocked: 2 },
    ],
  },
  {
    id: 'work', name: 'Work', icon: 'briefcase', color: '#4C8CC4', cur: 'board',
    tabs: [
      { id: 'board', title: 'Sprint board', url: 'board.example/sprint-9', page: 'board', hue: '#3F74A8', blocked: 4 },
      { id: 'brief', title: 'Launch brief', url: 'docs.example/launch-brief', page: 'brief', hue: '#5B6FB8', blocked: 1 },
      { id: 'reviews', title: 'Reviews', url: 'code.example/reviews', page: 'list', hue: '#4B6B5A', blocked: 0 },
    ],
  },
  {
    id: 'studies', name: 'Studies', icon: 'book', color: '#8C7BD6', cur: 'stars',
    tabs: [
      { id: 'stars', title: 'Star atlas', url: 'atlas.example/summer', page: 'stars', hue: '#6B5BBE', blocked: 2 },
      { id: 'essay', title: 'Essay draft', url: 'write.example/on-wind', page: 'essay', hue: '#9A6A36', blocked: 1 },
    ],
  },
];

export const captions = {
  space: { title: 'Spaces', text: 'One for work, one for the rest. Each keeps its own tabs and colour, and can keep its own sign-ins.', proof: 'hune-spaces/index.ts' },
  colour: { title: 'Colour', text: 'Pick a colour in the space card and the whole window takes it.', proof: 'hune-spaces/dialog.ts, theme/sidebar.css' },
  drag: { title: 'Tabs', text: 'They run down the side. Drag one to where you want it.', proof: 'hune-tabs/drop.ts' },
  address: { title: 'Address bar', text: 'Finds a page you already have open. Nothing you type goes to a search engine until you press Enter.', proof: 'prefs/hune.js: browser.search.suggest.enabled false' },
  shield: { title: 'Trackers', text: 'Strict tracking protection is on from the start. The shield counts what it stopped.', proof: 'prefs/hune.js: browser.contentblocking.category strict; hune-site/index.ts' },
  sleep: { title: 'Sleeping tabs', text: 'Idle tabs fall asleep after the delay you set and give their memory back. A click wakes them.', proof: 'hune-tabs/sleep.ts, pages/settings.js' },
  compact: { title: 'Compact mode', text: 'Ctrl+B, and the tabs step aside for the page. Reach for the edge and they come back beside it.', proof: 'theme/compact.css, hune-theme/peek.ts, prefs/sidebar.js: hune.compact.sidebarMode push' },
  night: { title: 'Day and night', text: 'Light sand by day, a dark desert after sunset. Every screen is drawn for both.', proof: 'theme/tokens.css' },
};
