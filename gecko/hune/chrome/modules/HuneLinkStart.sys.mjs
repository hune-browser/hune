// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services); the logic is tested by hune/bugs105_test.ts
//
// A link from another program opens its tab alone when nothing else was
// open (#405). Closing the last tab leaves a New Tab in its place, the
// session keeps it, and the link came in beside it. The empty tabs go: at
// start once the session is back, and in a running Hune whose window holds
// one empty tab. They go only once the link's page is there: a link that is
// only a download has its tab closed by Firefox, and Hune must not be left
// with none. A real page in any window keeps everything as it was; private
// windows and popups are left alone.

const TAG = "[HuneLinkStart]";
const RESTORED = "sessionstore-windows-restored";
const EMPTY = new Set(["", "about:blank", "about:newtab", "about:home"]);
/** How long a link's page is waited for, in ms. */
const LOAD_WAIT = 60_000;
/** How long after a command line its tabs are expected to open, in ms. */
const OPEN_WAIT = 5_000;

/** The addresses a command line asks to open. */
export function linkUrls(args) {
  const urls = [];
  for (let i = 0; i < args.length; i++) {
    if (/^-{1,2}url$/i.test(args[i])) {
      if (args[i + 1]) urls.push(args[++i]);
    } else if (/^(https?|file):/i.test(args[i])) {
      urls.push(args[i]);
    }
  }
  return urls;
}

/** A tab with nothing in it, outside any folder. */
export function isEmptyTab({ pinned, inFolder, entries, userTypedValue }) {
  return !pinned && !inFolder &&
    (entries ?? []).every((e) => EMPTY.has(e.url)) &&
    EMPTY.has(userTypedValue ?? "");
}

/**
 * A restored tab that never had a page, only an address: what a link that
 * was a download leaves in the session. It keeps no New Tab, and is kept.
 */
export function neverLoaded({ pending, url, entries, userTypedValue }) {
  return !!pending && EMPTY.has(url ?? "") && !!userTypedValue &&
    (entries ?? []).every((e) => EMPTY.has(e.url));
}

/** A tab whose page is there. */
export function hasDocument({ url, pending }) {
  return !pending && !EMPTY.has(url ?? "");
}

/** The windows whose tabs count: no private window, no popup. */
export function normalWindows(windows, isPrivate) {
  return windows.filter((w) => !w.closed && w.toolbar.visible && !isPrivate(w));
}

const href = (url) => {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
};

/**
 * What a start by a link does, from the tabs of the normal windows (first
 * opened first: the link lands there, selected). Returns the positions
 * `[window, tab]` of the link's own tabs and of the empty tabs to drop;
 * nothing to drop as soon as one unpinned tab of any window holds a page.
 */
export function startPlan(windows, urls) {
  const wanted = new Set(urls.map(href));
  const isLink = (tab, w) =>
    !tab.pending &&
    ((w === 0 && tab.selected) ||
      [tab.url, tab.userTypedValue, tab.entries?.at(-1)?.url]
        .some((u) => u && wanted.has(href(u))));
  const link = [];
  const drop = [];
  for (const [w, tabs] of windows.entries()) {
    for (const [i, tab] of tabs.entries()) {
      if (isLink(tab, w)) link.push([w, i]);
      else if (tab.pinned || neverLoaded(tab)) continue;
      else if (isEmptyTab(tab)) drop.push([w, i]);
      else return { link: [], drop: [] };
    }
  }
  return { link, drop };
}

/**
 * In a running Hune: true when window `target` holds one empty tab, which
 * the link's tab may replace, and no window holds a page.
 */
export function replaceable(windows, target) {
  return windows[target]?.length === 1 && isEmptyTab(windows[target][0]) &&
    windows.every((tabs) => tabs.every((t) => t.pinned || isEmptyTab(t)));
}

function sessionStore() {
  return ChromeUtils.importESModule(
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  ).SessionStore;
}

function stateOf(tab) {
  const state = JSON.parse(sessionStore().getTabState(tab));
  return {
    entries: state.entries,
    userTypedValue: state.userTypedValue,
    pinned: tab.pinned,
    selected: tab.selected,
    inFolder: !!tab.group,
    pending: tab.hasAttribute("pending"),
    url: tab.linkedBrowser.currentURI.spec,
  };
}

function browserWindows() {
  const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  );
  return normalWindows(
    [...Services.wm.getEnumerator("navigator:browser")],
    (w) => PrivateBrowsingUtils.isWindowPrivate(w),
  );
}

/**
 * Closes the tabs (`[window, tab]`) still empty; a window left with nothing
 * closes, but for the link's own.
 */
function dropTabs(pairs, linkWindow) {
  const live = pairs.filter(([win, t]) =>
    !win.closed && t.isConnected && !t.closing && isEmptyTab(stateOf(t))
  );
  for (const win of new Set(live.map(([w]) => w))) {
    const here = live.filter(([w]) => w === win).map(([, t]) => t);
    if (win !== linkWindow && here.length === win.gBrowser.tabs.length) {
      win.close();
      continue;
    }
    for (const tab of here) {
      if (win !== linkWindow || !tab.selected) win.gBrowser.removeTab(tab);
    }
  }
}

/** Calls `act` once, when a tab `isLink` accepts has its page. */
function whenLoaded(win, isLink, act) {
  const stop = () => win.gBrowser.removeTabsProgressListener(listener);
  const listener = {
    onLocationChange(browser, webProgress, _request, location) {
      if (!webProgress.isTopLevel || EMPTY.has(location.spec)) return;
      if (!isLink(win.gBrowser.getTabForBrowser(browser))) return;
      stop();
      win.setTimeout(act, 0);
    },
  };
  win.gBrowser.addTabsProgressListener(listener);
  win.setTimeout(stop, LOAD_WAIT);
}

function atStart(urls) {
  const observer = {
    observe() {
      Services.obs.removeObserver(observer, RESTORED);
      try {
        const windows = browserWindows();
        const tabs = windows.map((w) => [...w.gBrowser.tabs]);
        const plan = startPlan(tabs.map((t) => t.map(stateOf)), urls);
        if (!plan.drop.length || !plan.link.length) return;
        const drop = plan.drop.map(([w, i]) => [windows[w], tabs[w][i]]);
        // At this point the link's tab may be a stand-in that Firefox then
        // replaces: any page arriving outside the tabs to drop is the sign,
        // and it leaves the window with a tab.
        const dropped = new Set(drop.map(([, tab]) => tab));
        const arrived = (t) => !dropped.has(t);
        const act = () => dropTabs(drop, windows[0]);
        const there = [...windows[0].gBrowser.tabs].some((t) =>
          arrived(t) && hasDocument(stateOf(t))
        );
        if (there) act();
        else whenLoaded(windows[0], arrived, act);
      } catch (e) {
        console.error(TAG, "start", e);
      }
    },
  };
  Services.obs.addObserver(observer, RESTORED);
}

/** A running Hune: the window's only tab, empty, gives way to the link's. */
function whileRunning() {
  const { BrowserWindowTracker } = ChromeUtils.importESModule(
    "resource:///modules/BrowserWindowTracker.sys.mjs",
  );
  const target = BrowserWindowTracker.getTopWindow({ private: false });
  const windows = browserWindows();
  const tabs = windows.map((w) => [...w.gBrowser.tabs]);
  const index = windows.indexOf(target);
  if (!replaceable(tabs.map((t) => t.map(stateOf)), index)) return;
  const [only] = tabs[index];
  const opened = new Set();
  const container = target.gBrowser.tabContainer;
  const onOpen = (e) => opened.add(e.target);
  container.addEventListener("TabOpen", onOpen);
  target.setTimeout(
    () => container.removeEventListener("TabOpen", onOpen),
    OPEN_WAIT,
  );
  whenLoaded(
    target,
    (t) => opened.has(t),
    () => dropTabs([[target, only]], target),
  );
}

export function onLinkCommandLine(cmdLine) {
  const args = [];
  for (let i = 0; i < cmdLine.length; i++) args.push(cmdLine.getArgument(i));
  const urls = linkUrls(args);
  if (!urls.length) return;
  if (cmdLine.state === Ci.nsICommandLine.STATE_INITIAL_LAUNCH) atStart(urls);
  else whileRunning();
}
