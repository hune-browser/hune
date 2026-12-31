/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The folder entries of the tab menu and the folder's own menu
// (design/refonte/09-folders.html). Firefox's "group" entries are hidden:
// the word is "folder" everywhere (CA-32).

import { tr } from "../hune-theme/locale.ts";
import { NEVER_SLEEP_ATTR } from "../tab-auto-unload/types.ts";
import { ICONS } from "../hune-spaces/looks.ts";

/** Firefox's group entries of the tab menu, replaced by Hune's. */
export const FIREFOX_GROUP_ITEMS = [
  "context_moveTabToNewGroup",
  "context_moveSplitViewToNewGroup",
  "context_moveTabToGroup",
  "context_ungroupTab",
  "context_ungroupSplitView",
  "context_addTabToGroup",
];

export const TAB_ITEM_NEW = "hune-folder-tab-new";
export const TAB_ITEM_MOVE = "hune-folder-tab-move";
export const TAB_ITEM_OUT = "hune-folder-tab-out";
/** RC10 (D3): the only way a tab leaves its folder closed for good. */
export const TAB_ITEM_DELETE = "hune-folder-tab-delete";
export const FOLDER_MENU_ID = "hune-folder-menu";

/** A folder as the menus show it. */
export interface FolderEntry {
  id: string;
  name: string;
  color: string;
  icon: string;
}

/** What the tab menu offers for the tabs it was opened on. */
export interface TabMenuState {
  /** The folders of the space the tabs may move to. */
  targets: FolderEntry[];
  /** Some of the tabs are in a folder. */
  inFolder: boolean;
  /** Some of the tabs can go in a folder (not pinned). */
  canFold: boolean;
}

/** The folders the tabs may move to: all but the one holding every tab. */
export function moveTargets(
  folders: FolderEntry[],
  tabFolders: readonly (string | null)[],
): FolderEntry[] {
  const own = tabFolders.length && tabFolders.every((f) => f === tabFolders[0])
    ? tabFolders[0]
    : null;
  return folders.filter((f) => f.id !== own);
}

/** A data: URL of a space icon drawn in a folder's colour (menu images). */
export function iconImage(icon: string, color: string): string {
  const d = ICONS[icon] ?? ICONS.gust;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function item(doc: Document, id: string, run: () => void): XULElement {
  const el = doc.createXULElement("menuitem") as XULElement;
  el.id = id;
  el.addEventListener("command", run);
  return el;
}

export interface TabMenuHooks {
  state: () => TabMenuState;
  addToNew: () => void;
  moveTo: (folderId: string) => void;
  takeOut: () => void;
  remove: () => void;
}

/**
 * Puts Hune's folder entries in the tab menu, where Firefox's group entries
 * stand (folders.css hides those). Returns the function that removes them.
 */
export function folderTabMenu(doc: Document, hooks: TabMenuHooks): () => void {
  const menu = doc.getElementById("tabContextMenu");
  if (!menu) return () => {};
  let added: XULElement[] = [];

  const build = () => {
    const anchor = FIREFOX_GROUP_ITEMS.map((id) => doc.getElementById(id))
      .find((el) => el?.parentElement === menu) ?? null;
    const addNew = item(doc, TAB_ITEM_NEW, hooks.addToNew);
    const move = doc.createXULElement("menu") as XULElement;
    move.id = TAB_ITEM_MOVE;
    const popup = doc.createXULElement("menupopup");
    popup.id = `${TAB_ITEM_MOVE}-popup`;
    popup.addEventListener("popupshowing", (e) => {
      if (e.target !== popup) return;
      popup.replaceChildren(
        ...hooks.state().targets.map((f) => {
          const el = item(
            doc,
            `${TAB_ITEM_MOVE}-${f.id}`,
            () => hooks.moveTo(f.id),
          );
          el.classList.add("menuitem-iconic", "hune-folder-target");
          el.setAttribute("label", f.name);
          el.setAttribute("image", iconImage(f.icon, f.color));
          return el;
        }),
      );
    });
    move.append(popup);
    const out = item(doc, TAB_ITEM_OUT, hooks.takeOut);
    const remove = item(doc, TAB_ITEM_DELETE, hooks.remove);
    remove.classList.add("hune-danger");
    added = [addNew, move, out, remove];
    if (anchor) anchor.before(...added);
    else menu.append(...added);
  };

  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    if (!added.length || !added[0].isConnected) {
      // Firefox's layout throws on items it does not know: let it arrange
      // the menu first (it does it once), then add Hune's.
      const tcm = (doc.defaultView as unknown as {
        TabContextMenu?: { _ensureMenuArranged?(m: Element): void };
      }).TabContextMenu;
      tcm?._ensureMenuArranged?.(menu);
      build();
    }
    const state = hooks.state();
    const [addNew, move, out, remove] = added;
    addNew.setAttribute("label", tr("Add to a new folder"));
    addNew.hidden = !state.canFold;
    move.setAttribute("label", tr("Move to folder"));
    move.hidden = !state.canFold || !state.targets.length;
    out.setAttribute("label", tr("Remove from folder"));
    out.hidden = !state.inFolder;
    remove.setAttribute("label", tr("Delete tab"));
    remove.hidden = !state.inFolder;
  };
  menu.addEventListener("popupshowing", onShowing);
  return () => {
    menu.removeEventListener("popupshowing", onShowing);
    for (const el of added) el.remove();
  };
}

export interface FolderMenuHooks {
  /** Marked "Never sleep" (#223). */
  neverSleep: () => boolean;
  setNeverSleep: (on: boolean) => void;
  edit: () => void;
  newTab: () => void;
  ungroup: () => void;
  remove: () => void;
}

/**
 * The folder's own menu (right click on a folder): edit, a new tab in it,
 * "Never sleep" (a checkbox), delete it and keep its tabs, delete it and
 * close its tabs. Returns the
 * menu; `hooks` is read when an entry is chosen.
 */
export function folderMenu(
  doc: Document,
  hooks: () => FolderMenuHooks,
): XULElement {
  const menu = doc.createXULElement("menupopup") as XULElement;
  menu.id = FOLDER_MENU_ID;
  const edit = item(doc, "hune-folder-edit", () => hooks().edit());
  const newTab = item(doc, "hune-folder-new-tab", () => hooks().newTab());
  const awake = item(
    doc,
    "hune-folder-never-sleep",
    () => hooks().setNeverSleep(!hooks().neverSleep()),
  );
  awake.setAttribute("type", "checkbox");
  const sep = doc.createXULElement("menuseparator");
  const ungroup = item(doc, "hune-folder-ungroup", () => hooks().ungroup());
  const remove = item(doc, "hune-folder-delete", () => hooks().remove());
  remove.classList.add("hune-danger");
  menu.append(edit, newTab, awake, sep, ungroup, remove);
  menu.addEventListener("popupshowing", (e) => {
    if (e.target !== menu) return;
    awake.setAttribute("label", tr("Never sleep"));
    setChecked(awake, hooks().neverSleep());
    edit.setAttribute("label", tr("Edit folder…"));
    newTab.setAttribute("label", tr("New tab in folder"));
    ungroup.setAttribute("label", tr("Delete folder, keep the tabs"));
    remove.setAttribute("label", tr("Delete folder and close its tabs"));
  });
  (doc.getElementById("mainPopupSet") ?? doc.documentElement)?.append(menu);
  return menu;
}

/** The tab menu's sleep entry (RC6, B5). */
export const TAB_ITEM_SLEEP = "hune-tab-sleep";

/** Tabs the sleep entry can put to sleep: loaded, not pinned, not busy. */
export function sleepable<
  T extends {
    pinned?: boolean;
    hasAttribute(name: string): boolean;
    group?: { hasAttribute(name: string): boolean } | null;
  },
>(tabs: readonly T[]): T[] {
  return tabs.filter((t) =>
    !t.pinned && !t.hasAttribute(NEVER_SLEEP_ATTR) &&
    !t.group?.hasAttribute(NEVER_SLEEP_ATTR) && !t.hasAttribute("pending") &&
    !t.hasAttribute("soundplaying") && !t.hasAttribute("sharing")
  );
}

export interface SleepMenuHooks<T> {
  tabs: () => T[];
  sleep: (tabs: T[]) => void;
}

/**
 * "Put to sleep" in the tab menu, after Reload (Firefox's own unload entry
 * stays hidden: folders.css). Shown when one of the tabs can sleep.
 * Returns the function that removes it.
 */
export function sleepTabMenu<
  T extends {
    pinned?: boolean;
    hasAttribute(name: string): boolean;
    group?: { hasAttribute(name: string): boolean } | null;
  },
>(doc: Document, hooks: SleepMenuHooks<T>): () => void {
  const menu = doc.getElementById("tabContextMenu");
  if (!menu) return () => {};
  const entry = item(doc, TAB_ITEM_SLEEP, () => {
    const tabs = sleepable(hooks.tabs());
    if (tabs.length) hooks.sleep(tabs);
  });
  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    if (!entry.isConnected) {
      const tcm = (doc.defaultView as unknown as {
        TabContextMenu?: { _ensureMenuArranged?(m: Element): void };
      }).TabContextMenu;
      tcm?._ensureMenuArranged?.(menu);
      const after = doc.getElementById("context_reloadSelectedTabs") ??
        doc.getElementById("context_reloadTab");
      if (after?.parentElement === menu) after.after(entry);
      else menu.append(entry);
    }
    const count = sleepable(hooks.tabs()).length;
    entry.setAttribute("label", tr("Put to sleep"));
    entry.hidden = count === 0;
  };
  menu.addEventListener("popupshowing", onShowing);
  return () => {
    menu.removeEventListener("popupshowing", onShowing);
    entry.remove();
  };
}

/** The tab menu's "Never sleep" entry (#223). */
export const TAB_ITEM_AWAKE = "hune-tab-never-sleep";

/** A checkbox entry is ticked by the attribute being "true"; unticked, it is
 *  absent, as in Firefox's own menus (never the string "false"). */
function setChecked(entry: Element, on: boolean): void {
  if (on) entry.setAttribute("checked", "true");
  else entry.removeAttribute("checked");
}

export interface AwakeMenuHooks {
  /** The entry's state for the tabs the menu is on (awake.ts awakeEntry). */
  state: () => { checked: boolean } | null;
  set: (on: boolean) => void;
}

/**
 * "Never sleep" in the tab menu, a checkbox after "Put to sleep". Hidden when
 * every tab is pinned (they never sleep). Returns the function that removes it.
 */
export function awakeTabMenu(doc: Document, hooks: AwakeMenuHooks): () => void {
  const menu = doc.getElementById("tabContextMenu");
  if (!menu) return () => {};
  const entry = item(doc, TAB_ITEM_AWAKE, () => {
    const state = hooks.state();
    if (state) hooks.set(!state.checked);
  });
  entry.setAttribute("type", "checkbox");
  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    if (!entry.isConnected) {
      const tcm = (doc.defaultView as unknown as {
        TabContextMenu?: { _ensureMenuArranged?(m: Element): void };
      }).TabContextMenu;
      tcm?._ensureMenuArranged?.(menu);
      const after = doc.getElementById(TAB_ITEM_SLEEP) ??
        doc.getElementById("context_reloadSelectedTabs") ??
        doc.getElementById("context_reloadTab");
      if (after?.parentElement === menu) after.after(entry);
      else menu.append(entry);
    }
    const state = hooks.state();
    entry.setAttribute("label", tr("Never sleep"));
    setChecked(entry, state?.checked ?? false);
    entry.hidden = !state;
  };
  menu.addEventListener("popupshowing", onShowing);
  return () => {
    menu.removeEventListener("popupshowing", onShowing);
    entry.remove();
  };
}

/** The panel menu's own entries (RC6, B2), first in #hune-layout-menu. */
export const PANEL_NEW_TAB = "hune-panel-new-tab";
export const PANEL_NEW_FOLDER = "hune-panel-new-folder";
const LAYOUT_MENU_ID = "hune-layout-menu";

/**
 * "New tab" and "New folder" at the head of the panel's right-click menu
 * (the layout menu of hune-theme/layout.ts, found by its id when it
 * opens), then a line, then its compact and layout choices. Returns the
 * function that removes them.
 */
export function panelMenuEntries(
  doc: Document,
  hooks: { newTab: () => void; newFolder: () => void },
): () => void {
  const newTab = item(doc, PANEL_NEW_TAB, hooks.newTab);
  const newFolder = item(doc, PANEL_NEW_FOLDER, hooks.newFolder);
  const sep = doc.createXULElement("menuseparator") as XULElement;
  sep.id = "hune-panel-sep";
  for (const el of [newTab, newFolder]) el.classList.add("menuitem-iconic");
  const onShowing = (e: Event) => {
    const popup = e.target as Element;
    if (popup.id !== LAYOUT_MENU_ID) return;
    if (newTab.parentElement !== popup) {
      popup.prepend(newTab, newFolder, sep);
    }
    newTab.setAttribute("label", tr("New tab"));
    newFolder.setAttribute("label", tr("New folder"));
  };
  doc.addEventListener("popupshowing", onShowing, true);
  return () => {
    doc.removeEventListener("popupshowing", onShowing, true);
    for (const el of [newTab, newFolder, sep]) el.remove();
  };
}

/** The tab menu's "Copy link" entry (#104). */
export const TAB_ITEM_COPY = "hune-tab-copy-link";

export interface CopyMenuHooks {
  /** The addresses of the tabs the menu is on. */
  urls: () => string[];
  copy: (text: string) => void;
}

/**
 * "Copy link" in the tab menu: the address of the tab, or one per line for
 * several. Returns the function that removes it.
 */
export function copyLinkTabMenu(
  doc: Document,
  hooks: CopyMenuHooks,
): () => void {
  const menu = doc.getElementById("tabContextMenu");
  if (!menu) return () => {};
  const entry = item(doc, TAB_ITEM_COPY, () => {
    const urls = hooks.urls().filter(Boolean);
    if (urls.length) hooks.copy(urls.join("\n"));
  });
  const onShowing = (e: Event) => {
    if (e.target !== menu) return;
    if (!entry.isConnected) {
      const tcm = (doc.defaultView as unknown as {
        TabContextMenu?: { _ensureMenuArranged?(m: Element): void };
      }).TabContextMenu;
      tcm?._ensureMenuArranged?.(menu);
      menu.append(entry);
    }
    entry.setAttribute("label", tr("Copy link"));
    entry.hidden = !hooks.urls().some(Boolean);
  };
  menu.addEventListener("popupshowing", onShowing);
  return () => {
    menu.removeEventListener("popupshowing", onShowing);
    entry.remove();
  };
}
