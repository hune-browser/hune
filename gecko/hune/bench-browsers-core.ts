// SPDX-License-Identifier: MPL-2.0
//
// Logic of hune/bench-browsers.ts that needs no browser and no system access:
// options, discovery of the installed browsers (with injected paths), the
// local pages every browser is measured on, process-tree memory and CPU,
// statistics, the report and the data shaped for the site's compare page.
// Tested with hand-made samples (hune/bench-browsers_test.ts).

import { median, parseSamplerLine, type Proc } from "./perfmon_core.ts";

// ---------------------------------------------------------------- browsers

export type Engine = "gecko" | "chromium";

export interface BenchBrowser {
  id: string;
  label: string;
  engine: Engine;
  /** Executable file name. */
  exe: string;
  /** Standard install places, from the environment. */
  candidates: (env: (k: string) => string | undefined) => string[];
}

const join = (...p: (string | undefined)[]) =>
  p.every(Boolean) ? p.join("\\") : "";

const fromEnv = (
  env: (k: string) => string | undefined,
  rel: [string, string][],
): string[] => rel.map(([k, p]) => join(env(k), p)).filter(Boolean);

export const BENCH_BROWSERS: BenchBrowser[] = [
  {
    id: "hune",
    label: "Hune",
    engine: "gecko",
    exe: "hune.exe",
    candidates: (env) =>
      fromEnv(env, [
        ["LOCALAPPDATA", "Programs\\Hune\\hune.exe"],
        ["ProgramFiles", "Hune\\hune.exe"],
      ]),
  },
  {
    id: "zen",
    label: "Zen",
    engine: "gecko",
    exe: "zen.exe",
    candidates: (env) =>
      fromEnv(env, [
        ["ProgramFiles", "Zen Browser\\zen.exe"],
        ["LOCALAPPDATA", "Programs\\Zen Browser\\zen.exe"],
      ]),
  },
  {
    id: "firefox",
    label: "Firefox",
    engine: "gecko",
    exe: "firefox.exe",
    candidates: (env) =>
      fromEnv(env, [
        ["ProgramFiles", "Mozilla Firefox\\firefox.exe"],
        ["ProgramFiles(x86)", "Mozilla Firefox\\firefox.exe"],
      ]),
  },
  {
    id: "chrome",
    label: "Chrome",
    engine: "chromium",
    exe: "chrome.exe",
    candidates: (env) =>
      fromEnv(env, [
        ["ProgramFiles", "Google\\Chrome\\Application\\chrome.exe"],
        ["ProgramFiles(x86)", "Google\\Chrome\\Application\\chrome.exe"],
        ["LOCALAPPDATA", "Google\\Chrome\\Application\\chrome.exe"],
      ]),
  },
  {
    id: "edge",
    label: "Edge",
    engine: "chromium",
    exe: "msedge.exe",
    candidates: (env) =>
      fromEnv(env, [
        ["ProgramFiles(x86)", "Microsoft\\Edge\\Application\\msedge.exe"],
        ["ProgramFiles", "Microsoft\\Edge\\Application\\msedge.exe"],
      ]),
  },
  {
    id: "brave",
    label: "Brave",
    engine: "chromium",
    exe: "brave.exe",
    candidates: (env) =>
      fromEnv(env, [
        [
          "ProgramFiles",
          "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
        ],
        [
          "ProgramFiles(x86)",
          "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
        ],
        [
          "LOCALAPPDATA",
          "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
        ],
      ]),
  },
];

/** Browsers measured when --browsers is not given (Brave only when found). */
export const DEFAULT_BROWSERS = ["hune", "zen", "firefox", "chrome", "edge"];

export interface Request {
  id: string;
  /** An explicit exe (or Hune folder) for this browser. */
  path?: string;
}

export interface Found {
  id: string;
  label: string;
  engine: Engine;
  /** Null when not found. */
  exe: string | null;
  source: "given" | "standard" | "registry" | "none";
  note?: string;
}

export interface DiscoverDeps {
  env: (k: string) => string | undefined;
  exists: (file: string) => boolean;
  /** Default value of HKLM or HKCU "...\App Paths\<exe>", or null. */
  appPath: (exe: string) => string | null;
}

/** A Hune exe from a file, a folder, or a folder one level up. */
export function resolveHune(
  p: string,
  exists: (f: string) => boolean,
  subfolders: (dir: string) => string[] = () => [],
): string | null {
  const clean = p.replace(/[\\/]+$/, "");
  if (/\.exe$/i.test(clean)) return exists(clean) ? clean : null;
  if (exists(`${clean}\\hune.exe`)) return `${clean}\\hune.exe`;
  for (const sub of subfolders(clean)) {
    if (exists(`${clean}\\${sub}\\hune.exe`)) {
      return `${clean}\\${sub}\\hune.exe`;
    }
  }
  return null;
}

export function discover(
  requests: Request[],
  deps: DiscoverDeps & { subfolders?: (dir: string) => string[] },
): Found[] {
  return requests.map((r) => {
    const spec = BENCH_BROWSERS.find((b) => b.id === r.id);
    if (!spec) {
      return {
        id: r.id,
        label: r.id,
        engine: "gecko",
        exe: null,
        source: "none",
        note: `unknown browser "${r.id}" (known: ${
          BENCH_BROWSERS.map((b) => b.id).join(", ")
        })`,
      };
    }
    const base = { id: spec.id, label: spec.label, engine: spec.engine };
    if (r.path) {
      const exe = spec.id === "hune"
        ? resolveHune(r.path, deps.exists, deps.subfolders)
        : deps.exists(r.path)
        ? r.path
        : null;
      return exe ? { ...base, exe, source: "given" as const } : {
        ...base,
        exe: null,
        source: "none" as const,
        note: `${spec.label}: nothing at ${r.path}`,
      };
    }
    for (const c of spec.candidates(deps.env)) {
      if (deps.exists(c)) return { ...base, exe: c, source: "standard" };
    }
    const reg = deps.appPath(spec.exe);
    if (reg && deps.exists(reg)) {
      return { ...base, exe: reg, source: "registry" };
    }
    return {
      ...base,
      exe: null,
      source: "none",
      note: spec.id === "hune"
        ? "Hune not found: pass --hune <folder or hune.exe>"
        : `${spec.label} not found (standard folders and App Paths)`,
    };
  });
}

// ---------------------------------------------------------------- options

export interface Options {
  browsers: Request[];
  /** True when --browsers was given (Brave is then only used if listed). */
  explicit: boolean;
  rounds: number;
  quick: boolean;
  out: string;
  resume: string;
  yes: boolean;
  dryRun: boolean;
  help: boolean;
}

/** "hune=C:\\x\\hune.exe,zen,firefox": ids, each with an optional path. */
export function parseBrowsers(value: string): Request[] {
  const seen = new Set<string>();
  const out: Request[] = [];
  for (const part of value.split(",").map((s) => s.trim()).filter(Boolean)) {
    const i = part.indexOf("=");
    const id = (i < 0 ? part : part.slice(0, i)).trim().toLowerCase();
    const p = i < 0
      ? undefined
      : part.slice(i + 1).trim().replace(/^"|"$/g, "");
    if (!/^[a-z]+$/.test(id)) throw new Error(`--browsers: bad name "${part}"`);
    if (seen.has(id)) throw new Error(`--browsers: "${id}" twice`);
    seen.add(id);
    out.push(p ? { id, path: p } : { id });
  }
  if (!out.length) throw new Error("--browsers: no browser given");
  return out;
}

export function parseOptions(argv: string[]): Options {
  const val = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) {
      throw new Error(`${name} needs a value`);
    }
    return v;
  };
  const known = new Set([
    "--browsers",
    "--hune",
    "--rounds",
    "--quick",
    "--warm",
    "--out",
    "--resume",
    "--yes",
    "--dry-run",
    "--help",
  ]);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--") && !known.has(argv[i])) {
      throw new Error(`unknown option ${argv[i]}`);
    }
  }
  const quick = argv.includes("--quick");
  const roundsText = val("--rounds");
  const rounds = roundsText === undefined
    ? (quick ? 2 : 5)
    : Number(roundsText);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 50) {
    throw new Error("--rounds: a whole number from 1 to 50");
  }
  const listed = val("--browsers");
  const browsers = parseBrowsers(listed ?? DEFAULT_BROWSERS.join(","));
  const hune = val("--hune");
  if (hune) {
    const h = browsers.find((b) => b.id === "hune");
    if (h) h.path = hune;
    else if (!listed) browsers.unshift({ id: "hune", path: hune });
    else throw new Error("--hune given but hune is not in --browsers");
  }
  return {
    browsers,
    explicit: listed !== undefined,
    rounds,
    quick,
    out: val("--out") ?? "",
    resume: val("--resume") ?? "",
    yes: argv.includes("--yes"),
    dryRun: argv.includes("--dry-run"),
    help: argv.includes("--help"),
  };
}

/** Brave joins the default list only when it is installed. */
export function withOptionalBrave(
  requests: Request[],
  explicit: boolean,
  braveFound: boolean,
): Request[] {
  return !explicit && braveFound && !requests.some((r) => r.id === "brave")
    ? [...requests, { id: "brave" }]
    : requests;
}

export interface Timings {
  /** From the start page's load event to the idle reading. */
  idleMs: number;
  /** Window of the idle CPU measure, after the idle reading. */
  cpuMs: number;
  /** After the 10 tabs finished loading. */
  tabsSettleMs: number;
  /** Between two browser runs. */
  pauseMs: number;
  heavyLoads: number;
}

export function timings(quick: boolean): Timings {
  return quick
    ? {
      idleMs: 5_000,
      cpuMs: 10_000,
      tabsSettleMs: 4_000,
      pauseMs: 5_000,
      heavyLoads: 2,
    }
    : {
      idleMs: 15_000,
      cpuMs: 30_000,
      tabsSettleMs: 10_000,
      pauseMs: 20_000,
      heavyLoads: 3,
    };
}

// ---------------------------------------------------------------- launch

/** Quiet, comparable Gecko prefs, none of which changes speed or memory. */
export const NEUTRAL_PREFS: Record<string, string | number | boolean> = {
  "browser.shell.checkDefaultBrowser": false,
  "browser.startup.page": 0,
  "browser.startup.homepage_override.mstone": "ignore",
  "startup.homepage_welcome_url": "",
  "startup.homepage_welcome_url.additional": "",
  "datareporting.policy.dataSubmissionEnabled": false,
  "datareporting.policy.firstRunURL": "",
  "toolkit.telemetry.enabled": false,
  "toolkit.telemetry.reportingpolicy.firstRun": false,
  "app.update.auto": false,
  "app.update.enabled": false,
  "app.normandy.enabled": false,
  "browser.aboutwelcome.enabled": false,
  "browser.tabs.warnOnClose": false,
  "browser.warnOnQuit": false,
  "browser.sessionstore.resume_from_crash": false,
  "media.volume_scale": "0.0",
  "zen.welcome-screen.seen": true,
};

/** The command line of a Chromium browser: throwaway profile, no prompts. */
export function chromiumArgs(
  profile: string,
  url: string,
  width = 1440,
  height = 900,
): string[] {
  return [
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-default-apps",
    "--disable-domain-reliability",
    "--disable-client-side-phishing-detection",
    "--disable-search-engine-choice-screen",
    "--disable-features=Translate",
    "--metrics-recording-only",
    "--no-service-autorun",
    "--password-store=basic",
    "--noerrdialogs",
    "--hide-crash-restore-bubble",
    `--window-size=${width},${height}`,
    "--window-position=0,0",
    url,
  ];
}

/** DevToolsActivePort: port on line 1, browser websocket path on line 2. */
export function parseDevToolsPort(
  text: string,
): { port: number; path: string } | null {
  const [port, p] = text.split(/\r?\n/);
  const n = Number(port);
  if (!Number.isInteger(n) || n < 1 || !p?.startsWith("/")) return null;
  return { port: n, path: p.trim() };
}

// ---------------------------------------------------------------- pages

const PARA = "<p>Wind over the dunes, light and calm at dusk. ".repeat(12) +
  "</p>";

const svg = (hue: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${hue} 60% 70%)"/><path d="M0 140 Q80 90 160 130 T320 120 V180 H0Z" fill="hsl(${hue} 40% 50%)"/></svg>`;

/** Sends a measure to the loopback server under this run's token. */
const REPORT = `
  const run = new URLSearchParams(location.search).get("r") || "";
  const report = (name, body) => fetch("/b/" + name + "?r=" + encodeURIComponent(run),
    { method: "POST", body: JSON.stringify(body ?? {}), keepalive: true });
`;

const page = (title: string, body: string, script: string, head = "") =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title>${head}${body}<script>${REPORT}${script}</script>`;

export function startPage(): string {
  return page(
    "Start",
    `<p>${PARA}`,
    `addEventListener("load", () => report("start"));`,
  );
}

/** The page every one of the 10 tabs shows: text and a few small images. */
export function tabPage(): string {
  const images = Array.from(
    { length: 4 },
    (_, i) =>
      `<img alt="" src="data:image/svg+xml,${
        encodeURIComponent(svg(i * 70))
      }">`,
  ).join("");
  return page(
    "Tab",
    `<style>body{font:16px/1.6 system-ui;max-width:720px;margin:2em auto}</style><h1>Dunes</h1>${
      Array.from({ length: 5 }, () => PARA + images).join("")
    }`,
    `addEventListener("load", () => report("tab"));`,
  );
}

export const HEAVY_STATIC_NODES = 12_000;
export const HEAVY_SCRIPT_NODES = 3_000;

/** A big DOM and stylesheet, plus nodes added by a script and a forced layout. */
export function heavyPage(): string {
  const rules = Array.from(
    { length: 300 },
    (_, i) =>
      `.k${i}{padding:${i % 7}px;margin:${i % 5}px;border-radius:${
        i % 9
      }px;background:hsl(${
        i * 7 % 360
      } 50% 85%)}.k${i}:nth-child(odd)>span{color:hsl(${i * 3 % 360} 40% 30%)}`,
  ).join("");
  const nodes = Array.from(
    { length: HEAVY_STATIC_NODES / 3 },
    (_, i) => `<div class="k${i % 300}"><span>${i}</span><b>${i * 2}</b></div>`,
  ).join("");
  return page(
    "Heavy",
    `<div id=r>${nodes}</div>`,
    `
    const r = document.getElementById("r");
    for (let i = 0; i < ${HEAVY_SCRIPT_NODES}; i++) {
      const d = document.createElement("div");
      d.className = "k" + (i % 300);
      d.textContent = String(i);
      r.appendChild(d);
    }
    const h = r.offsetHeight;
    addEventListener("load", () => setTimeout(() => {
      const n = performance.getEntriesByType("navigation")[0];
      report("heavy", { load: n.loadEventEnd, dcl: n.domContentLoadedEventEnd, h });
    }, 0));`,
    `<style>body{margin:0;font:12px system-ui}${rules}</style>`,
  );
}

/** A long page scrolled by script for 3 s, one 40 px step a frame. */
export function longPage(): string {
  return page(
    "Long page",
    Array.from({ length: 400 }, (_, i) => `<div class=c>${i}</div>`).join(""),
    `
    addEventListener("load", () => setTimeout(() => {
      const times = [];
      const t0 = performance.now();
      const step = (t) => {
        times.push(t);
        window.scrollBy(0, 40);
        if (t - t0 < 3000) return requestAnimationFrame(step);
        const gaps = times.slice(1).map((x, i) => x - times[i]);
        const sorted = [...gaps].sort((a, b) => a - b);
        report("scroll", {
          frames: gaps.length,
          fps: 1000 * gaps.length / (times[times.length - 1] - times[0]),
          long: gaps.filter((g) => g > 33).length,
          p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
          y: scrollY,
        });
      };
      requestAnimationFrame(step);
    }, 1000));`,
    `<style>body{margin:0}.c{height:120px;margin:8px;border-radius:12px;background:linear-gradient(90deg,#e9d8c0,#c9a27e)}</style>`,
  );
}

/**
 * The micro-benchmark: fixed loops, no network, no randomness (a seeded
 * generator). `scale` shrinks the loops for tests. Returns milliseconds by
 * part, and a checksum that keeps the work from being removed.
 */
export const JS_BENCH = `
  const scale = typeof SCALE === "number" ? SCALE : 1;
  const n = (x) => Math.max(1, Math.floor(x * scale));
  const parts = {
    ints() { let s = 0; for (let i = 0; i < n(3e7); i++) s = (s + i * 3) | 0; return s; },
    floats() { let s = 0; for (let i = 1; i < n(3e6); i++) s += Math.sin(i) * Math.sqrt(i); return Math.round(s); },
    arrays() { const a = []; for (let i = 0; i < n(1e6); i++) a.push(i * 2); return a.reduce((x, y) => (x + y) | 0, 0); },
    objects() { const a = []; for (let i = 0; i < n(5e5); i++) a.push({ id: i, v: i % 7 }); let s = 0; for (const o of a) s += o.v; return s; },
    strings() { const a = []; for (let i = 0; i < n(2e5); i++) a.push("item" + i); return a.join(",").indexOf("item" + (n(2e5) - 1)); },
    sort() { let x = 12345; const a = []; for (let i = 0; i < n(2e5); i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a.push(x); } a.sort((p, q) => p - q); return a[0] % 1000; },
    maps() { const m = new Map(); for (let i = 0; i < n(3e5); i++) m.set("k" + i, i); let s = 0; for (let i = 0; i < n(3e5); i++) s += m.get("k" + i); return s % 1000003; },
  };
  const once = () => {
    const ms = {};
    let sink = 0;
    for (const [k, f] of Object.entries(parts)) {
      const t = performance.now();
      sink = (sink + f()) | 0;
      ms[k] = performance.now() - t;
    }
    return { ms, sink, total: Object.values(ms).reduce((a, b) => a + b, 0) };
  };
  once();
  const runs = [once(), once(), once()].sort((a, b) => a.total - b.total);
  const mid = runs[1];
  return { total: mid.total, parts: mid.ms, sink: mid.sink, runs: runs.map((r) => r.total) };
`;

export function jsPage(): string {
  return page(
    "JS bench",
    "<p>JS bench",
    `addEventListener("load", () => setTimeout(() => {
      const result = (() => { ${JS_BENCH} })();
      report("js", result);
    }, 500));`,
  );
}

export const PAGES: Record<string, () => string> = {
  "/start": startPage,
  "/tab": tabPage,
  "/heavy": heavyPage,
  "/long": longPage,
  "/js": jsPage,
};

// ---------------------------------------------------------------- processes

/**
 * One reading of every process: "P <ms> <rows>" (counters, parsed by
 * perfmon_core) and "C <json>" (command lines of the browsers' processes).
 */
export function snapshotScript(exeNames: string[]): string {
  const exes = exeNames.map((n) => `'${n.toLowerCase()}'`).join(",");
  return `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$exes = @(${exes})
$p = Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property Name,IDProcess,CreatingProcessID,WorkingSetPrivate,PageFileBytes,PercentProcessorTime,Timestamp_Sys100NS
$rows = New-Object System.Collections.Generic.List[string]
foreach ($i in $p) {
  if ($i.IDProcess -eq 0 -or $i.Name -eq '_Total') { continue }
  $n = $i.Name -replace '#\\d+$',''
  $rows.Add(('{0},{1},{2},{3},{4},{5},{6}' -f $i.IDProcess,$i.CreatingProcessID,$n,$i.WorkingSetPrivate,$i.PageFileBytes,$i.PercentProcessorTime,$i.Timestamp_Sys100NS))
}
$cmds = @{}
foreach ($w in (Get-CimInstance Win32_Process -Property ProcessId,Name,CommandLine)) {
  if ($exes -contains $w.Name.ToLower()) { $cmds["$($w.ProcessId)"] = [string]$w.CommandLine }
}
'C ' + ($cmds | ConvertTo-Json -Compress)
'P ' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ' ' + ($rows -join ';')`;
}

export interface Snapshot {
  procs: Proc[];
  cmds: Map<number, string>;
  /** Wall clock, ms since the epoch. */
  t: number;
}

export function parseSnapshot(text: string): Snapshot | null {
  let procs: Proc[] | null = null;
  let t = 0;
  const cmds = new Map<number, string>();
  for (const line of text.split(/\r?\n/)) {
    const l = parseSamplerLine(line.trim());
    if (!l) continue;
    if (l.kind === "tick") {
      procs = l.tick.procs;
      t = l.tick.t;
    } else for (const [k, v] of l.cmds) cmds.set(k, v);
  }
  return procs ? { procs, cmds, t } : null;
}

const norm = (s: string) => s.toLowerCase().replaceAll("/", "\\");

/**
 * The pids of one launched browser: the process the bench started, any
 * process whose command line holds this run's throwaway profile folder (a
 * launcher that handed over, a relaunched main process), and all their
 * descendants whatever their name (GPU, utility, crashpad, content).
 * `rootName`: the root's image name, lower case, without ".exe".
 */
export function treePids(
  snap: Snapshot,
  rootPid: number,
  marker: string,
  rootName?: string,
): number[] {
  const m = norm(marker);
  const children = new Map<number, number[]>();
  for (const p of snap.procs) {
    if (p.ppid === p.pid) continue;
    const l = children.get(p.ppid) ?? [];
    l.push(p.pid);
    children.set(p.ppid, l);
  }
  const roots = new Set<number>();
  const alive = new Set(snap.procs.map((p) => p.pid));
  // The root counts only under its own image name: a pid is reused once the
  // process is gone, and the bench never touches a stranger.
  const root = snap.procs.find((p) => p.pid === rootPid);
  if (root && (!rootName || root.name === rootName.toLowerCase())) {
    roots.add(rootPid);
  }
  if (m) {
    for (const [pid, cmd] of snap.cmds) {
      if (alive.has(pid) && norm(cmd).includes(m)) roots.add(pid);
    }
  }
  const seen = new Set<number>();
  const queue = [...roots];
  while (queue.length) {
    const pid = queue.pop()!;
    if (seen.has(pid)) continue;
    seen.add(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return [...seen].sort((a, b) => a - b);
}

/** Process count and summed private working set (MB) of these pids. */
export function treeMemory(
  snap: Snapshot,
  pids: number[],
): { processes: number; mb: number } {
  const set = new Set(pids);
  let bytes = 0, count = 0;
  for (const p of snap.procs) {
    if (!set.has(p.pid)) continue;
    bytes += p.ws;
    count++;
  }
  return { processes: count, mb: Math.round(bytes / 1048576) };
}

/**
 * CPU time of the tree between two readings, in percent of one core. A
 * process that appeared in between counts from zero; one that exited
 * between the readings is not seen (an idle browser does not exit any).
 */
export function treeCpuPercent(
  before: Snapshot,
  after: Snapshot,
  pidsBefore: number[],
  pidsAfter: number[],
): number | null {
  const was = new Map(
    before.procs.filter((p) => pidsBefore.includes(p.pid)).map((
      p,
    ) => [p.pid, p]),
  );
  const nowProcs = after.procs.filter((p) => pidsAfter.includes(p.pid));
  if (!nowProcs.length || !before.procs.length) return null;
  const elapsed = after.procs[0].ts - before.procs[0].ts;
  if (!(elapsed > 0)) return null;
  let used = 0;
  for (const p of nowProcs) {
    const b = was.get(p.pid);
    used += b && p.cpu >= b.cpu ? p.cpu - b.cpu : b ? 0 : p.cpu;
  }
  return Math.round((used / elapsed) * 1000) / 10;
}

// ---------------------------------------------------------------- results

export const METRICS = [
  {
    id: "startMs",
    label: "Start to first page loaded",
    unit: "ms",
    better: "lower",
  },
  {
    id: "idleProcesses",
    label: "Idle processes",
    unit: "processes",
    better: "lower",
  },
  { id: "idleMB", label: "Idle memory", unit: "MB", better: "lower" },
  {
    id: "idleCpuPct",
    label: "Idle CPU (one core)",
    unit: "%",
    better: "lower",
  },
  {
    id: "tenTabsProcesses",
    label: "Processes, 10 tabs",
    unit: "processes",
    better: "lower",
  },
  { id: "tenTabsMB", label: "Memory, 10 tabs", unit: "MB", better: "lower" },
  { id: "loadMs", label: "Heavy page load event", unit: "ms", better: "lower" },
  {
    id: "scrollFps",
    label: "Scroll frame rate",
    unit: "fps",
    better: "higher",
  },
  {
    id: "longFrames",
    label: "Scroll long frames (over 33 ms)",
    unit: "frames",
    better: "lower",
  },
  { id: "jsMs", label: "JS micro-benchmark", unit: "ms", better: "lower" },
] as const;

export type MetricId = (typeof METRICS)[number]["id"];
export type Values = Partial<Record<MetricId, number>>;

export interface RunRecord {
  round: number;
  ok: boolean;
  values: Values;
  /** Raw per-run detail (parts of the JS bench, frame p95, tabs loaded...). */
  extra?: Record<string, unknown>;
  error?: string;
  at: string;
}

export interface BrowserInfo {
  label: string;
  engine: Engine;
  exe: string;
  version: string;
}

export interface Results {
  version: 1;
  startedAt: string;
  options: { rounds: number; quick: boolean; timings: Timings };
  machine: Record<string, unknown>;
  browsers: Record<string, BrowserInfo>;
  runs: Record<string, RunRecord[]>;
  notes: string[];
}

export interface Summary {
  median: number;
  min: number;
  max: number;
  n: number;
}

export function summarize(xs: number[]): Summary | null {
  const v = xs.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  const r = (x: number) => Math.round(x * 10) / 10;
  return {
    median: r(median(v)),
    min: r(Math.min(...v)),
    max: r(Math.max(...v)),
    n: v.length,
  };
}

export function summaryOf(
  runs: RunRecord[],
  metric: MetricId,
): Summary | null {
  return summarize(
    runs.map((r) => r.values[metric])
      .filter((x): x is number => typeof x === "number"),
  );
}

/** Rounds already measured (to resume a run). */
export function doneRounds(results: Results, id: string): Set<number> {
  return new Set(
    (results.runs[id] ?? []).filter((r) => r.ok).map((r) => r.round),
  );
}

/** One browser's rounds, in the order they should run: rotated per round. */
export function roundOrder(ids: string[], round: number): string[] {
  if (!ids.length) return [];
  const k = (round - 1) % ids.length;
  return [...ids.slice(k), ...ids.slice(0, k)];
}

export interface SiteRow {
  browser: string;
  version: string;
  metric: string;
  median: number;
  unit: string;
  min: number;
  max: number;
  rounds: number;
}

/** The data of the site's /compare page: one flat row per browser and metric. */
export function siteData(results: Results): {
  generated: string;
  machine: { os: unknown; cpu: unknown; ramGB: unknown };
  metrics: { id: string; label: string; unit: string; better: string }[];
  rows: SiteRow[];
} {
  const rows: SiteRow[] = [];
  for (const [id, info] of Object.entries(results.browsers)) {
    for (const m of METRICS) {
      const s = summaryOf(results.runs[id] ?? [], m.id);
      if (!s) continue;
      rows.push({
        browser: info.label,
        version: info.version,
        metric: m.id,
        median: s.median,
        unit: m.unit,
        min: s.min,
        max: s.max,
        rounds: s.n,
      });
    }
  }
  const mc = results.machine;
  return {
    generated: results.startedAt,
    machine: { os: mc.os, cpu: mc.cpu, ramGB: mc.ramGB },
    metrics: METRICS.map((m) => ({
      id: m.id,
      label: m.label,
      unit: m.unit,
      better: m.better,
    })),
    rows,
  };
}

/** The markdown table: one row per metric, one column per browser. */
export function renderMarkdown(results: Results): string {
  const ids = Object.keys(results.browsers);
  const head = [
    "Metric",
    ...ids.map((i) => {
      const b = results.browsers[i];
      return `${b.label} ${b.version}`;
    }),
  ];
  const lines = [
    `# Browser benchmark, ${results.startedAt}`,
    "",
    `Machine: ${results.machine.cpu ?? "?"}, ${
      results.machine.ramGB ?? "?"
    } GB, ${results.machine.os ?? "?"}. Rounds: ${results.options.rounds}${
      results.options.quick ? " (quick)" : ""
    }.`,
    "Each cell: median (min to max) over the rounds that measured it. Same local pages, same method, one throwaway profile per run.",
    "",
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
  ];
  for (const m of METRICS) {
    const cells = ids.map((id) => {
      const s = summaryOf(results.runs[id] ?? [], m.id);
      if (!s) return "n/a";
      return s.n > 1 ? `${s.median} (${s.min} to ${s.max})` : String(s.median);
    });
    lines.push(
      `| ${m.label} (${m.unit}, ${m.better} is better) | ${
        cells.join(" | ")
      } |`,
    );
  }
  const failed = Object.entries(results.runs).flatMap(([id, runs]) =>
    runs.filter((r) => !r.ok).map((r) =>
      `- ${results.browsers[id]?.label ?? id}, round ${r.round}: ${
        r.error ?? "failed"
      }`
    )
  );
  if (failed.length) lines.push("", "Failed rounds:", ...failed);
  if (results.notes.length) {
    lines.push(
      "",
      "Notes:",
      ...results.notes.map((n) => `- ${n}`),
    );
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------- cleanup

/**
 * The folders this run created. Only a registered folder, inside the system
 * temp folder, is ever deleted.
 */
export class PathRegistry {
  #paths = new Set<string>();
  constructor(private tempRoot: string) {}

  add(p: string): string {
    this.#paths.add(p);
    return p;
  }

  has(p: string): boolean {
    return this.#paths.has(p);
  }

  mayDelete(p: string): boolean {
    const n = (s: string) =>
      s.replaceAll("\\", "/").toLowerCase().replace(/\/+$/, "");
    const root = n(this.tempRoot);
    return this.#paths.has(p) && root.length > 3 && n(p).startsWith(root + "/");
  }

  /** Deletes what is registered and allowed; returns what could not go. */
  cleanup(remove: (p: string) => void): string[] {
    const left: string[] = [];
    for (const p of [...this.#paths]) {
      if (!this.mayDelete(p)) {
        left.push(p);
        continue;
      }
      try {
        remove(p);
        this.#paths.delete(p);
      } catch {
        left.push(p);
      }
    }
    return left;
  }
}

/** "(Default)    REG_SZ    C:\path\x.exe" from `reg query ... /ve`. */
export function parseRegDefault(text: string): string | null {
  const m = text.match(/^\s*\(Default\)\s+REG_SZ\s+(.+?)\s*$/im);
  return m ? m[1].replace(/^"|"$/g, "") : null;
}

/** The image name of an exe path as the process list shows it. */
export function imageName(exe: string): string {
  return exe.split(/[\\/]/).pop()!.replace(/\.exe$/i, "").toLowerCase();
}
