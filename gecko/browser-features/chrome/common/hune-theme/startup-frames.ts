/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// QA only (hune/qa-startframes.ts, check startup-frames): with the pref
// hune.qa.startupFrames set, a browser window records the layout facts of
// every animation frame from its DOMContentLoaded on, so a start-up flash
// can be measured. Off (the default), nothing runs.

import { FIRST_FONTS } from "./types.ts";

export const STARTUP_FRAMES_PREF = "hune.qa.startupFrames";
/** The QA's slow computer: the window is stuck this long, in ms, at its second frame. */
const STARTUP_STALL_ENV = "HUNE_QA_STARTUP_STALL";

/** How long a window records, from its DOMContentLoaded. */
const RECORD_MS = 9000;

/** What the recorder reads, so it type-checks without the DOM library. */
interface Node {
  id: string;
  className: unknown;
  localName: string;
  ownerDocument: { documentURI: string };
  /** An image's. */
  complete?: boolean;
  checkVisibility(options: object): boolean;
  getBoundingClientRect(): {
    left: number;
    right: number;
    width: number;
    height: number;
  };
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
}
interface Root extends Node {
  attributes: ArrayLike<{ name: string; value: string }>;
  style: { getPropertyValue(name: string): string };
}
interface FrameWindow extends Listenable {
  document: {
    documentElement: Root;
    fonts: Iterable<{ family: string; weight: string; status: string }>;
    getElementById(id: string): Node | null;
    querySelector(selector: string): Node | null;
    querySelectorAll(selector: string): ArrayLike<Node>;
  };
  performance: { now(): number };
  requestAnimationFrame(fn: () => void): number;
  setTimeout(fn: () => void, ms: number): void;
  Services: {
    env: { get(name: string): string };
    obs: {
      addObserver(observer: object, topic: string): void;
      removeObserver(observer: object, topic: string): void;
    };
  };
  getComputedStyle(el: Node): { getPropertyValue(name: string): string };
  huneStartupFrames?: Record<string, unknown>[];
  huneStartupTransitions?: Record<string, unknown>[];
  huneStartupPages?: Record<string, unknown>[];
}
/** A page of this process, as the observer hands it over. */
interface PageDocument extends Listenable {
  documentURI?: string;
  documentElement: { getAttribute(name: string): string | null };
  querySelector(selector: string): Node | null;
  defaultView: Pick<
    FrameWindow,
    "requestAnimationFrame" | "getComputedStyle"
  >;
}
interface Listenable {
  addEventListener(
    type: string,
    fn: (e: TransitionLike) => void,
    capture: boolean,
  ): void;
}
interface TransitionLike {
  type: string;
  composedTarget: Node;
  propertyName: string;
  pseudoElement: string;
}

const BOXES = [
  "customizableui-special-spring1",
  "vertical-spacer",
  "back-button",
  "forward-button",
  "stop-reload-button",
  "urlbar-container",
  "sidebar-button",
];

/** The items of the top bar, and what sits beside the page (#372). */
const PARTS =
  "#nav-bar > *, #nav-bar-customization-target > *, #browser > *:not(splitter)";

const nameOf = (el: Node) =>
  el.id || `${el.localName}.${String(el.className).split(" ")[0]}`;

const ATTRS = /^(hune-|sidebar-|chromehidden|sizemode|inFullscreen)/;

export function recordStartupFrames(win: FrameWindow): void {
  const doc = win.document;
  const root = doc.documentElement;
  const frames: Record<string, unknown>[] = [];
  win.huneStartupFrames = frames;
  const t0 = win.performance.now();
  // Every colour or size that eases, in the window and in the pages of this
  // process (the new tab page): only listened to, nothing is measured.
  const eased: Record<string, unknown>[] = [];
  win.huneStartupTransitions = eased;
  const ids = new WeakMap<Node, number>();
  let elements = 0;
  const idOf = (el: Node) => {
    if (!ids.has(el)) ids.set(el, ++elements);
    return String(ids.get(el));
  };
  const note = (e: TransitionLike) => {
    const t = Math.round(win.performance.now() - t0);
    if (t > RECORD_MS) return;
    eased.push({
      t,
      type: e.type,
      page: e.composedTarget.ownerDocument.documentURI,
      what: nameOf(e.composedTarget) + e.pseudoElement,
      el: idOf(e.composedTarget),
      property: e.propertyName,
    });
  };
  const listen = (target: Listenable) => {
    for (const type of ["transitionrun", "transitionend", "transitioncancel"]) {
      target.addEventListener(type, note, true);
    }
  };
  listen(win);
  // The theme and a round button's colour, in the frames a new tab page
  // paints, each time they change: with nothing easing as it opens, a page
  // styled for the day first would turn without a transition.
  const looks: Record<string, unknown>[] = [];
  win.huneStartupPages = looks;
  let watched = 0;
  const watch = (page: PageDocument) => {
    const view = page.defaultView;
    const doc = ++watched;
    let last = "";
    const look = () => {
      const t = Math.round(win.performance.now() - t0);
      const tune = page.querySelector(".tune");
      const styled = tune &&
        view.getComputedStyle(page.documentElement as Node)
          .getPropertyValue("--glass");
      if (styled) {
        const theme = page.documentElement.getAttribute("hune-theme");
        const colour = view.getComputedStyle(tune)
          .getPropertyValue("background-color");
        if (`${theme} ${colour}` !== last) {
          looks.push({ doc, t, theme, colour });
          last = `${theme} ${colour}`;
        }
      }
      if (t < RECORD_MS) view.requestAnimationFrame(look);
    };
    view.requestAnimationFrame(look);
  };
  // Gecko sends these events only in a document that listens itself.
  const pages = {
    observe(subject: unknown) {
      const page = subject as PageDocument;
      if (!page.documentURI?.startsWith("about:")) return;
      listen(page);
      watch(page);
    },
  };
  win.Services.obs.addObserver(pages, "document-element-inserted");
  win.setTimeout(
    () => win.Services.obs.removeObserver(pages, "document-element-inserted"),
    RECORD_MS,
  );
  const box = (el: Node | null) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.right), Math.round(b.height)];
  };
  // What the bars draw besides their boxes: the font, the address field's
  // placeholder, the tabs' icons and the selected tab's close button (#357).
  const content = () => {
    const close = doc.querySelector(
      ".tabbrowser-tab[selected] .tab-close-button",
    );
    return [
      // Face by face: the set's own status turns to "loading" for a face that
      // is already in Gecko's cache, with nothing missing on screen. A face
      // of the bars no one asked for yet counts too: its first text asks it.
      `font ${
        Array.from(doc.fonts).filter((f) =>
          f.status === "loading" ||
          (f.status !== "loaded" &&
            FIRST_FONTS.some(([family, , weight]) =>
              f.family === family && f.weight === weight
            ))
        ).map((f) => `${f.family} ${f.status}`).join(" ") || "loaded"
      }`,
      `placeholder "${
        doc.getElementById("urlbar-input")?.getAttribute("placeholder") ?? ""
      }"`,
      `icons ${
        Array.from(doc.querySelectorAll(".tab-icon-image"))
            .some((icon) => icon.complete === false)
          ? "loading"
          : "loaded"
      }`,
      `close ${
        close
          ? win.getComputedStyle(close).getPropertyValue("visibility")
          : "none"
      }`,
    ].join(", ");
  };
  const stall = Number(win.Services.env.get(STARTUP_STALL_ENV));
  const tick = () => {
    if (stall && frames.length === 1) {
      const until = win.performance.now() + stall;
      while (win.performance.now() < until);
    }
    const t = Math.round(win.performance.now() - t0);
    const toolbox = doc.getElementById("navigator-toolbox");
    const sidebar = doc.getElementById("sidebar-container");
    const tabs = doc.getElementById("tabbrowser-tabs");
    const page = doc.querySelector(".browserContainer");
    const boxes: Record<string, unknown> = {};
    for (const id of BOXES) boxes[id] = box(doc.getElementById(id));
    frames.push({
      t,
      opacity: toolbox
        ? Number(win.getComputedStyle(toolbox).getPropertyValue("opacity"))
        : null,
      sidebarOpacity: sidebar
        ? Number(win.getComputedStyle(sidebar).getPropertyValue("opacity"))
        : null,
      bookmarks: box(doc.getElementById("PersonalToolbar"))?.[2] ?? null,
      sidebar: sidebar
        ? Math.round(sidebar.getBoundingClientRect().width)
        : null,
      sbw: root.style.getPropertyValue("--hune-sb-w"),
      urlLeft: root.style.getPropertyValue("--hune-url-left"),
      expanded: tabs ? tabs.hasAttribute("expanded") : null,
      orient: tabs?.getAttribute("orient") ?? null,
      content: content(),
      // What fills the window: the frame, and the page area over it (#372).
      frameColour: win.getComputedStyle(root)
        .getPropertyValue("background-color"),
      pageColour: page &&
        win.getComputedStyle(page).getPropertyValue("background-color"),
      parts: Array.from(doc.querySelectorAll(PARTS)).filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.height > 0 &&
          !/spring|spacer/.test(el.localName) &&
          el.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          });
      }).map(nameOf),
      boxes,
      attrs: Array.from(root.attributes)
        .filter((a) => ATTRS.test(a.name))
        .map((a) => a.value ? `${a.name}=${a.value}` : a.name)
        .join(" "),
    });
    if (t < RECORD_MS) win.requestAnimationFrame(tick);
  };
  win.requestAnimationFrame(tick);
}
