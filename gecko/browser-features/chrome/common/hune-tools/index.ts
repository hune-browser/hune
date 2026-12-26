/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The site tools panel (#108): one button at the right end of the address
// field replaces the copy button, the bookmark star and the extensions
// button. Its panel holds, top to bottom: four quick actions (copy the
// link, screenshot, eyedropper, bookmark), the extensions as a grid of
// their own icons with their badges and a "+", "This site" (tracking
// protection, the permissions the site asked for or holds, cookies),
// folded every time the panel opens, and a foot with the site's name and a
// ⋯ menu. Styled by hune/chrome/theme/topbar.css ("site tools").
//
// Firefox's extensions button stays in the field, with no width: Firefox
// still hangs what it opens on it (an extension's keyboard shortcut, the
// add-on install prompts). The star stays in the DOM, hidden: Firefox keeps
// marking it [starred], and the bookmark editor hangs on this button.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { CAPSULE_EVENT, CAPSULE_ID, CAPSULE_ON } from "../hune-theme/types.ts";
import { tr, trCount } from "../hune-theme/locale.ts";
import { LAUNCHER_ATTR } from "../hune-launcher/types.ts";
import { type Permission, permissionRows } from "../hune-site/types.ts";
import {
  currentSiteToForget,
  forgetCurrentSite,
} from "../hune-privacy/forget.ts";
import { isCopyable } from "../hune-copy/link.ts";
import { zoomLabel } from "../hune-zoom/types.ts";
import { translatePanel } from "./translate-panel.ts";
import {
  blockedTrackers,
  BUTTON_ID,
  controlFor,
  cookiesAllowed,
  COPY_EVENT,
  EXT_MENU_ID,
  footHost,
  GRID_COLUMNS,
  gridSplit,
  isWebPage,
  type LogEntry,
  MORE_ID,
  moveIndex,
  PANEL_ID,
  switched,
  type Tile,
  TILES,
} from "./types.ts";

const XHTML = "http://www.w3.org/1999/xhtml";
const ADD_EXTENSIONS_URL = "https://addons.mozilla.org/firefox/extensions/";
const TRACKER_FLAGS = [
  "STATE_BLOCKED_TRACKING_CONTENT",
  "STATE_BLOCKED_FINGERPRINTING_CONTENT",
  "STATE_BLOCKED_SUSPICIOUS_FINGERPRINTING",
  "STATE_BLOCKED_CRYPTOMINING_CONTENT",
  "STATE_BLOCKED_SOCIALTRACKING_CONTENT",
  "STATE_COOKIES_BLOCKED_TRACKER",
  "STATE_COOKIES_BLOCKED_SOCIALTRACKER",
];

interface Principal {
  isContentPrincipal?: boolean;
}

interface Browser extends XULElement {
  getContentBlockingLog(): string;
}

interface ContextData {
  icon: unknown;
  title?: string;
  badgeText?: string;
  enabled?: boolean;
  popup?: string;
}

interface BrowserAction {
  viewId: string;
  widget?: { id: string };
  lastClickInfo?: unknown;
  openPopupWithoutUserInteraction?: boolean;
  iconData: { get(icon: unknown): string };
  action: { getContextData(tab: unknown): ContextData };
}

interface Policy {
  id: string;
  name: string;
}

interface SitePermissionsApi {
  UNKNOWN: number;
  PROMPT: number;
  ALLOW: number;
  BLOCK: number;
  ALLOW_COOKIES_FOR_SESSION: number;
  SCOPE_TEMPORARY: number;
  SCOPE_PERSISTENT: number;
  SCOPE_POLICY: number;
  getAllForBrowser(browser: unknown): Permission[];
  getAvailableStates(id: string): number[];
  getForPrincipal(
    principal: unknown,
    id: string,
    browser?: unknown,
  ): { state: number; scope: number };
  setForPrincipal(
    principal: unknown,
    id: string,
    state: number,
    scope: number,
    browser?: unknown,
  ): void;
  removeFromPrincipal(principal: unknown, id: string, browser: unknown): void;
  getPermissionLabel(id: string): string | null;
  getMultichoiceStateLabel(id: string, state: number): string | null;
  getCurrentStateLabel(state: number, id: string, scope: number): string | null;
}

interface ToolsWindow extends Window {
  gBrowser: {
    selectedBrowser: Browser;
    selectedTab: Element;
    currentURI?: nsIURI;
    contentPrincipal: Principal;
    tabContainer: EventTarget;
    addProgressListener(l: unknown): void;
    removeProgressListener(l: unknown): void;
  };
  SitePermissions: SitePermissionsApi;
  gUnifiedExtensions: {
    panel: Element;
    getActivePolicies(): Policy[];
    browserActionFor(policy: Policy): BrowserAction | null | undefined;
  };
  BrowserAddonUI: {
    openAddonsMgr(view: string): unknown;
    manageAddon(id: string, source: string): unknown;
    removeAddon(id: string, source: string): unknown;
  };
  PanelUI: { showSubView(id: string, anchor: Element, e?: Event): unknown };
  PlacesCommandHook: { bookmarkPage(): Promise<void> };
  PageActions: {
    ACTION_ID_BOOKMARK: string;
    actionForID(id: string): { _anchorIDOverride?: string } | null;
  };
  BrowserCommands: { reload(): void };
  openPreferences(pane?: string): void;
  openTrustedLinkIn(url: string, where: string): void;
  FullZoom?: { reduce(): void; enlarge(): void; reset(): void };
}

type Popup = XULElement & {
  state: string;
  openPopup(
    anchor: Element | null,
    position: string,
    x?: number,
    y?: number,
    isContextMenu?: boolean,
    attributesOverride?: boolean,
    triggerEvent?: Event | null,
  ): void;
  openPopupAtScreen(x: number, y: number, isContextMenu: boolean): void;
  hidePopup(): void;
};

function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function trackerMask(): number {
  const wpl = Ci.nsIWebProgressListener as unknown as Record<string, number>;
  return TRACKER_FLAGS.reduce((m, k) => m | (wpl[k] ?? 0), 0);
}

const TILE_LABELS: Record<Tile, string> = {
  link: "Link",
  screenshot: "Screenshot",
  eyedropper: "Eyedropper",
  bookmark: "Bookmark",
};

@noraComponent(import.meta.hot)
export default class HuneTools extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as ToolsWindow;
    const doc = document;
    const sp = () => win.SitePermissions;
    const browser = () => win.gBrowser.selectedBrowser;

    const translatePanelBack = translatePanel(
      win as unknown as Window & typeof globalThis,
    );

    // ------------------------------------------------------------ button
    const button = doc.createXULElement("hbox");
    button.id = BUTTON_ID;
    button.className = "urlbar-page-action";
    button.setAttribute("role", "button");
    button.setAttribute("tabindex", "0");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("tooltiptext", tr("Site tools and extensions"));
    button.setAttribute("aria-label", tr("Site tools and extensions"));
    const image = doc.createXULElement("image");
    image.className = "urlbar-icon";
    button.append(image);
    // In the field, or beside the shield in the top bar while the field is
    // away (hune-theme/layout.ts, #335).
    const inCapsule = () => button.parentElement?.id === CAPSULE_ID;
    const place = () => {
      const capsule = doc.getElementById(CAPSULE_ID);
      if (capsule?.hasAttribute(CAPSULE_ON)) {
        if (!inCapsule()) capsule.append(button);
        return;
      }
      const field = doc.querySelector("#urlbar .urlbar-input-container");
      if (!field) return;
      const ext = doc.getElementById("unified-extensions-button");
      if (ext && ext.parentNode === field) ext.before(button);
      else if (button.parentNode !== field) field.append(button);
    };
    place();
    win.addEventListener("aftercustomization", place);
    win.addEventListener(CAPSULE_EVENT, place);

    // 13-1: a saved page fills the button's "+" square (topbar.css); Firefox
    // keeps marking its hidden star.
    const star = doc.getElementById("star-button");
    const markSaved = () =>
      button.toggleAttribute("saved", !!star?.hasAttribute("starred"));
    const starWatch = new MutationObserver(markSaved);
    if (star) {
      starWatch.observe(star, {
        attributes: true,
        attributeFilter: ["starred"],
      });
    }
    markSaved();

    // The bookmark editor (the tile, Ctrl+D) hangs on this button: Firefox
    // looks for its anchor by this id first, then the star, which is hidden.
    const bookmarkAction = (() => {
      try {
        return win.PageActions.actionForID(win.PageActions.ACTION_ID_BOOKMARK);
      } catch (_) {
        return null;
      }
    })();
    const previousAnchor = bookmarkAction?._anchorIDOverride;
    if (bookmarkAction) bookmarkAction._anchorIDOverride = BUTTON_ID;

    // ------------------------------------------------------------ panel
    const panel = doc.createXULElement("panel") as Popup;
    panel.id = PANEL_ID;
    panel.setAttribute("type", "arrow");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", tr("Site tools and extensions"));
    panel.setAttribute("noautofocus", "true");
    panel.setAttribute("consumeoutsideclicks", "true");
    const body = h(doc, "div", "hune-tools-body");
    panel.append(body);

    const tiles = h(doc, "div", "hune-tools-tiles");
    const tileButtons = new Map<Tile, HTMLButtonElement>();
    for (const t of TILES) {
      const b = h(doc, "button", "hune-tools-tile");
      b.type = "button";
      b.dataset.tile = t;
      b.title = tr(TILE_LABELS[t]);
      b.append(
        h(doc, "span", "hune-tools-glyph"),
        h(doc, "span", "", tr(TILE_LABELS[t])),
      );
      tileButtons.set(t, b);
      tiles.append(b);
    }

    const extHead = h(doc, "div", "hune-tools-head");
    const extCount = h(doc, "span", "hune-tools-count");
    // 13-3: the "+" that adds an extension sits at the right of the title.
    const headAdd = h(doc, "button", "hune-tools-head-add");
    headAdd.type = "button";
    headAdd.title = tr("Add an extension");
    headAdd.setAttribute("aria-label", tr("Add an extension"));
    // Not a Tab stop of its own: the extensions are one group; ArrowUp from
    // the grid's first row reaches it, ArrowDown goes back.
    headAdd.tabIndex = -1;
    const headTitle = h(doc, "span", "", tr("Extensions"));
    const extDot = h(doc, "span", "", " · ");
    headTitle.append(extDot, extCount);
    extHead.append(headTitle, headAdd);
    const grid = h(doc, "div", "hune-tools-grid");
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", tr("Extensions"));

    const siteSep = h(doc, "div", "hune-tools-sep");
    const siteRow = h(doc, "button", "hune-tools-site");
    siteRow.type = "button";
    siteRow.setAttribute("aria-expanded", "false");
    const siteSum = h(doc, "span", "hune-tools-sum");
    siteRow.append(
      h(doc, "span", "hune-tools-glyph"),
      h(doc, "span", "hune-tools-site-title", tr("This site")),
      siteSum,
      h(doc, "span", "hune-tools-chev"),
    );
    const siteBody = h(doc, "div", "hune-tools-site-body");
    siteBody.hidden = true;

    const footSep = h(doc, "div", "hune-tools-sep");
    const foot = h(doc, "div", "hune-tools-foot");
    const host = h(doc, "span", "hune-tools-host");
    const moreButton = h(doc, "button", "hune-tools-more");
    moreButton.type = "button";
    moreButton.title = tr("More");
    moreButton.setAttribute("aria-label", tr("More"));
    moreButton.setAttribute("aria-haspopup", "menu");
    // #101: shown where the engine shows its own translate button, which is
    // on a page in another language.
    const translate = h(doc, "button", "hune-tools-translate");
    translate.type = "button";
    translate.title = tr("Translate page");
    translate.setAttribute("aria-label", tr("Translate page"));
    translate.hidden = true;
    // 13-6: the page's zoom, − 100 % +, beside the domain; a click on the
    // level goes back to 100 % (hune-zoom's own reset, visual zoom too).
    const zoom = h(doc, "div", "hune-tools-zoom");
    const zoomOut = h(doc, "button", "hune-tools-zoom-out");
    zoomOut.type = "button";
    zoomOut.title = tr("Zoom out");
    zoomOut.setAttribute("aria-label", tr("Zoom out"));
    const zoomLevel = h(doc, "button", "hune-tools-zoom-level");
    zoomLevel.type = "button";
    zoomLevel.title = tr("Back to 100 % (Escape)");
    const zoomIn = h(doc, "button", "hune-tools-zoom-in");
    zoomIn.type = "button";
    zoomIn.title = tr("Zoom in");
    zoomIn.setAttribute("aria-label", tr("Zoom in"));
    zoom.append(zoomOut, zoomLevel, zoomIn);
    foot.append(host, translate, zoom, moreButton);

    body.append(
      tiles,
      extHead,
      grid,
      siteSep,
      siteRow,
      siteBody,
      footSep,
      foot,
    );
    doc.getElementById("mainPopupSet")?.append(panel);

    // The ⋯ menu.
    const more = doc.createXULElement("menupopup") as Popup;
    more.id = MORE_ID;
    const item = (label: string, cls: string, run: () => void) => {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", label);
      mi.className = `menuitem-iconic ${cls}`;
      mi.addEventListener("command", run);
      more.append(mi);
      return mi;
    };
    // 13-5: what is safe first; after a line, what erases, in rose, each
    // asked again before it acts.
    item(tr("Manage extensions"), "hune-tools-manage", () => {
      panel.hidePopup();
      win.BrowserAddonUI.openAddonsMgr("addons://list/extension");
    });
    item(tr("All site settings"), "hune-tools-settings", () => {
      panel.hidePopup();
      win.openPreferences("privacy-permissions");
    });
    const dangerLine = doc.createXULElement("menuseparator");
    more.append(dangerLine);
    const clearItem = item(
      `${tr("Clear cookies and site data")}…`,
      "hune-tools-clear hune-tools-danger",
      () => void clearSiteData(),
    );
    const forgetItem = item(
      tr("Forget this site (history, permissions)…"),
      "hune-tools-forget hune-tools-danger",
      () => {
        panel.hidePopup();
        void forgetCurrentSite(win);
      },
    );
    doc.getElementById("mainPopupSet")?.append(more);

    // An extension's right-click menu.
    const extMenu = doc.createXULElement("menupopup") as Popup;
    extMenu.id = EXT_MENU_ID;
    let menuFor: Policy | null = null;
    const extItem = (label: string, run: (p: Policy) => void) => {
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", label);
      mi.addEventListener("command", () => {
        if (!menuFor) return;
        panel.hidePopup();
        run(menuFor);
      });
      extMenu.append(mi);
      return mi;
    };
    // An extension the user pins stays in the top bar, one click away (a
    // password manager); every one is in the grid either way.
    const CUI = CustomizableUI as unknown as {
      AREA_NAVBAR: string;
      AREA_ADDONS: string;
      getPlacementOfWidget(id: string): { area: string } | null;
      addWidgetToArea(id: string, area: string): void;
    };
    const widgetOf = (p: Policy) =>
      win.gUnifiedExtensions.browserActionFor(p)?.widget?.id ?? null;
    const pinned = (p: Policy) => {
      const id = widgetOf(p);
      return !!id &&
        CUI.getPlacementOfWidget(id)?.area === CUI.AREA_NAVBAR;
    };
    const pinItem = extItem(tr("Pin to the toolbar"), (p) => {
      const id = widgetOf(p);
      if (!id) return;
      CUI.addWidgetToArea(id, pinned(p) ? CUI.AREA_ADDONS : CUI.AREA_NAVBAR);
    });
    extMenu.addEventListener("popupshowing", () => {
      const can = !!menuFor && !!widgetOf(menuFor);
      pinItem.toggleAttribute("hidden", !can);
      pinItem.setAttribute(
        "label",
        menuFor && pinned(menuFor)
          ? tr("Unpin from the toolbar")
          : tr("Pin to the toolbar"),
      );
    });
    extItem(
      tr("Manage extension"),
      (p) => win.BrowserAddonUI.manageAddon(p.id, "unifiedExtensions"),
    );
    extItem(
      tr("Remove extension"),
      (p) => win.BrowserAddonUI.removeAddon(p.id, "unifiedExtensions"),
    );
    doc.getElementById("mainPopupSet")?.append(extMenu);

    // ------------------------------------------------------------ actions
    // Capture and the eyedropper start once the panel is gone, so it is
    // never in the shot nor under the picker.
    const afterClose = (run: () => void) => {
      if (panel.state === "closed") {
        run();
        return;
      }
      panel.addEventListener("popuphidden", () => run(), { once: true });
      panel.hidePopup();
    };
    let copiedTimer = 0;
    const runTile = (t: Tile) => {
      if (t === "link") {
        // "Copied" on the tile for a second, then the panel closes; a message
        // at the bottom (hune-copy) offers the link without tracking.
        win.dispatchEvent(new win.CustomEvent(COPY_EVENT));
        const b = tileButtons.get("link")!;
        b.setAttribute("copied", "");
        b.lastElementChild!.textContent = tr("Copied");
        win.clearTimeout(copiedTimer);
        copiedTimer = win.setTimeout(() => panel.hidePopup(), 1000);
        return;
      }
      if (t === "screenshot" || t === "eyedropper") {
        afterClose(() => start(t));
        return;
      }
      panel.hidePopup();
      start(t);
    };
    const start = (t: Tile) => {
      try {
        if (t === "screenshot") {
          (doc.getElementById("Browser:Screenshot") as
            | (Element & { doCommand(): void })
            | null)?.doCommand();
        } else if (t === "eyedropper") {
          const { require } = ChromeUtils.importESModule(
            "resource://devtools/shared/loader/Loader.sys.mjs",
          ) as { require(id: string): unknown };
          const { menuitems } = require("devtools/client/menus") as {
            menuitems: { id: string; oncommand(e: unknown): unknown }[];
          };
          void menuitems.find((m) => m.id === "menu_eyedropper")
            ?.oncommand({ target: doc.documentElement });
        } else if (t === "bookmark") {
          void win.PlacesCommandHook.bookmarkPage();
        }
      } catch (e) {
        console.error("[HuneTools]", t, e);
      }
    };
    for (const [t, b] of tileButtons) {
      b.addEventListener("click", () => runTile(t));
    }

    const addExtensions = () => {
      panel.hidePopup();
      win.openTrustedLinkIn(ADD_EXTENSIONS_URL, "tab");
    };
    headAdd.addEventListener("click", addExtensions);

    // Zoom: Firefox's own steps (Ctrl+- and Ctrl++); the level goes back to
    // 100 % the way the field's zoom pill does (hune-zoom).
    zoomOut.addEventListener("click", () => win.FullZoom?.reduce());
    zoomIn.addEventListener("click", () => win.FullZoom?.enlarge());
    zoomLevel.addEventListener("click", () => {
      const pill = doc.getElementById("hune-zoom-indicator");
      if (pill && !pill.hidden) {
        pill.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
      } else win.FullZoom?.reset();
      win.setTimeout(drawZoom, 200);
    });
    const onZoom = () => {
      if (panel.state === "open") win.setTimeout(drawZoom, 60);
    };
    win.addEventListener("FullZoomChange", onZoom);
    win.addEventListener("HuneZoomScale", onZoom);

    const openExtension = (policy: Policy, e: Event) => {
      const action = win.gUnifiedExtensions.browserActionFor(policy);
      panel.hidePopup();
      if (!action) {
        win.BrowserAddonUI.manageAddon(policy.id, "unifiedExtensions");
        return;
      }
      // Firefox's own path for a click: its view reads the click from here.
      action.lastClickInfo = { button: 0, modifiers: [] };
      action.openPopupWithoutUserInteraction = false;
      void win.PanelUI.showSubView(action.viewId, button, e);
    };

    const clearSiteData = async () => {
      panel.hidePopup();
      const uriHost = win.gBrowser.currentURI?.host ?? "";
      if (!uriHost) return;
      const { SiteDataManager } = ChromeUtils.importESModule(
        "resource:///modules/SiteDataManager.sys.mjs",
      ) as {
        SiteDataManager: {
          getBaseDomainFromHost(h: string): string;
          remove(d: string): Promise<void>;
        };
      };
      const site = SiteDataManager.getBaseDomainFromHost(uriHost);
      const ok = Services.prompt.confirm(
        win as unknown as Parameters<typeof Services.prompt.confirm>[0],
        tr("Clear cookies and site data?"),
        tr(
          "Hune removes the cookies and data that {site} keeps on this device. You may be signed out of it.",
        ).replace("{site}", site),
      );
      if (ok) await SiteDataManager.remove(site);
    };

    // ------------------------------------------------------------ drawing
    const allowList = () =>
      (ChromeUtils.importESModule(
        "moz-src:///toolkit/components/antitracking/ContentBlockingAllowList.sys.mjs",
      ) as {
        ContentBlockingAllowList: {
          canHandle(b: unknown): boolean;
          includes(b: unknown): boolean;
          add(b: unknown): void;
          remove(b: unknown): void;
        };
      }).ContentBlockingAllowList;

    const protectionOn = () => {
      const list = allowList();
      return !list.canHandle(browser()) || !list.includes(browser());
    };

    const trackers = () => {
      try {
        return blockedTrackers(
          JSON.parse(browser().getContentBlockingLog() || "{}") as Record<
            string,
            LogEntry[]
          >,
          trackerMask(),
        );
      } catch (_) {
        return 0;
      }
    };

    /** Hune's own blocker is at work: what is stopped is not only trackers. */
    const huneBlocks = () => {
      try {
        const { HuneBlocker } = ChromeUtils.importESModule(
          "resource://hune-modules/HuneBlocker.sys.mjs",
        ) as { HuneBlocker: { state(isPrivate: boolean): string } };
        const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
          "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
        ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };
        return HuneBlocker.state(PrivateBrowsingUtils.isWindowPrivate(win)) ===
          "on";
      } catch (_) {
        return false;
      }
    };

    const trackersText = (n: number) =>
      huneBlocks()
        ? tr("Blocked: {n}").replace(
          "{n}",
          n.toLocaleString(doc.documentElement.lang || "en"),
        )
        : `${n.toLocaleString(doc.documentElement.lang || "en")} ${
          trCount(n, "tracker blocked", "trackers blocked")
        }`;

    const drawTiles = () => {
      const uri = win.gBrowser.currentURI;
      const web = isWebPage(uri?.scheme ?? "");
      const star = doc.getElementById("star-button");
      tileButtons.get("bookmark")!.toggleAttribute(
        "saved",
        !!star?.hasAttribute("starred"),
      );
      // 13-8: on Hune's and about: pages, Link and Bookmark stay in their
      // place, off.
      const page = web || uri?.scheme === "file";
      tileButtons.get("link")!.disabled = !page ||
        !isCopyable(uri?.spec ?? "");
      tileButtons.get("bookmark")!.disabled = !page;
      tileButtons.get("eyedropper")!.disabled = !web;
      tileButtons.get("screenshot")!.disabled = doc.getElementById(
        "Browser:Screenshot",
      )?.getAttribute("disabled") === "true";
    };

    const drawGrid = () => {
      grid.replaceChildren();
      let policies: Policy[] = [];
      try {
        // Builds Firefox's extensions panel once: the extensions' views
        // live in it.
        void win.gUnifiedExtensions.panel;
        policies = win.gUnifiedExtensions.getActivePolicies();
      } catch (e) {
        console.error("[HuneTools] extensions", e);
      }
      extDot.hidden = !policies.length;
      extCount.textContent = policies.length
        ? policies.length.toLocaleString(doc.documentElement.lang || "en")
        : "";
      const tab = win.gBrowser.selectedTab;
      // 13-3: two rows at most; past eight, the eighth cell says how many
      // more and opens the extensions' page.
      const split = gridSplit(policies.length);
      const shown = policies.slice(0, split.shown);
      for (const policy of shown) {
        const cell = h(doc, "button", "hune-tools-ext");
        cell.type = "button";
        cell.dataset.extensionId = policy.id;
        const icon = h(doc, "span", "hune-tools-ext-icon");
        cell.append(icon);
        const action = win.gUnifiedExtensions.browserActionFor(policy);
        let title = policy.name;
        if (action) {
          try {
            const data = action.action.getContextData(tab);
            icon.setAttribute("style", action.iconData.get(data.icon));
            title = data.title || policy.name;
            if (data.badgeText) {
              cell.append(h(doc, "span", "hune-tools-badge", data.badgeText));
            }
            if (data.enabled === false) {
              cell.setAttribute("disabled-action", "");
            }
          } catch (e) {
            console.error("[HuneTools] extension", policy.id, e);
          }
        } else {
          const { AddonManager } = ChromeUtils.importESModule(
            "resource://gre/modules/AddonManager.sys.mjs",
          ) as {
            AddonManager: {
              getAddonByID(id: string): Promise<unknown>;
              getPreferredIconURL(a: unknown, size: number, w: Window): string;
            };
          };
          void AddonManager.getAddonByID(policy.id).then((addon) => {
            const url = AddonManager.getPreferredIconURL(addon, 32, win);
            if (url) icon.style.backgroundImage = `url("${url}")`;
          });
        }
        if (pinned(policy)) {
          cell.setAttribute("pinned", "");
          cell.append(h(doc, "span", "hune-tools-pin"));
        }
        cell.title = title;
        cell.setAttribute("aria-label", title);
        cell.addEventListener("click", (e) => openExtension(policy, e));
        cell.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          menuFor = policy;
          extMenu.openPopupAtScreen(
            (e as MouseEvent).screenX,
            (e as MouseEvent).screenY,
            true,
          );
        });
        grid.append(cell);
      }
      if (shown.length < policies.length) {
        const rest = policies.length - shown.length;
        const moreCell = h(
          doc,
          "button",
          "hune-tools-ext hune-tools-ext-more",
          `+${rest.toLocaleString(doc.documentElement.lang || "en")}`,
        );
        moreCell.type = "button";
        moreCell.title = tr("Manage extensions");
        moreCell.setAttribute("aria-label", tr("Manage extensions"));
        moreCell.addEventListener("click", () => {
          panel.hidePopup();
          win.BrowserAddonUI.openAddonsMgr("addons://list/extension");
        });
        grid.append(moreCell);
      }
      // No extension yet: one row that says what it does, not a lone "+";
      // otherwise the "+" is beside the title.
      const none = policies.length === 0;
      grid.toggleAttribute("empty", none);
      headAdd.hidden = none;
      if (none) {
        const add = h(
          doc,
          "button",
          "hune-tools-ext hune-tools-add",
          tr("Add extensions"),
        );
        add.type = "button";
        add.addEventListener("click", addExtensions);
        grid.append(add);
      }
    };

    const zoomText = () => {
      const pill = doc.getElementById("hune-zoom-indicator");
      // The pill fades out (hune-leaving) before it hides: gone already.
      const text = pill && !pill.hidden && !pill.hasAttribute("hune-leaving")
        ? pill.firstElementChild?.textContent ?? ""
        : "";
      return text || zoomLabel(1);
    };
    const drawZoom = () => {
      zoomLevel.textContent = zoomText();
      zoomLevel.setAttribute(
        "aria-label",
        `${tr("Zoom")} ${zoomLevel.textContent}. ${
          tr("Back to 100 % (Escape)")
        }`,
      );
    };

    const drawSummary = () => {
      const on = protectionOn();
      siteRow.toggleAttribute("off", !on);
      siteSum.textContent = on
        ? `${tr("Protected")} · ${trackersText(trackers())}`
        : tr("Protection off");
    };

    const toggle = (
      on: boolean,
      label: string,
      run: (next: boolean) => void,
    ) => {
      const t = h(doc, "button", "hune-tools-switch");
      t.type = "button";
      t.setAttribute("role", "switch");
      t.setAttribute("aria-checked", String(on));
      t.setAttribute("aria-label", label);
      t.addEventListener("click", () => run(!on));
      return t;
    };

    const row = (cls: string, title: string, detail?: string) => {
      const r = h(doc, "div", `hune-tools-row ${cls}`);
      const main = h(doc, "div", "hune-tools-row-main");
      main.append(h(doc, "span", "hune-tools-row-title", title));
      if (detail) main.append(h(doc, "span", "hune-tools-row-detail", detail));
      r.append(h(doc, "span", "hune-tools-glyph"), main);
      return r;
    };

    const drawSite = () => {
      siteBody.replaceChildren();
      const s = sp();
      const principal = win.gBrowser.contentPrincipal;
      const b = browser();

      // Tracking protection: Firefox's site exception, as its own switch.
      const list = allowList();
      const on = protectionOn();
      const protName = tr(
        huneBlocks() ? "Ads and trackers" : "Tracking protection",
      );
      const prot = row(
        "hune-tools-protection",
        protName,
        on ? trackersText(trackers()) : tr("Protection off"),
      );
      const protSwitch = toggle(on, protName, (next) => {
        if (next) list.remove(b);
        else list.add(b);
        panel.hidePopup();
        win.BrowserCommands.reload();
      });
      protSwitch.disabled = !list.canHandle(b);
      prot.append(protSwitch);
      siteBody.append(prot);

      // The permissions the site asked for or holds: Firefox lists only
      // those (temporary ones, those saved for the site, those blocked for
      // every site); one never asked for is not there.
      let perms: Permission[] = [];
      try {
        perms = s.getAllForBrowser(b).filter((p) => p.id !== "cookie");
      } catch (e) {
        console.error("[HuneTools] permissions", e);
      }
      const byId = new Map(perms.map((p) => [p.id, p]));
      const rows = permissionRows(
        perms,
        (id) => s.getPermissionLabel(id),
        s.SCOPE_POLICY,
      );
      if (rows.length) {
        siteBody.append(
          h(doc, "div", "hune-tools-sub", tr("Asked by this site")),
        );
      }
      for (const r of rows) {
        const p = byId.get(r.id)!;
        const temporary = p.scope === s.SCOPE_TEMPORARY;
        const kind = controlFor(
          s.getAvailableStates(p.id),
          s.ALLOW,
          s.BLOCK,
          [s.UNKNOWN, s.PROMPT],
        );
        // The state in words under the name (Firefox's own words, in the
        // menus' language): a switch alone does not say which way it is.
        const stateLabel = s.getCurrentStateLabel(p.state, p.id, p.scope) ?? "";
        const el = row(
          `hune-tools-perm${temporary ? " temporary" : ""}`,
          r.label,
          temporary
            ? `${stateLabel} · ${tr("Until the tab closes")}`
            : stateLabel,
        );
        el.dataset.permission = p.id;
        const scope = temporary ? s.SCOPE_TEMPORARY : s.SCOPE_PERSISTENT;
        const set = (state: number) => {
          try {
            s.setForPrincipal(principal, p.id, state, scope, b);
          } catch (e) {
            console.error("[HuneTools] set permission", p.id, e);
          }
          drawSite();
        };
        if (!r.removable) {
          el.setAttribute("locked", "");
        } else if (kind === "toggle") {
          el.append(
            toggle(
              p.state === s.ALLOW,
              r.label,
              (next) => set(switched(next, s.ALLOW, s.BLOCK)),
            ),
          );
        } else if (kind === "choice") {
          const chip = h(
            doc,
            "button",
            "hune-tools-chip",
            s.getMultichoiceStateLabel(p.id, p.state) ?? stateLabel,
          );
          chip.type = "button";
          chip.setAttribute("aria-haspopup", "menu");
          const menu = doc.createXULElement("menupopup") as Popup;
          menu.className = "hune-tools-choice";
          for (const state of s.getAvailableStates(p.id)) {
            if (state === s.UNKNOWN || state === s.PROMPT) continue;
            const mi = doc.createXULElement("menuitem");
            mi.setAttribute("type", "radio");
            mi.setAttribute(
              "label",
              s.getMultichoiceStateLabel(p.id, state) ?? String(state),
            );
            if (state === p.state) mi.setAttribute("checked", "true");
            mi.addEventListener("command", () => set(state));
            menu.append(mi);
          }
          el.append(chip, menu);
          chip.addEventListener(
            "click",
            () => menu.openPopup(chip, "after_end"),
          );
        }
        if (r.removable) {
          const x = h(doc, "button", "hune-tools-forget-perm");
          x.type = "button";
          // The third state: forgotten, the site asks again next time.
          x.title = tr("Forget: the site will ask again next time");
          x.setAttribute(
            "aria-label",
            `${r.label}: ${tr("Forget: the site will ask again next time")}`,
          );
          x.addEventListener("click", () => {
            try {
              s.removeFromPrincipal(principal, p.id, b);
            } catch (e) {
              console.error("[HuneTools] remove permission", p.id, e);
            }
            drawSite();
          });
          el.append(x);
        }
        siteBody.append(el);
      }

      // Cookies: always listed, allowed or blocked for this site.
      siteBody.append(h(doc, "div", "hune-tools-sub", tr("Content")));
      let cookie = { state: s.UNKNOWN, scope: s.SCOPE_PERSISTENT };
      try {
        cookie = s.getForPrincipal(principal, "cookie", b);
      } catch (_) { /* unknown */ }
      const blockAll =
        Services.prefs.getIntPref("network.cookie.cookieBehavior", 0) === 2;
      const allowed = cookiesAllowed(
        cookie.state,
        {
          allow: s.ALLOW,
          session: s.ALLOW_COOKIES_FOR_SESSION,
          block: s.BLOCK,
        },
        blockAll,
      );
      const cookies = row(
        "hune-tools-cookies",
        tr("Cookies"),
        allowed ? tr("Allowed") : tr("Blocked"),
      );
      cookies.append(
        toggle(allowed, tr("Cookies"), (next) => {
          try {
            // Turned back on: the site's exception goes, back to the default
            // (an ALLOW exception would override Hune's cookie policy).
            if (next && !blockAll) {
              s.removeFromPrincipal(principal, "cookie", b);
            } else {
              s.setForPrincipal(
                principal,
                "cookie",
                switched(next, s.ALLOW, s.BLOCK),
                s.SCOPE_PERSISTENT,
                b,
              );
            }
          } catch (e) {
            console.error("[HuneTools] cookies", e);
          }
          drawSite();
        }),
      );
      siteBody.append(cookies);
      drawSummary();
    };

    const fold = (open: boolean) => {
      siteBody.hidden = !open;
      siteRow.setAttribute("aria-expanded", String(open));
      if (open) drawSite();
    };
    siteRow.addEventListener("click", () => fold(siteBody.hidden === true));

    const drawTranslate = () => {
      const engine = doc.getElementById("translations-button");
      translate.hidden = !engine || !!(engine as XULElement).hidden;
    };
    // The language is found after the page loads: the panel may be open.
    const engineButton = doc.getElementById("translations-button");
    const translateWatch = new MutationObserver(drawTranslate);
    if (engineButton) {
      translateWatch.observe(engineButton, {
        attributes: true,
        attributeFilter: ["hidden"],
      });
    }
    translate.addEventListener("click", () => {
      afterClose(() =>
        (doc.getElementById("cmd_translate") as XULElement & {
          doCommand(): void;
        }).doCommand()
      );
    });

    const draw = () => {
      const uri = win.gBrowser.currentURI;
      const web = isWebPage(uri?.scheme ?? "");
      drawTiles();
      drawGrid();
      // "This site" is closed every time the panel opens (Thomas, #108).
      fold(false);
      siteSep.hidden = siteRow.hidden = !web;
      if (web) drawSummary();
      let name = "";
      try {
        name = uri?.host ?? "";
      } catch (_) { /* no host */ }
      host.textContent = footHost(name);
      drawTranslate();
      const link = tileButtons.get("link")!;
      win.clearTimeout(copiedTimer);
      link.removeAttribute("copied");
      link.lastElementChild!.textContent = tr("Link");
      const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
      ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };
      // On Hune's pages and about: pages, what needs a site is not shown.
      const noClear = !web || PrivateBrowsingUtils.isWindowPrivate(win);
      const noForget = !currentSiteToForget(win);
      clearItem.toggleAttribute("hidden", noClear);
      forgetItem.toggleAttribute("hidden", noForget);
      dangerLine.toggleAttribute("hidden", noClear && noForget);
      // The domain is said only for a site.
      host.hidden = !web;
      drawZoom();
      panel.toggleAttribute(
        "narrow",
        doc.documentElement.getAttribute("hune-urlbar-position") ===
            "sidebar" &&
          !inCapsule() &&
          !doc.documentElement.hasAttribute(LAUNCHER_ATTR),
      );
    };

    // ------------------------------------------------------------ open
    let byKeyboard = false;
    const open = (e: Event) => {
      if (panel.state === "open" || panel.state === "showing") {
        panel.hidePopup();
        return;
      }
      byKeyboard = e.type === "keypress";
      draw();
      const urlbar = doc.getElementById("urlbar");
      const narrow = panel.hasAttribute("narrow");
      if (narrow && urlbar) {
        body.style.width = `${
          Math.round(urlbar.getBoundingClientRect().width)
        }px`;
      } else body.style.removeProperty("width");
      // Never anchored on #urlbar itself: the engine puts [open] on a
      // popup's anchor, and on the field that attribute opens the address
      // suggestions (#370). Its input row stands in, with the offsets that
      // keep the panel where it was.
      const row = urlbar?.querySelector(".urlbar-input-container");
      let anchor: Element = button;
      let x = 0;
      let y = narrow ? 6 : 8;
      if (!inCapsule() && urlbar && row) {
        const outer = urlbar.getBoundingClientRect();
        const inner = row.getBoundingClientRect();
        anchor = row;
        x = narrow ? outer.left - inner.left : outer.right - inner.right;
        y += outer.bottom - inner.bottom;
      }
      panel.openPopup(
        anchor,
        narrow ? "after_start" : "after_end",
        x,
        y,
        false,
        false,
        e,
      );
    };
    const onButton = (e: Event) => {
      if (e.type === "mousedown" && (e as MouseEvent).button !== 0) return;
      if (e.type === "keypress") {
        const k = (e as KeyboardEvent).key;
        if (k !== "Enter" && k !== " ") return;
      }
      e.preventDefault();
      e.stopPropagation();
      open(e);
    };
    button.addEventListener("mousedown", onButton);
    button.addEventListener("keypress", onButton);

    // One Tab stop per group (tiles, extensions, foot); the arrows do the
    // rest.
    const GROUPS = ".hune-tools-tiles, .hune-tools-grid, .hune-tools-foot";
    const rove = () => {
      for (const group of body.querySelectorAll(GROUPS)) {
        const cells = [...group.querySelectorAll("button")] as HTMLElement[];
        const first = cells.find((c) => !(c as HTMLButtonElement).disabled);
        for (const c of cells) c.tabIndex = c === first ? 0 : -1;
      }
    };
    panel.addEventListener("popupshown", (e) => {
      if (e.target !== panel) return;
      rove();
      button.setAttribute("open", "true");
      if (byKeyboard) {
        (body.querySelector("button:not(:disabled)") as HTMLElement | null)
          ?.focus();
      }
    });
    // Escape closes the panel and gives the focus back to the button.
    let focusBack = false;
    panel.addEventListener("popuphidden", (e) => {
      if (e.target !== panel) return;
      button.removeAttribute("open");
      if (byKeyboard || focusBack) {
        (button as XULElement & { focus(): void }).focus();
      }
      byKeyboard = focusBack = false;
    });
    moreButton.addEventListener(
      "click",
      () => more.openPopup(moreButton, "before_end", 0, -6),
    );

    // Arrows move in the tiles and in the grid; Tab goes from group to group.
    panel.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        focusBack = true;
        return;
      }
      const target = e.target as HTMLElement;
      if (target === headAdd && e.key === "ArrowDown") {
        e.preventDefault();
        (grid.querySelector("button:not(:disabled)") as HTMLElement | null)
          ?.focus();
        return;
      }
      if (
        e.key === "ArrowUp" && !headAdd.hidden &&
        target.closest(".hune-tools-grid") &&
        [...grid.querySelectorAll("button")].indexOf(
            target as HTMLButtonElement,
          ) < GRID_COLUMNS
      ) {
        e.preventDefault();
        headAdd.focus();
        return;
      }
      const group = target.closest(GROUPS);
      if (!group) return;
      const cells = [
        ...group.querySelectorAll("button:not(:disabled)"),
      ] as HTMLButtonElement[];
      const at = cells.indexOf(target as HTMLButtonElement);
      const next = moveIndex(
        e.key,
        at,
        cells.length,
        group.matches(".hune-tools-foot") ? cells.length : GRID_COLUMNS,
        win.getComputedStyle(group)?.direction === "rtl",
      );
      if (next === null) return;
      e.preventDefault();
      if (!cells[next]) return;
      target.tabIndex = -1;
      cells[next].tabIndex = 0;
      cells[next].focus();
    });

    // Redraw while open when the page or its tab changes.
    const refresh = () => {
      if (panel.state !== "open") return;
      draw();
    };
    const progress = {
      // A same-document navigation (an anchor, an app's pushState) keeps the
      // panel as it is, "This site" unfolded included.
      onLocationChange: (_p: unknown, _r: unknown, _l: unknown, flags = 0) => {
        if (
          flags & (Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT ?? 0)
        ) {
          return;
        }
        refresh();
      },
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener"]),
    };
    win.gBrowser.addProgressListener(progress);
    win.gBrowser.tabContainer.addEventListener("TabSelect", refresh);

    onCleanup(() => {
      win.removeEventListener("aftercustomization", place);
      win.removeEventListener(CAPSULE_EVENT, place);
      starWatch.disconnect();
      translateWatch.disconnect();
      translatePanelBack();
      win.removeEventListener("FullZoomChange", onZoom);
      win.removeEventListener("HuneZoomScale", onZoom);
      win.gBrowser.removeProgressListener(progress);
      win.gBrowser.tabContainer.removeEventListener("TabSelect", refresh);
      if (bookmarkAction) bookmarkAction._anchorIDOverride = previousAnchor;
      panel.remove();
      more.remove();
      extMenu.remove();
      button.remove();
    });
  }
}
