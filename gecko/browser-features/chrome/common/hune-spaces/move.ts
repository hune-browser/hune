/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// A tab moved to a space with other cookies (UX page 14, 14-6). The
// runtime moves a tab by its space label only: a tab of Personal put in
// Work kept Personal's cookies, in silence. A tab cannot change cookie jar,
// so Hune opens the same address again in the new space's jar, in its
// place, and closes the old one. The menu says so first: "Reopen in Work"
// instead of "Work", with a tooltip that the page loads again and what was
// typed on it is lost; a page that asks before it is left (unsaved work)
// asks, and saying no puts the tab back in its space, as it was.

import type Workspaces from "../workspaces/index.ts";
import {
  WORKSPACE_TAB_ATTRIBUTION_ID,
  WORKSPACE_TAB_MOVED_EVENT,
} from "../workspaces/utils/workspaces-static-names.ts";
import { workspacesDataStore } from "../workspaces/data/data.ts";
import { tr } from "../hune-theme/locale.ts";
import { containerOf } from "./signin-ui.ts";

type Service = NonNullable<ReturnType<typeof Workspaces.getCtx>>;
type SpaceId = Parameters<Service["changeWorkspace"]>[0];

type Tab = XULElement & {
  userContextId?: number;
  pinned: boolean;
  closing?: boolean;
  label: string;
  multiselected?: boolean;
  _tPos: number;
  linkedPanel?: string;
  linkedBrowser: XULElement & {
    currentURI: nsIURI;
    contentPrincipal?: nsIPrincipal;
    hasBeforeUnload?: boolean;
    asyncPermitUnload?(): Promise<{ permitUnload: boolean }>;
  };
};

interface MoveWindow {
  gBrowser: {
    tabs: Tab[];
    selectedTab: Tab;
    selectedTabs: Tab[];
    addTab(url: string, opts: object): Tab;
    removeTab(tab: Tab, opts?: object): void;
    moveTabTo(tab: Tab, opts: { tabIndex: number }): void;
    pinTab(tab: Tab): void;
  };
  TabContextMenu?: { contextTab: Tab | null };
}

const MENU_ID = "WorkspacesTabContextMenu";

/** The cookie jar a tab uses. */
function jarOf(tab: Tab): number {
  return tab.userContextId ?? 0;
}

/** The principal the page loads with in the new jar (as Firefox's "Reopen in Container"). */
function principalFor(tab: Tab, userContextId: number): nsIPrincipal {
  const ssm = Services.scriptSecurityManager;
  const p = tab.linkedPanel ? tab.linkedBrowser.contentPrincipal : null;
  if (p?.isContentPrincipal) {
    return ssm.principalWithOA(p, { userContextId });
  }
  return ssm.getSystemPrincipal();
}

/**
 * Opens the moved tab again in its new space's jar, in its place. Returns
 * false when the page asked to stay and the user said so: the tab goes
 * back to the space it came from.
 */
async function reopen(
  win: Window,
  service: Service,
  tab: Tab,
  from: string,
): Promise<boolean> {
  const gb = (win as unknown as MoveWindow).gBrowser;
  const space = service.tabManagerCtx.getWorkspaceIdFromAttribute(tab);
  const uc = space ? containerOf(space) : null;
  if (!space || uc === null || tab.closing || !gb.tabs.includes(tab)) {
    return true;
  }
  if (jarOf(tab) === uc) return true;
  const browser = tab.linkedBrowser;
  if (tab.linkedPanel && browser.hasBeforeUnload && browser.asyncPermitUnload) {
    const { permitUnload } = await browser.asyncPermitUnload();
    if (!permitUnload) {
      service.tabManagerCtx.setWorkspaceIdToAttribute(tab, from as SpaceId);
      service.tabManagerCtx.updateTabsVisibility();
      return false;
    }
  }
  if (tab.closing || !gb.tabs.includes(tab)) return true;
  const url = browser.currentURI.spec;
  const fresh = service.withExplicitTabUserContext(uc, () =>
    gb.addTab(url, {
      userContextId: uc,
      inBackground: true,
      skipAnimation: true,
      createLazyBrowser: gb.selectedTab !== tab,
      lazyTabTitle: tab.label,
      triggeringPrincipal: principalFor(tab, uc),
    }));
  service.tabManagerCtx.setWorkspaceIdToAttribute(fresh, space as SpaceId);
  if (tab.pinned) gb.pinTab(fresh);
  gb.moveTabTo(fresh, { tabIndex: tab._tPos });
  if (gb.selectedTab === tab) gb.selectedTab = fresh;
  // Replaced, not closed: "Reopen closed tab" would bring it back in the
  // new space with the old space's cookies.
  gb.removeTab(tab, {
    animate: false,
    skipPermitUnload: true,
    skipSessionStore: true,
  });
  service.tabManagerCtx.updateTabsVisibility();
  return true;
}

/** The tabs the tab menu acts on. */
function contextTabs(win: Window): Tab[] {
  const w = win as unknown as MoveWindow;
  const tab = w.TabContextMenu?.contextTab;
  if (!tab) return [];
  return tab.multiselected ? w.gBrowser.selectedTabs : [tab];
}

/**
 * Relabels the runtime's "Move tab to another space" items whose space
 * uses other cookies than the tab, and reopens moved tabs in their new
 * space's jar. Returns the function that stops it.
 */
export function watchTabMoves(
  win: Window,
  ctx: () => Service | null,
): () => void {
  const doc = win.document;

  const onShowing = (e: Event) => {
    const menu = e.target as Element | null;
    if (menu?.id !== MENU_ID) return;
    const tabs = contextTabs(win);
    // The runtime lists every other space, in the space bar's order, one
    // item each; anything else and the labels stay as they are.
    const from = tabs[0]?.getAttribute(WORKSPACE_TAB_ATTRIBUTION_ID);
    const ids = (workspacesDataStore.order as readonly string[]).filter((id) =>
      id !== from && containerOf(id) !== null
    );
    const items = [...menu.children].filter((i) => i.localName === "menuitem");
    if (ids.length !== items.length) return;
    items.forEach((item, i) => {
      const uc = containerOf(ids[i]);
      const name = item.getAttribute("label") ?? "";
      const data = workspacesDataStore.data as unknown as Map<
        string,
        { name: string }
      >;
      if (data.get(ids[i])?.name !== name) return;
      if (uc === null || !tabs.some((t) => jarOf(t) !== uc)) return;
      item.setAttribute(
        "label",
        tr("Reopen in {space}").replace("{space}", name),
      );
      item.setAttribute(
        "tooltiptext",
        tr(
          "The page loads again with {space}'s cookies and sign-ins. Anything typed on it is lost.",
        ).replace("{space}", name),
      );
    });
  };
  // After the runtime fills the menu (its own listener, on the menu).
  doc.addEventListener("popupshowing", onShowing);

  const pending: Array<[Tab, string]> = [];
  let scheduled = false;
  const onMoved = (e: Event) => {
    const { tab, fromWorkspaceId } = (e as CustomEvent<
      { tab: Tab; fromWorkspaceId: string }
    >).detail ?? {};
    if (!tab || !fromWorkspaceId) return;
    pending.push([tab, fromWorkspaceId]);
    if (scheduled) return;
    scheduled = true;
    // Once the runtime has finished moving them (and chosen the tab in
    // front of the space left).
    win.setTimeout(async () => {
      scheduled = false;
      const service = ctx();
      const list = pending.splice(0);
      if (!service) return;
      for (const [t, from] of list) {
        try {
          await reopen(win, service, t, from);
        } catch (err) {
          console.error("[HuneSpaces] reopen a moved tab", err);
        }
      }
    }, 0);
  };
  win.addEventListener(WORKSPACE_TAB_MOVED_EVENT, onMoved);

  return () => {
    doc.removeEventListener("popupshowing", onShowing);
    win.removeEventListener(WORKSPACE_TAB_MOVED_EVENT, onMoved);
  };
}
