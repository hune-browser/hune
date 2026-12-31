// SPDX-License-Identifier: MPL-2.0
//
// The Mac's global menu bar (#140): Firefox's menus, with no Firefox or
// Floorp entry or link, and About, Settings and Help opening Hune's pages,
// with a window open or none (the hidden window owns the bar then). Windows
// and Linux never show this bar.

/** Entries that are Firefox's or Floorp's own services. */
export const HIDDEN_ITEMS = [
  "menu_newAIWindow",
  "menu_newClassicWindow",
  "menu_FileRestartItem",
  "menu_openFirefoxView",
  "menu_megalistSidebar",
  "bookmarksRemoteTabsPromo",
  "toggle_sharemode",
  "help_reportBrokenSite",
  "helpSafeMode",
  "troubleShooting",
  "helpSwitchDevice",
  "helpPolicies",
  "menu_HelpPopup_reportPhishingtoolmenu",
  "menu_HelpPopup_reportPhishingErrortoolmenu",
];

const HELP_PAGE_PREF = "hune.update.page";
const HELP_PAGE = "https://github.com/hune-browser/hune/releases/latest";

/** Menu entry (or key) -> the Hune page it opens. */
export const PAGE_ITEMS = /** @type {Record<string, string>} */ ({
  aboutName: "about:settings#about",
  menu_preferences: "about:settings",
  key_preferencesCmdMac: "about:settings",
  menu_openHelp: "help",
  feedbackPage: "about:hune-feedback",
  bookmarksShowAll: "about:bookmarks",
  menu_showAllHistory: "about:history",
  menu_openDownloads: "about:hune-downloads",
  menu_openAddons: "about:hune-extensions",
});

/**
 * The address a command opens, or "" when it is not one of Hune's.
 * @param {any} event
 */
export function pageOf(event, helpPage = HELP_PAGE) {
  const id = (event.sourceEvent ?? event).target?.id ?? "";
  if (!Object.hasOwn(PAGE_ITEMS, id)) return "";
  return PAGE_ITEMS[id] === "help" ? helpPage : PAGE_ITEMS[id];
}

function openInWindow(/** @type {string} */ url) {
  const win = /** @type {any} */ (
    Services.wm.getMostRecentWindow("navigator:browser")
  );
  if (win) {
    win.switchToTabHavingURI(url, true);
    win.focus();
    return;
  }
  const arg = Cc["@mozilla.org/supports-string;1"].createInstance(
    Ci.nsISupportsString,
  );
  arg.data = url;
  Services.ww.openWindow(
    /** @type {any} */ (null),
    "chrome://browser/content/browser.xhtml",
    "_blank",
    "chrome,all,dialog=no",
    arg,
  );
}

/**
 * Applies Hune's menu bar to one document that carries it.
 * @param {any} doc
 * @param {(url: string) => void} [open]
 */
export function applyMacMenu(doc, open = openInWindow) {
  const win = doc.defaultView;
  const hide = () => {
    for (const id of HIDDEN_ITEMS) {
      const item = doc.getElementById(id);
      if (item && !item.hidden) item.hidden = true;
    }
    // Firefox's feedback is off by policy; here the entry is Hune's own.
    const feedback = doc.getElementById("feedbackPage");
    if (feedback?.hasAttribute("disabled")) {
      feedback.removeAttribute("disabled");
    }
  };
  hide();
  // Firefox shows some of them again when a menu opens.
  const bar = doc.getElementById("main-menubar");
  if (bar) {
    new win.MutationObserver(hide).observe(bar, {
      subtree: true,
      childList: true,
      attributeFilter: ["hidden", "disabled"],
    });
    bar.addEventListener("popupshowing", hide);
  }
  win.addEventListener("command", (/** @type {any} */ event) => {
    const url = pageOf(
      event,
      Services.prefs.getStringPref(HELP_PAGE_PREF, HELP_PAGE),
    );
    if (!url) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open(url);
  }, true);
}

const done = new WeakSet();

function once(/** @type {any} */ doc) {
  if (!doc || done.has(doc)) return;
  done.add(doc);
  applyMacMenu(doc);
}

export const HuneMacMenu = {
  /** browser-window-delayed-startup: each window's copy of the bar. */
  initWindow(/** @type {any} */ win) {
    if (Services.appinfo.OS !== "Darwin") return;
    once(win.document);
    once(/** @type {any} */ (Services.appShell.hiddenDOMWindow)?.document);
  },
};
