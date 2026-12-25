// SPDX-License-Identifier: MPL-2.0
//
// Phase "monkey" of hune/autotest.ts (docs/autotest.md): seeded random
// bursts of actions on a real Hune window (tabs opened and closed by the
// dozen, shortcut spam, rapid clicks on the chrome's buttons, resize jitter,
// mode toggles, spaces, folders, sleep, zoom, split view, private windows).
// After each burst: crash, hang (Marionette ping), console errors of Hune's
// and Floorp's layers, layout rules, tab count sanity, memory. The seed is
// printed and written: the same seed replays the same actions.
//
//   deno run -A hune/qa-monkey.ts --bin <Hune folder> --out <dir>
//       [--minutes 5] [--seed N] [--burst 12] [--quiet] [--step monkey]

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import { arg, type Session } from "./qa-core.ts";
import {
  chrome,
  close,
  fixtureServer,
  memory,
  minimizedMemory,
  MOUSE,
  now,
  open,
  type PhaseOptions,
  ping,
  press,
  Recorder,
  runPhase,
  shot,
  sleep,
  withTimeout,
  writePhase,
} from "./autotest-browser.ts";
import {
  memoryGrowth,
  memoryRetained,
  pickWeighted,
  rng,
} from "./autotest-core.ts";

/** The actions and how often each comes up. */
export const WEIGHTS = {
  newTab: 8,
  closeTab: 6,
  selectTab: 8,
  tabs30: 1,
  closeMany: 1,
  ctrlT: 4,
  ctrlB: 4,
  ctrlDigit: 4,
  ctrlTab: 4,
  ctrlShiftT: 2,
  ctrlL: 2,
  escape: 3,
  clicks: 6,
  resizeJitter: 3,
  compactToggle: 2,
  sidebarSide: 1,
  urlbarPlace: 1,
  newSpace: 1,
  folder: 2,
  foldFolder: 2,
  sleepTab: 3,
  zoom: 2,
  split: 1,
  privateWindow: 1,
  findBar: 2,
  hunePage: 2,
  theme: 1,
};

export type MonkeyAction = keyof typeof WEIGHTS;

/** The action list a seed gives: what --seed replays. */
export function sequence(seed: number, n: number): MonkeyAction[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => pickWeighted(r, WEIGHTS));
}

const ONE_TAB =
  "for (const t of [...gBrowser.tabs]) if (t !== gBrowser.selectedTab) gBrowser.removeTab(t, { animate: false });";

const HUNE_PAGES = [
  "about:settings",
  "about:newtab",
  "about:history",
  "about:bookmarks",
  "about:addons",
  "about:hune-downloads",
];

/** Buttons a random click may hit: never the window's close or quit. */
const CLICKABLE = MOUSE + `
  const r = arguments[0];
  const all = [...document.querySelectorAll("#nav-bar toolbarbutton, #sidebar-main toolbarbutton, #sidebar-container toolbarbutton, #hune-spaces *, .tabbrowser-tab")]
    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 4 && b.height > 4; })
    .filter((e) => !e.closest(".titlebar-buttonbox, .titlebar-close, #PanelUI-menu-button") && !/quit|close-window|restart/i.test(e.id));
  if (!all.length) return "";
  const el = all[Math.floor(r * all.length)];
  const b = el.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  // A tab scrolled out of its list lies under the top bar: the click would
  // land on the window's close button, and Hune quit (#425, seed 22).
  const hit = document.elementFromPoint(x, y);
  if (!hit || hit.closest(".titlebar-buttonbox, .titlebar-close")) return "";
  for (const type of ["mousedown", "mouseup"]) mouse(type, x, y, 0);
  return el.id || el.localName;
`;

/**
 * A session whose Marionette does not follow the windows: it would keep each
 * closed private window (8 MB) in the memory measured at the end (#425).
 */
async function openMonkey(o: PhaseOptions): Promise<Session> {
  const s = await open(o);
  await chrome(
    s.m,
    `ChromeUtils.importESModule("chrome://remote/content/shared/WindowManager.sys.mjs")
       .windowManager.stopTracking();`,
  );
  return s;
}

export async function monkey(o: PhaseOptions): Promise<void> {
  const t0 = Date.now();
  const minutes = Number(arg("--minutes", o.quick ? "2" : "5"));
  const seed = Number(
    arg("--seed", String((Date.now() ^ (o.instance * 7919)) >>> 0)),
  );
  const burst = Number(arg("--burst", "12"));
  console.log(`[monkey] seed ${seed} (replay with --seed ${seed})`);
  // Arguments of the actions (which tab, which size) from a second stream
  // of the same seed.
  const random = rng(seed ^ 0x9e3779b9);
  const rec = new Recorder("monkey", { seed });
  const shots = path.join(o.out, "shots");
  const site = fixtureServer();
  const mem: number[] = [];
  const log: Array<
    {
      burst: number;
      actions: string[];
      mb: number | null;
      processes: number | null;
      tabs: number | null;
      ms: number;
    }
  > = [];
  let calm: { start: number | null; end: number | null } = {
    start: null,
    end: null,
  };
  let s: Session = await openMonkey(o);
  let exited = false;
  const watch = (x: Session) => void x.child.status.then(() => exited = true);
  watch(s);
  let restarts = 0;
  const actions = sequence(seed, 100_000);
  let next = 0;
  const save = () =>
    writePhase(o.out, {
      phase: "monkey",
      ok: !rec.failed(),
      seconds: (Date.now() - t0) / 1000,
      findings: rec.findings,
      metrics: {
        seed,
        minutes,
        bursts: log.length,
        actions: next,
        restarts,
        memory: {
          trend: memoryGrowth(mem),
          retained: calm.start && calm.end
            ? memoryRetained(calm.start, calm.end)
            : null,
        },
        log: log.slice(-200),
      },
      notes: [`monkey seed ${seed}`, ...rec.notes()],
    });

  const run = async (m: MarionetteClient, a: MonkeyAction) => {
    const x = random();
    switch (a) {
      case "newTab":
        await chrome(
          m,
          "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);",
          [
            `${site.base}/m${Math.floor(x * 1000)}`,
          ],
        );
        break;
      case "closeTab":
        await chrome(
          m,
          "if (gBrowser.tabs.length > 1) gBrowser.removeTab(gBrowser.selectedTab, { animate: false });",
        );
        break;
      case "selectTab":
        await chrome(
          m,
          "const t = gBrowser.visibleTabs; if (t.length) gBrowser.selectedTab = t[Math.floor(arguments[0] * t.length)];",
          [x],
        );
        break;
      case "tabs30":
        await chrome(
          m,
          "for (let i = 0; i < 30; i++) gBrowser.addTrustedTab(arguments[0] + '/b' + i, { inBackground: true });",
          [site.base],
        );
        break;
      case "closeMany":
        await chrome(
          m,
          "const keep = gBrowser.selectedTab; for (const t of [...gBrowser.tabs].slice(0, -1)) if (t !== keep && !t.pinned) gBrowser.removeTab(t, { animate: false });",
        );
        break;
      case "ctrlT":
        await press(m, "ctrl+t");
        await sleep(200);
        await press(m, "escape");
        break;
      case "ctrlB":
        await press(m, "ctrl+b");
        break;
      case "ctrlDigit":
        await press(m, `ctrl+${1 + Math.floor(x * 9)}`);
        break;
      case "ctrlTab":
        await press(m, "ctrl+tab");
        break;
      case "ctrlShiftT":
        await press(m, "ctrl+shift+t");
        break;
      case "ctrlL":
        await press(m, "ctrl+l");
        await press(m, "escape");
        break;
      case "escape":
        await press(m, "escape");
        break;
      case "clicks":
        for (let i = 0; i < 8; i++) {
          await chrome(m, CLICKABLE, [random()]);
          await sleep(30);
        }
        await press(m, "escape");
        break;
      case "resizeJitter":
        await m.setContext("chrome");
        for (let i = 0; i < 6; i++) {
          await m.send("WebDriver:SetWindowRect", {
            width: 600 + Math.floor(random() * 1000),
            height: 500 + Math.floor(random() * 500),
          });
        }
        await m.send("WebDriver:SetWindowRect", { width: 1440, height: 900 });
        break;
      case "compactToggle":
        await chrome(
          m,
          "Services.prefs.setBoolPref('hune.compact.enabled', !Services.prefs.getBoolPref('hune.compact.enabled', false));",
        );
        break;
      case "sidebarSide":
        await chrome(
          m,
          "Services.prefs.setBoolPref('sidebar.position_start', !Services.prefs.getBoolPref('sidebar.position_start', true));",
        );
        break;
      case "urlbarPlace":
        await chrome(
          m,
          "const p = 'hune.urlbar.position'; Services.prefs.setStringPref(p, Services.prefs.getStringPref(p, 'top') === 'sidebar' ? 'top' : 'sidebar');",
        );
        break;
      case "newSpace":
        await chrome(
          m,
          "document.getElementById('hune-key-space-new')?.doCommand?.();",
        );
        await sleep(300);
        await press(m, "escape");
        break;
      case "folder":
        await chrome(
          m,
          `const tabs = gBrowser.visibleTabs.filter((t) => !t.group && !t.pinned).slice(0, 2);
           if (tabs.length === 2) gBrowser.addTabGroup(tabs, { label: "M" + Math.floor(arguments[0] * 99) });`,
          [x],
        );
        break;
      case "foldFolder":
        await chrome(
          m,
          "const g = gBrowser.getAllTabGroups(); if (g.length) { const f = g[Math.floor(arguments[0] * g.length)]; f.collapsed = !f.collapsed; }",
          [x],
        );
        break;
      case "sleepTab":
        await chrome(
          m,
          "const t = gBrowser.visibleTabs.filter((t) => t !== gBrowser.selectedTab); if (t.length) gBrowser.discardBrowser(t[Math.floor(arguments[0] * t.length)]);",
          [x],
        );
        break;
      case "zoom":
        await chrome(
          m,
          `const b = gBrowser.selectedBrowser.getBoundingClientRect();
           window.windowUtils.sendWheelEvent(b.left + b.width / 2, b.top + b.height / 2, 0, arguments[0] < 0.5 ? -3 : 3, 0, WheelEvent.DOM_DELTA_LINE, 0x02, 0, arguments[0] < 0.5 ? -3 : 3, 0);`,
          [x],
        );
        if (x > 0.7) await press(m, "ctrl+0");
        break;
      case "split":
        await chrome(
          m,
          `if (gBrowser.activeSplitView) gBrowser.activeSplitView.unsplitTabs();
           else { const t = gBrowser.visibleTabs.filter((t) => !t.pinned).slice(-2); if (t.length === 2) gBrowser.addTabSplitView(t); }`,
        );
        break;
      case "privateWindow":
        await chrome(
          m,
          `const w = OpenBrowserWindow({ private: true });
           await new Promise((r) => setTimeout(r, 1500));
           w.close();`,
        );
        break;
      case "findBar":
        await press(m, "ctrl+f");
        await sleep(150);
        await press(m, "escape");
        break;
      case "hunePage":
        await chrome(
          m,
          "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);",
          [
            HUNE_PAGES[Math.floor(x * HUNE_PAGES.length)],
          ],
        );
        break;
      case "theme":
        await chrome(
          m,
          "Services.prefs.setStringPref('hune.theme.mode', arguments[0] < 0.5 ? 'day' : 'night');",
          [x],
        );
        break;
    }
  };

  const restart = async (why: string) => {
    restarts++;
    await close(s);
    s = await openMonkey(o);
    exited = false;
    watch(s);
    rec.add("session", `Hune restarted after: ${why}`, "blocks daily use");
  };

  // One tab, idle, minimized, before and after the run: the open tabs come
  // and go with the seed, so only this pair tells what the run left behind.
  const settled = async (x: Session) => {
    await chrome(x.m, ONE_TAB);
    await sleep(15_000);
    return (await minimizedMemory(x.m)).mb;
  };

  try {
    calm = { start: await settled(s).catch(() => null), end: null };
    const end = Date.now() + minutes * 60_000;
    let b = 0;
    while (Date.now() < end) {
      b++;
      const started = Date.now();
      const since = await now(s.m).catch(() => Date.now());
      const done: string[] = [];
      let failed = "";
      for (let i = 0; i < burst; i++) {
        const a = actions[next++];
        done.push(a);
        try {
          await withTimeout(run(s.m, a), 20_000, a);
        } catch (e) {
          failed = `${a}: ${e instanceof Error ? e.message : e}`;
          break;
        }
        await sleep(40 + Math.floor(random() * 200));
      }
      const where = `burst ${b}, actions ${next - done.length}..${next - 1}`;
      // A Hune that quits takes a moment to be gone: not a hang.
      if (failed) { for (let i = 0; i < 20 && !exited; i++) await sleep(500); }
      if (exited) {
        rec.add(
          "crash",
          "Hune exited during a monkey burst",
          "blocks daily use",
          {
            action: `${where}: ${done.join(", ")}`,
          },
        );
        await restart(`exit in ${where}`);
        continue;
      }
      if (!(await ping(s.m, 15_000))) {
        rec.add(
          "hang",
          "Hune stopped answering during a monkey burst",
          "blocks daily use",
          {
            action: `${where}: ${done.join(", ")}`,
          },
        );
        await restart(`hang in ${where}`);
        continue;
      }
      if (failed) {
        rec.add(
          "action",
          `a monkey action did not complete: ${failed.split(":")[0]}`,
          "visible bug",
          {
            action: where,
            error: failed,
          },
        );
      }
      await sleep(600);
      const before = rec.findings.length;
      await rec.after(s.m, `monkey ${where}`, since);
      if (rec.findings.length > before) {
        const p = await shot(s.m, shots, `burst-${b}`);
        for (const f of rec.findings.slice(before)) {
          f.screenshot = p;
          f.action = `${where}: ${done.join(", ")}`;
        }
      }
      const st = await chrome<{ tabs: number; windows: number }>(
        s.m,
        "return { tabs: gBrowser.tabs.length, windows: [...Services.wm.getEnumerator('navigator:browser')].length };",
      ).catch(() => null);
      if (st && st.windows > 1) {
        rec.add(
          "windows",
          "a window is left open after a monkey burst",
          "visible bug",
          { action: where },
        );
        await chrome(
          s.m,
          "for (const w of Services.wm.getEnumerator('navigator:browser')) if (w !== window) w.close();",
        );
      }
      if (st && st.tabs > 120) {
        await chrome(
          s.m,
          "for (const t of [...gBrowser.tabs].slice(0, -5)) if (t !== gBrowser.selectedTab) gBrowser.removeTab(t, { animate: false });",
        );
      }
      const mm = await memory(s.m).catch(() => null);
      if (mm) mem.push(mm.mb);
      log.push({
        burst: b,
        actions: done,
        mb: mm?.mb ?? null,
        processes: mm?.processes ?? null,
        tabs: st?.tabs ?? null,
        ms: Date.now() - started,
      });
      save();
    }
    calm = { ...calm, end: await settled(s).catch(() => null) };
    const kept = calm.start && calm.end
      ? memoryRetained(calm.start, calm.end)
      : null;
    if (kept?.leak) {
      rec.add(
        "memory",
        "memory is held after the monkey run, back to one tab",
        "visible bug",
        {
          error: JSON.stringify({
            ...kept,
            restarts,
            trend: memoryGrowth(mem),
          }),
        },
      );
    }
  } finally {
    await close(s);
    await site.close();
    save();
  }
}

if (import.meta.main) await runPhase("monkey", monkey);
