// SPDX-License-Identifier: MPL-2.0
//
// The QA checks a change needs, read from the code map (docs/codemap.md):
// each changed file is mapped to the checks that exercise it, the checks of
// its direct dependents (one level up, "Used by") and the preset of its
// area; the smoke preset is always added. Anything the map cannot place, or
// that changes the whole build (QA runner, check.ts, packaging, branding,
// installer, the runtime lock, dependencies, workflows, Floorp's own
// files), or more than MAX_FILES files, gives the full list
// (ci-rules.md, "Code map in CI").
//
//   deno task qa:affected [--base origin/main] [--json]
//   deno run -A hune/qa-affected.ts replay [--count 30] [--ref origin/main]
//
// `replay` computes the list for each of the last merged commits of a
// branch and the historic QA fixes (commits that changed a QA check and the
// feature it guards), with today's map: a history read, not a rebuild.

import * as path from "@std/path";
import { buildMap, type CodeMap } from "./codemap.ts";
import { ALL_CHECKS, presetChecks } from "./qa-presets.ts";

/** More changed files than this: a full run. */
export const MAX_FILES = 40;

/** The QA preset each code map area of the interface never goes below. */
export const AREA_PRESETS: Record<string, string[]> = {
  prefs: ["system"],
  zoom: ["zoom"],
  update: ["system"],
  import: ["import"],
  onboarding: ["import"],
  settings: ["pages"],
  folders: ["folders"],
  compact: ["sidebar"],
  spaces: ["sidebar"],
  "site-panel": ["urlbar"],
  urlbar: ["urlbar"],
  sidebar: ["sidebar"],
  menus: ["ui"],
  perf: ["system"],
  i18n: ["pages", "ui"],
  pages: ["pages"],
  theme: ["theme"],
};
/** Runtime files of an area not listed above get the whole interface. */
const DEFAULT_PRESETS = ["ui"];

/**
 * Paths that change what every check runs on, or how checks run: always
 * the full list. Regular expressions on repository paths.
 */
export const FULL_RULES: [RegExp, string][] = [
  [/^\.github\/workflows\//, "a workflow"],
  [
    /^gecko\/hune\/(qa|qa-core|qa-shard|qa-presets)\.ts$/,
    "the QA runner",
  ],
  [/^gecko\/hune\/qa-weights\.json$/, "the QA shard weights"],
  [/^gecko\/hune\/check\.ts$/, "check.ts"],
  [
    /^gecko\/hune\/(package|apply|installer|omni|minify|packs|langpacks|locales|rename|actors|exe-icons|version)\.(ts|json)$/,
    "packaging",
  ],
  [
    /^gecko\/hune\/(installer|branding|policies|art)\//,
    "packaging and branding",
  ],
  [/^gecko\/hune\/(chrome\/)?hune\.manifest$/, "the chrome manifest"],
  [
    /^gecko\/hune\/(upstream\.json|langpacks\.lock\.json|rename\.json)$/,
    "the pinned upstream",
  ],
  [/^gecko\/floorp-runtime\.lock\.json$/, "the Firefox runtime lock"],
  [/^gecko\/(deno\.json|deno\.lock|package\.json)$/, "dependencies"],
];

/** Changed paths that reach no check (docs, host tests, other tools). */
const NO_CHECKS: RegExp[] = [
  /\.md$/,
  /^(site|docs|design|\.da|sketches)\//,
  /^\.github\/(?!workflows\/)/,
  /^[^/]+$/, // root files (README, LICENSE, .gitignore)
  /^gecko\/hune\/health-baseline\.json$/, // the health gate's ratchet
];

/** Run by the test job's own steps on every pass (smoke, session smoke). */
const OWN_STEPS = /^gecko\/hune\/(smoke|session-smoke)\.ts$/;

export interface FileVerdict {
  path: string;
  area: string;
  kind: string;
  /** Direct dependents (files whose note lists it under "Used by"). */
  fanIn: number;
  checks: string[];
  why: string;
}

export interface Affected {
  full: boolean;
  reasons: string[];
  checks: string[];
  total: number;
  files: FileVerdict[];
  prefs: string[];
}

type Back = Map<string, Map<string, Set<string>>>;

function backEdges(map: CodeMap): Back {
  const back: Back = new Map();
  for (const [from, tos] of map.edges) {
    for (const [to, labels] of tos) {
      let m = back.get(to);
      if (!m) back.set(to, m = new Map());
      m.set(from, labels);
    }
  }
  return back;
}

/** Code links (a mention in a text is not a dependency). */
const CODE_LINKS = new Set(["imports", "loads", "calls", "opens", "styles"]);

/**
 * The files that depend on p ("Used by"), through code: imports, loads,
 * calls, pages opened, style sheets matching what it sets. Docs, tests and
 * QA files that only name it are left out (a QA check that reaches it is
 * found through its own exercises).
 */
function dependents(back: Back, p: string): string[] {
  return [...back.get(p) ?? []].filter(([from, labels]) =>
    !from.startsWith("qa:") && [...labels].some((l) => CODE_LINKS.has(l))
  ).map(([from]) => from);
}

/**
 * Checks that reach a file: they exercise it, or their QA file imports or
 * calls it (helpers the check function reaches through code).
 */
function checksReaching(map: CodeMap, back: Back, p: string): Set<string> {
  const out = new Set<string>();
  const qaFiles = new Set(
    [...back.get(p) ?? []].filter(([u, labels]) =>
      map.files.get(u)?.kind === "qa" &&
      (labels.has("imports") || labels.has("calls"))
    ).map(([u]) => u),
  );
  if (map.files.get(p)?.kind === "qa") qaFiles.add(p);
  for (const c of map.qa.values()) {
    if (c.exercises.has(p) || (c.file && qaFiles.has(c.file))) out.add(c.name);
  }
  return out;
}

const RUNTIME = new Set(["module", "feature", "page", "css"]);

/**
 * The checks for a set of changed repository paths. `prefNames(file)` gives
 * the pref names on the changed lines of a prefs file (git diff -U0).
 */
export function affected(
  map: CodeMap,
  changed: string[],
  prefNames: (file: string) => string[] = () => [],
  all: string[] = ALL_CHECKS,
  maxFiles = MAX_FILES,
): Affected {
  const back = backEdges(map);
  const reasons: string[] = [];
  const chosen = new Set<string>(presetChecks("smoke", all));
  const files: FileVerdict[] = [];
  const prefsTouched = new Set<string>();
  const known = new Set(all);
  const presets = new Set<string>();
  const verdict = (
    p: string,
    why: string,
    checks: Iterable<string> = [],
  ) => {
    const f = map.files.get(p);
    const list = [...new Set(checks)].filter((c) => known.has(c)).sort();
    for (const c of list) chosen.add(c);
    files.push({
      path: p,
      area: f?.area ?? "-",
      kind: f?.kind ?? "-",
      fanIn: dependents(back, p).length,
      checks: list,
      why,
    });
  };
  const full = (p: string, why: string) => {
    reasons.push(`${p}: ${why}`);
    verdict(p, `full: ${why}`);
  };
  const paths = [...new Set(changed.map((p) => p.trim()).filter(Boolean))]
    .sort();
  const code = paths.filter((p) =>
    FULL_RULES.some(([re]) => re.test(p)) || !NO_CHECKS.some((re) => re.test(p))
  );
  if (code.length > maxFiles) {
    reasons.push(
      `${code.length} code files changed (more than ${maxFiles})`,
    );
  }
  for (const p of paths) {
    const rule = FULL_RULES.find(([re]) => re.test(p));
    if (rule) {
      full(p, rule[1]);
      continue;
    }
    if (NO_CHECKS.some((re) => re.test(p))) {
      verdict(p, "no QA check reads it");
      continue;
    }
    if (OWN_STEPS.test(p)) {
      verdict(p, "run by the test job's own step on every pass");
      continue;
    }
    if (/^gecko\/hune\/prefs\/[^/]+\.js$/.test(p)) {
      const names = prefNames(p);
      const checks = new Set<string>();
      let unknown = 0;
      for (const n of names) {
        prefsTouched.add(n);
        let reached = 0;
        for (const c of map.qa.values()) {
          if (c.prefs.has(n)) (checks.add(c.name), reached++);
        }
        for (const f of map.files.values()) {
          if (
            RUNTIME.has(f.kind) &&
            (f.prefsRead.has(n) || f.prefsWritten.has(n))
          ) {
            for (const c of checksReaching(map, back, f.path)) {
              checks.add(c);
              reached++;
            }
          }
        }
        if (!reached) unknown++;
      }
      presets.add("system");
      if (unknown) {
        full(
          p,
          `${unknown} pref(s) no Hune file or check reads (Firefox's own)`,
        );
      } else {
        verdict(
          p,
          names.length ? `prefs ${names.join(", ")}` : "comments only",
          checks,
        );
      }
      continue;
    }
    const inHune = /^gecko\/(hune\/|browser-features\/chrome\/common\/hune-)/
      .test(p);
    if (!inHune) {
      full(p, "a Floorp file (the map has no checks for it)");
      continue;
    }
    const f = map.files.get(p);
    if (!f) {
      // Assets (icons, images, fonts) are not in the map: the files that
      // name them stand in; none, or a file deleted: full.
      const base = p.split("/").pop()!;
      const users = [...map.files.values()].filter((u) =>
        u.kind !== "doc" && u.kind !== "test" && u.text.includes(base)
      );
      if (
        !users.length ||
        !/\.(svg|png|webp|jpg|gif|ico|woff2?|ttf|ftl|avif)$/.test(p)
      ) {
        full(p, "not in the code map");
        continue;
      }
      const checks = new Set<string>();
      for (const u of users) {
        for (const c of checksReaching(map, back, u.path)) checks.add(c);
        if (RUNTIME.has(u.kind)) {
          for (const pr of AREA_PRESETS[u.area] ?? DEFAULT_PRESETS) {
            presets.add(pr);
          }
        }
      }
      verdict(
        p,
        `asset named by ${users.map((u) => u.path).join(", ")}`,
        checks,
      );
      continue;
    }
    if (f.kind === "qa" && ![...map.qa.values()].some((c) => c.file === p)) {
      // A QA helper: the checks of the QA files that import it (below);
      // one the runner imports reaches every check. None: a CI tool.
      const importers = dependents(back, p).filter((u) =>
        map.files.get(u)?.kind === "qa"
      );
      if (importers.includes("gecko/hune/qa.ts")) {
        full(p, "a QA helper the runner uses");
        continue;
      }
    }
    if (f.kind === "doc" || f.kind === "test") {
      verdict(p, f.kind === "test" ? "host test (checks job)" : "doc");
      continue;
    }
    const checks = checksReaching(map, back, p);
    const deps = dependents(back, p).filter((u) => {
      const k = map.files.get(u)?.kind;
      return k && !["doc", "test", "workflow"].includes(k);
    });
    for (const d of deps) {
      for (const c of checksReaching(map, back, d)) checks.add(c);
    }
    if (RUNTIME.has(f.kind)) {
      for (const pr of AREA_PRESETS[f.area] ?? DEFAULT_PRESETS) presets.add(pr);
    } else if (f.kind === "data" && !deps.length) {
      full(p, "data nothing in the map reads");
      continue;
    }
    verdict(
      p,
      `${checks.size} check(s) through the file and ${deps.length} dependent(s)`,
      checks,
    );
  }
  for (const pr of presets) {
    for (const c of presetChecks(pr, all)) chosen.add(c);
  }
  const isFull = reasons.length > 0;
  return {
    full: isFull,
    reasons,
    checks: isFull ? [...all] : all.filter((c) => chosen.has(c)),
    total: all.length,
    files,
    prefs: [...prefsTouched].sort(),
  };
}

// ---------------------------------------------------------------------------
// git
// ---------------------------------------------------------------------------

export function git(root: string, args: string[]): string {
  const r = new Deno.Command("git", {
    args: ["-C", root, ...args],
    stdout: "piped",
    stderr: "piped",
  }).outputSync();
  if (!r.success) {
    throw new Error(
      `git ${args.join(" ")}: ${new TextDecoder().decode(r.stderr).trim()}`,
    );
  }
  return new TextDecoder().decode(r.stdout);
}

const PREF_LINE =
  /^[+-]\s*(?:pref|lockPref|defaultPref|user_pref|sticky_pref)\(\s*"([^"]+)"/;

/** Pref names on the changed lines of a unified diff with -U0. */
export function prefsOfDiff(diff: string): string[] {
  const out = new Set<string>();
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++") || l.startsWith("---")) continue;
    const m = PREF_LINE.exec(l);
    if (m) out.add(m[1]);
  }
  return [...out].sort();
}

/** Changed paths and the pref reader between two revisions. */
export function changeSet(
  root: string,
  from: string,
  to: string,
  threeDot = true,
): { paths: string[]; prefNames: (file: string) => string[] } {
  const range = threeDot ? `${from}...${to}` : `${from}..${to}`;
  const paths = git(root, ["diff", "--name-only", "--no-renames", range])
    .split("\n").map((s) => s.trim()).filter(Boolean);
  return {
    paths,
    prefNames: (file) =>
      prefsOfDiff(
        git(root, ["diff", "-U0", "--no-renames", range, "--", file]),
      ),
  };
}

// ---------------------------------------------------------------------------
// Replay over history
// ---------------------------------------------------------------------------

export interface ReplayRow {
  sha: string;
  subject: string;
  files: number;
  checks: string[];
  full: boolean;
  reason: string;
}

export function replayCommits(
  root: string,
  map: CodeMap,
  ref: string,
  count: number,
  code = false,
): ReplayRow[] {
  // Merged commits (first parent), or the last commits that changed Hune's
  // own code (feature work, merges left out).
  const shas = git(root, [
    "log",
    code ? "--no-merges" : "--first-parent",
    `-${count}`,
    "--format=%H%x09%s",
    ref,
    ...(code
      ? ["--", "gecko/hune", "gecko/browser-features/chrome/common"]
      : []),
  ]).split("\n").filter(Boolean);
  return shas.map((line) => {
    const [sha, subject] = line.split("\t");
    const cs = changeSet(root, `${sha}^1`, sha, false);
    const a = affected(map, cs.paths, cs.prefNames);
    return {
      sha: sha.slice(0, 8),
      subject,
      files: cs.paths.length,
      checks: a.checks,
      full: a.full,
      reason: a.reasons[0] ?? "",
    };
  });
}

export interface Guard {
  sha: string;
  subject: string;
  qaFiles: string[];
  features: string[];
  guards: string[];
  missing: string[];
  viaFull: boolean;
}

/**
 * Historic QA fixes: commits (no merges) that changed a QA file defining
 * checks and a runtime file (feature, module, page, style sheet). The
 * guards are that QA file's checks that exercise one of those runtime files
 * (today's map); the affected list of the runtime files alone must hold
 * them. Fixes whose QA file reaches none of the files are counted apart:
 * the map cannot link them.
 */
export function historicGuards(
  root: string,
  map: CodeMap,
  ref: string,
): { guards: Guard[]; unlinked: number } {
  const log = git(root, [
    "log",
    "--no-merges",
    "--format=@@%H%x09%s",
    "--name-only",
    "--no-renames",
    ref,
    "--",
    "gecko/hune",
    "gecko/browser-features/chrome/common",
  ]);
  const qaFilesWithChecks = new Set(
    [...map.qa.values()].map((c) => c.file).filter((f): f is string =>
      !!f && f !== "gecko/hune/qa.ts"
    ),
  );
  const out: Guard[] = [];
  let unlinked = 0;
  for (const block of log.split("@@").filter(Boolean)) {
    const [head, ...rest] = block.split("\n");
    const [sha, subject] = head.split("\t");
    const files = rest.map((s) => s.trim()).filter(Boolean);
    const qaFiles = files.filter((f) => qaFilesWithChecks.has(f));
    const features = files.filter((f) =>
      RUNTIME.has(map.files.get(f)?.kind ?? "")
    );
    if (!qaFiles.length || !features.length) continue;
    const guards = [...map.qa.values()].filter((c) =>
      c.file && qaFiles.includes(c.file) &&
      features.some((f) => c.exercises.has(f))
    ).map((c) => c.name).sort();
    if (!guards.length) {
      unlinked++;
      continue;
    }
    const a = affected(map, features);
    out.push({
      sha: sha.slice(0, 8),
      subject,
      qaFiles,
      features,
      guards,
      missing: guards.filter((g) => !a.checks.includes(g)),
      viaFull: a.full,
    });
  }
  return { guards: out, unlinked };
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

export function summary(a: Affected): string {
  const lines = [
    a.full
      ? `QA: full run, ${a.total} checks (${a.reasons.join("; ")})`
      : `QA: ${a.checks.length} of ${a.total} checks`,
  ];
  for (const f of a.files) {
    lines.push(
      `  ${f.path} [${f.area}, ${f.kind}, used by ${f.fanIn}] ${f.why}${
        f.checks.length ? `: ${f.checks.join(", ")}` : ""
      }`,
    );
  }
  if (!a.full) lines.push(`checks: ${a.checks.join(",")}`);
  return lines.join("\n");
}

function flag(name: string, fallback: string): string {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] ?? fallback : fallback;
}

if (import.meta.main) {
  const root = path.resolve(
    path.fromFileUrl(new URL("../..", import.meta.url)),
  );
  const map = await buildMap(root, { issues: [] });
  if (Deno.args[0] === "replay") {
    const ref = flag("--ref", "origin/main");
    const code = Deno.args.includes("--code");
    const rows = replayCommits(
      root,
      map,
      ref,
      Number(flag("--count", "30")),
      code,
    );
    const weights: Record<string, number> = JSON.parse(
      await Deno.readTextFile(new URL("./qa-weights.json", import.meta.url)),
    );
    const secs = (cs: string[]) =>
      cs.reduce((t, c) => t + (weights[c] ?? 60), 0);
    let ran = 0;
    let ranSecs = 0;
    for (const r of rows) {
      ran += r.checks.length;
      ranSecs += secs(r.checks);
      console.log(
        `${r.sha} ${String(r.files).padStart(4)} files  ${
          String(r.checks.length).padStart(3)
        }/${ALL_CHECKS.length}${r.full ? " full" : "     "}  ${
          r.subject.slice(0, 70)
        }${r.reason ? `  (${r.reason.slice(0, 80)})` : ""}`,
      );
    }
    const n = rows.length;
    const all = n * ALL_CHECKS.length;
    console.log(
      `\n${n} ${
        code ? "commits changing Hune's code" : "merged commits"
      }: ${ran} checks with affected vs ${all} with full runs (${
        Math.round(100 * ran / all)
      } %); ${Math.round(ranSecs / 60)} vs ${
        Math.round(n * secs(ALL_CHECKS) / 60)
      } runner-minutes of QA (qa-weights.json); ${
        rows.filter((r) => r.full).length
      } fell back to full`,
    );
    const g = historicGuards(root, map, ref);
    const missing = g.guards.filter((x) => x.missing.length);
    console.log(
      `historic QA fixes: ${g.guards.length} linked (${
        g.guards.filter((x) => x.viaFull).length
      } through a full fallback), ${g.unlinked} the map cannot link, ${missing.length} with a guard missing`,
    );
    for (const m of missing) {
      console.log(`  MISSING ${m.sha} ${m.subject}: ${m.missing.join(", ")}`);
    }
    Deno.exit(missing.length ? 1 : 0);
  }
  const base = flag("--base", "origin/main");
  const cs = changeSet(root, base, "HEAD");
  const a = affected(map, cs.paths, cs.prefNames);
  if (Deno.args.includes("--json")) {
    console.log(JSON.stringify({ base, ...a, only: a.checks.join(",") }));
  } else {
    console.log(summary(a));
  }
}
