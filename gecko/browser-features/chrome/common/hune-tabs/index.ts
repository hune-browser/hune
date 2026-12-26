/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Tabs in Hune:
// - Folders are Firefox's tab groups with Hune's look and words (v0.9 P3,
//   design/refonte/09-folders.html): made from "New folder" in the panel's
//   right-click menu, from "Add to a new folder" in the tab menu, or by
//   dragging a tab onto another; each has a colour of the user's choice and
//   an icon of the space set, kept by the group id in hune.tabs.folders
//   (looks.ts). Hune's editor and menus replace Firefox's group panel and
//   group entries.
// - The rule (RC6, Thomas): a folder behaves like a tab. It stays where the
//   user put it (made in place, moved by dragging among tabs and folders),
//   keeps its tabs, and stays until the user deletes it: closing its last
//   tab leaves it in place with a new tab, so it never goes on its own, and
//   Firefox's session brings it back, tabs and history, when Hune starts
//   again. No pin and no kept copy: folders kept by RC5 ("Keep this
//   folder", hune.tabs.kept) are opened once as plain folders (kept.ts).
// - A tab in a folder is kept on purpose (#217): its hover x puts it to sleep
//   in its place; "Close Tab", Ctrl+W and "Delete tab" close it, and
//   Ctrl+Shift+T brings it back into its folder (Firefox's session
//   remembers the folder). The folder stays, with a new tab if it was the last.
// - A folder shows only in the space its tabs are in (hune-folder-away).
// - Folding a folder puts its tabs to sleep after a delay (pref
//   hune.tabs.folderSleepDelay, seconds, 10 minutes by default; 0 at once);
//   unfolding before it ends cancels it; each tab wakes when opened. Pref
//   hune.tabs.folderSleep = false turns it off.
// - A click anywhere on a folder's row (not only on its name) folds or
//   unfolds it.
// - A folder may have no icon; hune.tabs.folderIcon = false starts new
//   folders without one. hune.sidebar.showNewTab hides "New tab".
// - The tab menu puts tabs to sleep (RC6, B5); with hune.tabs.undoClose a
//   closed tab comes back from a short toast (undo.ts).
// - Pinned tabs are the Essentials: shown in every space, as tiles at the
//   top of the sidebar under "New tab", with no heading (redesign T2).
// - Sleeping tabs are greyed (CSS in hune/chrome/theme/sidebar.css).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { huneLang, tr } from "../hune-theme/locale.ts";
import { localKeys } from "../hune-theme/key-names.ts";
import { iconSvg } from "../hune-spaces/dialog.ts";
import { tabsToSleep } from "./sleep.ts";
import { hasDraft } from "../tab-auto-unload/drafts.ts";
import { closeClickTooEarly, cssMs } from "./closeguard.ts";
import { installShiftTab } from "./ctrltab.ts";
import {
  AWAKE_FOLDERS_PREF,
  awakeEntry,
  parseAwake,
  withAwake,
} from "./awake.ts";
import {
  NEVER_SLEEP_ATTR,
  NEVER_SLEEP_EVENT,
} from "../tab-auto-unload/types.ts";
import { closedKept, parseKept } from "./kept.ts";
import { closedByButton, folderAway } from "./folders.ts";
import { onHunePage } from "../hune-theme/sleeping-titles.ts";
import { folderDropTarget } from "./drop.ts";
import {
  closeFolderEditor,
  EDITOR_ID,
  type FolderDraft,
  openFolderEditor,
} from "./editor.ts";
import {
  awakeTabMenu,
  copyLinkTabMenu,
  type FolderEntry,
  folderMenu,
  folderTabMenu,
  moveTargets,
  panelMenuEntries,
  sleepTabMenu,
} from "./menus.ts";
import { savedPage, undoCloseToast } from "./undo.ts";
import { darkIcons } from "./icons.ts";
import { unreadCounts } from "./unread.ts";
import {
  type FolderLook,
  folderLookOf,
  newFolderLook,
  NO_ICON,
  parseFolderLooks,
  withLook,
  withoutLook,
} from "./looks.ts";
import {
  FOLDER_ICON_PREF,
  FOLDER_SLEEP_DELAY_PREF,
  FOLDER_SLEEP_PREF,
  FOLDERS_PREF,
  KEPT_PREF,
  type TabLike,
} from "./types.ts";

/** "New tab" may be hidden (Settings > Tabs and spaces). */
const SHOW_TAB_PREF = "hune.sidebar.showNewTab";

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

/** What Firefox's close calls carry: the event that asked for the close. */
type CloseOptions = {
  animate?: boolean;
  triggeringEvent?: Event;
  inMultiselection?: boolean;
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
  removeTab(tab: StripTab, options?: CloseOptions): void;
  ungroupTab(tab: StripTab): void;
  explicitUnloadTabs?(tabs: TabLike[]): void | Promise<void>;
  discardBrowser?(tab: TabLike): void;
  setInitialTabTitle?(
    tab: StripTab,
    title: string,
    opts?: { isContentTitle?: boolean },
  ): void;
  setIcon?(
    tab: StripTab,
    url: string,
    original?: string,
    principal?: unknown,
  ): void;
}

interface BrowserWindow {
  gBrowser?: Browser;
  BROWSER_NEW_TAB_URL?: string;
  TabContextMenu?: { contextTab: StripTab | null; contextTabs?: StripTab[] };
  closing?: boolean;
  SessionStore?: {
    setCustomTabValue?(tab: object, key: string, value: string): void;
    getCustomTabValue?(tab: object, key: string): string;
    deleteCustomTabValue?(tab: object, key: string): void;
    getTabState(tab: object): string;
    setTabState(tab: object, state: string): void;
  };
}

/** Marks a group drawn as a Hune folder (folders.css). */
const FOLDER_ATTR = "hune-folder";
const AWAY_ATTR = "hune-folder-away";
/** A folder's tab put to sleep by its x that Firefox could not unload. */
const CLOSED_ATTR = "hune-closed";

@noraComponent(import.meta.hot)
export default class HuneTabs extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as BrowserWindow & Window;
    const gb = win.gBrowser;
    if (!gb) return;
    const doc = document;
    const strip = gb.tabContainer;
    onCleanup(
      installShiftTab(win as unknown as Parameters<typeof installShiftTab>[0]),
    );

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

    // ---- "Never sleep" (#223): a tab's mark is an attribute, kept by the
    // session as a custom tab value and put back when the tab is restored; a
    // folder's is a pref (its id), drawn back on the folder as an attribute

    let awakeIds = new Set(
      parseAwake(Services.prefs.getStringPref(AWAKE_FOLDERS_PREF, "[]")),
    );
    const sendAwake = () => win.dispatchEvent(new Event(NEVER_SLEEP_EVENT));
    const setFolderAwake = (group: Folder, on: boolean) => {
      Services.prefs.setStringPref(
        AWAKE_FOLDERS_PREF,
        JSON.stringify(
          withAwake(
            parseAwake(Services.prefs.getStringPref(AWAKE_FOLDERS_PREF, "[]")),
            group.id,
            on,
          ),
        ),
      );
    };
    const setTabsAwake = (tabs: StripTab[], on: boolean) => {
      for (const tab of tabs) {
        if (on) {
          tab.setAttribute(NEVER_SLEEP_ATTR, "true");
          win.SessionStore?.setCustomTabValue?.(tab, NEVER_SLEEP_ATTR, "true");
        } else {
          tab.removeAttribute(NEVER_SLEEP_ATTR);
          win.SessionStore?.deleteCustomTabValue?.(tab, NEVER_SLEEP_ATTR);
        }
      }
      sendAwake();
    };
    const restoreMark = (tab: StripTab) => {
      if (tab.hasAttribute(NEVER_SLEEP_ATTR)) return;
      if (
        win.SessionStore?.getCustomTabValue?.(tab, NEVER_SLEEP_ATTR) === "true"
      ) tab.setAttribute(NEVER_SLEEP_ATTR, "true");
    };
    for (const tab of gb.tabs) restoreMark(tab);
    const onRestoring = (e: Event) => {
      restoreMark(e.target as StripTab);
      sendAwake();
    };
    strip.addEventListener("SSTabRestoring", onRestoring);
    const withIcon = () => Services.prefs.getBoolPref(FOLDER_ICON_PREF, true);
    const newTabUrl = () => win.BROWSER_NEW_TAB_URL ?? "about:newtab";

    // ---- how a folder is drawn: its colour, its icon, its count

    const draw = (group: Folder, look: FolderLook) => {
      group.setAttribute(FOLDER_ATTR, look.icon);
      if (awakeIds.has(group.id)) group.setAttribute(NEVER_SLEEP_ATTR, "true");
      else group.removeAttribute(NEVER_SLEEP_ATTR);
      group.style.setProperty("--hune-folder", look.color);
      const box = group.querySelector(".tab-group-label-container");
      if (!box) return;
      box.setAttribute("data-initial", Array.from(group.label || "")[0] ?? "");
      let icon = box.querySelector(":scope > .hune-folder-icon");
      if (look.icon === NO_ICON) icon?.remove();
      else {
        if (!icon) {
          icon = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
          icon.className = "hune-folder-icon";
          box.prepend(icon);
        }
        if (icon.getAttribute("icon") !== look.icon) {
          icon.setAttribute("icon", look.icon);
          icon.replaceChildren(iconSvg(doc, look.icon));
        }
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
      awakeIds = new Set(
        parseAwake(Services.prefs.getStringPref(AWAKE_FOLDERS_PREF, "[]")),
      );
      for (const group of folders()) draw(group, folderLookOf(looks, group.id));
    };

    // ---- RC5's kept folders, once: opened as plain folders, then forgotten

    const openIds = () => {
      const ids = new Set<string>();
      for (const w of Services.wm.getEnumerator("navigator:browser")) {
        const b = (w as unknown as BrowserWindow).gBrowser;
        for (const g of b?.getAllTabGroups() ?? []) ids.add(g.id);
      }
      return ids;
    };
    const migrateKept = () => {
      const text = Services.prefs.getStringPref(KEPT_PREF, "{}");
      if (text === "{}" || !text) return;
      Services.prefs.setStringPref(KEPT_PREF, "{}");
      for (
        const { id, folder } of closedKept(parseKept(text), openIds(), null)
      ) {
        if (!folder.tabs.length) continue;
        const tabs = folder.tabs.map((t) =>
          gb.addTrustedTab(t.url, {
            inBackground: true,
            createLazyBrowser: true,
            title: t.title,
          })
        );
        saveLook(id, { color: folder.color, icon: folder.icon });
        const group = gb.addTabGroup(tabs, {
          id,
          label: folder.name,
          insertBefore: tabs[0],
        });
        if (group) group.collapsed = true;
      }
    };
    try {
      migrateKept();
    } catch (err) {
      console.error("[HuneTabs] kept folders", err);
    }

    drawAll();
    const prefObserver = { observe: drawAll };
    Services.prefs.addObserver(FOLDERS_PREF, prefObserver);
    const awakeObserver = {
      observe: () => {
        drawAll();
        sendAwake();
      },
    };
    Services.prefs.addObserver(AWAKE_FOLDERS_PREF, awakeObserver);
    sendAwake();

    // A folder Hune or Firefox makes, or one the session restores.
    const onCreate = (e: Event) => {
      const group = e.target as Folder;
      const looks = readLooks();
      if (!looks[group.id]) {
        const used = folders().filter((g) => g !== group).map((g) =>
          folderLookOf(looks, g.id).color
        );
        saveLook(group.id, newFolderLook(used, withIcon()));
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
      "TabMove",
    ];
    strip.addEventListener("TabGroupCreate", onCreate);
    for (const type of redrawOn) strip.addEventListener(type, onTabsMoved);

    // O1: folders are drawn again whenever the sidebar changes shape (icons
    // only, compact), so none is left hidden by a stale mark.
    const shapeObserver = new MutationObserver(onTabsMoved);
    shapeObserver.observe(strip, { attributeFilter: ["expanded", "orient"] });
    shapeObserver.observe(doc.documentElement, {
      attributeFilter: ["hune-compact", "hune-compact-mode"],
    });

    // ---- a folder stays until it is deleted: its last tab closing leaves
    // a new tab in it (not when the folder or the window is being closed)

    const deleting = new Set<string>();
    const onLastTabClose = (e: Event) => {
      const tab = e.target as StripTab;
      const group = tab.group;
      // A tab moved to another window is not closed by the user.
      const adopted = (e as CustomEvent).detail?.adoptedBy;
      if (!group || win.closing || adopted || deleting.has(group.id)) return;
      const left = group.tabs.filter((t) =>
        t !== tab && !t.hasAttribute("closing")
      );
      if (left.length) return;
      // Firefox removes the group after this event: the new tab joins it
      // first, so the group is never empty.
      const fresh = gb.addTrustedTab(newTabUrl(), {
        inBackground: true,
        createLazyBrowser: true,
      });
      try {
        group.addTabs([fresh]);
      } catch (err) {
        console.error("[HuneTabs] folder kept with a new tab", err);
      }
    };
    strip.addEventListener("TabClose", onLastTabClose, true);

    // ---- #217 (Thomas): the hover x of a tab in a folder puts it to sleep
    // in its place (Firefox picks the next tab first when it is in front);
    // every other close (menu, Ctrl+W, middle click, code) closes it, and
    // the session restores it into its folder.

    const staysInFolder = (tab: StripTab) =>
      !!tab.group && !tab.pinned && !win.closing && !deleting.has(tab.group.id);
    // A page Firefox cannot unload (it lives in the main process) is drawn
    // asleep all the same, until opened. Not Hune's own pages, the new tab
    // page among them: they never sleep nor look so, and their x closes them.
    const closeAsleep = (tab: StripTab) => {
      if (tab.hasAttribute("pending")) return;
      void Promise.resolve(gb.explicitUnloadTabs?.([tab])).catch((err) => {
        console.error("[HuneTabs] close in a folder", err);
      }).then(() => {
        if (tab.isConnected && !tab.selected && !tab.hasAttribute("pending")) {
          tab.setAttribute(CLOSED_ATTR, "true");
        }
      });
    };
    const onSelectClosed = (e: Event) =>
      (e.target as Element).removeAttribute(CLOSED_ATTR);
    strip.addEventListener("TabSelect", onSelectClosed);
    const firefoxRemoveTab = gb.removeTab;
    const removeTab: Browser["removeTab"] = function (this: Browser, tab, o) {
      if (
        closedByButton(o) && !o?.inMultiselection && staysInFolder(tab) &&
        !onHunePage(tab as Parameters<typeof onHunePage>[0])
      ) {
        return closeAsleep(tab);
      }
      return firefoxRemoveTab.call(this, tab, o);
    };
    gb.removeTab = removeTab;

    // ---- folding puts the folder's tabs to sleep, after a delay

    const putToSleep = (tabs: StripTab[]) => {
      if (!tabs.length) return;
      // Firefox's own unload first (it asks the pages). One page that keeps
      // its unsaved work stops the whole batch: the others are discarded
      // one by one, never forced, so a page with a beforeunload handler
      // (unsaved work) stays awake (pre-release review).
      return Promise.resolve(gb.explicitUnloadTabs?.(tabs)).catch((err) => {
        console.error("[HuneTabs] sleep", err);
      }).then(() => {
        for (const tab of tabs) {
          if (tab.selected || tab.hasAttribute("pending")) continue;
          try {
            gb.discardBrowser?.(tab);
          } catch (err) {
            console.error("[HuneTabs] discard", err);
          }
        }
      });
    };

    const sleepTimers = new Map<Folder, number>();
    const sleepTabs = async (group: Folder) => {
      // No one asked for this sleep: a message being written stays (#461).
      const drafts = new Set<StripTab>();
      await Promise.all(
        tabsToSleep(group.tabs ?? []).map(async (tab) => {
          if (
            await hasDraft(tab.linkedBrowser as Parameters<typeof hasDraft>[0])
          ) {
            drafts.add(tab);
          }
        }),
      );
      // Unfolded while its pages answered: its tabs are in use again.
      if (!group.collapsed) return;
      const tabs = tabsToSleep(group.tabs ?? []).filter((t) => !drafts.has(t));
      const probe =
        ((doc.defaultView as unknown as { __huneFolderSleep?: unknown[] })
          .__huneFolderSleep ??= []);
      probe.push({
        all: group.tabs?.length ?? -1,
        sleeping: tabs.length,
        hasUnload: typeof gb.explicitUnloadTabs,
        hasDiscard: typeof gb.discardBrowser,
      });
      void putToSleep(tabs);
    };
    const onCollapse = (e: Event) => {
      if (!Services.prefs.getBoolPref(FOLDER_SLEEP_PREF, true)) return;
      const group = e.target as Folder;
      const seconds = Math.max(
        0,
        Services.prefs.getIntPref(FOLDER_SLEEP_DELAY_PREF, 600),
      );
      clearTimeout(sleepTimers.get(group));
      if (!seconds) return void sleepTabs(group);
      sleepTimers.set(
        group,
        setTimeout(() => {
          sleepTimers.delete(group);
          // Opened again, or gone, while it waited: nothing to do.
          if (group.isConnected && group.collapsed) void sleepTabs(group);
        }, seconds * 1000),
      );
    };
    const onExpand = (e: Event) => {
      const group = e.target as Folder;
      clearTimeout(sleepTimers.get(group));
      sleepTimers.delete(group);
    };
    strip.addEventListener("TabGroupExpand", onExpand);
    strip.addEventListener("TabGroupCollapse", onCollapse);

    // The whole row folds and unfolds the folder, not only its name (Firefox
    // handles the name itself: a click there is left alone).
    const onRowClick = (e: Event) => {
      const m = e as MouseEvent;
      const target = e.target as Element;
      if (m.button !== 0 || target.closest?.(".tab-group-label")) return;
      const box = target.closest?.(".tab-group-label-container");
      const group = box?.parentElement as Folder | null | undefined;
      if (!box || group?.localName !== "tab-group") return;
      e.preventDefault();
      group.collapsed = !group.collapsed;
    };
    strip.addEventListener("click", onRowClick);

    // Icons only: every tab has a close chip in the corner of its tile. A
    // click within --hune-close-delay of the pointer reaching the chip was
    // aimed at the tab: it selects it (#138); on the tab in front that is a
    // no-op (#250).
    const chipEnteredAt = new WeakMap<Element, number>();
    const onChipEnter = (e: Event) => {
      const chip = (e.target as Element).closest?.(".tab-close-button");
      const from = (e as MouseEvent).relatedTarget as Node | null;
      if (chip && !(from && chip.contains(from))) {
        chipEnteredAt.set(chip, performance.now());
      }
    };
    const onChipClick = (e: Event) => {
      const chip = (e.target as Element).closest?.(".tab-close-button");
      // Only the icons-only column has the chip (not the full list, nor a
      // horizontal strip if the layout switches).
      if (
        !chip || strip.hasAttribute("expanded") ||
        strip.getAttribute("orient") !== "vertical"
      ) return;
      const tab = chip.closest("tab");
      if (!tab) return;
      const guard = cssMs(
        getComputedStyle(doc.documentElement).getPropertyValue(
          "--hune-close-delay",
        ),
      );
      if (
        !closeClickTooEarly(chipEnteredAt.get(chip), performance.now(), guard)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      gb.selectedTab = tab;
    };
    strip.addEventListener("mouseover", onChipEnter, true);
    strip.addEventListener("click", onChipClick, true);

    // The tab's tooltip does not open over its close button: it would cover
    // the x it sits on and repeat the title of the row (#231).
    const tabTip = doc.getElementById("tabbrowser-tab-tooltip");
    const onTabTip = (e: Event) => {
      const node = (e.target as { triggerNode?: Element | null }).triggerNode;
      if (node?.closest?.(".tab-close-button")) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    tabTip?.addEventListener("popupshowing", onTabTip, true);

    // An open folder takes a tab dropped anywhere on its plate (RC14, U5).
    const stopFolderDrop = folderDropTarget(strip);

    // ---- making, editing and deleting folders

    const show = (group: Folder, draft: FolderDraft) => {
      group.label = draft.name;
      draw(group, draft.look);
    };

    const newTab = () =>
      gb.addTrustedTab(newTabUrl(), {
        inBackground: false,
      });

    const usedColors = () => {
      const looks = readLooks();
      return folders().map((g) => folderLookOf(looks, g.id).color);
    };

    /**
     * Makes a folder of `tabs` (a new tab when none) after the editor, where
     * its first tab is: a folder stays where the user makes or puts it.
     */
    const create = async (tabs: StripTab[], anchor: Element | null) => {
      const draft = await openFolderEditor(doc, {
        mode: "create",
        draft: {
          name: tr("New folder"),
          look: newFolderLook(usedColors(), withIcon()),
        },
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

    /**
     * How to bring a folder back after it is deleted: its name, look, place
     * and each tab with its whole history (the session's state of the tab).
     */
    const folderRestorer = (group: Folder) => {
      const name = group.label;
      const look = folderLookOf(readLooks(), group.id);
      const collapsed = group.collapsed;
      const awake = awakeIds.has(group.id);
      const states = group.tabs.map((t) => {
        try {
          return win.SessionStore?.getTabState(t) ?? null;
        } catch {
          return null;
        }
      });
      const first = gb.tabs.indexOf(group.tabs[0]);
      const after = gb.tabs.slice(first).find((t) => t.group !== group) ?? null;
      return () => {
        const tabs = states.map((state) => {
          // RC6 (G3): the tab is made on its own page, with its title and
          // icon, and they are set again after the session's restore: a
          // blank lazy tab kept "New tab" and the globe (verifier, 016).
          const page = savedPage(state);
          const tab = gb.addTrustedTab(page?.url ?? "about:blank", {
            inBackground: true,
            createLazyBrowser: true,
            ...(page ? { lazyTabTitle: page.title } : {}),
          });
          try {
            if (state) win.SessionStore?.setTabState(tab, state);
          } catch (err) {
            console.error("[HuneTabs] undo folder tab", err);
          }
          if (page) {
            const dress = () => {
              if (!tab.isConnected) return;
              if (tab.getAttribute("label") !== page.title) {
                gb.setInitialTabTitle?.(tab, page.title, {
                  isContentTitle: true,
                });
              }
              if (page.image && !tab.getAttribute("image")) {
                try {
                  // Firefox wants the page's principal for a remote icon.
                  const principal = Services.scriptSecurityManager
                    .createContentPrincipal(Services.io.newURI(page.url), {});
                  gb.setIcon?.(tab, page.image, page.image, principal);
                } catch (err) {
                  console.error("[HuneTabs] undo folder icon", err);
                }
              }
            };
            dress();
            win.setTimeout(dress, 0);
          }
          return tab;
        });
        if (!tabs.length) return;
        const anchor = after?.isConnected ? (after.group ?? after) : tabs[0];
        const back = gb.addTabGroup(tabs, {
          label: name,
          insertBefore: anchor,
        });
        if (!back) return;
        saveLook(back.id, look);
        if (awake) setFolderAwake(back, true);
        draw(back, look);
        back.collapsed = collapsed;
      };
    };

    // ---- the folder's menu (right click on a folder)

    let menuGroup: Folder | null = null;
    const menu = folderMenu(doc, () => {
      const group = menuGroup!;
      return {
        neverSleep: () => awakeIds.has(group.id),
        setNeverSleep: (on) => setFolderAwake(group, on),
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
          setFolderAwake(group, false);
        },
        remove: () => {
          const id = group.id;
          deleting.add(id);
          const done = undo.folderClosed(group.label, folderRestorer(group));
          void gb.removeTabGroup(group).then(() => {
            if (!group.isConnected) {
              forgetLook(id);
              setFolderAwake(group, false);
            }
          }).finally(() => {
            deleting.delete(id);
            done();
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
      return tcm?.contextTabs ?? (tcm?.contextTab ? [tcm.contextTab] : []);
    };
    const removeTabMenu = folderTabMenu(doc, {
      state: () => {
        const tabs = contextTabs().filter((t) => !t.pinned);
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
        const tabs = contextTabs().filter((t) => !t.pinned);
        void create(tabs, tabs[0] ?? null);
      },
      moveTo: (id) => {
        folders().find((g) => g.id === id)?.addTabs(
          contextTabs().filter((t) => !t.pinned),
        );
      },
      takeOut: () => {
        for (const tab of contextTabs()) if (tab.group) gb.ungroupTab(tab);
      },
      // Its folder, left empty, keeps a new tab: the rule above.
      remove: () => {
        for (const tab of contextTabs()) {
          if (tab.group) firefoxRemoveTab.call(gb, tab, { animate: true });
        }
      },
    });

    // ---- the tab menu's "Put to sleep" (B5)

    const removeSleepItem = sleepTabMenu(doc, {
      // Hune's own pages cannot sleep: not offered on them.
      tabs: () =>
        contextTabs().filter((t) =>
          !onHunePage(t as Parameters<typeof onHunePage>[0])
        ),
      sleep: (tabs) => {
        // The tab in front cannot sleep: another one comes forward first,
        // and the unload waits for the switch to end (the runtime does not
        // discard the tab it is still switching away from).
        if (!tabs.some((t) => t.selected)) {
          void putToSleep(tabsToSleep(tabs));
          return;
        }
        const switched = new Promise<void>((done) => {
          const timer = setTimeout(done, 1500);
          win.addEventListener("TabSwitchDone", () => {
            clearTimeout(timer);
            done();
          }, { once: true });
        });
        const awake = gb.tabs.find((t) =>
          !tabs.includes(t) && !t.hidden && !t.pinned
        ) ?? gb.tabs.find((t) => !tabs.includes(t) && !t.hidden);
        if (awake) gb.selectedTab = awake;
        else newTab();
        void switched.then(() => putToSleep(tabsToSleep(tabs)));
      },
    });

    const removeAwakeItem = awakeTabMenu(doc, {
      state: () =>
        awakeEntry(
          contextTabs().map((t) => ({
            pinned: t.pinned,
            marked: t.hasAttribute(NEVER_SLEEP_ATTR),
          })),
        ),
      set: (on) => setTabsAwake(contextTabs().filter((t) => !t.pinned), on),
    });

    const removeCopyItem = copyLinkTabMenu(doc, {
      urls: () =>
        contextTabs().map((t) => {
          const uri = (t as { linkedBrowser?: { currentURI?: nsIURI } })
            .linkedBrowser?.currentURI;
          // Without a user name and password written in the address, as the
          // address bar's own copy button does (hune-copy/index.ts).
          const shown = uri
            ? Services.io.createExposableURI(uri).displaySpec
            : "";
          return shown;
        }),
      copy: (text) =>
        Cc["@mozilla.org/widget/clipboardhelper;1"].getService(
          Ci.nsIClipboardHelper,
        ).copyString(text),
    });

    // ---- the panel's right-click menu: New tab and New folder first (B2)

    const removePanelEntries = panelMenuEntries(doc, {
      newTab: () => void newTab(),
      newFolder: () => void create([], null),
    });

    // ---- a closed tab, back from a toast (hune.tabs.undoClose, off by default)

    const undo = undoCloseToast(doc);

    // Dark favicons get a light plate at night (folders.css).
    const stopDarkIcons = darkIcons(doc, strip);

    // Icons only: a title's "(3)" becomes a badge on the favicon (UX 08-3).
    const stopUnread = unreadCounts(doc, strip);

    // "New tab" says its shortcut on hover, in the window's language (UX 03-6).
    const newTabRow = doc.getElementById("vertical-tabs-newtab-button");
    newTabRow?.setAttribute("hune-keys", localKeys("Ctrl+T", huneLang()));

    // "New tab" hidden by its setting (CSS reads this).
    const root = doc.documentElement;
    const showButtons = () => {
      root.toggleAttribute(
        "hune-hide-newtab",
        !Services.prefs.getBoolPref(SHOW_TAB_PREF, true),
      );
    };
    showButtons();
    const buttonsObserver = { observe: showButtons };
    Services.prefs.addObserver(SHOW_TAB_PREF, buttonsObserver);

    onCleanup(() => {
      closeFolderEditor();
      doc.getElementById(EDITOR_ID)?.remove();
      removePanelEntries();
      removeSleepItem();
      removeAwakeItem();
      removeCopyItem();
      strip.removeEventListener("SSTabRestoring", onRestoring);
      Services.prefs.removeObserver(AWAKE_FOLDERS_PREF, awakeObserver);
      undo.stop();
      stopDarkIcons();
      stopUnread();
      newTabRow?.removeAttribute("hune-keys");
      removeTabMenu();
      menu.remove();
      shapeObserver.disconnect();
      strip.removeEventListener("TabClose", onLastTabClose, true);
      strip.removeEventListener("TabSelect", onSelectClosed);
      for (const t of gb.tabs) t.removeAttribute(CLOSED_ATTR);
      if (gb.removeTab === removeTab) gb.removeTab = firefoxRemoveTab;
      strip.removeEventListener("contextmenu", onLabelMenu, true);
      doc.removeEventListener("popupshowing", onFirefoxPanel, true);
      strip.removeEventListener("TabGroupCreateByUser", onCreateByUser);
      strip.removeEventListener("TabGroupCollapse", onCollapse);
      strip.removeEventListener("TabGroupExpand", onExpand);
      strip.removeEventListener("click", onRowClick);
      strip.removeEventListener("mouseover", onChipEnter, true);
      strip.removeEventListener("click", onChipClick, true);
      tabTip?.removeEventListener("popupshowing", onTabTip, true);
      stopFolderDrop();
      for (const t of sleepTimers.values()) clearTimeout(t);
      Services.prefs.removeObserver(SHOW_TAB_PREF, buttonsObserver);
      root.removeAttribute("hune-hide-newtab");
      strip.removeEventListener("TabGroupCreate", onCreate);
      for (const type of redrawOn) strip.removeEventListener(type, onTabsMoved);
      clearTimeout(redraw);
      Services.prefs.removeObserver(FOLDERS_PREF, prefObserver);
    });
  }
}
