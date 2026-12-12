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

// Measured block, first start. Source: gecko/hune/bench-browsers.ts, run by .github/workflows/hune-bench.yml on
// 2026-12-12 (run 49033014356, job "bench (first)"), one GitHub Actions Windows runner, medians of 5 rounds.
export const measured = {
  date: '2026-12-12',
  run: 'https://github.com/hune-browser/hune/actions/runs/49033014356',
  machine: 'A GitHub Actions Windows runner: AMD EPYC 9V45, 4 virtual processors, 16 GB, Windows Server 2025, no graphics card',
  versions: ['Hune 1.0.0 (Gecko 161)', 'Zen 1.26b', 'Firefox 162.0', 'Chrome 158.0.8127.108', 'Edge 158.0.4370.61'],
  columns: ['Hune', 'Zen', 'Firefox', 'Chrome', 'Edge'],
  best: 'low',
  rows: [
    { label: 'Memory, idle', unit: 'MB', values: [338, 375, 328, 141, 128], better: 'low' },
    { label: 'Memory, 10 tabs', unit: 'MB', values: [399, 456, 397, 214, 208], better: 'low' },
    { label: 'Processes, 10 tabs', unit: 'proc', values: [11, 14, 15, 18, 17], better: 'low' },
    { label: 'Processor, idle (one core)', unit: '%', values: [5.9, 7.6, 7.6, 0.5, 0.4], better: 'low' },
    { label: 'Start to first page', unit: 'ms', values: [1771, 4135, 1592, 1535, 2132], better: 'low' },
    { label: 'Heavy page load', unit: 'ms', values: [105, 122, 100, 97, 112], better: 'low' },
    { label: 'Scroll frame rate', unit: 'fps', values: [52.6, 55.8, 51.5, 64, 64], better: 'high' },
    { label: 'JavaScript test', unit: 'ms', values: [363, 339, 246, 339, 324], better: 'low' },
  ],
  notes: [
    'Zen’s start time is shown with a caveat: its page has to be loaded through the test driver, so treat it as close, not identical.',
    'In round 1 the bench counted 144 processes and 1.2 GB for Firefox with ten tabs, against 14 to 15 processes and about 395 MB in the four other rounds. The cause is not known; the median is not moved by it.',
    'Memory is the private working set of every process, on small local pages. Chrome and Edge may freeze background tabs and count shared memory differently, so it is not strictly like for like. A shared virtual machine with no graphics card: a snapshot, not a verdict, and not what a desktop PC shows.',
  ],
  takeaways: [
    ['Against the other Gecko browsers', 'Hune is ahead of Zen on memory, processes, idle processor, start and page load. Firefox 162 uses a little less memory at idle (328 MB against 338 MB), about the same with ten tabs, starts faster (1.6 s against 1.8 s) and is faster on the JavaScript test. Hune uses fewer processes (11 against 15) and less processor at idle.'],
    ['Against Chrome and Edge', 'Hune uses about two and a half times their memory at idle and much more processor at idle on a first start. Chrome starts faster, Edge more slowly. Hune uses fewer processes with ten tabs.'],
  ],
};

export const groups = [["Privacy",["Tracker and ad blocking by default","No telemetry by default"]],["Tabs and layout",["Vertical tabs","Spaces","Tab folders or groups","Split view","Compact mode"]],["Performance",["Built-in sleeping tabs"]],["Switching",["Import from other browsers","Extensions","Windows, macOS, Linux"]],["Openness",["Open source and licence"]]];

// Normal use: the browser has already run once (90 s on the throwaway profile, then quit), so its one-time
// first-run work is done. Source: gecko/hune/bench-browsers.ts --warm, run by .github/workflows/hune-bench.yml on
// 2026-12-12 (run 49033014356, job "bench (warm)"), one GitHub Actions Windows runner, medians of 5 rounds.
export const measuredWarm = {
  date: '2026-12-12',
  run: 'https://github.com/hune-browser/hune/actions/runs/49033014356',
  machine: 'A GitHub Actions Windows runner: Intel Xeon Platinum 8370C, 4 virtual processors, 16 GB, Windows Server 2025, no graphics card',
  columns: measured.columns,
  versions: measured.versions,
  rows: [
    { label: 'Memory, idle', unit: 'MB', values: [304, 320, 320, 109, 80], better: 'low' },
    { label: 'Memory, 10 tabs', unit: 'MB', values: [343, 358, 364, 216, 205], better: 'low' },
    { label: 'Processes, 10 tabs', unit: 'proc', values: [12, 14, 15, 18, 17], better: 'low' },
    { label: 'Processor, idle (one core)', unit: '%', values: [0.1, 0.2, 0.2, 0.3, 0.3], better: 'low' },
    { label: 'Start to first page', unit: 'ms', values: [1428, 2087, 1092, 495, 526], better: 'low' },
    { label: 'Heavy page load', unit: 'ms', values: [161, 174, 135, 155, 175], better: 'low' },
    { label: 'Scroll frame rate', unit: 'fps', values: [56.6, 56, 57.1, 64, 64], better: 'high' },
    { label: 'JavaScript test', unit: 'ms', values: [550, 460, 392, 615, 620], better: 'low' },
  ],
  takeaways: [
    ['Against Zen', 'Hune uses less memory (304 MB against 320 MB at idle, 343 against 358 with ten tabs) and fewer processes (12 against 14), starts faster (1.4 s against 2.1 s) and loads the heavy page faster. Zen is faster on the JavaScript test (460 ms against 550 ms).'],
    ['Against Firefox 162', 'Hune uses a little less memory (304 MB against 320 MB at idle, 343 against 364 with ten tabs) and three processes fewer with ten tabs. Firefox starts faster (1.1 s against 1.4 s), loads the heavy page faster (135 ms against 161 ms) and is faster on the JavaScript test (392 ms against 550 ms). Hune 1.0.0 runs Gecko 161, one version behind.'],
    ['Against Chrome and Edge', 'Hune uses three to four times their memory at idle (304 MB against 80 to 109 MB) and about 1.6 times with ten tabs, and starts nearly three times more slowly (1.4 s against 0.5 s). They scroll more smoothly here (64 fps against 57). Hune uses fewer processes with ten tabs (12 against 17 to 18) and is faster on the JavaScript test. Idle processor is close to zero for all of them.'],
  ],
  notes: [
    'Each browser was started once for 90 seconds on its throwaway profile, quit, then measured on that same profile; everything else is as in the first-start table. This table and the first-start one ran on two different runners at the same time, so compare browsers within a table, not figures across the two.',
    'Zen’s start time still includes its page being loaded through the test driver: close, not identical. In round 1 the bench counted 144 processes and 917 MB for Edge with ten tabs, against 17 processes and about 205 MB in the four other rounds; the cause is not known and the median is not moved by it.',
  ],
};

// The short, honest reading of the measured tables, shown above the feature table.
export const verdict = [
  ['Ahead of Zen', 'Less memory at idle (304 MB against 320 MB) and with ten tabs (343 against 358), a faster start (1.4 s against 2.1 s), fewer processes. Zen is faster on the JavaScript test.'],
  ['Close to Firefox 162 on memory, behind on speed', 'Once it has run, Hune uses a little less memory (304 MB against 320 MB) and fewer processes; on a brand new profile Firefox uses a little less (328 MB against 338 MB). Firefox starts faster (1.1 s against 1.4 s), loads the heavy page faster and wins the JavaScript test.'],
  ['Behind Chrome and Edge', 'Three to four times their memory at idle and nearly three times slower to start. Hune uses fewer processes with ten tabs.'],
  ['How to read it', 'Hune 1.0.0 against the current Zen, Firefox, Chrome and Edge, measured on 2026-12-12 on a GitHub Actions Windows runner (4 virtual processors, no graphics card), every browser in the same run, medians of five rounds. A desktop PC gives other figures; read the order, not the absolute values.'],
];
