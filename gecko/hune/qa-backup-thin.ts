// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: #411.
//   backup-thin  120 fabricated copies of tabs and spaces in a fresh profile:
//                the next start thins them and keeps the one made by hand and
//                each day's fullest; the settings show five rows in days,
//                "Show more", and a line between every row at 125 %.
//   backup-kill  #378: no copy of a blank session; then tabs in two spaces,
//                the automatic copy, Hune killed: the next start still has
//                the copy, with its tabs and spaces and no private tab.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

const PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "layout.css.devPixelsPerPx": "1.25",
};

/**
 * When the 120 copies were made, for a clock reading `now`: ten a day over
 * twelve days, from noon back by half hours. The newest day is two days ago,
 * so every copy is more than a day old at any hour and in any time zone, and
 * the rule that keeps one copy an hour over the last day never counts them.
 */
export function backupThinTimes(now: number): number[] {
  const today = new Date(now);
  return Array.from({ length: 120 }, (_, i) =>
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - Math.floor(i / 10) - 2,
      12,
      -30 * (i % 10),
    ).getTime());
}

/** Writes them, the seventh of each day the fullest. */
const write = (times: number[]) => `
  const dir = PathUtils.join(PathUtils.profileDir, "workspaces", "backup");
  return (async () => {
    await IOUtils.makeDirectory(dir, { createAncestors: true, ignoreExisting: true });
    const times = ${JSON.stringify(times)};
    for (let i = 0; i < 120; i++) {
      const at = times[i], slot = i % 10;
      const tabs = Array.from({ length: slot === 6 ? 9 : 2 }, (_, n) => ({
        url: "https://example.com/" + i + "/" + n, title: "t", pinned: false,
        isSelected: n === 0, userContextId: 0, lastShownWorkspaceId: null, state: null,
      }));
      const file = {
        version: 2, kind: i === 3 ? "manual" : "auto", mode: "tabs",
        capturedAt: at, windows: [{ isFocused: true, tabs }],
      };
      const iso = new Date(at).toISOString();
      const stamp = iso.slice(0, 10).split("-").join("") + "-" + iso.slice(11, 19).split(":").join("");
      await IOUtils.write(
        PathUtils.join(dir, "backup-" + stamp + "-" + (0xa0000000 + i).toString(16) + ".jsonlz4"),
        new TextEncoder().encode(JSON.stringify(file)),
        { compress: true },
      );
    }
    return (await IOUtils.getChildren(dir)).length;
  })();`;

const COUNT = `
  return IOUtils.getChildren(
    PathUtils.join(PathUtils.profileDir, "workspaces", "backup"),
  ).then((all) => all.map((p) => PathUtils.filename(p)));`;

export async function checkBackupThin(
  bin: string,
  data: Record<string, unknown>,
  findings: Finding[],
): Promise<void> {
  const bad = (what: string, error: unknown) =>
    findings.push(
      finding("backup-thin", what, JSON.stringify(error), "visible bug"),
    );
  let s = await start(bin, { prefs: PREFS });
  const profile = s.profile;
  try {
    await s.m.setContext("chrome");
    data.written = await s.m.executeScript(write(backupThinTimes(Date.now())));
    await quit(s);
    s = await start(bin, { prefs: PREFS, profile });
    const m = s.m;
    await m.setContext("chrome");
    await sleep(5000);
    const names = await m.executeScript(COUNT) as string[];
    data.kept = names.length;
    // Twelve days' fullest, the one by hand, a new one at this start.
    if (names.length > 16) bad("the list was not thinned", names.length);
    const has = (i: number) =>
      names.some((n) => n.endsWith(`${(0xa0000000 + i).toString(16)}.jsonlz4`));
    if (!has(3)) bad("the copy made by hand is gone", names);
    const lost = Array.from({ length: 12 }, (_, d) => d * 10 + 6).filter((i) =>
      !has(i)
    );
    if (lost.length) bad("a day's fullest copy is gone", lost);

    await m.executeScript(
      "openTrustedLinkIn('about:preferences#tabs', 'current');",
    );
    const list = await poll(
      () =>
        m.executeScript(`
          const d = gBrowser.selectedBrowser.contentDocument;
          const rows = [...(d?.querySelectorAll(".backups li") ?? [])];
          if (rows.length < 2) return null;
          d.querySelector(".backups").scrollIntoView({ block: "center" });
          const line = (li) => parseFloat(d.defaultView.getComputedStyle(li).borderTopWidth) * d.defaultView.devicePixelRatio;
          return {
            days: rows.filter((li) => li.classList.contains("backup-day")).length,
            copies: rows.filter((li) => !li.classList.contains("backup-day")).length,
            more: d.querySelector(".backup-more")?.hidden === false,
            thinnest: Math.min(...rows.slice(1).map(line)),
          };`),
      Boolean,
      15,
    ) as { days: number; copies: number; more: boolean; thinnest: number };
    data.list = list;
    if (list?.copies !== 5 || !list.more || !list.days) {
      bad("not five rows in days with Show more", list);
    }
    if (!(list?.thinnest >= 0.99)) bad("a row has no line", list);
    await sleep(500);
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", "backup-thin.png"),
      await m.takeScreenshot({ full: false }),
    );
  } finally {
    await quit(s);
  }
}

const URLS = ["https://example.com/?kept=1", "https://example.org/?kept=2"];
const SECRET = "https://example.net/?private";

const COPIES = `
  return (async () => {
    const dir = PathUtils.join(PathUtils.profileDir, "workspaces", "backup");
    if (!await IOUtils.exists(dir)) return [];
    const names = (await IOUtils.getChildren(dir)).filter((p) => p.endsWith(".jsonlz4"));
    return Promise.all(names.map((p) => IOUtils.readJSON(p, { decompress: true })));
  })();`;

interface Copy {
  kind: string;
  windows: { tabs: { url: string; workspaceId?: string }[] }[];
  workspaceState?: { order: string[] };
}

/** #378: a copy made by itself survives Hune being killed. */
export async function checkBackupKill(
  bin: string,
  data: Record<string, unknown>,
  findings: Finding[],
): Promise<void> {
  const bad = (what: string, error: unknown) =>
    findings.push(
      finding("backup-kill", what, JSON.stringify(error), "blocks daily use"),
    );
  const prefs = {
    ...PREFS,
    "hune.workspaces.backup.config": JSON.stringify({ intervalMinutes: 1 }),
  };
  let s = await start(bin, { prefs });
  const profile = s.profile;
  try {
    await s.m.setContext("chrome");
    // The first run is 5 s after the start, on a new tab alone.
    await sleep(15_000);
    const blank = await s.m.executeScript(COPIES) as Copy[];
    if (blank.length) bad("a copy of a blank session was made", blank);

    const spaces = await s.m.executeScript(
      `const [urls, secret] = arguments;
       const first = window.workspacesFuncs.getSelectedWorkspaceID();
       gBrowser.selectedTab = gBrowser.addTrustedTab(urls[0]);
       const second = window.workspacesFuncs.createNoNameWorkspace();
       window.workspacesFuncs.changeWorkspace(second);
       gBrowser.selectedTab = gBrowser.addTrustedTab(urls[1]);
       const w = OpenBrowserWindow({ private: true });
       return new Promise((done) => w.addEventListener("load", () => setTimeout(() => {
         w.gBrowser.addTrustedTab(secret);
         done([first, second]);
       }, 3000), { once: true }));`,
      [URLS, SECRET],
    ) as string[];
    const holds = (c: Copy) =>
      URLS.every((u, i) =>
        c.windows.some((w) =>
          w.tabs.some((t) => t.url === u && t.workspaceId === spaces[i])
        )
      ) && spaces.every((id) => c.workspaceState?.order.includes(id));
    const made = await poll(
      async () => await s.m.executeScript(COPIES) as Copy[],
      (all) => all.some(holds),
      150,
    );
    if (!made?.some(holds)) {
      bad("no automatic copy of the tabs and spaces", made);
      return;
    }

    s.child.kill();
    await s.child.status;
    s = await start(bin, { prefs, profile });
    await s.m.setContext("chrome");
    const after = await s.m.executeScript(COPIES) as Copy[];
    data.copies = after.length;
    if (!after.some((c) => c.kind === "auto" && holds(c))) {
      bad("the copy is gone after the kill", after);
    }
    if (JSON.stringify(after).includes(SECRET)) {
      bad("a private tab is in a copy", after);
    }
  } finally {
    await quit(s);
  }
}
