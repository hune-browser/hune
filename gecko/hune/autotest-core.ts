// SPDX-License-Identifier: MPL-2.0
//
// The pure parts of hune/autotest.ts (docs/autotest.md): run plan, progress
// journal and resume, the cleanup manifest and its guard, stable finding ids,
// baseline and comparison of two runs, the report, the shutdown decision,
// the profile copy filter, import counts and the seeded random generator.
// Nothing here starts a process; hune/autotest_test.ts covers it.

import * as path from "@std/path";

// ---------------------------------------------------------------------------
// Findings

export type Severity = "blocks daily use" | "visible bug" | "cosmetic";

export interface AutoFinding {
  /** Stable across runs: phase, check and the wording without numbers. */
  id: string;
  phase: string;
  check: string;
  what: string;
  severity: Severity;
  error?: string;
  action?: string;
  screenshot?: string;
  seed?: number;
  where?: string;
  /** How many times the same finding was seen in the run. */
  count?: number;
  /**
   * "product": something Hune does wrong. "harness": the test tool itself
   * failed (a script error, a missing API): fix the tool, not Hune.
   */
  category?: Category;
}

export type Category = "product" | "harness";

/**
 * Errors that come from the tool's own scripts, not from Hune: a script
 * Marionette cannot parse or that calls what does not exist.
 */
const HARNESS_ERROR =
  /SyntaxError|ReferenceError|is not a function|is not defined|is not iterable|can't access property "[^"]+" of (undefined|null)|unknown key |layout unreadable/;

/**
 * A finding's category: given, or read from its error. Console errors are
 * Hune's own, whatever they say.
 */
export function categoryOf(f: AutoFinding): Category {
  if (f.category) return f.category;
  if (f.check === "console" || f.phase === "qa") return "product";
  return HARNESS_ERROR.test(`${f.what}\n${f.error ?? ""}`)
    ? "harness"
    : "product";
}

/** What a phase script writes as <out>/phase-<name>.json. */
export interface PhaseResult {
  phase: string;
  ok: boolean;
  skipped?: string;
  seconds: number;
  findings: AutoFinding[];
  metrics: Record<string, unknown>;
  /** Lines for the report that are not findings (noise, notes). */
  notes?: string[];
}

/** The wording of a finding with what changes from run to run taken out. */
export function normalizeWhat(what: string): string {
  return what
    .toLowerCase()
    .replace(/https?:\/\/[^\s"')]+/g, "<url>")
    .replace(/[a-z]:\\[^\s"')]+/gi, "<path>")
    .replace(/\/(?:tmp|users|home)\/[^\s"')]+/gi, "<path>")
    .replace(/\b[0-9a-f]{8,}\b/g, "<hex>")
    .replace(/-?\d+(\.\d+)?/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

/** FNV-1a, 32 bits, as 8 hex digits. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function findingId(phase: string, check: string, what: string): string {
  return `${phase}/${check}/${fnv1a(normalizeWhat(what))}`;
}

export function makeFinding(
  phase: string,
  check: string,
  what: string,
  severity: Severity,
  extra: Partial<Omit<AutoFinding, "id" | "phase" | "check" | "what">> = {},
): AutoFinding {
  const f: AutoFinding = {
    id: findingId(phase, check, what),
    phase,
    check,
    what,
    severity,
    ...extra,
  };
  return { ...f, category: categoryOf(f) };
}

/**
 * A script body as Marionette runs it: plain functions refuse `await`, so a
 * body that awaits goes into an async function whose promise Marionette
 * waits for (`arguments` stays the caller's: arrow functions share it).
 */
export function asyncBody(script: string): string {
  if (!/\bawait\b/.test(script) || /^\s*return\s+\(async\b/.test(script)) {
    return script;
  }
  return `return (async () => {\n${script}\n})();`;
}

/** One finding per id, the first kept, `count` the times it was seen. */
export function dedupe(findings: AutoFinding[]): AutoFinding[] {
  const byId = new Map<string, AutoFinding>();
  for (const f of findings) {
    const seen = byId.get(f.id);
    if (seen) seen.count = (seen.count ?? 1) + (f.count ?? 1);
    else byId.set(f.id, { ...f, count: f.count ?? 1 });
  }
  return [...byId.values()];
}

/**
 * URLs and paths out of any text that goes into a report: the report never
 * holds what a profile contained. Local fixture servers and Hune's own
 * schemes stay readable.
 */
export function redact(text: string): string {
  return text
    .replace(
      /\b(?:https?|wss?|ftp|file):\/\/[^\s"'<>)]+/gi,
      (u) => /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/i.test(u) ? u : "<url>",
    )
    .replace(
      /\b[a-z]:\\(?:Users|Documents and Settings)\\[^\s"'<>)]*/gi,
      "<user path>",
    );
}

/** hune/qa.ts's qa-report.json as the result of the "qa" phase. */
export function fromQaReport(
  report: {
    ok: boolean;
    checks: { check: string; ok: boolean; skipped?: string; seconds: number }[];
    findings: {
      check: string;
      what: string;
      error: string;
      where?: string;
      severity: Severity;
    }[];
  },
  seconds: number,
): PhaseResult {
  return {
    phase: "qa",
    ok: report.ok,
    seconds,
    findings: report.findings.map((f) =>
      makeFinding("qa", f.check, f.what, f.severity, {
        error: f.error,
        ...(f.where ? { where: f.where } : {}),
      })
    ),
    metrics: {
      checks: report.checks.map((c) => ({
        check: c.check,
        ok: c.ok,
        ...(c.skipped ? { skipped: c.skipped } : {}),
        seconds: Math.round(c.seconds),
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Plan

export type PhaseName =
  | "qa"
  | "explore"
  | "monkey"
  | "import"
  | "compare";

export const PHASES: PhaseName[] = [
  "qa",
  "explore",
  "monkey",
  "import",
  "compare",
];

export interface PlanOptions {
  quick: boolean;
  only?: PhaseName[];
  skip?: PhaseName[];
  monkeyMinutes?: number;
  multi?: number;
  quiet?: boolean;
}

export interface PlannedStep {
  /** Unique in the run: the journal's key. */
  id: string;
  phase: PhaseName;
  /** Seconds before the watchdog stops it. */
  timeout: number;
  args: string[];
}

/** QA checks of the quick run: short, no restarts, no network wait. */
export const QUICK_QA = "pages,features,shortcuts,compact-key";

/** The quick run (about 10 minutes): import and compare only when named. */
export const QUICK_PHASES: PhaseName[] = ["qa", "explore", "monkey"];

export function plan(o: PlanOptions): PlannedStep[] {
  const wanted = PHASES.filter((p) =>
    (o.only?.length
      ? o.only.includes(p)
      : !o.quick || QUICK_PHASES.includes(p)) &&
    !o.skip?.includes(p)
  );
  const minutes = o.monkeyMinutes ?? (o.quick ? 2 : 5);
  const multi = Math.max(1, Math.floor(o.multi ?? 1));
  const steps: PlannedStep[] = [];
  for (const phase of wanted) {
    if (phase === "qa") {
      steps.push({
        id: "qa",
        phase,
        timeout: o.quick ? 1200 : 3 * 3600,
        args: o.quick
          ? ["--only", QUICK_QA, "--langs", "en-US", "--themes", "day"]
          : [],
      });
    } else if (phase === "explore" || phase === "monkey") {
      for (let i = 0; i < multi; i++) {
        const args = [
          ...(o.quick ? ["--quick"] : []),
          ...(phase === "monkey" ? ["--minutes", String(minutes)] : []),
          ...(multi > 1 ? ["--instance", String(i)] : []),
        ];
        steps.push({
          id: multi > 1 ? `${phase}-${i}` : phase,
          phase,
          timeout: phase === "monkey"
            ? minutes * 60 + 600
            : (o.quick ? 900 : 3600),
          args,
        });
      }
    } else {
      steps.push({
        id: phase,
        phase,
        timeout: phase === "import" ? 1800 : (o.quick ? 900 : 2400),
        args: o.quick ? ["--quick"] : [],
      });
    }
  }
  return steps;
}

/** Steps that run together: everything alone, but `--multi` copies of one phase. */
export function batches(steps: PlannedStep[]): PlannedStep[][] {
  const out: PlannedStep[][] = [];
  for (const s of steps) {
    const last = out[out.length - 1];
    if (last && last[0].phase === s.phase && /-\d+$/.test(s.id)) last.push(s);
    else out.push([s]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Journal (progress.jsonl): one line per event, appended at once, so a
// frozen machine loses nothing written before.

export type StepStatus =
  | "start"
  | "done"
  | "failed"
  | "timeout"
  | "skipped"
  | "interrupted";

export interface JournalLine {
  step: string;
  status: StepStatus;
  t: number;
  note?: string;
  seconds?: number;
}

export function parseJournal(text: string): JournalLine[] {
  const out: JournalLine[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch { /* a line cut by a power loss */ }
  }
  return out;
}

/** The last status of each step. */
export function lastStatus(lines: JournalLine[]): Map<string, StepStatus> {
  const m = new Map<string, StepStatus>();
  for (const l of lines) m.set(l.step, l.status);
  return m;
}

/** Steps that started and never ended: the machine froze or rebooted. */
export function interrupted(lines: JournalLine[]): string[] {
  return [...lastStatus(lines)].filter(([, s]) => s === "start").map(([k]) =>
    k
  );
}

/**
 * What a resumed run does with each planned step: a finished step (done,
 * failed, timeout, skipped) is not run again; an interrupted one is skipped
 * too unless asked, since it may be the one that froze the machine.
 */
export function resumeDecision(
  lines: JournalLine[],
  step: string,
  retryInterrupted: boolean,
): "run" | "skip-finished" | "skip-interrupted" {
  const s = lastStatus(lines).get(step);
  if (!s) return "run";
  if (s === "start" || s === "interrupted") {
    return retryInterrupted ? "run" : "skip-interrupted";
  }
  return "skip-finished";
}

// ---------------------------------------------------------------------------
// Cleanup manifest (manifest.jsonl): every thing the run creates is written
// down BEFORE it is created; cleanup works from this list only.

export type ManifestEntry =
  | { kind: "dir"; path: string }
  | { kind: "file"; path: string }
  | { kind: "install"; dir: string; uninstaller: string }
  | { kind: "process"; pid: number; image: string }
  | { kind: "regKey"; key: string }
  | { kind: "regBackup"; key: string; file: string }
  | { kind: "fileBackup"; path: string; copy: string };

export function parseManifest(text: string): ManifestEntry[] {
  return parseJournal(text) as unknown as ManifestEntry[];
}

/** Places cleanup never deletes, whatever the manifest says. */
export function protectedPaths(
  env: (k: string) => string | undefined,
): string[] {
  const roaming = env("APPDATA");
  const local = env("LOCALAPPDATA");
  const home = env("USERPROFILE");
  const out: string[] = [];
  if (roaming) {
    for (
      const d of [
        "Hune",
        "zen",
        "Mozilla",
        "Floorp",
        "librewolf",
        "Waterfox",
        "Microsoft",
      ]
    ) out.push(path.join(roaming, d));
    out.push(roaming);
  }
  if (local) {
    for (
      const d of [
        "Hune",
        "Programs/Hune",
        "zen",
        "Mozilla",
        "Google",
        "Microsoft",
        "BraveSoftware",
        "Vivaldi",
        "Programs",
      ]
    ) out.push(path.join(local, d));
    out.push(local);
  }
  if (home) out.push(home);
  return out;
}

function norm(p: string): string {
  return path.resolve(p).replaceAll("\\", "/").replace(/\/+$/, "")
    .toLowerCase();
}

export function isInside(child: string, parent: string): boolean {
  const c = norm(child);
  const p = norm(parent);
  return c === p || c.startsWith(p + "/");
}

/**
 * Whether cleanup may delete a path: inside the run's work folder, and
 * neither a protected place nor a parent of one.
 */
export function mayDelete(
  p: string,
  workRoot: string,
  protectedList: string[],
): boolean {
  if (!isInside(p, workRoot)) return false;
  for (const q of protectedList) {
    if (norm(q) === norm(p) || isInside(q, p)) return false;
  }
  return true;
}

/** HKCU keys the test install may write (hune/installer/hune.iss). */
export const HUNE_APP_ID = "B4E19A20-D627-4B9B-AA4E-DCB279E2A1D9";
export const INSTALL_KEYS = [
  `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{${HUNE_APP_ID}}_is1`,
  "HKCU\\Software\\Hune",
  "HKCU\\Software\\Classes\\HuneHTML",
  "HKCU\\Software\\Classes\\HunePDF",
  "HKCU\\Software\\Classes\\HuneURL",
  "HKCU\\Software\\Classes\\Applications\\hune.exe",
  "HKCU\\Software\\Clients\\StartMenuInternet\\Hune",
  "HKCU\\Software\\Mozilla\\Hune",
];

/**
 * Shared keys the installer adds Hune's values to and its uninstaller takes
 * them out of: saved and put back (merged) when a real Hune is installed,
 * never deleted.
 */
export const BACKUP_KEYS = [
  ...INSTALL_KEYS,
  "HKCU\\Software\\RegisteredApplications",
  ...[".htm", ".html", ".shtml", ".xht", ".xhtml", ".pdf"].map((x) =>
    `HKCU\\Software\\Classes\\${x}\\OpenWithProgids`
  ),
];

export function mayBackupKey(key: string): boolean {
  return BACKUP_KEYS.some((k) => k.toLowerCase() === key.toLowerCase());
}

/** Only keys of Hune's own names under HKCU may be deleted. */
export function mayDeleteKey(key: string): boolean {
  return INSTALL_KEYS.some((k) => k.toLowerCase() === key.toLowerCase());
}

export type CleanupAction =
  | { do: "kill"; pid: number; image: string }
  | { do: "uninstall"; dir: string; uninstaller: string }
  | { do: "deleteKey"; key: string }
  | { do: "importReg"; key: string; file: string }
  | { do: "restoreFile"; path: string; copy: string }
  | { do: "delete"; path: string }
  | { do: "refuse"; what: string; why: string };

/**
 * The cleanup, in order: stop the processes, uninstall, registry (delete
 * what the run created, then put back what it saved), files put back, then
 * the folders. Every path is checked against the work folder and the
 * protected list; what fails the check is refused, never deleted.
 */
export function cleanupPlan(
  entries: ManifestEntry[],
  workRoot: string,
  protectedList: string[],
  keepPaths: string[] = [],
): CleanupAction[] {
  const out: CleanupAction[] = [];
  const seen = new Set<string>();
  const once = (k: string) => seen.has(k) ? false : (seen.add(k), true);
  const kinds = (k: ManifestEntry["kind"]) =>
    entries.filter((e) => e.kind === k);
  for (const e of kinds("process") as { pid: number; image: string }[]) {
    if (!/^(hune|zen|firefox|deno)\.exe$/i.test(e.image)) {
      out.push({ do: "refuse", what: `pid ${e.pid}`, why: "not a test image" });
    } else if (once(`p${e.pid}`)) {
      out.push({ do: "kill", pid: e.pid, image: e.image });
    }
  }
  for (const e of kinds("install") as { dir: string; uninstaller: string }[]) {
    if (!mayDelete(e.dir, workRoot, protectedList)) {
      out.push({
        do: "refuse",
        what: e.dir,
        why: "install outside the work folder",
      });
    } else if (!isInside(e.uninstaller, e.dir)) {
      out.push({
        do: "refuse",
        what: e.uninstaller,
        why: "uninstaller outside the install",
      });
    } else if (once(`u${norm(e.dir)}`)) {
      out.push({ do: "uninstall", dir: e.dir, uninstaller: e.uninstaller });
    }
  }
  for (const e of kinds("regKey") as { key: string }[]) {
    if (!mayDeleteKey(e.key)) {
      out.push({
        do: "refuse",
        what: e.key,
        why: "not a key of the test install",
      });
    } else if (once(`k${e.key.toLowerCase()}`)) {
      out.push({ do: "deleteKey", key: e.key });
    }
  }
  for (const e of kinds("regBackup") as { key: string; file: string }[]) {
    if (!mayBackupKey(e.key) || !isInside(e.file, workRoot)) {
      out.push({ do: "refuse", what: e.key, why: "backup outside the run" });
    } else out.push({ do: "importReg", key: e.key, file: e.file });
  }
  for (const e of kinds("fileBackup") as { path: string; copy: string }[]) {
    if (!isInside(e.copy, workRoot) || !/\.lnk$/i.test(e.path)) {
      out.push({ do: "refuse", what: e.path, why: "backup outside the run" });
    } else out.push({ do: "restoreFile", path: e.path, copy: e.copy });
  }
  const files = [...kinds("file"), ...kinds("dir")] as { path: string }[];
  // Deepest first, so a folder is not removed before what is listed inside.
  files.sort((a, b) => norm(b.path).length - norm(a.path).length);
  for (const e of files) {
    if (keepPaths.some((k) => isInside(k, e.path) || isInside(e.path, k))) {
      continue;
    }
    if (!mayDelete(e.path, workRoot, protectedList)) {
      out.push({
        do: "refuse",
        what: e.path,
        why: "outside the work folder or protected",
      });
    } else if (once(`d${norm(e.path)}`)) {
      out.push({ do: "delete", path: e.path });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Shutdown

export interface ShutdownInput {
  requested: boolean;
  armed: boolean;
  reportWritten: boolean;
  interruptedSteps: string[];
  rebootedDuringRun: boolean;
}

/** Why the machine is not shut down, or null when it may be. */
export function shutdownBlocker(s: ShutdownInput): string | null {
  if (!s.requested) return "--shutdown not given";
  if (!s.armed) return "not armed (shutdown.armed missing in the run folder)";
  if (!s.reportWritten) return "the report is not written";
  if (s.rebootedDuringRun) return "the machine restarted during the run";
  if (s.interruptedSteps.length) {
    return `step(s) ${s.interruptedSteps.join(", ")} never ended (a freeze?)`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Profile copy

export type ProfileFamily = "gecko" | "chromium";

/**
 * Whether a file of a profile is copied for the import, by its path
 * relative to the profile. An allow list: passwords (logins.json, key4.db,
 * Login Data), form data, caches and lock files are never copied.
 */
export function copyAllowed(rel: string, family: ProfileFamily): boolean {
  const r = rel.replaceAll("\\", "/");
  if (
    /(^|\/)(parent\.lock|\.parentlock|lock|LOCK|lockfile|SingletonLock)$/.test(
      r,
    )
  ) {
    return false;
  }
  if (
    /(^|\/)(cache2|startupCache|Cache|Code Cache|GPUCache|Service Worker|IndexedDB|storage)(\/|$)/i
      .test(r)
  ) {
    return false;
  }
  if (
    /logins|key[34]\.db|Login Data|Web Data|cert9|signons|formhistory/i.test(r)
  ) {
    return false;
  }
  if (family === "gecko") {
    return /^(places|favicons|cookies)\.sqlite(-wal)?$/.test(r) ||
      /^(sessionstore\.jsonlz4|extensions\.json|times\.json)$/.test(r) ||
      /^sessionstore-backups\/(recovery\.jsonlz4|recovery\.baklz4)$/.test(r) ||
      /^zen-sessions(-backup)?(\/[^/]+)?\.jsonlz4$/.test(r) ||
      /^zen-sessions\.jsonlz4$/.test(r);
  }
  return /^(Bookmarks|History(-wal|-journal)?|Favicons|Cookies|Network\/Cookies|Preferences)$/
    .test(r) ||
    /^Extensions\/[^/]+\/[^/]+\/manifest\.json$/.test(r) ||
    /^Extensions\/[^/]+\/[^/]+\/_locales\/[^/]+\/messages\.json$/.test(r);
}

export interface IniProfile {
  name: string;
  path: string;
  isDefault: boolean;
}

/** profiles.ini of a Firefox-family browser: its profiles, absolute paths. */
export function parseProfilesIni(text: string, root: string): IniProfile[] {
  const out: IniProfile[] = [];
  let cur: Record<string, string> | null = null;
  let installDefault = "";
  const flush = () => {
    if (cur?.Path) {
      out.push({
        name: cur.Name ?? "",
        path: cur.IsRelative === "0"
          ? cur.Path
          : path.join(root, ...cur.Path.split(/[\\/]/)),
        isDefault: cur.Default === "1",
      });
    }
  };
  let section = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const head = /^\[(.+)\]$/.exec(line);
    if (head) {
      if (/^Profile\d+$/.test(section)) flush();
      section = head[1];
      cur = /^Profile\d+$/.test(section) ? {} : null;
      continue;
    }
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    if (cur) cur[k] = v;
    else if (/^Install/.test(section) && k === "Default") installDefault = v;
  }
  if (/^Profile\d+$/.test(section)) flush();
  if (installDefault) {
    for (const p of out) {
      p.isDefault = p.path.replaceAll("\\", "/").endsWith(
        installDefault.replaceAll("\\", "/"),
      );
    }
  }
  return out;
}

/** The profile to import: the install's default, else Default=1, else the first. */
export function pickProfile(list: IniProfile[]): IniProfile | null {
  return list.find((p) => p.isDefault) ?? list[0] ?? null;
}

/** Bookmarks of a Chromium `Bookmarks` file (JSON), URLs only. */
export function countChromiumBookmarks(json: unknown): number {
  let n = 0;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const o = node as { type?: string; children?: unknown[] };
    if (o.type === "url") n++;
    for (const c of o.children ?? []) walk(c);
  };
  const roots = (json as { roots?: Record<string, unknown> })?.roots ?? {};
  for (const r of Object.values(roots)) walk(r);
  return n;
}

export interface Counts {
  bookmarks?: number | null;
  history?: number | null;
  history90?: number | null;
  cookies?: number | null;
  tabs?: number | null;
  extensions?: number | null;
  favicons?: number | null;
  /** Source: distinct web pages bookmarked with an icon (what the copy can give). */
  faviconPages?: number | null;
  /** Hune: pages the import gave the source's own icon (copyFromSource). */
  iconsCopied?: number | null;
  icons?: IconCounts | null;
}

/**
 * Why imported bookmarks have no icon, in counts (autotest-import.ts
 * HUNE_COUNTS): bookmarks without one that the icon pass may not ask for
 * (not a public web site), of sites that answered with no icon, of sites
 * that did not answer (a timeout or an error), of sites that gave one, of
 * sites still pending, and of no site of the pass; then the pass's own
 * per-site counts.
 */
export interface IconCounts {
  missing: number;
  notAskable: number;
  ofNoIconSites: number;
  ofUnansweredSites: number;
  ofFoundSites: number;
  ofPendingSites: number;
  notInPass: number;
  sites: {
    total: number;
    found: number;
    noIcon: number;
    timeout: number;
    error: number;
    pending: number;
  };
  running: boolean;
  runs: number;
}

/**
 * Bookmarks no import can give an icon: not a public web site (the pass
 * never asks one, by rule), or of a site that answered and has none (the
 * finder got its answers, none an icon). The icon ratio is held against the
 * other bookmarks only. A bookmark of a site that timed out or failed (not
 * proven to have no icon: it may be the network or the finder), gave its
 * icon, is still pending or was missed by the pass is not excused; the
 * sites that did not answer are counted on their own (iconSites).
 */
export function iconsExcused(c: IconCounts | null | undefined): number {
  return c ? c.notAskable + c.ofNoIconSites : 0;
}

/** One line for the report's notes. */
export function iconNote(c: IconCounts): string {
  const s = c.sites;
  return `${s.total} sites asked (${s.found} gave an icon, ${s.noIcon} answered with none, ${s.timeout} timed out, ${s.error} failed, ${s.pending} pending${
    c.running ? ", pass still running" : ""
  }); ${c.missing} bookmarks without an icon: ${c.notAskable} not a public web site, ${c.ofNoIconSites} of sites with none, ${c.ofUnansweredSites} of sites that did not answer, ${c.ofFoundSites} of sites that gave one, ${c.ofPendingSites} of pending sites, ${c.notInPass} missed by the pass`;
}

/**
 * True when a source profile was never really used: no bookmark, no
 * visited page and no open tab. Edge on Windows keeps such a profile
 * (with its own built-in extension folders, so extensions are not
 * counted here); the import step rightly shows no tile for it, and the
 * autotest skips it instead of reporting a finding.
 */
export function unusedProfile(c: Counts): boolean {
  return [c.bookmarks, c.history, c.tabs].every((n) => !n);
}

export interface CountRow {
  kind: string;
  source: number | null;
  hune: number | null;
  ratio: number | null;
  verdict: "ok" | "low" | "high" | "n/a";
}

/**
 * Source against Hune, kind by kind. History is held to the last 90 days
 * (Hune's default range) when the source gives that count. `minRatio` is
 * how much of the source must arrive. Favicons: Hune's bookmarks with an
 * icon against those that can have one (iconsExcused). "Source icons": the
 * pages the import gave the source's own icon (iconsCopied) against the
 * distinct pages the source held an icon for (faviconPages): the copy
 * alone, not what the network added. "Icon sites": the sites of the icon
 * pass that answered (an icon or a proven "none") against those it asked;
 * a timeout or an error is never excused, a few are allowed (dead sites of
 * old bookmarks), more is a finding.
 */
export function compareCounts(
  source: Counts,
  hune: Counts,
  minRatio: Record<string, number> = {
    bookmarks: 0.98,
    history: 0.9,
    cookies: 0.8,
    tabs: 0.9,
    extensions: 1,
    favicons: 0.95,
    sourceIcons: 0.98,
    iconSites: 0.9,
  },
): CountRow[] {
  const kinds = [
    "bookmarks",
    "history",
    "cookies",
    "tabs",
    "extensions",
    "favicons",
    "sourceIcons",
    "iconSites",
  ];
  const sites = hune.icons?.sites;
  return kinds.map((kind) => {
    let s = (source as Record<string, number | null | undefined>)[kind] ?? null;
    let h = (hune as Record<string, number | null | undefined>)[kind] ?? null;
    if (kind === "history" && typeof source.history90 === "number") {
      s = source.history90;
    }
    if (kind === "favicons") {
      s = typeof hune.bookmarks === "number"
        ? hune.bookmarks - iconsExcused(hune.icons)
        : null;
    }
    if (kind === "sourceIcons") {
      s = source.faviconPages ?? null;
      h = hune.iconsCopied ?? null;
    }
    if (kind === "iconSites") {
      s = sites
        ? sites.found + sites.noIcon + sites.timeout + sites.error
        : null;
      h = sites ? sites.found + sites.noIcon : null;
    }
    if (s === null || h === null) {
      return { kind, source: s, hune: h, ratio: null, verdict: "n/a" };
    }
    const ratio = s === 0 ? (h === 0 ? 1 : Infinity) : h / s;
    const r = Math.round(ratio * 1000) / 1000;
    const verdict = ratio < (minRatio[kind] ?? 1)
      ? "low"
      : !["favicons", "sourceIcons", "iconSites"].includes(kind) &&
          ratio > 1.05 && h - s > 2
      ? "high"
      : "ok";
    return { kind, source: s, hune: h, ratio: r, verdict };
  });
}

// ---------------------------------------------------------------------------
// Seeded random (mulberry32): a monkey run replays from its seed.

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One name from weighted choices. */
export function pickWeighted<T extends string>(
  r: () => number,
  weights: Record<T, number>,
): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x < 0) return k;
  }
  return entries[entries.length - 1][0];
}

/**
 * Memory over a run, first quarter against last quarter: a trend to read,
 * not a leak test, since it follows the tabs open at the time.
 */
export function memoryGrowth(
  samples: number[],
): { from: number; to: number; ratio: number } | null {
  if (samples.length < 8) return null;
  const q = Math.floor(samples.length / 4);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const from = avg(samples.slice(0, q));
  const to = avg(samples.slice(-q));
  const ratio = from ? to / from : 1;
  return {
    from: Math.round(from),
    to: Math.round(to),
    ratio: Math.round(ratio * 100) / 100,
  };
}

/**
 * What a run left behind: memory with one tab, idle and minimized, at the
 * start against the same at the end. Open tabs, caches and allocator pages
 * held after a peak are out of both samples; what survives the minimize is
 * held by something. A leak: 25 % more and 200 MB more.
 */
export function memoryRetained(
  start: number,
  end: number,
  limitRatio = 1.25,
  limitMB = 200,
): { start: number; end: number; ratio: number; leak: boolean } {
  const ratio = start ? end / start : 1;
  return {
    start,
    end,
    ratio: Math.round(ratio * 100) / 100,
    leak: ratio > limitRatio && end - start > limitMB,
  };
}

// ---------------------------------------------------------------------------
// Baseline and comparison of runs

export interface Baseline {
  /** id -> why it is known (an issue, "upstream", "eyes"). */
  known: Record<string, string>;
}

export function applyBaseline(
  findings: AutoFinding[],
  baseline: Baseline | null,
): { fresh: AutoFinding[]; known: AutoFinding[] } {
  const known = baseline?.known ?? {};
  return {
    fresh: findings.filter((f) => !(f.id in known)),
    known: findings.filter((f) => f.id in known),
  };
}

export interface RunComparison {
  added: AutoFinding[];
  fixed: AutoFinding[];
  persisting: AutoFinding[];
}

/** Findings new in `after`, gone since `before`, and in both. */
export function compareRuns(
  before: { findings: AutoFinding[]; phases?: PhaseSummary[] },
  after: { findings: AutoFinding[]; phases?: PhaseSummary[] },
): RunComparison {
  const b = new Map(before.findings.map((f) => [f.id, f]));
  const a = new Map(after.findings.map((f) => [f.id, f]));
  // A phase that did not run in `after` fixes nothing.
  const ranAfter = new Set(
    (after.phases ?? []).filter((p) => p.status !== "skipped").map((p) =>
      p.phase
    ),
  );
  return {
    added: [...a.values()].filter((f) => !b.has(f.id)),
    fixed: [...b.values()].filter((f) =>
      !a.has(f.id) && (!after.phases || ranAfter.has(f.phase))
    ),
    persisting: [...a.values()].filter((f) => b.has(f.id)),
  };
}

export function renderComparison(c: RunComparison): string {
  const list = (xs: AutoFinding[]) =>
    xs.length
      ? xs.map((f) => `- \`${f.id}\` [${f.severity}] ${f.what}`).join("\n")
      : "- none";
  return [
    "# Autotest: two runs compared",
    "",
    `## New (${c.added.length})`,
    list(c.added),
    "",
    `## Fixed (${c.fixed.length})`,
    list(c.fixed),
    "",
    `## Persisting (${c.persisting.length})`,
    list(c.persisting),
    "",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Report

export interface PhaseSummary {
  phase: string;
  step: string;
  status: "pass" | "fail" | "skipped" | "timeout" | "interrupted";
  seconds: number;
  /** Product findings, one per id. */
  findings: number;
  /** Errors of the tool itself, one per id. */
  harness?: number;
  note?: string;
}

export interface Machine {
  started: string;
  ended: string;
  seconds: number;
  os: string;
  cpus?: number;
  memoryGB?: number;
  build?: string;
}

export interface AutotestReport {
  format: "hune-autotest/1";
  run: string;
  machine: Machine;
  phases: PhaseSummary[];
  findings: AutoFinding[];
  known: AutoFinding[];
  metrics: Record<string, unknown>;
  cleanup: { ok: boolean; refused: string[]; failed: string[] } | null;
  notes: string[];
}

const SEVERITY_ORDER: Severity[] = [
  "blocks daily use",
  "visible bug",
  "cosmetic",
];

/** Status of a step from its journal line and its phase file. */
export function stepStatus(
  journal: StepStatus | undefined,
  result: PhaseResult | null,
): PhaseSummary["status"] {
  if (journal === "timeout") return "timeout";
  if (journal === "start" || journal === "interrupted") return "interrupted";
  if (journal === "skipped" || result?.skipped) return "skipped";
  if (!result) return journal === "done" ? "pass" : "fail";
  return result.ok && journal !== "failed" ? "pass" : "fail";
}

export function buildReport(input: {
  run: string;
  machine: Machine;
  steps: {
    step: string;
    phase: string;
    journal?: StepStatus;
    note?: string;
    seconds?: number;
  }[];
  results: Record<string, PhaseResult | null>;
  baseline: Baseline | null;
  cleanup: AutotestReport["cleanup"];
  notes?: string[];
}): AutotestReport {
  const phases: PhaseSummary[] = input.steps.map((s) => {
    const r = input.results[s.step] ?? null;
    const own = dedupe(r?.findings ?? []);
    const harness = own.filter((f) => categoryOf(f) === "harness").length;
    return {
      phase: s.phase,
      step: s.step,
      status: stepStatus(s.journal, r),
      seconds: Math.round(r?.seconds ?? s.seconds ?? 0),
      findings: own.length - harness,
      harness,
      ...(r?.skipped || s.note ? { note: r?.skipped ?? s.note } : {}),
    };
  });
  const all = dedupe(
    Object.values(input.results).flatMap((r) => r?.findings ?? []).map((f) => ({
      ...f,
      category: categoryOf(f),
      what: redact(f.what),
      ...(f.error ? { error: redact(f.error).slice(0, 4000) } : {}),
    })),
  );
  all.sort((a, b) =>
    SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
    a.id.localeCompare(b.id)
  );
  const { fresh, known } = applyBaseline(all, input.baseline);
  const metrics: Record<string, unknown> = {};
  for (const [k, r] of Object.entries(input.results)) {
    if (r) metrics[k] = r.metrics;
  }
  return {
    format: "hune-autotest/1",
    run: input.run,
    machine: input.machine,
    phases,
    findings: fresh,
    known,
    metrics,
    cleanup: input.cleanup,
    notes: [
      ...(input.notes ?? []),
      ...Object.values(input.results).flatMap((r) => r?.notes ?? []),
    ].map(redact),
  };
}

function cell(x: unknown): string {
  return String(x ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
}

/** A table of rows with the same keys. */
export function mdTable(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  return [
    `| ${keys.join(" | ")} |`,
    `| ${keys.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${keys.map((k) => cell(r[k])).join(" | ")} |`),
  ].join("\n");
}

export function renderReport(r: AutotestReport): string {
  const lines: string[] = [
    `# Hune autotest ${r.run}`,
    "",
    `Started ${r.machine.started}, ended ${r.machine.ended} (${
      Math.round(r.machine.seconds / 60)
    } min). ${r.machine.os}${r.machine.cpus ? `, ${r.machine.cpus} CPUs` : ""}${
      r.machine.memoryGB ? `, ${r.machine.memoryGB} GB` : ""
    }${r.machine.build ? `, build ${r.machine.build}` : ""}.`,
    "",
    "## Phases",
    "",
    mdTable(r.phases.map((p) => ({
      step: p.step,
      status: p.status,
      minutes: Math.round(p.seconds / 6) / 10,
      findings: p.findings,
      harness: p.harness ?? 0,
      note: p.note ?? "",
    }))),
    "",
  ];
  const product = r.findings.filter((f) => categoryOf(f) === "product");
  const harness = r.findings.filter((f) => categoryOf(f) === "harness");
  const wrong = product.filter((f) => f.severity !== "cosmetic").slice(
    0,
    15,
  );
  lines.push("## What looks wrong", "");
  lines.push(
    ...(wrong.length
      ? wrong.map((f) =>
        `- **${f.what}** (${f.phase}/${f.check}${
          f.count && f.count > 1 ? `, seen ${f.count}x` : ""
        })`
      )
      : ["- nothing above cosmetic"]),
    "",
  );
  const bench = r.metrics.compare as
    | { table?: Record<string, unknown>[] }
    | undefined;
  if (bench?.table?.length) {
    lines.push(
      "## Hune against the other browser",
      "",
      mdTable(bench.table),
      "",
    );
  }
  const imp = r.metrics.import as
    | { rows?: Record<string, unknown>[] }
    | undefined;
  if (imp?.rows?.length) {
    lines.push("## Import (counts only)", "", mdTable(imp.rows), "");
  }
  lines.push(`## Findings (${product.length})`, "");
  for (const f of product) {
    lines.push(
      `### [${f.severity}] ${f.what}`,
      "",
      `- id: \`${f.id}\``,
      ...(f.action ? [`- action: ${f.action}`] : []),
      ...(f.screenshot ? [`- screenshot: ${f.screenshot}`] : []),
      ...(f.seed !== undefined
        ? [`- seed: ${f.seed} (replay: \`--seed ${f.seed}\`)`]
        : []),
      ...(f.where ? [`- where: ${f.where}`] : []),
      ...(f.count && f.count > 1 ? [`- seen: ${f.count} times`] : []),
      ...(f.error ? ["", "```", f.error.slice(0, 1500), "```"] : []),
      "",
    );
  }
  if (harness.length) {
    lines.push(
      `## Harness errors (${harness.length})`,
      "",
      "The test tool failed here, not Hune: these parts were not tested.",
      "",
    );
    for (const f of harness) {
      lines.push(
        `- \`${f.id}\` ${f.what}${f.action ? ` (${f.action})` : ""}${
          f.count && f.count > 1 ? `, seen ${f.count}x` : ""
        }: ${(f.error ?? "").split("\n")[0].slice(0, 300)}`,
      );
    }
    lines.push("");
  }
  if (r.known.length) {
    lines.push(`## Known (baseline, ${r.known.length})`, "");
    lines.push(...r.known.map((f) => `- \`${f.id}\` ${f.what}`), "");
  }
  if (r.cleanup) {
    lines.push(
      "## Cleanup",
      "",
      r.cleanup.ok
        ? "- everything the run made was removed"
        : "- cleanup incomplete",
      ...r.cleanup.failed.map((x) => `- failed: ${x}`),
      ...r.cleanup.refused.map((x) => `- refused: ${x}`),
      "",
    );
  }
  if (r.notes.length) {
    lines.push(
      "## Notes",
      "",
      ...r.notes.map((n) => `- ${n}`),
      "",
    );
  }
  return lines.join("\n");
}

/** Run folder name: the start time, sortable. */
export function runName(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z").replace(
    "T",
    "-",
  );
}
