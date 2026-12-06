/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The one list of the window's keyboard shortcuts (v0.9 plan, P5, finding
// 25). docs/shortcuts.md prints it between two markers and a test keeps the
// two equal; the `shortcuts` QA check (hune/qa-chrome.ts) reads every <key>
// of a running window and fails on one that is neither listed here nor in
// UNLISTED with its reason, so a key cannot appear or vanish unseen.
// Windows names: Ctrl is Firefox's "accel".

export type ShortcutSection =
  | "Tabs and windows"
  | "Navigation"
  | "Page"
  | "Library"
  | "Spaces and layout";

export interface ShortcutEntry {
  section: ShortcutSection;
  /** As typed, parts joined by "+". */
  keys: string;
  action: string;
  /** The window's <key> ids that run it (Firefox's, or Hune's own). */
  ids: string[];
  /** Hune's own key or behaviour, not Firefox's. */
  hune?: boolean;
}

export const SHORTCUT_LIST: ShortcutEntry[] = [
  // Tabs and windows
  {
    section: "Tabs and windows",
    keys: "Ctrl+T",
    action: "New tab (quick search first)",
    ids: ["key_newNavigatorTab"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+W",
    action: "Close tab",
    ids: ["key_close"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Shift+T",
    action: "Reopen the last closed tab",
    ids: ["key_restoreLastClosedTabOrWindowOrSession", "key_undoCloseTab"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Tab",
    action: "Next tab, most recently used first, with previews",
    ids: [],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Shift+Tab",
    action: "Previous tab, with previews",
    ids: ["key_showAllTabs"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+M",
    action: "Mute or unmute the tab",
    ids: ["key_toggleMute"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+N",
    action: "New window",
    ids: ["key_newNavigator"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Shift+N",
    action: "Reopen the last closed window",
    ids: ["key_undoCloseWindow"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Shift+P",
    action: "New private window",
    ids: ["key_privatebrowsing"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Shift+W",
    action: "Close the window",
    ids: ["key_closeWindow"],
  },
  {
    section: "Tabs and windows",
    keys: "Ctrl+Shift+Q",
    action: "Quit",
    ids: ["key_quitApplication"],
  },
  {
    section: "Tabs and windows",
    keys: "F11",
    action: "Full screen",
    ids: ["key_enterFullScreen", "key_exitFullScreen"],
  },

  // Navigation
  {
    section: "Navigation",
    keys: "Ctrl+L",
    action: "Address bar",
    ids: ["focusURLBar"],
  },
  {
    section: "Navigation",
    keys: "Alt+D",
    action: "Address bar",
    ids: ["focusURLBar2"],
  },
  {
    section: "Navigation",
    keys: "Ctrl+K",
    action: "Command palette: tabs, history, bookmarks, commands, search",
    ids: ["key_search", "hune-key-palette"],
    hune: true,
  },
  {
    section: "Navigation",
    keys: "Ctrl+E",
    action: "Command palette (Firefox's search key)",
    ids: ["key_search2"],
  },
  {
    section: "Navigation",
    keys: "F2",
    action: "Command palette",
    ids: [],
    hune: true,
  },
  {
    section: "Navigation",
    keys: "Alt+Left",
    action: "Back",
    ids: ["goBackKb"],
  },
  {
    section: "Navigation",
    keys: "Alt+Right",
    action: "Forward",
    ids: ["goForwardKb"],
  },
  {
    section: "Navigation",
    keys: "Alt+Home",
    action: "Home page",
    ids: ["goHome"],
  },
  { section: "Navigation", keys: "F5", action: "Reload", ids: ["key_reload2"] },
  {
    section: "Navigation",
    keys: "Ctrl+R",
    action: "Reload",
    ids: ["key_reload"],
  },
  {
    section: "Navigation",
    keys: "Ctrl+F5",
    action: "Reload, skipping the cache",
    ids: ["key_reload_skip_cache2"],
  },
  {
    section: "Navigation",
    keys: "Ctrl+Shift+R",
    action: "Reload, skipping the cache",
    ids: ["key_reload_skip_cache"],
  },
  {
    section: "Navigation",
    keys: "Esc",
    action: "Stop loading",
    ids: ["key_stop"],
  },

  // Page
  {
    section: "Page",
    keys: "Ctrl+F",
    action: "Find in page",
    ids: ["key_find"],
  },
  {
    section: "Page",
    keys: "Ctrl+G",
    action: "Find next",
    ids: ["key_findAgain"],
  },
  { section: "Page", keys: "F3", action: "Find next", ids: ["key_findAgain2"] },
  {
    section: "Page",
    keys: "Ctrl+Shift+G",
    action: "Find previous",
    ids: ["key_findPrevious"],
  },
  {
    section: "Page",
    keys: "Shift+F3",
    action: "Find previous",
    ids: ["key_findPrevious2"],
  },
  {
    section: "Page",
    keys: "Ctrl++",
    action: "Zoom in",
    ids: ["key_fullZoomEnlarge"],
  },
  {
    section: "Page",
    keys: "Ctrl+-",
    action: "Zoom out",
    ids: ["key_fullZoomReduce"],
  },
  {
    section: "Page",
    keys: "Ctrl+0",
    action: "Zoom back to 100 %",
    ids: ["key_fullZoomReset"],
  },
  {
    section: "Page",
    keys: "Ctrl+Alt+wheel",
    action: "Zoom on a spot (Esc: back to 100 %)",
    ids: [],
    hune: true,
  },
  { section: "Page", keys: "Ctrl+P", action: "Print", ids: ["printKb"] },
  {
    section: "Page",
    keys: "Ctrl+S",
    action: "Save the page",
    ids: ["key_savePage"],
  },
  {
    section: "Page",
    keys: "Ctrl+O",
    action: "Open a file",
    ids: ["openFileKb"],
  },
  {
    section: "Page",
    keys: "Ctrl+U",
    action: "View the page source",
    ids: ["key_viewSource"],
  },
  {
    section: "Page",
    keys: "Ctrl+I",
    action: "Page info",
    ids: ["key_viewInfo"],
  },
  {
    section: "Page",
    keys: "Ctrl+Shift+S",
    action: "Screenshot",
    ids: ["key_screenshot"],
  },
  {
    section: "Page",
    keys: "Ctrl+Shift+]",
    action: "Picture in picture",
    ids: ["key_togglePictureInPicture"],
  },
  {
    section: "Page",
    keys: "F12",
    action: "Developer tools (also Ctrl+Shift+I)",
    ids: [],
  },
  {
    section: "Page",
    keys: "Shift+Esc",
    action: "Memory and processes",
    ids: ["key_aboutProcesses"],
  },

  // Library
  {
    section: "Library",
    keys: "Ctrl+D",
    action: "Bookmark this page",
    ids: ["addBookmarkAsKb"],
  },
  {
    section: "Library",
    keys: "Ctrl+Shift+D",
    action: "Bookmark every open tab",
    ids: ["bookmarkAllTabsKb"],
  },
  {
    section: "Library",
    keys: "Ctrl+Shift+B",
    action: "Show or hide the bookmarks bar",
    ids: ["viewBookmarksToolbarKb"],
  },
  {
    section: "Library",
    keys: "Ctrl+Shift+O",
    action: "Bookmarks",
    ids: ["manBookmarkKb"],
  },
  {
    section: "Library",
    keys: "Ctrl+H",
    action: "History",
    ids: ["key_gotoHistory", "hune-key-history"],
    hune: true,
  },
  {
    section: "Library",
    keys: "Ctrl+Shift+H",
    action: "History",
    ids: ["showAllHistoryKb"],
  },
  {
    section: "Library",
    keys: "Ctrl+J",
    action: "Downloads",
    ids: ["key_openDownloads"],
  },
  { section: "Library", keys: "Ctrl+Shift+Y", action: "Downloads", ids: [] },
  {
    section: "Library",
    keys: "Ctrl+Shift+A",
    action: "Extensions",
    ids: ["key_openAddons"],
  },
  {
    section: "Library",
    keys: "Ctrl+Shift+Delete",
    action: "Clear recent history",
    ids: ["key_sanitize"],
  },

  // Spaces and layout
  {
    section: "Spaces and layout",
    keys: "Ctrl+B",
    action: "Compact mode: hide the sidebar and, as set, the top bar",
    ids: ["viewBookmarksSidebarKb", "hune-key-compact"],
    hune: true,
  },
  {
    section: "Spaces and layout",
    keys: "Ctrl+1 to 9",
    action: "Go to space 1 to 9 (the tab of that number with one space)",
    ids: [
      "key_selectTab1",
      "key_selectTab2",
      "key_selectTab3",
      "key_selectTab4",
      "key_selectTab5",
      "key_selectTab6",
      "key_selectTab7",
      "key_selectTab8",
      "key_selectLastTab",
    ],
    hune: true,
  },
  {
    section: "Spaces and layout",
    keys: "Ctrl+Shift+Space",
    action: "New space",
    ids: ["hune-key-space-new"],
    hune: true,
  },
  {
    section: "Spaces and layout",
    keys: "Ctrl+Alt+Right",
    action: "Next space",
    ids: ["hune-key-space-next"],
    hune: true,
  },
  {
    section: "Spaces and layout",
    keys: "Ctrl+Alt+Left",
    action: "Previous space",
    ids: ["hune-key-space-prev"],
    hune: true,
  },
  {
    section: "Spaces and layout",
    keys: "Alt+click",
    action: "Glance at a link",
    ids: [],
    hune: true,
  },
];

/**
 * Keys of the window that are not shortcuts to list: text editing, keys the
 * window turns off, and sidebars Hune does not have.
 */
export const UNLISTED: Record<string, string> = {
  ...Object.fromEntries(
    [
      "key_toggleToolbox",
      "key_toggleToolboxF12",
      "key_browserToolbox",
      "key_browserConsole",
      "key_responsiveDesignMode",
      "key_inspector",
      "key_webconsole",
      "key_jsdebugger",
      "key_netmonitor",
      "key_styleeditor",
      "key_performance",
      "key_storage",
      "key_dom",
      "key_accessibility",
      "key_quickRestart",
    ].map((id) => [id, "developer tools (F12 and Ctrl+Shift+I open them)"]),
  ),
  key_undo: "text editing",
  key_redo: "text editing",
  key_cut: "text editing",
  key_copy: "text editing",
  key_paste: "text editing",
  key_delete: "text editing",
  key_selectAll: "text editing",
  key_switchTextDirection: "text editing (right to left)",
  key_toggleReaderMode: "off by default; reader view is in the main menu",
  key_searchTabs: "off by default",
  key_addTabSplitView: "no default key; split view is dragged",
  key_separateTabSplitView: "no default key",
  key_duplicateTab: "no default key",
  key_copyTabURL: "no default key",
  viewGenaiChatSidebarKb: "Hune has no chatbot sidebar",
  viewOpenTabsSidebarKb: "Hune's tabs are always in the sidebar",
  toggleSidebarKb: "Ctrl+B is Hune's compact mode",
};

/** Every key id the list or UNLISTED accounts for. */
export function knownKeyIds(): Set<string> {
  const ids = new Set<string>(Object.keys(UNLISTED));
  for (const e of SHORTCUT_LIST) for (const id of e.ids) ids.add(id);
  return ids;
}

export const SHORTCUT_SECTIONS: ShortcutSection[] = [
  "Tabs and windows",
  "Navigation",
  "Page",
  "Library",
  "Spaces and layout",
];

/** The markdown tables of docs/shortcuts.md, one per section. */
export function shortcutsMarkdown(): string {
  const out: string[] = [];
  for (const section of SHORTCUT_SECTIONS) {
    out.push(`### ${section}`, "", "| Shortcut | Action |", "| --- | --- |");
    for (const e of SHORTCUT_LIST.filter((x) => x.section === section)) {
      out.push(
        `| ${e.keys.replaceAll("|", "\\|")} | ${e.action}${
          e.hune ? " (Hune)" : ""
        } |`,
      );
    }
    out.push("");
  }
  return out.join("\n");
}

export const SHORTCUTS_BEGIN =
  "<!-- shortcuts:begin (generated by hune-theme/shortcut-list.ts) -->";
export const SHORTCUTS_END = "<!-- shortcuts:end -->";
