/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Ctrl+Shift+Tab with the Ctrl+Tab switcher closed (#424). Firefox answers it
// with its "all tabs" menu, whose button Hune does not have: nothing happened.
// It opens the switcher on the other end of the list instead. With the
// previews off the switcher is off too, and the tab strip cycles by itself.

export interface CtrlTab {
  previews: { hidden: boolean }[];
  showAllButton: unknown;
  selected?: { _tab?: unknown };
  _selectedIndex: number;
  open(): void;
  showAllTabs(entrypoint?: string): void;
}

type Win = {
  ctrlTab?: CtrlTab;
  gTabsPanel?: { canOpen: boolean };
  gBrowser: {
    visibleTabs: unknown[];
    selectedTab: unknown;
    warmupTab(tab: unknown): void;
  };
  document: {
    addEventListener(t: string, l: unknown, o: unknown): void;
  };
};

/** Patches the switcher of `win`; returns the function that undoes it. */
export function installShiftTab(win: Win): () => void {
  const switcher = win.ctrlTab;
  if (!switcher) return () => {};
  const original = switcher.showAllTabs;
  switcher.showAllTabs = function (this: CtrlTab, entrypoint?: string) {
    if (entrypoint !== "shift-tab" || win.gTabsPanel?.canOpen) {
      return original.call(this, entrypoint);
    }
    // What Firefox does for Ctrl+Tab: releasing Ctrl picks the tab.
    win.document.addEventListener("keyup", this, { mozSystemGroup: true });
    const tabs = win.gBrowser.visibleTabs;
    if (tabs.length === 2) {
      win.gBrowser.selectedTab = tabs.find((t) =>
        t !== win.gBrowser.selectedTab
      );
      return;
    }
    if (tabs.length < 2) return;
    this.open();
    // Not through advanceFocus: it shows the panel at once, and a quick
    // press and release must switch with no panel, as Ctrl+Tab does.
    this._selectedIndex = this.previews.findLastIndex((p) =>
      !p.hidden && p !== this.showAllButton
    );
    win.gBrowser.warmupTab(this.selected?._tab);
  };
  return () => {
    switcher.showAllTabs = original;
  };
}
