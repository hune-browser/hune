// SPDX-License-Identifier: MPL-2.0
//
// The health layer of the code map (docs/codemap.md, "Health"): what in
// Hune's code could be removed, split, made lighter or tested, found on the
// same graph as the vault. It writes health/00-health.md and one note per
// analysis (plus one per finding of severity A or B) into the vault.
//
//   deno task map:health               (from gecko/)
//   deno run -A hune/codemap-health.ts [--out <dir>] [--no-issues]
//
// Severity: A fix now, B worth doing, C nice to have. Every finding carries
// its evidence (file, line, note link) and every analysis says what it
// cannot see. Regular expressions, not a parser: a finding is a lead to
// read, not a verdict. Floorp's own tree (outside the map) is read as a
// corpus so that a name used only by Floorp is not reported as dead; the
// prebuilt Firefox runtime is not in the tree and stays invisible.

import * as path from "@std/path";
import * as posixPath from "@std/path/posix";
import {
  buildMap,
  type CodeMap,
  type FileNode,
  type Issue,
  writeVault,
} from "./codemap.ts";

export type Severity = "A" | "B" | "C";

export interface Evidence {
  path: string;
  line?: number;
  text?: string;
}

export interface Finding {
  id: string;
  analysis: string;
  severity: Severity;
  title: string;
  detail: string;
  evidence: Evidence[];
}

export interface Analysis {
  key: string;
  title: string;
  what: string;
  blind: string;
}

export interface HealthInput {
  map: CodeMap;
  /** Text of Floorp's files outside the map, by repository path. */
  corpus: Map<string, string>;
  /** gecko/deno.json and other task files, read for script entry points. */
  tasks: string;
  /** Hune commits (not upstream imports) per TOUCHED.md file; absent: unknown. */
  touchedCommits?: Map<string, number>;
  /** Paths that exist in the repository, for docs links. */
  exists: (p: string) => boolean;
  /** Docs read for drift, by repository path. */
  docs: Map<string, string>;
}

export interface Health {
  analyses: Analysis[];
  findings: Finding[];
  tables: Map<string, string[]>;
}

export const ANALYSES: Analysis[] = [
  {
    key: "dead-files",
    title: "Dead files",
    what:
      "Hune files that nothing imports, loads, opens, styles or names (feature index.ts files are found by mod.ts's import.meta.glob; scripts count as used when a deno task, a workflow, check.ts or another script names them).",
    blind:
      "Paths built at run time (path.join, string concatenation), files copied by directory by package.ts, and files the prebuilt runtime reads by convention.",
  },
  {
    key: "dead-exports",
    title: "Exports nobody imports",
    what:
      "Exported functions, constants and classes whose name appears in no other Hune or Floorp file. Exports used only by tests are counted, not reported (the *Core.mjs pattern).",
    blind:
      "Names reached by computed access (obj[name]), Marionette scripts built in template strings, and the runtime's own lookups.",
  },
  {
    key: "dead-css",
    title: "CSS rules nothing sets",
    what:
      "Hune-named ids, attributes and classes in Hune's style sheets that no script, page or Floorp file writes.",
    blind:
      "Names built from pieces at run time when no prefix of them is visible, and attributes Firefox sets itself.",
  },
  {
    key: "css-vars",
    title: "CSS custom properties",
    what:
      "Properties defined but never read, and Hune-family properties read but defined nowhere (var() falls back or the declaration is dropped).",
    blind:
      "Properties Firefox's own style sheets define (the runtime is prebuilt, outside the tree); only Hune's families are checked for 'undefined'.",
  },
  {
    key: "prefs",
    title: "Prefs",
    what:
      "hune.* prefs set but never read, read but never set (silent defaults), prefs without a reason comment (AGENTS.md), prefs set twice or with two values, pref reads in hot paths.",
    blind:
      "Prefs Firefox or Floorp read (browser.*, gfx.*: their readers are in the runtime); pref names built at run time.",
  },
  {
    key: "cycles",
    title: "Import cycles",
    what: "Cycles of imports, loads and calls between Hune files.",
    blind: "Cycles through callbacks or events.",
  },
  {
    key: "hotspots",
    title: "Hotspots and god modules",
    what:
      "Files most others depend on (a change there breaks many) and files that depend on the most others.",
    blind: "Dependencies the map does not resolve (see each note's count).",
  },
  {
    key: "layering",
    title: "Layering",
    what:
      "Privileged modules (.sys.mjs, one per process) that touch a window's DOM, and pages or features mixing DOM work with privileged IO.",
    blind: "Calls through objects passed as arguments.",
  },
  {
    key: "drift",
    title: "Floorp drift",
    what:
      "Floorp files that name Hune but are not in TOUCHED.md, TOUCHED.md rows whose file is gone or that no Hune commit changed, and Floorp internals Hune imports.",
    blind:
      "An edit that does not name Hune; whether a file still differs from upstream is read from git history, not from a diff against the Floorp release.",
  },
  {
    key: "size",
    title: "Size and complexity",
    what:
      "Biggest files, longest functions (line span) and functions with the most branches (if, for, while, case, catch, &&, ||, ??, ternaries).",
    blind:
      "Nested functions count inside their parent too; object-literal methods written on one line.",
  },
  {
    key: "duplicates",
    title: "Duplicated blocks",
    what:
      "Runs of 15 or more identical meaningful lines (comments, blank lines and lone brackets skipped) in two places of TS/JS/CSS.",
    blind: "Copies with renamed variables (lines are compared as written).",
  },
  {
    key: "qa-boilerplate",
    title: "QA boilerplate",
    what:
      "Helpers defined again in several qa-*.ts files, and lines repeated across them, that a shared helper could hold.",
    blind: "Helpers with the same body under another name.",
  },
  {
    key: "listeners",
    title: "Listeners and observers",
    what:
      "addEventListener, Services.obs / prefs observers, progress listeners and Mutation/Resize/IntersectionObservers in runtime code with no matching removal in the same file.",
    blind:
      "Removal done in another file, listeners that die with their element or window (mostly harmless in features and pages), { once } and AbortSignal handled only on the same lines.",
  },
  {
    key: "timers",
    title: "Timers and loops",
    what:
      "setInterval in runtime code (with or without clearInterval), and functions that re-arm themselves with setTimeout or requestAnimationFrame.",
    blind: "Whether a timer stops when its window hides.",
  },
  {
    key: "startup",
    title: "Startup work",
    what:
      "What each feature's init() does when a window opens (listeners, observers, prefs, timers, module loads) and the modules registered for startup categories.",
    blind:
      "Floorp's own startup and the time each step takes (measure with hune/measure.ts, docs/light.md).",
  },
  {
    key: "sync-io",
    title: "Synchronous IO",
    what:
      "Synchronous file or network access in runtime code (Deno *Sync, nsIFile exists/isDirectory, readUTF8File, sync XHR, input streams).",
    blind: "IO hidden behind a Floorp helper.",
  },
  {
    key: "css-perf",
    title: "Heavy CSS",
    what:
      "Style sheets of the window: size, :has() selectors (re-evaluated on every DOM change of the window), universal selectors, long descendant chains, backdrop-filter.",
    blind: "Which rules actually match often; use the profiler for that.",
  },
  {
    key: "layout-reads",
    title: "Layout reads in loops",
    what:
      "getComputedStyle, getBoundingClientRect and offset/client/scroll sizes read inside a loop (each can force a layout).",
    blind: "Loops written as recursion, and whether writes interleave.",
  },
  {
    key: "console",
    title: "console.log left in",
    what: "console.log and console.debug in runtime code.",
    blind: "Logging behind a debug pref on another line.",
  },
  {
    key: "lazy",
    title: "Eager module loads",
    what:
      "ChromeUtils.importESModule at the top level of runtime files: loaded with the file even when unused (defineESModuleGetters would load it on first use).",
    blind: "Whether the module is needed at once anyway.",
  },
  {
    key: "coverage",
    title: "Test coverage",
    what:
      "Runtime files no test or QA check reaches, test files check.ts never runs, tests that reach no file, QA checks that exercise no file.",
    blind:
      "QA checks that drive Firefox's own elements, and tests that reach a file through a path built at run time.",
  },
  {
    key: "docs-drift",
    title: "Docs drift",
    what:
      "Repository paths and hune.* prefs named in the docs (gecko/docs, README, AGENTS, TOUCHED, root docs/) that no longer exist.",
    blind:
      "Paths in an installed build or a profile, and names of functions (too common to check).",
  },
];

const RUNTIME = new Set(["module", "feature", "page"]);
const CODE = /\.(m?ts|tsx|m?js|cjs)$/;
const SEV_ORDER: Record<Severity, number> = { A: 0, B: 1, C: 2 };
const sorted = <T>(it: Iterable<T>) => [...it].sort();
const short = (p: string) => p.replace(/^gecko\//, "");

/** A wikilink to a file note with an optional line. */
function ev(map: CodeMap, e: Evidence): string {
  const f = map.files.get(e.path);
  const at = e.line ? `:${e.line}` : "";
  const l = f
    ? `[[${f.note}|${short(e.path)}${at}]]`
    : `\`${short(e.path)}${at}\``;
  return e.text ? `${l} \`${clip(e.text, 110).replaceAll("`", "'")}\`` : l;
}

function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

const isRuntime = (f: FileNode) =>
  RUNTIME.has(f.kind) && CODE.test(f.path) && !/\/test\//.test(f.path);

const lineAt = (text: string, index: number) =>
  text.slice(0, index).split("\n").length;

/** Text with strings and comments blanked, line structure kept. */
export function codeOnly(text: string): string {
  return text.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g,
    (m) => {
      if (m.startsWith("/") || m.startsWith("`")) {
        return m.replace(/[^\n]/g, " ");
      }
      return m[0] + " ".repeat(Math.max(0, m.length - 2)) + m[0];
    },
  );
}

const indentOf = (l: string) => l.length - l.trimStart().length;

/** Whether line i sits inside a loop of its function (indentation-based). */
export function inLoop(lines: string[], i: number): boolean {
  let min = indentOf(lines[i]);
  for (let j = i - 1; j >= 0 && j >= i - 40; j--) {
    const l = lines[j];
    if (!l.trim()) continue;
    const ind = indentOf(l);
    if (ind >= min) continue;
    min = ind;
    if (
      /^\s*(for\s*\(|while\s*\(|do\s*\{)|\.(forEach|map|filter|some|every|flatMap|reduce)\(/
        .test(l)
    ) {
      return true;
    }
    if (
      /\bfunction\b|=>\s*\{\s*$|^\s*(async\s+)?[\w$]+\s*\([^)]*\)\s*\{\s*$/
        .test(l)
    ) {
      return false;
    }
    if (ind === 0) return false;
  }
  return false;
}

/** Branch points of a function body (rough cyclomatic count). */
export function branchesOf(body: string): number {
  const c = codeOnly(body);
  return (c.match(/\b(if|for|while|case|catch)\b|&&|\|\||\?\?|\s\?\s/g) ??
    []).length + 1;
}

/** TOUCHED.md paths and patterns (globs and folders), with their rows. */
export function touchedPatterns(
  text: string,
): { pat: string; re: RegExp; deleted: boolean }[] {
  const out: { pat: string; re: RegExp; deleted: boolean }[] = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("|")) continue;
    const first = line.split("|")[1] ?? "";
    const deleted =
      /\b(delet|remov|taken out|dropped|no longer (packaged|exist))/i
        .test(line.split("|")[2] ?? "");
    for (const m of first.matchAll(/`([^`]+)`/g)) {
      for (const p of expandBraces(m[1].split(" ")[0])) {
        const pat = p.replace(/^\.\//, "");
        const re = new RegExp(
          "^gecko/" +
            pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("**", "\u0000")
              .replaceAll("*", "[^/]*").replaceAll("\u0000", ".*") +
            (pat.endsWith("/") ? ".*" : "$"),
        );
        out.push({ pat, re, deleted });
      }
    }
  }
  return out;
}

function expandBraces(s: string): string[] {
  const m = s.match(/\{([^}]*)\}/);
  if (!m) return [s];
  return m[1].split(",").flatMap((part) =>
    expandBraces(s.replace(m[0], part.trim()))
  );
}

interface Ctx {
  map: CodeMap;
  input: HealthInput;
  out: Omit<Finding, "id">[];
  tables: Map<string, string[]>;
  back: Map<string, Map<string, Set<string>>>;
  builtLoaded: Set<string>;
}

function add(
  c: Ctx,
  analysis: string,
  severity: Severity,
  title: string,
  detail: string,
  evidence: Evidence[],
) {
  c.out.push({ analysis, severity, title, detail, evidence });
}

function usedBy(map: CodeMap) {
  const back = new Map<string, Map<string, Set<string>>>();
  for (const [from, tos] of map.edges) {
    for (const [to, labels] of tos) {
      let m = back.get(to);
      if (!m) back.set(to, m = new Map());
      m.set(from, labels);
    }
  }
  return back;
}

/** Every word-like token of a text (identifiers, dashed names, --vars). */
function tokensOf(text: string): Set<string> {
  const s = new Set<string>();
  for (const m of text.matchAll(/-{0,2}[A-Za-z_$][\w$-]*/g)) {
    s.add(m[0]);
    if (m[0].includes("-")) {
      for (const part of m[0].split("-")) if (part) s.add(part);
    }
  }
  return s;
}

/**
 * Runs the analyses (all, or the keys of `only`). Pure: everything it reads
 * comes in `input`.
 */
export function analyse(input: HealthInput, only?: Set<string>): Health {
  const map = input.map;
  const c: Ctx = {
    map,
    input,
    out: [],
    tables: new Map(),
    back: usedBy(map),
    builtLoaded: new Set(),
  };
  const tokenFiles = new Map<string, Set<string>>();
  const index = (p: string, t: string) => {
    for (const tok of tokensOf(t)) {
      let s = tokenFiles.get(tok);
      if (!s) tokenFiles.set(tok, s = new Set());
      s.add(p);
    }
  };
  let indexed = false;
  const usersOf = (tok: string) => {
    if (!indexed) {
      indexed = true;
      for (const f of map.files.values()) {
        if (f.kind !== "doc") index(f.path, f.text);
      }
      for (const [p, t] of input.corpus) index(p, t);
    }
    return tokenFiles.get(tok) ?? new Set<string>();
  };

  const run: [string, () => void][] = [
    ["dead-files", () => deadFiles(c, usersOf)],
    ["dead-exports", () => deadExports(c, usersOf)],
    ["dead-css", () => deadCss(c, usersOf)],
    ["css-vars", () => cssVars(c)],
    ["prefs", () => prefs(c)],
    ["cycles", () => cycles(c)],
    ["hotspots", () => hotspots(c)],
    ["layering", () => layering(c)],
    ["drift", () => drift(c)],
    ["size", () => size(c)],
    ["duplicates", () => duplicates(c)],
    ["qa-boilerplate", () => qaBoilerplate(c)],
    ["listeners", () => listeners(c)],
    ["timers", () => timers(c)],
    ["startup", () => startup(c)],
    ["sync-io", () => syncIo(c)],
    ["css-perf", () => cssPerf(c)],
    ["layout-reads", () => layoutReads(c)],
    ["console", () => consoleLogs(c)],
    ["lazy", () => lazy(c)],
    ["coverage", () => coverage(c)],
    ["docs-drift", () => docsDrift(c)],
  ];
  for (const [key, fn] of run) if (!only || only.has(key)) fn();

  const order = new Map(ANALYSES.map((a, i) => [a.key, i]));
  c.out.sort((a, b) =>
    (order.get(a.analysis)! - order.get(b.analysis)!) ||
    (SEV_ORDER[a.severity] - SEV_ORDER[b.severity]) ||
    (a.evidence[0]?.path ?? "").localeCompare(b.evidence[0]?.path ?? "") ||
    a.title.localeCompare(b.title)
  );
  const counters = new Map<string, number>();
  const findings = c.out.map((f) => {
    const n = (counters.get(f.analysis) ?? 0) + 1;
    counters.set(f.analysis, n);
    return { ...f, id: `${f.analysis}-${String(n).padStart(3, "0")}` };
  });
  return { analyses: ANALYSES, findings, tables: c.tables };
}

// ---------------------------------------------------------------------------
// Dead code
// ---------------------------------------------------------------------------

function deadFiles(c: Ctx, usersOf: (t: string) => Set<string>) {
  const { map } = c;
  // Folders loaded through a built path: `.../locales/${code}.js`.
  const built = new Map<string, string>();
  for (const f of map.files.values()) {
    if (!CODE.test(f.path) || !RUNTIME.has(f.kind)) continue;
    for (
      const m of f.text.matchAll(
        /([\w:/.-]*\/)([\w-]*)\$\{[^}]+\}([\w.-]*)[`]|["']([\w:/.-]*\/)[\w-]*["']\s*\+\s*[\w$.]+\s*\+\s*["']([\w.-]+)["']/g,
      )
    ) {
      const dir = (m[1] ?? m[4] ?? "").split("/").filter(Boolean).pop();
      const ext = (m[3] ?? m[5] ?? "").match(/\.\w+$/)?.[0];
      if (dir && ext) built.set(`${dir}/*${ext}`, f.path);
    }
  }
  const docUsers = (p: string) =>
    [...(c.back.get(p)?.keys() ?? [])].filter((u) =>
      map.files.get(u)?.kind === "doc"
    );
  const skipped: string[] = [];
  for (const f of map.files.values()) {
    const key = `${posixPath.basename(posixPath.dirname(f.path))}/*${
      posixPath.extname(f.path)
    }`;
    if (built.has(key)) c.builtLoaded.add(f.path);
  }
  for (const f of map.files.values()) {
    if (
      !["module", "feature", "page", "css", "script", "data"].includes(f.kind)
    ) {
      continue;
    }
    if (
      /browser-features\/chrome\/common\/hune-[\w-]+\/index\.ts$/.test(f.path)
    ) {
      continue;
    }
    if (/\.(md|manifest)$|\/\.gitattributes$/.test(f.path)) continue;
    if (/\/hune\/(branding|installer|art|ci)\//.test(f.path)) continue;
    const users = [...(c.back.get(f.path)?.keys() ?? [])].filter((u) =>
      !u.startsWith("qa:") && map.files.get(u)?.kind !== "doc"
    );
    const base = posixPath.basename(f.path);
    const rel = f.path.replace(/^gecko\//, "");
    if (
      c.input.tasks.includes(rel) || c.input.tasks.includes(base)
    ) continue;
    const real = users.filter((u) => {
      const k = map.files.get(u)?.kind;
      return k !== "test" && k !== "qa";
    });
    if (real.length) continue;
    // A basename named in a string elsewhere (package lists, page assets).
    const stem = base.replace(/\.[^.]+$/, "");
    const named = [...map.files.values()].filter((o) =>
      o.path !== f.path && o.kind !== "doc" && o.kind !== "test" &&
      o.kind !== "qa" && base.length >= 6 && o.text.includes(base)
    ).map((o) => o.path);
    const upstream = [...c.input.corpus].filter(([, t]) =>
      base.length >= 6 && t.includes(base)
    ).map(([p]) => p);
    if (named.length || upstream.length) continue;
    const dirKey = `${posixPath.basename(posixPath.dirname(f.path))}/*${
      posixPath.extname(f.path)
    }`;
    if (built.has(dirKey)) {
      skipped.push(
        `${ev(map, { path: f.path })}: built path in ${
          ev(map, { path: built.get(dirKey)! })
        }`,
      );
      continue;
    }
    if (f.kind === "script" && docUsers(f.path).length) {
      skipped.push(
        `${ev(map, { path: f.path })}: a tool run by hand, documented in ${
          docUsers(f.path).map((d) => ev(map, { path: d })).join(", ")
        }`,
      );
      continue;
    }
    const stemUsers = stem.length >= 8
      ? [...usersOf(stem)].filter((p) => p !== f.path).filter((p) => {
        const k = map.files.get(p)?.kind;
        return k !== "test" && k !== "qa";
      })
      : [];
    const only = users.length
      ? ` Reached only by tests or QA: ${
        users.map((u) => short(u)).join(", ")
      }.`
      : "";
    const maybe = stemUsers.length
      ? ` Its name stem \`${stem}\` appears in ${
        stemUsers.slice(0, 3).map(short).join(", ")
      } (maybe a built path).`
      : "";
    const sev: Severity = stemUsers.length
      ? "C"
      : ["module", "feature", "page", "css"].includes(f.kind)
      ? "B"
      : "C";
    add(
      c,
      "dead-files",
      sev,
      `${short(f.path)}: nothing loads it`,
      `${f.kind}, ${f.lines} lines, ${f.size} bytes.${only}${maybe}`,
      [{ path: f.path }],
    );
  }
  c.tables.set("dead-files", [
    "## Not reported: loaded through a built path, or a tool run by hand",
    "",
    ...skipped.sort().map((s) => `- ${s}`),
  ]);
}

function deadExports(c: Ctx, usersOf: (t: string) => Set<string>) {
  const { map } = c;
  let testOnly = 0;
  for (const f of map.files.values()) {
    if (
      !CODE.test(f.path) || ["test", "floorp", "doc", "qa"].includes(f.kind)
    ) {
      continue;
    }
    if (/\/hune-[\w-]+\/index\.ts$/.test(f.path)) continue;
    const typeOnly = new Set(
      [...f.text.matchAll(/^export\s+(?:interface|type)\s+([\w$]+)/gm)].map((
        m,
      ) => m[1]),
    );
    const dead: Evidence[] = [];
    for (const name of f.exports) {
      if (name === "default" || typeOnly.has(name)) continue;
      const users = [...usersOf(name)].filter((p) => p !== f.path);
      const real = users.filter((p) => {
        const k = map.files.get(p)?.kind;
        return k !== "test" && k !== "doc";
      });
      if (real.length) continue;
      if (users.length) {
        testOnly++;
        continue;
      }
      const m = f.text.match(
        new RegExp(
          `^export\\s+(?:default\\s+)?(?:async\\s+)?(?:function\\*?|const|let|class|var|enum)\\s+${
            escapeRe(name)
          }\\b`,
          "m",
        ),
      );
      const line = m ? lineAt(f.text, m.index!) : undefined;
      // Used inside its own file: the export only is extra.
      const inside =
        (f.text.match(new RegExp(`\\b${escapeRe(name)}\\b`, "g")) ?? [])
          .length > 1;
      dead.push({
        path: f.path,
        line,
        text: `${name}${inside ? " (used in its file)" : ""}`,
      });
    }
    if (!dead.length) continue;
    const allUnused = dead.filter((d) => !d.text!.includes("used in its file"));
    add(
      c,
      "dead-exports",
      allUnused.length >= 3 && f.kind !== "script" ? "B" : "C",
      `${short(f.path)}: ${dead.length} export(s) no other file names`,
      allUnused.length
        ? `${allUnused.length} are unused anywhere (dead code); the others are used in their own file only (drop the export).`
        : "Used in their own file only: the export can go.",
      dead,
    );
  }
  c.tables.set("dead-exports", [
    `Exports used only by tests (kept, not reported): ${testOnly}.`,
  ]);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function deadCss(c: Ctx, usersOf: (t: string) => Set<string>) {
  const { map } = c;
  const codeTexts = [...map.files.values()].filter((f) =>
    f.kind !== "doc" && !f.path.endsWith(".css")
  ).map((f) => f.text).concat(
    [...c.input.corpus].filter(([p]) => !p.endsWith(".css")).map(([, t]) => t),
  );
  const dynamic = (name: string) => {
    const parts = name.split("-");
    for (let k = parts.length - 1; k >= 2; k--) {
      const pre = parts.slice(0, k).join("-") + "-";
      if (pre.length < 6) break;
      const re = new RegExp(
        `${escapeRe(pre)}(\\$\\{|["'\`]\\s*\\+)`,
      );
      if (codeTexts.some((t) => re.test(t))) return true;
      // A constant holding the stem, suffixed at run time.
      const stem = new RegExp(`["'\`]${escapeRe(pre.slice(0, -1))}["'\`]`);
      if (codeTexts.some((t) => stem.test(t))) return true;
    }
    return false;
  };
  for (const f of map.files.values()) {
    if (f.kind !== "css" || !f.unknownSelectors.size) continue;
    const dead: Evidence[] = [];
    const lines = f.text.split("\n");
    for (const sel of sorted(f.unknownSelectors)) {
      const name = sel.replace(/^[#.[]/, "");
      if (!/hune/i.test(name)) continue;
      const users = [...usersOf(name)].filter((p) => !p.endsWith(".css"))
        .filter((p) => map.files.get(p)?.kind !== "doc");
      if (users.length || dynamic(name)) continue;
      const i = lines.findIndex((l) =>
        l.includes(sel) && !/^\s*(\*|\/\*)/.test(l)
      );
      dead.push({
        path: f.path,
        line: i >= 0 ? i + 1 : undefined,
        text: sel,
      });
    }
    if (!dead.length) continue;
    add(
      c,
      "dead-css",
      "B",
      `${short(f.path)}: ${dead.length} selector(s) nothing sets`,
      "No script, page, Floorp file or built name writes these; the rules never match (or the element is gone).",
      dead,
    );
  }
}

const FIREFOX_VAR_FAMILIES = new Set([
  "text",
  "line",
  "focus",
  "shadow",
  "font",
  "icon",
  "toolbar",
  "tab",
  "button",
  "panel",
  "urlbar",
  "color",
  "background",
  "border",
  "arrowpanel",
  "in",
  "link",
  "input",
  "checkbox",
  "toolbarbutton",
  "sidebar",
  "identity",
  "lwt",
  "chrome",
  "dialog",
  "menu",
  "menuitem",
  "autocomplete",
  "box",
  "page",
  "accent",
  "danger",
  "ok",
  "on",
  "muted",
  "selected",
  "space",
  "size",
  "dimension",
  "z",
  "button",
  "uc",
  "zen",
  "floorp",
  "nora",
  "moz",
]);

function cssVars(c: Ctx) {
  const { map } = c;
  const defs = new Map<string, Evidence[]>();
  const counts = new Map<string, number>();
  const used = new Map<string, Evidence[]>();
  const countIn = (t: string) => {
    for (const m of t.matchAll(/--[A-Za-z][\w-]*/g)) {
      counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
    }
  };
  for (const f of map.files.values()) {
    if (f.kind === "doc" || f.kind === "test" || f.kind === "qa") continue;
    const isCss = f.path.endsWith(".css");
    // Scripts quote CLI flags ("--out"): only CSS, pages and runtime code.
    if (!isCss && !RUNTIME.has(f.kind) && !f.path.endsWith(".html")) continue;
    const t = isCss
      ? f.text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
      : f.text;
    countIn(t);
    const lines = t.split("\n");
    lines.forEach((l, i) => {
      // In scripts, any quoted --name: setProperty, style objects, lists.
      const re = isCss
        ? /(?:@property\s+)?(--[A-Za-z][\w-]*)\s*(?::|\{)/g
        : /["'`](--[A-Za-z][\w-]*)["'`]/g;
      for (const m of l.matchAll(re)) {
        let s = defs.get(m[1]);
        if (!s) defs.set(m[1], s = []);
        s.push({ path: f.path, line: i + 1 });
      }
      if (isCss || /\.(html|m?js|ts)$/.test(f.path)) {
        for (const m of l.matchAll(/var\(\s*(--[\w-]+)\s*(,?)/g)) {
          let s = used.get(m[1]);
          if (!s) used.set(m[1], s = []);
          s.push({
            path: f.path,
            line: i + 1,
            text: m[2] ? "with fallback" : "no fallback",
          });
        }
      }
    });
  }
  for (const t of c.input.corpus.values()) countIn(t);
  const tokens = map.files.get("gecko/hune/chrome/theme/tokens.css");
  const families = new Set<string>();
  for (const [v, ds] of defs) {
    if (ds.some((d) => d.path === tokens?.path) || v.startsWith("--hune")) {
      families.add(v.split("-")[2]);
    }
  }
  for (const fam of FIREFOX_VAR_FAMILIES) {
    if (fam !== "hune") families.delete(fam);
  }
  const unused: Evidence[] = [];
  for (const [v, ds] of sorted(defs)) {
    if ((counts.get(v) ?? 0) > ds.length) continue;
    // Firefox's own variables, overridden for Firefox's sheets to read.
    if (!families.has(v.split("-")[2])) continue;
    unused.push({ ...ds[0], text: v });
  }
  const byFile = new Map<string, Evidence[]>();
  for (const e of unused) {
    let s = byFile.get(e.path);
    if (!s) byFile.set(e.path, s = []);
    s.push(e);
  }
  for (const [p, es] of sorted(byFile)) {
    add(
      c,
      "css-vars",
      "C",
      `${short(p)}: ${es.length} custom propert${
        es.length > 1 ? "ies" : "y"
      } defined, never read`,
      "No var(), getPropertyValue or other mention anywhere in Hune or Floorp.",
      es,
    );
  }
  for (const [v, us] of sorted(used)) {
    if (defs.has(v)) continue;
    const fam = v.split("-")[2];
    if (!families.has(fam)) continue;
    if (
      c.input.corpus.size &&
      [...c.input.corpus.values()].some((t) =>
        new RegExp(`${escapeRe(v)}\\s*:`).test(t)
      )
    ) continue;
    const noFallback = us.some((u) => u.text === "no fallback");
    add(
      c,
      "css-vars",
      noFallback ? "B" : "C",
      `${v} is read but defined nowhere`,
      noFallback
        ? "Read without a fallback: the declaration is dropped (the property takes its inherited or initial value)."
        : "Every read has a fallback, so the fallback always wins: the variable is dead or misspelt.",
      us.slice(0, 8),
    );
  }
}

// ---------------------------------------------------------------------------
// Prefs
// ---------------------------------------------------------------------------

function prefs(c: Ctx) {
  const { map } = c;
  const readers = new Map<string, Set<string>>();
  for (const f of map.files.values()) {
    if (f.kind === "doc" || f.kind === "pref") continue;
    for (const n of [...f.prefsRead, ...f.prefsWritten, ...f.prefsMentioned]) {
      let s = readers.get(n);
      if (!s) readers.set(n, s = new Set());
      s.add(f.path);
    }
  }
  const lineOf = (p: string, name: string) => {
    const f = map.files.get(p);
    if (!f) return undefined;
    const i = f.text.split("\n").findIndex((l) => l.includes(`"${name}"`));
    return i >= 0 ? i + 1 : undefined;
  };
  const corpusMentions = (name: string) =>
    [...c.input.corpus].filter(([, t]) => t.includes(name)).map(([p]) => p);

  // Set, never read.
  const neverRead: Evidence[] = [];
  for (const p of map.prefs.values()) {
    if (!p.name.startsWith("hune.")) continue;
    const r = [...readers.get(p.name) ?? []].filter((x) => {
      const k = map.files.get(x)?.kind;
      return k !== "test" && k !== "qa";
    });
    if (r.length || corpusMentions(p.name).length) continue;
    const s = p.setIn[0];
    neverRead.push({
      path: s.path,
      line: lineOf(s.path, p.name),
      text: `${p.name} = ${s.value}`,
    });
  }
  if (neverRead.length) {
    add(
      c,
      "prefs",
      "B",
      `${neverRead.length} hune.* pref(s) set but read by no Hune or Floorp code`,
      "Nothing outside prefs/*.js (and tests) names them: dead defaults, or read through a name built at run time.",
      neverRead,
    );
  }
  // Read, never set.
  for (const [name, fs] of sorted(readers)) {
    if (!name.startsWith("hune.") || map.prefs.has(name)) continue;
    const reads = [...fs].filter((x) => {
      const f = map.files.get(x);
      return f && (f.prefsRead.has(name) || f.prefsWritten.has(name)) &&
        f.kind !== "test" && f.kind !== "qa";
    });
    if (!reads.length) continue;
    const written = reads.some((x) => map.files.get(x)!.prefsWritten.has(name));
    add(
      c,
      "prefs",
      "C",
      `${name} is ${written ? "written and read" : "read"} but has no default`,
      written
        ? "State the code keeps in a pref: fine, but a default in prefs/*.js with its reason documents it."
        : "Its default lives in each reader's fallback argument: readers can disagree.",
      reads.map((x) => ({ path: x, line: lineOf(x, name) })),
    );
  }
  // No reason comment; duplicates and contradictions.
  const noReason: Evidence[] = [];
  for (const f of map.files.values()) {
    if (f.kind !== "pref") continue;
    const lines = f.text.split("\n");
    const seen = new Map<string, number>();
    lines.forEach((l, i) => {
      const m = l.match(
        /^\s*(?:pref|lockPref|user_pref|defaultPref)\(\s*"([^"]+)"/,
      );
      if (!m) return;
      let reason = false;
      for (let k = i - 1; k >= 0; k--) {
        const t = lines[k].trim();
        if (!t) break;
        if (t.startsWith("//") && !/^\/\/\s*-+\s*$/.test(t)) {
          reason = true;
          break;
        }
        if (!/^(pref|lockPref|user_pref|defaultPref|\/\/)/.test(t)) break;
      }
      if (!reason && !/\/\/\s*\S/.test(l.slice(l.indexOf(");")))) {
        noReason.push({ path: f.path, line: i + 1, text: m[1] });
      }
      if (seen.has(m[1])) {
        add(
          c,
          "prefs",
          "B",
          `${m[1]} is set twice in ${short(f.path)}`,
          "The later line wins; the earlier one is dead.",
          [
            { path: f.path, line: seen.get(m[1]) },
            { path: f.path, line: i + 1 },
          ],
        );
      }
      seen.set(m[1], i + 1);
    });
  }
  if (noReason.length) {
    const byFile = new Map<string, Evidence[]>();
    for (const e of noReason) {
      let s = byFile.get(e.path);
      if (!s) byFile.set(e.path, s = []);
      s.push(e);
    }
    for (const [p, es] of sorted(byFile)) {
      add(
        c,
        "prefs",
        "B",
        `${short(p)}: ${es.length} pref(s) without a reason comment`,
        "AGENTS.md: each pref has its reason. No comment above it in its block (a blank line ends a block).",
        es,
      );
    }
  }
  for (const p of map.prefs.values()) {
    const files = new Set(p.setIn.map((s) => s.path));
    if (files.size < 2) continue;
    const values = new Set(p.setIn.map((s) => s.value.replace(/^"|"$/g, "")));
    add(
      c,
      "prefs",
      values.size > 1 ? "A" : "C",
      `${p.name} is set in ${files.size} files${
        values.size > 1 ? " with different values" : ""
      }`,
      values.size > 1
        ? `Values: ${
          [...values].join(" / ")
        }. Which one wins depends on load order (policies win over prefs).`
        : "Same value twice: keep one.",
      p.setIn.map((s) => ({
        path: s.path,
        line: lineOf(s.path, p.name),
        text: s.value,
      })),
    );
  }
  // Pref reads in hot paths: handlers and loops.
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const hot: Evidence[] = [];
    for (const fn of f.fns.values()) {
      const handler = /^(handleEvent|observe|on[A-Z]\w*)$/.test(fn.name);
      const lines = fn.body.split("\n");
      lines.forEach((l, i) => {
        if (
          !/\bget(Bool|Int|Char|String)?Pref\(|Services\.prefs\.get/.test(l)
        ) return;
        if (handler || inLoop(lines, i)) {
          hot.push({
            path: f.path,
            line: fn.line + i,
            text: `${fn.name}: ${l.trim()}`,
          });
        }
      });
    }
    if (hot.length) {
      add(
        c,
        "prefs",
        "C",
        `${short(f.path)}: ${hot.length} pref read(s) in a handler or loop`,
        "Each read crosses into the pref service; a cached value updated by a pref observer is cheaper on a frequent event.",
        hot,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Dependency shape
// ---------------------------------------------------------------------------

// Calls between classic page scripts are guessed from shared global names
// (codemap.ts): left out, so a cycle is one of real imports or loads.
const STRONG = new Set(["imports", "loads"]);

function cycles(c: Ctx) {
  const { map } = c;
  const nodes = [...map.files.values()].filter((f) =>
    CODE.test(f.path) && !["doc", "test", "floorp"].includes(f.kind)
  ).map((f) => f.path).sort();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    adj.set(
      n,
      sorted(
        [...(map.edges.get(n) ?? new Map()).entries()].filter(([to, ls]) =>
          map.files.has(to) && CODE.test(to) && [...ls].some((l) =>
            STRONG.has(l)
          ) &&
          !["doc", "test", "floorp"].includes(map.files.get(to)!.kind)
        ).map(([to]) => to),
      ),
    );
  }
  // Tarjan's strongly connected components.
  let idx = 0;
  const ix = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const on = new Set<string>();
  const sccs: string[][] = [];
  const visit = (v: string) => {
    ix.set(v, idx);
    low.set(v, idx++);
    stack.push(v);
    on.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!ix.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, ix.get(w)!));
    }
    if (low.get(v) === ix.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        on.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) sccs.push(comp.sort());
    }
  };
  for (const n of nodes) if (!ix.has(n)) visit(n);
  for (const comp of sccs) {
    const set = new Set(comp);
    // One shortest cycle through the first file (BFS back to it).
    const start = comp[0];
    const prev = new Map<string, string>();
    const q = [start];
    let found: string | null = null;
    while (q.length && !found) {
      const v = q.shift()!;
      for (const w of adj.get(v) ?? []) {
        if (!set.has(w)) continue;
        if (w === start) {
          found = v;
          break;
        }
        if (!prev.has(w)) {
          prev.set(w, v);
          q.push(w);
        }
      }
    }
    const cyc: string[] = [];
    for (
      let v: string | undefined = found ?? undefined;
      v && v !== start;
      v = prev.get(v)
    ) cyc.unshift(v);
    cyc.unshift(start);
    const labels = cyc.map((v, i) => {
      const to = cyc[(i + 1) % cyc.length];
      return [...(map.edges.get(v)?.get(to) ?? [])].filter((l) => STRONG.has(l))
        .join("+");
    });
    add(
      c,
      "cycles",
      comp.length > 3 ? "B" : "C",
      `Cycle of ${comp.length} files through ${short(start)}`,
      `Path: ${cyc.map((v, i) => `${short(v)} -(${labels[i]})->`).join(" ")} ${
        short(start)
      }. All files of the cycle: ${comp.map(short).join(", ")}.`,
      comp.map((p) => ({ path: p })),
    );
  }
}

function hotspots(c: Ctx) {
  const { map } = c;
  const fanIn = [...map.files.values()].filter((f) =>
    !["doc", "floorp"].includes(f.kind)
  ).map((f) => {
    const users = [...(c.back.get(f.path)?.entries() ?? [])].filter(
      ([u, ls]) => {
        const k = map.files.get(u)?.kind;
        return k && k !== "doc" && !(ls.size === 1 && ls.has("mentions"));
      },
    );
    return {
      f,
      n: users.length,
      tests: users.filter(([u]) =>
        ["test", "qa"].includes(map.files.get(u)!.kind)
      ).length,
    };
  }).sort((a, b) => b.n - a.n || a.f.path.localeCompare(b.f.path));
  const fanOut = [...map.files.values()].filter((f) =>
    CODE.test(f.path) && !["doc", "floorp", "test"].includes(f.kind)
  ).map((f) => {
    const deps = [...(map.edges.get(f.path)?.entries() ?? [])].filter((
      [d, ls],
    ) => map.files.has(d) && !(ls.size === 1 && ls.has("mentions")));
    return { f, n: deps.length };
  }).sort((a, b) => b.n - a.n || a.f.path.localeCompare(b.f.path));
  c.tables.set("hotspots", [
    "## Most depended on (fan-in, docs and plain mentions left out)",
    "",
    "| File | Users | of which tests/QA | Lines |",
    "| --- | --- | --- | --- |",
    ...fanIn.slice(0, 15).map((x) =>
      `| ${ev(map, { path: x.f.path })} | ${x.n} | ${x.tests} | ${x.f.lines} |`
    ),
    "",
    "## Depend on the most (fan-out)",
    "",
    "| File | Dependencies | Lines |",
    "| --- | --- | --- |",
    ...fanOut.slice(0, 15).map((x) =>
      `| ${ev(map, { path: x.f.path })} | ${x.n} | ${x.f.lines} |`
    ),
  ]);
  for (const x of fanIn.slice(0, 5)) {
    if (x.n - x.tests < 12) continue;
    add(
      c,
      "hotspots",
      "C",
      `${short(x.f.path)} is used by ${x.n} files`,
      `${
        x.n - x.tests
      } outside tests and QA: change it with its users' checks.`,
      [{ path: x.f.path }],
    );
  }
  for (const x of fanOut.slice(0, 5)) {
    if (x.n < 15 || x.f.kind === "qa" || x.f.kind === "script") continue;
    add(
      c,
      "hotspots",
      "C",
      `${short(x.f.path)} depends on ${x.n} files`,
      "A god module: a split along its areas would make each part testable alone.",
      [{ path: x.f.path }],
    );
  }
}

function layering(c: Ctx) {
  const { map } = c;
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const code = codeOnly(f.text);
    const dom = (code.match(
      /\b(document\.(createElement|getElementById|querySelector)|\.querySelector(All)?\(|\.appendChild\(|createXULElement)/g,
    ) ?? []).length;
    const priv = (code.match(
      /\b(IOUtils\.|PathUtils\.|Services\.(obs|dirsvc|io)\b|nsIFile|FileUtils\.|Cc\[)/g,
    ) ?? []).length;
    if (
      f.path.endsWith(".sys.mjs") && dom >= 3 && !/actors\//.test(f.path) &&
      !/Child\.sys\.mjs$/.test(f.path)
    ) {
      add(
        c,
        "layering",
        "C",
        `${
          short(f.path)
        }: a process-wide module that builds DOM (${dom} sites)`,
        "A .sys.mjs lives once per process; window DOM work usually belongs in a feature. Fine when it is handed a window on purpose.",
        [{ path: f.path }],
      );
    } else if (f.kind !== "module" && dom >= 5 && priv >= 5) {
      add(
        c,
        "layering",
        "C",
        `${
          short(f.path)
        }: DOM (${dom}) and privileged IO (${priv}) in one file`,
        "UI and file or service access mixed: the IO part could move to a module the host tests reach.",
        [{ path: f.path }],
      );
    }
  }
}

function drift(c: Ctx) {
  const { map, input } = c;
  const touchedText = map.files.get("gecko/hune/TOUCHED.md")?.text ??
    input.docs.get("gecko/hune/TOUCHED.md") ?? "";
  const pats = touchedPatterns(touchedText);
  const known = [...map.files.keys(), ...input.corpus.keys()];
  const listed = (p: string) => pats.some((x) => x.re.test(p));
  const nameHune =
    /\bHune\b|hune-[a-z]|resource:\/\/hune|chrome:\/\/hune|["'`]hune\.[a-z]|\bhune\//;
  const renamed: Evidence[] = [];
  for (const [p, t] of sorted(input.corpus)) {
    if (listed(p)) continue;
    const lines = t.split("\n");
    const hits = lines.map((l, i) => ({ l, i })).filter((x) =>
      nameHune.test(x.l)
    );
    if (!hits.length) continue;
    // Pref names only: hune/rename.ts rewrote floorp.* to hune.* there.
    const commentsOnly = hits.every((x) => /^\s*(\/\/|\*|\/\*)/.test(x.l));
    const prefOnly = hits.every((x) =>
      !/\bHune\b|hune-[a-z]|resource:\/\/hune|chrome:\/\/hune|\bhune\//.test(
        x.l.replace(/hune\.[\w.-]+/g, ""),
      )
    );
    if (prefOnly) {
      renamed.push({ path: p, line: hits[0].i + 1, text: hits[0].l.trim() });
      continue;
    }
    add(
      c,
      "drift",
      commentsOnly ? "B" : "A",
      `${short(p)} names Hune but is not in TOUCHED.md`,
      commentsOnly
        ? "Only comments name Hune: a hand edit of a Floorp file, not listed; an upstream update would drop the note (and whatever change it explains)."
        : "A Floorp file Hune changed by hand without listing it: an upstream update can overwrite the change silently.",
      hits.slice(0, 5).map((x) => ({
        path: p,
        line: x.i + 1,
        text: x.l.trim(),
      })),
    );
  }
  if (renamed.length) {
    add(
      c,
      "drift",
      "B",
      `${renamed.length} Floorp file(s) carry hune.* pref names outside TOUCHED.md's rename rows`,
      "hune/rename.ts rewrites floorp.* pref names in a wider scope than the rows of TOUCHED.md say (e.g. `bridge/startup/src/*`, `libs/shared/*`): widen the rows to rename.ts's scope so the list stays complete.",
      renamed,
    );
  }
  for (const x of pats) {
    if (/[*]/.test(x.pat) || x.pat.endsWith("/") || x.deleted) continue;
    if (
      !/\//.test(x.pat) || !/\.[a-z]{1,5}$/.test(x.pat) ||
      /^[-@#[_<]/.test(x.pat)
    ) continue;
    if (/[^\x20-\x7e]/.test(x.pat)) continue;
    if (
      ["gecko/", "", "gecko/hune/"].some((pre) =>
        input.exists(`${pre}${x.pat}`)
      )
    ) continue;
    // Short forms, relative to the path before them in the same cell.
    if (known.some((k) => k.endsWith(`/${x.pat}`))) continue;
    if (!REPO_TOPS.has(x.pat.split("/")[0]) && !/^hune-/.test(x.pat)) continue;
    add(
      c,
      "drift",
      "B",
      `TOUCHED.md lists ${x.pat}, which does not exist`,
      "Renamed or removed, or a typo: the row no longer protects anything (rows that say the file was deleted are left out).",
      [{ path: "gecko/hune/TOUCHED.md", line: lineOfText(touchedText, x.pat) }],
    );
  }
  if (input.touchedCommits) {
    for (const [p, n] of sorted(input.touchedCommits)) {
      if (n > 0) continue;
      add(
        c,
        "drift",
        "B",
        `${short(p)}: in TOUCHED.md, but no Hune commit changed it`,
        "Only upstream import commits touched it: the row may be stale (Hune's change reverted or absorbed upstream). Diff it against the Floorp release before dropping the row.",
        [{ path: p }, {
          path: "gecko/hune/TOUCHED.md",
          line: lineOfText(
            touchedText,
            p.replace(/^gecko\//, "").split("/").pop()!,
          ),
        }],
      );
    }
  }
  const internal = new Map<string, Set<string>>();
  for (const f of map.files.values()) {
    if (f.kind === "floorp" || f.kind === "doc") continue;
    for (const spec of f.external) {
      if (!/^(#|\.\.?\/)/.test(spec) || /^#hune|hune-/.test(spec)) continue;
      let s = internal.get(spec);
      if (!s) internal.set(spec, s = new Set());
      s.add(f.path);
    }
  }
  const rows = sorted(internal).map(([spec, fs]) =>
    `| \`${spec}\` | ${
      sorted(fs).map((p) => ev(map, { path: p })).join(", ")
    } |`
  );
  c.tables.set("drift", [
    "## Floorp internals Hune imports",
    "",
    "An upstream change to these breaks Hune without a merge conflict.",
    "",
    "| Specifier | Imported by |",
    "| --- | --- |",
    ...rows,
  ]);
}

/** First folders of repository paths (the rest are runtime or profile paths). */
const REPO_TOPS = new Set([
  "gecko",
  "hune",
  "browser-features",
  "docs",
  ".github",
  ".da",
  "site",
  "design",
  "libs",
  "bridge",
  "tools",
  "i18n",
  "static",
]);

function lineOfText(text: string, needle: string): number | undefined {
  const i = text.split("\n").findIndex((l) => l.includes(needle));
  return i >= 0 ? i + 1 : undefined;
}

// ---------------------------------------------------------------------------
// Size and complexity
// ---------------------------------------------------------------------------

function size(c: Ctx) {
  const { map } = c;
  const src = [...map.files.values()].filter((f) =>
    (CODE.test(f.path) || /\.(css|html)$/.test(f.path)) &&
    !["doc", "floorp"].includes(f.kind)
  );
  const big = [...src].sort((a, b) =>
    b.lines - a.lines || a.path.localeCompare(b.path)
  );
  const fns: {
    f: FileNode;
    name: string;
    line: number;
    len: number;
    br: number;
  }[] = [];
  for (const f of src) {
    if (f.kind === "test") continue;
    for (const fn of f.fns.values()) {
      const body = spanOf(fn.body);
      fns.push({
        f,
        name: fn.name,
        line: fn.line,
        len: body.split("\n").length,
        br: branchesOf(body),
      });
    }
  }
  const longest = [...fns].sort((a, b) =>
    b.len - a.len || a.f.path.localeCompare(b.f.path)
  );
  const branchy = [...fns].sort((a, b) =>
    b.br - a.br || a.f.path.localeCompare(b.f.path)
  );
  c.tables.set("size", [
    "## Biggest files",
    "",
    "| File | Kind | Lines | Bytes |",
    "| --- | --- | --- | --- |",
    ...big.slice(0, 20).map((f) =>
      `| ${ev(map, { path: f.path })} | ${f.kind} | ${f.lines} | ${f.size} |`
    ),
    "",
    "## Longest functions (tests left out)",
    "",
    "| Function | Lines | Branches |",
    "| --- | --- | --- |",
    ...longest.slice(0, 25).map((x) =>
      `| ${
        ev(map, { path: x.f.path, line: x.line })
      } \`${x.name}\` | ${x.len} | ${x.br} |`
    ),
    "",
    "## Most branches",
    "",
    "| Function | Branches | Lines |",
    "| --- | --- | --- |",
    ...branchy.slice(0, 25).map((x) =>
      `| ${
        ev(map, { path: x.f.path, line: x.line })
      } \`${x.name}\` | ${x.br} | ${x.len} |`
    ),
  ]);
  for (const f of big) {
    if (f.lines < 1500 || f.kind === "test") continue;
    add(
      c,
      "size",
      f.lines >= 3000 ? "B" : "C",
      `${short(f.path)}: ${f.lines} lines`,
      `A ${f.kind} this long is hard to review; split it along its sections.`,
      [{ path: f.path }],
    );
  }
  const seen = new Set<string>();
  for (const x of longest) {
    if (x.len < 150) break;
    if (x.f.kind === "qa" || x.f.kind === "script") continue;
    seen.add(`${x.f.path}#${x.name}`);
    add(
      c,
      "size",
      x.len >= 300 ? "B" : "C",
      `${short(x.f.path)}#${x.name}: ${x.len} lines`,
      `${x.br} branch points. A function this long mixes several jobs.`,
      [{ path: x.f.path, line: x.line }],
    );
  }
  for (const x of branchy) {
    if (x.br < 40) break;
    if (
      x.f.kind === "qa" || x.f.kind === "script" ||
      seen.has(`${x.f.path}#${x.name}`)
    ) continue;
    add(
      c,
      "size",
      "C",
      `${short(x.f.path)}#${x.name}: ${x.br} branch points`,
      `${x.len} lines. Many paths to test; a table or smaller functions would help.`,
      [{ path: x.f.path, line: x.line }],
    );
  }
}

/**
 * A function's own text, cut by brace matching: the map's indentation guess
 * runs past an expression-bodied arrow (`const f = () =>` and its next line).
 */
export function spanOf(body: string): string {
  const code = codeOnly(body);
  const arrow = code.indexOf("=>");
  const sig = code.match(/\)\s*(:\s*[^{=;]+)?\{/);
  let start = -1;
  if (arrow >= 0 && (!sig || arrow < sig.index!)) {
    const after = code.slice(arrow + 2).match(/^\s*/)![0].length + arrow + 2;
    if (code[after] !== "{") {
      // Expression body: up to the first ; or , at depth 0.
      let depth = 0;
      for (let i = after; i < code.length; i++) {
        const ch = code[i];
        if ("([{".includes(ch)) depth++;
        else if (")]}".includes(ch)) {
          if (--depth < 0) return body.slice(0, i);
        } else if ((ch === ";" || ch === ",") && depth === 0) {
          return body.slice(0, i + 1);
        }
      }
      return body;
    }
    start = after;
  } else if (sig) start = sig.index! + sig[0].length - 1;
  if (start < 0) return body;
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    if (code[i] === "{") depth++;
    else if (code[i] === "}" && --depth === 0) return body.slice(0, i + 1);
  }
  return body;
}

interface NLine {
  text: string;
  line: number;
}

/** Meaningful lines of a file: no blank, comment or lone-bracket lines. */
export function meaningful(text: string): NLine[] {
  const out: NLine[] = [];
  let inBlock = false;
  text.split("\n").forEach((raw, i) => {
    let t = raw.trim();
    if (inBlock) {
      if (t.includes("*/")) {
        inBlock = false;
        t = t.slice(t.indexOf("*/") + 2).trim();
      } else return;
    }
    if (t.startsWith("/*") && !t.includes("*/")) {
      inBlock = true;
      return;
    }
    if (
      !t || t.startsWith("//") || t.startsWith("*") || /^\/\*.*\*\/$/.test(t)
    ) return;
    if (/^[\]}{)(;,]+$/.test(t)) return;
    out.push({ text: t.replace(/\s+/g, " "), line: i + 1 });
  });
  return out;
}

const WINDOW = 15;

interface Clone {
  a: string;
  aFrom: number;
  aTo: number;
  b: string;
  bFrom: number;
  bTo: number;
  size: number;
}

/** Runs of WINDOW or more identical meaningful lines in two places. */
export function clonesOf(files: Map<string, string>): Clone[] {
  const seqs = new Map<string, NLine[]>();
  for (const [p, t] of files) seqs.set(p, meaningful(t));
  const groups = new Map<string, { p: string; i: number }[]>();
  for (const [p, seq] of seqs) {
    for (let i = 0; i + WINDOW <= seq.length; i++) {
      const w = seq.slice(i, i + WINDOW);
      if (w.filter((x) => x.text.length > 12).length < 8) continue;
      const k = w.map((x) => x.text).join("\n");
      let g = groups.get(k);
      if (!g) groups.set(k, g = []);
      g.push({ p, i });
    }
  }
  const diag = new Map<string, number[]>();
  for (const g of groups.values()) {
    if (g.length < 2 || g.length > 12) continue;
    for (let x = 0; x < g.length; x++) {
      for (let y = x + 1; y < g.length; y++) {
        const [a, b] = [g[x], g[y]].sort((m, n) =>
          m.p.localeCompare(n.p) || m.i - n.i
        );
        if (a.p === b.p && b.i - a.i < WINDOW) continue;
        const k = `${a.p}\u0000${b.p}\u0000${b.i - a.i}`;
        let s = diag.get(k);
        if (!s) diag.set(k, s = []);
        s.push(a.i);
      }
    }
  }
  const out: Clone[] = [];
  for (const [k, starts] of diag) {
    const [a, b, d] = k.split("\u0000");
    const off = Number(d);
    starts.sort((x, y) => x - y);
    let s = starts[0];
    let prev = s;
    const flush = () => {
      const sa = seqs.get(a)!;
      const sb = seqs.get(b)!;
      const n = prev - s + WINDOW;
      out.push({
        a,
        aFrom: sa[s].line,
        aTo: sa[prev + WINDOW - 1].line,
        b,
        bFrom: sb[s + off].line,
        bTo: sb[prev + off + WINDOW - 1].line,
        size: n,
      });
    };
    for (const i of starts.slice(1)) {
      if (i === prev + 1) {
        prev = i;
        continue;
      }
      flush();
      s = prev = i;
    }
    flush();
  }
  return out.sort((x, y) =>
    y.size - x.size || x.a.localeCompare(y.a) || x.aFrom - y.aFrom ||
    x.b.localeCompare(y.b) || x.bFrom - y.bFrom
  );
}

function duplicates(c: Ctx) {
  const { map } = c;
  const files = new Map<string, string>();
  for (const f of map.files.values()) {
    if (!(CODE.test(f.path) || f.path.endsWith(".css"))) continue;
    if (["doc", "floorp", "test"].includes(f.kind)) continue;
    files.set(f.path, f.text);
  }
  const clones = clonesOf(files);
  // One finding per region of the first file, with every partner.
  const regions = new Map<string, Clone[]>();
  for (const cl of clones) {
    const k = `${cl.a}:${cl.aFrom}`;
    let s = regions.get(k);
    if (!s) regions.set(k, s = []);
    s.push(cl);
  }
  let qaOnly = 0;
  const claimed = new Set<string>();
  for (const cls of regions.values()) {
    const first = cls[0];
    const key = `${first.b}:${first.bFrom}`;
    if (claimed.has(`${first.a}:${first.aFrom}`)) continue;
    for (const cl of cls) claimed.add(`${cl.b}:${cl.bFrom}`);
    const allQa = cls.every((cl) =>
      map.files.get(cl.a)?.kind === "qa" && map.files.get(cl.b)?.kind === "qa"
    );
    if (allQa) {
      qaOnly++;
      continue;
    }
    void key;
    const max = Math.max(...cls.map((x) => x.size));
    add(
      c,
      "duplicates",
      max >= 30 ? "B" : "C",
      `${max} meaningful lines repeated: ${
        short(first.a)
      }:${first.aFrom} and ${cls.length} other place(s)`,
      "Identical code in two places drifts apart at the next fix; a shared helper or module keeps one copy.",
      [
        {
          path: first.a,
          line: first.aFrom,
          text: `lines ${first.aFrom}-${first.aTo}`,
        },
        ...cls.map((cl) => ({
          path: cl.b,
          line: cl.bFrom,
          text: `lines ${cl.bFrom}-${cl.bTo}`,
        })),
      ],
    );
  }
  c.tables.set("duplicates", [
    `Clone regions between QA scripts only (see qa-boilerplate): ${qaOnly}.`,
  ]);
}

function qaBoilerplate(c: Ctx) {
  const { map } = c;
  const qa = [...map.files.values()].filter((f) =>
    f.kind === "qa" && /\/qa-[\w-]+\.ts$/.test(f.path)
  );
  const byName = new Map<string, { p: string; line: number; body: string }[]>();
  for (const f of qa) {
    for (const fn of f.fns.values()) {
      if (fn.exported && /^check/.test(fn.name)) continue;
      let s = byName.get(fn.name);
      if (!s) byName.set(fn.name, s = []);
      s.push({
        p: f.path,
        line: fn.line,
        body: meaningful(fn.body).map((x) => x.text).join("\n"),
      });
    }
  }
  for (const [name, defs] of sorted(byName)) {
    if (defs.length < 3) continue;
    const bodies = new Map<string, number>();
    for (const d of defs) bodies.set(d.body, (bodies.get(d.body) ?? 0) + 1);
    const same = Math.max(...bodies.values());
    const lines = Math.max(...defs.map((d) => d.body.split("\n").length));
    add(
      c,
      "qa-boilerplate",
      same >= 3 ? "B" : "C",
      `\`${name}\` is defined in ${defs.length} QA scripts (${same} identical)`,
      same >= 3
        ? `${same} copies are identical (up to ${lines} meaningful lines): one helper in qa-core.ts (or qa-chrome.ts) would serve them all.`
        : `Same name, different bodies (up to ${lines} meaningful lines): local helpers; worth a shared one only if they do the same job.`,
      defs.map((d) => ({ path: d.p, line: d.line })),
    );
  }
  const counts = new Map<string, Set<string>>();
  for (const f of qa) {
    for (const l of new Set(meaningful(f.text).map((x) => x.text))) {
      if (
        l.length < 30 || /^(import|export|\} from|const \w+ = await)/.test(l)
      ) continue;
      let s = counts.get(l);
      if (!s) counts.set(l, s = new Set());
      s.add(f.path);
    }
  }
  const common = sorted(counts).filter(([, s]) => s.size >= 5).sort((a, b) =>
    b[1].size - a[1].size || a[0].localeCompare(b[0])
  );
  c.tables.set("qa-boilerplate", [
    `## Lines found in 5 or more of the ${qa.length} qa-*.ts scripts`,
    "",
    "| Scripts | Line |",
    "| --- | --- |",
    ...common.slice(0, 30).map(([l, s]) =>
      `| ${s.size} | \`${
        clip(l, 120).replaceAll("|", "\\|").replaceAll("`", "'")
      }\` |`
    ),
  ]);
}

// ---------------------------------------------------------------------------
// Performance hints
// ---------------------------------------------------------------------------

function listeners(c: Ctx) {
  const { map } = c;
  const PAIRS: [string, RegExp, RegExp][] = [
    [
      "Services.obs observer",
      /Services\.obs\.addObserver\(/g,
      /Services\.obs\.removeObserver\(/g,
    ],
    [
      "pref observer",
      /prefs\.addObserver\(|Preferences\.observe\(|addPrefObserver|prefs\.addObserverForAllPrefs/g,
      /prefs\.removeObserver\(|Preferences\.ignore\(|removePrefObserver|removeObserverForAllPrefs/g,
    ],
    [
      "progress listener",
      /add(Tabs)?ProgressListener\(/g,
      /remove(Tabs)?ProgressListener\(/g,
    ],
    [
      "DOM observer",
      /new (Mutation|Resize|Intersection)Observer\(/g,
      /\.disconnect\(\)/g,
    ],
    [
      "custom element/session listener",
      /\.addListener\(/g,
      /\.removeListener\(/g,
    ],
  ];
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const code = codeOnly(f.text);
    const raw = f.text;
    const lines = raw.split("\n");
    const global = f.path.endsWith(".sys.mjs") &&
      !/(Child|Parent)\.sys\.mjs$/.test(f.path);
    // addEventListener by event name.
    const adds = [...raw.matchAll(/addEventListener\(\s*["'`]([\w:-]+)["'`]/g)]
      .filter((m) => {
        const tail = raw.slice(m.index!, m.index! + 400).split(/\)\s*;/)[0];
        return !/once\s*:\s*true|signal\s*[:,}]/.test(tail);
      });
    const removed = new Set(
      [...raw.matchAll(/removeEventListener\(\s*["'`]([\w:-]+)["'`]/g)].map((
        m,
      ) => m[1]),
    );
    const missing = adds.filter((m) => !removed.has(m[1]));
    if (missing.length) {
      add(
        c,
        "listeners",
        "C",
        `${short(f.path)}: ${missing.length} event listener(s) never removed`,
        global
          ? "A process-wide module: listeners on elements it builds die with them; a listener on a long-lived target (a window kept open, Services) stays for the session."
          : "Removed with the window or page when the element dies; matters only for listeners on long-lived targets (Services, other windows, gBrowser across tab moves).",
        missing.map((m) => ({
          path: f.path,
          line: lineAt(raw, m.index!),
          text: lines[lineAt(raw, m.index!) - 1].trim(),
        })),
      );
    }
    for (const [what, addRe, remRe] of PAIRS) {
      const a = [...code.matchAll(addRe)];
      const r = (code.match(remRe) ?? []).length;
      if (a.length > r) {
        add(
          c,
          "listeners",
          !global &&
            (what === "Services.obs observer" || what === "pref observer")
            ? "B"
            : "C",
          `${short(f.path)}: ${a.length} ${what}(s) added, ${r} removed`,
          what === "DOM observer"
            ? "An observer never disconnected keeps running on every matching DOM change of its target."
            : global
            ? "A process-wide module observing for the whole session: fine when added once, a leak when added per window or per call."
            : "Services and prefs outlive windows and pages: an observer added per window and never removed keeps the closed window alive.",
          a.map((m) => ({
            path: f.path,
            line: lineAt(code, m.index!),
            text: lines[lineAt(code, m.index!) - 1].trim(),
          })),
        );
      }
    }
  }
}

function timers(c: Ctx) {
  const { map } = c;
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const code = codeOnly(f.text);
    const lines = f.text.split("\n");
    const intervals = [...code.matchAll(/\bsetInterval\(/g)];
    const clears = (code.match(/\bclearInterval\(/g) ?? []).length;
    for (const m of intervals) {
      const ln = lineAt(code, m.index!);
      const call = lines.slice(ln - 1, ln + 12).join("\n");
      const period = call.match(/,\s*([\d_]+)\s*\)/)?.[1]?.replaceAll("_", "");
      const fast = period && Number(period) < 1000;
      add(
        c,
        "timers",
        clears ? (fast ? "B" : "C") : "B",
        `${short(f.path)}:${ln}: setInterval${
          period ? ` every ${period} ms` : ""
        }${clears ? "" : ", never cleared"}`,
        clears
          ? "Cleared somewhere in the file; check it stops when nothing needs it (hidden window, closed panel)."
          : "Wakes the process up for the life of its window or of the session; an event or a pref observer is usually enough.",
        [{ path: f.path, line: ln, text: lines[ln - 1].trim() }],
      );
    }
    for (const fn of f.fns.values()) {
      const body = codeOnly(fn.body.split("\n").slice(1).join("\n"));
      const re = new RegExp(
        `\\b(setTimeout|requestAnimationFrame|requestIdleCallback)\\(\\s*(this\\.)?${
          escapeRe(fn.name)
        }\\b|\\b(setTimeout|requestAnimationFrame)\\(\\s*\\(\\)\\s*=>\\s*(this\\.)?${
          escapeRe(fn.name)
        }\\(`,
      );
      const m = body.match(re);
      if (!m) continue;
      add(
        c,
        "timers",
        "C",
        `${short(f.path)}#${fn.name} re-arms itself (${m[1] ?? m[3]})`,
        "A self-scheduling loop: make sure it has a stop condition and stops when the window is hidden.",
        [{ path: f.path, line: fn.line }],
      );
    }
  }
}

function startup(c: Ctx) {
  const { map } = c;
  const rows: string[] = [
    "## Features: work in init() when a window opens (in mod.ts glob order)",
    "",
    "| Feature | init lines | listeners | observers | pref reads | timers | module loads |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];
  const feats = [...map.files.values()].filter((f) =>
    /\/hune-[\w-]+\/index\.ts$/.test(f.path)
  ).sort((a, b) => a.path.localeCompare(b.path));
  const scores: { f: FileNode; score: number; line: number }[] = [];
  for (const f of feats) {
    const init = f.fns.get("init");
    if (!init) {
      rows.push(`| ${ev(map, { path: f.path })} | no init() found | | | | | |`);
      continue;
    }
    // init plus the functions of the same file it calls (one level).
    let body = init.body;
    for (const call of init.calls) {
      const [p, n] = call.split("#");
      if (p === f.path && n !== "init") {
        body += "\n" + (f.fns.get(n)?.body ?? "");
      }
    }
    const code = codeOnly(body);
    const count = (re: RegExp) => (code.match(re) ?? []).length;
    const l = count(/addEventListener\(/g);
    const o = count(
      /addObserver\(|new (Mutation|Resize|Intersection)Observer\(|ProgressListener\(/g,
    );
    const p = count(/get\w*Pref\(/g);
    const t = count(/\b(setTimeout|setInterval|requestIdleCallback)\(/g);
    const m = count(/importESModule\(/g);
    scores.push({ f, score: l + 3 * o + p + 2 * t + 2 * m, line: init.line });
    rows.push(
      `| ${ev(map, { path: f.path, line: init.line })} | ${
        body.split("\n").length
      } | ${l} | ${o} | ${p} | ${t} | ${m} |`,
    );
  }
  const manifest = map.files.get("gecko/hune/chrome/hune.manifest")?.text ?? "";
  const cats = [...manifest.matchAll(/^category\s+(\S+)\s+(\S+)\s+(\S+)/gm)];
  rows.push(
    "",
    "## Modules started by hune.manifest categories",
    "",
    "| Category | Module | Entry |",
    "| --- | --- | --- |",
  );
  for (const m of cats) {
    const p = `gecko/hune/chrome/modules/${m[2].split("/").pop()}`;
    rows.push(`| ${m[1]} | ${ev(map, { path: p })} | \`${m[3]}\` |`);
  }
  const early: string[] = [];
  for (const f of map.files.values()) {
    if (f.kind !== "floorp" || !/Startup|Glue/.test(f.path)) continue;
    for (const m of f.text.matchAll(/resource:\/\/hune-modules\/([\w.]+)/g)) {
      early.push(
        `${ev(map, { path: `gecko/hune/chrome/modules/${m[1]}` })} (from ${
          ev(map, { path: f.path })
        })`,
      );
    }
  }
  if (early.length) {
    rows.push(
      "",
      "## Loaded by Floorp's startup before the first window",
      "",
      ...sorted(new Set(early)).map((x) => `- ${x}`),
    );
  }
  c.tables.set("startup", rows);
  for (const s of scores.sort((a, b) => b.score - a.score).slice(0, 3)) {
    if (s.score < 12) continue;
    add(
      c,
      "startup",
      "C",
      `${short(s.f.path)}: the heaviest init() (score ${s.score})`,
      "Runs in every new window before it is used. Listeners and observers for things not visible yet (panels, menus, pages) can be added on first use.",
      [{ path: s.f.path, line: s.line }],
    );
  }
  for (const m of cats) {
    if (m[1] !== "browser-window-delayed-startup") continue;
    const p = `gecko/hune/chrome/modules/${m[2].split("/").pop()}`;
    add(
      c,
      "startup",
      "C",
      `${m[3]} runs for every window (browser-window-delayed-startup)`,
      "Once per window after its first paint; work that is the same for all windows can move to browser-idle-startup (once per session).",
      [{ path: p }, {
        path: "gecko/hune/chrome/hune.manifest",
        line: lineOfText(manifest, m[3]),
      }],
    );
  }
}

function syncIo(c: Ctx) {
  const { map } = c;
  const RE =
    /\b\w+Sync\(|readUTF8File|NetUtil\.readInputStream|nsIFileInputStream|nsIConverterInputStream|\.open\([^)]*,\s*false\s*\)|\.(exists|isDirectory|isFile)\(\)|directoryEntries|\.fileSize\b|\.lastModifiedTime\b/g;
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const code = codeOnly(f.text);
    const lines = f.text.split("\n");
    const hits = [...code.matchAll(RE)].filter((m) =>
      !/^(querySelector|matches)/.test(m[0])
    );
    if (!hits.length) continue;
    add(
      c,
      "sync-io",
      "B",
      `${short(f.path)}: ${hits.length} synchronous IO call(s)`,
      "Blocks the thread it runs on (the parent's main thread for modules and features): IOUtils and PathUtils have async equivalents.",
      hits.map((m) => ({
        path: f.path,
        line: lineAt(code, m.index!),
        text: lines[lineAt(code, m.index!) - 1].trim(),
      })),
    );
  }
}

/** Selectors of a style sheet with their line, comments removed. */
export function cssSelectors(css: string): { sel: string; line: number }[] {
  const t = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const out: { sel: string; line: number }[] = [];
  for (const m of t.matchAll(/(^|[{};])([^{};]*)\{/g)) {
    const sel = m[2].trim();
    if (!sel || sel.startsWith("@") || /^(from|to|[\d.]+%)$/.test(sel)) {
      continue;
    }
    const start = m.index! + m[1].length +
      (m[2].length - m[2].trimStart().length);
    out.push({ sel, line: lineAt(t, start) });
  }
  return out;
}

function cssPerf(c: Ctx) {
  const { map } = c;
  const rows = [
    "| Style sheet | Lines | Rules | :has() | universal | long chains | backdrop-filter | !important |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const css = [...map.files.values()].filter((f) => f.kind === "css").sort((
    a,
    b,
  ) => b.lines - a.lines);
  for (const f of css) {
    const sels = cssSelectors(f.text);
    const has = sels.filter((s) => s.sel.includes(":has("));
    const uni = sels.filter((s) =>
      /(^|[\s>+~,(])\*(?![=\w])/.test(s.sel.replace(/\[[^\]]*\]/g, ""))
    );
    const chains = sels.filter((s) =>
      s.sel.split(",").some((part) =>
        part.trim().split(/\s+(?:[>+~]\s+)?/).filter((x) =>
          x && !/^[>+~]$/.test(x)
        ).length >= 6
      )
    );
    const blur = (f.text.match(/backdrop-filter\s*:/g) ?? []).length;
    const imp = (f.text.match(/!important/g) ?? []).length;
    rows.push(
      `| ${
        ev(map, { path: f.path })
      } | ${f.lines} | ${sels.length} | ${has.length} | ${uni.length} | ${chains.length} | ${blur} | ${imp} |`,
    );
    const chrome = /\/chrome\/theme\//.test(f.path) &&
      !/(cookies|reader|pages)\.css$/.test(f.path);
    if (has.length >= (chrome ? 5 : 15)) {
      add(
        c,
        "css-perf",
        chrome ? "B" : "C",
        `${short(f.path)}: ${has.length} :has() selectors`,
        chrome
          ? "In browser.xhtml, :has() is re-checked when the window's DOM changes (tabs open, close, load): an attribute set by the feature that knows the state is cheaper."
          : "In a page, :has() costs only while the page is open.",
        has.slice(0, 20).map((s) => ({
          path: f.path,
          line: s.line,
          text: s.sel,
        })),
      );
    }
    if (chrome && uni.length) {
      add(
        c,
        "css-perf",
        "C",
        `${short(f.path)}: ${uni.length} universal selector(s)`,
        "`*` in the window's style sheet matches every element of the chrome.",
        uni.slice(0, 12).map((s) => ({
          path: f.path,
          line: s.line,
          text: s.sel,
        })),
      );
    }
    if (chrome && blur >= 3) {
      const lines = f.text.split("\n");
      add(
        c,
        "css-perf",
        "C",
        `${short(f.path)}: ${blur} backdrop-filter declarations`,
        "Each blurred surface is an extra GPU pass while it shows (docs/light.md: transparency effects).",
        lines.map((l, i) => ({ l, i })).filter((x) =>
          /backdrop-filter\s*:/.test(x.l)
        ).slice(0, 12).map((x) => ({
          path: f.path,
          line: x.i + 1,
          text: x.l.trim(),
        })),
      );
    }
  }
  c.tables.set("css-perf", rows);
}

function layoutReads(c: Ctx) {
  const { map } = c;
  const RE =
    /getComputedStyle\(|getBoundingClientRect\(|\.(offset|client|scroll)(Width|Height|Top|Left)\b/;
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const lines = f.text.split("\n");
    const hits: Evidence[] = [];
    lines.forEach((l, i) => {
      if (!RE.test(l) || /^\s*(\/\/|\*)/.test(l)) return;
      if (inLoop(lines, i)) {
        hits.push({ path: f.path, line: i + 1, text: l.trim() });
      }
    });
    if (!hits.length) continue;
    add(
      c,
      "layout-reads",
      hits.length >= 4 ? "B" : "C",
      `${short(f.path)}: ${hits.length} layout read(s) inside a loop`,
      "Read every size first, then write: a read after a style write forces a synchronous layout on each turn of the loop.",
      hits,
    );
  }
}

function consoleLogs(c: Ctx) {
  const { map } = c;
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const code = codeOnly(f.text);
    const lines = f.text.split("\n");
    const hits = [...code.matchAll(/\bconsole\.(log|debug)\(/g)];
    if (!hits.length) continue;
    add(
      c,
      "console",
      "C",
      `${short(f.path)}: ${hits.length} console.${hits[0][1]}`,
      "Left-over logging writes to the browser console of every user; keep console.error/warn for real failures.",
      hits.map((m) => ({
        path: f.path,
        line: lineAt(code, m.index!),
        text: lines[lineAt(code, m.index!) - 1].trim(),
      })),
    );
  }
}

function lazy(c: Ctx) {
  const { map } = c;
  for (const f of map.files.values()) {
    if (!isRuntime(f)) continue;
    const lines = f.text.split("\n");
    const hits: Evidence[] = [];
    lines.forEach((l, i) => {
      if (!/ChromeUtils\.importESModule\(/.test(l)) return;
      // Top level: the statement starts at column 0.
      let k = i;
      while (k > 0 && indentOf(lines[k]) > 0 && !/^\S/.test(lines[k])) k--;
      const head = lines[k];
      if (
        indentOf(l) === 0 ||
        (k !== i && /^(const|let|var|export const)\b/.test(head) && i - k <= 2)
      ) {
        const m = (lines[i + 1] ?? "").match(
          /["'](resource|chrome):\/\/[^"']+/,
        );
        hits.push({
          path: f.path,
          line: i + 1,
          text: (l.match(/["'][^"']+["']/)?.[0] ?? m?.[0] ?? l).trim(),
        });
      }
    });
    if (!hits.length) continue;
    add(
      c,
      "lazy",
      "C",
      `${short(f.path)}: ${hits.length} module(s) loaded with the file`,
      "ChromeUtils.defineESModuleGetters(lazy, {...}) loads each on first use instead.",
      hits,
    );
  }
}

// ---------------------------------------------------------------------------
// Tests and docs
// ---------------------------------------------------------------------------

function coverage(c: Ctx) {
  const { map } = c;
  const testsOf = (p: string) => {
    const users = [...(c.back.get(p)?.keys() ?? [])].filter((u) =>
      ["test", "qa"].includes(map.files.get(u)?.kind ?? "")
    );
    const qa = [...map.qa.values()].filter((q) => q.exercises.has(p));
    return users.length + qa.length;
  };
  const byArea = new Map<string, FileNode[]>();
  for (const f of map.files.values()) {
    if (
      !["module", "feature", "page", "css"].includes(f.kind) ||
      /\/test\//.test(f.path)
    ) continue;
    if (/\.(svg|png|json|ftl)$/.test(f.path)) continue;
    if (testsOf(f.path) || c.builtLoaded.has(f.path)) continue;
    let s = byArea.get(f.area);
    if (!s) byArea.set(f.area, s = []);
    s.push(f);
  }
  for (const [area, fs] of sorted(byArea)) {
    const big = fs.filter((f) => f.lines >= 300 && f.kind !== "css");
    add(
      c,
      "coverage",
      big.length ? "B" : "C",
      `${area}: ${fs.length} runtime file(s) no test or QA check reaches`,
      big.length
        ? `Of which ${big.length} of 300+ lines: ${
          big.map((f) => short(f.path)).join(", ")
        }.`
        : "Small files; a QA check naming their ids or a host test importing them would cover them.",
      fs.sort((a, b) => b.lines - a.lines).map((f) => ({
        path: f.path,
        text: `${f.lines} lines`,
      })),
    );
  }
  // Tests check.ts never runs (directly or through an importing test).
  const run = new Set<string>([...map.testSteps.keys()]);
  const queue = [...run];
  while (queue.length) {
    const t = queue.pop()!;
    for (const [to, ls] of map.edges.get(t) ?? []) {
      if (
        map.files.get(to)?.kind === "test" && ls.has("imports") && !run.has(to)
      ) {
        run.add(to);
        queue.push(to);
      }
    }
  }
  // Globs in workflows (`node --test .github/review/*.test.mjs`).
  const globs = [...map.files.values()].filter((f) => f.kind === "workflow")
    .flatMap((f) =>
      f.text.split("\n").filter((l) => /node --test|deno test/.test(l))
    )
    .flatMap((l) => [...l.matchAll(/[\w./-]*\*[\w./*-]*/g)].map((m) => m[0]))
    .filter((g) => g.includes("/"))
    .map((g) =>
      new RegExp(
        `(^|/)${
          g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")
        }$`,
      )
    );
  const notRun = [...map.files.values()].filter((f) =>
    f.kind === "test" && !run.has(f.path) &&
    !c.input.tasks.includes(f.path.replace(/^gecko\//, "")) &&
    !globs.some((g) => g.test(f.path))
  );
  if (notRun.length) {
    add(
      c,
      "coverage",
      "A",
      `${notRun.length} test file(s) check.ts never runs`,
      "Not in a check.ts step, not imported by one, not named by a deno task: they pass or fail unseen.",
      notRun.map((f) => ({ path: f.path })),
    );
  }
  const empty = [...map.files.values()].filter((f) =>
    f.kind === "test" &&
    ![...(map.edges.get(f.path)?.keys() ?? [])].some((d) =>
      map.files.has(d) && map.files.get(d)!.kind !== "doc"
    )
  );
  if (empty.length) {
    add(
      c,
      "coverage",
      "C",
      `${empty.length} test file(s) reach no file of the map`,
      "They test something through a built path or a running browser; the map cannot say what.",
      empty.map((f) => ({ path: f.path })),
    );
  }
  const blind = [...map.qa.values()].filter((q) => !q.exercises.size).map((q) =>
    q.name
  ).sort();
  if (blind.length) {
    add(
      c,
      "coverage",
      "C",
      `${blind.length} QA check(s) exercise no file the map knows`,
      `They drive Firefox's own elements or build their selectors at run time: ${
        blind.join(", ")
      }.`,
      [{ path: "gecko/hune/qa.ts" }],
    );
  }
}

function docsDrift(c: Ctx) {
  const { map, input } = c;
  const knownPrefs = new Set(map.prefs.keys());
  const named = (n: string) =>
    [...map.files.values()].some((f) =>
      f.kind !== "doc" && f.text.includes(n)
    ) ||
    [...input.corpus.values()].some((t) => t.includes(n));
  for (const [doc, text] of sorted(input.docs)) {
    const dir = posixPath.dirname(doc);
    const missing: Evidence[] = [];
    const prefs: Evidence[] = [];
    const lines = text.split("\n");
    let fence = false;
    lines.forEach((l, i) => {
      if (/^\s*```/.test(l)) {
        fence = !fence;
        return;
      }
      if (fence) return;
      const cands = [
        ...[...l.matchAll(/`([^`\s]+)`/g)].map((m) => m[1]),
        ...[...l.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]),
      ];
      for (const raw of cands) {
        const p = raw.replace(/[),.:;]+$/, "").replace(/:\d+(-\d+)?$/, "");
        if (/^hune\.[a-z][\w-]*(\.[\w-]+)+$/i.test(p)) {
          if (!knownPrefs.has(p) && !named(p)) {
            prefs.push({ path: doc, line: i + 1, text: p });
          }
          continue;
        }
        if (/:\/\/|^[a-z]+:|[*<>{}$%~|\\]|^-|^\.\.\.|\s/.test(p)) continue;
        if (!/\//.test(p) || !/\.[a-z]{1,5}$|\/$/.test(p)) continue;
        const rel = p.replace(/^\.\//, "").replace(/^\/+/, "");
        const tries = [
          posixPath.normalize(posixPath.join(dir, rel)),
          rel,
          `gecko/${rel}`,
          `gecko/hune/${rel}`,
          `gecko/hune/chrome/${rel}`,
          `gecko/browser-features/chrome/common/${rel}`,
        ].map((x) => x.replace(/\/$/, ""));
        if (tries.some((x) => input.exists(x))) continue;
        if (!REPO_TOPS.has(rel.split("/")[0])) continue;
        missing.push({ path: doc, line: i + 1, text: p });
      }
    });
    if (missing.length) {
      add(
        c,
        "docs-drift",
        "B",
        `${short(doc)}: ${missing.length} path(s) that do not exist`,
        "Renamed or removed files still named by the doc (a history section may name them on purpose).",
        missing,
      );
    }
    if (prefs.length) {
      add(
        c,
        "docs-drift",
        "C",
        `${
          short(doc)
        }: ${prefs.length} hune.* pref(s) no code or prefs file names`,
        "Removed or renamed prefs still documented.",
        prefs,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

const findingNote = (f: Finding) => `health-${f.id}`;
const analysisNote = (k: string) => `health-${k}`;

function evidenceList(map: CodeMap, f: Finding, max = 40): string[] {
  const out = f.evidence.slice(0, max).map((e) => `- ${ev(map, e)}`);
  if (f.evidence.length > max) {
    out.push(`- and ${f.evidence.length - max} more`);
  }
  return out;
}

/** The health notes, by path relative to the vault. */
export function renderHealth(map: CodeMap, h: Health): Map<string, string> {
  const notes = new Map<string, string>();
  const by = new Map<string, Finding[]>();
  for (const f of h.findings) {
    let s = by.get(f.analysis);
    if (!s) by.set(f.analysis, s = []);
    s.push(f);
  }
  const count = (fs: Finding[], s: Severity) =>
    fs.filter((f) => f.severity === s).length;
  for (const a of h.analyses) {
    const fs = by.get(a.key) ?? [];
    const out = [
      "---",
      `analysis: ${a.key}`,
      "kind: health",
      "tags: [kind/health]",
      "---",
      "",
      `# ${a.title}`,
      "",
      `Back to [[00-health]]. ${fs.length} finding(s): A ${count(fs, "A")}, B ${
        count(fs, "B")
      }, C ${count(fs, "C")}.`,
      "",
      `**What it looks for.** ${a.what}`,
      "",
      `**What it cannot see.** ${a.blind}`,
      "",
    ];
    for (const t of h.tables.get(a.key) ?? []) out.push(t);
    if (h.tables.has(a.key)) out.push("");
    for (const f of fs) {
      out.push(
        `## ${f.id} (${f.severity}) ${f.title}`,
        "",
        f.detail,
        "",
        ...evidenceList(map, f),
        "",
      );
    }
    notes.set(`health/${analysisNote(a.key)}.md`, out.join("\n"));
  }
  for (const f of h.findings) {
    if (f.severity === "C") continue;
    notes.set(
      `health/findings/${findingNote(f)}.md`,
      [
        "---",
        `finding: ${f.id}`,
        `severity: ${f.severity}`,
        `analysis: ${f.analysis}`,
        "kind: health-finding",
        `tags: [kind/health, severity/${f.severity}]`,
        "---",
        "",
        `# ${f.id} (${f.severity}) ${f.title}`,
        "",
        `In [[${analysisNote(f.analysis)}]].`,
        "",
        f.detail,
        "",
        "## Evidence",
        "",
        ...evidenceList(map, f, 200),
        "",
      ].join("\n"),
    );
  }
  const idx = [
    "# Hune code health",
    "",
    "Generated by `deno task map:health` (gecko/hune/codemap-health.ts). Do not",
    "edit: rerun. Severity: **A** fix now, **B** worth doing, **C** nice to",
    "have. A finding is a lead to read, not a verdict: each analysis note says",
    "what it cannot see. Back to [[00-index]].",
    "",
    `${h.findings.length} findings: A ${count(h.findings, "A")}, B ${
      count(h.findings, "B")
    }, C ${count(h.findings, "C")}.`,
    "",
    "| Analysis | Findings | A | B | C |",
    "| --- | --- | --- | --- | --- |",
    ...h.analyses.map((a) => {
      const fs = by.get(a.key) ?? [];
      return `| [[${analysisNote(a.key)}\\|${a.title}]] | ${fs.length} | ${
        count(fs, "A")
      } | ${count(fs, "B")} | ${count(fs, "C")} |`;
    }),
    "",
    "## A: fix now",
    "",
    ...h.findings.filter((f) => f.severity === "A").map((f) =>
      `- [[${findingNote(f)}|${f.id}]] ${f.title}`
    ),
    "",
    "## B: worth doing",
    "",
    ...h.findings.filter((f) => f.severity === "B").map((f) =>
      `- [[${findingNote(f)}|${f.id}]] ${f.title}`
    ),
    "",
  ];
  notes.set("health/00-health.md", idx.join("\n"));
  return notes;
}

// ---------------------------------------------------------------------------
// Reading the tree
// ---------------------------------------------------------------------------

const CORPUS_EXT =
  /\.(m?ts|tsx|m?js|cjs|jsx|css|scss|html|xhtml|json|mn|build|manifest|ftl|inc)$/;
const SKIP_DIRS = new Set([
  "node_modules",
  "_dist",
  ".git",
  "dist",
  "obj-artifact",
]);

/** Floorp's text files outside the map (gecko/ minus Hune's layer). */
export async function floorpCorpus(
  root: string,
  map: CodeMap,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const walk = async (dir: string) => {
    let entries: Deno.DirEntry[] = [];
    try {
      for await (const e of Deno.readDir(dir)) entries.push(e);
    } catch {
      return;
    }
    entries = entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const p = path.join(dir, e.name);
      const rel = path.relative(root, p).replaceAll("\\", "/");
      if (e.isDirectory) {
        if (
          SKIP_DIRS.has(e.name) || rel === "gecko/hune" || rel === "gecko/docs"
        ) continue;
        if (/browser-features\/chrome\/common\/hune-/.test(rel)) continue;
        await walk(p);
      } else if (e.isFile && CORPUS_EXT.test(e.name) && !map.files.has(rel)) {
        if (/\.lock$|lock\.json$/.test(e.name)) continue;
        const st = await Deno.stat(p);
        if (st.size > 1_000_000) continue;
        out.set(rel, await Deno.readTextFile(p));
      }
    }
  };
  await walk(path.join(root, "gecko"));
  return out;
}

/** Docs read for drift: gecko/docs, gecko/*.md (journals left out), root docs. */
export async function docsOf(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const read = async (rel: string) => {
    try {
      out.set(rel, await Deno.readTextFile(path.join(root, rel)));
    } catch { /* absent */ }
  };
  for (const dir of ["gecko/docs", "gecko", "docs", "."]) {
    try {
      const names: string[] = [];
      for await (const e of Deno.readDir(path.join(root, dir))) {
        if (e.isFile && e.name.endsWith(".md")) names.push(e.name);
      }
      for (const n of names.sort()) {
        if (/^(JOURNAL|PROGRESS|CHANGELOG)\.md$/.test(n)) continue;
        await read(dir === "." ? n : `${dir}/${n}`);
      }
    } catch { /* absent */ }
  }
  await read("gecko/hune/TOUCHED.md");
  // git-crypt keeps some docs encrypted: binary text is skipped.
  for (const [p, t] of out) {
    if (t.startsWith("\u0000GITCRYPT") || t.includes("\u0000")) out.delete(p);
  }
  return out;
}

/** Hune commits per TOUCHED.md file, upstream imports left out (git log). */
export async function touchedHistory(
  root: string,
  map: CodeMap,
): Promise<Map<string, number> | undefined> {
  const out = new Map<string, number>();
  for (const f of map.files.values()) {
    if (f.kind !== "floorp") continue;
    try {
      const r = await new Deno.Command("git", {
        args: ["log", "--format=%s", "--", f.path],
        cwd: root,
        stdout: "piped",
        stderr: "null",
      }).output();
      if (!r.success) return undefined;
      const subjects = new TextDecoder().decode(r.stdout).split("\n").filter(
        Boolean,
      );
      out.set(
        f.path,
        subjects.filter((s) =>
          !/import Floorp|Floorp \d+\.\d+\.\d+ \(|^Merge /i.test(s)
        ).length,
      );
    } catch {
      return undefined;
    }
  }
  return out;
}

/** Builds the map, runs the analyses and writes vault and health notes. */
export async function writeHealth(
  out: string,
  map: CodeMap,
  h: Health,
): Promise<number> {
  const notes = renderHealth(map, h);
  await Deno.remove(path.join(out, "health"), { recursive: true }).catch(
    () => {},
  );
  await Deno.mkdir(path.join(out, "health", "findings"), { recursive: true });
  for (const [p, t] of notes) await Deno.writeTextFile(path.join(out, p), t);
  return notes.size;
}

export async function healthInputs(
  root: string,
  map: CodeMap,
  git = true,
): Promise<HealthInput> {
  const tasks: string[] = [];
  for (const p of ["gecko/deno.json", "gecko/package.json", "package.json"]) {
    try {
      tasks.push(await Deno.readTextFile(path.join(root, p)));
    } catch { /* absent */ }
  }
  return {
    map,
    corpus: await floorpCorpus(root, map),
    tasks: tasks.join("\n"),
    touchedCommits: git ? await touchedHistory(root, map) : undefined,
    exists: (p: string) => {
      try {
        Deno.statSync(path.join(root, p));
        return true;
      } catch {
        return false;
      }
    },
    docs: await docsOf(root),
  };
}

if (import.meta.main) {
  const started = performance.now();
  const root = path.resolve(
    path.fromFileUrl(new URL("../..", import.meta.url)),
  );
  const i = Deno.args.indexOf("--out");
  const out = path.resolve(
    i >= 0 ? Deno.args[i + 1] : path.join(root, ".mission/map"),
  );
  let issues: Issue[] = [];
  if (!Deno.args.includes("--no-issues")) {
    try {
      const r = await new Deno.Command("gh", {
        args: [
          "issue",
          "list",
          "-R",
          "hune-browser/hune",
          "--state",
          "open",
          "-L",
          "300",
          "--json",
          "number,title,body",
        ],
        stdout: "piped",
        stderr: "null",
      }).output();
      if (r.success) issues = JSON.parse(new TextDecoder().decode(r.stdout));
    } catch { /* no gh */ }
  }
  const map = await buildMap(root, { issues });
  await writeVault(out, map);
  const h = analyse(await healthInputs(root, map));
  const n = await writeHealth(out, map, h);
  const sev = (s: Severity) =>
    h.findings.filter((f) => f.severity === s).length;
  console.log(
    `code health: ${h.findings.length} findings (A ${sev("A")}, B ${
      sev("B")
    }, C ${sev("C")}), ${n} notes -> ${path.join(out, "health")} (${
      ((performance.now() - started) / 1000).toFixed(1)
    } s)`,
  );
}
