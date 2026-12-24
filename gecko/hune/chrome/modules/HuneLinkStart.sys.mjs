// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services); the logic is tested by hune/bugs105_test.ts
//
// A link from another program opens its tab alone when nothing else was
// open (#405). Closing the last tab leaves a New Tab in its place, the
// session keeps it, and the link came in beside it. The empty tabs go: at
// start once the session is back, and in a running Hune whose window holds
// one empty tab. Real tabs keep everything as it was; pinned tabs stay.

const TAG = "[HuneLinkStart]";
const RESTORED = "sessionstore-windows-restored";
const EMPTY = new Set(["", "about:blank", "about:newtab", "about:home"]);

/** True when a command line carries an address to open. */
export function hasLink(args) {
  return args.some((a, i) =>
    /^-{1,2}url$/i.test(a) ? !!args[i + 1] : /^(https?|file):/i.test(a)
  );
}

/** A tab with nothing in it, from its SessionStore state. */
export function isEmptyTab({ pinned, entries, userTypedValue }) {
  return !pinned && (entries ?? []).every((e) => EMPTY.has(e.url)) &&
    EMPTY.has(userTypedValue ?? "");
}

/**
 * The indexes of a window's tabs to drop after a start by a link: the empty
 * ones beside the selected tab (the link's), only if no other unpinned tab
 * holds a page.
 */
export function emptyExtras(tabs) {
  const others = tabs.map((t, i) => ({ ...t, i }))
    .filter((t) => !t.selected && !t.pinned);
  return others.every(isEmptyTab) ? others.map((t) => t.i) : [];
}

function stateOf(sessionStore, tab) {
  const state = JSON.parse(sessionStore.getTabState(tab));
  return { ...state, pinned: tab.pinned, selected: tab.selected };
}

function sessionStore() {
  return ChromeUtils.importESModule(
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  ).SessionStore;
}

function atStart() {
  const observer = {
    observe() {
      Services.obs.removeObserver(observer, RESTORED);
      try {
        const store = sessionStore();
        for (const win of Services.wm.getEnumerator("navigator:browser")) {
          const tabs = [...win.gBrowser.tabs];
          const drop = emptyExtras(tabs.map((t) => stateOf(store, t)));
          for (const i of drop) win.gBrowser.removeTab(tabs[i]);
        }
      } catch (e) {
        console.error(TAG, "start", e);
      }
    },
  };
  Services.obs.addObserver(observer, RESTORED);
}

/** A running Hune: the window's only tab, empty, gives way to the link's. */
function whileRunning() {
  const win = Services.wm.getMostRecentBrowserWindow();
  if (!win?.gBrowser || win.gBrowser.tabs.length !== 1) return;
  const [only] = win.gBrowser.tabs;
  if (!isEmptyTab(stateOf(sessionStore(), only))) return;
  const container = win.gBrowser.tabContainer;
  const stop = () => container.removeEventListener("TabOpen", onOpen);
  const onOpen = () => {
    stop();
    win.setTimeout(() => {
      if (only.isConnected && !only.selected) win.gBrowser.removeTab(only);
    }, 0);
  };
  container.addEventListener("TabOpen", onOpen);
  win.setTimeout(stop, 5000);
}

export function onLinkCommandLine(cmdLine) {
  const args = [];
  for (let i = 0; i < cmdLine.length; i++) args.push(cmdLine.getArgument(i));
  if (!hasLink(args)) return;
  if (cmdLine.state === Ci.nsICommandLine.STATE_INITIAL_LAUNCH) atStart();
  else whileRunning();
}
