/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// QA only (hune/qa-startframes.ts, check startup-frames): with the pref
// hune.qa.startupFrames set, a browser window records the layout facts of
// every animation frame from its DOMContentLoaded on, so a start-up flash
// can be measured. Off (the default), nothing runs.

export const STARTUP_FRAMES_PREF = "hune.qa.startupFrames";

/** How long a window records, from its DOMContentLoaded. */
const RECORD_MS = 9000;

/** What the recorder reads, so it type-checks without the DOM library. */
interface Node {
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
interface FrameWindow {
  document: {
    documentElement: Root;
    fonts: { status: string };
    getElementById(id: string): Node | null;
    querySelector(selector: string): Node | null;
    querySelectorAll(selector: string): ArrayLike<{ complete?: boolean }>;
  };
  performance: { now(): number };
  requestAnimationFrame(fn: () => void): number;
  getComputedStyle(el: Node): { getPropertyValue(name: string): string };
  huneStartupFrames?: Record<string, unknown>[];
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

const ATTRS = /^(hune-|sidebar-|chromehidden|sizemode|inFullscreen)/;

export function recordStartupFrames(win: FrameWindow): void {
  const doc = win.document;
  const root = doc.documentElement;
  const frames: Record<string, unknown>[] = [];
  win.huneStartupFrames = frames;
  const t0 = win.performance.now();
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
      `font ${doc.fonts.status}`,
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
  const tick = () => {
    const t = Math.round(win.performance.now() - t0);
    const toolbox = doc.getElementById("navigator-toolbox");
    const sidebar = doc.getElementById("sidebar-container");
    const tabs = doc.getElementById("tabbrowser-tabs");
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
