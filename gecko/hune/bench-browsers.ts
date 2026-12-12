// SPDX-License-Identifier: MPL-2.0
//
// The same bench on Hune, Zen, Firefox, Chrome, Edge (and Brave when it is
// installed), on this PC, with the same local hand-made pages and the same
// method (docs/bench-browsers.md). Gecko browsers are driven through
// Marionette, Chromium browsers through the DevTools protocol; every measure
// that is not a process count or memory is taken by the page itself and sent
// to a loopback server, so both engines are timed the same way.
//
//   deno run -A hune/bench-browsers.ts --hune <folder or hune.exe>
//       [--browsers hune=<path>,zen,firefox,chrome,edge,brave]
//       [--rounds 5] [--quick] [--out <dir>] [--resume <dir>]
//       [--yes] [--dry-run]
//
// It opens real windows: do not use the PC while it runs. Each run uses a
// throwaway profile in a temporary home (launchHune); only the processes it
// started are stopped, and every folder it made is deleted.

import * as path from "@std/path";
import {
  cleanupSandboxes,
  endGuard,
  launchHune,
  startGuard,
} from "./qa-sandbox.ts";
import { ROOT, start as qaStart } from "./qa-core.ts";
import {
  BASE_PREFS,
  chrome,
  close,
  sleep,
  withTimeout,
} from "./autotest-browser.ts";
import {
  BENCH_BROWSERS,
  type BrowserInfo,
  chromiumArgs,
  discover,
  doneRounds,
  type Found,
  imageName,
  NEUTRAL_PREFS,
  type Options,
  PAGES,
  parseDevToolsPort,
  parseOptions,
  parseRegDefault,
  parseSnapshot,
  PathRegistry,
  renderMarkdown,
  type Results,
  roundOrder,
  type RunRecord,
  siteData,
  type Snapshot,
  snapshotScript,
  timings,
  treeCpuPercent,
  treeMemory,
  treePids,
  type Values,
  withOptionalBrave,
} from "./bench-browsers-core.ts";
import { median } from "./perfmon_core.ts";

const USAGE =
  `deno run -A hune/bench-browsers.ts --hune <folder or hune.exe> [options]

  --hune <path>       the Hune build (a folder with hune.exe, or hune.exe)
  --browsers <list>   hune=<path>,zen,firefox,chrome,edge,brave (paths optional;
                      default: hune, zen, firefox, chrome, edge, brave if found)
  --rounds <n>        rounds per browser (default 5, 2 with --quick)
  --quick             2 rounds and shorter waits (a smoke run, not a result)
  --warm              normal-use figures: each run first starts the browser for 90 s
                      on its throwaway profile (the one-time first-run job), quits,
                      then measures on that same profile (issue #75)
  --out <dir>         result folder (default _dist/bench-browsers/<timestamp>)
  --resume <dir>      continue a run: rounds already measured are skipped
  --yes               do not wait 10 s after the warning
  --dry-run           find the browsers and print the plan; start nothing
`;

// ---------------------------------------------------------------- system

async function powershell(script: string, ms = 60_000): Promise<string> {
  const bytes = new Uint8Array(script.length * 2);
  for (let i = 0; i < script.length; i++) {
    bytes[2 * i] = script.charCodeAt(i) & 255;
    bytes[2 * i + 1] = script.charCodeAt(i) >> 8;
  }
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const child = new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-EncodedCommand", btoa(bin)],
    stdout: "piped",
    stderr: "null",
  }).spawn();
  const timer = setTimeout(() => {
    try {
      child.kill();
    } catch { /* gone */ }
  }, ms);
  const out = await child.output();
  clearTimeout(timer);
  return new TextDecoder().decode(out.stdout);
}

async function appPath(exe: string): Promise<string | null> {
  for (const hive of ["HKLM", "HKCU"]) {
    try {
      const o = await new Deno.Command("reg", {
        args: [
          "query",
          `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`,
          "/ve",
        ],
        stdout: "piped",
        stderr: "null",
      }).output();
      const v = parseRegDefault(new TextDecoder().decode(o.stdout));
      if (v) return v;
    } catch { /* not there */ }
  }
  return null;
}

const exists = (f: string) => {
  try {
    return Deno.statSync(f).isFile;
  } catch {
    return false;
  }
};

async function find(options: Options): Promise<Found[]> {
  const env = (k: string) => Deno.env.get(k);
  // Registry answers are read ahead: discover() is synchronous.
  const reg = new Map<string, string | null>();
  for (const b of BENCH_BROWSERS) reg.set(b.exe, await appPath(b.exe));
  const deps = {
    env,
    exists,
    appPath: (exe: string) => reg.get(exe) ?? null,
    subfolders: (dir: string) => {
      try {
        return [...Deno.readDirSync(dir)].filter((e) => e.isDirectory).map((
          e,
        ) => e.name);
      } catch {
        return [];
      }
    },
  };
  const brave = discover([{ id: "brave" }], deps)[0].exe !== null;
  return discover(
    withOptionalBrave(options.browsers, options.explicit, brave),
    deps,
  );
}

async function machineInfo(exes: string[]): Promise<{
  machine: Record<string, unknown>;
  versions: Record<string, string>;
}> {
  const list = exes.map((e) => `'${e.replaceAll("'", "''")}'`).join(",");
  const text = await powershell(`
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$cs = Get-CimInstance Win32_ComputerSystem
$gpu = (Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join '; '
$bat = Get-CimInstance Win32_Battery | Select-Object -First 1
$v = @{}
foreach ($e in @(${list})) { $v[$e] = [string](Get-Item -LiteralPath $e).VersionInfo.ProductVersion }
@{
  machine = @{
    os = "$($os.Caption) $($os.Version)"
    cpu = $cpu.Name.Trim()
    cores = $cpu.NumberOfLogicalProcessors
    ramGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
    gpu = $gpu
    battery = [bool]$bat
    onAC = if ($bat) { $bat.BatteryStatus -eq 2 } else { $null }
  }
  versions = $v
} | ConvertTo-Json -Compress -Depth 4`);
  try {
    return JSON.parse(text.trim());
  } catch {
    return { machine: { note: "machine info unreadable" }, versions: {} };
  }
}

const NAMES = [
  ...BENCH_BROWSERS.map((b) => b.exe),
  "msedgewebview2.exe",
  "firefox.exe",
];

export async function takeSnapshot(): Promise<Snapshot> {
  for (let i = 0; i < 3; i++) {
    const s = parseSnapshot(await powershell(snapshotScript(NAMES)));
    if (s && s.procs.length) return s;
    await sleep(1000);
  }
  throw new Error("the process list could not be read");
}

async function taskkill(pids: number[]): Promise<void> {
  for (const pid of pids) {
    try {
      await new Deno.Command("taskkill", {
        args: ["/PID", String(pid), "/F"],
        stdout: "null",
        stderr: "null",
      }).output();
    } catch { /* gone */ }
  }
}

// ---------------------------------------------------------------- server

interface Beacon {
  name: string;
  run: string;
  t: number;
  // deno-lint-ignore no-explicit-any
  body: Record<string, any>;
}

export function benchServer() {
  const beacons: Beacon[] = [];
  const html = new Map(Object.entries(PAGES).map(([p, f]) => [p, f()]));
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    async (req) => {
      const u = new URL(req.url);
      if (req.method === "POST" && u.pathname.startsWith("/b/")) {
        const body = await req.json().catch(() => ({}));
        beacons.push({
          name: u.pathname.slice(3),
          run: u.searchParams.get("r") ?? "",
          t: Date.now(),
          body,
        });
        return new Response(null, { status: 204 });
      }
      const page = html.get(u.pathname);
      if (!page) return new Response("", { status: 404 });
      return new Response(page, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    },
  );
  return {
    base: `http://127.0.0.1:${server.addr.port}`,
    /** The first `count` beacons of this run and name; throws on timeout. */
    async wait(run: string, name: string, count: number, ms: number) {
      const end = Date.now() + ms;
      for (;;) {
        const got = beacons.filter((b) => b.run === run && b.name === name);
        if (got.length >= count) return got.slice(0, count);
        if (Date.now() > end) {
          throw new Error(`${name}: ${got.length} of ${count} after ${ms} ms`);
        }
        await sleep(20);
      }
    },
    count: (run: string, name: string) =>
      beacons.filter((b) => b.run === run && b.name === name).length,
    close: () => server.shutdown(),
  };
}

type Site = ReturnType<typeof benchServer>;

// ---------------------------------------------------------------- drivers

interface Driver {
  pid: number;
  exeName: string;
  profile: string;
  /** ms since the epoch, before the process was started. */
  startedAt: number;
  openTab(url: string, foreground: boolean): Promise<void>;
  /** Closes every tab the bench opened except the start page. */
  closeMeasured(base: string): Promise<void>;
  tabCount(): Promise<number>;
  /** Asks the browser to quit, then stops what is left of its tree. */
  quit(): Promise<void>;
}

async function stopLeftovers(d: Pick<Driver, "pid" | "profile" | "exeName">) {
  try {
    const snap = await takeSnapshot();
    const left = treePids(snap, d.pid, d.profile, d.exeName);
    if (left.length) await taskkill(left);
  } catch { /* the process list is gone: nothing to stop */ }
}

const WARM = Deno.args.includes("--warm");
const WARM_MS = 90_000;

/** Starts the browser once on the profile, lets its first-run job finish, stops it. */
async function warmUp(f: Found, profile: string): Promise<void> {
  if (f.engine === "gecko") {
    const w = await qaStart("", {
      profile,
      prefs: { ...(f.id === "hune" ? BASE_PREFS : {}), ...NEUTRAL_PREFS },
      headed: true,
      args: ["about:blank"],
      exe: f.exe!,
    });
    await sleep(WARM_MS);
    await close(w);
    await stopLeftovers({
      pid: w.child.pid,
      profile,
      exeName: imageName(f.exe!),
    });
    return;
  }
  const { child } = launchHune(f.exe!, {
    args: chromiumArgs(profile, "about:blank"),
  });
  await sleep(WARM_MS);
  await stopLeftovers({
    pid: child.pid,
    profile,
    exeName: imageName(f.exe!),
  });
  await sleep(2_000);
  try {
    Deno.removeSync(path.join(profile, "DevToolsActivePort"));
  } catch { /* none written */ }
}

async function launchGecko(
  f: Found,
  reg: PathRegistry,
  startUrl: string,
): Promise<Driver> {
  const profile = reg.add(
    Deno.makeTempDirSync({ prefix: "hune-bench-profile-" }),
  );
  if (WARM) await warmUp(f, profile);
  const s = await qaStart("", {
    profile,
    prefs: { ...(f.id === "hune" ? BASE_PREFS : {}), ...NEUTRAL_PREFS },
    headed: true,
    // Zen opens an external URL given on the command line in its Little Zen
    // window, which is not the browser's normal window: start it blank and
    // load the page through Marionette instead (its start time then includes
    // that connection, so it is not comparable with the others').
    args: f.id === "zen" ? [] : [startUrl],
    exe: f.exe!,
  });
  if (f.id === "zen") {
    await chrome(
      s.m,
      `gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
       return true;`,
      [startUrl],
    );
  }
  const d: Driver = {
    pid: s.child.pid,
    exeName: imageName(f.exe!),
    profile,
    startedAt: s.started,
    async openTab(url, foreground) {
      await chrome(
        s.m,
        `const t = gBrowser.addTrustedTab(arguments[0], { inBackground: !arguments[1] });
         if (arguments[1]) gBrowser.selectedTab = t;
         return true;`,
        [url, foreground],
      );
    },
    async closeMeasured(base) {
      await chrome(
        s.m,
        `for (const t of [...gBrowser.tabs]) {
           const u = t.linkedBrowser.currentURI.spec;
           if (u.startsWith(arguments[0] + "/") && !u.startsWith(arguments[0] + "/start")) gBrowser.removeTab(t);
         }
         return true;`,
        [base],
      );
    },
    tabCount: () => chrome<number>(s.m, "return gBrowser.tabs.length;"),
    async quit() {
      await close(s);
      await stopLeftovers(d);
    },
  };
  return d;
}

class Cdp {
  #ws: WebSocket;
  #id = 0;
  #pending = new Map<number, {
    ok: (v: unknown) => void;
    no: (e: Error) => void;
  }>();

  private constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      const p = this.#pending.get(m.id);
      if (!p) return;
      this.#pending.delete(m.id);
      if (m.error) p.no(new Error(`${m.error.message}`));
      else p.ok(m.result);
    };
    ws.onclose = () => {
      for (const p of this.#pending.values()) {
        p.no(new Error("DevTools closed"));
      }
      this.#pending.clear();
    };
  }

  static connect(url: string): Promise<Cdp> {
    return new Promise((ok, no) => {
      const ws = new WebSocket(url);
      ws.onopen = () => ok(new Cdp(ws));
      ws.onerror = () => no(new Error(`DevTools websocket refused: ${url}`));
    });
  }

  send(
    method: string,
    params: Record<string, unknown> = {},
    ms = 20_000,
    // deno-lint-ignore no-explicit-any
  ): Promise<any> {
    const id = ++this.#id;
    return withTimeout(
      new Promise((ok, no) => {
        this.#pending.set(id, { ok, no });
        this.#ws.send(JSON.stringify({ id, method, params }));
      }),
      ms,
      method,
    );
  }

  close(): void {
    try {
      this.#ws.close();
    } catch { /* closed */ }
  }
}

async function launchChromium(
  f: Found,
  reg: PathRegistry,
  startUrl: string,
): Promise<Driver> {
  const profile = reg.add(
    Deno.makeTempDirSync({ prefix: "hune-bench-profile-" }),
  );
  if (WARM) await warmUp(f, profile);
  const startedAt = Date.now();
  const { child } = launchHune(f.exe!, {
    args: chromiumArgs(profile, startUrl),
  });
  const d: Driver = {
    pid: child.pid,
    exeName: imageName(f.exe!),
    profile,
    startedAt,
    openTab: () => Promise.reject(new Error("not connected")),
    closeMeasured: () => Promise.resolve(),
    tabCount: () => Promise.resolve(0),
    quit: () => Promise.resolve(),
  };
  let cdp: Cdp | null = null;
  const stop = async () => {
    cdp?.close();
    try {
      await withTimeout(child.status, 20_000, "exit");
    } catch { /* still running: stopped below */ }
    await stopLeftovers(d);
  };
  d.quit = async () => {
    try {
      await cdp?.send("Browser.close", {}, 10_000);
    } catch { /* the connection drops as it quits */ }
    await stop();
  };
  try {
    let ws: { port: number; path: string } | null = null;
    for (let i = 0; i < 600 && !ws; i++) {
      try {
        ws = parseDevToolsPort(
          Deno.readTextFileSync(path.join(profile, "DevToolsActivePort")),
        );
      } catch { /* not written yet */ }
      if (!ws) await sleep(100);
    }
    if (!ws) throw new Error("DevToolsActivePort never appeared");
    cdp = await Cdp.connect(`ws://127.0.0.1:${ws.port}${ws.path}`);
    const c = cdp;
    d.openTab = async (url, foreground) => {
      const r = await c.send("Target.createTarget", {
        url,
        background: !foreground,
      });
      if (foreground) {
        await c.send("Target.activateTarget", { targetId: r.targetId });
      }
    };
    d.closeMeasured = async (base) => {
      const { targetInfos } = await c.send("Target.getTargets");
      for (
        const t of targetInfos as {
          type: string;
          url: string;
          targetId: string;
        }[]
      ) {
        if (
          t.type === "page" && t.url.startsWith(base + "/") &&
          !t.url.startsWith(base + "/start")
        ) {
          await c.send("Target.closeTarget", { targetId: t.targetId });
        }
      }
    };
    d.tabCount = async () =>
      ((await c.send("Target.getTargets")).targetInfos as { type: string }[])
        .filter((t) => t.type === "page").length;
    return d;
  } catch (e) {
    await stop();
    throw e;
  }
}

// ---------------------------------------------------------------- one run

interface Context {
  site: Site;
  reg: PathRegistry;
  t: ReturnType<typeof timings>;
  current: Driver | null;
}

async function measureRun(
  f: Found,
  round: number,
  ctx: Context,
): Promise<{ values: Values; extra: Record<string, unknown> }> {
  const token = `${f.id}-r${round}-${Date.now().toString(36)}`;
  const url = (p: string, q = "") => `${ctx.site.base}${p}?r=${token}${q}`;
  const values: Values = {};
  const extra: Record<string, unknown> = {};
  const t = ctx.t;
  let d: Driver | null = null;
  const tree = async () => {
    const snap = await takeSnapshot();
    return { snap, pids: treePids(snap, d!.pid, d!.profile, d!.exeName) };
  };
  try {
    d = f.engine === "gecko"
      ? await launchGecko(f, ctx.reg, url("/start"))
      : await launchChromium(f, ctx.reg, url("/start"));
    ctx.current = d;
    const [first] = await ctx.site.wait(token, "start", 1, 90_000);
    values.startMs = first.t - d.startedAt;
    extra.tabsAtStart = await d.tabCount();

    await sleep(Math.max(0, t.idleMs - (Date.now() - first.t)));
    const a = await tree();
    if (!a.pids.length) {
      throw new Error("the browser's process tree was not found");
    }
    const idle = treeMemory(a.snap, a.pids);
    values.idleProcesses = idle.processes;
    values.idleMB = idle.mb;
    await sleep(t.cpuMs);
    const b = await tree();
    const cpu = treeCpuPercent(a.snap, b.snap, a.pids, b.pids);
    if (cpu !== null) values.idleCpuPct = cpu;

    for (let i = 0; i < 10; i++) await d.openTab(url("/tab", `&n=${i}`), false);
    try {
      await ctx.site.wait(token, "tab", 10, 60_000);
    } catch { /* counted below */ }
    extra.tabsLoaded = ctx.site.count(token, "tab");
    await sleep(t.tabsSettleMs);
    const c = await tree();
    const ten = treeMemory(c.snap, c.pids);
    values.tenTabsProcesses = ten.processes;
    values.tenTabsMB = ten.mb;
    await d.closeMeasured(ctx.site.base);
    await sleep(2_000);

    const loads: number[] = [];
    for (let k = 0; k < t.heavyLoads; k++) {
      await d.openTab(url("/heavy", `&k=${k}`), true);
      const got = await ctx.site.wait(token, "heavy", k + 1, 90_000);
      loads.push(Number(got[k].body.load));
      await d.closeMeasured(ctx.site.base);
      await sleep(1_000);
    }
    values.loadMs = Math.round(median(loads));
    extra.loads = loads;

    await d.openTab(url("/long"), true);
    const [scroll] = await ctx.site.wait(token, "scroll", 1, 60_000);
    values.scrollFps = Math.round(Number(scroll.body.fps) * 10) / 10;
    values.longFrames = Number(scroll.body.long);
    extra.scroll = scroll.body;
    await d.closeMeasured(ctx.site.base);
    await sleep(1_000);

    await d.openTab(url("/js"), true);
    const [js] = await ctx.site.wait(token, "js", 1, 180_000);
    values.jsMs = Math.round(Number(js.body.total));
    extra.js = js.body;
  } finally {
    if (d) {
      try {
        await d.quit();
      } catch { /* stopLeftovers ran, or the process is gone */ }
    }
    ctx.current = null;
    cleanupSandboxes();
    ctx.reg.cleanup((p) => Deno.removeSync(p, { recursive: true }));
  }
  return { values, extra };
}

// ---------------------------------------------------------------- main

function stamp(): string {
  return new Date().toISOString().replace(/\.\d+Z$/, "").replaceAll(":", "-");
}

function plan(found: Found[], versions: Record<string, string>, o: Options) {
  const t = timings(o.quick);
  console.log("Browsers:");
  for (const f of found) {
    console.log(
      f.exe
        ? `  ${f.label.padEnd(8)} ${
          (versions[f.exe] ?? "?").padEnd(16)
        } ${f.exe} (${f.source})`
        : `  ${f.label.padEnd(8)} skipped: ${f.note}`,
    );
  }
  const n = found.filter((f) => f.exe).length;
  const runSec = (t.idleMs + t.cpuMs + t.tabsSettleMs) / 1000 + 90;
  const total = Math.round((n * o.rounds * (runSec + t.pauseMs / 1000)) / 60);
  console.log(
    `Rounds: ${o.rounds}${
      o.quick ? " (quick)" : ""
    }, ${n} browsers, about ${total} min.`,
  );
  console.log(
    `Idle ${t.idleMs / 1000} s, CPU window ${
      t.cpuMs / 1000
    } s, 10 tabs settle ${t.tabsSettleMs / 1000} s, pause ${
      t.pauseMs / 1000
    } s.`,
  );
}

function save(dir: string, results: Results): void {
  Deno.mkdirSync(dir, { recursive: true });
  const write = (name: string, text: string) => {
    const file = path.join(dir, name);
    Deno.writeTextFileSync(file + ".tmp", text);
    Deno.renameSync(file + ".tmp", file);
  };
  write("results.json", JSON.stringify(results, null, 2));
  write("results.md", renderMarkdown(results));
  write("site-data.json", JSON.stringify(siteData(results), null, 2));
}

async function main(): Promise<number> {
  const o = parseOptions(Deno.args);
  if (o.help) {
    console.log(USAGE);
    return 0;
  }
  const found = await find(o);
  const present = found.filter((f) => f.exe);
  const info = await machineInfo(present.map((f) => f.exe!));
  plan(found, info.versions, o);
  if (!present.length) {
    console.error("No browser found.");
    return 1;
  }
  if (o.dryRun) {
    console.log(
      "\nDry run: nothing started. Chromium command line (profile and port are made at run time):",
    );
    console.log(
      "  " + chromiumArgs("<temp profile>", "<start page>").join(" "),
    );
    console.log("Gecko prefs: " + JSON.stringify(NEUTRAL_PREFS));
    return 0;
  }
  if (Deno.build.os !== "windows") {
    console.error("This bench measures Windows process trees.");
    return 1;
  }

  console.log(
    "\nWARNING: this opens real browser windows, one after the other, for a long time. Do not use the PC, do not touch the windows, plug it in. Ctrl+C stops it and cleans up.",
  );
  if (!o.yes) await sleep(10_000);

  const dir = path.resolve(
    o.resume || o.out || path.join(ROOT, "_dist", "bench-browsers", stamp()),
  );
  let results: Results;
  if (o.resume) {
    results = JSON.parse(Deno.readTextFileSync(path.join(dir, "results.json")));
    results.notes.push(`resumed ${new Date().toISOString()}`);
  } else {
    results = {
      version: 1,
      startedAt: new Date().toISOString(),
      options: { rounds: o.rounds, quick: o.quick, timings: timings(o.quick) },
      machine: info.machine,
      browsers: {},
      runs: {},
      notes: [],
    };
  }
  for (const f of found) {
    if (!f.exe) results.notes.push(f.note ?? `${f.id} skipped`);
  }
  if (info.machine.onAC === false) {
    results.notes.push(
      "the PC ran on battery: power saving skews every metric",
    );
  }
  for (const f of present) {
    const b: BrowserInfo = {
      label: f.label,
      engine: f.engine,
      exe: f.exe!,
      version: info.versions[f.exe!] ?? "?",
    };
    results.browsers[f.id] = b;
    results.runs[f.id] ??= [];
  }
  try {
    const before = await takeSnapshot();
    const mine = new Set(NAMES.map((n) => imageName(n)));
    const running = before.procs.filter((p) => mine.has(p.name)).length;
    if (running) {
      results.notes.push(
        `${running} browser processes were already running before the bench (not measured, but they load the machine)`,
      );
    }
  } catch { /* the first run says */ }

  const guard = await startGuard();
  const probe = Deno.makeTempDirSync({ prefix: "hune-bench-probe-" });
  const registry = new PathRegistry(path.dirname(probe));
  Deno.removeSync(probe);
  const site = benchServer();
  const ctx: Context = {
    site,
    reg: registry,
    t: timings(results.options.quick),
    current: null,
  };
  let code = 0;
  const onInterrupt = async () => {
    console.error("\nInterrupted: stopping the browser and cleaning up.");
    if (ctx.current) await stopLeftovers(ctx.current);
    cleanupSandboxes();
    registry.cleanup((p) => Deno.removeSync(p, { recursive: true }));
    save(dir, results);
    Deno.exit(130);
  };
  Deno.addSignalListener("SIGINT", onInterrupt);
  try {
    const ids = present.map((f) => f.id);
    let first = true;
    for (let round = 1; round <= results.options.rounds; round++) {
      for (const id of roundOrder(ids, round)) {
        if (doneRounds(results, id).has(round)) continue;
        const f = present.find((x) => x.id === id)!;
        if (!first) await sleep(ctx.t.pauseMs);
        first = false;
        console.log(`[round ${round}/${results.options.rounds}] ${f.label}`);
        const rec: RunRecord = {
          round,
          ok: false,
          values: {},
          at: new Date().toISOString(),
        };
        try {
          const r = await measureRun(f, round, ctx);
          rec.ok = true;
          rec.values = r.values;
          rec.extra = r.extra;
        } catch (e) {
          rec.error = e instanceof Error ? e.message : String(e);
          console.error(`  failed: ${rec.error}`);
        }
        results.runs[id] = [
          ...results.runs[id].filter((r) => r.round !== round),
          rec,
        ];
        save(dir, results);
      }
    }
  } catch (e) {
    console.error(e);
    code = 1;
  } finally {
    Deno.removeSignalListener("SIGINT", onInterrupt);
    await site.close();
    const left = registry.cleanup((p) =>
      Deno.removeSync(p, { recursive: true })
    );
    if (left.length) {
      results.notes.push(`temporary folders left behind: ${left.join(", ")}`);
    }
    save(dir, results);
    if (await endGuard(guard)) code = 1;
  }
  console.log(`\nResults: ${dir}\n`);
  console.log(renderMarkdown(results));
  return code;
}

if (import.meta.main) {
  try {
    Deno.exit(await main());
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    Deno.exit(1);
  }
}
