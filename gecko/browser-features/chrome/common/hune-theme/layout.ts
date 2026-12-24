/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Hune's layout (G5) on top of Firefox's vertical tabs: a quiet top bar
// (applied once per profile, so later customisation is kept), the fold of
// old sleeping tabs, the layout menu (right click on the sidebar or the top
// bar) and the sidebar's head when the address field moves into it
// (redesign T2).

import {
  type CompactChoice,
  compactChoice,
  compactPrefs,
  dayGroups,
  earlierSleepers,
  hiddenBars,
  parseTopbarMode,
  parseUrlbarPosition,
  SEARCH_BUTTON_ID,
  sidebarHead,
  type SidebarShape,
} from "./controller.ts";
import { huneLang, tr, trCount } from "./locale.ts";
import { HERE, LAUNCHER_ATTR } from "../hune-launcher/types.ts";
import { SIDEBAR_PEEK } from "./peek.ts";
import {
  CAPSULE_EVENT,
  CAPSULE_ID,
  CAPSULE_ON,
  EARLIER_FOLDED_PREF,
  FOLD_EARLIER_PREF,
  LAYOUT_PREF,
  LAYOUT_VERSION,
  LEAVING_ATTR,
  SIDEBAR_START_PREF,
  SPACES_BUTTON,
  SPACES_BUTTON_PREF,
  SPACES_LEAVING_ATTR,
  TOPBAR_MODE_PREF,
  URLBAR_POSITION_PREF,
} from "./types.ts";

const { CustomizableUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
);

/** Top bar items the Servo prototype does not have. */
const REMOVED_FROM_TOP_BAR = [
  "fxa-toolbar-menu-button", // Firefox accounts are off (G2)
  "alltabs-button", // the sidebar lists every tab
  "profile-manager-button", // in the main menu
  "undo-closed-tab", // Ctrl+Shift+T and the tab context menu
];

/** Version 2: one settings button at the top right, no AI buttons. */
const ADDED_TO_TOP_BAR = "preferences-button";
const REMOVED_IN_V2 = [
  "ai-window-toggle", // Firefox's AI window: not in Hune
  "smartwindow-group-tabs-button", // its "group tabs with AI" button
];

/** Version 3: one menu at the top right; theme and settings move into it. */
const REMOVED_IN_V3 = ["hune-theme-button", "preferences-button"];

function removeFromTopBar(ids: string[]): void {
  for (const id of ids) {
    try {
      if (CustomizableUI.getPlacementOfWidget(id)) {
        CustomizableUI.removeWidgetFromArea(id);
      }
    } catch (e) {
      console.error("[HuneTheme] could not move", id, e);
    }
  }
}

/**
 * Applies the default top bar once per profile, one versioned step at a
 * time, so later customisation is kept. Floorp adds its own buttons
 * asynchronously after CustomizableUI is ready, so this waits for that,
 * then a little more, before moving anything.
 */
async function applyDefaultToolbar(
  wait: (ms: number) => Promise<void>,
): Promise<void> {
  if (Services.prefs.getIntPref(LAYOUT_PREF, 0) >= LAYOUT_VERSION) return;
  await (CustomizableUI.readyPromise ?? Promise.resolve());
  await wait(3000);
  const version = Services.prefs.getIntPref(LAYOUT_PREF, 0);
  if (version >= LAYOUT_VERSION) return;
  if (version < 1) removeFromTopBar(REMOVED_FROM_TOP_BAR);
  if (version < 2) {
    removeFromTopBar(REMOVED_IN_V2);
    try {
      if (!CustomizableUI.getPlacementOfWidget(ADDED_TO_TOP_BAR)) {
        // Last in the top bar, just before the main menu.
        CustomizableUI.addWidgetToArea(ADDED_TO_TOP_BAR, "nav-bar");
      }
    } catch (e) {
      console.error("[HuneTheme] could not add", ADDED_TO_TOP_BAR, e);
    }
  }
  if (version < 3) removeFromTopBar(REMOVED_IN_V3);
  Services.prefs.setIntPref(LAYOUT_PREF, LAYOUT_VERSION);
}

/**
 * The sidebar's tool buttons (bookmarks, history, passwords, customise) sit
 * in the shadow root of <sidebar-main>, out of reach of the window's style
 * sheets: hide them with a style element of their own. Settings live in the
 * top bar; history and bookmarks are Hune pages (about:history,
 * about:bookmarks). Their row and the draggable line above it go too: an
 * empty band above the spaces, and a line in the focus colour under the
 * pointer (Thomas's notes 11 and V2).
 */
export async function hideSidebarTools(
  doc: Document,
  wait: (ms: number) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const shadow = doc.querySelector("sidebar-main")?.shadowRoot;
    if (shadow?.querySelector(".tools-and-extensions")) {
      if (!shadow.getElementById("hune-sidebar-tools")) {
        const style = doc.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "style",
        );
        style.id = "hune-sidebar-tools";
        style.textContent = ".tools-and-extensions, .buttons-wrapper, " +
          "#sidebar-tools-and-extensions-splitter " +
          "{ display: none !important; }";
        shadow.append(style);
      }
      return;
    }
    await wait(250);
  }
}

const EXTENSIONS_BUTTON = "unified-extensions-button";

/**
 * The extensions button sits at the right end of the address field. It is
 * moved in the DOM only: CustomizableUI still places it in the top bar, so
 * it goes back there while the toolbar is being customised.
 */
export function extensionsInUrlbar(doc: Document): () => void {
  let home: { parent: Node; next: Node | null } | null = null;
  const into = () => {
    const button = doc.getElementById(EXTENSIONS_BUTTON);
    const field = doc.querySelector("#urlbar .urlbar-input-container");
    if (!button || !field || button.parentNode === field) return;
    home = { parent: button.parentNode!, next: button.nextSibling };
    field.append(button);
  };
  const back = () => {
    const button = doc.getElementById(EXTENSIONS_BUTTON);
    if (!button || !home) return;
    home.parent.insertBefore(button, home.next);
    home = null;
  };
  const win = doc.defaultView!;
  into();
  win.addEventListener("beforecustomization", back);
  win.addEventListener("aftercustomization", into);
  return () => {
    win.removeEventListener("beforecustomization", back);
    win.removeEventListener("aftercustomization", into);
    back();
  };
}

/** uBlock Origin and Lite, AdBlock, Adblock Plus, AdGuard (ids from addons.mozilla.org). */
const AD_BLOCKERS = [
  "uBlock0@raymondhill.net",
  "uBOLiteRedux@raymondhill.net",
  "jid1-NIfFY2CA8fy1tg@jetpack",
  "{d10d0bf8-f5b5-c8b4-a8b2-2b9879e08c5d}",
  "adguardadblocker@adguard.com",
];

/**
 * The extensions panel with no extension: Firefox's illustration and its
 * invitation to recommendations give way to Hune's words (the gust line is
 * drawn by hune.css). Firefox sets its Fluent ids in its own ViewShowing
 * handler, after this one, and Fluent writes its text later still: the
 * box is watched and Hune's words written back each time (#57, P5's
 * report: Firefox's text showed). Returns the function that stops it.
 */
export function extensionsEmptyState(doc: Document): () => void {
  // Ads are named only with a blocker at work, Hune's or another (#404).
  let blocker = false;
  const words = (): [string, string][] => [
    ["h2", "No extensions yet"],
    [
      "description",
      blocker
        ? "Hune already blocks ads and trackers. Add more from Manage extensions."
        : "Hune blocks trackers. Add more from Manage extensions.",
    ],
  ];
  const findBlocker = async () => {
    const { AddonManager } = ChromeUtils.importESModule(
      "resource://gre/modules/AddonManager.sys.mjs",
    );
    const { HuneBlocker } = ChromeUtils.importESModule(
      "resource://hune-modules/HuneBlocker.sys.mjs",
    ) as { HuneBlocker: { state(): string } };
    const found = await AddonManager.getAddonsByIDs(AD_BLOCKERS);
    blocker = HuneBlocker.state() === "on" ||
      found.some((a: { isActive?: boolean } | null) => a?.isActive);
    fill();
  };
  let watched: Element | null = null;
  const fill = () => {
    if (!watched) return;
    for (const [selector, text] of words()) {
      const el = watched.querySelector(selector);
      if (!el) continue;
      if (el.hasAttribute("data-l10n-id")) el.removeAttribute("data-l10n-id");
      if (el.textContent !== tr(text)) el.textContent = tr(text);
    }
  };
  const observer = new MutationObserver(fill);
  const onShowing = (e: Event) => {
    if ((e.target as Element | null)?.id !== "unified-extensions-view") return;
    const box = doc.getElementById("unified-extensions-empty-state");
    if (box && box !== watched) {
      observer.disconnect();
      watched = box;
      observer.observe(box, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["data-l10n-id"],
      });
    }
    fill();
    findBlocker().catch((e) => console.error("[HuneTheme] blocker", e));
  };
  doc.addEventListener("ViewShowing", onShowing);
  return () => {
    doc.removeEventListener("ViewShowing", onShowing);
    observer.disconnect();
  };
}

/**
 * Floorp places its workspace button in the top bar on a later start than
 * the first, so the once-per-profile pass above misses it. Hune shows spaces
 * at the bottom of the sidebar instead: remove the button the first time it
 * shows up, once, so a user who puts it back keeps it.
 */
async function removeSpacesTopBarButton(
  wait: (ms: number) => Promise<void>,
): Promise<void> {
  if (Services.prefs.getBoolPref(SPACES_BUTTON_PREF, false)) return;
  await (CustomizableUI.readyPromise ?? Promise.resolve());
  await wait(3000);
  try {
    if (CustomizableUI.getPlacementOfWidget(SPACES_BUTTON)) {
      CustomizableUI.removeWidgetFromArea(SPACES_BUTTON);
      Services.prefs.setBoolPref(SPACES_BUTTON_PREF, true);
    }
  } catch (e) {
    console.error("[HuneTheme] could not move", SPACES_BUTTON, e);
  }
}

/**
 * Takes out of the top bar what Hune's does not have. Floorp and Firefox add
 * those buttons late, so both passes wait seconds: until it has run, what a
 * pending pass takes out is hidden (topbar.css), not shown and then taken
 * away (#372). Nothing else is: a button the user put back stays.
 */
export async function clearTopBar(
  root: Element,
  wait: (ms: number) => Promise<void>,
): Promise<void> {
  if (Services.prefs.getIntPref(LAYOUT_PREF, 0) < LAYOUT_VERSION) {
    root.setAttribute(LEAVING_ATTR, "");
  }
  // With spaces off Floorp never places it, so this stays pending.
  if (!Services.prefs.getBoolPref(SPACES_BUTTON_PREF, false)) {
    root.setAttribute(SPACES_LEAVING_ATTR, "");
  }
  try {
    await applyDefaultToolbar(wait);
    root.removeAttribute(LEAVING_ATTR);
    await removeSpacesTopBarButton(wait);
  } finally {
    root.removeAttribute(LEAVING_ATTR);
    root.removeAttribute(SPACES_LEAVING_ATTR);
  }
}

interface TabLike extends Element {
  lastAccessed: number;
  pinned: boolean;
  hidden: boolean;
  selected: boolean;
  group?: Element | null;
}

/**
 * The tab list has no day headings (redesign T2: no "Today"). With the
 * fold on (hune.tabs.foldEarlier, off by default), old sleeping tabs
 * outside folders get hune-sleeper and fold under one heading, "Earlier ·
 * 6 asleep", which opens or closes the fold; the window gets
 * hune-earlier-folded while the fold is closed.
 */
export function labelTabGroups(tabs: TabLike[], now = Date.now()): void {
  const lang = huneLang();
  const visible = tabs.filter((t) => !t.pinned && !t.hidden);
  const times = visible.map((t) => (t.selected ? now : t.lastAccessed || now));
  const groups = dayGroups(times, now);
  const foldOn = Services.prefs.getBoolPref(FOLD_EARLIER_PREF, true);
  const sleepers = foldOn
    ? earlierSleepers(
      visible.map((t, i) => ({
        time: times[i],
        asleep: t.hasAttribute("pending"),
        inFolder: !!t.group,
        selected: t.selected,
      })),
      now,
    )
    : visible.map(() => false);
  const count = sleepers.filter(Boolean).length;
  const folded = Services.prefs.getBoolPref(EARLIER_FOLDED_PREF, true);
  // The list can switch between Today and Earlier more than once: the
  // first Earlier heading carries the fold.
  const foldAt = groups.indexOf("Earlier");
  visible.forEach((tab, i) => {
    let label = "";
    if (i === foldAt && count > 0) {
      label = `${tr("Earlier", lang)} · ${
        trCount(count, "1 asleep", "{n} asleep", lang)
      }`;
      // The chevron after the words is drawn by hune.css from this value.
      tab.setAttribute("hune-group-fold", folded ? "closed" : "open");
    } else {
      tab.removeAttribute("hune-group-fold");
    }
    if (label) tab.setAttribute("hune-group", label);
    else tab.removeAttribute("hune-group");
    tab.toggleAttribute("hune-sleeper", sleepers[i]);
  });
  for (const tab of tabs) {
    if (tab.pinned || tab.hidden) {
      tab.removeAttribute("hune-group");
      tab.removeAttribute("hune-group-fold");
      tab.removeAttribute("hune-sleeper");
    }
  }
  tab0Root(tabs)?.toggleAttribute("hune-earlier-folded", folded && count > 0);
}

function tab0Root(tabs: TabLike[]): Element | null {
  return tabs[0]?.ownerDocument?.documentElement ?? null;
}

/**
 * A click on the "Earlier · n asleep" heading (drawn above its tab, in the
 * tab's margin) opens or closes the fold. Returns the function that stops
 * listening.
 */
export function earlierFoldToggle(
  container: Element,
  relabel: () => void,
): () => void {
  const onDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    const head = container.querySelector(
      ".tabbrowser-tab[hune-group-fold]",
    );
    if (!head) return;
    const r = head.getBoundingClientRect();
    // The heading is drawn in the tab's top margin (smaller when the
    // sidebar shows favicons only).
    const margin = parseFloat(getComputedStyle(head)?.marginTop ?? "") || 0;
    if (
      margin > 0 && e.clientY >= r.top - margin + 4 && e.clientY < r.top &&
      e.clientX >= r.left && e.clientX <= r.right
    ) {
      e.preventDefault();
      e.stopPropagation();
      Services.prefs.setBoolPref(
        EARLIER_FOLDED_PREF,
        !Services.prefs.getBoolPref(EARLIER_FOLDED_PREF, true),
      );
      relabel();
    }
  };
  container.addEventListener("mousedown", onDown as EventListener, true);
  return () =>
    container.removeEventListener("mousedown", onDown as EventListener, true);
}

const PLAIN_PLACEHOLDER = "urlbar-placeholder";

/** The plain placeholder in the window's language, asked as this script loads (#357). */
const plainText: Promise<string | null | undefined> = (async () => {
  try {
    const [message] = await globalThis.document?.l10n?.formatMessages([
      { id: PLAIN_PLACEHOLDER },
    ]) ?? [];
    return message?.attributes?.find((a) => a.name === "placeholder")?.value;
  } catch {
    return null;
  }
})();

/**
 * The address field says "Search or enter address", without the engine's
 * name: the engine was chosen in the onboarding, there is no need to repeat
 * it. Firefox sets the named placeholder each time the engine changes, so
 * it is swapped back. Returns the function that stops it.
 */
export function plainPlaceholder(doc: Document): () => void {
  const field = doc.getElementById("urlbar-input");
  if (!field) return () => {};
  const NAMED = "urlbar-placeholder-with-name";
  const swap = () => {
    if (field.getAttribute("data-l10n-id") === NAMED) {
      doc.l10n?.setAttributes(field, PLAIN_PLACEHOLDER);
    }
  };
  const observer = new MutationObserver(swap);
  observer.observe(field, {
    attributes: true,
    attributeFilter: ["data-l10n-id"],
  });
  swap();
  // Fluent translates the field some frames later: the first visible frame
  // would still name the search engine.
  plainText.then((text) => {
    if (text && field.getAttribute("data-l10n-id") === PLAIN_PLACEHOLDER) {
      field.setAttribute("placeholder", text);
    }
  });
  return () => observer.disconnect();
}

// ---------------------------------------------------------------- layout menu

/** The prefs the layout menu and the sidebar's head follow. */
export const LAYOUT_PREFS = {
  compact: "hune.compact.enabled",
  compactMode: "hune.compact.mode",
  sideStart: SIDEBAR_START_PREF,
  urlbar: URLBAR_POSITION_PREF,
  topbar: TOPBAR_MODE_PREF,
} as const;

interface SidebarUIState {
  launcherExpanded: boolean;
  launcherVisible: boolean;
}

interface SidebarControllerLike {
  getUIState(): SidebarUIState;
  updateUIState(state: SidebarUIState): Promise<void>;
}

/** Whether the tab list shows icons only (Firefox's collapsed launcher). */
export function isIconsOnly(doc: Document): boolean {
  const tabs = doc.getElementById("tabbrowser-tabs");
  return tabs?.getAttribute("orient") === "vertical" &&
    !tabs.hasAttribute("expanded");
}

/**
 * Icons only, or the full sidebar: the same state the top-left sidebar
 * button toggles (Firefox keeps it with the window's session). The state
 * shown is read from the tab list, not from getUIState(), which reports the
 * user's choice while the narrow-window rule holds icons only (narrow.ts).
 */
export async function setIconsOnly(win: Window, on: boolean): Promise<void> {
  const sidebar = (win as unknown as {
    SidebarController: SidebarControllerLike;
  }).SidebarController;
  if (isIconsOnly(win.document) === on) return;
  await sidebar.updateUIState({
    ...sidebar.getUIState(),
    launcherExpanded: !on,
  });
}

/** The menu's id: T1 opens it from the top bar by this id. */
export const LAYOUT_MENU_ID = "hune-layout-menu";

/** The "Layout" submenu: sidebar position, address bar, top bar. */
export const LAYOUT_SUBMENU_ID = "hune-layout-sub";

/** Where "More layout options" leads (hune://settings/appearance). */
export const LAYOUT_SETTINGS_URL = "about:settings#appearance";

/**
 * What keeps its own menu on a right click in the sidebar: tabs, folder
 * names, the space bar, the address field and buttons with a menu of their
 * own (back and forward: their history). "New tab" and the other buttons
 * get the layout menu, not Firefox's toolbar menu. The New tab row is the
 * panel's menu too (New tab, New folder, compact options): there is no
 * separate New folder button.
 */
export const OWN_MENU_SELECTOR =
  ".tabbrowser-tab, .tab-group-label-container, #hune-spaces, " +
  "#urlbar-container, toolbarbutton[context], input, textarea";

type Popup = XULElement & {
  openPopupAtScreen(x: number, y: number, isContext: boolean): void;
  hidePopup(): void;
};

/**
 * The layout menu (#hune-layout-menu): compact mode (off / icons only / hide
 * the sidebar / hide the top bar too), then a "Layout" submenu with the
 * sidebar position (left or right), the address bar (in the top bar or in
 * the sidebar) and, only with the address in the sidebar, the top bar
 * (normal, reduced or hidden); then the way to the Appearance settings. Nothing else
 * (no tab commands, no shortcut hints). It opens on a right click anywhere
 * in the sidebar but on what has its own menu (OWN_MENU_SELECTOR); the top
 * bar (T1) opens it by its id. Its state is read each time it opens.
 * Returns the function that removes it.
 */
export function layoutMenu(
  doc: Document,
  openUrl: (url: string) => void,
): () => void {
  const prefs = Services.prefs;
  const popup = doc.createXULElement("menupopup") as Popup;
  popup.id = LAYOUT_MENU_ID;

  const item = (
    label: string,
    attrs: Record<string, string> = {},
    run?: () => void,
  ) => {
    const mi = doc.createXULElement("menuitem");
    mi.setAttribute("label", label);
    for (const [k, v] of Object.entries(attrs)) mi.setAttribute(k, v);
    if (run) mi.addEventListener("command", run);
    return mi;
  };

  const compactItems = (
    [
      ["off", "Off"],
      ["icons", "Icons only"],
      ["sidebar", "Hide the sidebar"],
      ["all", "Hide the top bar too"],
    ] as [CompactChoice, string][]
  ).map(([choice, label]) =>
    item(tr(label), {
      type: "radio",
      name: "hune-layout-compact",
      id: `hune-layout-compact-${choice}`,
    }, () => {
      const next = compactPrefs(
        choice,
        prefs.getStringPref(LAYOUT_PREFS.compactMode, "left"),
      );
      prefs.setStringPref(LAYOUT_PREFS.compactMode, next.mode);
      prefs.setBoolPref(LAYOUT_PREFS.compact, next.enabled);
      if (next.iconsOnly !== null) {
        setIconsOnly(doc.defaultView!, next.iconsOnly).catch((e) =>
          console.error("[HuneTheme] icons only", e)
        );
      }
    })
  );

  /** A section: a heading, then its choices one under the other. */
  const section = (
    head: string,
    name: string,
    choices: [string, string][],
    pick: (value: string) => void,
  ) => {
    const items = [
      item(tr(head), { disabled: "true", class: "hune-layout-head" }),
      ...choices.map(([value, text]) =>
        item(tr(text), {
          type: "radio",
          name,
          id: `${name}-${value}`,
        }, () => pick(value))
      ),
    ];
    return items;
  };

  const sideItems = section("Sidebar position", "hune-layout-side", [
    ["left", "Sidebar on the left"],
    ["right", "Sidebar on the right"],
  ], (v) => prefs.setBoolPref(LAYOUT_PREFS.sideStart, v === "left"));
  const urlbarItems = section("Address bar", "hune-layout-urlbar", [
    ["top", "In the top bar"],
    ["sidebar", "In the sidebar"],
  ], (v) => prefs.setStringPref(LAYOUT_PREFS.urlbar, v));
  const topbarItems = section("Top bar", "hune-layout-topbar", [
    ["normal", "Normal"],
    ["reduced", "Reduced"],
  ], (v) => prefs.setStringPref(LAYOUT_PREFS.topbar, v));
  const sep = () => doc.createXULElement("menuseparator");
  const topbarSep = sep();

  // RC6, B3: the rarer choices wait in one "Layout" submenu, so the menu
  // itself stays short (New tab, New folder, compact mode, Layout).
  const layout = doc.createXULElement("menu");
  layout.id = LAYOUT_SUBMENU_ID;
  layout.setAttribute("label", tr("Layout"));
  const layoutPopup = doc.createXULElement("menupopup");
  layoutPopup.id = `${LAYOUT_SUBMENU_ID}-popup`;
  layoutPopup.append(
    ...sideItems,
    sep(),
    ...urlbarItems,
    topbarSep,
    ...topbarItems,
    sep(),
    item(
      tr("More layout options"),
      { id: "hune-layout-more" },
      () => openUrl(LAYOUT_SETTINGS_URL),
    ),
  );
  layout.append(layoutPopup);

  popup.append(
    item(tr("Compact mode"), { disabled: "true", class: "hune-layout-head" }),
    ...compactItems,
    sep(),
    layout,
  );

  const check = (id: string, on: boolean) => {
    const el = popup.querySelector(`#${id}`);
    if (on) el?.setAttribute("checked", "true");
    else el?.removeAttribute("checked");
  };
  const refresh = (e: Event) => {
    if (e.target !== popup) return;
    const choice = compactChoice(
      prefs.getBoolPref(LAYOUT_PREFS.compact, false),
      prefs.getStringPref(LAYOUT_PREFS.compactMode, "left"),
      isIconsOnly(doc),
    );
    for (const c of ["off", "icons", "sidebar", "all"]) {
      check(`hune-layout-compact-${c}`, c === choice);
    }
    const left = prefs.getBoolPref(LAYOUT_PREFS.sideStart, true);
    check("hune-layout-side-left", left);
    check("hune-layout-side-right", !left);
    const position = parseUrlbarPosition(
      prefs.getStringPref(LAYOUT_PREFS.urlbar, "top"),
    );
    check("hune-layout-urlbar-top", position === "top");
    check("hune-layout-urlbar-sidebar", position === "sidebar");
    const topbar = parseTopbarMode(
      prefs.getStringPref(LAYOUT_PREFS.topbar, "normal"),
    );
    for (const m of ["normal", "reduced"]) {
      check(`hune-layout-topbar-${m}`, m === topbar);
    }
    for (const el of [topbarSep, ...topbarItems]) {
      el.toggleAttribute("hidden", position !== "sidebar");
    }
  };
  popup.addEventListener("popupshowing", refresh);
  doc.getElementById("mainPopupSet")?.append(popup);

  const sidebar = doc.getElementById("sidebar-container");
  const onContext = (e: Event) => {
    const me = e as MouseEvent;
    const target = me.target as Element | null;
    if (me.defaultPrevented) return;
    const onNewTabRow = !!target?.closest?.("#vertical-tabs-newtab-button") &&
      !target.closest("menupopup");
    if (!onNewTabRow && target?.closest?.(OWN_MENU_SELECTOR)) return;
    // The launcher's own tool buttons keep the runtime's menu.
    const inner = me.composedPath()[0] as Node | undefined;
    const host = (inner?.getRootNode?.() as ShadowRoot | undefined)?.host;
    if (host?.localName === "moz-button") return;
    me.preventDefault();
    me.stopPropagation();
    popup.openPopupAtScreen(me.screenX, me.screenY, true);
  };
  // Capture: the runtime's sidebar-main listens on this same container and
  // cancels a right click on an empty area before a bubbling listener runs.
  sidebar?.addEventListener("contextmenu", onContext, true);

  return () => {
    sidebar?.removeEventListener("contextmenu", onContext, true);
    popup.removeEventListener("popupshowing", refresh);
    popup.remove();
  };
}

// ----------------------------------------------------------- sidebar head

/** The sidebar's head: the top bar's buttons, then the address field. */
export const SIDEBAR_HEAD_ID = "hune-sidebar-head";
/** The field is away (icons only, or sidebar hidden): search stands for it. */
export const SLIM_ATTR = "hune-field-away";
/** The bookmarks sit in the top bar's row (address in the sidebar). */
export const MARKS_ATTR = "hune-marks-in-bar";
const SIDEBAR_SIDE = SIDEBAR_START_PREF;

/**
 * Moves the address field (hune.urlbar.position = "sidebar") to the head
 * of the sidebar and puts it back otherwise. The root gets
 * hune-urlbar-position and hune-topbar-mode for the top bar's styles (T1).
 * Moved in the DOM only, as the extensions button is: CustomizableUI keeps
 * them in the top bar, and they go back there while the toolbar is being
 * customised. Returns the function that stops it.
 */
export function sidebarHeadLayout(doc: Document): () => void {
  const root = doc.documentElement!;
  const win = doc.defaultView!;
  const homes: [Element, { parent: Node; next: Node | null }][] = [];
  let head: Element | null = null;
  let customizing = false;

  const toolbar = (id: string) => {
    const bar = doc.createXULElement("toolbar");
    bar.id = id;
    bar.setAttribute("mode", "icons");
    bar.setAttribute("class", "browser-toolbar");
    // RC17 (Thomas): in full screen Firefox collapses every toolbar not
    // marked for it, and the address field in the sidebar went with them.
    bar.setAttribute("fullscreentoolbar", "true");
    return bar;
  };

  // Back in the reverse order of the moves, each before what followed it.
  const putBack = () => {
    for (const [el, home] of homes.reverse()) {
      const next = home.next?.parentNode === home.parent ? home.next : null;
      home.parent.insertBefore(el, next);
    }
    homes.length = 0;
  };

  const move = (el: Element | null, into: Element) => {
    if (!el?.parentNode) return;
    homes.push([el, { parent: el.parentNode, next: el.nextSibling }]);
    into.append(el);
  };

  // The sidebar button sits before the field with the sidebar on the left
  // and after it with the sidebar on the right (topbar.css pushes it to the
  // row's end). Put back from the sidebar's head it returns to the place it
  // left, which is the wrong side when the sidebar moved meanwhile: the
  // auto margin then packs the whole bar against the window's right edge.
  const sideButtonHome = () => {
    const button = doc.getElementById("sidebar-button");
    const field = doc.getElementById("urlbar-container");
    const parent = button?.parentNode;
    if (!button || !field || !parent || field.parentNode !== parent) return;
    const after = (field.compareDocumentPosition(button) &
      Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const atStart = Services.prefs.getBoolPref(SIDEBAR_START_PREF, true);
    if (atStart && after) parent.insertBefore(button, parent.firstChild);
    else if (!atStart && !after) parent.insertBefore(button, field.nextSibling);
  };

  // The search button (UX page 15): it stands for the field when the field
  // is away and opens it centred, as Ctrl+L does (hune-launcher, "here").
  let search: Element | null = null;
  const searchButton = () => {
    if (search) return search;
    search = doc.createXULElement("toolbarbutton");
    search.id = SEARCH_BUTTON_ID;
    search.setAttribute(
      "class",
      "toolbarbutton-1 chromeclass-toolbar-additional",
    );
    search.setAttribute("tooltiptext", tr("Search or enter address"));
    search.addEventListener(
      "command",
      () => (win as unknown as { openLocation(): void }).openLocation(),
    );
    return search;
  };

  // The field away takes its shield and its site tools with it: they stand in
  // the top bar instead, in the field's order (UX page 15, #335), and go
  // back into the field when it shows, opened centred or in the sidebar
  // peeking in compact mode. The site tools place themselves (hune-tools).
  const capsule = doc.createXULElement("hbox");
  capsule.id = CAPSULE_ID;
  capsule.setAttribute("overflows", "false");
  let shieldHome: { parent: Node; next: Node | null } | null = null;
  const fillCapsule = () => {
    const on = capsule.isConnected && root.hasAttribute(SLIM_ATTR) &&
      root.getAttribute(LAUNCHER_ATTR) !== HERE &&
      !root.hasAttribute(SIDEBAR_PEEK);
    if (on === capsule.hasAttribute(CAPSULE_ON)) return;
    capsule.toggleAttribute(CAPSULE_ON, on);
    const shield = doc.getElementById("trust-icon-container");
    if (on && shield?.parentNode) {
      shieldHome = { parent: shield.parentNode, next: shield.nextSibling };
      capsule.prepend(shield);
    } else if (!on && shield && shieldHome) {
      const { parent, next } = shieldHome;
      parent.insertBefore(shield, next?.parentNode === parent ? next : null);
      shieldHome = null;
    }
    win.dispatchEvent(new win.CustomEvent(CAPSULE_EVENT));
  };
  const emptyCapsule = () => {
    root.removeAttribute(SLIM_ATTR);
    fillCapsule();
    capsule.remove();
  };
  const fieldShows = new win.MutationObserver(fillCapsule);
  fieldShows.observe(root, {
    attributes: true,
    attributeFilter: [LAUNCHER_ATTR, SIDEBAR_PEEK],
  });

  const shapeNow = (): SidebarShape => {
    const compact = hiddenBars(
      Services.prefs.getBoolPref(LAYOUT_PREFS.compact, false),
      Services.prefs.getStringPref(LAYOUT_PREFS.compactMode, "left"),
    );
    if (compact.sidebar) return "hidden";
    return isIconsOnly(doc) ? "icons" : "full";
  };

  const apply = () => {
    // A pop-up window has no sidebar to hold the field (#134).
    const popup = root.hasAttribute("popup-window");
    const position = popup
      ? "top"
      : Services.prefs.getStringPref(LAYOUT_PREFS.urlbar, "top");
    const topbar = popup ? "normal" : parseTopbarMode(
      Services.prefs.getStringPref(LAYOUT_PREFS.topbar, "normal"),
    );
    const want = sidebarHead(position, shapeNow());
    root.setAttribute("hune-urlbar-position", parseUrlbarPosition(position));
    root.setAttribute("hune-topbar-mode", topbar);
    emptyCapsule();
    root.toggleAttribute(SLIM_ATTR, want.search !== null);
    root.toggleAttribute(MARKS_ATTR, false);
    putBack();
    search?.remove();
    if (customizing || !want.urlbar) {
      head?.remove();
      head = null;
      sideButtonHome();
      return;
    }
    const sidebar = doc.getElementById("sidebar-container");
    if (!sidebar) return;
    if (!head) {
      head = doc.createXULElement("vbox");
      head.id = SIDEBAR_HEAD_ID;
      head.append(toolbar("hune-sidebar-nav"), toolbar("hune-sidebar-urlbar"));
      sidebar.prepend(head);
    }
    const nav = head.querySelector("#hune-sidebar-nav")!;
    if (want.search === "column") nav.append(searchButton());
    nav.toggleAttribute("hidden", want.search !== "column");
    // Where the field was in the top bar: the search button (sidebar
    // hidden), then the bookmarks, which rise into that row.
    const field = doc.getElementById("urlbar-container");
    const row = field?.parentNode;
    const after = field?.nextSibling ?? null;
    move(field, head.querySelector("#hune-sidebar-urlbar")!);
    if (row) {
      if (want.search === "bar") row.insertBefore(searchButton(), after);
      const marks = doc.getElementById("PersonalToolbar");
      if (want.marks && marks?.parentNode) {
        homes.push([marks, {
          parent: marks.parentNode,
          next: marks.nextSibling,
        }]);
        row.insertBefore(marks, after);
        root.toggleAttribute(MARKS_ATTR, true);
      }
      // Firefox moves what a row has no room for into its overflow list,
      // which Hune does not show: these keep their place.
      for (const el of [marks, search]) el?.setAttribute("overflows", "false");
      if (want.search) {
        row.insertBefore(capsule, after);
        fillCapsule();
      }
    }
    sideButtonHome();
  };

  const observer = { observe: apply };
  const watched = [
    LAYOUT_PREFS.urlbar,
    LAYOUT_PREFS.topbar,
    SIDEBAR_SIDE,
    LAYOUT_PREFS.compact,
    LAYOUT_PREFS.compactMode,
  ];
  for (const p of watched) Services.prefs.addObserver(p, observer);
  // Icons only comes and goes with the tab list's "expanded" attribute.
  let iconsOnly = isIconsOnly(doc);
  const expanded = new win.MutationObserver(() => {
    if (isIconsOnly(doc) === iconsOnly) return;
    iconsOnly = !iconsOnly;
    apply();
  });
  const tabList = doc.getElementById("tabbrowser-tabs");
  if (tabList) {
    expanded.observe(tabList, {
      attributes: true,
      attributeFilter: ["expanded", "orient"],
    });
  }
  const before = () => {
    customizing = true;
    apply();
  };
  const after = () => {
    customizing = false;
    apply();
  };
  win.addEventListener("beforecustomization", before);
  win.addEventListener("aftercustomization", after);
  apply();
  // Buttons that CustomizableUI builds a little later (the sidebar toggle).
  let stopped = false;
  (CustomizableUI.readyPromise ?? Promise.resolve()).then(() => {
    if (!stopped) apply();
  });

  return () => {
    stopped = true;
    for (const p of watched) Services.prefs.removeObserver(p, observer);
    win.removeEventListener("beforecustomization", before);
    win.removeEventListener("aftercustomization", after);
    expanded.disconnect();
    fieldShows.disconnect();
    emptyCapsule();
    putBack();
    search?.remove();
    head?.remove();
    root.removeAttribute("hune-urlbar-position");
    root.removeAttribute("hune-topbar-mode");
    root.removeAttribute(MARKS_ATTR);
  };
}
