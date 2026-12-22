/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// A tab closed while a transition of its parts runs (its background fading
// after a switch, its close button, sidebar.css) stayed alive after it left
// the window: about 1.7 KB of the browser window per closed tab, 12 MB an
// hour in the uptime bench (#203, docs/perf/uptime.md). As the tab closes,
// its parts lose their transitions and what runs is dropped, so nothing is
// left to hold it. The tab is already going: nothing visible changes, and
// the tab's own animations (Firefox's closing motion) are kept.

interface AnimationLike {
  effect?: { target?: unknown } | null;
  cancel(): void;
}

interface ClosingTab {
  querySelectorAll(selector: string): ArrayLike<unknown>;
  getBoundingClientRect(): unknown;
  getAnimations?(options: { subtree: boolean }): AnimationLike[];
}

/** Takes the transitions off a closing tab's parts and drops what runs. */
export function releaseClosingTab(tab: ClosingTab): void {
  for (const el of Array.from(tab.querySelectorAll("*"))) {
    (el as { style?: CSSStyleDeclaration }).style?.setProperty(
      "transition",
      "none",
      "important",
    );
  }
  // One style flush, so the new value applies before the tab is removed.
  tab.getBoundingClientRect();
  for (const animation of tab.getAnimations?.({ subtree: true }) ?? []) {
    if (animation.effect?.target !== tab) animation.cancel();
  }
}

/** Releases every tab that closes in this strip. Returns the cleanup. */
export function releaseClosingTabs(strip: EventTarget): () => void {
  const onClose = (e: Event) => {
    try {
      releaseClosingTab(e.target as unknown as ClosingTab);
    } catch (err) {
      console.error("[HuneTheme] closing tab", err);
    }
  };
  strip.addEventListener("TabClose", onClose);
  return () => strip.removeEventListener("TabClose", onClose);
}
