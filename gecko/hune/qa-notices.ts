// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `notices` (#154).
//
// The notices of a tab (pop-up blocked, DRM...) are Firefox's
// <notification-message> boxes. With two of them on a page, in day and
// night: each is a 16 px card in the panel colour, 12 px under the top of
// the page card and inside it, the two 8 px apart, and the page card does
// not move (it did: the bar pushed the sidebar and the page down). Shots.
// See notices_test.ts for the CSS side.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { type Finding, finding, OUT, quit, sleep, start } from "./qa-core.ts";

const WHERE = "hune/chrome/theme/notices.css";

const ADD = `
  const nb = gBrowser.getNotificationBox();
  nb.appendNotification("popup-blocked", {
    label: "Hune prevented this site from opening a pop-up window.",
    priority: nb.PRIORITY_INFO_LOW,
  }, [{ label: "Options", callback: () => true }]);
  nb.appendNotification("drmContentDisabled", {
    label: "Some audio or video on this page uses DRM software.",
    priority: nb.PRIORITY_INFO_HIGH,
  }, [{ label: "Enable DRM", callback: () => true }]);
  return true;
`;

const PAGE_RECT = `
  const r = document.getElementById("tabbrowser-tabbox").getBoundingClientRect();
  return [r.x, r.y, r.width, r.height].map(Math.round);
`;

const MEASURE = `
  const cards = [...gBrowser.getNotificationBox().stack.querySelectorAll("notification-message")];
  const probe = document.createElement("div");
  probe.style.background = "var(--hune-panel)";
  document.documentElement.append(probe);
  const panel = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return {
    panel,
    // null when the runtime has no such toolbar: the id is Firefox's
    // (browser.xhtml), not Hune's.
    toolbar: document.getElementById("notifications-toolbar")?.getBoundingClientRect().height ?? null,
    cards: cards.map((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return {
        x: r.x, y: r.y, w: r.width, h: r.height,
        radius: cs.borderTopLeftRadius,
        background: cs.backgroundColor,
        shadow: cs.boxShadow,
      };
    }),
  };
`;

interface Card {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: string;
  background: string;
  shadow: string;
}

export function noticeCardFaults(
  m: { panel: string; toolbar?: number | null; cards: Card[] },
  page: number[],
): string[] {
  const faults: string[] = [];
  if (m.toolbar === null) {
    faults.push(
      "no #notifications-toolbar in the window: notices.css styles nothing",
    );
  } else if (m.toolbar !== undefined && m.toolbar !== 0) {
    faults.push(`the notification toolbar keeps ${m.toolbar} px of height`);
  }
  if (m.cards.length !== 2) return [`${m.cards.length} notices, not 2`];
  const [px, py, pw] = page;
  const [a, b] = m.cards;
  for (const [i, c] of [a, b].entries()) {
    const name = `notice ${i + 1}`;
    if (c.radius !== "16px") faults.push(`${name}: radius ${c.radius}`);
    if (c.background !== m.panel) {
      faults.push(`${name}: background ${c.background}, panel ${m.panel}`);
    }
    if (c.x < px || c.x + c.w > px + pw) {
      faults.push(`${name}: outside the page card`);
    }
    if (c.w > 770) faults.push(`${name}: ${Math.round(c.w)} px wide`);
    if (!c.shadow || c.shadow === "none") faults.push(`${name}: no shadow`);
  }
  const first = a.y < b.y ? a : b;
  const second = a.y < b.y ? b : a;
  if (Math.abs(first.y - (py + 12)) > 8) {
    faults.push(
      `first notice ${
        Math.round(first.y - py)
      } px under the page card, 12 wanted`,
    );
  }
  const gap = second.y - (first.y + first.h);
  if (Math.abs(gap - 8) > 3) {
    faults.push(`${Math.round(gap)} px between the notices, 8 wanted`);
  }
  return faults;
}

export async function checkNotices(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "notices",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        WHERE,
      ),
    );
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "hune.theme.mode": "day",
    },
  });
  const { m } = s;
  const chrome = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  try {
    await sleep(3000);
    for (const theme of ["day", "night"]) {
      await chrome(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [theme],
      );
      await sleep(800);
      const before = await chrome<number[]>(PAGE_RECT);
      await chrome(ADD);
      await sleep(1500);
      const after = await chrome<number[]>(PAGE_RECT);
      const look = await chrome<
        { panel: string; toolbar: number; cards: Card[] }
      >(MEASURE);
      try {
        await Deno.writeFile(
          path.join(OUT, "shots", `notices-${theme}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* a shot is evidence, not the check */ }
      const faults = noticeCardFaults(look, after);
      if (before.join() !== after.join()) {
        faults.push(`the page card moved from ${before} to ${after}`);
      }
      d[theme] = { before, after, look, faults };
      if (faults.length) {
        bad(`the tab notices (${theme}): ${faults.join("; ")}`, d[theme]);
      }
      await chrome(
        `gBrowser.getNotificationBox().removeAllNotifications(true); return true;`,
      );
    }
  } finally {
    await quit(s);
  }
}
