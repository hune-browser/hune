// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for #184.
//   tab-close-linger  a closed tab leaves the list on the next frame, and the
//                     row under it takes its place in that frame: by its x,
//                     by the keyboard with the tab in front, in a folder,
//                     in the full list and icons only. Motion is on (as in
//                     every check): Firefox's 160 ms fold is the case tested.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { type Finding, finding, quit, sleep, start } from "./qa-core.ts";

const CHECK = "tab-close-linger";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
};

/** Closes one tab, then reads the list at each frame until the row is gone. */
const CLOSE = `
  const [how, icons] = arguments;
  return (async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    document.getElementById(icons ? "hune-layout-compact-icons" : "hune-layout-compact-off")?.doCommand();
    await wait(1500);
    const tabs = [];
    for (let i = 0; i < 5; i++) {
      tabs.push(gBrowser.addTrustedTab("data:text/html,<title>row " + i + "</title>row"));
    }
    const [other, before, tab, next] = tabs;
    if (how === "folder") gBrowser.addTabGroup([before, tab, next], { label: "QA folder" });
    gBrowser.selectedTab = how === "x" ? other : tab;
    await wait(1500);
    const height = tab.getBoundingClientRect().height;
    const top = next.getBoundingClientRect().top;
    // The x as a script clicks it: no pointer entered it, so no guard (#138).
    if (how === "x") {
      tab.querySelector(".tab-close-button").dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    } else {
      BrowserCommands.closeTabOrWindow({});
    }
    const closing = tab.closing;
    const start = performance.now();
    const frames = [];
    while (frames.length < 600 && performance.now() - start < 3000) {
      await frame();
      const left = tab.isConnected ? tab.getBoundingClientRect().height : 0;
      frames.push({
        ms: Math.round(performance.now() - start),
        height: Math.round(left),
        moved: Math.round(top - next.getBoundingClientRect().top),
      });
      if (!tab.isConnected) break;
    }
    const removed = !tab.isConnected;
    for (const t of tabs) if (t.isConnected) gBrowser.removeTab(t, { animate: false });
    return {
      expanded: document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
      reduced: window.gReduceMotion, closing, removed, height: Math.round(height),
      lingered: frames.filter((f) => f.height > 0).length,
      goneMs: frames.find((f) => f.height === 0)?.ms ?? null,
      first: frames[0],
    };
  })();`;

interface Closed {
  expanded: boolean;
  reduced: boolean;
  closing: boolean;
  removed: boolean;
  height: number;
  lingered: number;
  goneMs: number | null;
  first: { ms: number; height: number; moved: number };
}

export async function checkTabCloseLinger(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET });
  const m = s.m;
  try {
    await m.setContext("chrome");
    await sleep(3000);
    for (const icons of [false, true]) {
      for (const how of ["x", "front", "folder"]) {
        const at = `${icons ? "icons only" : "full list"}, ${how}`;
        const r = await m.executeScript(CLOSE, [how, icons]) as Closed;
        d[at] = r;
        const bad = (what: string) =>
          f.push(
            finding(
              CHECK,
              `${at}: ${what}`,
              JSON.stringify(r),
              "visible bug",
              "hune/chrome/theme/sidebar.css",
            ),
          );
        if (r.expanded === icons) bad("not the layout asked for");
        if (r.reduced) bad("motion is reduced: the case is not tested");
        if (!r.closing || !r.height) bad("the tab did not close");
        if (!r.removed) bad("the closed tab is still in the list after 3 s");
        if (r.lingered) {
          bad(`the closed row stays for ${r.lingered} frames (${r.goneMs} ms)`);
        }
        if (Math.abs(r.first.moved - r.height) > 1) {
          bad(
            `the row under it moved ${r.first.moved} px on the first frame, not ${r.height}`,
          );
        }
      }
    }
  } finally {
    await quit(s);
  }
}
