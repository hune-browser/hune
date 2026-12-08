// Data for /compare. Facts about other browsers were checked on CHECKED against the sources listed per column.
// A cell is [level, text]: level is 'yes' | 'part' | 'no' | 'unclear' (drives the mark), text is the short wording.
// Where a claim could not be confirmed on a page read that day, the cell says "Unclear": it is never guessed.

export const CHECKED = '2026-12-08';

export const columns = [
  {
    id: 'hune', engine: 'Gecko', name: 'Hune', us: true,
    note: 'From the repository (AGENTS.md, gecko/docs, gecko/HANDOFF.md). No public build exists yet.',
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
];

const U = ['unclear', 'Unclear'];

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
    ],
  },
];

// Hune's cells that are not shipped yet, said plainly under the table
export const notShipped = [
  'A public build. The first signed Windows build is v1.0, the next milestone.',
  'macOS and Linux. Linux builds exist in CI but are not supported; macOS is not set up. Both come after v1.',
  'Sync between devices. No sync service is planned for now.',
  'User scripts. Mods (CSS) exist; user scripts come later.',
  'A published figure for the memory that sleeping tabs give back on Windows.',
  'Measurements against browsers other than Zen.',
];

// Measured block. Source: Hune's autotest compare phase, 2026-12-08. Hune vs Zen only.
export const bench = {
  date: '2026-12-08',
  rows: [
    ['Idle memory', '743 MB', '773 MB'],
    ['Memory with 10 tabs', '1015 MB', '1049 MB'],
    ['Idle processes', '7', '10'],
    ['Processes with 10 tabs', '11', '14'],
    ['Page load', '148 ms', '161 ms'],
    ['Scroll', '144 fps', '144 fps'],
    ['Start', '3140 ms', '2936 ms'],
  ],
  earlier: 'Start time in two earlier runs: Hune 2432 and 2497 ms, Zen 2523 and 2577 ms.',
};

export const groups = [["Privacy",["Tracker and ad blocking by default","No telemetry by default"]],["Tabs and layout",["Vertical tabs","Spaces","Tab folders or groups","Split view","Compact mode"]],["Performance",["Built-in sleeping tabs"]],["Switching",["Import from other browsers","Extensions","Windows, macOS, Linux"]],["Openness",["Open source and licence"]]];
