// Start time and memory of Gecko browsers on Windows (issues #5, #34, #270),
// on throwaway profiles. Works for Hune and any Firefox-based browser that
// has Marionette; several are measured in turn, in the same session.
//
//   deno run -A hune/measure.ts --exe hune=<hune.exe>,firefox=<firefox.exe>
//       [--ext ublock=<folder of .xpi>,four=<folder>] [--rounds 3]
//       [--starts 2] [--counts 3,10] [--headed] [--profile] [--out <folder>]
//       [--sets none,ublock] [--only hune] [--rest 90] [--private 3]
//       [--variants name:pref=value+pref=value,name:pref=value]
//
// Each browser is measured without extensions and once per --ext set. One
// warm profile per case (the extensions installed in it), plus a new profile
// per round without extensions for the first start. The order of the cases is
// reversed every other round.
//
// Start: Services.startup.getStartupInfo(), first paint and session restored
// minus process creation.
// Every page is shown once before the first reading. --rest: then left that
// many seconds, read, shown again (timed); left again, their processes told to
// give their memory back, read and shown again (timed).
// Memory: private bytes of every process started for the profile, per
// process type (ChromeUtils.requestProcInfo), 20 s after the pages loaded,
// then again 10 s after every background tab was put to sleep
// (gBrowser.discardBrowser, what sleeping tabs do).
// Then once more after a memory minimisation (what Hune's idle reclaim does),
// and about:memory's reporters by process type, asleep and minimised.
// Hune's own idle reclaim is off: a runner never sees input, so it would run
// at a random moment of the measure.
// --private: that many private windows opened one after the other in a new
// session, then about:protections twice, ms until each page is drawn: the
// pages that use Firefox's "privileged about" process.
// --variants: the first browser is also measured with these prefs added to
// its profile, one more case per name.
// --sets and --only choose the extension sets and the browsers.
// Marionette's recommended prefs are off: they turn off things that count
// here (the priority of background processes, strict tracking protection).
// --headed draws a window (GPU and compositor memory counted): CI only.
// --profile takes one Gecko profile of a next start per case and sums the
// parent process's main thread by category and script.
// Seen on a runner: Firefox writes the account's real profiles.ini despite
// the sandbox, so the guard fails the run after the results are written. Do
// not measure Firefox on a PC that has a Firefox profile.
// Run it at low priority so the PC stays usable:
//   cmd /c start /belownormal /b /wait deno run -A hune/measure.ts ...

import * as path from "@std/path";
import { endGuard, launchHune, startGuard } from "./qa-sandbox.ts";
import { NEUTRAL_PREFS } from "./bench-browsers-core.ts";
import { parsePrefList } from "./perf-endurance.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

function arg(name: string, fallback: string): string {
  const i = Deno.args.indexOf(name);
  return i >= 0 && Deno.args[i + 1] ? Deno.args[i + 1] : fallback;
}

/** "a=x,b=y" → [["a", "x"], ["b", "y"]]. */
function pairs(value: string): [string, string][] {
  return value.split(",").filter(Boolean).map((p) => {
    const [name, ...rest] = p.split("=");
    if (!rest.length) throw new Error(`"${p}" is not <name>=<path>`);
    return [name, path.resolve(rest.join("="))];
  });
}

const exes = pairs(arg("--exe", ""));
if (!exes.length) throw new Error("--exe <name>=<browser.exe> is required");
const sets = pairs(arg("--ext", ""));
const rounds = Number(arg("--rounds", "3"));
const starts = Number(arg("--starts", "2"));
const counts = arg("--counts", "3,10").split(",").map(Number).filter(Boolean);
const privates = Number(arg("--private", "0"));
const rest = Number(arg("--rest", "0"));
const left = (n: number) => `${n} pages, awake, left ${rest} s`;
const trimmed = (n: number) => `${left(n)}, background processes trimmed`;
const headed = Deno.args.includes("--headed");
const profiling = Deno.args.includes("--profile");
const out = path.resolve(arg("--out", path.join("_dist", "measure")));
const only = arg("--only", "").split(",").filter(Boolean);
const browsers = exes.filter(([name]) => !only.length || only.includes(name));
type Prefs = Record<string, string | number | boolean>;
const variants: [string, Prefs][] = arg("--variants", "").split(",")
  .filter(Boolean).map((v) => {
    const at = v.indexOf(":");
    return [v.slice(0, at), parsePrefList(v.slice(at + 1))];
  });
const port = 2900 + Math.floor(Math.random() * 90);

const PAGES = [
  "https://en.wikipedia.org/wiki/Desert",
  "https://www.youtube.com/",
  "https://github.com/explore",
  "https://www.lemonde.fr/",
  "https://www.bbc.com/news",
  "https://developer.mozilla.org/en-US/docs/Web/CSS",
  "https://news.ycombinator.com/",
  "https://stackoverflow.com/questions",
  "https://www.theverge.com/",
  "https://www.openstreetmap.org/",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function newProfile(more: Prefs = {}): string {
  const dir = Deno.makeTempDirSync({ prefix: "hune-measure-" });
  const prefs = {
    ...NEUTRAL_PREFS,
    "hune.onboarding.done": true,
    "hune.onboarding.shown": true,
    "hune.memory.idleReclaim": '{"enabled":false}',
    "marionette.port": port,
    // The browser's own home page, as at a real start: a start on a blank page
    // leaves that page in a process of its own.
    "browser.startup.page": 1,
    "remote.prefs.recommended": false,
    // The one of them that matters here: the runner's Firefox window counted
    // as covered, so its tabs were never shown.
    "widget.windows.window_occlusion_tracking.enabled": false,
    ...more,
  };
  Deno.writeTextFileSync(
    path.join(dir, "user.js"),
    Object.entries(prefs)
      .map(([k, v]) => `user_pref("${k}", ${JSON.stringify(v)});\n`)
      .join(""),
  );
  return dir;
}

interface Browser {
  child: Deno.ChildProcess;
  m: MarionetteClient;
}

const guard = await startGuard();

async function start(
  exe: string,
  profile: string,
  env: Record<string, string> = {},
): Promise<Browser> {
  const { child } = launchHune(exe, {
    args: [
      ...(headed ? [] : ["--headless"]),
      "--marionette",
      "--no-remote",
      "-profile",
      profile,
    ],
    env: {
      MOZ_CRASHREPORTER_DISABLE: "1",
      MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
      ...(headed ? {} : { MOZ_HEADLESS: "1" }),
      ...env,
    },
  });
  for (let i = 0; i < 300; i++) {
    try {
      (await Deno.connect({ hostname: "127.0.0.1", port })).close();
      const m = await MarionetteClient.connect(port);
      await m.setContext("chrome");
      return { child, m };
    } catch {
      await sleep(200);
    }
  }
  throw new Error(`Marionette did not open port ${port}`);
}

async function quit(b: Browser): Promise<void> {
  try {
    await b.m.send("Marionette:Quit", { flags: ["eForceQuit"] });
  } catch {
    // The connection closes as the browser quits.
  }
  const done = await Promise.race([b.child.status, sleep(30000)]);
  if (!done) throw new Error("browser did not quit in 30 s");
  await sleep(2000);
}

interface Start {
  /** Null when Gecko reports no first paint (headless). */
  firstPaintMs: number | null;
  restoredMs: number;
}

/** First paint and session restored minus process creation, in ms. */
async function startupTimes(m: MarionetteClient): Promise<Start> {
  let v: Start | null = null;
  // The first paint is waited for 5 s after the session: headless has none,
  // and a window can be slow to report it.
  for (let i = 0, late = 0; i < 300 && late < 25; i++) {
    v = await m.executeScript(
      "const s = Services.startup.getStartupInfo();" +
        "return s.sessionRestored && s.process ? " +
        "{ firstPaintMs: s.firstPaint ? s.firstPaint - s.process : null, " +
        "restoredMs: s.sessionRestored - s.process } : null;",
    ) as Start | null;
    if (v && (v.firstPaintMs !== null || !headed)) break;
    if (v) late++;
    await sleep(200);
  }
  if (!v) {
    const info = await m.executeScript(
      "return Object.keys(Services.startup.getStartupInfo()).join();",
    );
    throw new Error(`sessionRestored never came in 60 s (startup: ${info})`);
  }
  return v;
}

/** One about:blank tab, so that nothing comes back at the next start. */
async function oneBlankTab(m: MarionetteClient): Promise<void> {
  await m.executeScript(
    "const t = gBrowser.addTrustedTab('about:blank'); gBrowser.selectedTab = t;" +
      "for (const o of [...gBrowser.tabs]) if (o !== t) { " +
      "if (o.pinned) gBrowser.unpinTab(o); gBrowser.removeTab(o); }",
  );
  await sleep(1000);
}

interface Proc {
  pid: number;
  type: string;
  mb: number;
}

const TYPES: Record<string, string> = {
  web: "web content",
  webIsolated: "web content",
  preallocated: "spare (preallocated)",
  extension: "extensions",
  privilegedabout: "about: pages",
  webServiceWorker: "service workers",
};

/** Whether pages run in their own processes, and how many Gecko knows of. */
interface Remote {
  remote: boolean;
  fission: boolean;
  safeMode: boolean;
  children: number;
}

async function remoteState(m: MarionetteClient): Promise<Remote> {
  return await m.executeScript(
    "const a = Services.appinfo; return ChromeUtils.requestProcInfo().then(" +
      "(i) => ({ remote: a.browserTabsRemoteAutostart, " +
      "fission: a.fissionAutostart, safeMode: a.inSafeMode, " +
      "children: i.children.length }));",
  ) as Remote;
}

/** MB per reporter, by process type ("parent", "extension", "GPU"...). */
type Reports = Record<string, Record<string, number>>;

/**
 * about:memory's figures, summed by process type and by the first three parts
 * of the reporter's path (seven for scripts' objects and strings, so that a
 * big one is named). heap-unclassified is computed as about:memory does:
 * the heap less every heap reporter.
 */
async function memoryReports(m: MarionetteClient): Promise<Reports> {
  return await m.executeScript(
    `const mgr = Cc["@mozilla.org/memory-reporter-manager;1"].getService(Ci.nsIMemoryReporterManager);
    const out = {}, heap = {};
    return new Promise((done) => {
      mgr.getReports((proc, path, kind, units, amount) => {
        if (units !== Ci.nsIMemoryReporter.UNITS_BYTES) return;
        const type = proc.split(/[ =(]/)[0] || "parent";
        const o = out[type] ??= {};
        const add = (k, v) => o[k] = (o[k] ?? 0) + v / 1e6;
        if (path === "heap-allocated") heap[type] = (heap[type] ?? 0) + amount / 1e6;
        if (["heap-allocated", "resident-unique", "private"].includes(path)) add(path, amount);
        if (!path.startsWith("explicit/")) return;
        path = path.replace(/ \\(tid=\\d+\\)/, "");
        if (kind === Ci.nsIMemoryReporter.KIND_HEAP) heap[type] = (heap[type] ?? 0) - amount / 1e6;
        add("explicit", amount);
        const parts = path.split("/");
        add(parts.slice(1, parts[2] === "zones" ? 7 : 4).join("/").replace(/, id=\\d+/g, "").replace(/0x[0-9a-f]+/g, "0x").replace(/moz-extension:.{38}/, "moz-extension:").slice(0, 160), amount);
      }, null, () => {
        for (const t in out) {
          out[t]["heap-unclassified"] = heap[t] ?? 0;
          out[t].explicit = (out[t].explicit ?? 0) + (heap[t] ?? 0);
          for (const k in out[t]) {
            if (Math.abs(out[t][k]) < 0.1) delete out[t][k];
            else out[t][k] = Math.round(out[t][k] * 100) / 100;
          }
        }
        done(out);
      }, null, false);
    });`,
  ) as Reports;
}

/** What Hune's idle reclaim does: "Minimize memory usage", everywhere. */
async function minimise(m: MarionetteClient): Promise<void> {
  await m.executeScript(
    "return new Promise((done) => " +
      "Cc['@mozilla.org/memory-reporter-manager;1']" +
      ".getService(Ci.nsIMemoryReporterManager)" +
      ".minimizeMemoryUsage(() => done()));",
  );
  await sleep(5000);
}

interface AboutPage {
  page: string;
  /** The opening of the session: 1 is the first. */
  nth: number;
  ms: number;
  remoteType: string | null;
}

/** ms from the command to the page loaded and drawn. */
async function aboutPages(m: MarionetteClient, n: number) {
  const out: AboutPage[] = [];
  const open = async (page: string, nth: number) => {
    const got = await m.executeScript(
      `const page = arguments[0];
      const until = async (f) => {
        const end = performance.now() + 20000;
        while (!f()) {
          if (performance.now() > end) throw new Error(page + " not drawn in 20 s");
          await new Promise((r) => setTimeout(r, 2));
        }
      };
      return (async () => {
        const t0 = performance.now();
        const own = page === "about:privatebrowsing";
        const w = own ? OpenBrowserWindow({ private: true }) : window;
        if (own) await until(() => w.gBrowserInit?.delayedStartupFinished);
        else gBrowser.selectedTab = gBrowser.addTrustedTab(page);
        const tab = w.gBrowser.selectedTab, b = tab.linkedBrowser;
        await until(() => b.currentURI?.spec === page &&
          !b.webProgress?.isLoadingDocument && !tab.hasAttribute("busy") &&
          (!b.isRemoteBrowser || b.frameLoader?.remoteTab?.hasLayers));
        const ms = performance.now() - t0;
        const remoteType = b.remoteType;
        await new Promise((r) => setTimeout(r, 1500));
        if (own) w.close();
        else gBrowser.removeTab(tab);
        return { ms, remoteType };
      })();`,
      [page],
    ) as { ms: number; remoteType: string | null };
    out.push({ page, nth, ...got });
    await sleep(4000);
  };
  for (let i = 1; i <= n; i++) await open("about:privatebrowsing", i);
  for (let i = 1; i <= 2; i++) await open("about:protections", i);
  return out;
}

/** Every process of this profile, its type and private bytes (MB). */
async function processes(b: Browser, profile: string): Promise<Proc[]> {
  const info = await b.m.executeScript(
    "return ChromeUtils.requestProcInfo().then((i) => [[i.pid, 'parent'], " +
      "...i.children.map((c) => [c.pid, c.type])]);",
  ) as [number, string][];
  const types = new Map(info);
  // This PowerShell's own command line holds the profile's path: left out.
  const ps = `
$all = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CommandLine,PrivatePageCount,Name | Where-Object { $_.ProcessId -ne $PID }
$ids = @($all | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${profile}') } | ForEach-Object { $_.ProcessId })
do { $before = $ids.Count; $ids = @($ids + @($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId })) | Sort-Object -Unique } while ($ids.Count -gt $before)
$all | Where-Object { $ids -contains $_.ProcessId } | ForEach-Object { "$($_.ProcessId)|$($_.PrivatePageCount)|$($_.Name)|$(("$($_.CommandLine)".Trim() -split ' ')[-1])" }`;
  const o = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-Command", ps],
    stdout: "piped",
  }).output();
  const list = new TextDecoder().decode(o.stdout).trim().split(/\r?\n/)
    .filter(Boolean).map((line) => {
      const [pid, bytes, name, last] = line.split("|");
      const raw = types.get(Number(pid)) ??
        // Not in requestProcInfo: the launcher's command line ends with the
        // profile, a Gecko child's with its type; a helper is named after
        // its program.
        (/^(hune|firefox)\.exe$/i.test(name)
          ? (profile.endsWith(last.replaceAll('"', "")) ? "launcher" : last)
          : name);
      return {
        pid: Number(pid),
        type: TYPES[raw] ?? raw,
        mb: Number(bytes) / 1e6,
      };
    });
  if (!list.length) throw new Error(`no process found for ${profile}`);
  return list;
}

async function openPages(m: MarionetteClient, urls: string[]) {
  await m.executeScript(
    "for (const u of arguments[0]) gBrowser.addTrustedTab(u);" +
      "gBrowser.selectedTab = gBrowser.tabs[gBrowser.tabs.length - 1];",
    [urls],
  );
  for (let i = 0; i < 120; i++) {
    const busy = await m.executeScript(
      "return gBrowser.tabs.filter(t => t.hasAttribute('busy')).length;",
    );
    if (!busy) break;
    await sleep(500);
  }
  await sleep(20000);
}

/**
 * Shows every tab once, as a person does: a page loaded in the background is
 * not one that was used and left. Ends on the tab it started from, 8 s later;
 * ms from the click to the page shown (TabSwitched), per tab.
 */
async function visitTabs(m: MarionetteClient): Promise<number[]> {
  const show = async (tab: number) =>
    await m.executeScript(
      `return new Promise((done) => {
        const t0 = performance.now();
        const end = () => done(performance.now() - t0);
        gBrowser.addEventListener("TabSwitched", end, { once: true });
        setTimeout(end, 5000);
        gBrowser.selectedTab = gBrowser.tabs[arguments[0]];
      });`,
      [tab],
    ) as number;
  const [last, count] = await m.executeScript(
    "return [gBrowser.tabs.indexOf(gBrowser.selectedTab), gBrowser.tabs.length];",
  ) as [number, number];
  // Tab 0 is the blank one the browser started with.
  const others = Array.from({ length: count }, (_, i) => i)
    .filter((i) => i && i !== last);
  const out: number[] = [];
  for (const t of others) {
    out.push(await show(t));
    await sleep(1500);
  }
  await show(last);
  await sleep(8000);
  return out;
}

/**
 * "Minimize memory usage" in the process of every background tab, not in the
 * others: what a tab left for a while could give back without sleeping.
 */
async function trimTabs(m: MarionetteClient): Promise<void> {
  await m.executeScript(
    `const pid = (t) => t.linkedBrowser.frameLoader?.remoteTab?.osPid;
    const seen = new Set([pid(gBrowser.selectedTab), undefined]);
    for (const t of gBrowser.tabs) {
      if (seen.has(pid(t))) continue;
      seen.add(pid(t));
      t.linkedBrowser.messageManager.loadFrameScript("data:,(" + encodeURIComponent(() => {
        Cc["@mozilla.org/memory-reporter-manager;1"]
          .getService(Ci.nsIMemoryReporterManager).minimizeMemoryUsage(() => {});
      }) + ")()", false);
    }`,
  );
  await sleep(10000);
}

async function sleepTabs(m: MarionetteClient): Promise<void> {
  await m.executeScript(
    "for (const t of gBrowser.tabs) if (!t.selected && t.linkedPanel) " +
      "gBrowser.discardBrowser(t, true);",
  );
  await sleep(10000);
}

interface Case {
  id: string;
  browser: string;
  exe: string;
  ext: string;
  prefs: Prefs;
  profile: string;
  extensions: string[];
  firstStart: Start[];
  nextStart: Start[];
  memory: Record<string, Proc[][]>;
  remote: Remote[];
  /** Back to an awake tab left for --rest seconds, ms, every tab and round. */
  switchMs: number[];
  /** The same after its process gave its memory back. */
  trimmedMs: number[];
  about: AboutPage[];
  /** about:memory, by phase, one per round. */
  reports: Record<string, Reports[]>;
  breakdown?: Breakdown;
}

/** The case's warm profile: its extensions installed, their tabs closed. */
async function warm(c: Case, xpis: string[]): Promise<void> {
  const b = await start(c.exe, c.profile);
  for (const file of xpis) {
    await b.m.send("Addon:Install", { path: file, temporary: false });
  }
  // Filter lists and first-run work of the browser and the extensions.
  await sleep(xpis.length ? 45000 : 15000);
  c.extensions = await b.m.executeScript(
    "const { AddonManager } = ChromeUtils.importESModule(" +
      "'resource://gre/modules/AddonManager.sys.mjs');" +
      "return AddonManager.getAddonsByTypes(['extension']).then((a) => a" +
      ".filter((x) => !x.isSystem && !x.isBuiltin && x.isActive)" +
      ".map((x) => x.name + ' ' + x.version));",
  ) as string[];
  if (c.extensions.length < xpis.length) {
    throw new Error(`${c.id}: ${c.extensions.length} extensions active`);
  }
  await oneBlankTab(b.m);
  await quit(b);
}

// ------------------------------------------------------- start-up profile

interface Breakdown {
  sampledMs: number;
  byCategory: [string, number][];
  byScript: [string, number][];
}

interface Table {
  schema: Record<string, number>;
  data: unknown[][];
}

interface GeckoProfile {
  meta: {
    interval: number;
    startTime: number;
    categories: { name: string; subcategories?: string[] }[];
  };
  shared?: { stringTable?: string[] };
  threads: {
    name: string;
    processType?: string;
    samples: Table;
    stackTable: Table;
    frameTable: Table;
    stringTable?: string[];
  }[];
}

const top = (m: Map<string, number>, n: number): [string, number][] =>
  [...m].sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([k, v]) => [k, Math.round(v)]);

/**
 * The parent process's main thread up to `until` (ms of the profile), its
 * busy samples by the category of the innermost frame and by the innermost
 * script on the stack.
 */
function breakdown(profile: GeckoProfile, until: number): Breakdown {
  const t = profile.threads.find((x) =>
    x.name === "GeckoMain" && (x.processType ?? "default") === "default"
  );
  if (!t) throw new Error("no parent main thread in the profile");
  const strings = t.stringTable ?? profile.shared?.stringTable ?? [];
  const { samples, stackTable, frameTable } = t;
  const byCategory = new Map<string, number>();
  const byScript = new Map<string, number>();
  let sampledMs = 0;
  const step = profile.meta.interval;
  for (const s of samples.data) {
    if (Number(s[samples.schema.time]) > until) break;
    let stack = s[samples.schema.stack] as number | null;
    let category: string | null = null;
    let script: string | null = null;
    while (stack !== null && stack !== undefined && !script) {
      const row: unknown[] = stackTable.data[stack];
      const frame = frameTable.data[row[stackTable.schema.frame] as number];
      const cat = frame[frameTable.schema.category];
      if (category === null && typeof cat === "number") {
        category = profile.meta.categories[cat]?.name ?? null;
      }
      const where = strings[frame[frameTable.schema.location] as number] ?? "";
      // "name (url:line:column)[source]" or "url:line:column".
      const url =
        /((?:chrome|resource|moz-src):\/\/[^\s)]+?):\d+(?::\d+)?\)?(?:\[\d+\])?$/
          .exec(where);
      if (url) script = url[1];
      stack = row[stackTable.schema.prefix] as number | null;
    }
    if (category === "Idle" || category === "Profiler") continue;
    sampledMs += step;
    const c = category ?? "Other";
    byCategory.set(c, (byCategory.get(c) ?? 0) + step);
    const k = script ?? "(no script on the stack)";
    byScript.set(k, (byScript.get(k) ?? 0) + step);
  }
  return {
    sampledMs: Math.round(sampledMs),
    byCategory: top(byCategory, 12),
    byScript: top(byScript, 25),
  };
}

async function profileStart(c: Case): Promise<void> {
  const b = await start(c.exe, c.profile, {
    MOZ_PROFILER_STARTUP: "1",
    MOZ_PROFILER_STARTUP_INTERVAL: "1",
    MOZ_PROFILER_STARTUP_ENTRIES: "16777216",
    MOZ_PROFILER_STARTUP_FEATURES: "js,cpu,stackwalk",
    MOZ_PROFILER_STARTUP_FILTERS: "GeckoMain",
  });
  await startupTimes(b.m);
  const restored = await b.m.executeScript(
    "return Services.startup.getStartupInfo().sessionRestored.getTime();",
  ) as number;
  const file = path.join(out, `profile-${c.id}.json`);
  await b.m.executeScript(
    "return Services.profiler.dumpProfileToFileAsync(arguments[0]);",
    [file],
  );
  await quit(b);
  const profile = JSON.parse(Deno.readTextFileSync(file)) as GeckoProfile;
  c.breakdown = breakdown(profile, restored - profile.meta.startTime);
}

// ----------------------------------------------------------------- report

function table(head: string[], rows: (string | number)[][]): string {
  const line = (r: (string | number)[]) => `| ${r.join(" | ")} |\n`;
  return line(head) + line(head.map(() => "---")) + rows.map(line).join("");
}

const range = (xs: number[]) =>
  xs.length
    ? `${Math.round(median(xs))} (${Math.round(Math.min(...xs))} to ${
      Math.round(Math.max(...xs))
    })`
    : "";

const total = (ps: Proc[]) => ps.reduce((s, p) => s + p.mb, 0);

function report(cases: Case[]): string {
  let md = `Medians (lowest to highest), ${rounds} rounds, ${
    headed ? "with a window" : "headless"
  }.\n\n### Start (ms after process creation)\n\n`;
  md += table(
    [
      "Case",
      "First start: paint",
      "First start: restored",
      "Next start: paint",
      "Next start: restored",
    ],
    cases.map((c) => [
      c.id,
      range(c.firstStart.map((s) => s.firstPaintMs).filter((v) => v !== null)),
      range(c.firstStart.map((s) => s.restoredMs)),
      range(c.nextStart.map((s) => s.firstPaintMs).filter((v) => v !== null)),
      range(c.nextStart.map((s) => s.restoredMs)),
    ]),
  );
  for (const key of Object.keys(cases[0].memory)) {
    // A session with no content process is not a browser with its pages
    // open (seen on a runner, cause unknown): listed, not counted.
    const sessions = (c: Case) =>
      c.memory[key].filter((ps) => ps.some((p) => p.type === "web content"));
    md += `\n### ${key} (private MB, by process type)\n\n`;
    const types = [
      ...new Set(cases.flatMap((c) => sessions(c).flat().map((p) => p.type))),
    ].sort();
    const per = (c: Case, type: string, of: (ps: Proc[]) => number) =>
      Math.round(
        median(sessions(c).map((ps) => of(ps.filter((p) => p.type === type)))),
      );
    md += table(["Process type", ...cases.map((c) => c.id)], [
      ...types.map((type) => [
        type,
        ...cases.map((c) =>
          `${per(c, type, total)} (${per(c, type, (ps) => ps.length)})`
        ),
      ]),
      ["**Total**", ...cases.map((c) => range(sessions(c).map(total)))],
    ]);
    const left = cases.filter((c) => sessions(c).length < c.memory[key].length)
      .map((c) => `${c.id}: ${c.memory[key].length - sessions(c).length}`);
    if (left.length) {
      md += `\nLeft out, no content process (${left.join(", ")}).\n`;
    }
  }
  if (privates) {
    const keys = [
      ...new Set(cases[0].about.map((a) => `${a.page} ${a.nth}`)),
    ];
    md += "\n### Private window and about:protections (ms until drawn)\n\n";
    md += table(
      ["Page, opening", ...cases.map((c) => c.id), "Process"],
      keys.map((k) => [
        k,
        ...cases.map((c) =>
          range(
            c.about.filter((a) => `${a.page} ${a.nth}` === k).map((a) => a.ms),
          )
        ),
        [
          ...new Set(
            cases.flatMap((c) =>
              c.about.filter((a) => `${a.page} ${a.nth}` === k)
                .map((a) => a.remoteType ?? "main")
            ),
          ),
        ].join(", "),
      ]),
    );
  }
  if (rest) {
    const top = (xs: number[]) =>
      Math.round([...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.9)]);
    md += `\n### Back to an awake tab left ${rest} s (ms until shown)\n\n`;
    md += table(
      ["Case", "As is", "90th centile", "Trimmed", "90th centile"],
      cases.map((c) => [
        c.id,
        range(c.switchMs),
        top(c.switchMs),
        range(c.trimmedMs),
        top(c.trimmedMs),
      ]),
    );
  }
  for (const phase of Object.keys(cases[0].reports)) {
    for (const type of ["parent", "extension", "GPU"]) {
      const value = (c: Case, k: string) => {
        const xs = c.reports[phase].filter((r) => r[type])
          .map((r) => r[type][k] ?? 0);
        return xs.length ? median(xs) : 0;
      };
      const keys = [
        ...new Set(
          cases.flatMap((c) =>
            c.reports[phase].flatMap((r) => Object.keys(r[type] ?? {}))
          ),
        ),
      ].map((k) => ({ k, max: Math.max(...cases.map((c) => value(c, k))) }))
        .sort((a, b) => b.max - a.max).slice(0, 40);
      if (!keys.length) continue;
      md += `\n### about:memory, ${type}, ${phase} (MB)\n\n`;
      md += table(
        ["Reporter", ...cases.map((c) => c.id)],
        keys.map((
          { k },
        ) => [
          k.replaceAll("|", "/"),
          ...cases.map((c) => value(c, k).toFixed(1)),
        ]),
      );
    }
  }
  for (const c of cases.filter((c) => c.breakdown)) {
    const b = c.breakdown!;
    md +=
      `\n### Next start of ${c.id}: parent main thread, ${b.sampledMs} ms ` +
      "busy until session restored (one profiled start)\n\n";
    md += table(["Category", "ms"], b.byCategory) + "\n";
    md += table(["Innermost script", "ms"], b.byScript);
  }
  return md;
}

// -------------------------------------------------------------------- run

await Deno.mkdir(out, { recursive: true });
const versions: Record<string, string> = {};
for (const [name, exe] of exes) {
  const o = await new Deno.Command("powershell", {
    args: [
      "-NoProfile",
      "-Command",
      `(Get-Item '${exe}').VersionInfo.ProductVersion`,
    ],
    stdout: "piped",
  }).output();
  versions[name] = new TextDecoder().decode(o.stdout).trim();
}

const cases: Case[] = [];
const wanted = arg("--sets", "").split(",").filter(Boolean);
const extSets = [["none", ""], ...sets].filter(([name]) =>
  !wanted.length || wanted.includes(name)
);
for (const [ext, folder] of extSets) {
  const cased: [string, string, string, Prefs][] = [
    ...browsers.map((
      [b, e],
    ): [string, string, string, Prefs] => [b, e, "", {}]),
    ...variants.map(([v, p]): [string, string, string, Prefs] => [
      ...browsers[0],
      v,
      p,
    ]),
  ];
  for (const [browser, exe, variant, prefs] of cased) {
    const c: Case = {
      id: `${browser}-${ext}${variant && `-${variant}`}`,
      browser,
      exe,
      ext,
      prefs,
      profile: newProfile(prefs),
      extensions: [],
      firstStart: [],
      nextStart: [],
      memory: {},
      remote: [],
      switchMs: [],
      trimmedMs: [],
      about: [],
      reports: {},
    };
    for (const n of counts) {
      c.memory[`${n} pages, awake`] = [];
      if (rest) {
        c.memory[left(n)] = [];
        c.memory[trimmed(n)] = [];
      }
      c.memory[`${n} pages, background tabs asleep`] = [];
      c.memory[`${n} pages, asleep, memory minimised`] = [];
      c.reports[`${n} pages, background tabs asleep`] = [];
      c.reports[`${n} pages, asleep, memory minimised`] = [];
    }
    const xpis = folder
      ? [...Deno.readDirSync(folder)]
        .filter((e) => e.name.endsWith(".xpi"))
        .map((e) => path.join(folder, e.name))
      : [];
    await warm(c, xpis);
    console.log(`[measure] ${c.id}: ${c.extensions.join(", ") || "-"}`);
    cases.push(c);
  }
}

const save = () => {
  Deno.writeTextFileSync(
    path.join(out, "results.json"),
    JSON.stringify(
      { date: new Date().toISOString(), versions, headed, rounds, cases },
      null,
      1,
    ),
  );
  Deno.writeTextFileSync(path.join(out, "results.md"), report(cases));
};

for (let round = 0; round < rounds; round++) {
  for (const c of round % 2 ? [...cases].reverse() : cases) {
    if (c.ext === "none") {
      const p = newProfile(c.prefs);
      const b = await start(c.exe, p);
      c.firstStart.push(await startupTimes(b.m));
      await sleep(5000);
      await quit(b);
      Deno.removeSync(p, { recursive: true });
    }
    for (let i = 0; i < starts; i++) {
      const b = await start(c.exe, c.profile);
      c.nextStart.push(await startupTimes(b.m));
      await sleep(3000);
      await quit(b);
    }
    if (privates) {
      const b = await start(c.exe, c.profile);
      await startupTimes(b.m);
      await sleep(8000);
      c.about.push(...await aboutPages(b.m, privates));
      await quit(b);
    }
    for (const n of counts) {
      const b = await start(c.exe, c.profile);
      await startupTimes(b.m);
      await openPages(b.m, PAGES.slice(0, n));
      await visitTabs(b.m);
      c.memory[`${n} pages, awake`].push(await processes(b, c.profile));
      c.remote.push(await remoteState(b.m));
      if (rest) {
        await sleep(rest * 1000);
        c.memory[left(n)].push(await processes(b, c.profile));
        c.switchMs.push(...await visitTabs(b.m));
        await sleep(rest * 1000);
        await trimTabs(b.m);
        c.memory[trimmed(n)].push(await processes(b, c.profile));
        c.trimmedMs.push(...await visitTabs(b.m));
      }
      await sleepTabs(b.m);
      c.memory[`${n} pages, background tabs asleep`].push(
        await processes(b, c.profile),
      );
      c.reports[`${n} pages, background tabs asleep`].push(
        await memoryReports(b.m),
      );
      await minimise(b.m);
      c.memory[`${n} pages, asleep, memory minimised`].push(
        await processes(b, c.profile),
      );
      c.reports[`${n} pages, asleep, memory minimised`].push(
        await memoryReports(b.m),
      );
      await oneBlankTab(b.m);
      await quit(b);
    }
    console.log(
      `[measure] round ${round + 1}: ${c.id} done, ${
        JSON.stringify(c.remote.at(-1) ?? null)
      }`,
    );
  }
  save();
}

if (profiling) {
  for (const c of cases) {
    await profileStart(c);
    save();
  }
}
for (const c of cases) Deno.removeSync(c.profile, { recursive: true });
console.log(report(cases));
if (await endGuard(guard)) Deno.exitCode = 1;
