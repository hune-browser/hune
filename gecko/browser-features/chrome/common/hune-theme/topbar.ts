/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Puts the address field over the page, not over the window: it starts at
// the page card's left edge (the line the page itself starts on), never
// goes into the buttons on either side, and is at most URLBAR_MAX wide. The
// bookmarks bar starts at the page card's start (RC10, C3), and the tab list
// rises into the empty space left of the bookmarks bar. Sizes are measured live because the
// sidebar can be resized, hidden or folded away (compact mode).

import {
  FIRST_FONTS,
  ICONS_MAX_MS,
  READY_ATTR,
  READY_MAX_MS,
} from "./types.ts";
import type { Span, UrlbarPlace } from "./types.ts";
import { LAUNCHER_ATTR } from "../hune-launcher/types.ts";

export const PLACED_ATTR = "hune-urlbar-placed";
/** The address is in the sidebar and the sidebar rises beside the bookmarks bar. */
export const RISES_ATTR = "hune-sidebar-rises";

/** Widest the address field gets, in CSS pixels (hune.urlbar.width; RC11, B7). */
export const URLBAR_MAX = 1080;

export const URLBAR_ALIGN_PREF = "hune.urlbar.align";
export const URLBAR_WIDTH_PREF = "hune.urlbar.width";

export type UrlbarAlign = "left" | "center" | "right";

/** Where the field sits over the page: left (default), centre or right. */
export function parseUrlbarAlign(value: unknown): UrlbarAlign {
  return value === "center" || value === "right" ? value : "left";
}

/** The field's widest width in px: a number from 360 to 1200, else 1080. */
export function parseUrlbarWidth(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return URLBAR_MAX;
  return Math.min(1200, Math.max(360, Math.round(value)));
}

/**
 * The host of an address with no "www.", for the sidebar's address field
 * when it is not being edited; "" for pages that have none (about:, file:).
 */
export function domainOf(spec: string): string {
  try {
    const u = new URL(spec);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** What the field says at rest: the host, the start of the path, and "http://" only when the page is not encrypted. */
export type AddressParts = { scheme: string; host: string; path: string };

export function addressParts(spec: string): AddressParts | null {
  const host = domainOf(spec);
  if (!host) return null;
  const u = new URL(spec);
  let path = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
  try {
    path = decodeURI(path);
  } catch {
    // A path that is not valid UTF-8 stays as written.
  }
  const shown = u.port ? `${host}:${u.port}` : host;
  return { scheme: u.protocol === "http:" ? "http://" : "", host: shown, path };
}

export const DOMAIN_ID = "hune-urlbar-domain";

/**
 * Where the address field goes. `card` is the page's horizontal span,
 * `leftEnd` the right edge of the last button before the field and
 * `rightStart` the left edge of the first button after it.
 */
export function placeUrlbar(
  card: Span,
  leftEnd: number,
  rightStart: number,
  max = URLBAR_MAX,
  gap = 8,
  align: UrlbarAlign = "left",
): UrlbarPlace {
  // Never outside the card, whatever the bounds say.
  const min = Math.min(Math.max(card.left, leftEnd + gap), card.right);
  const end = Math.min(card.right, rightStart - gap);
  const room = Math.max(0, end - min);
  // RC12: in a smaller window the field takes 80 % of the room (360 px at
  // least), not all of it; in a large one it stops at `max`.
  const width = Math.min(max, room, Math.max(360, Math.round(room * 0.8)));
  const free = room - width;
  const shift = align === "center" ? free / 2 : align === "right" ? free : 0;
  return { left: Math.round(min + shift), width: Math.round(width) };
}

type Rect = { left: number; right: number; width: number };

/**
 * A box in the bar's reading direction: unchanged left to right; right to
 * left (Arabic), measured from the window's right edge, so "left" is the
 * side the bar starts on and margin-inline-start applies to it.
 */
export function inlineSpan(
  r: { left: number; right: number },
  rtl: boolean,
  windowWidth: number,
): Rect {
  return rtl
    ? {
      left: windowWidth - r.right,
      right: windowWidth - r.left,
      width: r.right - r.left,
    }
    : { left: r.left, right: r.right, width: r.right - r.left };
}

/** A computed length in CSS pixels (0 when unset). */
function px(win: Window, el: Element, prop: string): number {
  return parseFloat(win.getComputedStyle(el)?.getPropertyValue(prop) ?? "") ||
    0;
}

/**
 * No font is on its way. Face by face: the set's own status also says
 * "loading" for a face already in Gecko's cache, with every text drawn (#357).
 */
export function fontsSettled(fonts: Iterable<{ status: string }>): boolean {
  return Array.from(fonts).every((face) => face.status !== "loading");
}

/**
 * Asks this window for the bars' faces. A face is otherwise asked by the first
 * text that needs it: the New tab row's shortcut, in JetBrains Mono, matches
 * once the sidebar is expanded, after the window showed (#357).
 */
export function askFirstFonts(
  fonts: { load(font: string): Promise<unknown> },
): void {
  for (const [family, , weight] of FIRST_FONTS) {
    fonts.load(`${parseInt(weight)} 1em "${family}"`).catch(console.error);
  }
}

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export const LAYOUT_MENU_ID = "hune-layout-menu";

type Target = { closest(selector: string): unknown } | null;

/**
 * The element an event target stands for: a text node, its parent; the
 * document or the window, none (they have no `closest`, #467).
 */
function elementOf(target: Target): Target {
  if (!target || typeof target.closest === "function") return target;
  return (target as { parentElement?: Target }).parentElement ?? null;
}

/**
 * Whether a right-click on `target` opens the layout menu: the bar itself
 * and its empty space do; the address field, buttons and window controls
 * keep their own menus.
 */
export function opensLayoutMenu(from: Target): boolean {
  const target = elementOf(from);
  if (!target) return false;
  if (
    target.closest(
      "#urlbar, toolbarbutton, toolbaritem, .titlebar-buttonbox, input",
    )
  ) return false;
  return !!target.closest("#nav-bar, #TabsToolbar, #titlebar");
}

/** The sidebar button, whose right-click (or menu key) opens the same menu (#104). */
export const SIDEBAR_BUTTON_ID = "sidebar-button";

/** The sidebar button `target` is, or is inside; null for anything else. */
export function sidebarButtonOf<
  T extends { closest(selector: string): unknown },
>(target: T | null): Element | null {
  return (elementOf(target)?.closest(`#${SIDEBAR_BUTTON_ID}`) as
    | Element
    | null) ?? null;
}

type PopupMenu = Element & {
  openPopupAtScreen(x: number, y: number, isContext: boolean): void;
  openPopup(
    anchor: Element,
    position: string,
    x: number,
    y: number,
    isContext: boolean,
  ): void;
};

/**
 * A right-click on the top bar opens the layout menu (built elsewhere, found
 * by its id when the click comes) instead of the Windows system menu, which
 * Alt+Space still opens. Returns the function that stops it.
 */
function layoutMenuOnRightClick(doc: Document): () => void {
  const onContext = (e: Event) => {
    const ev = e as MouseEvent;
    const button = sidebarButtonOf(ev.target as Element | null);
    if (!button && !opensLayoutMenu(ev.target as Element | null)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const menu = doc.getElementById(LAYOUT_MENU_ID) as PopupMenu | null;
    // On the button the menu hangs under it, for the mouse and for the
    // menu key alike; elsewhere it opens at the pointer.
    if (button) menu?.openPopup(button, "after_start", 0, 0, true);
    else menu?.openPopupAtScreen(ev.screenX, ev.screenY, true);
  };
  // A right mouse-up on the draggable titlebar is what Windows turns into
  // its system menu: take it first.
  const onUp = (e: Event) => {
    const ev = e as MouseEvent;
    if (ev.button === 2 && opensLayoutMenu(ev.target as Element | null)) {
      ev.preventDefault();
    }
  };
  doc.addEventListener("contextmenu", onContext, true);
  doc.addEventListener("mouseup", onUp, true);
  return () => {
    doc.removeEventListener("contextmenu", onContext, true);
    doc.removeEventListener("mouseup", onUp, true);
  };
}

type Browser = {
  selectedBrowser?: { currentURI?: { spec: string } };
  addTabsProgressListener(l: object): void;
  removeTabsProgressListener(l: object): void;
};

/**
 * At rest the field shows the domain and the start of the path (no
 * "https://", no query): a label over the text (hidden by topbar.css) while
 * the field is not being edited; the whole address comes back on focus.
 * Returns the function that stops it.
 */
function domainLabel(doc: Document): () => void {
  const win = doc.defaultView as Window & { gBrowser?: Browser };
  const update = () => {
    const box = doc.querySelector("#urlbar .urlbar-input-box");
    if (!box) return;
    let label = doc.getElementById(DOMAIN_ID);
    if (!label) {
      label = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
      label.id = DOMAIN_ID;
      box.append(label);
    }
    const parts = addressParts(
      win.gBrowser?.selectedBrowser?.currentURI?.spec ?? "",
    );
    label.replaceChildren();
    if (parts) {
      const part = (cls: string, text: string) => {
        if (!text) return;
        const span = doc.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "span",
        );
        span.className = cls;
        span.textContent = text;
        label!.append(span);
      };
      part("hune-urlbar-scheme", parts.scheme);
      part("hune-urlbar-host", parts.host);
      part("hune-urlbar-path", parts.path);
    }
    doc.documentElement!.toggleAttribute("hune-urlbar-domain", !!parts);
  };
  const listener = { onLocationChange: update };
  win.gBrowser?.addTabsProgressListener(listener);
  win.addEventListener("TabSelect", update);
  update();
  return () => {
    win.gBrowser?.removeTabsProgressListener(listener);
    win.removeEventListener("TabSelect", update);
    doc.getElementById(DOMAIN_ID)?.remove();
    doc.documentElement!.removeAttribute("hune-urlbar-domain");
  };
}

type RestBar = {
  inputField?: HTMLInputElement;
  value: string;
  setURI?(): void;
  view?: { isResultMenuOpen?(): boolean };
};

/**
 * #410: the label above covers the field's text at rest, so a text typed
 * there and not validated was unseen while Firefox kept the page's shield,
 * icon and tools away. Out of the field, the field takes the page's state
 * again; the typed text stays on the tab (gBrowser.userTypedValue) and
 * comes back with the focus, or with Firefox's own SetURI once focused.
 * Returns the function that stops it.
 */
export function restAddress(doc: Document): () => void {
  const win = doc.defaultView as unknown as Window & {
    gURLBar?: RestBar;
    gBrowser?: { userTypedValue: string | null };
  };
  let writing = false;
  let timer = 0;
  const covered = () =>
    doc.documentElement!.hasAttribute("hune-urlbar-domain") &&
    !doc.documentElement!.hasAttribute(LAUNCHER_ATTR);
  /** Firefox writes the field again from the tab's state. */
  const write = () => {
    writing = true;
    try {
      win.gURLBar?.setURI?.();
    } finally {
      writing = false;
    }
  };
  const rest = () => {
    const bar = win.gURLBar;
    const browser = win.gBrowser;
    const typed = browser?.userTypedValue;
    if (!bar || !browser || typed === null || typed === undefined) return;
    // Still the focused element: another window or a result's menu has the
    // focus for a moment, and the field is still being edited.
    if (!covered() || doc.activeElement === bar.inputField) return;
    if (bar.view?.isResultMenuOpen?.()) return;
    browser.userTypedValue = null;
    try {
      write();
    } finally {
      browser.userTypedValue = typed;
    }
  };
  const later = () => {
    if (writing) return;
    win.clearTimeout(timer);
    timer = win.setTimeout(rest, 0);
  };
  const onBlur = (e: Event) => {
    if (e.target === win.gURLBar?.inputField) later();
  };
  const onFocus = (e: Event) => {
    const bar = win.gURLBar;
    if (e.target !== bar?.inputField || !covered()) return;
    const typed = win.gBrowser?.userTypedValue;
    if (typed !== null && typed !== undefined && bar!.value !== typed) write();
  };
  doc.addEventListener("blur", onBlur, true);
  doc.addEventListener("focus", onFocus, true);
  win.addEventListener("SetURI", later, true);
  return () => {
    win.clearTimeout(timer);
    doc.removeEventListener("blur", onBlur, true);
    doc.removeEventListener("focus", onFocus, true);
    win.removeEventListener("SetURI", later, true);
  };
}

/** Starts placing the field; returns the function that stops it. */
export function alignTopBar(doc: Document): () => void {
  const win = doc.defaultView as Window;
  const root = doc.documentElement as Element & {
    style: CSSStyleDeclaration;
  };
  let frame = 0;
  const stopMenu = layoutMenuOnRightClick(doc);
  const stopDomain = domainLabel(doc);
  const stopRest = restAddress(doc);

  const measure = () => {
    const container = doc.getElementById("urlbar-container") as
      | (Element & { style: CSSStyleDeclaration })
      | null;
    const card = doc.getElementById("tabbrowser-tabbox");
    const toolbox = doc.getElementById("navigator-toolbox");
    if (toolbox) {
      root.style.setProperty(
        "--hune-toolbox-h",
        `${Math.round(toolbox.getBoundingClientRect().height)}px`,
      );
    }
    if (!container || !card || !container.closest("#nav-bar")) {
      // The address field is in the sidebar: the bookmarks bar stays under
      // the top bar and starts where the page card starts. The sidebar
      // rises into the free part of its row, left of the bookmarks, so no
      // empty band sits above the address field (RC6, C2).
      root.removeAttribute(PLACED_ATTR);
      const marks = doc.getElementById("PersonalToolbar");
      // UX page 15: the bookmarks have risen into the top bar's row; no
      // row of their own to rise beside.
      const marksH = marks && visible(marks) && !marks.closest("#nav-bar")
        ? Math.round(marks.getBoundingClientRect().height)
        : 0;
      root.style.setProperty("--hune-bookmarks-h", `${marksH}px`);
      root.toggleAttribute(RISES_ATTR, marksH > 0);
      if (card) {
        // From the side the bar starts on (padding-inline-start).
        const rtl =
          win.getComputedStyle(root)?.getPropertyValue("direction") === "rtl";
        const start = inlineSpan(
          card.getBoundingClientRect(),
          rtl,
          root.getBoundingClientRect().width,
        ).left;
        root.style.setProperty("--hune-url-left", `${Math.round(start)}px`);
        // In the top bar's row the bookmarks start on the page's edge, or
        // just after the navigation when that is further.
        let before = marks?.closest("#nav-bar")
          ? marks.previousElementSibling
          : null;
        while (before && before.getBoundingClientRect().width < 1) {
          before = before.previousElementSibling;
        }
        if (before) {
          const after = inlineSpan(
            before.getBoundingClientRect(),
            rtl,
            root.getBoundingClientRect().width,
          ).right;
          root.style.setProperty(
            "--hune-marks-start",
            `${Math.max(8, Math.round(start - after))}px`,
          );
        }
      }
      return;
    }
    root.removeAttribute(RISES_ATTR);
    const navBar = doc.getElementById("nav-bar") as Element;
    // Every measure below is taken from the side the bar starts on: the
    // window's left edge, or its right edge in a right-to-left language.
    const rtl =
      win.getComputedStyle(navBar)?.getPropertyValue("direction") === "rtl";
    const winWidth = root.getBoundingClientRect().width;
    const span = (el: Element) =>
      inlineSpan(el.getBoundingClientRect(), rtl, winWidth);
    const cardRect = span(card);
    if (cardRect.width === 0) return;
    // #258: the field is measured in the placed layout it is drawn in. Set
    // at the end, the first pass measured the unplaced one (a centred field,
    // Firefox's spacer before it, topbar.css and misc.css), which the
    // attribute then took away: the field drew 200 px too far left, over
    // Reload, until the next pass.
    root.setAttribute(PLACED_ATTR, "true");
    // The last item before the field as the eye sees it: an item the DOM
    // lists first but that is drawn after the field does not count. The
    // field is taken where it starts without its margin: with the margin, a
    // field drawn too far left once made Reload look drawn after it, and the
    // field stayed over Reload (#258).
    const start = span(container).left -
      px(win, container, "margin-inline-start");
    let before: Element | null = container.previousElementSibling;
    while (
      before && (!visible(before) || before.localName === "toolbarspring" ||
        span(before).left >= start)
    ) {
      before = before.previousElementSibling;
    }
    const bar = span(navBar);
    const leftEnd = before ? span(before).right : bar.left;
    // The buttons after the field are pushed right by a spring, so where
    // they are now depends on the field: add up their widths instead.
    let used = px(win, navBar, "padding-inline-end");
    // Everything in the bar that comes after the field, at any depth that
    // is a direct child of its row (the customisation target or the bar).
    const follows = (el: Element) =>
      !el.contains(container) &&
      (container.compareDocumentPosition(el) &
          Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const after = [
      ...Array.from(container.parentElement?.children ?? []),
      ...Array.from(navBar.children),
    ].filter(follows);
    for (const el of after) {
      if (!visible(el) || el.localName === "toolbarspring") continue;
      // With the sidebar on the right its button comes after the field and
      // is pushed to the end of the row by an auto margin (topbar.css): the
      // margin is the free space, not part of what the button takes.
      const pushed = el.id === "sidebar-button";
      used += el.getBoundingClientRect().width +
        (pushed ? 0 : px(win, el, "margin-inline-start")) +
        px(win, el, "margin-inline-end");
    }
    const rightStart = bar.right - used;
    const { left, width } = placeUrlbar(
      { left: cardRect.left, right: cardRect.right },
      leftEnd,
      rightStart,
      parseUrlbarWidth(
        Services.prefs.getIntPref(URLBAR_WIDTH_PREF, URLBAR_MAX),
      ),
      8,
      parseUrlbarAlign(Services.prefs.getStringPref(URLBAR_ALIGN_PREF, "left")),
    );
    container.style.setProperty("margin-inline-start", `${left - start}px`);
    container.style.setProperty("width", `${width}px`);
    // Items before the field can change width once the margin is set (a
    // flexible spacer): measure again and correct the difference.
    const drift = span(container).left - left;
    if (Math.abs(drift) >= 1) {
      container.style.setProperty(
        "margin-inline-start",
        `${left - start - drift}px`,
      );
    }
    // RC10 (C3): the bookmarks bar starts at the page card's start, as in
    // Zen, in every layout (full sidebar, icons only, sidebar hidden), and
    // may use the card's whole width: never over the sidebar, never pushed
    // right by the buttons before the field.
    root.style.setProperty("--hune-url-left", `${Math.round(cardRect.left)}px`);
    root.style.setProperty(
      "--hune-url-width",
      `${Math.round(cardRect.right - cardRect.left)}px`,
    );
    // The bookmarks bar's height, for the tab list to rise beside it.
    const bookmarks = doc.getElementById("PersonalToolbar");
    const bmHeight = bookmarks && visible(bookmarks)
      ? bookmarks.getBoundingClientRect().height
      : 0;
    root.style.setProperty("--hune-bookmarks-h", `${Math.round(bmHeight)}px`);
  };

  // #260: the window is shown (hune-ready, early.ts) once a pass leaves the
  // field, the bookmarks bar and the sidebar where the pass before left
  // them, and the bar has its bookmarks: nothing moves after the first
  // visible frame. A window that never settles shows after READY_MAX_MS.
  let ready = false;
  let lastKey = "";
  let hasMarks: boolean | null = null;
  const markReady = () => {
    if (ready) return;
    ready = true;
    root.setAttribute(READY_ATTR, "");
  };
  const readyTimer = win.setTimeout(markReady, READY_MAX_MS);
  const places = (win as Window & {
    PlacesUtils?: {
      bookmarks: {
        toolbarGuid: string;
        fetch(
          q: object,
          cb: () => void,
        ): Promise<unknown>;
      };
    };
  }).PlacesUtils;
  if (places) {
    let found = false;
    places.bookmarks.fetch(
      { parentGuid: places.bookmarks.toolbarGuid },
      () => {
        found = true;
      },
    ).then(() => (hasMarks = found), () => (hasMarks = false));
  } else hasMarks = false;
  // Firefox fills the bookmarks bar in its idle start tasks, long after its
  // first paint, and a window with that bar on waits for it (marksSettled):
  // filled now (#357). Calling it again does nothing.
  if (
    doc.getElementById("PersonalToolbar")?.getAttribute("collapsed") !== "true"
  ) {
    (win as Window & { PlacesUIUtils?: { unblockToolbars?(): void } })
      .PlacesUIUtils?.unblockToolbars?.();
  }
  // Filled this early, the bar can come before the tabs' icons. An icon can be
  // long (an extension's page before its extension has started): only for a
  // moment.
  const iconsUntil = Date.now() + ICONS_MAX_MS;
  const marksSettled = () => {
    const bar = doc.getElementById("PersonalToolbar");
    if (!bar || !visible(bar) || hasMarks === false) return hasMarks !== null;
    return hasMarks === true &&
      doc.getElementById("personal-toolbar-empty")?.hasAttribute("hidden") ===
        true &&
      (Date.now() > iconsUntil ||
        Array.from(doc.querySelectorAll(".tab-icon-image"))
          .every((icon) =>
            (icon as { complete?: boolean }).complete !== false
          ));
  };
  const place = () => {
    frame = 0;
    measure();
    if (ready) return;
    const container = doc.getElementById("urlbar-container") as
      | (Element & { style: CSSStyleDeclaration })
      | null;
    const key = [
      container?.style.getPropertyValue("margin-inline-start"),
      container?.style.getPropertyValue("width"),
      root.style.getPropertyValue("--hune-bookmarks-h"),
      root.style.getPropertyValue("--hune-sb-w"),
      root.hasAttribute(PLACED_ATTR),
    ].join("|");
    // The first window's fonts are fetched early (early.ts); the next window
    // can still wait a few frames for its own (#357).
    const fonts = doc.fonts as unknown as
      & Iterable<{ status: string }>
      & Parameters<typeof askFirstFonts>[0];
    askFirstFonts(fonts);
    if (key === lastKey && marksSettled() && fontsSettled(fonts)) markReady();
    else {
      lastKey = key;
      schedule();
    }
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(place);
  };

  const observer = new win.ResizeObserver(schedule);
  for (
    const id of [
      "tabbrowser-tabbox",
      "nav-bar",
      "navigator-toolbox",
      "sidebar-main",
      "PersonalToolbar",
    ]
  ) {
    const el = doc.getElementById(id) ?? doc.querySelector(id);
    if (el) observer.observe(el);
  }
  // The buttons beside the field come and go (Back shows once there is
  // somewhere to go back to): watch each one, and the rows for new ones.
  const rows = ["nav-bar", "nav-bar-customization-target"]
    .map((id) => doc.getElementById(id))
    .filter((el): el is HTMLElement => !!el);
  const watchItems = () => {
    for (const row of rows) {
      for (const item of row.children) observer.observe(item);
    }
    schedule();
  };
  const added = new win.MutationObserver(watchItems);
  for (const row of rows) added.observe(row, { childList: true });
  watchItems();
  const prefObserver = { observe: schedule };
  for (const p of [URLBAR_ALIGN_PREF, URLBAR_WIDTH_PREF]) {
    Services.prefs.addObserver(p, prefObserver);
  }
  // The sidebar changing sides moves the page card and the sidebar button
  // without resizing anything the observer watches: place again.
  const sideObserver = new win.MutationObserver(schedule);
  sideObserver.observe(root, {
    attributes: true,
    attributeFilter: ["sidebar-positionend"],
  });
  const events = ["resize", "aftercustomization", "sizemodechange"];
  for (const e of events) win.addEventListener(e, schedule);
  schedule();

  return () => {
    stopMenu();
    stopDomain();
    stopRest();
    for (const p of [URLBAR_ALIGN_PREF, URLBAR_WIDTH_PREF]) {
      Services.prefs.removeObserver(p, prefObserver);
    }
    observer.disconnect();
    added.disconnect();
    sideObserver.disconnect();
    for (const e of events) win.removeEventListener(e, schedule);
    if (frame) win.cancelAnimationFrame(frame);
    win.clearTimeout(readyTimer);
    const container = doc.getElementById("urlbar-container") as
      | (Element & { style: CSSStyleDeclaration })
      | null;
    container?.style.removeProperty("margin-inline-start");
    container?.style.removeProperty("width");
    root.removeAttribute(PLACED_ATTR);
    root.removeAttribute(RISES_ATTR);
  };
}
