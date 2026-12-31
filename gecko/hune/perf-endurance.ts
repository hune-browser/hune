// SPDX-License-Identifier: MPL-2.0
//
// Does the browser slow down the longer it stays open? (issues #203, #270)
//
// An accelerated day of use on a throwaway profile, headless: cycle after
// cycle, tabs open on local pages, the selected tab navigates and goes back,
// tabs switch, background tabs sleep and wake, old tabs close, and (Hune)
// the space changes. Every few minutes the run stops for an idle pause and
// samples:
//
//   memory per process (as is, then after a full GC and memory minimisation:
//   "floor", what a leak cannot hide behind), threads, Windows handles, CPU
//   over the idle pause, ghost windows, chrome DOM nodes, and the latencies
//   of a tab switch, a sleeping tab's wake, a navigation, Ctrl+T, a new tab.
//
// The same scenario runs on every browser given (--exe firefox=<exe>): what
// grows in Hune and not in Firefox on the same engine is Hune's layer.
//
//   deno run -A hune/perf-endurance.ts --hune <Hune folder>
//       [--exe firefox=<firefox.exe>] [--minutes 30] [--every 3]
//       [--idle 10] [--tabs 10] [--warmup 3] [--quick] [--out <dir>]
//       [--prefs <json, a=1+b=true or prefs .js file, for every browser>] [--only hune,firefox]
//       [--spaces off] [--also <json over --prefs>] [--drop-css <text||text>]
//       [--without-sheets misc.css,folders.css]
//
// Pages are served by this script on 127.0.0.1 and localhost (two sites, so
// two content processes at least); nothing reaches the network. Method and
// results: docs/light.md, "Long uptime".

import * as path from "@std/path";
import { ensureDir } from "@std/fs";
import {
  arg,
  exeOf,
  IS_WINDOWS,
  quit,
  type Session,
  sleep,
} from "./qa-core.ts";
import { type Browser, open, parseExes, run } from "./perf-aged-profile.ts";
import { median } from "./perfmon_core.ts";

export interface Sample {
  browser: string;
  minute: number;
  cycles: number;
  tabs: number;
  sleeping: number;
  processes: number;
  parentMB: number;
  contentMB: number;
  totalMB: number;
  floorParentMB: number;
  floorTotalMB: number;
  /** Median of the visible sleeping tabs right after a cycle's sleeps. */
  slept: number | null;
  ghostWindows: number | null;
  chromeNodes: number;
  threads: number;
  handles: number | null;
  idleCpuPct: number;
  switchMs: number | null;
  wakeMs: number | null;
  navMs: number | null;
  ctrlTMs: number | null;
  newTabMs: number | null;
  /** Hune: one capture of the spaces' sync state, in ms. */
  captureMs: number | null;
  /** Hune: size of hune-workspaces-sync-v2.json in the profile, KB. */
  syncStateKB: number | null;
  /** Hune: closed tabs that file still holds (tabs marked deleted, tombstones). */
  syncClosedTabs: number | null;
  /** Memory minimisation notices so far not caused by the bench (Hune's idle reclaim). */
  otherMinimizes: number | null;
}

export const CSV_COLUMNS: (keyof Sample)[] = [
  "browser",
  "minute",
  "cycles",
  "tabs",
  "sleeping",
  "processes",
  "parentMB",
  "contentMB",
  "totalMB",
  "floorParentMB",
  "floorTotalMB",
  "slept",
  "ghostWindows",
  "chromeNodes",
  "threads",
  "handles",
  "idleCpuPct",
  "switchMs",
  "wakeMs",
  "navMs",
  "ctrlTMs",
  "newTabMs",
  "captureMs",
  "syncStateKB",
  "syncClosedTabs",
  "otherMinimizes",
];

export function toCsv(samples: Sample[]): string {
  const cell = (v: unknown) => v === null || v === undefined ? "" : String(v);
  return [
    CSV_COLUMNS.join(","),
    ...samples.map((s) => CSV_COLUMNS.map((c) => cell(s[c])).join(",")),
  ].join("\n") + "\n";
}

/** Least-squares slope of y over x, per unit of x; null under 3 points. */
export function slope(points: [number, number][]): number | null {
  if (points.length < 3) return null;
  const n = points.length;
  const mx = points.reduce((s, p) => s + p[0], 0) / n;
  const my = points.reduce((s, p) => s + p[1], 0) / n;
  let num = 0, den = 0;
  for (const [x, y] of points) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den ? num / den : null;
}

export interface Trend {
  metric: keyof Sample;
  first: number | null;
  last: number | null;
  perHour: number | null;
  grows: boolean;
}

/** What a metric must gain over the run to count as growing, not noise. */
export const GROWTH: Partial<
  Record<keyof Sample, { abs: number; rel: number }>
> = {
  floorTotalMB: { abs: 40, rel: 0.1 },
  floorParentMB: { abs: 20, rel: 0.1 },
  totalMB: { abs: 60, rel: 0.15 },
  ghostWindows: { abs: 1, rel: 0 },
  chromeNodes: { abs: 200, rel: 0.05 },
  threads: { abs: 20, rel: 0.1 },
  handles: { abs: 300, rel: 0.1 },
  idleCpuPct: { abs: 1, rel: 0.5 },
  switchMs: { abs: 10, rel: 0.25 },
  wakeMs: { abs: 30, rel: 0.25 },
  navMs: { abs: 20, rel: 0.25 },
  ctrlTMs: { abs: 5, rel: 0.25 },
  newTabMs: { abs: 15, rel: 0.25 },
  captureMs: { abs: 5, rel: 0.5 },
  syncStateKB: { abs: 50, rel: 0.5 },
  syncClosedTabs: { abs: 50, rel: 0.5 },
};

/**
 * The trend of each metric from the first sample to the last. The first and
 * last values are medians of the first and last thirds, so one slow sample
 * does not decide; a metric grows when that gain passes both of its bounds.
 * Samples before `fromMinute` are the warm-up (the tabs and spaces filling
 * up), not uptime, and are left out.
 */
export function trends(samples: Sample[], fromMinute = 0): Trend[] {
  return (Object.keys(GROWTH) as (keyof Sample)[]).map((metric) => {
    const pts = samples
      .filter((s) => s.minute >= fromMinute && typeof s[metric] === "number")
      .map((s) => [s.minute, s[metric] as number] as [number, number]);
    if (!pts.length) {
      return { metric, first: null, last: null, perHour: null, grows: false };
    }
    const third = Math.max(1, Math.floor(pts.length / 3));
    const first = median(pts.slice(0, third).map((p) => p[1]));
    const last = median(pts.slice(-third).map((p) => p[1]));
    const s = slope(pts);
    const bound = GROWTH[metric]!;
    const gain = last - first;
    const grows = pts.length >= 3 && gain > bound.abs &&
      gain > Math.abs(first) * bound.rel;
    const r = (v: number) => Math.round(v * 10) / 10;
    return {
      metric,
      first: r(first),
      last: r(last),
      perHour: s === null ? null : r(s * 60),
      grows,
    };
  });
}

/** The parts of the parent's memory that gained the most between two samples. */
export function growers(
  from: Record<string, number>,
  to: Record<string, number>,
  n = 8,
): { part: string; from: number; to: number; gain: number }[] {
  return Object.keys({ ...from, ...to })
    .map((part) => {
      const a = from[part] ?? 0, b = to[part] ?? 0;
      return { part, from: a, to: b, gain: Math.round((b - a) * 10) / 10 };
    })
    .filter((g) => g.gain > 0)
    .sort((x, y) => y.gain - x.gain)
    .slice(0, n);
}

interface Moves {
  switch: (number | null)[];
  nav: (number | null)[];
  ctrlT: number | null;
}
export interface ReclaimProbe {
  before: Moves[];
  after: Moves[];
}

/** Medians of the moves made just before and just after a memory minimisation. */
export function reclaimSummary(
  p: ReclaimProbe,
): Record<"switchMs" | "navMs" | "ctrlTMs", [number | null, number | null]> {
  const m = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => typeof x === "number");
    return v.length ? Math.round(median(v) * 10) / 10 : null;
  };
  const pair = (f: (x: Moves) => (number | null)[]) =>
    [m(p.before.flatMap(f)), m(p.after.flatMap(f))] as [
      number | null,
      number | null,
    ];
  return {
    switchMs: pair((x) => x.switch),
    navMs: pair((x) => x.nav),
    ctrlTMs: pair((x) => [x.ctrlT]),
  };
}

export function trendTable(
  rows: { browser: string; trends: Trend[] }[],
): string {
  const lines = [
    "| Browser | Metric | Start | End | Per hour | Grows |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of rows) {
    for (const t of r.trends) {
      const v = (x: number | null) => x === null ? "-" : String(x);
      lines.push(
        `| ${r.browser} | ${t.metric} | ${v(t.first)} | ${v(t.last)} | ${
          v(t.perHour)
        } | ${t.grows ? "yes" : "no"} |`,
      );
    }
  }
  return lines.join("\n");
}

// ---- In the browser ----------------------------------------------------------

/** Installs window.__hnEndurance: the cycle and the sample, in the chrome window. */
const INSTALL = `
const system = Services.scriptSecurityManager.getSystemPrincipal();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const STOP = Ci.nsIWebProgressListener.STATE_STOP | Ci.nsIWebProgressListener.STATE_IS_WINDOW;
// Resolves with the ms until the tab's top document stops loading, null after 15 s.
const loaded = (tab, start) => new Promise((res) => {
  const t0 = start ?? performance.now();
  let timer;
  const l = {
    onStateChange(br, wp, req, flags) {
      if (br === tab.linkedBrowser && wp?.isTopLevel && (flags & STOP) === STOP) done(performance.now() - t0);
    },
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
  };
  const done = (v) => { gBrowser.removeTabsProgressListener(l); clearTimeout(timer); res(v); };
  gBrowser.addTabsProgressListener(l);
  timer = setTimeout(() => done(null), 15000);
});
// The ms until the tab switcher reports the switch done (TabSwitchDone).
const switchTo = (tab) => new Promise((res) => {
  if (gBrowser.selectedTab === tab) return res(null);
  const t0 = performance.now();
  let over = false;
  const fin = (v) => { if (over) return; over = true; window.removeEventListener("TabSwitchDone", on); res(v); };
  const on = () => fin(performance.now() - t0);
  window.addEventListener("TabSwitchDone", on);
  gBrowser.selectedTab = tab;
  setTimeout(() => fin(null), 5000);
});
const spaces = () => window.workspacesFuncs ?? null;
let spaceIds = null;
const state = { n: 0 };
// Memory minimisations seen in the parent (memory-pressure "heap-minimize"),
// all of them and the bench's own: the difference is the browser's, such as
// Hune's idle reclaim.
const pressure = { all: 0, mine: 0 };
Services.obs.addObserver({ observe(s, t, data) { if (data === "heap-minimize") pressure.all++; } }, "memory-pressure");
const minimize = async (mgr) => {
  const before = pressure.all;
  await new Promise((r) => mgr.minimizeMemoryUsage(() => r()));
  pressure.mine += pressure.all - before;
};
const nav = (tab, url) => {
  const p = loaded(tab);
  tab.linkedBrowser.fixupAndLoadURIString(url, { triggeringPrincipal: system });
  return p;
};
// --drop-css: the chrome's style rules whose text holds one of these
// strings are deleted (every sheet of the window, Hune's included), to
// measure what a rule costs without a new build.
const dropped = [];
for (const needle of JSON.parse(arguments[0] || "[]")) {
  for (const sheet of InspectorUtils.getAllStyleSheets(document)) {
    let rules;
    try { rules = sheet.cssRules; } catch (_) { continue; }
    for (let i = rules.length - 1; i >= 0; i--) {
      if (rules[i].cssText.includes(needle)) {
        try { sheet.deleteRule(i); dropped.push(needle); } catch (_) {}
      }
    }
  }
}
// --without-sheets: Hune's sheet (hune.css) is taken off and its parts
// loaded back but these ones, to price a part of the look without a build.
const without = JSON.parse(arguments[1] || "[]");
if (without.length) {
  const u = window.windowUtils;
  const parts = ["tokens.css", "frame.css", "topbar.css", "sidebar.css", "menus.css", "compact.css", "misc.css", "space-theme.css", "private.css", "folders.css", "overlays.css", "perf.css", "update.css"];
  u.removeSheetUsingURIString("chrome://hune/content/hune.css", u.AUTHOR_SHEET);
  for (const f of parts) if (!without.includes(f)) u.loadSheetUsingURIString("chrome://hune/content/" + f, u.AUTHOR_SHEET);
  dropped.push(...without);
}
window.__hnEndurance = {
  async cycle(urls, cap, withSpaces) {
    const out = { open: [], nav: [], switch: [], wake: [] };
    const url = () => urls[state.n++ % urls.length];
    // 1. Three tabs opened in the background.
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      const tab = gBrowser.addTrustedTab(url(), { inBackground: true, triggeringPrincipal: system });
      out.open.push(await loaded(tab, t0));
    }
    // 2. The selected tab navigates four times and goes back once.
    for (let k = 0; k < 4; k++) out.nav.push(await nav(gBrowser.selectedTab, url()));
    const back = loaded(gBrowser.selectedTab);
    gBrowser.selectedBrowser.goBack();
    await back;
    // 3. Switches through the visible tabs that are awake.
    const awake = gBrowser.visibleTabs.filter((t) => !t.hasAttribute("pending") && !t.selected);
    for (const t of awake.slice(-5)) {
      out.switch.push(await switchTo(t));
      await wait(50);
    }
    // 4. Two background tabs sleep; the oldest sleeping one wakes.
    const bg = gBrowser.visibleTabs.filter((t) => !t.selected && !t.pinned && !t.hasAttribute("pending"));
    for (const t of bg.slice(0, 2)) { try { gBrowser.discardBrowser(t, true); } catch (_) {} }
    await wait(200);
    out.slept = gBrowser.visibleTabs.filter((t) => t.hasAttribute("pending")).length;
    const asleep = gBrowser.visibleTabs.find((t) => t.hasAttribute("pending") && !t.selected);
    if (asleep) {
      const t0 = performance.now();
      const p = loaded(asleep, t0);
      gBrowser.selectedTab = asleep;
      out.wake.push(await p);
    }
    // 5. The oldest tabs close past the cap, awake ones first, so sleeping
    // tabs pile up as they do in a long day (the selected one stays).
    while (gBrowser.visibleTabs.length > cap) {
      const free = gBrowser.visibleTabs.filter((x) => !x.selected && !x.pinned);
      const t = free.find((x) => !x.hasAttribute("pending")) ?? free[0];
      if (!t) break;
      gBrowser.removeTab(t, { animate: false });
    }
    // 6. Hune: every third cycle, the other space (made on the first).
    const ws = spaces();
    if (withSpaces && ws && state.n % 9 < 3) {
      try {
        if (!spaceIds) {
          const a = ws.getSelectedWorkspaceID();
          const b = await ws.createNoNameWorkspace();
          spaceIds = [a, b ?? ws.getSelectedWorkspaceID()];
          await wait(300);
          gBrowser.selectedTab = gBrowser.addTrustedTab(url(), { triggeringPrincipal: system });
        } else {
          const cur = ws.getSelectedWorkspaceID();
          ws.changeWorkspace(cur === spaceIds[0] ? spaceIds[1] : spaceIds[0]);
        }
      } catch (e) { out.spaceError = String(e); }
      await wait(300);
    }
    return out;
  },
  async ctrlT() {
    window.focus();
    gBrowser.selectedBrowser.focus();
    await wait(100);
    const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
    if (!tip.beginInputTransactionForTests(window)) return null;
    const key = (k, code, kc) => new KeyboardEvent("", { key: k, code, keyCode: kc });
    const ctrl = key("Control", "ControlLeft", KeyboardEvent.DOM_VK_CONTROL);
    const t = key("t", "KeyT", KeyboardEvent.DOM_VK_T);
    const n = gBrowser.tabs.length;
    const launcher = () => document.documentElement.hasAttribute("hune-launcher");
    const t0 = performance.now();
    tip.keydown(ctrl); tip.keydown(t); tip.keyup(t); tip.keyup(ctrl);
    let ms = null;
    while (performance.now() - t0 < 5000) {
      if ((launcher() || gBrowser.tabs.length > n) && gURLBar.focused) { ms = performance.now() - t0; break; }
      await wait(2);
    }
    if (gBrowser.tabs.length > n) gBrowser.removeTab(gBrowser.selectedTab, { animate: false });
    const esc = key("Escape", "Escape", KeyboardEvent.DOM_VK_ESCAPE);
    for (let i = 0; i < 2 && launcher(); i++) { tip.keydown(esc); tip.keyup(esc); await wait(50); }
    gURLBar.view?.close?.();
    gURLBar.handleRevert?.();
    gBrowser.selectedBrowser.focus();
    return ms;
  },
  // The same moves just before and just after a memory minimisation (what
  // an idle reclaim does): tab switches, navigations, Ctrl+T.
  async reclaimProbe(urls, rounds) {
    const mgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
    for (let k = 0; k < 4; k++) {
      const tab = gBrowser.addTrustedTab(urls[state.n++ % urls.length], { inBackground: true, triggeringPrincipal: system });
      await loaded(tab);
    }
    const moves = async () => {
      const out = { switch: [], nav: [], ctrlT: null };
      const awake = gBrowser.visibleTabs.filter((t) => !t.hasAttribute("pending") && !t.selected).slice(-4);
      for (const t of awake) { out.switch.push(await switchTo(t)); await wait(50); }
      for (let k = 0; k < 2; k++) out.nav.push(await nav(gBrowser.selectedTab, urls[state.n++ % urls.length]));
      out.ctrlT = await this.ctrlT();
      return out;
    };
    const before = [], after = [];
    for (let r = 0; r < rounds; r++) {
      await wait(3000);
      before.push(await moves());
      await minimize(mgr);
      await wait(2000);
      after.push(await moves());
    }
    return { before, after };
  },
  async newTab() {
    const t0 = performance.now();
    const tab = gBrowser.addTrustedTab("about:newtab", { triggeringPrincipal: system });
    gBrowser.selectedTab = tab;
    const ms = await loaded(tab, t0);
    gBrowser.removeTab(tab, { animate: false });
    return ms;
  },
  async sample(idleMs, settleUrl) {
    // A calm page in front for the idle pause.
    await nav(gBrowser.selectedTab, settleUrl);
    await wait(1000);
    const cpu = (i) => i.cpuTime + i.children.reduce((s, c) => s + c.cpuTime, 0);
    const a = await ChromeUtils.requestProcInfo();
    const ta = performance.now();
    await wait(idleMs);
    const b = await ChromeUtils.requestProcInfo();
    const span = performance.now() - ta;
    const mb = (x) => x / 1048576;
    const alive = new Set(b.children.map((c) => c.pid));
    const before = a.cpuTime + a.children.filter((c) => alive.has(c.pid)).reduce((s, c) => s + c.cpuTime, 0);
    const idleCpuPct = Math.max(0, (cpu(b) - before) / 1e6 / span * 100);
    const mgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
    await minimize(mgr);
    await wait(1500);
    const c = await ChromeUtils.requestProcInfo();
    const attr = (k) => { try { return mgr[k]; } catch (_) { return null; } };
    // The parent's explicit memory by its first three path parts (window ids
    // and addresses dropped), so a growth can be traced to what holds it.
    const parts = {};
    const deep = {};
    // getReports covers every process; the parent's reports have no process name.
    try {
      await new Promise((done) => {
        setTimeout(done, 60000);
        mgr.getReports((proc, path, kind, units, amount) => {
          if (proc !== "" || units !== Ci.nsIMemoryReporter.UNITS_BYTES || !path.startsWith("explicit/")) return;
          const clean = (n) => path.split("/").slice(0, n).join("/").replace(/, id=\\d+/g, "").replace(/0x[0-9a-f]+/g, "0x");
          parts[clean(3)] = (parts[clean(3)] ?? 0) + amount;
          // The browser window's own memory, also kept deeper (realms,
          // classes), so a growth there names the objects that hold it.
          if (path.includes("browser.xhtml")) deep[clean(9)] = (deep[clean(9)] ?? 0) + amount;
        }, null, () => done(), null, false);
      });
    } catch (_) {}
    const top = (o, min) => Object.fromEntries(Object.entries(o)
      .filter(([, v]) => v > min).map(([k, v]) => [k, Math.round(mb(v) * 100) / 100]));
    const breakdown = top(parts, 1048576);
    const deepBreakdown = top(deep, 65536);
    // Hune only: one capture of the spaces' sync state, the work every tab
    // event schedules 750 ms later (workspacesSync.ts).
    let captureMs = null;
    try {
      const { FloorpWorkspacesSync } = ChromeUtils.importESModule(
        "resource://noraneko/modules/workspaces/FloorpWorkspacesSync.sys.mjs");
      const t0 = performance.now();
      await FloorpWorkspacesSync.capture();
      captureMs = performance.now() - t0;
    } catch (_) {}
    return {
      captureMs,
      otherMinimizes: pressure.all - pressure.mine,
      breakdown,
      deepBreakdown,
      pids: [b.pid, ...b.children.map((x) => x.pid)],
      tabs: gBrowser.tabs.length,
      sleeping: [...gBrowser.tabs].filter((t) => t.hasAttribute("pending")).length,
      processes: 1 + b.children.length,
      parentMB: mb(b.memory),
      contentMB: mb(b.children.reduce((s, x) => s + x.memory, 0)),
      floorParentMB: mb(c.memory),
      floorTotalMB: mb(c.memory + c.children.reduce((s, x) => s + x.memory, 0)),
      ghostWindows: attr("ghostWindows"),
      chromeNodes: document.getElementsByTagName("*").length,
      threads: (b.threads?.length ?? 0) + b.children.reduce((s, x) => s + (x.threads?.length ?? 0), 0),
      idleCpuPct,
    };
  },
};
return dropped.length;`;

// ---- Pages -------------------------------------------------------------------

/** A page of a few thousand nodes, styles, an image and a script, all local. */
export function pageHtml(n: number): string {
  const rows = Array.from(
    { length: 60 },
    (_, i) =>
      `<tr><td>${n}-${i}</td><td>Item ${i} of page ${n}</td><td><a href="/p/${
        n + i + 1
      }">next</a></td></tr>`,
  ).join("");
  const paras = Array.from(
    { length: 40 },
    (_, i) =>
      `<p>Paragraph ${i} of page ${n}. ${
        "Wind over the dunes at dusk. ".repeat(6)
      }</p>`,
  ).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page ${n}</title>
<style>body{font:15px/1.5 sans-serif;margin:2em;background:#f6efe4}table{border-collapse:collapse}td{border:1px solid #ccc;padding:2px 6px}.card{display:inline-block;width:120px;height:60px;margin:4px;border-radius:12px;background:linear-gradient(135deg,#e8c9a0,#c98b6b)}</style>
</head><body><h1>Page ${n}</h1><img src="/img/${
    n % 50
  }.svg" width="64" height="64" alt="">
<div id="cards"></div>${paras}<table>${rows}</table>
<script>const c=document.getElementById("cards");for(let i=0;i<300;i++){const d=document.createElement("div");d.className="card";d.textContent=i;c.appendChild(d);}history.replaceState({n:${n}},"");</script>
</body></html>`;
}

export function iconSvg(n: number): string {
  const hue = (n * 47) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="hsl(${hue} 60% 60%)"/><circle cx="32" cy="32" r="${
    10 + n % 14
  }" fill="#fff8"/></svg>`;
}

function serve(): { port: number; close: () => Promise<void> } {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const p = new URL(req.url).pathname;
      const img = /^\/img\/(\d+)\.svg$/.exec(p);
      if (img) {
        return new Response(iconSvg(Number(img[1])), {
          headers: { "content-type": "image/svg+xml" },
        });
      }
      if (p === "/calm") {
        return new Response(
          "<!doctype html><title>calm</title><p>calm</p>",
          { headers: { "content-type": "text/html" } },
        );
      }
      const page = /^\/p\/(\d+)$/.exec(p);
      return new Response(pageHtml(page ? Number(page[1]) : 0), {
        headers: { "content-type": "text/html", "cache-control": "no-store" },
      });
    },
  );
  return { port: server.addr.port, close: () => server.shutdown() };
}

export const SYNC_STATE_FILE = "hune-workspaces-sync-v2.json";

/** Closed tabs a spaces' sync state still holds: tabs marked deleted, tombstones. */
export function closedTabsIn(state: unknown): number {
  const s = state as {
    records?: Record<string, { tabs?: { deleted?: boolean }[] }>;
    deleted?: Record<string, number>;
  } | null;
  let n = Object.keys(s?.deleted ?? {}).length;
  for (const doc of Object.values(s?.records ?? {})) {
    n += (doc.tabs ?? []).filter((t) => t.deleted).length;
  }
  return n;
}

/** Size and closed tabs of the profile's spaces' sync state (Hune only). */
function syncState(
  profile: string,
): { syncStateKB: number | null; syncClosedTabs: number | null } {
  try {
    const text = Deno.readTextFileSync(path.join(profile, SYNC_STATE_FILE));
    return {
      syncStateKB: Math.round(text.length / 102.4) / 10,
      syncClosedTabs: closedTabsIn(JSON.parse(text)),
    };
  } catch {
    return { syncStateKB: null, syncClosedTabs: null };
  }
}

/** Windows handles of these processes, summed (Windows only). */
async function handlesOf(pids: number[]): Promise<number | null> {
  if (!IS_WINDOWS || !pids.length) return null;
  try {
    const out = await new Deno.Command("powershell", {
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `(Get-Process -Id ${
          pids.join(",")
        } -ErrorAction SilentlyContinue | Measure-Object HandleCount -Sum).Sum`,
      ],
      stdout: "piped",
      stderr: "null",
    }).output();
    const n = Number(new TextDecoder().decode(out.stdout).trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

const med = (xs: (number | null)[]): number | null => {
  const v = xs.filter((x): x is number => typeof x === "number");
  return v.length ? Math.round(median(v) * 10) / 10 : null;
};

export interface Breakdown {
  minute: number;
  parts: Record<string, number>;
  /** The browser window's reporters, nine path parts deep. */
  deep?: Record<string, number>;
}

interface CycleOut {
  open: (number | null)[];
  nav: (number | null)[];
  switch: (number | null)[];
  wake: (number | null)[];
  slept?: number;
  spaceError?: string;
}

async function endure(
  bin: string,
  b: Browser,
  opts: {
    minutes: number;
    every: number;
    idleSec: number;
    cap: number;
    spaces: boolean;
    dropCss: string[];
    withoutSheets: string[];
    prefs: Record<string, string | number | boolean>;
  },
  port: number,
): Promise<
  { samples: Sample[]; parts: Breakdown[]; reclaim: ReclaimProbe | null }
> {
  const parts: Breakdown[] = [];
  let reclaim: ReclaimProbe | null = null;
  const profile = Deno.makeTempDirSync({ prefix: "hune-endurance-" });
  const urls = Array.from(
    { length: 40 },
    (_, i) =>
      `http://${i % 2 ? "localhost" : "127.0.0.1"}:${port}/p/${i * 7 + 1}`,
  );
  const calm = `http://127.0.0.1:${port}/calm`;
  const samples: Sample[] = [];
  const s: Session = await open(bin, b, profile, opts.prefs);
  try {
    const drop = opts.dropCss;
    const removed = await run<number>(s, INSTALL, [
      JSON.stringify(drop),
      JSON.stringify(opts.withoutSheets),
    ]);
    if (drop.length) {
      console.log(
        `[endurance] ${b.name}: ${removed} rules dropped for ${
          JSON.stringify(drop)
        }`,
      );
    }
    await sleep(5000);
    const t0 = Date.now();
    let cycles = 0;
    let batch: CycleOut[] = [];
    const take = async () => {
      const ctrlT = await run<number | null>(
        s,
        "return window.__hnEndurance.ctrlT();",
      ).catch(() => null);
      const newTab = await run<number | null>(
        s,
        "return window.__hnEndurance.newTab();",
      ).catch(() => null);
      const r = await run<
        Omit<
          Sample,
          | "browser"
          | "minute"
          | "cycles"
          | "totalMB"
          | "slept"
          | "handles"
          | "switchMs"
          | "wakeMs"
          | "navMs"
          | "ctrlTMs"
          | "newTabMs"
          | "syncStateKB"
          | "syncClosedTabs"
        > & {
          pids: number[];
          breakdown: Record<string, number>;
          deepBreakdown: Record<string, number>;
        }
      >(s, "return window.__hnEndurance.sample(arguments[0], arguments[1]);", [
        opts.idleSec * 1000,
        calm,
      ]);
      const r1 = (x: number) => Math.round(x * 10) / 10;
      const sample: Sample = {
        browser: b.name,
        minute: r1((Date.now() - t0) / 60_000),
        cycles,
        tabs: r.tabs,
        sleeping: r.sleeping,
        processes: r.processes,
        parentMB: r1(r.parentMB),
        contentMB: r1(r.contentMB),
        totalMB: r1(r.parentMB + r.contentMB),
        floorParentMB: r1(r.floorParentMB),
        floorTotalMB: r1(r.floorTotalMB),
        slept: med(batch.map((c) => c.slept ?? null)),
        ghostWindows: r.ghostWindows,
        chromeNodes: r.chromeNodes,
        threads: r.threads,
        handles: await handlesOf(r.pids),
        idleCpuPct: r1(r.idleCpuPct),
        switchMs: med(batch.flatMap((c) => c.switch)),
        wakeMs: med(batch.flatMap((c) => c.wake)),
        navMs: med(batch.flatMap((c) => c.nav)),
        ctrlTMs: ctrlT === null ? null : r1(ctrlT),
        newTabMs: newTab === null ? null : r1(newTab),
        captureMs: r.captureMs === null ? null : r1(r.captureMs),
        otherMinimizes: r.otherMinimizes,
        ...syncState(profile),
      };
      samples.push(sample);
      parts.push({
        minute: sample.minute,
        parts: r.breakdown ?? {},
        deep: r.deepBreakdown ?? {},
      });
      console.log(`[endurance] ${JSON.stringify(sample)}`);
      batch = [];
    };
    await take();
    let next = t0 + opts.every * 60_000;
    const end = t0 + opts.minutes * 60_000;
    while (Date.now() < end) {
      const out = await run<CycleOut>(
        s,
        "return window.__hnEndurance.cycle(arguments[0], arguments[1], arguments[2]);",
        [urls, opts.cap, opts.spaces],
      );
      if (out.spaceError) console.log(`[endurance] space: ${out.spaceError}`);
      batch.push(out);
      cycles++;
      if (Date.now() >= next) {
        await take();
        next = Date.now() + opts.every * 60_000;
      }
    }
    if (batch.length) await take();
    reclaim = await run<ReclaimProbe>(
      s,
      "return window.__hnEndurance.reclaimProbe(arguments[0], arguments[1]);",
      [urls, 5],
    ).catch((e) => {
      console.log(`[endurance] reclaim probe: ${String(e).slice(0, 200)}`);
      return null;
    });
  } finally {
    await quit(s);
    await Deno.remove(profile, { recursive: true }).catch(() => {});
  }
  return { samples, parts, reclaim };
}

/** The machine's CPU load and free memory, written next to every figure. */
async function machineLoad(): Promise<string> {
  if (!IS_WINDOWS) return "unknown";
  try {
    const out = await new Deno.Command("powershell", {
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$c=(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average; $o=Get-CimInstance Win32_OperatingSystem; '{0}% CPU, {1:N1} GB free of {2:N1} GB' -f $c,($o.FreePhysicalMemory/1MB),($o.TotalVisibleMemorySize/1MB)",
      ],
      stdout: "piped",
      stderr: "null",
    }).output();
    return new TextDecoder().decode(out.stdout).trim();
  } catch {
    return "unknown";
  }
}

/** The prefs a Gecko prefs file sets: its pref("name", value) lines. */
export function parsePrefsJs(
  text: string,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  const re =
    /^\s*pref\(\s*("[^"]+")\s*,\s*("(?:[^"\\]|\\.)*"|'[^']*'|-?\d+|true|false)\s*\)\s*;/gm;
  for (const m of text.matchAll(re)) {
    const v = m[2].startsWith("'") ? JSON.stringify(m[2].slice(1, -1)) : m[2];
    out[JSON.parse(m[1])] = JSON.parse(v);
  }
  return out;
}

/** "name=value+name=value": no quotes, so it survives the workflow's shell. */
export function parsePrefList(
  text: string,
): Record<string, string | number | boolean> {
  return Object.fromEntries(
    text.split("+").filter(Boolean).map((p) => {
      const at = p.indexOf("=");
      if (at < 1) throw new Error(`"${p}" is not <pref>=<value>`);
      const v = p.slice(at + 1);
      return [
        p.slice(0, at),
        v === "true" || v === "false"
          ? v === "true"
          : /^-?\d+$/.test(v)
          ? Number(v)
          : v,
      ];
    }),
  );
}

/** --prefs: a JSON object, a=1+b=true, or a prefs file (.js) such as hune/prefs/hune.js. */
function prefsArg(
  value: string,
): Record<string, string | number | boolean> {
  if (!value) return {};
  if (value.trim().startsWith("{")) return JSON.parse(value);
  if (value.includes("=")) return parsePrefList(value);
  return parsePrefsJs(Deno.readTextFileSync(value));
}

async function main(): Promise<number> {
  const bin = arg("--hune", "");
  if (!bin) {
    console.error("--hune <Hune folder> is required");
    return 2;
  }
  const quick = Deno.args.includes("--quick");
  const opts = {
    minutes: Number(arg("--minutes", quick ? "3" : "30")),
    every: Number(arg("--every", quick ? "1" : "3")),
    idleSec: Number(arg("--idle", quick ? "4" : "10")),
    cap: Number(arg("--tabs", "10")),
    // off: no second space, so Hune runs the very scenario Firefox runs.
    spaces: arg("--spaces", "on") !== "off",
    // Style rules of the window holding one of these are deleted; several
    // separated by "||" (no JSON: quotes do not survive the workflow's shell).
    dropCss: arg("--drop-css", "").split("||").filter(Boolean),
    // Parts of hune.css left out, comma separated (misc.css,folders.css).
    withoutSheets: arg("--without-sheets", "").split(",").filter(Boolean),
    // --also: a JSON object applied over --prefs (a prefs file with one changed).
    prefs: { ...prefsArg(arg("--prefs", "")), ...prefsArg(arg("--also", "")) },
  };
  // The first samples fill the tabs and the spaces: uptime starts after.
  const warmup = Number(arg("--warmup", String(opts.every)));
  const out = path.resolve(arg("--out", path.join("_dist", "perf-endurance")));
  await ensureDir(out);
  const browsers: Browser[] = [
    { name: "Hune", exe: exeOf(bin), hune: true },
    ...parseExes(arg("--exe", "")).map((x) => ({
      ...x,
      name: x.name[0].toUpperCase() + x.name.slice(1),
    })),
  ].filter((b) =>
    !arg("--only", "") ||
    arg("--only", "").toLowerCase().split(",").includes(b.name.toLowerCase())
  );
  const server = serve();
  const all: Sample[] = [];
  const memory: Record<string, Breakdown[]> = {};
  const reclaims: Record<string, ReclaimProbe | null> = {};
  const loads: Record<string, { before: string; after: string }> = {};
  try {
    for (const b of browsers) {
      const before = await machineLoad();
      console.log(`[endurance] ${b.name}: ${opts.minutes} min, load ${before}`);
      const r = await endure(bin, b, opts, server.port);
      all.push(...r.samples);
      memory[b.name] = r.parts;
      reclaims[b.name] = r.reclaim;
      loads[b.name] = { before, after: await machineLoad() };
    }
  } finally {
    await server.close();
  }
  const rows = browsers.map((b) => ({
    browser: b.name,
    trends: trends(all.filter((s) => s.browser === b.name), warmup),
  }));
  const table = trendTable(rows);
  await Deno.writeTextFile(path.join(out, "samples.csv"), toCsv(all));
  await Deno.writeTextFile(
    path.join(out, "results.json"),
    JSON.stringify(
      { opts, warmup, loads, rows, samples: all, memory, reclaims },
      null,
      2,
    ),
  );
  const loadLines = Object.entries(loads).map(([k, v]) =>
    `- ${k}: machine load ${v.before} before, ${v.after} after`
  ).join("\n");
  const parentGrowth = Object.entries(memory).map(([name, list]) => {
    const steady = list.filter((x) => x.minute >= warmup);
    if (steady.length < 2) return "";
    const g = growers(steady[0].parts, steady[steady.length - 1].parts);
    return `\nParent memory that grew most, ${name} (MB, minute ${
      steady[0].minute
    } to ${steady[steady.length - 1].minute}):\n\n${
      g.map((x) => `- ${x.part}: ${x.from} to ${x.to} (+${x.gain})`).join("\n")
    }\n${
      growers(steady[0].deep ?? {}, steady[steady.length - 1].deep ?? {})
        .map((x) =>
          `- (browser window) ${
            x.part.replace(/^.*?browser\.xhtml\)\//, "")
          }: ${x.from} to ${x.to} (+${x.gain})`
        ).join("\n")
    }\n`;
  }).join("");
  const reclaimLines = Object.entries(reclaims).filter(([, p]) => p).map(
    ([name, p]) => {
      const r = reclaimSummary(p!);
      return `| ${name} | ${r.switchMs.join(" / ")} | ${
        r.navMs.join(" / ")
      } | ${r.ctrlTMs.join(" / ")} |`;
    },
  );
  const reclaimTable = reclaimLines.length
    ? `\nJust before / just after a memory minimisation (5 rounds, medians, ms):\n\n| Browser | Tab switch | Navigation | Ctrl+T |\n| --- | --- | --- | --- |\n${
      reclaimLines.join("\n")
    }\n`
    : "";
  await Deno.writeTextFile(
    path.join(out, "results.md"),
    `${table}\n\n${opts.minutes} min per browser, a sample every ${opts.every} min after a ${opts.idleSec} s idle pause, at most ${opts.cap} tabs per space${
      opts.spaces ? "" : " (one space only)"
    }${
      Object.keys(opts.prefs).length
        ? `, ${Object.keys(opts.prefs).length} prefs added (--prefs)`
        : ""
    }, trends from minute ${warmup} (warm-up before).\n\n${loadLines}\n${parentGrowth}${reclaimTable}`,
  );
  console.log(table);
  console.log(loadLines);
  console.log(parentGrowth);
  console.log(reclaimTable);
  return 0;
}

if (import.meta.main) Deno.exit(await main());
