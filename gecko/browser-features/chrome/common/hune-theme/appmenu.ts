/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The main menu (design/refonte/04-main-menu.html, T3), one menu in the
// order of how often each thing is used: make something new, your things
// (history, bookmarks, downloads, passwords, extensions), this page (find,
// print, more tools), then Hune (theme, memory, settings, help) and
// quit. Firefox's app menu is reused so its code keeps working: its
// entries are put in that order and the others are hidden (menus.css, "main
// menu"). Its Help submenu is never shown. History is a submenu of its own.
// The menu is built from a template the first time it opens, so this is
// done then.

import { parseMode } from "./controller.ts";
import { huneLang, tr } from "./locale.ts";
import { localKeys } from "./key-names.ts";
import { MODE_LABEL, THEME_MODE_PREF } from "./types.ts";
import { pageFor } from "../hune-pages/url.ts";

const MAIN_VIEW = "appMenu-mainView";
const HISTORY_VIEW = "hune-appmenu-historyView";
const HISTORY_ITEM = "hune-appmenu-history";
const THEME_ITEM = "hune-appmenu-theme";
const MEMORY_ITEM = "hune-appmenu-memory";
const SETTINGS_ITEM = "hune-appmenu-settings";
const HELP_ITEM = "hune-appmenu-help";
// Firefox's own "Translate page" entry (appMenu-translate-button) takes its
// label from Firefox's strings; this one is Hune's, in the 12 languages, and
// follows the same command (cmd_translate) in what it shows and allows (#101).
const TRANSLATE_ITEM = "hune-appmenu-translate";
const TRANSLATE_COMMAND = "cmd_translate";
// Report a problem opens Hune's feedback page (about:hune-feedback, #24).
const REPORT_ITEM = "hune-appmenu-report";
const UPDATE_ITEM = "hune-appmenu-update";
const QUIT_ITEM = "appMenu-quit-button2";
const HELP_PAGE_PREF = "hune.update.page";

/** Own entries that open one of Hune's pages in a tab. */
export const PAGE_ITEMS: ReadonlyArray<
  { id: string; page: string; label: string; shortcut?: string }
> = [
  {
    id: "hune-appmenu-bookmarks",
    page: "bookmarks",
    label: "Bookmarks",
    shortcut: "Ctrl+Shift+O",
  },
  {
    id: "hune-appmenu-downloads",
    page: "downloads",
    label: "Downloads",
    shortcut: "Ctrl+J",
  },
  { id: "hune-appmenu-passwords", page: "passwords", label: "Passwords" },
  {
    id: "hune-appmenu-extensions",
    page: "extensions",
    label: "Extensions",
    shortcut: "Ctrl+Shift+A",
  },
];

/** The three states of the theme row, in the order they are drawn. */
export const THEME_CHOICES = ["system", "day", "night"] as const;

/** The order of the menu; "-" is a separator. Ids not listed are hidden. */
export const MENU_ORDER = [
  UPDATE_ITEM,
  "appMenu-new-tab-button2",
  "appMenu-new-window-button2",
  "appMenu-new-private-window-button2",
  "-",
  HISTORY_ITEM,
  ...PAGE_ITEMS.map((p) => p.id),
  "-",
  // No zoom row (RC6, E1): Ctrl+wheel zooms like a pinch and the address
  // field shows the level while a page is zoomed.
  "appMenu-find-button2",
  "appMenu-print-button2",
  TRANSLATE_ITEM,
  "appMenu-more-button2",
  "-",
  THEME_ITEM,
  MEMORY_ITEM,
  SETTINGS_ITEM,
  HELP_ITEM,
  REPORT_ITEM,
  "-",
  "appMenu-quit-button2",
];

const RECENT_TABS = 3;
const RECENT_PAGES = 15;

/**
 * The height of a recent page's row so the list's room holds whole rows
 * (RC17): null when every row fits at its own height; otherwise the room
 * shared by as many rows as fit (each a few pixels taller, never shorter).
 */
export function recentRowHeight(
  room: number,
  row: number,
  rows: number,
): number | null {
  if (row <= 0 || room <= 0 || rows * row <= room + 0.5) return null;
  const n = Math.floor((room + 0.5) / row);
  if (n < 1) return null;
  return Math.floor((room / n) * 100) / 100;
}
const TITLE_MAX = 44;

type OpenTab = (url: string) => void;

/** Memory as shown at the right of its line: "612 MB", "1.4 GB". */
export function formatMemory(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  if (mb >= 1024) {
    return tr("{n} GB").replace("{n}", (mb / 1024).toFixed(1));
  }
  return tr("{n} MB").replace("{n}", String(Math.round(mb)));
}

/** A title cut to fit the submenu, with an ellipsis. */
export function shorten(text: string, max = TITLE_MAX): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export interface MenuPage {
  /** Index to pass to the session store for a closed tab, else -1. */
  index: number;
  title: string;
  url: string;
}

/** The closed tabs the session store reports, newest first, as lines. */
export function closedTabLines(data: unknown, max = RECENT_TABS): MenuPage[] {
  if (!Array.isArray(data)) return [];
  const lines: MenuPage[] = [];
  data.forEach((raw, index) => {
    const e = raw as {
      title?: string;
      state?: { index?: number; entries?: { title?: string; url?: string }[] };
    } | null;
    const entries = e?.state?.entries ?? [];
    const entry = entries[(e?.state?.index ?? entries.length) - 1] ??
      entries[entries.length - 1];
    const url = entry?.url ?? "";
    const title = (e?.title || entry?.title || url).trim();
    if (title && lines.length < max) {
      lines.push({ index, title: shorten(title), url });
    }
  });
  return lines;
}

/** Visited pages, newest first, without the pages already listed above. */
export function recentPageLines(
  pages: { title?: string; url: string }[],
  skip: string[],
  max = RECENT_PAGES,
): MenuPage[] {
  const seen = new Set(skip);
  const lines: MenuPage[] = [];
  for (const p of pages) {
    if (lines.length >= max) break;
    if (!p.url || seen.has(p.url)) continue;
    seen.add(p.url);
    lines.push({
      index: -1,
      title: shorten(p.title || p.url, 120),
      url: p.url,
    });
  }
  return lines;
}

interface PlacesNode {
  title: string;
  uri: string;
}
interface PlacesRoot {
  containerOpen: boolean;
  childCount: number;
  getChild(i: number): PlacesNode;
}
interface PlacesHistory {
  getNewQuery(): unknown;
  getNewQueryOptions(): {
    sortingMode: number;
    maxResults: number;
    resultType: number;
    SORT_BY_DATE_DESCENDING: number;
    RESULTS_AS_URI: number;
  };
  executeQuery(q: unknown, o: unknown): { root: PlacesRoot };
}

type MenuWindow = Window & {
  PanelUI?: {
    showSubView(id: string, anchor?: Element | null): void;
    hide?(): void;
  };
  PanelMultiView?: { forNode(n: Element | null): { goBack(): void } | null };
  PlacesUtils?: { history: PlacesHistory };
};

type Commandable = XULElement & { doCommand(): void };

function button(
  doc: Document,
  id: string,
  label: string,
  shortcut?: string,
): Element {
  const b = doc.createXULElement("toolbarbutton");
  if (id) b.id = id;
  b.className = "subviewbutton";
  b.setAttribute("label", label);
  if (shortcut) {
    b.setAttribute("shortcut", localKeys(shortcut, huneLang()));
  }
  return b;
}

/** Puts the main menu in Hune's order; returns the function that undoes it. */
export function huneAppMenu(doc: Document, openTab: OpenTab): () => void {
  const win = doc.defaultView as MenuWindow;
  const session = (globalThis as unknown as {
    SessionStore: {
      undoCloseTab(w: Window, i?: number): void;
      getClosedTabData(w: Window): unknown[];
    };
  }).SessionStore;
  const undoClose = session;

  const currentMode = () =>
    parseMode(Services.prefs.getStringPref(THEME_MODE_PREF, "system"));

  const syncTheme = () => {
    const mode = currentMode();
    for (const b of doc.querySelectorAll(`#${THEME_ITEM} .hune-theme-opt`)) {
      const on = b.getAttribute("data-mode") === mode;
      b.toggleAttribute("checked", on);
      b.setAttribute("aria-pressed", String(on));
    }
  };

  const makeTheme = (): Element => {
    const row = doc.createXULElement("toolbaritem");
    row.id = THEME_ITEM;
    row.className = "hune-appmenu-row";
    const label = doc.createXULElement("label");
    label.className = "hune-appmenu-row-label";
    label.setAttribute("value", tr("Theme"));
    row.append(label);
    const seg = doc.createXULElement("hbox");
    seg.className = "hune-theme-seg";
    for (const mode of THEME_CHOICES) {
      const b = doc.createXULElement("toolbarbutton");
      b.className = "hune-theme-opt";
      b.setAttribute("data-mode", mode);
      b.setAttribute("tooltiptext", tr(MODE_LABEL[mode]));
      b.setAttribute("aria-label", tr(MODE_LABEL[mode]));
      b.setAttribute("closemenu", "none");
      b.addEventListener("command", () => {
        Services.prefs.setStringPref(THEME_MODE_PREF, mode);
        syncTheme();
      });
      seg.append(b);
    }
    row.append(seg);
    return row;
  };

  const memoryTotal = async (): Promise<number> => {
    const info = await ChromeUtils.requestProcInfo();
    return (info.memory ?? 0) +
      (info.children ?? []).reduce(
        (sum: number, p: { memory?: number }) => sum + (p.memory ?? 0),
        0,
      );
  };
  let memoryTimer: number | undefined;
  const refreshMemory = async () => {
    const item = doc.getElementById(MEMORY_ITEM);
    if (!item) return;
    try {
      item.setAttribute("shortcut", formatMemory(await memoryTotal()));
    } catch (e) {
      console.error("[HuneAppMenu] memory", e);
    }
  };
  const stopMemory = () => {
    if (memoryTimer !== undefined) win.clearInterval(memoryTimer);
    memoryTimer = undefined;
  };
  const startMemory = () => {
    stopMemory();
    refreshMemory();
    memoryTimer = win.setInterval(refreshMemory, 2000);
  };

  const make = (id: string): Element | null => {
    if (id === THEME_ITEM) return makeTheme();
    if (id === MEMORY_ITEM) {
      const memory = button(doc, id, tr("Memory"));
      memory.addEventListener("command", () => openTab(pageFor("memory")));
      return memory;
    }
    if (id === SETTINGS_ITEM) {
      const item = button(doc, id, tr("Settings"), "Ctrl+,");
      item.addEventListener("command", () => openTab(pageFor("settings")));
      return item;
    }
    if (id === TRANSLATE_ITEM) {
      const item = button(doc, id, tr("Translate page"));
      item.addEventListener(
        "command",
        () =>
          (doc.getElementById(TRANSLATE_COMMAND) as Commandable | null)
            ?.doCommand(),
      );
      return item;
    }
    if (id === HELP_ITEM) {
      const item = button(doc, id, tr("Help and what's new"));
      item.addEventListener("command", () => {
        openTab(
          Services.prefs.getStringPref(
            HELP_PAGE_PREF,
            "https://github.com/hune-browser/hune/releases/latest",
          ),
        );
      });
      return item;
    }
    if (id === REPORT_ITEM) {
      const item = button(doc, id, tr("Report a problem"));
      item.addEventListener("command", () => {
        // The page captures the tab the user came from, not the last tab.
        const win = doc.defaultView as unknown as {
          huneFeedbackOpener?: unknown;
          gBrowser?: { selectedTab?: unknown };
        };
        win.huneFeedbackOpener = win.gBrowser?.selectedTab;
        openTab(pageFor("feedback"));
      });
      return item;
    }
    if (id === HISTORY_ITEM) {
      const item = button(doc, id, tr("History"));
      item.classList.add("subviewbutton-nav");
      item.setAttribute("closemenu", "none");
      item.addEventListener("command", () => {
        win.PanelUI?.showSubView(HISTORY_VIEW, item);
      });
      return item;
    }
    const page = PAGE_ITEMS.find((p) => p.id === id);
    if (page) {
      const item = button(doc, id, tr(page.label), page.shortcut);
      item.addEventListener("command", () => openTab(pageFor(page.page)));
      return item;
    }
    return null;
  };

  const makeHistoryView = (): Element => {
    const view = doc.createXULElement("panelview");
    view.id = HISTORY_VIEW;
    const body = doc.createXULElement("vbox");
    body.className = "panel-subview-body";
    // "Show all history" stays under the scrolling list (RC13, C5).
    const footer = doc.createXULElement("vbox");
    footer.className = "hune-appmenu-footer";
    view.append(body, footer);
    return view;
  };

  const recentPages = (): { title?: string; url: string }[] => {
    const pages: { title?: string; url: string }[] = [];
    try {
      const h = win.PlacesUtils?.history;
      if (!h) return pages;
      const o = h.getNewQueryOptions();
      o.sortingMode = o.SORT_BY_DATE_DESCENDING;
      o.maxResults = RECENT_PAGES + RECENT_TABS + 4;
      o.resultType = o.RESULTS_AS_URI;
      const root = h.executeQuery(h.getNewQuery(), o).root;
      root.containerOpen = true;
      for (let i = 0; i < root.childCount; i++) {
        const n = root.getChild(i);
        pages.push({ title: n.title, url: n.uri });
      }
      root.containerOpen = false;
    } catch (e) {
      console.error("[HuneAppMenu] recent pages", e);
    }
    return pages;
  };

  /** The History submenu: filled each time it opens, from live data. */
  const fillHistory = () => {
    const body = doc.querySelector(`#${HISTORY_VIEW} .panel-subview-body`);
    if (!body) return;
    body.replaceChildren();
    const sep = () => body.append(doc.createXULElement("toolbarseparator"));
    const head = (text: string) => {
      const l = doc.createXULElement("label");
      l.className = "hune-appmenu-head";
      l.setAttribute("value", text);
      body.append(l);
    };
    // A page line: its icon, its title on one line, the full title and the
    // address in the tooltip; a click opens it, a middle click in a new tab.
    const pageLine = (into: Element, p: MenuPage, run: () => void) => {
      const b = button(doc, "", p.title);
      b.classList.add("hune-appmenu-page");
      if (p.url) {
        b.setAttribute("image", `page-icon:${p.url}`);
        b.setAttribute(
          "tooltiptext",
          `${p.title}
${p.url}`,
        );
      }
      b.addEventListener("command", run);
      b.addEventListener("click", (e) => {
        if ((e as MouseEvent).button === 1 && p.url) {
          e.preventDefault();
          openTab(p.url);
          win.PanelUI?.hide?.();
        }
      });
      into.append(b);
    };

    const back = button(doc, "", tr("History"));
    back.className = "subviewbutton hune-appmenu-back";
    back.setAttribute("closemenu", "none");
    back.addEventListener("command", () => {
      win.PanelMultiView?.forNode(doc.getElementById("appMenu-multiView"))
        ?.goBack();
    });
    body.append(back);

    let closed: MenuPage[] = [];
    try {
      closed = closedTabLines(session.getClosedTabData(win));
    } catch (e) {
      console.error("[HuneAppMenu] closed tabs", e);
    }
    const last = button(
      doc,
      "",
      tr("Reopen the last closed tab"),
      "Ctrl+Shift+T",
    );
    last.addEventListener("command", () => undoClose.undoCloseTab(win, 0));
    last.toggleAttribute("disabled", closed.length === 0);
    body.append(last);
    const clear = button(doc, "", tr("Clear recent history…"));
    clear.addEventListener(
      "command",
      () =>
        (doc.getElementById("Tools:Sanitize") as Commandable | null)
          ?.doCommand(),
    );
    body.append(clear);

    if (closed.length) {
      sep();
      head(tr("Recently closed tabs"));
      for (const c of closed) {
        pageLine(body, c, () => undoClose.undoCloseTab(win, c.index));
      }
    }
    const recent = recentPageLines(recentPages(), closed.map((c) => c.url));
    if (recent.length) {
      sep();
      head(tr("Recent pages"));
      const list = doc.createXULElement("vbox");
      list.className = "hune-appmenu-recent";
      for (const r of recent) pageLine(list, r, () => openTab(r.url));
      body.append(list);
    }

    const footer = doc.querySelector(`#${HISTORY_VIEW} .hune-appmenu-footer`);
    footer?.replaceChildren();
    const all = button(doc, "", tr("Show all history"), "Ctrl+H");
    all.addEventListener("command", () => openTab(pageFor("history")));
    footer?.append(all);
  };

  const fill = () => {
    const view = doc.getElementById(MAIN_VIEW);
    const body = view?.querySelector(".panel-subview-body");
    if (!view || !body) return;
    body.setAttribute("hune-ordered", "true");
    if (!doc.getElementById(HISTORY_VIEW)) {
      view.parentElement?.append(makeHistoryView());
    }
    let sep = 0;
    for (const id of MENU_ORDER) {
      if (id === UPDATE_ITEM) continue;
      let node: Element | null;
      if (id === "-") {
        const sepId = `hune-appmenu-sep-${sep++}`;
        node = doc.getElementById(sepId);
        if (!node) {
          node = doc.createXULElement("toolbarseparator");
          node.id = sepId;
        }
      } else {
        node = doc.getElementById(id) ?? make(id);
        if (id === QUIT_ITEM && node) {
          node.removeAttribute("data-l10n-id");
          node.setAttribute("label", tr("Quit Hune"));
        }
      }
      if (node) body.append(node);
    }
    // Hidden or disabled as Firefox decides for the page (engine not
    // supported, an address a page cannot be translated on).
    const translate = doc.getElementById(TRANSLATE_ITEM);
    const command = doc.getElementById(TRANSLATE_COMMAND) as HTMLElement | null;
    if (translate) {
      translate.toggleAttribute("hidden", !command || !!command.hidden);
      translate.toggleAttribute(
        "disabled",
        !command || command.hasAttribute("disabled"),
      );
    }
    // The update line is added by HuneUpdate when one is ready; it stays first.
    const update = doc.getElementById(UPDATE_ITEM);
    if (update) body.prepend(update);
    syncTheme();
  };

  // RC17 (shot 80): the submenu has the main menu's height, so the list
  // takes the room down to "Show all history" (menus.css) in whole rows.
  const fitRecent = () => {
    const list = doc.querySelector<HTMLElement>(
      `#${HISTORY_VIEW} .hune-appmenu-recent`,
    );
    if (!list) return;
    list.style.removeProperty("--hune-recent-row");
    const first = list.firstElementChild?.getBoundingClientRect().height ?? 0;
    const row = recentRowHeight(list.clientHeight, first, list.children.length);
    if (row) list.style.setProperty("--hune-recent-row", `${row}px`);
  };
  const onShowing = (e: Event) => {
    const id = (e.target as Element | null)?.id;
    if (id === MAIN_VIEW) {
      fill();
      startMemory();
    } else if (id === HISTORY_VIEW) {
      fillHistory();
      win.requestAnimationFrame(fitRecent);
    }
  };
  const onShown = (e: Event) => {
    if ((e.target as Element | null)?.id === HISTORY_VIEW) fitRecent();
  };
  const onHiding = (e: Event) => {
    if ((e.target as Element | null)?.id === MAIN_VIEW) stopMemory();
  };
  doc.addEventListener("ViewShowing", onShowing, true);
  doc.addEventListener("ViewShown", onShown, true);
  doc.addEventListener("ViewHiding", onHiding, true);
  fill();

  return () => {
    stopMemory();
    doc.removeEventListener("ViewShowing", onShowing, true);
    doc.removeEventListener("ViewShown", onShown, true);
    doc.removeEventListener("ViewHiding", onHiding, true);
    const own = [
      THEME_ITEM,
      MEMORY_ITEM,
      SETTINGS_ITEM,
      HELP_ITEM,
      REPORT_ITEM,
      TRANSLATE_ITEM,
      HISTORY_ITEM,
      HISTORY_VIEW,
      ...PAGE_ITEMS.map((p) => p.id),
    ];
    for (const id of own) doc.getElementById(id)?.remove();
  };
}
