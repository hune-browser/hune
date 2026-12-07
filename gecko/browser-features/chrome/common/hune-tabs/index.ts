/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Tabs in Hune:
// - Folders are Firefox's tab groups with Hune's look and words (v0.9 P3,
//   design/refonte/09-folders.html): made from the sidebar's folder button,
//   from "Add to a new folder" in the tab menu, or by dragging a tab onto
//   another; each has a colour of the user's choice and an icon of the
//   space set, kept by the group id in hune.tabs.folders (looks.ts). Hune's
//   editor and menus replace Firefox's group panel and group entries.
// - A folder shows only in the space its tabs are in (hune-folder-away).
// - Folding a folder puts its tabs to sleep: folding unloads its tabs,
//   unfolding shows them asleep, and each wakes when opened. Pref
//   hune.tabs.folderSleep = false turns it off.
// - Pinned tabs are the Essentials: shown in every space, as tiles at the
//   top of the sidebar under "New tab", with no heading (redesign T2).
// - A new folder moves above the loose tabs: the sidebar lists folders,
//   then tabs (redesign T2).
// - Sleeping tabs are greyed (CSS in hune/chrome/theme/sidebar.css).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { tr } from "../hune-theme/locale.ts";
import { addSidebarAction } from "../hune-spaces/api.ts";
import { iconSvg } from "../hune-spaces/dialog.ts";
import { tabsToSleep } from "./sleep.ts";
import { folderAway, folderTarget } from "./folders.ts";
import {
  closeFolderEditor,
  EDITOR_ID,
  FOLDER_PLUS_PATH,
  type FolderDraft,
  openFolderEditor,
  pathSvg,
} from "./editor.ts";
import {
  type FolderEntry,
  folderMenu,
  folderTabMenu,
  moveTargets,
} from "./menus.ts";
import {
  type FolderLook,
  folderLookOf,
  newFolderLook,
  parseFolderLooks,
  withLook,
  withoutLook,
} from "./looks.ts";
import { FOLDER_SLEEP_PREF, FOLDERS_PREF, type TabLike } from "./types.ts";

type StripTab = TabLike & XULElement & {
  pinned: boolean;
  hidden: boolean;
  selected: boolean;
  group?: Folder | null;
};

type Folder = XULElement & {
  id: string;
  label: string;
  color: string;
  collapsed: boolean;
  tabs: StripTab[];
  labelElement?: Element;
  addTabs(tabs: StripTab[]): void;
  ungroupTabs(): void;
  select(): void;
};

interface Browser {
  tabs: StripTab[];
  selectedTab: StripTab;
  tabContainer: XULElement;
  tabGroupMenu?: Element & { activeGroup?: Folder | null };
  addTrustedTab(url: string, options?: object): StripTab;
  addTabGroup(tabs: StripTab[], options: object): Folder | null;
  getAllTabGroups(): Folder[];
  removeTabGroup(group: Folder): Promise<void>;
  ungroupTab(tab: StripTab): void;
  explicitUnloadTabs?(tabs: TabLike[]): void | Promise<void>;
  discardBrowser?(tab: TabLike, force: boolean): void;
  moveTabTo?(element: Element, options: { tabIndex: number }): void;
}

interface BrowserWindow {
  gBrowser?: Browser;
  BROWSER_NEW_TAB_URL?: string;
  TabContextMenu?: { contextTab: StripTab | null; contextTabs?: StripTab[] };
}

/** Marks a group drawn as a Hune folder (folders.css). */
const FOLDER_ATTR = "hune-folder";
const AWAY_ATTR = "hune-folder-away";

@noraComponent(import.meta.hot)
export default class HuneTabs extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as BrowserWindow & Window;
    const gb = win.gBrowser;
    if (!gb) return;
    const doc = document;
    const strip = gb.tabContainer;

    const readLooks = () =>
      parseFolderLooks(Services.prefs.getStringPref(FOLDERS_PREF, "{}"));
    const saveLook = (id: string, look: FolderLook) =>
      Services.prefs.setStringPref(
        FOLDERS_PREF,
        JSON.stringify(withLook(readLooks(), id, look)),
      );
    const forgetLook = (id: string) =>
      Services.prefs.setStringPref(
        FOLDERS_PREF,
        JSON.stringify(withoutLook(readLooks(), id)),
      );
    const folders = () => gb.getAllTabGroups();

    // ---- how a folder is drawn: its colour, its icon, its count

    const draw = (group: Folder, look: FolderLook) => {
      group.setAttribute(FOLDER_ATTR, look.icon);
      group.style.setProperty("--hune-folder", look.color);
      const box = group.querySelector(".tab-group-label-container");
      if (!box) return;
      let icon = box.querySelector(":scope > .hune-folder-icon");
      if (!icon) {
        icon = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
        icon.className = "hune-folder-icon";
        box.prepend(icon);
      }
      if (icon.getAttribute("icon") !== look.icon) {
        icon.setAttribute("icon", look.icon);
        icon.replaceChildren(iconSvg(doc, look.icon));
      }
      let count = box.querySelector(":scope > .hune-folder-count");
      if (!count) {
        count = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
        count.className = "hune-folder-count";
        box.append(count);
      }
      count.textContent = String(group.tabs.length);
      group.toggleAttribute(
        AWAY_ATTR,
        folderAway(group.tabs.map((t) => t.hidden)),
      );
    };
    const drawAll = () => {
      const looks = readLooks();
      for (const group of folders()) draw(group, folderLookOf(looks, group.id));
    };
    drawAll();
    const prefObserver = { observe: drawAll };
    Services.prefs.addObserver(FOLDERS_PREF, prefObserver);

    // A folder Hune or Firefox makes, or one the session restores.
    const onCreate = (e: Event) => {
      const group = e.target as Folder;
      const looks = readLooks();
      if (!looks[group.id]) {
        const used = folders().filter((g) => g !== group).map((g) =>
          folderLookOf(looks, g.id).color
        );
        saveLook(group.id, newFolderLook(used));
      } else draw(group, looks[group.id]);
    };
    // After the event: a closing tab is still in its folder when it fires.
    let redraw = 0;
    const onTabsMoved = () => {
      if (redraw) return;
      redraw = setTimeout(() => {
        redraw = 0;
        drawAll();
      }, 0);
    };
    const redrawOn = [
      "TabGrouped",
      "TabUngrouped",
      "TabShow",
      "TabHide",
      "TabOpen",
      "TabClose",
    ];
    strip.addEventListener("TabGroupCreate", onCreate);
    for (const type of redrawOn) strip.addEventListener(type, onTabsMoved);

    // ---- folding puts the folder's tabs to sleep

    const onCollapse = (e: Event) => {
      if (!Services.prefs.getBoolPref(FOLDER_SLEEP_PREF, true)) return;
      const group = e.target as Folder;
      const tabs = tabsToSleep(group.tabs ?? []);
      const probe =
        ((doc.defaultView as unknown as { __huneFolderSleep?: unknown[] })
          .__huneFolderSleep ??= []);
      probe.push({
        all: group.tabs?.length ?? -1,
        sleeping: tabs.length,
        hasUnload: typeof gb.explicitUnloadTabs,
        hasDiscard: typeof gb.discardBrowser,
      });
      if (!tabs.length) return;
      // Firefox's own unload first (it asks the pages); what it left awake
      // is discarded outright, so a folded folder always gives its memory back.
      Promise.resolve(gb.explicitUnloadTabs?.(tabs)).catch((err) => {
        probe.push({ err: String(err) });
        console.error("[HuneTabs] folder sleep", err);
      }).then(() => {
        for (const tab of tabs) {
          if (tab.selected || tab.hasAttribute("pending")) continue;
          try {
            gb.discardBrowser?.(tab, true);
          } catch (err) {
            probe.push({ discardErr: String(err) });
            console.error("[HuneTabs] folder discard", err);
          }
        }
      });
    };
    strip.addEventListener("TabGroupCollapse", onCollapse);

    // ---- making, editing and deleting folders

    // A new folder moves above the loose tabs (not one restored with the
    // session: its place was chosen before).
    const moveAbove = (group: Folder) => {
      setTimeout(() => {
        try {
          const index = folderTarget(
            gb.tabs.map((t) => ({
              pinned: t.pinned,
              hidden: t.hidden,
              group: t.group?.id ?? null,
            })),
            group.id,
          );
          if (index >= 0 && group.isConnected) {
            gb.moveTabTo?.(group, { tabIndex: index });
          }
        } catch (err) {
          console.error("[HuneTabs] folder order", err);
        }
      }, 0);
    };

    const show = (group: Folder, draft: FolderDraft) => {
      group.label = draft.name;
      draw(group, draft.look);
    };

    const newTab = () =>
      gb.addTrustedTab(win.BROWSER_NEW_TAB_URL ?? "about:newtab", {
        inBackground: false,
      });

    const usedColors = () => {
      const looks = readLooks();
      return folders().map((g) => folderLookOf(looks, g.id).color);
    };

    /** Makes a folder of `tabs` (a new tab when none) after the editor. */
    const create = async (tabs: StripTab[], anchor: Element | null) => {
      const draft = await openFolderEditor(doc, {
        mode: "create",
        draft: { name: tr("New folder"), look: newFolderLook(usedColors()) },
        anchor,
      });
      if (!draft) return;
      const fresh = !tabs.length;
      const members = fresh ? [newTab()] : tabs;
      const first = members[0];
      const group = gb.addTabGroup(members, {
        label: draft.name,
        insertBefore: first.group ?? first,
      });
      if (!group) return;
      saveLook(group.id, draft.look);
      draw(group, draft.look);
      moveAbove(group);
      if (fresh) gb.selectedTab = first;
    };

    const edit = async (group: Folder) => {
      const before: FolderDraft = {
        name: group.label,
        look: folderLookOf(readLooks(), group.id),
      };
      const draft = await openFolderEditor(doc, {
        mode: "edit",
        draft: before,
        anchor: group.labelElement ?? group,
        outsideSaves: true,
        preview: (d) => show(group, d),
      });
      if (!draft) {
        show(group, before);
        return;
      }
      show(group, draft);
      saveLook(group.id, draft.look);
    };

    // A folder Firefox made for the user (a tab dragged onto another): no
    // Firefox panel, Hune's editor instead; cancelling undoes the folder.
    const onCreateByUser = (e: Event) => {
      e.stopPropagation();
      const group = e.target as Folder;
      moveAbove(group);
      const look = folderLookOf(readLooks(), group.id);
      const before = { name: group.label || tr("New folder"), look };
      show(group, before);
      void openFolderEditor(doc, {
        mode: "create",
        draft: before,
        anchor: group.labelElement ?? group,
        outsideSaves: true,
        preview: (d) => show(group, d),
      }).then((draft) => {
        if (!draft) {
          group.ungroupTabs();
          forgetLook(group.id);
          return;
        }
        show(group, draft);
        saveLook(group.id, draft.look);
      });
    };
    strip.addEventListener("TabGroupCreateByUser", onCreateByUser);

    // Firefox's group panel never shows: Hune's editor opens instead.
    const onFirefoxPanel = (e: Event) => {
      const editor = gb.tabGroupMenu;
      if (!editor || (e.target as Element).parentElement !== editor) return;
      e.preventDefault();
      const group = editor.activeGroup;
      if (group) void edit(group);
    };
    doc.addEventListener("popupshowing", onFirefoxPanel, true);

    // ---- the folder's menu (right click on a folder)

    let menuGroup: Folder | null = null;
    const menu = folderMenu(doc, () => {
      const group = menuGroup!;
      return {
        edit: () => void edit(group),
        newTab: () => {
          const tab = newTab();
          group.addTabs([tab]);
          group.collapsed = false;
          gb.selectedTab = tab;
        },
        ungroup: () => {
          group.ungroupTabs();
          forgetLook(group.id);
        },
        remove: () => {
          const id = group.id;
          void gb.removeTabGroup(group).then(() => {
            if (!group.isConnected) forgetLook(id);
          });
        },
      };
    });
    const onLabelMenu = (e: Event) => {
      const target = e.target as Element;
      const label = target.closest?.(".tab-group-label-container");
      const group = label?.parentElement as Folder | null;
      if (!label || group?.localName !== "tab-group") return;
      e.preventDefault();
      e.stopPropagation();
      menuGroup = group;
      const m = e as MouseEvent;
      (menu as XULElement & {
        openPopupAtScreen(x: number, y: number, ctx: boolean, ev: Event): void;
      }).openPopupAtScreen(m.screenX, m.screenY, true, e);
    };
    strip.addEventListener("contextmenu", onLabelMenu, true);

    // ---- the tab menu's folder entries

    const contextTabs = () => {
      const tcm = win.TabContextMenu;
      const tabs = tcm?.contextTabs ??
        (tcm?.contextTab ? [tcm.contextTab] : []);
      return tabs.filter((t) => !t.pinned);
    };
    const removeTabMenu = folderTabMenu(doc, {
      state: () => {
        const tabs = contextTabs();
        const looks = readLooks();
        const entries: FolderEntry[] = folders()
          .filter((g) => !g.hasAttribute(AWAY_ATTR))
          .map((g) => ({
            id: g.id,
            name: g.label,
            ...folderLookOf(looks, g.id),
          }));
        return {
          targets: moveTargets(entries, tabs.map((t) => t.group?.id ?? null)),
          inFolder: tabs.some((t) => t.group),
          canFold: tabs.length > 0,
        };
      },
      addToNew: () => {
        const tabs = contextTabs();
        void create(tabs, tabs[0] ?? null);
      },
      moveTo: (id) => {
        folders().find((g) => g.id === id)?.addTabs(contextTabs());
      },
      takeOut: () => {
        for (const tab of contextTabs()) if (tab.group) gb.ungroupTab(tab);
      },
    });

    // ---- the folder button at the head of the sidebar

    const removeButton = addSidebarAction(doc, {
      id: "hune-folder-new",
      label: () => tr("New folder"),
      icon: pathSvg(doc, FOLDER_PLUS_PATH),
      run: (e) => void create([], e.currentTarget as Element),
    });

    onCleanup(() => {
      closeFolderEditor();
      doc.getElementById(EDITOR_ID)?.remove();
      removeButton();
      removeTabMenu();
      menu.remove();
      strip.removeEventListener("contextmenu", onLabelMenu, true);
      doc.removeEventListener("popupshowing", onFirefoxPanel, true);
      strip.removeEventListener("TabGroupCreateByUser", onCreateByUser);
      strip.removeEventListener("TabGroupCollapse", onCollapse);
      strip.removeEventListener("TabGroupCreate", onCreate);
      for (const type of redrawOn) strip.removeEventListener(type, onTabsMoved);
      clearTimeout(redraw);
      Services.prefs.removeObserver(FOLDERS_PREF, prefObserver);
    });
  }
}
