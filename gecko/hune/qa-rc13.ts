// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the sidebar, compact mode, folders and tabs after
// Thomas's hand test of RC12 (docs/prd-rc13.md, B).
//   labels-after-toggle  every way of switching the layout (the sidebar
//                      button, Ctrl+B, the layout menu), from the full
//                      sidebar, icons only and compact mode: within 500 ms
//                      the tab words, the "New tab" words and the favicons
//                      are drawn (opacity 1) and no motion attribute is left
//                      on the window (B1).

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const THEME = "browser-features/chrome/common/hune-theme";

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

async function withHune(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  fn: (m: M) => Promise<void>,
): Promise<void> {
  const s = await start(bin, { prefs: { ...QUIET, ...prefs } });
  try {
    await s.m.setContext("chrome");
    await sleep(3000);
    await fn(s.m);
  } finally {
    await quit(s);
  }
}

export async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc13-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

// ------------------------------------------------------------ B1 labels

/** One way of switching the layout. */
export type Toggle =
  | "button"
  | "ctrl-b"
  | "menu-off"
  | "menu-icons"
  | "menu-sidebar"
  | "menu-all";

/**
 * Switches the layout the way the user does, then samples every frame for
 * 500 ms: when the sidebar's words and icons are all drawn, and what the
 * window holds at the end. In compact mode the sidebar is measured as it
 * peeks (the pointer at the window's edge).
 */
const TOGGLE = `
  const [how] = arguments;
  const root = document.documentElement;
  const tabs = document.getElementById("tabbrowser-tabs");
  const box = document.getElementById("sidebar-container");
  const key = () => {
    window.focus();
    gBrowser.selectedBrowser.focus();
    const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
    if (!tip.beginInputTransactionForTests(window)) return;
    const ctrl = new KeyboardEvent("", { key: "Control", code: "ControlLeft", keyCode: KeyboardEvent.DOM_VK_CONTROL });
    const b = new KeyboardEvent("", { key: "b", code: "KeyB", keyCode: KeyboardEvent.DOM_VK_B });
    tip.keydown(ctrl); tip.keydown(b); tip.keyup(b); tip.keyup(ctrl);
  };
  if (how === "button") document.getElementById("sidebar-button").doCommand();
  else if (how === "ctrl-b") key();
  else {
    const item = document.getElementById("hune-layout-compact-" + how.slice(5));
    item.dispatchEvent(new Event("command", { bubbles: true }));
  }
  // The opacity the eye gets: the element's and its ancestors' up to the
  // sidebar's card.
  const seen = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return 0;
    let o = 1;
    for (let e = el; e; e = e.parentElement) {
      o *= Number(getComputedStyle(e).opacity);
      if (e === box) break;
    }
    return Math.round(o * 100) / 100;
  };
  const state = () => {
    const compact = root.getAttribute("hune-compact") === "true" && root.getAttribute("hune-compact-mode") !== "top";
    if (compact && !root.hasAttribute("hune-sidebar-peek")) root.setAttribute("hune-sidebar-peek", "");
    const expanded = tabs.hasAttribute("expanded");
    const tab = gBrowser.selectedTab;
    return {
      expanded, compact,
      width: Math.round(box.getBoundingClientRect().width),
      iconsMotion: root.getAttribute("hune-icons-motion"),
      layoutMotion: root.getAttribute("hune-layout-motion"),
      label: expanded ? seen(tab.querySelector(".tab-label-container")) : null,
      newtab: expanded ? seen(document.querySelector("#vertical-tabs-newtab-button > .toolbarbutton-text")) : null,
      icon: seen(tab.querySelector(".tab-icon-stack")),
      plus: seen(document.querySelector("#vertical-tabs-newtab-button > .toolbarbutton-icon")),
    };
  };
  const good = (s) => !s.iconsMotion && !s.layoutMotion && s.icon >= 0.99 && s.plus >= 0.99 &&
    (!s.expanded || (s.label >= 0.99 && s.newtab >= 0.99));
  return new Promise((ok) => {
    const t0 = performance.now();
    let at = null;
    const step = () => {
      const s = state();
      const t = Math.round(performance.now() - t0);
      if (good(s)) { if (at === null) at = t; } else at = null;
      if (t < 500) requestAnimationFrame(step);
      else ok({ at, end: s });
    };
    requestAnimationFrame(step);
  });`;

interface Seen {
  expanded: boolean;
  compact: boolean;
  width: number;
  iconsMotion: string | null;
  layoutMotion: string | null;
  label: number | null;
  newtab: number | null;
  icon: number | null;
  plus: number | null;
}

/** The walk: each step from where the one before left the window. */
export const LABEL_WALK: Toggle[] = [
  "button", // full -> icons only
  "button", // icons only -> full
  "ctrl-b", // -> sidebar hidden
  "ctrl-b", // -> top bar hidden too
  "ctrl-b", // -> shown
  "menu-icons",
  "menu-sidebar",
  "menu-off",
  "menu-all",
  "menu-off",
  "button", // -> icons only
  "ctrl-b", // icons only, sidebar hidden
  "ctrl-b",
  "ctrl-b",
  "button", // -> full
  "menu-sidebar",
  "button", // the button with compact on (if the button is there)
  "menu-off",
];

/** B1: words and favicons drawn within 500 ms of every layout switch. */
export async function checkLabelsAfterToggle(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  await withHune(bin, {}, async (m) => {
    // A few tabs, so the list has words to show.
    await run(
      m,
      `for (let i = 0; i < 3; i++) gBrowser.addTab("about:robots", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
    );
    await sleep(1000);
    const steps: unknown[] = [];
    for (const [i, how] of LABEL_WALK.entries()) {
      // The pointer leaves: the peek of the step before goes.
      await run(
        m,
        `document.documentElement.removeAttribute("hune-sidebar-peek");`,
      );
      await sleep(150);
      if (how === "button") {
        const shown = await run<boolean>(
          m,
          `const b = document.getElementById("sidebar-button"); return !!b && b.getBoundingClientRect().width > 0;`,
        );
        if (!shown) {
          steps.push({ step: i, how, skipped: "no sidebar button here" });
          continue;
        }
      }
      const r = await run<{ at: number | null; end: Seen }>(m, TOGGLE, [how]);
      steps.push({ step: i, how, ...r });
      if (r.at === null) {
        await shot(m, `labels-${i}-${how}`);
        f.push(
          finding(
            "labels-after-toggle",
            `step ${i} (${how}): the sidebar's words or icons are not drawn 500 ms after the switch`,
            JSON.stringify(r.end),
            "visible bug",
            `${THEME}/icons-motion.ts`,
          ),
        );
      }
      await sleep(700);
    }
    d.steps = steps;
    await shot(m, "labels-end");
  });
}
