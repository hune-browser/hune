// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: shared helpers: report types, browser sessions, polling, runCheck.

import * as path from "@std/path";
import { launchHune } from "./qa-sandbox.ts";
import { MarionetteClient } from "../tools/src/browser_connector.ts";

export const ROOT = path.resolve(
  path.dirname(path.fromFileUrl(import.meta.url)),
  "..",
);

export function arg(name: string, fallback: string): string {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : fallback;
}

export const OUT = path.resolve(
  arg("--out", path.join(ROOT, "_dist", "hune-qa")),
);
export const IS_WINDOWS = Deno.build.os === "windows";

/** Console sources and messages that belong to Hune's layer. */
export const HUNE_SOURCE =
  /chrome:\/\/hune|resource:\/\/hune-|hune-(theme|spaces|pages|mods|glance|layout)|\/hune\/chrome\/|\[hune/i;

export interface ConsoleError {
  source: string;
  message: string;
  time: number;
}

export type Severity = "blocks daily use" | "visible bug" | "cosmetic";

export interface Finding {
  check: string;
  what: string;
  error: string;
  where?: string;
  severity: Severity;
}

export interface CheckResult {
  check: string;
  ok: boolean;
  skipped?: string;
  seconds: number;
  details: Record<string, unknown>;
  findings: Finding[];
  /** Failed, then passed when run again alone: shown as flaky, not red. */
  flaky?: boolean;
  /** Failed, run again alone, failed again: a real failure. */
  retried?: boolean;
}

/** Hosts Hune may contact on its own when idle (docs/connections.md). */
export const EXPECTED_HOSTS: Array<[RegExp, string]> = [
  [/^firefox\.settings\.services\.mozilla\.com$/, "Remote Settings"],
  [/^firefox-settings-attachments\.cdn\.mozilla\.net$/, "Remote Settings"],
  [/^content-signature-2\.cdn\.mozilla\.net$/, "Remote Settings signature"],
  [/^push\.services\.mozilla\.com$/, "web push"],
  [/^aus5\.mozilla\.org$/, "media plugin list"],
  [/^ciscobinary\.openh264\.org$/, "OpenH264"],
  // uBlock Origin is no longer installed at first start (it is offered in
  // the welcome tour, which an idle run never ends), so neither AMO's
  // download nor its filter lists belong here. Nor do the lists of Hune's
  // own blocker (#407): they wait for the tour too.
  [/^(versioncheck(-bg)?\.)?addons\.mozilla\.org$/, "add-on updates"],
  [
    /^dl\.hunebrowser\.app$/,
    "Hune's optional packs (light builds), update server (builds with a release key)",
  ],
  [
    /^(github\.com|release-assets\.githubusercontent\.com|objects\.githubusercontent\.com)$/,
    "Hune's update check (builds with a release key)",
  ],
];

export function explainHost(host: string): string | null {
  for (const [re, why] of EXPECTED_HOSTS) if (re.test(host)) return why;
  return null;
}

/** Errors of Hune's layer among console errors. */
export function huneErrors(errors: ConsoleError[]): ConsoleError[] {
  return errors.filter((e) =>
    HUNE_SOURCE.test(e.source) || HUNE_SOURCE.test(e.message)
  );
}

/** A QA run (the CI job, installer step included) lasts well under this. */
export const RUN_MAX_AGE_MS = 6 * 3600_000;

/**
 * Copies the files of every shard's artifact (one folder each) into `out`,
 * and throws when two artifacts, or an artifact and `out`, carry a result
 * file of the same name: a file written twice is overwritten, and a shorter
 * one landing last leaves trailing bytes in the JSON (#209).
 */
export function mergeShardArtifacts(shards: string, out: string): number {
  try {
    Deno.statSync(shards);
  } catch {
    return 0;
  }
  const owners = new Map<string, string>();
  for (const e of Deno.readDirSync(out)) {
    if (e.isFile && RESULT_FILE.test(e.name)) {
      owners.set(e.name, "the steps job");
    }
  }
  const twice: string[] = [];
  const copies: [string, string][] = [];
  const top = [...Deno.readDirSync(shards)];
  // One shard alone: download-artifact unpacks a single match of its
  // pattern into the folder itself, not into a folder of its own.
  const dirs = top.some((e) => e.isFile)
    ? [""]
    : top.filter((d) => d.isDirectory).map((d) => d.name).sort();
  for (const dir of dirs) {
    for (const e of walk(path.join(shards, dir))) {
      if (RESULT_FILE.test(e)) {
        const other = owners.get(e);
        if (other) twice.push(`${e} (${other} and ${dir || "the shard"})`);
        owners.set(e, dir || "the shard");
      }
      copies.push([path.join(shards, dir, e), path.join(out, e)]);
    }
  }
  if (twice.length) {
    throw new Error(
      `result files written by two jobs, each check must run in exactly one: ${
        twice.join(", ")
      }`,
    );
  }
  for (const [from, to] of copies) {
    Deno.mkdirSync(path.dirname(to), { recursive: true });
    Deno.copyFileSync(from, to);
  }
  return copies.length;
}

const RESULT_FILE = /^(qa|step)-.+\.json$/;

function* walk(root: string, rel = ""): Generator<string> {
  for (const e of Deno.readDirSync(path.join(root, rel))) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory) yield* walk(root, r);
    else if (e.isFile) yield r;
  }
}

/** Merges qa-*.json and step-*.json of a folder into one report. */
export function mergeReport(
  dir: string,
  opts: { now?: number; maxAgeMs?: number } = {},
): {
  generated: string;
  ok: boolean;
  checks: CheckResult[];
  findings: Finding[];
  flaky: string[];
} {
  const checks: CheckResult[] = [];
  const now = opts.now ?? Date.now();
  const maxAge = opts.maxAgeMs ?? RUN_MAX_AGE_MS;
  for (
    const e of [...Deno.readDirSync(dir)].sort((a, b) =>
      a.name.localeCompare(b.name)
    )
  ) {
    if (!e.isFile || !/^(qa|step)-.+\.json$/.test(e.name)) continue;
    // A file left by an earlier run in the same folder is not this run's.
    const written = Deno.statSync(path.join(dir, e.name)).mtime?.getTime() ?? 0;
    if (e.name !== "qa-report.json" && now - written > maxAge) continue;
    try {
      checks.push(JSON.parse(Deno.readTextFileSync(path.join(dir, e.name))));
    } catch (err) {
      checks.push({
        check: e.name,
        ok: false,
        seconds: 0,
        details: {},
        findings: [{
          check: e.name,
          what: "result file unreadable",
          error: String(err),
          severity: "visible bug",
        }],
      });
    }
  }
  const findings = checks.flatMap((c) => c.findings ?? []);
  return {
    generated: new Date().toISOString(),
    ok: checks.every((c) => c.ok || c.skipped),
    checks,
    findings,
    flaky: checks.filter((c) => c.flaky).map((c) => c.check),
  };
}

/**
 * The result of a check run a second time alone after it failed: passed
 * then, it is flaky (ok, marked, the first failure kept in the details);
 * failed again, it stays a failure, marked as retried.
 */
export function afterRetry(
  first: CheckResult,
  second: CheckResult,
): CheckResult {
  const firstRun = { seconds: first.seconds, findings: first.findings };
  return {
    ...second,
    seconds: first.seconds + second.seconds,
    details: { ...second.details, firstRun },
    ...(second.ok ? { flaky: true } : { retried: true }),
  };
}

/** What a flaky check found at its first try. */
export function firstFailures(check: CheckResult): Finding[] {
  return (check.details?.firstRun as { findings?: Finding[] })?.findings ?? [];
}

/** The Markdown of a report for the CI job summary: failures, then flakes. */
export function summaryMarkdown(
  report: ReturnType<typeof mergeReport>,
  title = "QA",
): string {
  const ran = report.checks.filter((c) => !c.skipped);
  const failed = report.checks.filter((c) => !c.ok && !c.skipped);
  const flaky = report.checks.filter((c) => c.flaky);
  const skipped = report.checks.filter((c) => c.skipped);
  const out = [
    `### ${title}: ${
      failed.length ? `${failed.length} failed` : "all green"
    }, ${ran.length} ran, ${flaky.length} flaky, ${skipped.length} skipped`,
    "",
  ];
  const cell = (s: string) =>
    s.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").slice(0, 200);
  if (failed.length) {
    out.push(
      "| Failed | Run again alone | First finding |",
      "| --- | --- | --- |",
    );
    for (const c of failed) {
      const f = c.findings?.[0];
      out.push(
        `| \`${c.check}\` | ${c.retried ? "failed twice" : "no"} | ${
          f ? cell(f.what) : ""
        } |`,
      );
    }
    out.push("");
  }
  if (flaky.length) {
    out.push(
      "Flaky (failed, then passed when run again alone: not red, but look at them):",
      "",
      "| Check | First failure |",
      "| --- | --- |",
    );
    for (const c of flaky) {
      const first = firstFailures(c)[0];
      out.push(
        `| \`${c.check}\` | ${
          first
            ? cell([first.what, first.error].filter(Boolean).join(": "))
            : ""
        } |`,
      );
    }
    out.push("");
  }
  const slow = [...ran].sort((a, b) => b.seconds - a.seconds).slice(0, 5);
  if (slow.length) {
    out.push(
      `Slowest: ${
        slow.map((c) => `\`${c.check}\` ${c.seconds.toFixed(0)} s`).join(", ")
      }. ${
        (ran.reduce((s, c) => s + c.seconds, 0) / 60).toFixed(1)
      } min of checks in all.`,
      "",
    );
  }
  return out.join("\n");
}

/**
 * qa-weights.json from a run: each check's measured seconds (the first
 * attempt's when it was run again), the old weight for a check that did not
 * run. Rounded, sorted by name.
 */
export function measuredWeights(
  old: Record<string, number>,
  checks: CheckResult[],
  known: string[],
): Record<string, number> {
  const next: Record<string, number> = { ...old };
  for (const c of checks) {
    if (c.skipped || !known.includes(c.check)) continue;
    const first = (c.details?.firstRun as { seconds?: number })?.seconds;
    next[c.check] = Math.round(first ?? c.seconds);
  }
  return Object.fromEntries(
    Object.keys(next).sort().map((k) => [k, next[k]]),
  );
}

// ---------------------------------------------------------------------------
// Browser sessions

export interface Session {
  m: MarionetteClient;
  child: Deno.ChildProcess;
  profile: string;
  started: number;
  /** The temporary USERPROFILE, APPDATA, LOCALAPPDATA... it runs in. */
  sandbox: Record<string, string>;
}

// --port-base: several runs side by side (hune/autotest.ts --multi).
export let nextPort = Number(arg("--port-base", "2900"));

export function exeOf(bin: string): string {
  return path.join(bin, IS_WINDOWS ? "hune.exe" : "hune-bin");
}

export async function waitPort(port: number, seconds = 90): Promise<void> {
  for (let i = 0; i < seconds; i++) {
    try {
      (await Deno.connect({ hostname: "127.0.0.1", port })).close();
      return;
    } catch {
      await sleep(1000);
    }
  }
  throw new Error(`Marionette did not open port ${port}`);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function prefLine(
  name: string,
  value: string | number | boolean,
): string {
  return `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`;
}

/**
 * A browser whose first content process never started (#49): the window is
 * up, Marionette answers or not, but no child process exists, so the first
 * page stays about:blank. Seen on the Windows runner in 3 of the 3 failing
 * runs of 2026-12-08 (evidence: remote false, busy true, only the parent
 * process after 43 s, "remoteTab is null" and SanityTestChecks
 * "addMessageListener" TypeErrors), whichever check it hit. The cause found
 * since is the null device as the browser's standard output (#398, launchHune
 * in qa-sandbox.ts): with pipes this should not come back.
 */
export class ColdStartError extends Error {}

/** A start that failed the way a cold, half-started browser does. */
export function isColdStart(e: unknown): boolean {
  if (e instanceof ColdStartError) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return /Failed to connect to Marionette|Marionette did not open port|NewSession timed out/
    .test(msg);
}

/**
 * Runs `attempt` and, when it fails like a cold start, once more. The
 * attempt gets its number (0, then 1): only the first one is strict about
 * the content process, so a setup that has none never fails twice.
 */
export async function retryColdStart<T>(
  attempt: (n: number) => Promise<T>,
  onRetry?: (e: unknown) => void,
): Promise<T> {
  try {
    return await attempt(0);
  } catch (e) {
    if (!isColdStart(e)) throw e;
    onRetry?.(e);
    return await attempt(1);
  }
}

/** Seconds a started browser gets to launch its first content process. */
export const FIRST_PROCESS_WAIT = 20;

export async function start(
  bin: string,
  opts: StartOptions = {},
): Promise<Session> {
  return await retryColdStart(
    (n) => startOnce(bin, opts, opts.coldStart !== false && n === 0),
    (e) =>
      console.warn(
        `[qa] cold start (#49), starting again: ${
          e instanceof Error ? e.message.split("\n")[0] : e
        }`,
      ),
  );
}

export interface StartOptions {
  profile?: string;
  prefs?: Record<string, string | number | boolean>;
  env?: Record<string, string>;
  /** A real window (packs check on CI only: WebGPU needs the GPU process). */
  headed?: boolean;
  /** After the profile, as from a link: `hune.exe <url>`. */
  args?: string[];
  /** Another Gecko browser than bin's Hune (hune/autotest-bench.ts). */
  exe?: string;
  /** false: do not restart a browser that has no content process (the prelaunch check measures exactly that). */
  coldStart?: boolean;
}

async function startOnce(
  bin: string,
  opts: StartOptions,
  probe: boolean,
): Promise<Session> {
  const port = nextPort++;
  const profile = opts.profile ??
    Deno.makeTempDirSync({ prefix: "hune-qa-profile-" });
  const lines = [prefLine("marionette.port", port)];
  // "auto" follows the runner's Windows transparency switch, unknown there:
  // every check sees the full look unless it asks for the reduced one.
  // Same for motion: the runner's Windows has animation effects off, which
  // Gecko reports as reduced motion and the transitions (icons only, space
  // switch) are then cut. 0 = motion on.
  const prefs = {
    "hune.ui.reduceTransparency": "off",
    "ui.prefersReducedMotion": 0,
    // Hune's blocker is on, without lists: hundreds of starts must not each
    // download them (hune/qa-blocker.ts serves its own).
    "hune.blocker.sources": "https://lists.invalid/none.txt",
    ...opts.prefs,
  };
  for (const [k, v] of Object.entries(prefs)) {
    lines.push(prefLine(k, v));
  }
  // user.js is read at every start: rewrite it with this run's port.
  Deno.writeTextFileSync(
    path.join(profile, "user.js"),
    lines.join("\n") + "\n",
  );
  const env: Record<string, string> = {
    MOZ_CRASHREPORTER_DISABLE: "1",
    ...(opts.headed ? {} : {
      MOZ_HEADLESS: "1",
      MOZ_HEADLESS_WIDTH: "1440",
      MOZ_HEADLESS_HEIGHT: "900",
    }),
    MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1",
    ...(opts.env ?? {}),
  };
  const started = Date.now();
  const { child, sandbox } = launchHune(opts.exe ?? exeOf(bin), {
    args: [
      ...(opts.headed ? [] : ["--headless"]),
      "--marionette",
      "--no-remote",
      "-profile",
      profile,
      ...(opts.args ?? []),
    ],
    env,
  });
  try {
    await waitPort(port);
    const m = await MarionetteClient.connect(port);
    await m.setContext("chrome");
    await poll(
      () =>
        m.executeScript(
          "return !!(window.gBrowser && gBrowser.tabs.length && window.delayedStartupPromise);",
        ),
      Boolean,
      60,
    );
    if (probe) {
      const up = await poll(
        () =>
          m.executeScript(
            "return ChromeUtils.getAllDOMProcesses().length > 1;",
          ),
        Boolean,
        FIRST_PROCESS_WAIT,
      );
      if (!up) {
        throw new ColdStartError(
          `no content process after ${FIRST_PROCESS_WAIT} s`,
        );
      }
    }
    try {
      await m.send("WebDriver:SetWindowRect", { width: 1440, height: 900 });
    } catch { /* screenshots keep the default size */ }
    return { m, child, profile, started, sandbox };
  } catch (e) {
    try {
      child.kill();
    } catch { /* gone */ }
    await child.status;
    throw e;
  }
}

export async function quit(s: Session): Promise<boolean> {
  try {
    await s.m.setContext("chrome");
    await s.m.send("Marionette:Quit", { flags: ["eAttemptQuit"] });
  } catch { /* the connection closes as the browser quits */ }
  const timer = setTimeout(() => {
    try {
      s.child.kill();
    } catch { /* gone */ }
  }, 30_000);
  const status = await s.child.status;
  clearTimeout(timer);
  return status.success;
}

export async function poll<T>(
  fn: () => Promise<T>,
  ok: (v: T) => boolean,
  seconds = 20,
): Promise<T> {
  let last: T;
  try {
    last = await fn();
  } catch {
    last = undefined as T;
  }
  for (let i = 0; i < seconds * 4 && !ok(last); i++) {
    await sleep(250);
    try {
      last = await fn();
    } catch { /* the page may be navigating */ }
  }
  return last;
}

export const CONSOLE_ERRORS = `
  const since = arguments[0];
  return Services.console.getMessageArray()
    .filter(e => e instanceof Ci.nsIScriptError &&
      !(e.flags & Ci.nsIScriptError.warningFlag) &&
      !(e.flags & Ci.nsIScriptError.infoFlag) &&
      e.timeStamp >= since)
    .map(e => ({ source: (e.sourceName || "") + (e.lineNumber ? ":" + e.lineNumber : ""),
      message: e.errorMessage, time: e.timeStamp }));
`;

export async function consoleErrors(
  m: MarionetteClient,
  since: number,
): Promise<ConsoleError[]> {
  await m.setContext("chrome");
  return await m.executeScript(CONSOLE_ERRORS, [since]);
}

export async function chromeNow(m: MarionetteClient): Promise<number> {
  await m.setContext("chrome");
  return await m.executeScript("return Date.now();");
}

/**
 * Opens url in a new selected tab and switches Marionette to it. The handle
 * is the new tab's own browsing context id: the last handle of the window is
 * not always the new tab while an old one is still closing (issue #49).
 */
export async function openTab(m: MarionetteClient, url: string): Promise<void> {
  await m.setContext("chrome");
  const id = String(
    await m.executeScript(
      "const t = gBrowser.addTrustedTab(arguments[0]); gBrowser.selectedTab = t; return t.linkedBrowser.browsingContext?.id ?? '';",
      [url],
    ),
  );
  const handles: string[] = await m.send("WebDriver:GetWindowHandles");
  await m.send("WebDriver:SwitchToWindow", {
    handle: handles.includes(id) ? id : handles[handles.length - 1],
  });
  await m.setContext("content");
}

export async function closeOtherTabs(m: MarionetteClient): Promise<void> {
  await m.setContext("chrome");
  const keep = String(
    await m.executeScript(
      "for (const t of [...gBrowser.tabs]) if (t !== gBrowser.selectedTab) gBrowser.removeTab(t, { animate: false }); return gBrowser.selectedBrowser.browsingContext?.id ?? '';",
    ),
  );
  // The next page must not open while a closing tab still holds a handle.
  const handles: string[] = await poll(
    () => m.send("WebDriver:GetWindowHandles"),
    (h: string[]) => Array.isArray(h) && h.length === 1,
    10,
  );
  await m.send("WebDriver:SwitchToWindow", {
    handle: handles?.includes?.(keep) ? keep : handles[0],
  });
}

/**
 * The pages of the check that start a content process (`web`, `file`): the
 * only ones that issue #49 leaves blank.
 */
export const STARTS_A_PROCESS = ["certerror", "pdf"];

/** What a tab looks like when it is not drawn (evidence for #49). */
export async function tabState(m: MarionetteClient): Promise<string> {
  try {
    await m.setContext("chrome");
    const chrome = await m.executeScript(
      "const b = gBrowser.selectedBrowser; return JSON.stringify({ tabs: gBrowser.tabs.length, uri: b.currentURI?.spec, bc: b.browsingContext?.id, busy: gBrowser.selectedTab.hasAttribute('busy'), remote: b.isRemoteBrowser });",
    );
    const procs = await m.executeScript(
      "return ChromeUtils.getAllDOMProcesses().map((p) => p.remoteType || 'parent').join(',');",
    );
    const handles = await m.send("WebDriver:GetWindowHandles");
    await m.setContext("content");
    const content = await m.executeScript(
      "return JSON.stringify({ href: location.href, ready: document.readyState, viewer: !!document.querySelector('#viewer'), pages: document.querySelectorAll('.page').length });",
    );
    return `not drawn: processes=${procs} chrome=${chrome} handles=${
      JSON.stringify(handles)
    } content=${content}`;
  } catch (e) {
    return `not drawn, state unreadable: ${e}`;
  }
}

/**
 * A function, as source for a chrome script, that reads where a tab's
 * load stands (#49, a load that never commits): its browser's remoteness,
 * process type, frame loader and remote tab, whether a document is
 * loading, and the content processes up. `(browser, tab) => {...}`.
 */
export const BROWSER_STATE = `(b, tab) => {
  let loadingDocument = null;
  try { loadingDocument = b.webProgress?.isLoadingDocument ?? null; } catch (e) { loadingDocument = "unreadable"; }
  return {
    uri: b.currentURI?.spec ?? null,
    remote: b.isRemoteBrowser,
    remoteType: b.remoteType ?? null,
    frameLoader: !!b.frameLoader,
    remoteTab: !!b.frameLoader?.remoteTab,
    loadingDocument,
    busy: tab ? tab.hasAttribute("busy") : null,
    selected: tab ? tab === tab.documentGlobal.gBrowser.selectedTab : null,
    processes: ChromeUtils.getAllDOMProcesses().map((p) => p.remoteType || "parent"),
  };
}`;

/**
 * One more try of a page that never loaded (#49): the tab Marionette is on
 * is selected again and loads `url` again (reload() when it already holds
 * it). Resolves to the tab's state before the retry, for the report; the
 * context is back on content.
 */
export async function retryLoad(
  m: MarionetteClient,
  url: string,
): Promise<Record<string, unknown>> {
  let state: Record<string, unknown>;
  try {
    // A string answer comes wrapped as { value }, an array does not.
    const got = await m.send("WebDriver:GetWindowHandle");
    const handle = String(got?.value ?? got);
    await m.setContext("chrome");
    state = await m.executeScript(
      `const [handle, url] = arguments;
       const tab = gBrowser.tabs.find((t) => String(t.linkedBrowser.browsingContext?.id) === handle || String(t.linkedBrowser.browserId) === handle);
       const b = (tab ?? gBrowser.selectedTab).linkedBrowser;
       const state = { tabFound: !!tab, tabs: gBrowser.tabs.length,
         selectedUri: gBrowser.selectedBrowser.currentURI?.spec ?? null,
         ...(${BROWSER_STATE})(b, tab ?? gBrowser.selectedTab) };
       if (tab) gBrowser.selectedTab = tab;
       if (b.currentURI?.spec === url) b.reload();
       else b.loadURI(Services.io.newURI(url), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
       return state;`,
      [handle, url],
    );
  } catch (e) {
    state = { unreadable: String(e) };
  }
  try {
    await m.setContext("content");
  } catch { /* the caller's next call says */ }
  return state;
}

/**
 * More evidence for a page that never came (#49), read from the window:
 * the content processes (a launch that never ends leaves none at all), the
 * selected browser's size and remoteness (a paint problem would leave a
 * remote browser on a loaded page), what the page area paints, whether the
 * first-paint sheet still applies, and the errors logged since `since`
 * (the browser's Date.now(), see chromeNow).
 */
export async function blankEvidence(
  m: MarionetteClient,
  since: number,
): Promise<Record<string, unknown>> {
  try {
    await m.setContext("chrome");
    const win = await m.executeScript(`
      const b = gBrowser.selectedBrowser, r = b.getBoundingClientRect();
      const panels = document.getElementById("tabbrowser-tabpanels");
      return {
        processes: ChromeUtils.getAllDOMProcesses().map((p) => p.remoteType || "parent"),
        children: Services.ppmm.childCount,
        browser: { w: Math.round(r.width), h: Math.round(r.height),
          remote: b.isRemoteBrowser, remoteType: b.remoteType ?? null,
          uri: b.currentURI?.spec, busy: gBrowser.selectedTab.hasAttribute("busy") },
        panelsBackground: panels ? getComputedStyle(panels).backgroundColor : null,
        firstPaintSheet: !document.documentElement.hasAttribute("hune-theme"),
        uptimeMs: Math.round(performance.now()),
      };`);
    const errors = await consoleErrors(m, since);
    return { ...win as Record<string, unknown>, errors: errors.slice(-15) };
  } catch (e) {
    return { unreadable: String(e) };
  }
}

export function finding(
  check: string,
  what: string,
  error: string,
  severity: Severity,
  where?: string,
): Finding {
  return { check, what, error, severity, ...(where ? { where } : {}) };
}

/**
 * The known first-page flake (issue #49): the first web page of a run stays
 * about:blank. True when there is at least one finding and every one of them
 * has that signature, so a real defect next to it is never retried away.
 */
export function isBlankFlake(findings: Finding[]): boolean {
  return findings.length > 0 &&
    findings.every((f) =>
      /stayed blank|did not open|about:blank/i.test(
        `${f.what} ${f.error}`,
      )
    );
}

/**
 * A tag added to each result's name and file (`<check>@<tag>`): a check run
 * several times in one report (qa.ts --tag, --times) keeps every result.
 */
let resultTag = "";
export function setResultTag(tag: string): void {
  resultTag = tag;
}

export async function runCheck(
  name: string,
  fn: (details: Record<string, unknown>, findings: Finding[]) => Promise<
    string | void
  >,
  previous?: CheckResult,
): Promise<CheckResult> {
  const t0 = Date.now();
  let details: Record<string, unknown> = {};
  let findings: Finding[] = [];
  let skipped: string | undefined;
  let firstAttempt: Finding[] | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    details = {};
    findings = [];
    skipped = undefined;
    try {
      const s = await fn(details, findings);
      if (typeof s === "string") skipped = s;
    } catch (e) {
      findings.push(
        finding(
          name,
          "check stopped",
          e instanceof Error
            ? `${e.message}
${e.stack ?? ""}`
            : String(e),
          "blocks daily use",
        ),
      );
    }
    if (attempt === 0 && isBlankFlake(findings)) {
      firstAttempt = findings;
      console.log(`[qa] ${name}: first page stayed blank (#49), retrying once`);
      continue;
    }
    break;
  }
  if (firstAttempt) details.retriedAfterBlankFirstPage = firstAttempt;
  const id = resultTag ? `${name}@${resultTag}` : name;
  const run: CheckResult = {
    check: id,
    ok: findings.length === 0,
    ...(skipped ? { skipped } : {}),
    seconds: (Date.now() - t0) / 1000,
    details,
    findings,
  };
  const result = previous ? afterRetry(previous, run) : run;
  Deno.writeTextFileSync(
    path.join(OUT, `qa-${id}.json`),
    JSON.stringify(result, null, 2),
  );
  console.log(
    `[qa] ${result.ok ? "ok  " : skipped ? "skip" : "FAIL"} ${id} (${
      run.seconds.toFixed(0)
    } s)${result.flaky ? " flaky: passed when run again alone" : ""}${
      result.retried ? " (failed again when run alone)" : ""
    }${skipped ? `: ${skipped}` : ""}${
      findings.length ? `: ${findings.length} finding(s)` : ""
    }`,
  );
  return result;
}

// ---------------------------------------------------------------------------
// Checks
