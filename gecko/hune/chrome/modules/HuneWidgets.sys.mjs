// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services); the logic is tested by hune/bugs105_test.ts
//
// Toolbar buttons with a panel. CustomizableUI keeps one description of a
// button for every window, as long as the browser runs: written in the first
// window, with its functions, it kept that window in memory once closed, and
// the other windows called into it (#425). It is written here, and calls the
// functions of the window the button is in.

/** Per button, the functions of each window: they go with the window. */
const windows = new Map();

export const HuneWidgets = {
  /** `functions`: onCreated(node) and onViewShowing(event) of `win`. */
  bind(win, id, functions) {
    if (!windows.has(id)) windows.set(id, new WeakMap());
    windows.get(id).set(win, functions);
    // A window opened with the button in its bar had it built before these
    // functions were there: onCreated was missed.
    const node = win.document.getElementById(id);
    if (node) functions.onCreated(node);
  },

  createView(id, viewId, defaultArea) {
    const { CustomizableUI } = ChromeUtils.importESModule(
      "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
    );
    const own = (node) => windows.get(id)?.get(node.documentGlobal);
    CustomizableUI.createWidget({
      id,
      type: "view",
      viewId,
      removable: true,
      onCreated: (node) => own(node)?.onCreated(node),
      onViewShowing: (event) => own(event.target)?.onViewShowing(event),
      defaultArea,
    });
  },
};
