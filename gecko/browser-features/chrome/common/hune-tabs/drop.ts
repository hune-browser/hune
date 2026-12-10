/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// An open folder is a generous drop target (RC14, U5; Thomas: dropping a
// tab into an open folder was hard). Firefox decides where a dragged tab
// lands from the dragged tab's leading edge and how far it overlaps a row
// (browser.tabs.dragDrop.moveOverThresholdPercent, 80): over the top of a
// folder's row it lands before the folder, under the last tab's middle
// after it. That logic is in the runtime (tabbrowser/drag-and-drop.js),
// which Hune does not change. Hune listens to the same dragover after
// Firefox, on the same element, and when the pointer is on an open folder's
// plate (its row, any of its tabs, the gaps between them, down to its last
// tab) while Firefox would drop outside it, sets the drop into that folder
// through the drag data Firefox's drop reads (dropElement, dropBefore), and
// shows Firefox's own "into a folder" cue. A folded folder is left alone:
// it refuses a dropped tab, as wanted.

/** A row's top and bottom, in px, where it lies without the drag's shift. */
export interface DropRow {
  top: number;
  bottom: number;
}

/** An open folder: its own row and its tabs that are not being moved. */
export interface DropFolder {
  header: DropRow;
  tabs: DropRow[];
}

/** Where a drop at `y` goes: before or after a tab of a folder. */
export interface FolderDrop {
  folder: number;
  tab: number;
  before: boolean;
}

/**
 * The folder whose plate holds the pointer, and the tab the dragged one
 * goes next to: on the folder's row, before its first tab; on a tab's row,
 * before it in its upper half and after it in its lower half; in a gap,
 * before the tab under the gap. Null off every plate.
 */
export function folderDropAt(
  y: number,
  folders: DropFolder[],
): FolderDrop | null {
  for (const [folder, f] of folders.entries()) {
    if (!f.tabs.length) continue;
    const last = f.tabs[f.tabs.length - 1];
    if (y < f.header.top || y > last.bottom) continue;
    if (y < f.header.bottom) return { folder, tab: 0, before: true };
    for (const [tab, row] of f.tabs.entries()) {
      if (y < row.top) return { folder, tab, before: true };
      if (y <= row.bottom) {
        return { folder, tab, before: y < (row.top + row.bottom) / 2 };
      }
    }
  }
  return null;
}

/** The px Firefox's drag moved an element by (its translateY). */
export function dragShift(transform: string): number {
  const m = /translateY\((-?[\d.]+)px\)/.exec(transform);
  return m ? Number(m[1]) : 0;
}

type Tab = XULElement & {
  pinned?: boolean;
  hidden?: boolean;
  group?: Group | null;
  _dragData?: {
    movingTabsSet?: Set<Element>;
    fromTabList?: boolean;
    dropElement?: Element | null;
    dropBefore?: boolean;
    shouldCreateGroupOnDrop?: boolean;
    shouldDropIntoCollapsedTabGroup?: boolean;
  };
};

type Group = XULElement & {
  collapsed: boolean;
  color?: string;
  tabs: Tab[];
};

interface DragAndDrop {
  _clearDragOverGroupingTimer?(): void;
  _resetGroupTarget?(el: Element | null): void;
  _setDragOverGroupColor?(color: string | null | undefined): void;
}

const TAB_DROP_TYPE = "application/x-moz-tabbrowser-tab";

/** Starts the generous drop on open folders; returns what stops it. */
export function folderDropTarget(strip: XULElement): () => void {
  const doc = strip.ownerDocument as Document;
  const rest = (el: Element): DropRow => {
    const r = el.getBoundingClientRect();
    const dy = dragShift(
      (el as HTMLElement).style?.getPropertyValue("transform") ?? "",
    );
    return { top: r.top - dy, bottom: r.bottom - dy };
  };
  const onDragOver = (e: Event) => {
    const event = e as DragEvent;
    const dt = event.dataTransfer;
    if (!dt || dt.mozTypesAt(0)[0] !== TAB_DROP_TYPE) return;
    if (strip.getAttribute("orient") !== "vertical") return;
    // Firefox moves rows (movingtab) only for a move in this window.
    if (!strip.hasAttribute("movingtab")) return;
    const dragged = dt.mozGetDataAt(TAB_DROP_TYPE, 0) as Tab | null;
    const data = dragged?._dragData;
    if (
      !dragged || !data || data.fromTabList ||
      dragged.ownerDocument !== doc ||
      !dragged.classList.contains("tabbrowser-tab") || dragged.pinned
    ) return;
    const moving = data.movingTabsSet ?? new Set<Element>([dragged]);
    const open = [...strip.querySelectorAll("tab-group")].filter((g) => {
      const group = g as Group;
      const head = group.querySelector(":scope > .tab-group-label-container");
      return !group.collapsed && !!head &&
        head.getBoundingClientRect().height > 0;
    }) as Group[];
    const rows = open.map((g) =>
      g.tabs.filter((t) =>
        !moving.has(t) && !t.hidden && t.getBoundingClientRect().height > 0
      )
    );
    const at = folderDropAt(
      event.clientY,
      open.map((g, i) => ({
        header: rest(
          g.querySelector(":scope > .tab-group-label-container") as Element,
        ),
        tabs: rows[i].map(rest),
      })),
    );
    if (!at) return;
    const group = open[at.folder];
    const firefox = data.dropElement as Tab | null | undefined;
    // Already into this folder: Firefox's own place, and its own cue.
    if (
      firefox?.classList?.contains("tabbrowser-tab") &&
      firefox.group === group
    ) return;
    data.dropElement = rows[at.folder][at.tab];
    data.dropBefore = at.before;
    delete data.shouldCreateGroupOnDrop;
    delete data.shouldDropIntoCollapsedTabGroup;
    const dnd = (strip as unknown as { tabDragAndDrop?: DragAndDrop })
      .tabDragAndDrop;
    dnd?._clearDragOverGroupingTimer?.();
    dnd?._resetGroupTarget?.(doc.querySelector("[dragover-groupTarget]"));
    dnd?._setDragOverGroupColor?.(group.color);
    strip.removeAttribute("movingtab-group");
    strip.removeAttribute("movingtab-ungroup");
    strip.setAttribute("movingtab-addToGroup", "");
  };
  strip.addEventListener("dragover", onDragOver);
  return () => strip.removeEventListener("dragover", onDragOver);
}
