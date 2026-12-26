/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The space bar at the bottom of the tab sidebar (G6, redesign T2): the
// current space's name and one dot per space in its colour, the current one
// long. Spaces are Floorp's workspaces; this only draws a Hune control on
// top of them.
//   click a dot: switch to that space (hover: its name and Ctrl+1...9)
//   click or right click the name: the space's menu (#57, v0.9 P2):
//   rename, icon, the entries other features add (api.ts: the theme),
//   save a snapshot of its tabs, delete the space, open a saved snapshot
//   again (tabs come back asleep)
//   "+": new space, from the space card (dialog.ts): what it is for, a
//   name, an icon, a colour, its own cookies or not
//   mouse wheel over the switcher: previous / next space
//   icons only: the menu lists the spaces first; a change of space shows
//   its name at the page's bottom left for a moment (UX 03-3, 10-1)
// hune.spaces.icons shows each space's icon in place of its dot. The window
// takes the colour of the current space (looks.ts): a tint of the frame,
// the glow of the sidebar, the mark of the selected tab.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { createEffect, createRoot, createSignal, onCleanup } from "solid-js";
import Workspaces from "../workspaces/index.ts";
import {
  selectedWorkspaceID,
  setWorkspacesDataStore,
  workspacesDataStore,
} from "../workspaces/data/data.ts";
import { enabled } from "../workspaces/data/config.ts";
import { WORKSPACE_TAB_ATTRIBUTION_ID } from "../workspaces/utils/workspaces-static-names.ts";
import { isMac } from "../hune-theme/accel.ts";
import { tr, trCount } from "../hune-theme/locale.ts";
import { spaceShortcut } from "../hune-theme/controller.ts";
import { isIconsOnly as iconsOnlyIn } from "../hune-theme/layout.ts";
import {
  readLooks,
  saveLook,
  SIDEBAR_SLOT_ID,
  SPACE_ICONS_PREF,
  spaceMenuItems,
} from "./api.ts";
import {
  addSnapshot,
  isRestorable,
  parseStore,
  type Snapshot,
  SNAPSHOTS_PREF,
} from "./snapshots.ts";
import {
  colorValue,
  lookForPurpose,
  lookOf,
  LOOKS_PREF,
  PURPOSES,
} from "./looks.ts";
import { glowOf, iconSvg, openSpaceCard } from "./dialog.ts";
import { applySpacesPlan, parseSetupEvent, planSpaces } from "./setup.ts";
import { takeClosedWindows } from "./windows.ts";
import { pruneNotes, watchSignins } from "./signin-ui.ts";
import { watchTabMoves } from "./move.ts";

function renameSpace(id: string, name: string): void {
  setWorkspacesDataStore("data", (prev) => {
    const map = new Map(prev as unknown as Map<string, { name: string }>);
    const ws = map.get(id);
    if (!ws) return prev;
    map.set(id, { ...ws, name });
    return map as unknown as typeof prev;
  });
}

const SWITCHER_ID = "hune-spaces";
const FLASH_ID = "hune-space-flash";

interface SpaceView {
  id: string;
  name: string;
  selected: boolean;
}

/** A space as the menu lists it in icons only (UX 03-3). */
interface SpacePick {
  id: string;
  name: string;
  color: string;
  selected: boolean;
  keys: string;
  open: () => void;
}

/** "Work · 2 of 3 · Ctrl+2": what the mark says after a change of space (UX 10-1). */
export function spaceFlashText(
  name: string,
  index: number,
  total: number,
  keys: string,
  of: string,
): string {
  const place = of.replace("{n}", String(index + 1)).replace(
    "{total}",
    String(total),
  );
  return [name, place, keys].filter(Boolean).join(" · ");
}

/** How long the name stays on the page after a change of space, in ms. */
export const FLASH_MS = 1200;
/** Its distance from the page card's bottom left corner, in px. */
const FLASH_INSET_PX = 12;

function spaces(): SpaceView[] {
  const current = selectedWorkspaceID();
  const result: SpaceView[] = [];
  const data = workspacesDataStore.data as unknown as Map<
    string,
    { name: string }
  >;
  for (const id of workspacesDataStore.order) {
    const ws = data.get(id);
    if (ws) result.push({ id, name: ws.name, selected: id === current });
  }
  return result;
}

const SPACES_VERSION_PREF = "hune.spaces.version";

/**
 * First run: Floorp names the first workspace "New Space (0)" (Hune strings); Hune
 * calls it "Personal", as in the prototype. Once per profile.
 */
function nameFirstSpace(): void {
  if (Services.prefs.getIntPref(SPACES_VERSION_PREF, 0) >= 1) return;
  const order = workspacesDataStore.order;
  if (order.length === 0) return; // not loaded yet
  Services.prefs.setIntPref(SPACES_VERSION_PREF, 1);
  if (order.length !== 1) return;
  const id = order[0];
  setWorkspacesDataStore("data", (prev) => {
    const map = new Map(prev as unknown as Map<string, { name: string }>);
    const ws = map.get(id);
    if (!ws || !/\(\d+\)$/.test(ws.name)) return prev;
    map.set(id, { ...ws, name: tr("Personal") });
    return map as unknown as typeof prev;
  });
}

/** Off: new spaces share the default cookies, as in Floorp. */
const OWN_CONTAINER_PREF = "hune.spaces.ownContainer";
const CONTAINER_COLORS = ["orange", "pink", "green", "purple", "turquoise"];
/** The container colour closest to each space colour (looks.ts). */
const CONTAINER_COLOR_OF: Record<string, string> = {
  dusk: "orange",
  rose: "pink",
  ochre: "yellow",
  sage: "green",
  teal: "turquoise",
  sky: "blue",
  violet: "purple",
  ink: "toolbar",
};

/** The container (own cookies) of a space, 0 for none. */
function containerOfSpace(id: string): number {
  try {
    const data = workspacesDataStore.data as unknown as Map<
      string,
      { userContextId?: number }
    >;
    return data.get(id)?.userContextId ?? 0;
  } catch {
    return 0;
  }
}

/** Puts the new space's first, empty tab inside the space's container. */
function reopenInContainer(id: string): void {
  try {
    const data = workspacesDataStore.data as unknown as Map<
      string,
      { userContextId?: number }
    >;
    const uc = data.get(id)?.userContextId ?? 0;
    const gb = (globalThis as unknown as {
      gBrowser: {
        selectedTab: XULElement & {
          userContextId: number;
          linkedBrowser: { currentURI: { spec: string } };
        };
        addTab(url: string, opts: object): XULElement;
        removeTab(tab: XULElement): void;
      };
    }).gBrowser;
    const old = gb.selectedTab;
    const spec = old.linkedBrowser.currentURI.spec;
    if (!uc || old.userContextId === uc) return;
    if (!["about:newtab", "about:home", "about:blank"].includes(spec)) return;
    const tab = gb.addTab("about:newtab", {
      userContextId: uc,
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
    gb.selectedTab = tab as typeof old;
    gb.removeTab(old);
  } catch (e) {
    console.error("[HuneSpaces] first tab", e);
  }
}

function ownContainer(id: string, wanted?: boolean, color?: string): void {
  if (!(wanted ?? Services.prefs.getBoolPref(OWN_CONTAINER_PREF, false))) {
    return;
  }
  try {
    Services.prefs.setBoolPref("privacy.userContext.enabled", true);
    const { ContextualIdentityService } = ChromeUtils.importESModule(
      "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
    );
    const count = workspacesDataStore.order.length;
    const data = workspacesDataStore.data as unknown as Map<
      string,
      { name: string; userContextId: number }
    >;
    const name = data.get(id)?.name ?? tr("New space");
    const identity = ContextualIdentityService.create(
      name,
      "fingerprint",
      (color && CONTAINER_COLOR_OF[color]) ||
        CONTAINER_COLORS[count % CONTAINER_COLORS.length],
    ) as { userContextId: number };
    setContainer(id, identity.userContextId);
  } catch (e) {
    console.error("[HuneSpaces] container", e);
  }
}

/** Gives a space just made its container. */
function setContainer(id: string, userContextId: number): void {
  setWorkspacesDataStore("data", (prev) => {
    const map = new Map(prev as unknown as Map<string, { name: string }>);
    const ws = map.get(id);
    if (!ws) return prev;
    map.set(id, { ...ws, userContextId } as typeof ws);
    return map as unknown as typeof prev;
  });
}

const SPACES_SETUP_EVENT = "hune-spaces-setup";
/** Settings' request to edit a space's look (the name it had for T12). */
const EDIT_EVENT = "hune-space-theme-open";

type SpacesService = NonNullable<ReturnType<typeof Workspaces.getCtx>>;

/**
 * Applies a plan of setup.ts to the workspaces store: the tour's first
 * spaces rename the first space and create the others; appended spaces (an
 * import) only create the missing names, up to six, and leave the existing
 * spaces, their looks and the selected space as they are. `jars`: the
 * cookie jar of the new spaces that have their own, by name.
 *
 * Their spaces share the cookies and sign-ins, like a space made with "+"
 * by default (Thomas, 2026-12-22): separate cookies are a choice made in
 * the space card.
 */
function setupSpaces(
  names: string[],
  service: SpacesService | null,
  append = false,
  jars: Record<string, number> = {},
): void {
  if (!service || names.length === 0) return;
  // Names that match a purpose (Work, Studies...) get its look.
  const lookByName = (name: string) => {
    const n = name.trim().toLowerCase();
    const p = PURPOSES.find(([, label]) =>
      label.toLowerCase() === n || tr(label).toLowerCase() === n
    );
    return p ? lookForPurpose(p[0]) : null;
  };
  const plan = planSpaces(names, spaces(), append, selectedWorkspaceID());
  applySpacesPlan(plan, {
    rename: (id, name) =>
      setWorkspacesDataStore("data", (prev) => {
        const map = new Map(prev as unknown as Map<string, { name: string }>);
        const ws = map.get(id);
        if (!ws) return prev;
        map.set(id, { ...ws, name });
        return map as unknown as typeof prev;
      }),
    create: (name) => {
      const id = service.createWorkspace(name);
      // A space made for an imported container takes the cookies the import
      // brought for it (#332): only a new space, never one that exists.
      if (jars[name]) {
        setContainer(id, jars[name]);
        reopenInContainer(id);
      }
      return id;
    },
    // The plan keeps the ids as plain strings; the store's are branded.
    select: (id) =>
      service.changeWorkspace(
        id as Parameters<SpacesService["changeWorkspace"]>[0],
      ),
    lookFor: lookByName,
    saveLook,
  });
}

function isPrivateWindow(): boolean {
  try {
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
    ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };
    return PrivateBrowsingUtils.isWindowPrivate(window);
  } catch {
    return false;
  }
}

type Tab = XULElement & {
  pinned: boolean;
  label: string;
  linkedBrowser: { currentURI: { spec: string } };
};

interface TabBrowser {
  visibleTabs: Tab[];
  addTrustedTab(
    url: string,
    options: {
      createLazyBrowser: boolean;
      lazyTabTitle: string;
      inBackground: boolean;
      userContextId?: number;
    },
  ): Tab;
}

/**
 * The menu of the space's name: rename, icon, theme, save a snapshot, open
 * one again, delete. Snapshots keep addresses and titles only, in the
 * profile.
 */
function spaceMenu(
  edit: (focus: "name" | "icon") => void,
  remove: () => void,
  count: () => number,
  create: () => void,
  picks: () => SpacePick[],
) {
  const popup = document.createXULElement("menupopup") as XULElement & {
    openPopupAtScreen(x: number, y: number, isContext: boolean): void;
    openPopup(anchor: Element, position: string): void;
  };
  popup.id = "hune-spaces-menu";
  document.getElementById("mainPopupSet")?.append(popup);
  const gb = () => (globalThis as unknown as { gBrowser: TabBrowser }).gBrowser;

  const item = (
    label: string,
    run: () => void,
    disabled = false,
    id = "",
  ) => {
    const mi = document.createXULElement("menuitem");
    mi.setAttribute("label", label);
    if (id) mi.id = id;
    if (disabled) mi.setAttribute("disabled", "true");
    mi.addEventListener("command", run);
    return mi;
  };

  // A private window keeps nothing after it closes: no snapshot there.
  const isPrivate = isPrivateWindow;

  const save = () => {
    const id = selectedWorkspaceID();
    if (!id || isPrivate()) return;
    const tabs = gb().visibleTabs
      .filter((t) => !t.pinned)
      .map((t) => ({ url: t.linkedBrowser.currentURI.spec, title: t.label }))
      .filter((t) => isRestorable(t.url));
    const store = parseStore(Services.prefs.getStringPref(SNAPSHOTS_PREF, ""));
    Services.prefs.setStringPref(
      SNAPSHOTS_PREF,
      JSON.stringify(addSnapshot(store, id, { at: Date.now(), tabs })),
    );
  };

  const restore = (snap: Snapshot) => {
    // In the space's container, as the tabs were saved.
    const id = selectedWorkspaceID();
    const userContextId = id ? containerOfSpace(id) : 0;
    for (const t of snap.tabs) {
      gb().addTrustedTab(t.url, {
        createLazyBrowser: true,
        lazyTabTitle: t.title,
        inBackground: true,
        userContextId,
      });
    }
  };

  const fill = () => {
    const id = selectedWorkspaceID();
    const snaps = id
      ? parseStore(Services.prefs.getStringPref(SNAPSHOTS_PREF, ""))[id] ?? []
      : [];
    const when = new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    const savable = !isPrivate() &&
      gb().visibleTabs.some((t) =>
        !t.pinned && isRestorable(t.linkedBrowser.currentURI.spec)
      );
    // One menu for a space, from the switcher or a right click: the space
    // card edits name, icon, colour and theme (RC6, B4); saving a snapshot
    // and deleting follow, the snapshots under them. UX 03-3: in icons only, where the dots are hidden, it
    // starts with the spaces themselves; UX 10-3: then "New space…", the
    // same card as the "+", which icons only hides too.
    popup.replaceChildren();
    const list = picks();
    for (const pick of list) {
      const mi = item(pick.name, pick.open);
      mi.className = "hune-spaces-pick";
      mi.setAttribute("type", "radio");
      mi.setAttribute("name", "hune-spaces-pick");
      mi.setAttribute("data-space", pick.id);
      if (pick.selected) mi.setAttribute("checked", "true");
      if (pick.keys) mi.setAttribute("acceltext", pick.keys);
      if (pick.color) (mi as XULElement).style.setProperty("--dot", pick.color);
      popup.append(mi);
    }
    if (list.length) popup.append(document.createXULElement("menuseparator"));
    popup.append(
      item(tr("New space…"), create, false, "hune-spaces-new"),
      item(tr("Edit space…"), () => edit("name"), !id, "hune-spaces-edit"),
    );
    for (const extra of spaceMenuItems()) {
      popup.append(item(
        extra.label(),
        () => {
          const space = selectedWorkspaceID();
          if (space) extra.run(space);
        },
        !id,
        extra.id,
      ));
    }
    // #371: two separators only, after the spaces and before the snapshot.
    popup.append(
      document.createXULElement("menuseparator"),
      item(
        tr("Save a snapshot of this space"),
        save,
        !savable,
        "hune-spaces-save",
      ),
    );
    // The last space cannot go: the window always has one.
    if (count() > 1) {
      popup.append(
        item(tr("Delete this space…"), remove, !id, "hune-spaces-delete"),
      );
    }
    if (snaps.length) {
      // A title, not a greyed-out button: 11 px, no hover (sidebar.css).
      const header = item(
        tr("Snapshots"),
        () => {},
        true,
        "hune-spaces-snapshots",
      );
      header.className = "hune-layout-head";
      popup.append(header);
      for (const snap of snaps) {
        popup.append(item(
          `${when.format(snap.at)} · ${
            trCount(snap.tabs.length, "{n} tab", "{n} tabs")
          }`,
          () => restore(snap),
        ));
      }
    }
  };

  // Filled each time it opens, whoever opens it.
  popup.addEventListener("popupshowing", (e) => {
    if (e.target === popup) fill();
  });
  return { popup };
}

@noraComponent(import.meta.hot)
export default class HuneSpaces extends NoraComponentBase {
  init(): void {
    const container = document.getElementById("sidebar-container");
    if (!container) return;
    // A private window has no spaces (RC10, B5): no space bar, no space
    // menu; private.css hides the runtime's own space entries there.
    if (isPrivateWindow()) return;

    const root = document.createElement("div");
    root.id = SWITCHER_ID;
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", tr("Spaces"));
    const name = document.createElement("button");
    name.className = "hune-spaces-name";
    const dots = document.createElement("div");
    dots.className = "hune-spaces-dots";
    const add = document.createElement("button");
    add.className = "hune-spaces-add";
    add.title = tr("New space");
    add.setAttribute("aria-label", tr("New space"));
    add.append(iconSvg(document, "plus"));
    const createSpace = async () => {
      if (!ctx()) return;
      const result = await openSpaceCard(document, {
        mode: "create",
        name: "",
        look: { icon: "gust", color: "dusk", purpose: "other" },
      });
      const service = ctx();
      if (!result || !service) return;
      const id = service.createWorkspace(result.name);
      // A new space can have its own container: its own cookies, sign-ins
      // and site data. Saved passwords stay shared (one store).
      ownContainer(id, result.ownCookies, result.look.color);
      saveLook(id, result.look);
      service.changeWorkspace(id);
      // The space's first tab opened before its container existed: open
      // it again inside the container, so it does not share cookies.
      reopenInContainer(id);
    };
    add.addEventListener("click", () => void createSpace());
    root.append(name, dots, add);
    // Where another feature may add a row above the space bar (api.ts).
    const slot = document.createElement("div");
    slot.id = SIDEBAR_SLOT_ID;
    container.append(slot, root);

    const ctx = () => Workspaces.getCtx(window);
    const editCurrent = async (focus: "name" | "icon") => {
      const id = selectedWorkspaceID();
      const current = spaces().find((s) => s.id === id);
      if (!id || !current) return;
      const result = await openSpaceCard(document, {
        mode: "edit",
        name: current.name,
        look: lookOf(readLooks(), id),
        focus,
        ownCookies: containerOfSpace(id) > 0,
      });
      if (!result) return;
      renameSpace(id, result.name);
      saveLook(id, result.look);
    };
    // Deleting a space closes its tabs: asked first. Its cookies and site
    // data stay, unless its box is ticked: offered only when the space has a
    // container that no other space uses.
    const deleteCurrent = () => {
      const id = selectedWorkspaceID();
      const service = ctx();
      const current = spaces().find((s) => s.id === id);
      if (!id || !service || !current || spaces().length < 2) return;
      const userContextId = containerOfSpace(id);
      const own = userContextId > 0 &&
        !spaces().some((s) =>
          s.id !== id && containerOfSpace(s.id) === userContextId
        );
      const win = window as unknown as mozIDOMWindowProxy;
      const title = tr("Delete this space?");
      const text = tr("The space {name} and its tabs will be closed.").replace(
        "{name}",
        current.name,
      ) + " " + tr(
        own
          ? "Its cookies and site data are kept unless you tick the box."
          : "Its cookies and site data are kept.",
      );
      const erase = { value: false };
      const ok = own
        ? Services.prompt.confirmCheck(
          win,
          title,
          text,
          tr("Also erase its cookies and site data"),
          erase,
        )
        : Services.prompt.confirm(win, title, text);
      if (!ok) return;
      service.deleteWorkspace(id);
      if (erase.value) {
        Services.clearData.deleteDataFromOriginAttributesPattern({
          userContextId,
        });
      }
    };
    // Settings asks for a space's look through the window (detail: a space
    // id, or nothing for the current one): the same card (RC6, B4).
    const onEditRequest = (e: Event) => {
      const wanted = (e as CustomEvent).detail;
      const service = ctx();
      if (
        typeof wanted === "string" && wanted &&
        wanted !== selectedWorkspaceID() && service?.isWorkspaceID(wanted)
      ) {
        service.changeWorkspace(wanted);
      }
      void editCurrent("name");
    };
    globalThis.addEventListener(EDIT_EVENT, onEditRequest);
    const mac = isMac();
    const menu = spaceMenu(
      (focus) => void editCurrent(focus),
      deleteCurrent,
      () => spaces().length,
      () => void createSpace(),
      () => {
        if (!iconsOnlyIn(document)) return [];
        const all = readLooks();
        return spaces().map((s, i) => ({
          id: s.id,
          name: s.name,
          color: all[s.id] ? colorValue(all[s.id].color) : "",
          selected: s.selected,
          keys: spaceShortcut(i, mac),
          open: () => {
            const service = ctx();
            if (service?.isWorkspaceID(s.id)) service.changeWorkspace(s.id);
          },
        }));
      },
    );
    // #371: the titles of the bar would pop over the open menu and hide its
    // last entry: taken off while it is open.
    const menuOpen = (e: Event, open: boolean) => {
      if (e.target !== menu.popup) return;
      root.toggleAttribute("hune-menu-open", open);
      name.title = open ? "" : spaces().find((s) => s.selected)?.name ?? "";
      add.title = open ? "" : tr("New space");
    };
    menu.popup.addEventListener("popupshowing", (e) => menuOpen(e, true));
    menu.popup.addEventListener("popuphidden", (e) => menuOpen(e, false));
    // A click on the name: the space's menu, above the name (#57). In the
    // icons-only column with more than one space (RC13, B6), the mark turns
    // into an arrow on hover, in the same place: a click goes to the next
    // space, Shift+click to the previous one; the menu stays on a right
    // click.
    name.setAttribute("aria-haspopup", "menu");
    name.addEventListener("click", (e) => {
      if (iconsOnlyIn(document) && spaces().length > 1) {
        if (e.shiftKey) ctx()?.changeWorkspaceToPrevious();
        else ctx()?.changeWorkspaceToNext();
        return;
      }
      menu.popup.openPopup(name, "before_start");
    });

    // Looks and the icons switch live in prefs; signals redraw the bar.
    const [looks, setLooks] = createSignal(readLooks());
    const looksObserver = { observe: () => setLooks(readLooks()) };
    Services.prefs.addObserver(LOOKS_PREF, looksObserver);
    const readIcons = () => Services.prefs.getBoolPref(SPACE_ICONS_PREF, false);
    const [icons, setIcons] = createSignal(readIcons());
    const iconsObserver = { observe: () => setIcons(readIcons()) };
    Services.prefs.addObserver(SPACE_ICONS_PREF, iconsObserver);
    // Anywhere on the space bar: the current space's menu.
    root.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // With the event, so the menu knows it was opened from the sidebar
      // (the compact peek stays out while it is open, peek.ts).
      (menu.popup as XULElement & {
        openPopupAtScreen(x: number, y: number, ctx: boolean, ev: Event): void;
      }).openPopupAtScreen(e.screenX, e.screenY, true, e);
    });
    // One space per notch: a touchpad sends many small events per swipe,
    // so they add up to a notch's worth, then wait a moment.
    let wheelSum = 0;
    let wheelQuietUntil = 0;
    root.addEventListener("wheel", (e) => {
      e.preventDefault();
      const now = Date.now();
      if (now < wheelQuietUntil) return;
      const lines = e.deltaMode === 1
        ? e.deltaY * 16
        : e.deltaMode === 2
        ? e.deltaY * 400
        : e.deltaY;
      wheelSum += lines;
      if (Math.abs(wheelSum) < 40) return;
      if (wheelSum > 0) ctx()?.changeWorkspaceToNext();
      else ctx()?.changeWorkspaceToPrevious();
      wheelSum = 0;
      wheelQuietUntil = now + 250;
    }, { passive: false });

    // UX 10-1: icons only draws no name; after a change of space (Ctrl+N,
    // the wheel, a click on the mark) the name and its place show for a
    // moment at the bottom left of the page card, on the page (Thomas), then
    // go. A state, not an action: no message at the window's foot.
    const browserBox = document.getElementById("browser");
    const flash = document.createElement("div");
    flash.id = FLASH_ID;
    flash.hidden = true;
    flash.setAttribute("role", "status");
    browserBox?.append(flash);
    let flashTimer = 0;
    const showFlash = () => {
      const list = spaces();
      const i = list.findIndex((s) => s.selected);
      if (i < 0 || !browserBox || !iconsOnlyIn(document)) return;
      flash.textContent = spaceFlashText(
        list[i].name,
        i,
        list.length,
        spaceShortcut(i, mac),
        tr("{n} of {total}"),
      );
      const card = document.getElementById("tabbrowser-tabbox");
      if (!card) return;
      const c = card.getBoundingClientRect();
      const o = browserBox.getBoundingClientRect();
      flash.style.left = `${c.left - o.left + FLASH_INSET_PX}px`;
      flash.style.bottom = `${o.bottom - c.bottom + FLASH_INSET_PX}px`;
      flash.hidden = false;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => (flash.hidden = true), FLASH_MS);
    };
    let shownSpace: string | null = null;

    const dispose = createRoot((dispose) => {
      createEffect(() => {
        if (enabled() && workspacesDataStore.order.length) {
          try {
            nameFirstSpace();
          } catch (e) {
            console.error("[HuneSpaces] naming the first space", e);
          }
        }
      });
      createEffect(() => {
        const list = enabled() ? spaces() : [];
        const all = looks();
        root.hidden = list.length === 0;
        const html = document.documentElement;
        const current = list.find((s) => s.selected);
        // UX 10-1: the name beside the mark when the space changed.
        if (current && shownSpace !== null && current.id !== shownSpace) {
          queueMicrotask(showFlash);
        }
        if (current) shownSpace = current.id;
        // RC13 (B5, Thomas): a change of space does not move the tab list;
        // only the window's colour glides to the new one (misc.css).
        // The window's colour: only spaces that were given a look.
        const chosen = current ? all[current.id] : undefined;
        if (chosen) {
          html.style.setProperty("--hune-space", colorValue(chosen.color));
          html.setAttribute("hune-space-tinted", chosen.color);
        } else {
          html.style.removeProperty("--hune-space");
          html.removeAttribute("hune-space-tinted");
        }
        // A space with no look glows in the first space's colour (RC12).
        const firstLook = list[0] ? all[list[0].id] : undefined;
        if (!chosen && firstLook) {
          html.style.setProperty("--hune-first", colorValue(firstLook.color));
          html.setAttribute("hune-glow-first", "");
        } else {
          html.style.removeProperty("--hune-first");
          html.removeAttribute("hune-glow-first");
        }
        // The glow is a switch of its own, with or without a theme (B1).
        html.toggleAttribute("hune-space-noglow", !!chosen && !glowOf(chosen));
        // The name: the spaces mark (or, with icons on, the space's icon).
        const showIcons = icons();
        root.toggleAttribute("hune-icons", showIcons);
        const label = document.createElement("span");
        label.className = "hune-spaces-label";
        label.textContent = current?.name ?? "";
        const mark = iconSvg(
          document,
          showIcons && current ? lookOf(all, current.id).icon : "layers",
        );
        mark.classList.add("hune-spaces-mark");
        const arrow = iconSvg(document, "plus");
        arrow.firstElementChild?.setAttribute("d", "M9 6l6 6-6 6");
        arrow.classList.add("hune-spaces-arrow");
        name.replaceChildren(mark, arrow, label);
        if (!root.hasAttribute("hune-menu-open")) {
          name.title = current?.name ?? "";
        }
        // The dots and the name share one row: sidebar.css hides the name
        // (kept in the tooltip) when this many dots leave it under 8 letters.
        root.dataset.count = String(Math.min(list.length, 9));
        dots.replaceChildren(
          ...list.map((s, i) => {
            const dot = document.createElement("button");
            dot.className = "hune-spaces-dot";
            const look = all[s.id];
            if (look) dot.style.setProperty("--dot", colorValue(look.color));
            dot.setAttribute("aria-label", s.name);
            if (s.selected) dot.setAttribute("aria-current", "true");
            if (showIcons) {
              dot.classList.add("hune-spaces-icon");
              dot.append(iconSvg(document, lookOf(all, s.id).icon));
            }
            // On hover: the space's name and its shortcut.
            const tip = document.createElement("span");
            tip.className = "hune-spaces-tip";
            tip.append(s.name);
            const keys = spaceShortcut(i, mac);
            if (keys) {
              const kbd = document.createElement("kbd");
              kbd.textContent = keys;
              tip.append(kbd);
              dot.setAttribute("aria-keyshortcuts", `Control+${i + 1}`);
            }
            dot.append(tip);
            dot.addEventListener("click", () => {
              const service = ctx();
              if (service?.isWorkspaceID(s.id)) service.changeWorkspace(s.id);
            });
            return dot;
          }),
        );
      });
      return dispose;
    });

    // Onboarding (hune/chrome/pages/welcome.js) sends the names of the
    // first spaces: rename the current one, create the others. An import
    // sends { append: true, names }: add the missing ones only.
    const onSetup = (e: Event) => {
      try {
        const setup = parseSetupEvent(
          String((e as CustomEvent).detail ?? "[]"),
        );
        if (!setup) return;
        setupSpaces(setup.names, ctx(), setup.append, setup.jars);
      } catch (err) {
        console.error("[HuneSpaces] setup", err);
      }
    };
    globalThis.addEventListener(SPACES_SETUP_EVENT, onSetup);

    // A tab picked from another space (the address bar's "switch to tab"
    // results, a link, a shortcut) brings its space with it (#219). Looked
    // at one microtask later: changeWorkspace selects tabs itself before it
    // names the new space.
    const onTabSelect = () => {
      queueMicrotask(() => {
        const service = ctx();
        const tab = (window as unknown as {
          gBrowser?: { selectedTab?: Element };
        }).gBrowser?.selectedTab;
        const id = tab?.getAttribute(WORKSPACE_TAB_ATTRIBUTION_ID);
        if (
          service && enabled() && id && id !== selectedWorkspaceID() &&
          service.isWorkspaceID(id)
        ) {
          service.changeWorkspace(id);
        }
      });
    };
    globalThis.addEventListener("TabSelect", onTabSelect);

    const stopTaking = takeClosedWindows(
      window,
      () => enabled() ? selectedWorkspaceID() : null,
    );

    // UX page 14: where the user signed in, and tabs moved to a space with
    // other cookies.
    const stopSignins = watchSignins(window);
    const stopMoves = watchTabMoves(window, ctx);
    const disposeNotes = createRoot((dispose) => {
      createEffect(() => {
        void workspacesDataStore.order.length;
        try {
          pruneNotes();
        } catch (e) {
          console.error("[HuneSpaces] sign-in notes", e);
        }
      });
      return dispose;
    });

    onCleanup(() => {
      stopTaking();
      stopSignins();
      stopMoves();
      disposeNotes();
      clearTimeout(flashTimer);
      flash.remove();
      globalThis.removeEventListener("TabSelect", onTabSelect);
      globalThis.removeEventListener(SPACES_SETUP_EVENT, onSetup);
      globalThis.removeEventListener(EDIT_EVENT, onEditRequest);
      Services.prefs.removeObserver(LOOKS_PREF, looksObserver);
      Services.prefs.removeObserver(SPACE_ICONS_PREF, iconsObserver);
      document.documentElement.removeAttribute("hune-space-tinted");
      document.documentElement.removeAttribute("hune-space-noglow");
      document.documentElement.removeAttribute("hune-glow-first");
      document.documentElement.style.removeProperty("--hune-first");
      dispose();
      root.remove();
      slot.remove();
      menu.popup.remove();
    });
  }
}
