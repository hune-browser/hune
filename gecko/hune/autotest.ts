// SPDX-License-Identifier: MPL-2.0
//
// Hune's local autotest (docs/autotest.md): installs a build in a folder of
// its own, runs the phases (qa, explore, monkey, import, compare) one at a
// time under a watchdog, writes everything to disk as it goes, builds a
// report, cleans up what it made, and may shut the machine down.
//
//   deno run -A hune/autotest.ts run [--setup <Hune-setup.exe> | --zip <portable.zip> | --bin <Hune folder>]
//       [--quick] [--only qa,explore,...] [--skip compare] [--minutes 5] [--seed N]
//       [--multi N] [--quiet] [--resume <run folder>] [--retry-interrupted]
//       [--baseline hune/autotest-baseline.json] [--no-screenshots] [--no-cleanup]
//       [--restore-registry] [--source <profile> --family gecko|chromium --browser zen]
//       [--other <zen.exe>] [--shutdown] [--runs <folder>]
//   deno run -A hune/autotest.ts install --setup <exe> | --zip <zip> [--run <run folder>]
//   deno run -A hune/autotest.ts report --run <run folder> [--baseline <file>]
//   deno run -A hune/autotest.ts cleanup --run <run folder>
//   deno run -A hune/autotest.ts compare-runs <before.json> <after.json> [--out <file.md>]
//   deno run -A hune/autotest.ts baseline --run <run folder> [--file <baseline.json>]
//   deno run -A hune/autotest.ts shutdown-arm --run <run folder>
//   deno run -A hune/autotest.ts shutdown-disarm --run <run folder>
//
// Nothing here needs administrator rights: a per-user install (/CURRENTUSER)
// in the run's own folder, HKCU only, no service. Every folder, process,
// install and registry key the run makes is written to manifest.jsonl
// before it is made; `cleanup` works from that list only
// (autotest-core.ts cleanupPlan) and never touches the user's own Hune, Zen
// or Firefox.

import * as path from "@std/path";
import { arg, ROOT } from "./qa-core.ts";
import {
  type AutotestReport,
  BACKUP_KEYS,
  type Baseline,
  batches,
  buildReport,
  cleanupPlan,
  compareRuns,
  fromQaReport,
  INSTALL_KEYS,
  interrupted,
  isInside,
  lastStatus,
  type ManifestEntry,
  parseJournal,
  parseManifest,
  type PhaseName,
  type PhaseResult,
  plan,
  type PlannedStep,
  protectedPaths,
  renderComparison,
  renderReport,
  resumeDecision,
  runName,
  shutdownBlocker,
  type StepStatus,
} from "./autotest-core.ts";

const IS_WINDOWS = Deno.build.os === "windows";
const env = (k: string) => Deno.env.get(k);
const flag = (n: string) => Deno.args.includes(n);

/** Phase scripts, by phase. */
const SCRIPTS: Record<PhaseName, string> = {
  qa: "qa.ts",
  explore: "qa-explore.ts",
  monkey: "qa-monkey.ts",
  import: "autotest-import.ts",
  compare: "autotest-bench.ts",
};

interface RunInfo {
  run: string;
  dir: string;
  work: string;
  started: string;
  boot: string;
  bin: string;
  options: Record<string, unknown>;
  steps: PlannedStep[];
}

// ---------------------------------------------------------------------------
// Small process helpers: never a browser (browsers go through launchHune).

async function exec(
  cmd: string,
  args: string[],
  opts: { timeoutMs?: number; env?: Record<string, string> } = {},
): Promise<{ code: number; out: string }> {
  if (/(^|[\\/])(hune|zen|firefox)(\.exe)?$/i.test(cmd)) {
    throw new Error("browsers start through launchHune, not exec");
  }
  const child = new Deno.Command(cmd, {
    args,
    stdout: "piped",
    stderr: "piped",
    ...(opts.env ? { env: opts.env } : {}),
  }).spawn();
  const timer = opts.timeoutMs
    ? setTimeout(() => {
      try {
        child.kill();
      } catch { /* gone */ }
    }, opts.timeoutMs)
    : undefined;
  const o = await child.output();
  clearTimeout(timer);
  return {
    code: o.code,
    out: new TextDecoder().decode(o.stdout) +
      new TextDecoder().decode(o.stderr),
  };
}

async function powershell(script: string): Promise<string> {
  if (!IS_WINDOWS) return "";
  const r = await exec("powershell", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    script,
  ]);
  return r.out.trim();
}

async function belowNormal(pid: number): Promise<void> {
  await powershell(
    `try { (Get-Process -Id ${pid}).PriorityClass = 'BelowNormal' } catch {}`,
  );
}

async function bootTime(): Promise<string> {
  return await powershell(
    "(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToUniversalTime().ToString('o')",
  );
}

async function regExists(key: string): Promise<boolean> {
  if (!IS_WINDOWS) return false;
  return (await exec("reg", ["query", key])).code === 0;
}

// ---------------------------------------------------------------------------
// Run folder files

function appendLine(file: string, value: unknown): void {
  Deno.mkdirSync(path.dirname(file), { recursive: true });
  Deno.writeTextFileSync(file, JSON.stringify(value) + "\n", { append: true });
}

const manifestFile = (dir: string) => path.join(dir, "manifest.jsonl");
const journalFile = (dir: string) => path.join(dir, "progress.jsonl");

/** Written down before the thing is made. */
function record(dir: string, e: ManifestEntry): void {
  appendLine(manifestFile(dir), e);
}

function journal(
  dir: string,
  step: string,
  status: StepStatus,
  extra: Record<string, unknown> = {},
): void {
  appendLine(journalFile(dir), { step, status, t: Date.now(), ...extra });
  console.log(
    `[autotest] ${step}: ${status}${extra.note ? ` (${extra.note})` : ""}`,
  );
}

function readText(file: string): string {
  try {
    return Deno.readTextFileSync(file);
  } catch {
    return "";
  }
}

function readInfo(dir: string): RunInfo {
  return JSON.parse(Deno.readTextFileSync(path.join(dir, "run.json")));
}

function writeInfo(info: RunInfo): void {
  Deno.writeTextFileSync(
    path.join(info.dir, "run.json"),
    JSON.stringify(info, null, 2),
  );
}

function runsRoot(): string {
  return path.resolve(arg("--runs", path.join(ROOT, "_dist", "hune-autotest")));
}

// ---------------------------------------------------------------------------
// Install

/** A folder to make, written down first. */
function makeDir(run: string, dir: string): string {
  record(run, { kind: "dir", path: dir });
  Deno.mkdirSync(dir, { recursive: true });
  return dir;
}

function findExe(dir: string): string | null {
  for (const e of Deno.readDirSync(dir)) {
    const p = path.join(dir, e.name);
    if (e.isFile && e.name.toLowerCase() === "hune.exe") return p;
    if (e.isDirectory) {
      const found = findExe(p);
      if (found) return found;
    }
  }
  return null;
}

/** Hune's registry keys missing now: the run may delete them at the end. */
async function recordAbsentKeys(run: string): Promise<void> {
  for (const key of INSTALL_KEYS) {
    if (!(await regExists(key))) record(run, { kind: "regKey", key });
  }
}

async function install(info: RunInfo): Promise<string> {
  const setup = arg("--setup", "");
  const zip = arg("--zip", "");
  const target = path.join(info.work, "install");
  if (zip) {
    await recordAbsentKeys(info.dir);
    makeDir(info.dir, target);
    const r = await exec("tar", ["-xf", path.resolve(zip), "-C", target], {
      timeoutMs: 600_000,
    });
    if (r.code !== 0) throw new Error(`unzip failed: ${r.out.slice(-400)}`);
    const exe = findExe(target);
    if (!exe) throw new Error("hune.exe not found in the zip");
    return path.dirname(exe);
  }
  if (!setup) throw new Error("install: --setup <exe> or --zip <zip>");
  if (!IS_WINDOWS) throw new Error("the installer is Windows only");
  const real = await regExists(INSTALL_KEYS[0]);
  if (real && !flag("--restore-registry")) {
    throw new Error(
      "a Hune is installed for this user: its installer shares the registration, so the test install would replace it and its uninstall remove it. Use --zip <portable zip> (nothing registered), or --restore-registry to save and put back Hune's keys and Start menu shortcuts.",
    );
  }
  if (real) {
    const regDir = makeDir(info.dir, path.join(info.work, "registry"));
    let n = 0;
    for (const key of BACKUP_KEYS) {
      if (!(await regExists(key))) continue;
      const file = path.join(regDir, `${n++}.reg`);
      record(info.dir, { kind: "regBackup", key, file });
      await exec("reg", ["export", key, file, "/y"]);
    }
    const programs = path.join(
      env("APPDATA") ?? "",
      "Microsoft",
      "Windows",
      "Start Menu",
      "Programs",
    );
    const copies = makeDir(info.dir, path.join(info.work, "shortcuts"));
    try {
      for (const e of Deno.readDirSync(programs)) {
        if (!e.isFile || !/hune.*\.lnk$/i.test(e.name)) continue;
        const copy = path.join(copies, e.name);
        record(info.dir, {
          kind: "fileBackup",
          path: path.join(programs, e.name),
          copy,
        });
        Deno.copyFileSync(path.join(programs, e.name), copy);
      }
    } catch { /* no Start menu folder */ }
  }
  await recordAbsentKeys(info.dir);
  record(info.dir, {
    kind: "install",
    dir: target,
    uninstaller: path.join(target, "unins000.exe"),
  });
  record(info.dir, { kind: "dir", path: target });
  const log = path.join(info.work, "install.log");
  const r = await exec(path.resolve(setup), [
    "/VERYSILENT",
    "/SUPPRESSMSGBOXES",
    "/NORESTART",
    "/NOCANCEL",
    "/SP-",
    "/CURRENTUSER",
    `/DIR=${target}`,
    `/LOG=${log}`,
    "/TASKS=",
  ], { timeoutMs: 15 * 60_000 });
  if (r.code !== 0 || !findExe(target)) {
    throw new Error(`setup failed (exit ${r.code}); log: ${log}`);
  }
  return target;
}

// ---------------------------------------------------------------------------
// Phases under the watchdog

/**
 * Stops what a step started: its process tree, then Hune processes of the
 * test install (only when the build lives in the run's work folder, never
 * the user's own Hune).
 */
async function killTree(pid: number, bin: string, work: string): Promise<void> {
  if (!IS_WINDOWS) {
    try {
      Deno.kill(pid, "SIGKILL");
    } catch { /* gone */ }
    return;
  }
  await exec("taskkill", ["/PID", String(pid), "/T", "/F"]);
  if (!isInside(bin, work)) return;
  await powershell(
    `Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.ToLower().StartsWith('${
      bin.toLowerCase().replaceAll("'", "''")
    }') } | Stop-Process -Force`,
  );
}

async function runStep(
  info: RunInfo,
  step: PlannedStep,
  portBase: number,
): Promise<StepStatus> {
  const out = path.join(info.dir, step.id);
  Deno.mkdirSync(out, { recursive: true });
  const tmp = path.join(info.work, "tmp", step.id);
  Deno.mkdirSync(tmp, { recursive: true });
  const script = path.join(ROOT, "hune", SCRIPTS[step.phase]);
  const common = [
    "--bin",
    info.bin,
    "--out",
    out,
    "--port-base",
    String(portBase),
  ];
  const extra: string[] = [];
  if (step.phase !== "qa") {
    extra.push("--step", step.id);
    if (info.options.quiet) extra.push("--quiet");
    if (info.options.resumed) extra.push("--resume");
  }
  if (step.phase === "monkey" && info.options.seed) {
    extra.push("--seed", String(info.options.seed));
  }
  if (step.phase === "import") {
    extra.push("--work", path.join(info.work, "import"));
    for (const k of ["--source", "--family", "--browser"]) {
      const v = info.options[k.slice(2)];
      if (v) extra.push(k, String(v));
    }
  }
  if (step.phase === "compare" && info.options.other) {
    extra.push("--other", String(info.options.other));
  }
  const t0 = Date.now();
  journal(info.dir, step.id, "start");
  const child = new Deno.Command(Deno.execPath(), {
    args: ["run", "-A", script, ...common, ...step.args, ...extra],
    cwd: ROOT,
    env: { TEMP: tmp, TMP: tmp, TMPDIR: tmp },
    stdout: "piped",
    stderr: "piped",
  }).spawn();
  record(info.dir, { kind: "process", pid: child.pid, image: "deno.exe" });
  const logFile = await Deno.open(path.join(out, "log.txt"), {
    create: true,
    append: true,
    write: true,
  });
  const pipe = (s: ReadableStream<Uint8Array>) =>
    s.pipeTo(new WritableStream({ write: (c) => void logFile.writeSync(c) }))
      .catch(() => {});
  const piped = Promise.all([pipe(child.stdout), pipe(child.stderr)]);
  let timedOut = false;
  const timer = setTimeout(async () => {
    timedOut = true;
    await killTree(child.pid, info.bin, info.work);
  }, step.timeout * 1000);
  const status = await child.status;
  clearTimeout(timer);
  await piped;
  logFile.close();
  const seconds = Math.round((Date.now() - t0) / 1000);
  if (step.phase === "qa") {
    await exec(Deno.execPath(), [
      "run",
      "-A",
      path.join(ROOT, "hune", "qa.ts"),
      "report",
      "--out",
      out,
    ]);
    try {
      const qa = JSON.parse(
        Deno.readTextFileSync(path.join(out, "qa-report.json")),
      );
      Deno.writeTextFileSync(
        path.join(out, `phase-${step.id}.json`),
        JSON.stringify(fromQaReport(qa, seconds), null, 2),
      );
    } catch { /* no report: the step is failed below */ }
  }
  const result: StepStatus = timedOut
    ? "timeout"
    : status.success
    ? "done"
    : "failed";
  journal(info.dir, step.id, result, {
    seconds,
    ...(timedOut ? { note: `over ${step.timeout} s` } : {}),
  });
  return result;
}

// ---------------------------------------------------------------------------
// Report

function readPhase(dir: string, step: string): PhaseResult | null {
  try {
    return JSON.parse(
      Deno.readTextFileSync(path.join(dir, step, `phase-${step}.json`)),
    );
  } catch {
    return null;
  }
}

function readBaseline(file: string): Baseline | null {
  try {
    return JSON.parse(Deno.readTextFileSync(file));
  } catch {
    return null;
  }
}

const DEFAULT_BASELINE = path.join(ROOT, "hune", "autotest-baseline.json");

function writeReport(
  info: RunInfo,
  cleanup: AutotestReport["cleanup"],
  notes: string[] = [],
): AutotestReport {
  const lines = parseJournal(readText(journalFile(info.dir)));
  const last = lastStatus(lines);
  const results: Record<string, PhaseResult | null> = {};
  for (const s of info.steps) results[s.id] = readPhase(info.dir, s.id);
  const ended = new Date();
  const mem = (() => {
    try {
      return Math.round(Deno.systemMemoryInfo().total / 1024 ** 3);
    } catch {
      return undefined;
    }
  })();
  let build = "";
  try {
    build = Deno.readTextFileSync(path.join(info.bin, "application.ini")).match(
      /^Version=(.+)$/m,
    )?.[1]?.trim() ?? "";
  } catch { /* no version */ }
  const report = buildReport({
    run: info.run,
    machine: {
      started: info.started,
      ended: ended.toISOString(),
      seconds: Math.round((ended.getTime() - Date.parse(info.started)) / 1000),
      os: `${Deno.build.os} ${Deno.osRelease()}`,
      cpus: navigator.hardwareConcurrency,
      ...(mem ? { memoryGB: mem } : {}),
      ...(build ? { build } : {}),
    },
    steps: info.steps.map((s) => ({
      step: s.id,
      phase: s.phase,
      journal: last.get(s.id),
      note: lines.filter((l) => l.step === s.id).pop()?.note,
    })),
    results,
    baseline: readBaseline(String(info.options.baseline ?? DEFAULT_BASELINE)),
    cleanup,
    notes,
  });
  Deno.writeTextFileSync(
    path.join(info.dir, "autotest-report.json"),
    JSON.stringify(report, null, 2),
  );
  Deno.writeTextFileSync(
    path.join(info.dir, "autotest-report.md"),
    renderReport(report),
  );
  console.log(
    `[autotest] report: ${path.join(info.dir, "autotest-report.md")}`,
  );
  return report;
}

// ---------------------------------------------------------------------------
// Cleanup, from the manifest only

async function cleanup(
  info: RunInfo,
): Promise<NonNullable<AutotestReport["cleanup"]>> {
  const entries = parseManifest(readText(manifestFile(info.dir)));
  const actions = cleanupPlan(entries, info.work, protectedPaths(env));
  const failed: string[] = [];
  const refused: string[] = [];
  for (const a of actions) {
    try {
      if (a.do === "refuse") refused.push(`${a.what}: ${a.why}`);
      else if (a.do === "kill") {
        if (IS_WINDOWS) {
          const alive = (await exec("tasklist", [
            "/FI",
            `PID eq ${a.pid}`,
            "/FO",
            "CSV",
            "/NH",
          ])).out;
          if (
            new RegExp(`"${a.image.replace(".", "\\.")}","${a.pid}"`, "i").test(
              alive,
            )
          ) {
            await exec("taskkill", ["/PID", String(a.pid), "/T", "/F"]);
          }
        }
      } else if (a.do === "uninstall") {
        try {
          Deno.statSync(a.uninstaller);
        } catch {
          continue;
        }
        const r = await exec(a.uninstaller, [
          "/VERYSILENT",
          "/SUPPRESSMSGBOXES",
          "/NORESTART",
        ], {
          timeoutMs: 10 * 60_000,
        });
        // The uninstaller copies itself to TEMP and returns at once.
        for (let i = 0; i < 60; i++) {
          try {
            Deno.statSync(a.uninstaller);
            await new Promise((ok) => setTimeout(ok, 2000));
          } catch {
            break;
          }
        }
        if (r.code !== 0) failed.push(`uninstall ${a.dir}: exit ${r.code}`);
      } else if (a.do === "deleteKey") {
        if (await regExists(a.key)) {
          const r = await exec("reg", ["delete", a.key, "/f"]);
          if (r.code !== 0) failed.push(`registry ${a.key}`);
        }
      } else if (a.do === "importReg") {
        const r = await exec("reg", ["import", a.file]);
        if (r.code !== 0) failed.push(`registry put back ${a.key}`);
      } else if (a.do === "restoreFile") {
        Deno.copyFileSync(a.copy, a.path);
      } else if (a.do === "delete") {
        Deno.removeSync(a.path, { recursive: true });
      }
    } catch (e) {
      if (!(e instanceof Deno.errors.NotFound)) {
        failed.push(
          `${a.do} ${"path" in a ? a.path : ""}: ${
            e instanceof Error ? e.message : e
          }`,
        );
      }
    }
  }
  if (info.options.screenshots === false) {
    for (const s of info.steps) {
      try {
        Deno.removeSync(path.join(info.dir, s.id, "shots"), {
          recursive: true,
        });
      } catch { /* none */ }
    }
  }
  const result = { ok: !failed.length && !refused.length, refused, failed };
  Deno.writeTextFileSync(
    path.join(info.dir, "cleanup.json"),
    JSON.stringify(result, null, 2),
  );
  return result;
}

// ---------------------------------------------------------------------------
// Commands

function phasesArg(name: string): PhaseName[] | undefined {
  const v = arg(name, "");
  return v ? v.split(",").map((x) => x.trim() as PhaseName) : undefined;
}

async function newRun(): Promise<RunInfo> {
  const started = new Date();
  const run = runName(started);
  const dir = path.join(runsRoot(), run);
  Deno.mkdirSync(dir, { recursive: true });
  const work = path.join(
    Deno.env.get("TEMP") ?? Deno.makeTempDirSync(),
    "hune-autotest",
    run,
  );
  const info: RunInfo = {
    run,
    dir,
    work,
    started: started.toISOString(),
    boot: await bootTime(),
    bin: arg("--bin", "") ? path.resolve(arg("--bin", "")) : "",
    options: {
      quick: flag("--quick"),
      quiet: flag("--quiet"),
      seed: arg("--seed", "") || undefined,
      multi: Number(arg("--multi", "1")),
      baseline: arg("--baseline", DEFAULT_BASELINE),
      screenshots: !flag("--no-screenshots"),
      source: arg("--source", "") || undefined,
      family: arg("--family", "") || undefined,
      browser: arg("--browser", "") || undefined,
      other: arg("--other", "") || undefined,
      shutdown: flag("--shutdown"),
    },
    steps: plan({
      quick: flag("--quick"),
      only: phasesArg("--only"),
      skip: phasesArg("--skip"),
      monkeyMinutes: arg("--minutes", "")
        ? Number(arg("--minutes", "5"))
        : undefined,
      multi: Number(arg("--multi", "1")),
    }),
  };
  record(dir, { kind: "dir", path: work });
  Deno.mkdirSync(path.join(work, "tmp"), { recursive: true });
  writeInfo(info);
  if (flag("--shutdown")) {
    Deno.writeTextFileSync(path.join(dir, "shutdown.armed"), "");
  }
  return info;
}

async function cmdRun(): Promise<number> {
  const resume = arg("--resume", "");
  const info = resume ? readInfo(path.resolve(resume)) : await newRun();
  if (resume) {
    info.options.resumed = true;
    for (
      const s of interrupted(parseJournal(readText(journalFile(info.dir))))
    ) {
      journal(info.dir, s, "interrupted", {
        note: "found unfinished on resume",
      });
    }
    if (flag("--shutdown")) {
      Deno.writeTextFileSync(path.join(info.dir, "shutdown.armed"), "");
    }
    info.options.shutdown = info.options.shutdown || flag("--shutdown");
  }
  await belowNormal(Deno.pid);
  console.log(`[autotest] run ${info.run} -> ${info.dir}`);
  const notes: string[] = [];
  let cleanupResult: AutotestReport["cleanup"] = null;
  try {
    if (!info.bin) {
      if (
        lastStatus(parseJournal(readText(journalFile(info.dir)))).get(
          "install",
        ) !== "done"
      ) {
        journal(info.dir, "install", "start");
        info.bin = await install(info);
        writeInfo(info);
        journal(info.dir, "install", "done", { note: info.bin });
      }
    } else if (!resume) {
      await recordAbsentKeys(info.dir);
    }
    if (!info.bin) throw new Error("no build: --setup, --zip or --bin");
    const lines = parseJournal(readText(journalFile(info.dir)));
    let port = 3100;
    for (const batch of batches(info.steps)) {
      const todo = batch.filter((s) => {
        const d = resumeDecision(lines, s.id, flag("--retry-interrupted"));
        if (d === "skip-interrupted") {
          notes.push(
            `${s.id} was interrupted in an earlier attempt: not run again`,
          );
        }
        return d === "run";
      });
      await Promise.all(todo.map((s, i) => runStep(info, s, port + i * 100)));
      port += 1000;
    }
  } catch (e) {
    notes.push(`run stopped: ${e instanceof Error ? e.message : e}`);
    journal(info.dir, "run", "failed", { note: String(e).slice(0, 300) });
  } finally {
    if (!flag("--no-cleanup")) {
      try {
        cleanupResult = await cleanup(info);
      } catch (e) {
        cleanupResult = { ok: false, refused: [], failed: [String(e)] };
      }
    }
  }
  writeReport(info, cleanupResult, notes);
  const blocker = shutdownBlocker({
    requested: Boolean(info.options.shutdown),
    armed: (() => {
      try {
        Deno.statSync(path.join(info.dir, "shutdown.armed"));
        return true;
      } catch {
        return false;
      }
    })(),
    reportWritten: (() => {
      try {
        return Deno.statSync(path.join(info.dir, "autotest-report.md")).isFile;
      } catch {
        return false;
      }
    })(),
    interruptedSteps: parseJournal(readText(journalFile(info.dir))).filter((
      l,
    ) => l.status === "interrupted")
      .map((l) => l.step),
    rebootedDuringRun: Boolean(info.boot) && (await bootTime()) !== info.boot,
  });
  if (!blocker && IS_WINDOWS) {
    console.log("[autotest] shutting down in 180 s; cancel with: shutdown /a");
    await exec("shutdown", [
      "/s",
      "/t",
      "180",
      "/c",
      "Hune autotest finished. Cancel with: shutdown /a",
    ]);
  } else if (info.options.shutdown) {
    console.log(`[autotest] no shutdown: ${blocker}`);
  }
  return 0;
}

async function main(): Promise<number> {
  const cmd = Deno.args[0];
  if (cmd === "run") return await cmdRun();
  if (cmd === "install") {
    const dir = arg("--run", "");
    const info = dir ? readInfo(path.resolve(dir)) : await newRun();
    journal(info.dir, "install", "start");
    info.bin = await install(info);
    writeInfo(info);
    journal(info.dir, "install", "done", { note: info.bin });
    console.log(
      `[autotest] installed in ${info.bin}; run it with: run --resume ${info.dir}`,
    );
    return 0;
  }
  if (cmd === "report") {
    const info = readInfo(path.resolve(arg("--run", "")));
    if (arg("--baseline", "")) info.options.baseline = arg("--baseline", "");
    let c: AutotestReport["cleanup"] = null;
    try {
      c = JSON.parse(
        Deno.readTextFileSync(path.join(info.dir, "cleanup.json")),
      );
    } catch { /* not cleaned yet */ }
    writeReport(info, c);
    return 0;
  }
  if (cmd === "cleanup") {
    const info = readInfo(path.resolve(arg("--run", "")));
    const r = await cleanup(info);
    console.log(JSON.stringify(r, null, 2));
    return r.ok ? 0 : 1;
  }
  if (cmd === "compare-runs") {
    const [a, b] = Deno.args.slice(1).filter((x) => !x.startsWith("--"));
    const c = compareRuns(
      JSON.parse(Deno.readTextFileSync(a)),
      JSON.parse(Deno.readTextFileSync(b)),
    );
    const text = renderComparison(c);
    if (arg("--out", "")) Deno.writeTextFileSync(arg("--out", ""), text);
    console.log(text);
    return c.added.length ? 1 : 0;
  }
  if (cmd === "baseline") {
    const dir = path.resolve(arg("--run", ""));
    const file = path.resolve(arg("--file", DEFAULT_BASELINE));
    const report: AutotestReport = JSON.parse(
      Deno.readTextFileSync(path.join(dir, "autotest-report.json")),
    );
    const base: Baseline = readBaseline(file) ?? { known: {} };
    for (const f of report.findings) {
      base.known[f.id] ??= `known since ${report.run}: ${f.what}`.slice(0, 200);
    }
    Deno.writeTextFileSync(file, JSON.stringify(base, null, 2) + "\n");
    console.log(
      `[autotest] ${
        Object.keys(base.known).length
      } known finding(s) in ${file}`,
    );
    return 0;
  }
  if (cmd === "shutdown-arm" || cmd === "shutdown-disarm") {
    const file = path.join(path.resolve(arg("--run", "")), "shutdown.armed");
    if (cmd === "shutdown-arm") Deno.writeTextFileSync(file, "");
    else {
      try {
        Deno.removeSync(file);
      } catch { /* not armed */ }
    }
    console.log(
      `[autotest] ${cmd === "shutdown-arm" ? "armed" : "disarmed"}: ${file}`,
    );
    return 0;
  }
  console.log(
    "usage: autotest.ts run | install | report | cleanup | compare-runs | baseline | shutdown-arm | shutdown-disarm (docs/autotest.md)",
  );
  return 2;
}

if (import.meta.main) Deno.exit(await main());
