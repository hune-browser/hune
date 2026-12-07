/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The folder entries of the tab menu and the folder's own menu
// (design/refonte/09-folders.html). Firefox's "group" entries are hidden:
// the word is "folder" everywhere (CA-32).

import { tr } from "../hune-theme/locale.ts";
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
    added = [addNew, move, out];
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
    const [addNew, move, out] = added;
    addNew.setAttribute("label", tr("Add to a new folder"));
    addNew.hidden = !state.canFold;
    move.setAttribute("label", tr("Move to folder"));
    move.hidden = !state.canFold || !state.targets.length;
    out.setAttribute("label", tr("Remove from folder"));
    out.hidden = !state.inFolder;
  };
  menu.addEventListener("popupshowing", onShowing);
  return () => {
    menu.removeEventListener("popupshowing", onShowing);
    for (const el of added) el.remove();
  };
}

export interface FolderMenuHooks {
  edit: () => void;
  newTab: () => void;
  /** Keeps the folder after its tabs close, or stops keeping it. */
  keep: () => void;
  /** The folder is kept now (the entry says what it will do). */
  isKept: () => boolean;
  ungroup: () => void;
  remove: () => void;
}

/**
 * The folder's own menu (right click on a folder): edit, a new tab in it,
 * keep it after its tabs close, delete it and keep its tabs, delete it and close its tabs. Returns the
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
  const keep = item(doc, "hune-folder-keep", () => hooks().keep());
  const sep = doc.createXULElement("menuseparator");
  const ungroup = item(doc, "hune-folder-ungroup", () => hooks().ungroup());
  const remove = item(doc, "hune-folder-delete", () => hooks().remove());
  remove.classList.add("hune-danger");
  menu.append(edit, newTab, keep, sep, ungroup, remove);
  menu.addEventListener("popupshowing", (e) => {
    if (e.target !== menu) return;
    edit.setAttribute("label", tr("Edit folder…"));
    newTab.setAttribute("label", tr("New tab in folder"));
    keep.setAttribute(
      "label",
      hooks().isKept()
        ? tr("Stop keeping this folder")
        : tr("Keep this folder"),
    );
    ungroup.setAttribute("label", tr("Delete folder, keep the tabs"));
    remove.setAttribute("label", tr("Delete folder and close its tabs"));
  });
  (doc.getElementById("mainPopupSet") ?? doc.documentElement)?.append(menu);
  return menu;
}
