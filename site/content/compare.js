// Data for /compare. Facts about other browsers were checked on CHECKED against the sources listed per column.
// A cell is [level, text]: level is 'yes' | 'part' | 'no' | 'unclear' (drives the mark), text is the short wording.
// Where a claim could not be confirmed on a page read that day, the cell says "Unclear": it is never guessed.

export const CHECKED = '2026-12-08';

export const columns = [
  {
    id: 'hune', engine: 'Gecko', name: 'Hune', us: true,
    note: 'From the repository (AGENTS.md, gecko/docs, gecko/HANDOFF.md). The latest release is on GitHub.',
    sources: [
      ['AGENTS.md', 'https://github.com/hune-browser/hune/blob/main/AGENTS.md'],
      ['Connections', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/connections.md'],
      ['Light by default', 'https://github.com/hune-browser/hune/blob/gecko/gecko/docs/light.md'],
    ],
  },
  {
    id: 'firefox', engine: 'Gecko', name: 'Firefox',
    sources: [
      ['Vertical tabs and tab groups', 'https://www.firefox.com/en-US/features/vertical-tabs/'],
      ['Release notes 150 (split view)', 'https://www.firefox.com/en-US/firefox/150.0/releasenotes/'],
      ['Tracking protection', 'https://support.mozilla.org/en-US/kb/enhanced-tracking-protection-firefox-desktop'],
      ['Privacy notice', 'https://www.mozilla.org/en-US/privacy/firefox/'],
      ['Downloads', 'https://www.firefox.com/en-US/download/all/'],
    ],
  },
  {
    id: 'zen', engine: 'Gecko', name: 'Zen',
    sources: [
      ['Release notes', 'https://zen-browser.app/release-notes/'],
      ['Welcome page', 'https://zen-browser.app/welcome/'],
      ['Privacy policy', 'https://zen-browser.app/privacy-policy/'],
      ['Downloads', 'https://zen-browser.app/download/'],
      ['Repository (licence)', 'https://github.com/zen-browser/desktop'],
    ],
  },
  {
    id: 'arc', engine: 'Chromium', name: 'Arc',
    note: 'Arc stops working on 2026-12-22. Several rows come from the pages describing what carries over to Dia, its successor.',
    sources: [
      ['TechCrunch, 2026-10-22', 'https://techcrunch.com/2026/10/22/arc-browser-sunsets-december-22-as-the-browser-company-doubles-down-on-dia/'],
      ['arc.net', 'https://arc.net/'],
      ['Chromium-based browsers (Wikipedia)', 'https://en.wikipedia.org/wiki/Chromium_(web_browser)'],
    ],
  },
  {
    id: 'chrome', engine: 'Chromium', name: 'Chrome',
    sources: [
      ['Vertical tabs, Google blog, 2026-04-07', 'https://blog.google/products-and-platforms/products/chrome/new-chrome-productivity-features/'],
      ['Split view', 'https://support.google.com/chrome/answer/16971124'],
      ['Memory Saver', 'https://support.google.com/chrome/answer/12929150'],
      ['Import', 'https://support.google.com/chrome/answer/96816'],
      ['Chromium-based browsers (Wikipedia)', 'https://en.wikipedia.org/wiki/Chromium_(web_browser)'],
    ],
  },
  {
    id: 'edge', engine: 'Chromium', name: 'Edge',
    sources: [
      ['Vertical tabs', 'https://explore.microsoft.com/en-gb/edge/features/vertical-tabs'],
      ['Split screen', 'https://explore.microsoft.com/en-us/edge/features/split-screen'],
      ['Performance features (sleeping tabs)', 'https://support.microsoft.com/en-us/edge/learn-about-performance-features-in-microsoft-edge'],
      ['Chromium-based browsers (Wikipedia)', 'https://en.wikipedia.org/wiki/Chromium_(web_browser)'],
    ],
  },
  {
    id: 'brave', engine: 'Chromium', name: 'Brave',
    sources: [
      ['Features', 'https://brave.com/features/'],
      ['Memory Saver', 'https://support.brave.app/hc/en-us/articles/13383683902733-How-do-I-use-the-Memory-and-Energy-Saver-features-in-Brave'],
      ['Split view', 'https://support.brave.app/hc/en-us/articles/35087087593997-How-do-I-use-Split-view-in-Brave'],
      ['Browser privacy', 'https://brave.com/privacy/browser/'],
      ['Repository (licence, platforms)', 'https://github.com/brave/brave-browser'],
    ],
  },
  {
    id: 'vivaldi', engine: 'Chromium', name: 'Vivaldi',
    sources: [
      ['Features', 'https://vivaldi.com/features/'],
      ['Tab bar position', 'https://help.vivaldi.com/desktop/tabs/tab-bar/'],
      ['Tab features (hibernate)', 'https://help.vivaldi.com/desktop/tabs/tab-features/'],
      ['Tracker and ad blocker', 'https://help.vivaldi.com/desktop/privacy/tracker-and-ad-blocker/'],
    ],
  },
  {
    id: 'duckduckgo', engine: 'Chromium', name: 'DuckDuckGo',
    note: 'The Windows desktop browser. Its pages say little about tabs and layout, so many cells read Unclear. Its engine is not stated on its pages: the installed package contains libcef.dll (Chromium Embedded Framework), which is what the Chromium label rests on.',
    sources: [
      ['About our browser', 'https://duckduckgo.com/app'],
      ['Privacy policy', 'https://duckduckgo.com/privacy'],
      ['Web tracking protections', 'https://duckduckgo.com/duckduckgo-help-pages/privacy/web-tracking-protections/'],
      ['Get the browser on Windows', 'https://duckduckgo.com/duckduckgo-help-pages/get-duckduckgo/get-duckduckgo-browser-on-windows'],
    ],
  },
];

const U =  ['unclear', 'Unclear'];

// rows[i].cells follows the order of `columns`
export const rows = [
  {
    label: 'Tracker and ad blocking by default',
    cells: [
      ['yes', 'Trackers: strict tracking protection. Ads: uBlock Origin, offered in the welcome tour and ticked by default'],
      ['part', 'Trackers: Enhanced Tracking Protection, Standard. Ad blocking is not part of it'],
      U,
      U,
      U,
      U,
      ['yes', 'Shields block ads, trackers and more by default'],
      ['unclear', 'A blocker exists; its default level is not stated on the page'],
      ['yes', 'Blocks trackers by default; says it blocks most ads and cookie pop-ups'],
    ],
  },
  {
    label: 'Vertical tabs',
    cells: [
      ['yes', 'Default layout'],
      ['yes', 'Yes'],
      U,
      ['yes', 'Sidebar layout (in Dia: optional sidebar)'],
      ['yes', 'Rolling out since 2026-04'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Tab bar can sit on a side'],
      U,
    ],
  },
  {
    label: 'Spaces',
    cells: [
      ['yes', 'Yes, with colours'],
      U,
      ['yes', 'Workspaces'],
      ['yes', 'Spaces (Profiles in Dia)'],
      U,
      ['part', 'Workspaces need a Microsoft account'],
      U,
      ['yes', 'Workspaces'],
      U,
    ],
  },
  {
    label: 'Tab folders or groups',
    cells: [
      ['yes', 'Folders'],
      ['yes', 'Collapsible tab groups'],
      ['yes', 'Folders'],
      ['yes', 'Folders (Pinned Tab Groups in Dia)'],
      ['yes', 'Tab groups'],
      U,
      ['yes', 'Pinning and grouping'],
      ['yes', 'Tab Stacks'],
      U,
    ],
  },
  {
    label: 'Split view',
    cells: [
      ['yes', 'Yes'],
      ['yes', 'Since Firefox 149'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Split screen, two sites'],
      ['yes', 'Yes'],
      ['yes', 'Tab tiling'],
      U,
    ],
  },
  {
    label: 'Compact mode',
    cells: [
      ['yes', 'Hides the tab list'],
      ['part', 'The vertical tab panel can be hidden'],
      ['yes', 'Yes'],
      U,
      U,
      U,
      ['part', 'The vertical tab panel can be hidden'],
      U,
      U,
    ],
  },
  {
    label: 'Built-in sleeping tabs',
    cells: [
      ['yes', 'After 30 min unused above 1.5 GB, and under memory pressure'],
      U,
      ['yes', 'Unloads tabs when memory runs low'],
      U,
      ['yes', 'Memory Saver'],
      ['yes', 'Sleeping tabs, after 2 h by default'],
      ['yes', 'Memory Saver'],
      ['yes', 'Tab hibernation'],
      U,
    ],
  },
  {
    label: 'Import from other browsers',
    cells: [
      ['yes', 'Firefox, Zen and Chromium browsers'],
      U,
      ['part', 'Arc and Dia confirmed; others unclear'],
      ['part', 'To Dia: bookmarks, history, extensions, passwords'],
      ['yes', 'Yes'],
      U,
      ['yes', 'Import tools'],
      U,
      ['part', 'Bookmarks and passwords, offered at first start; which browsers is not stated'],
    ],
  },
  {
    label: 'Extensions',
    cells: [
      ['yes', 'WebExtensions, as they are'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Yes'],
      ['yes', 'Chrome Web Store, including MV2 ones'],
      ['yes', 'Chrome extensions'],
      U,
    ],
  },
  {
    label: 'No telemetry by default',
    cells: [
      ['yes', 'Off by default; an update check at each launch'],
      ['part', 'Sends data, with a setting to opt out'],
      ['part', 'Says it collects none; may have missed some of Firefox’s'],
      U,
      U,
      U,
      ['part', 'Anonymous product analytics, with a setting to turn them off'],
      ['unclear', 'Says it does not monitor users; collection not detailed'],
      ['unclear', 'Says it keeps no browsing history and uses only anonymous methods; browser telemetry is not detailed'],
    ],
  },
  {
    label: 'Open source and licence',
    cells: [
      ['yes', 'Yes, MPL-2.0'],
      ['yes', 'Yes, MPL-2.0'],
      ['yes', 'Yes, MPL-2.0'],
      ['no', 'Proprietary'],
      U,
      U,
      ['yes', 'Yes, MPL-2.0'],
      U,
      U,
    ],
  },
  {
    label: 'Windows, macOS, Linux',
    cells: [
      ['part', 'Windows only for now'],
      ['yes', 'All three'],
      ['yes', 'All three (pre-release builds)'],
      ['part', 'macOS and Windows, until 2026-12-22'],
      U,
      U,
      ['yes', 'All three'],
      ['unclear', 'Linux listed; Windows and macOS not stated on the page'],
      ['part', 'Windows and Mac (and Android, iOS); Linux not stated'],
    ],
  },
];

// Hune's cells that are not shipped yet, said plainly under the table
export const notShipped = [
  'A code-signed installer. The Windows installer of version 1 is not signed yet: SmartScreen warns (More info, then Run anyway), and the SHA-256 of each file is in SHA256SUMS on the release page.',
  'macOS and Linux. Linux builds exist in CI but are not supported; macOS is not set up. Both come after v1.',
  'Sync between devices. No sync service is planned for now.',
  'User scripts. Mods (CSS) exist; user scripts come later.',
  'A published figure for the memory that sleeping tabs give back on Windows.',
];

// Measured block. Source: gecko/hune/bench-browsers.ts, 2026-12-08, one PC, medians of 5 rounds.
export const measured = {
  date: '2026-12-08',
  ddgDate: '2026-12-09',
  huneDate: '2026-12-09',
  machine: 'Intel Core i7-10700K, 16 logical processors, 31.8 GB, Windows 11',
  versions: ['Hune 161.0 (Gecko, RC10)', 'Zen 1.25.1b', 'Firefox 133.0.3', 'Chrome 158.0.8127.108', 'Edge 158.0.4370.61', 'DuckDuckGo 0.183.3 (Windows app)'],
  columns: ['Hune', 'Zen', 'Firefox', 'Chrome', 'Edge', 'DuckDuckGo'],
  best: 'low',
  rows: [
    { label: 'Memory, idle', unit: 'MB', values: [322, 380, 328, 156, 159, 441], better: 'low' },
    { label: 'Memory, 10 tabs', unit: 'MB', values: [388, 439, 466, 233, 249, 1110], better: 'low' },
    { label: 'Processes, 10 tabs', unit: 'proc', values: [11, 14, 13, 18, 17, 21], better: 'low' },
    { label: 'Processor, idle (one core)', unit: '%', values: [8.3, 9.5, 12.3, 0.7, 0.7, 3.4], better: 'low' },
    { label: 'Start to first page', unit: 'ms', values: [1808, 2999, 2201, 411, 480, 1846], better: 'low' },
    { label: 'Heavy page load', unit: 'ms', values: [92, 99, 163, 122, 132, 355], better: 'low' },
    { label: 'JavaScript test', unit: 'ms', values: [370, 284, 249, 435, 424, 435], better: 'low' },
  ],
  notes: [
    'Zen’s start time (2999 ms) is shown with a caveat: its page had to be loaded through the test driver, so treat it as close, not identical. Scrolling was a tie (144 fps everywhere) and is left out.',
    'DuckDuckGo was measured on 2026-12-09, after the others, on the same PC, with the same local pages: median of 4 valid rounds out of 5 (one never loaded its start page). It cannot be driven, so each page was opened by starting its launcher again with the address; the tabs of the test stay open between measures and it keeps its own profile. Its start time includes that launch. Treat its column as close, not identical in method.',
    'Hune was measured again on 2026-12-09 on the v1 candidate build (RC10), five rounds, same method; the others are from 2026-12-08. The figures moved by a few percent only: the performance work so far helps a profile that has already started once (about 0.2 % of a core at idle and 0.9 s to the first page, measured separately), which this fresh-profile test does not capture.',
    'Memory is the private working set of every process, on small local pages. Chrome and Edge may freeze background tabs and count shared memory differently, so it is not strictly like for like. One PC, a video call open: a snapshot, not a verdict.',
  ],
  takeaways: [
    ['Against the other Gecko browsers', 'Hune is ahead of Zen and Firefox on memory, processes, idle processor and page load. Firefox is faster on the JavaScript test.'],
    ['Against Chrome and Edge', 'Hune uses more memory (about twice at idle), more processor at idle and starts more slowly. It uses fewer processes with ten tabs and loads the heavy page faster.'],
    ['Against DuckDuckGo', 'Hune uses less memory (about 320 MB against 440 MB at idle, 390 MB against 1.1 GB with ten tabs, 11 processes against 21) and loads the heavy page and runs the JavaScript test faster. DuckDuckGo uses less processor at idle (3.4 % against 8.1 %). Start time is about the same, around 1.85 s, with the caveat on how it was launched.'],
    ['Why use it anyway', 'Hune sends no usage data, has no account and no sync service, and blocks trackers by default. That is a choice made in the design, not a trade-off measured here. Performance work comes next: nothing here is a final figure.'],
  ],
};

export const groups = [["Privacy",["Tracker and ad blocking by default","No telemetry by default"]],["Tabs and layout",["Vertical tabs","Spaces","Tab folders or groups","Split view","Compact mode"]],["Performance",["Built-in sleeping tabs"]],["Switching",["Import from other browsers","Extensions","Windows, macOS, Linux"]],["Openness",["Open source and licence"]]];

// Normal use: the browser has already run once (90 s on the throwaway profile, then quit), so its one-time
// first-run work is done. Source: gecko/hune/bench-browsers.ts --warm, 2026-12-09, one PC, medians of 5 rounds,
// Hune RC11 build. DuckDuckGo cannot be driven this way and was not measured warm.
export const measuredWarm = {
  date: '2026-12-09',
  columns: measured.columns,
  versions: ['Hune 161.0 (Gecko, RC11)', 'Zen 1.25.1b', 'Firefox 133.0.3', 'Chrome 158.0.8127.108', 'Edge 158.0.4370.61'],
  rows: [
    { label: 'Memory, idle', unit: 'MB', values: [287, 329, 219, 119, 104, null], better: 'low' },
    { label: 'Memory, 10 tabs', unit: 'MB', values: [337, 368, 288, 231, 235, null], better: 'low' },
    { label: 'Processes, 10 tabs', unit: 'proc', values: [12, 14, 13, 18, 17, null], better: 'low' },
    { label: 'Processor, idle (one core)', unit: '%', values: [0.1, 0.2, 0.1, 0.2, 0.4, null], better: 'low' },
    { label: 'Start to first page', unit: 'ms', values: [1128, 1659, 849, 330, 399, null], better: 'low' },
    { label: 'Heavy page load', unit: 'ms', values: [92, 101, 158, 114, 134, null], better: 'low' },
    { label: 'JavaScript test', unit: 'ms', values: [358, 241, 253, 437, 423, null], better: 'low' },
  ],
  takeaways: [
    ['Against Zen', 'Hune uses less memory (287 MB against 329 MB at idle, 337 against 368 with ten tabs), starts faster (1.1 s against 1.7 s) and loads the heavy page slightly faster. Zen is faster on the JavaScript test.'],
    ['Against Firefox 133', 'Firefox uses less memory (219 MB at idle), starts faster (0.85 s) and is faster on the JavaScript test. Hune loads the heavy page faster (92 ms against 158 ms) and uses one process fewer with ten tabs. Hune runs a newer engine (161), so the two are not the same build.'],
    ['Against Chrome and Edge', 'Hune uses about two and a half times their memory at idle (287 MB against 104 to 119 MB), and starts about three times more slowly (1.1 s against 0.3 to 0.4 s). With ten tabs it uses fewer processes (12 against 17 to 18) and loads the heavy page faster. Idle processor is close to zero for all of them.'],
    ['What changed from a first start', 'Once it has run once, Hune idles at 0.1 % of a core (8.3 % on a brand new profile) and reaches the first page in 1.1 s (1.8 s). The first-start table below is kept because it is what a new user sees.'],
  ],
  notes: [
    'Each browser was started once for 90 seconds on its throwaway profile, quit, then measured on that same profile; everything else is as in the first-start table. Six browser processes of other apps were already running on the PC before the test, so every figure carries a little noise.',
    'Zen’s start time still includes its page being loaded through the test driver: close, not identical. DuckDuckGo is only in the first-start table: it cannot be driven this way.',
  ],
};

// The short, honest reading of the measured tables, shown above the feature table.
export const verdict = [
  ['Ahead of Zen', 'Less memory at idle (287 MB against 329 MB) and with ten tabs (337 against 368), a faster start (1.1 s against 1.7 s), fewer processes.'],
  ['Behind Firefox 133', 'Less memory for Firefox at idle (219 MB against 287 MB), a faster start (0.85 s) and a faster JavaScript test. Hune runs a newer engine, so the builds differ.'],
  ['Behind Chrome and Edge', 'About two and a half times their memory at idle and about three times slower to start. Hune uses fewer processes with ten tabs and loads the heavy page faster.'],
  ['How to read it', 'One PC, one method, medians of five rounds, measured on release candidate 11. The figures below are the proof; they will be redone on the final build.'],
];
