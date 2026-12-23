// SPDX-License-Identifier: MPL-2.0
//
// The code map: an Obsidian vault of Markdown notes, one per file of Hune's
// own code, linked with [[wikilinks]] so Obsidian's graph view and
// backlinks show which file loads, imports, styles or tests which other
// (docs/codemap.md). Generated, never committed: by default it goes to
// <repository>/.mission/map, which git ignores.
//
//   deno task map                      (from gecko/)
//   deno run -A hune/codemap.ts [--out <dir>] [--issues <file.json>]
//       [--no-issues]
//
// Scope: gecko/hune/**, the hune-* features, .github/workflows and
// .github/review, gecko/docs/*.md that speak of Hune, and the Floorp files
// listed in gecko/hune/TOUCHED.md as stub notes. Open issues come from
// `gh issue list` when gh is there (or a saved JSON with --issues).
//
// Everything is read with regular expressions, not a parser: imports,
// chrome:// and resource:// URLs (through hune.manifest), paths written in
// strings, CSS selectors against the attributes and ids scripts set, pref
// names against prefs/*.js, the QA checks of qa.ts. Calls are followed when
// the callee is a function of the same file, an imported binding, a
// module object loaded with ChromeUtils, or a global of a script loaded by
// the same page. Computed calls (obj[name]()), callbacks passed as values,
// platform calls (Services.*, DOM) and code inside template strings are not
// followed; each note says how many call sites stayed unresolved.

import * as path from "@std/path";
import * as posixPath from "@std/path/posix";

export type Kind =
  | "module"
  | "feature"
  | "page"
  | "css"
  | "pref"
  | "qa"
  | "workflow"
  | "test"
  | "doc"
  | "script"
  | "data"
  | "floorp";

export interface Fn {
  name: string;
  line: number;
  doc: string;
  body: string;
  exported: boolean;
  calls: Set<string>;
}

export interface FileNode {
  path: string;
  note: string;
  kind: Kind;
  area: string;
  size: number;
  lines: number;
  purpose: string;
  text: string;
  fns: Map<string, Fn>;
  exports: string[];
  external: Set<string>;
  unresolvedCalls: number;
  prefsRead: Set<string>;
  prefsWritten: Set<string>;
  prefsMentioned: Set<string>;
  styled: { ids: string[]; attrs: string[]; classes: string[] };
  unknownSelectors: Set<string>;
}

export interface Pref {
  name: string;
  setIn: { path: string; value: string; reason: string }[];
}

export interface QaCheck {
  name: string;
  fn: string;
  file: string | null;
  exercises: Set<string>;
  prefs: Set<string>;
}

export interface Issue {
  number: number;
  title: string;
  body: string;
}

export interface CodeMap {
  files: Map<string, FileNode>;
  edges: Map<string, Map<string, Set<string>>>;
  prefs: Map<string, Pref>;
  qa: Map<string, QaCheck>;
  testSteps: Map<string, string>;
  issues: Map<string, Set<number>>;
  issueList: Issue[];
  areas: string[];
}

const TEXT_EXT = new Set([
  ".ts",
  ".mts",
  ".tsx",
  ".mjs",
  ".js",
  ".cjs",
  ".css",
  ".html",
  ".json",
  ".yml",
  ".yaml",
  ".md",
  ".ps1",
  ".sh",
  ".py",
  ".iss",
  ".manifest",
  ".ftl",
]);
const CODE_EXT = new Set([".ts", ".mts", ".tsx", ".mjs", ".js", ".cjs"]);
const MAX_SCAN = 1_000_000;

/** Areas in match order: the first rule whose pattern matches a path wins. */
export const AREA_RULES: [string, RegExp][] = [
  ["prefs", /(^|\/)prefs\/|prefcheck|prefmigration|pref_migration/i],
  ["zoom", /zoom/i],
  [
    "update",
    /huneupdate|(^|\/)update[-_.]|qa-update|update-real|theme\/update\.css/i,
  ],
  ["import", /import|migrate-profile|iconfinder|engine.icons|favicons/i],
  [
    "onboarding",
    /welcome|firstrun|onboarding|default.?reminder|default.?browser/i,
  ],
  ["settings", /settings/i],
  ["folders", /folder/i],
  ["compact", /compact|narrow|peek/i],
  ["spaces", /space|hune-media|hunemedia|qa-media/i],
  ["site-panel", /hune-site|hune-privacy|hune-copy|adblock|qa-site/i],
  ["urlbar", /topbar|urlbar|launcher/i],
  ["sidebar", /sidebar|hune-tabs|sleep|tab-menu|hune-split|glance|qa-.*tabs/i],
  ["menus", /hune-menus|appmenu|menus\.css|shortcut|keys|key.names|popups/i],
  ["perf", /bench|perfmon|measure|idle|speed|netlog|perf\.css/i],
  ["i18n", /locale|langpack|fluent|(^|\/)strings\.ts|i18n/i],
  [
    "pages",
    /chrome\/pages\/|hune-pages|pages|newtab|library|history|bookmark|downloads|passwords|extensions|memory/i,
  ],
  [
    "theme",
    /chrome\/theme\/|hune-theme\/|hune-mods|chrome\/mods\/|qa-theme|wallpaper|tint|visual/i,
  ],
  [
    "release-ci",
    /^\.github\/|release|upstream|notes|(^|\/)check\.ts|\/ci\/|qa-shard|qa-presets|qa-weights|codemap/i,
  ],
  [
    "packaging",
    /package\.ts|apply|installer|branding|omni|minify|rename|residue|exe-icons|sizes|policies|actors\.ts|hune\.manifest|packs|icon|version\.json|startupcache|devurls|dev-chrome/i,
  ],
  ["qa", /qa|autotest|smoke|_test|\.test\./i],
];

export const AREA_TITLES: Record<string, string> = {
  prefs: "Prefs",
  zoom: "Zoom",
  update: "Update",
  import: "Import",
  onboarding: "Onboarding",
  settings: "Settings pages",
  folders: "Folders",
  compact: "Compact mode",
  spaces: "Spaces",
  "site-panel": "Site panel and privacy",
  urlbar: "Address bar",
  sidebar: "Sidebar and tabs",
  menus: "Menus and shortcuts",
  perf: "Performance",
  i18n: "Languages",
  pages: "Hune pages",
  theme: "Theme and tokens",
  "release-ci": "Release and CI",
  packaging: "Packaging and branding",
  qa: "QA",
  core: "Core",
  docs: "Docs",
  floorp: "Floorp files Hune touches",
};

const AREA_COLOURS: Record<string, number> = {
  prefs: 0x8a8a8a,
  zoom: 0x2a9d8f,
  update: 0xe76f51,
  import: 0x6a4c93,
  onboarding: 0xf4a261,
  settings: 0x457b9d,
  folders: 0x9c6644,
  compact: 0x52b788,
  spaces: 0xd62828,
  "site-panel": 0x5b8a72,
  urlbar: 0x1d76db,
  sidebar: 0xc77dff,
  menus: 0xb5838d,
  perf: 0xfbca04,
  i18n: 0x0077b6,
  pages: 0xe9c46a,
  theme: 0xd4a5c6,
  "release-ci": 0x0e8a16,
  packaging: 0x6c757d,
  qa: 0x264653,
  docs: 0x0075ca,
  floorp: 0x495057,
};

const KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "function",
  "return",
  "typeof",
  "await",
  "yield",
  "new",
  "else",
  "do",
  "with",
  "super",
  "import",
  "delete",
  "void",
  "in",
  "of",
  "case",
  "throw",
]);
const COMMON_ATTRS = new Set([
  "hidden",
  "disabled",
  "class",
  "id",
  "style",
  "src",
  "href",
  "title",
  "label",
  "value",
  "type",
  "role",
  "tabindex",
  "checked",
  "selected",
  "open",
  "name",
  "lang",
  "dir",
  "width",
  "height",
  "tooltiptext",
  "image",
  "for",
  "placeholder",
  "readonly",
  "draggable",
  "data-l10n-id",
  "data-l10n-args",
  "accesskey",
  "flex",
  "align",
  "pack",
  "orient",
  "collapsed",
  "focused",
  "hover",
  "active",
  "inert",
  "alt",
  "content",
  "rel",
]);

const posix = (p: string) => p.replaceAll("\\", "/");
export const noteName = (p: string) => p.replaceAll("/", "-");

/** A wikilink to a file note, shown with its path. */
function link(map: CodeMap, p: string, anchor = ""): string {
  const f = map.files.get(p);
  if (!f) return `\`${p}\``;
  return `[[${f.note}${anchor ? "#" + anchor : ""}|${short(p)}${
    anchor ? "#" + anchor : ""
  }]]`;
}
const short = (p: string) => p.replace(/^gecko\//, "");
const prefNote = (n: string) => `pref-${n}`;
const qaNote = (n: string) => `qa-${n}`;
const areaNote = (a: string) => `area-${a}`;

function kindOf(p: string): Kind {
  const ext = path.extname(p);
  if (/^\.github\/workflows\//.test(p)) return "workflow";
  if (/(_test\.ts|\.test\.m?ts|\.test\.mjs)$/.test(p)) return "test";
  if (ext === ".md") return "doc";
  if (ext === ".css") return "css";
  if (/\/hune\/prefs\/.*\.js$/.test(p)) return "pref";
  if (/browser-features\/chrome\/common\/hune-/.test(p)) return "feature";
  if (/\/hune\/chrome\/(modules|actors)\//.test(p)) return "module";
  if (/\/hune\/chrome\/pages\//.test(p)) return "page";
  if (
    /\/hune\/(qa[-_.]|autotest|smoke|session-smoke|visual|update-smoke)/.test(p)
  ) {
    return "qa";
  }
  if (CODE_EXT.has(ext) || [".ps1", ".sh", ".py", ".iss"].includes(ext)) {
    return "script";
  }
  return "data";
}

export function areaOf(p: string, kind: Kind): string {
  if (kind === "floorp") return "floorp";
  if (kind === "doc") return "docs";
  const rel = short(p);
  for (const [area, re] of AREA_RULES) if (re.test(rel)) return area;
  return "core";
}

/** First paragraph of the file's header comment, licence lines skipped. */
export function purposeOf(text: string, ext: string): string {
  if (ext === ".md") {
    const lines = text.split("\n");
    const h = lines.find((l) => /^#\s/.test(l)) ?? "";
    const para = lines.find((l) =>
      l.trim() && !l.startsWith("#") && !l.startsWith("|") &&
      !l.startsWith(">")
    ) ?? "";
    return clip(`${h.replace(/^#\s*/, "")}${para ? ": " + para.trim() : ""}`);
  }
  if (ext === ".json") return "";
  if (ext === ".html") {
    const t = text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "";
    const c = text.match(/<!--([\s\S]*?)-->/)?.[1] ?? "";
    return clip([t.trim(), firstPara(c)].filter(Boolean).join(": "));
  }
  if (ext === ".yml" || ext === ".yaml") {
    const name = text.match(/^name:\s*(.+)$/m)?.[1] ?? "";
    const comments = text.split("\n").filter((l) => /^#/.test(l)).map((l) =>
      l.replace(/^#\s?/, "")
    ).join("\n");
    return clip([name.trim(), firstPara(comments)].filter(Boolean).join(": "));
  }
  const blocks: string[] = [];
  const lines = text.split("\n");
  let i = 0;
  if (lines[0]?.startsWith("#!")) i++;
  while (i < lines.length && blocks.length < 3) {
    const l = lines[i].trim();
    if (!l) {
      i++;
      continue;
    }
    if (l.startsWith("/*")) {
      const buf: string[] = [];
      for (; i < lines.length; i++) {
        buf.push(lines[i]);
        if (lines[i].includes("*/")) {
          i++;
          break;
        }
      }
      blocks.push(
        buf.join("\n").replace(/\/\*+|\*+\//g, "").split("\n").map((s) =>
          s.replace(/^\s*\*\s?/, "")
        ).join("\n"),
      );
      continue;
    }
    const line = /^(\/\/|#|;|<#|rem\s)/i;
    if (line.test(l)) {
      const buf: string[] = [];
      for (; i < lines.length && line.test(lines[i].trim()); i++) {
        buf.push(lines[i].trim().replace(/^(\/\/+|#+|;+|<#)\s?/, ""));
      }
      blocks.push(buf.join("\n"));
      continue;
    }
    break;
  }
  for (const b of blocks) {
    if (/SPDX|Mozilla Public|MPL was not distributed/i.test(b)) {
      const rest = b.split("\n").filter((l) =>
        !/SPDX|Mozilla Public|MPL was not|You can obtain|file, You can|License, v\. 2\.0/i
          .test(l)
      ).join("\n");
      const p = firstPara(rest);
      if (p) return clip(p);
      continue;
    }
    const p = firstPara(b);
    if (p) return clip(p);
  }
  return "";
}

function firstPara(s: string): string {
  const paras = s.split(/\n\s*\n/).map((p) =>
    p.split("\n").map((l) => l.trim()).join(" ").trim()
  ).filter(Boolean);
  return paras[0] ?? "";
}

function clip(s: string, n = 320): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}

async function walk(dir: string, out: string[]): Promise<void> {
  let entries: Deno.DirEntry[];
  try {
    entries = [];
    for await (const e of Deno.readDir(dir)) entries.push(e);
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name === "node_modules" || e.name === "_dist") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory) await walk(p, out);
    else if (e.isFile && TEXT_EXT.has(path.extname(e.name))) out.push(p);
  }
}

const exists = (p: string) => {
  try {
    return Deno.statSync(p).isFile;
  } catch {
    return false;
  }
};

/** Floorp files listed in TOUCHED.md, with their reason. */
export function touchedFiles(
  root: string,
): { path: string; why: string }[] {
  let text = "";
  try {
    text = Deno.readTextFileSync(path.join(root, "gecko/hune/TOUCHED.md"));
  } catch {
    return [];
  }
  const out = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").map((c) => c.trim());
    const first = cells[1] ?? "";
    const why = clip(cells[2] ?? "", 240);
    for (const m of first.matchAll(/`([^`]+)`/g)) {
      for (const p of expandBraces(m[1].split(" ")[0])) {
        if (p.includes("*") || p.endsWith("/")) continue;
        const rel = `gecko/${p}`;
        if (/hune[-/]/.test(p) && !p.startsWith("browser-features/modules")) {
          continue;
        }
        if (exists(path.join(root, rel))) {
          out.set(rel, out.has(rel) ? `${out.get(rel)} / ${why}` : why);
        }
      }
    }
  }
  return [...out].sort().map(([p, why]) => ({ path: p, why }));
}

function expandBraces(s: string): string[] {
  const m = s.match(/\{([^}]*)\}/);
  if (!m) return [s];
  return m[1].split(",").flatMap((part) =>
    expandBraces(s.replace(m[0], part.trim()))
  );
}

interface Ctx {
  root: string;
  urls: [string, string][];
  aliases: [string, string][];
  known: Set<string>;
}

/** chrome:// and resource:// prefixes of hune.manifest, as repo paths. */
function manifestUrls(root: string): [string, string][] {
  const out: [string, string][] = [];
  try {
    const t = Deno.readTextFileSync(
      path.join(root, "gecko/hune/chrome/hune.manifest"),
    );
    for (const l of t.split("\n")) {
      const c = l.trim().split(/\s+/);
      if (c[0] === "content") {
        out.push([`chrome://${c[1]}/content/`, `gecko/hune/chrome/${c[2]}`]);
      }
      if (c[0] === "resource") {
        out.push([`resource://${c[1]}/`, `gecko/hune/chrome/${c[2]}`]);
      }
    }
  } catch { /* no manifest */ }
  return out;
}

function importAliases(root: string): [string, string][] {
  try {
    const j = JSON.parse(
      Deno.readTextFileSync(path.join(root, "gecko/deno.json")),
    ) as { imports?: Record<string, string> };
    return Object.entries(j.imports ?? {}).filter(([k, v]) =>
      k.endsWith("/") && v.startsWith("./")
    ).map(([k, v]) => [k, `gecko/${v.slice(2)}`]);
  } catch {
    return [];
  }
}

function withExt(ctx: Ctx, p: string): string | null {
  const n = posixPath.normalize(p);
  for (
    const c of [
      n,
      `${n}.ts`,
      `${n}.tsx`,
      `${n}.mts`,
      `${n}.mjs`,
      `${n}.js`,
      `${n}/index.ts`,
    ]
  ) {
    if (ctx.known.has(c)) return c;
  }
  return null;
}

/** A module specifier or URL as a repo path, or null when outside the map. */
function resolveSpec(ctx: Ctx, from: string, spec: string): string | null {
  for (const [prefix, dir] of ctx.urls) {
    if (spec.startsWith(prefix)) {
      return withExt(ctx, `${dir}/${spec.slice(prefix.length)}`);
    }
  }
  for (const [prefix, dir] of ctx.aliases) {
    if (spec.startsWith(prefix)) {
      return withExt(ctx, `${dir}${spec.slice(prefix.length)}`);
    }
  }
  if (spec.startsWith("./") || spec.startsWith("../")) {
    return withExt(ctx, posixPath.join(posixPath.dirname(from), spec));
  }
  return null;
}

/** A path written in text: relative to the file, gecko/ or the repo. */
function resolveMention(ctx: Ctx, from: string, p: string): string | null {
  const s = p.replace(/^\.?\//, "");
  if (p.startsWith("./") || p.startsWith("../")) {
    const r = posixPath.normalize(
      posixPath.join(posixPath.dirname(from), p),
    );
    if (ctx.known.has(r)) return r;
  }
  for (const c of [`gecko/${s}`, s, `gecko/hune/${s}`]) {
    if (ctx.known.has(c)) return c;
  }
  if (!s.includes("/")) {
    const sib = posixPath.join(posixPath.dirname(from), s);
    if (ctx.known.has(sib)) return sib;
  }
  return null;
}

const ABOUT_ALIAS: Record<string, string> = {
  home: "newtab",
  usage: "memory",
};

function aboutPage(ctx: Ctx, name: string): string | null {
  const n = ABOUT_ALIAS[name] ?? name;
  const p = `gecko/hune/chrome/pages/${n}.html`;
  return ctx.known.has(p) ? p : null;
}

function addEdge(map: CodeMap, a: string, b: string, label: string) {
  if (a === b) return;
  let m = map.edges.get(a);
  if (!m) map.edges.set(a, m = new Map());
  let s = m.get(b);
  if (!s) m.set(b, s = new Set());
  s.add(label);
}

const indentOf = (l: string) => l.length - l.trimStart().length;

/** Functions of a JS/TS file with their bodies (formatted code assumed). */
export function functionsOf(text: string): Fn[] {
  const lines = text.split("\n");
  const out: Fn[] = [];
  const decl =
    /^\s*(export\s+)?(default\s+)?(async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[<(]/;
  const arrow =
    /^\s*(export\s+)?(const|let)\s+([A-Za-z_$][\w$]*)\s*(:[^=]+)?=\s*(async\s+)?(\([^)]*\)|[A-Za-z_$][\w$]*|\(\s*$|function\b)\s*(:[^=]+)?(=>|\{|$)/;
  const method =
    /^(\s+)(async\s+)?(static\s+)?(get\s+|set\s+)?#?([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*(:\s*[^={]+)?\{\s*$/;
  const methodOpen = /^(\s+)(async\s+)?(static\s+)?#?([A-Za-z_$][\w$]*)\($/;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let name = "";
    let exported = false;
    let m = l.match(decl);
    if (m) {
      name = m[4];
      exported = !!m[1];
    } else if (
      (m = l.match(arrow)) && /=>|function/.test(
        lines.slice(i, i + 6).join("\n").split(";")[0],
      )
    ) {
      name = m[3];
      exported = !!m[1];
    } else if ((m = l.match(method)) && !KEYWORDS.has(m[5])) {
      name = m[5];
    } else if ((m = l.match(methodOpen)) && !KEYWORDS.has(m[4])) {
      const ind = m[1].length;
      for (let j = i + 1; j < Math.min(lines.length, i + 14); j++) {
        if (indentOf(lines[j]) === ind && lines[j].trim()) {
          if (/^\)(\s*:\s*[^{]+)?\s*\{\s*$/.test(lines[j].trim())) {
            name = m[4];
          }
          break;
        }
      }
    }
    if (!name || KEYWORDS.has(name)) continue;
    const ind = indentOf(l);
    let end = i;
    const opens = (l.match(/\{/g) ?? []).length;
    const closes = (l.match(/\}/g) ?? []).length;
    if (!(opens > 0 && opens === closes && /\}[\s;,)]*$/.test(l))) {
      for (let j = i + 1; j < lines.length && j < i + 1500; j++) {
        const t = lines[j];
        if (!t.trim()) continue;
        const ti = indentOf(t);
        const closing = ti === ind && /^[}\])]/.test(t.trim()) &&
          !/(\{|=>|\()\s*$/.test(t);
        if (closing || ti < ind) {
          end = closing ? j : j - 1;
          break;
        }
        end = j;
      }
    }
    let doc = "";
    for (let k = i - 1; k >= 0 && k >= i - 12; k--) {
      const t = lines[k].trim();
      if (t.endsWith("*/")) {
        const buf: string[] = [];
        for (let q = k; q >= 0 && q >= k - 20; q--) {
          buf.unshift(lines[q]);
          if (lines[q].includes("/*")) break;
        }
        doc = firstPara(
          buf.join("\n").replace(/\/\*+|\*+\//g, "").split("\n").map((s) =>
            s.replace(/^\s*\*\s?/, "")
          ).join("\n"),
        );
        break;
      }
      if (t.startsWith("//")) {
        const buf: string[] = [];
        let q = k;
        while (q >= 0 && lines[q].trim().startsWith("//")) {
          buf.unshift(lines[q].trim().replace(/^\/\/+\s?/, ""));
          q--;
        }
        doc = firstPara(buf.join("\n"));
        break;
      }
      if (t.startsWith("@") || t === "") {
        if (t === "") break;
        continue;
      }
      break;
    }
    out.push({
      name,
      line: i + 1,
      doc: clip(doc.split(/(?<=\.)\s/)[0] ?? "", 160),
      body: lines.slice(i, end + 1).join("\n"),
      exported,
      calls: new Set(),
    });
  }
  return out;
}

interface Binding {
  file: string;
  name: string | null;
}

function bindingsOf(ctx: Ctx, from: string, text: string) {
  const b = new Map<string, Binding>();
  for (
    const m of text.matchAll(
      /import\s+(?:type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/g,
    )
  ) {
    const file = resolveSpec(ctx, from, m[2]);
    if (!file) continue;
    const clause = m[1];
    const ns = clause.match(/\*\s+as\s+([\w$]+)/);
    if (ns) b.set(ns[1], { file, name: null });
    const named = clause.match(/\{([\s\S]*)\}/);
    if (named) {
      for (const part of named[1].split(",")) {
        const [orig, local] = part.replace(/\btype\s+/, "").trim().split(
          /\s+as\s+/,
        );
        if (orig) b.set((local ?? orig).trim(), { file, name: orig.trim() });
      }
    }
    const def = clause.match(/^([\w$]+)\s*(,|$)/);
    if (def) b.set(def[1], { file, name: "default" });
  }
  for (
    const m of text.matchAll(
      /(?:const|let|var)\s+\{([^}]*)\}\s*=\s*ChromeUtils\.importESModule\(\s*["']([^"']+)["']/g,
    )
  ) {
    const file = resolveSpec(ctx, from, m[2]);
    if (!file) continue;
    for (const part of m[1].split(",")) {
      const [orig, local] = part.trim().split(/\s*:\s*/);
      if (orig) b.set((local ?? orig).trim(), { file, name: orig.trim() });
    }
  }
  for (
    const m of text.matchAll(
      /(?:const|let|var)\s+([\w$]+)\s*=\s*ChromeUtils\.importESModule\(\s*["']([^"']+)["']/g,
    )
  ) {
    const file = resolveSpec(ctx, from, m[2]);
    if (file) b.set(m[1], { file, name: null });
  }
  for (
    const m of text.matchAll(
      /defineESModuleGetters\(\s*[\w$.]+\s*,\s*\{([^}]*)\}/g,
    )
  ) {
    for (const e of m[1].matchAll(/([\w$]+)\s*:\s*["']([^"']+)["']/g)) {
      const file = resolveSpec(ctx, from, e[2]);
      if (file) b.set(e[1], { file, name: e[1] });
    }
  }
  return b;
}

const ID_CREATE = [
  /\bid\s*[:=]\s*["'`]([A-Za-z][\w-]*)["'`]/g,
  /setAttribute\(\s*["']id["']\s*,\s*["'`]([A-Za-z][\w-]*)["'`]/g,
  /\bid="([A-Za-z][\w-]*)"/g,
];
const ATTR_SET =
  /(?:setAttribute|toggleAttribute|removeAttribute)\(\s*["']([\w:-]+)["']/g;
const CLASS_SET = [
  /classList\.(?:add|toggle|remove)\(\s*["']([\w-]+)["']/g,
  /\bclass(?:Name)?\s*[:=]\s*["']([^"'{}$]+)["']/g,
];

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, " ");
}

/** Ids, attributes and hune classes in the selectors of a style sheet. */
export function selectorsOf(css: string) {
  const ids = new Set<string>();
  const attrs = new Set<string>();
  const classes = new Set<string>();
  const t = stripComments(css);
  for (const m of t.matchAll(/(^|[{};])([^{};]*)\{/g)) {
    const sel = m[2].replace(/"[^"]*"|'[^']*'/g, "");
    if (/^\s*@/.test(sel) || /^\s*(from|to|\d+%)\s*$/.test(sel)) continue;
    for (const s of sel.matchAll(/#([A-Za-z][\w-]*)/g)) ids.add(s[1]);
    for (const s of sel.matchAll(/\[([\w:-]+)/g)) {
      if (!COMMON_ATTRS.has(s[1]) && !s[1].startsWith("aria-")) {
        attrs.add(s[1]);
      }
    }
    for (const s of sel.matchAll(/\.(hune[\w-]*)/gi)) classes.add(s[1]);
  }
  return {
    ids: [...ids].sort(),
    attrs: [...attrs].sort(),
    classes: [...classes].sort(),
  };
}

const PREF_CALL =
  /\b(get\w*Pref|set\w*Pref|clearUserPref|prefHasUserValue|addObserver|getPrefType|lockPref)\(\s*(["'][^"']+["']|[A-Za-z_$][\w$.]*)/g;

async function ghIssues(): Promise<Issue[]> {
  try {
    const out = await new Deno.Command("gh", {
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
    if (!out.success) return [];
    return JSON.parse(new TextDecoder().decode(out.stdout)) as Issue[];
  } catch {
    return [];
  }
}

/** Reads the tree under `root` and builds the map. No file is written. */
export async function buildMap(
  root: string,
  opts: { issues?: Issue[] } = {},
): Promise<CodeMap> {
  const abs: string[] = [];
  await walk(path.join(root, "gecko/hune"), abs);
  try {
    for await (
      const e of Deno.readDir(
        path.join(root, "gecko/browser-features/chrome/common"),
      )
    ) {
      if (e.isDirectory && e.name.startsWith("hune-")) {
        await walk(
          path.join(root, "gecko/browser-features/chrome/common", e.name),
          abs,
        );
      }
    }
  } catch { /* no features */ }
  await walk(path.join(root, ".github/workflows"), abs);
  await walk(path.join(root, ".github/review"), abs);
  const docs: string[] = [];
  try {
    for await (const e of Deno.readDir(path.join(root, "gecko/docs"))) {
      if (e.isFile && e.name.endsWith(".md")) {
        docs.push(path.join(root, "gecko/docs", e.name));
      }
    }
  } catch { /* no docs */ }
  const rel = (p: string) => posix(path.relative(root, p));
  const paths = [...new Set(abs.map(rel))].filter((p) =>
    !p.includes("package-lock.json") && !p.endsWith(".gitattributes")
  );
  const texts = new Map<string, string>();
  for (const p of paths) {
    texts.set(p, await Deno.readTextFile(path.join(root, p)));
  }
  for (const d of docs) {
    const t = await Deno.readTextFile(d);
    if (/\bHune\b/.test(t)) {
      paths.push(rel(d));
      texts.set(rel(d), t);
    }
  }
  const touched = touchedFiles(root);
  for (const t of touched) {
    if (!texts.has(t.path)) {
      texts.set(t.path, await Deno.readTextFile(path.join(root, t.path)));
    }
  }
  const map: CodeMap = {
    files: new Map(),
    edges: new Map(),
    prefs: new Map(),
    qa: new Map(),
    testSteps: new Map(),
    issues: new Map(),
    issueList: [],
    areas: [],
  };
  const why = new Map(touched.map((t) => [t.path, t.why]));
  for (const p of [...texts.keys()].sort()) {
    const text = texts.get(p)!;
    const kind = why.has(p) ? "floorp" : kindOf(p);
    map.files.set(p, {
      path: p,
      note: noteName(p),
      kind,
      area: areaOf(p, kind),
      size: new TextEncoder().encode(text).length,
      lines: text.split("\n").length,
      purpose: why.get(p) ?? purposeOf(text, path.extname(p)),
      text: text.length > MAX_SCAN ? "" : text,
      fns: new Map(),
      exports: [],
      external: new Set(),
      unresolvedCalls: 0,
      prefsRead: new Set(),
      prefsWritten: new Set(),
      prefsMentioned: new Set(),
      styled: { ids: [], attrs: [], classes: [] },
      unknownSelectors: new Set(),
    });
  }
  const ctx: Ctx = {
    root,
    urls: manifestUrls(root),
    aliases: importAliases(root),
    known: new Set(map.files.keys()),
  };

  // Prefs set by prefs/*.js and policies.json.
  for (const f of map.files.values()) {
    if (f.kind === "pref") {
      const lines = f.text.split("\n");
      lines.forEach((l, i) => {
        const m = l.match(
          /^\s*(?:pref|lockPref|user_pref|defaultPref)\(\s*"([^"]+)"\s*,\s*(.*)\);/,
        );
        if (!m) return;
        const reason: string[] = [];
        for (let k = i - 1; k >= 0 && lines[k].trim().startsWith("//"); k--) {
          reason.unshift(lines[k].trim().replace(/^\/\/\s?/, ""));
        }
        const r = reason.join(" ");
        const pr = map.prefs.get(m[1]) ?? { name: m[1], setIn: [] };
        pr.setIn.push({
          path: f.path,
          value: m[2].trim(),
          reason: /^-+$/.test(r) ? "" : clip(r, 400),
        });
        map.prefs.set(m[1], pr);
      });
    }
    if (f.path.endsWith("policies/policies.json")) {
      try {
        const j = JSON.parse(f.text) as {
          policies?: { Preferences?: Record<string, { Value?: unknown }> };
        };
        for (const [k, v] of Object.entries(j.policies?.Preferences ?? {})) {
          const pr = map.prefs.get(k) ?? { name: k, setIn: [] };
          pr.setIn.push({
            path: f.path,
            value: JSON.stringify(v?.Value ?? v),
            reason: "enterprise policy",
          });
          map.prefs.set(k, pr);
        }
      } catch { /* not JSON */ }
    }
  }
  const isPref = (s: string) =>
    map.prefs.has(s) || /^hune\.[a-z][\w-]*(\.[\w-]+)+$/i.test(s);

  // Who creates which id, sets which attribute or class.
  const idMakers = new Map<string, Set<string>>();
  const attrSetters = new Map<string, Set<string>>();
  const classSetters = new Map<string, Set<string>>();
  const varDefs = new Map<string, Set<string>>();
  // hune-* names written anywhere in code (ids and attributes are often
  // constants): the fallback for selectors, at most 8 files a name.
  const tokens = new Map<string, Set<string>>();
  const tokenFiles = (name: string, keep: (p: string) => boolean) => {
    const s = new Set([...tokens.get(name) ?? []].filter(keep));
    return s.size && s.size <= 8 ? s : undefined;
  };
  const put = (m: Map<string, Set<string>>, k: string, v: string) => {
    let s = m.get(k);
    if (!s) m.set(k, s = new Set());
    s.add(v);
  };
  for (const f of map.files.values()) {
    if (f.kind === "floorp" || f.kind === "doc" || f.kind === "test") continue;
    if (f.kind === "qa" || f.kind === "workflow") continue;
    const ext = path.extname(f.path);
    if (CODE_EXT.has(ext) || ext === ".html") {
      for (const re of ID_CREATE) {
        for (const m of f.text.matchAll(re)) put(idMakers, m[1], f.path);
      }
      for (const m of f.text.matchAll(ATTR_SET)) {
        if (!COMMON_ATTRS.has(m[1]) && !m[1].startsWith("aria-")) {
          put(attrSetters, m[1], f.path);
        }
      }
      for (const m of f.text.matchAll(/\.dataset\.([\w$]+)\s*=/g)) {
        put(
          attrSetters,
          "data-" + m[1].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
          f.path,
        );
      }
      for (const re of CLASS_SET) {
        for (const m of f.text.matchAll(re)) {
          for (const c of m[1].split(/\s+/)) {
            if (/^hune/i.test(c)) put(classSetters, c, f.path);
          }
        }
      }
      for (const m of f.text.matchAll(/setProperty\(\s*["'](--[\w-]+)/g)) {
        put(varDefs, m[1], f.path);
      }
    }
    if (CODE_EXT.has(ext) || ext === ".html" || ext === ".css") {
      for (const m of f.text.matchAll(/(?<![\w/.-])(hune-[a-z][\w-]*)/gi)) {
        put(tokens, m[1], f.path);
      }
    }
    if (ext === ".css") {
      for (const m of stripComments(f.text).matchAll(/(--[\w-]+)\s*:/g)) {
        put(varDefs, m[1], f.path);
      }
    }
  }

  // Edges, functions, prefs per file.
  for (const f of map.files.values()) {
    if (!f.text) continue;
    const ext = path.extname(f.path);
    const code = CODE_EXT.has(ext);
    const stub = f.kind === "floorp";
    // Module imports and URLs.
    for (
      const m of f.text.matchAll(
        /(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s+["']([^"']+)["']/gm,
      )
    ) {
      const spec = m[1] ?? m[2] ?? m[3];
      const r = resolveSpec(ctx, f.path, spec);
      if (r) addEdge(map, f.path, r, "imports");
      else if (code && !stub) f.external.add(spec);
    }
    for (const m of f.text.matchAll(/(?:chrome|resource):\/\/[\w./-]+/g)) {
      const r = resolveSpec(ctx, f.path, m[0]);
      if (r) addEdge(map, f.path, r, "loads");
    }
    if (stub) continue;
    for (const m of f.text.matchAll(/\b(?:about|hune):([a-z][\w-]*)/g)) {
      const r = aboutPage(ctx, m[1]);
      if (r) addEdge(map, f.path, r, "opens");
    }
    if (ext === ".html") {
      for (const m of f.text.matchAll(/(?:src|href)="([^"#:?]+)"/g)) {
        const r = resolveMention(ctx, f.path, m[1]);
        if (r) addEdge(map, f.path, r, "loads");
      }
    }
    if (ext === ".css") {
      for (
        const m of f.text.matchAll(/@import\s+(?:url\()?["']?([^"')\s;]+)/g)
      ) {
        const r = resolveMention(ctx, f.path, m[1]);
        if (r) addEdge(map, f.path, r, "imports");
      }
      f.styled = selectorsOf(f.text);
      const styledBy = (name: string, makers: Map<string, Set<string>>) => {
        const s = makers.get(name) ??
          (/^hune/i.test(name)
            ? tokenFiles(name, (p) => path.extname(p) !== ".css")
            : undefined);
        if (s?.size) { for (const t of s) addEdge(map, f.path, t, "styles"); }
        return !!s?.size;
      };
      for (const id of f.styled.ids) {
        if (!styledBy(id, idMakers)) f.unknownSelectors.add(`#${id}`);
      }
      for (const a of f.styled.attrs) {
        if (!styledBy(a, attrSetters)) f.unknownSelectors.add(`[${a}]`);
      }
      for (const c of f.styled.classes) {
        if (!styledBy(c, classSetters)) f.unknownSelectors.add(`.${c}`);
      }
      const used = new Set(
        [...f.text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]),
      );
      for (const v of used) {
        const defs = [...varDefs.get(v) ?? []].filter((d) =>
          d !== f.path && path.extname(d) === ".css"
        );
        const tokens = defs.find((d) => d.endsWith("/tokens.css"));
        if (tokens) addEdge(map, f.path, tokens, "uses vars");
        else if (defs.length <= 3) {
          for (const d of defs) addEdge(map, f.path, d, "uses vars");
        }
      }
    }
    // Paths written in strings or text.
    const strRe = code || ext === ".json"
      ? /["'`]((?:\.{1,2}\/)?[\w@.-]+(?:\/[\w@.-]+)*\.[a-z]{1,8})["'`]/g
      : /((?:\.{1,2}\/)?[\w@.-]+(?:\/[\w@.-]+)+\.[a-z]{1,8})/g;
    for (const m of f.text.matchAll(strRe)) {
      if (/^(chrome|resource)/.test(m[1])) continue;
      const r = resolveMention(ctx, f.path, m[1]);
      if (r) addEdge(map, f.path, r, "mentions");
    }
    // Prefs.
    const consts = new Map<string, string>();
    for (
      const m of f.text.matchAll(
        /\b([A-Za-z_$][\w$]*)\s*[:=]\s*["']([\w.-]+)["']/g,
      )
    ) {
      if (isPref(m[2])) consts.set(m[1], m[2]);
    }
    for (const m of f.text.matchAll(PREF_CALL)) {
      const arg = m[2];
      const name = /^["']/.test(arg)
        ? arg.slice(1, -1)
        : consts.get(arg.split(".").pop()!) ?? "";
      if (!name || !isPref(name)) continue;
      if (/^(set|clear|lock)/.test(m[1])) f.prefsWritten.add(name);
      else f.prefsRead.add(name);
    }
    for (const m of f.text.matchAll(/["'`]([\w-]+(?:\.[\w-]+)+)["'`]/g)) {
      if (isPref(m[1]) && f.kind !== "pref") f.prefsMentioned.add(m[1]);
    }
    if (f.kind === "workflow") {
      for (const m of f.text.matchAll(/--only[ =]["']?([\w,-]+)/g)) {
        for (const c of m[1].split(",")) {
          addEdge(map, f.path, `qa:${c}`, "runs");
        }
      }
    }
  }

  // Functions and calls.
  const bindings = new Map<string, Map<string, Binding>>();
  for (const f of map.files.values()) {
    if (!CODE_EXT.has(path.extname(f.path)) || f.kind === "floorp") continue;
    if (!f.text) continue;
    for (const fn of functionsOf(f.text)) {
      if (!f.fns.has(fn.name)) f.fns.set(fn.name, fn);
    }
    const ex = new Set<string>();
    for (
      const m of f.text.matchAll(
        /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|var|interface|type|enum)\s+([\w$]+)/gm,
      )
    ) ex.add(m[1]);
    for (const m of f.text.matchAll(/^export\s*\{([^}]*)\}/gm)) {
      for (const p of m[1].split(",")) {
        const n = p.trim().split(/\s+as\s+/).pop()?.trim();
        if (n) ex.add(n);
      }
    }
    if (/^export\s+default\b/m.test(f.text)) ex.add("default");
    f.exports = [...ex].sort();
    bindings.set(f.path, bindingsOf(ctx, f.path, f.text));
  }
  // Globals of classic scripts loaded by the same page.
  const pageGlobals = new Map<string, Set<string>>();
  for (const f of map.files.values()) {
    if (path.extname(f.path) !== ".html") continue;
    const scripts = [...(map.edges.get(f.path) ?? new Map()).keys()].filter((
      t,
    ) => /\.m?js$/.test(t));
    for (const s of scripts) {
      let set = pageGlobals.get(s);
      if (!set) pageGlobals.set(s, set = new Set());
      for (const o of scripts) if (o !== s) set.add(o);
    }
  }
  for (const f of map.files.values()) {
    const b = bindings.get(f.path);
    if (!b) continue;
    let unresolved = 0;
    for (const fn of f.fns.values()) {
      const body = fn.body.split("\n").slice(1).join("\n").replace(
        /\/\/.*$/gm,
        "",
      );
      for (
        const m of body.matchAll(
          /(?<![\w$.])(?:lazy\.)?([A-Za-z_$][\w$]*)(?:\.([A-Za-z_$][\w$]*))?\s*\(/g,
        )
      ) {
        const [, a, member] = m;
        if (KEYWORDS.has(a)) continue;
        let target: string | null = null;
        if (!member) {
          if (f.fns.has(a) && a !== fn.name) target = `${f.path}#${a}`;
          else if (b.has(a)) {
            const bd = b.get(a)!;
            const fns = map.files.get(bd.file)?.fns;
            if (bd.name && fns?.has(bd.name)) target = `${bd.file}#${bd.name}`;
            else unresolved++;
          } else {
            for (const g of pageGlobals.get(f.path) ?? []) {
              if (map.files.get(g)?.fns.has(a)) {
                target = `${g}#${a}`;
                break;
              }
            }
          }
        } else if (a === "this" && f.fns.has(member)) {
          target = `${f.path}#${member}`;
        } else if (b.has(a)) {
          const bd = b.get(a)!;
          if (map.files.get(bd.file)?.fns.has(member)) {
            target = `${bd.file}#${member}`;
          } else unresolved++;
        } else if (
          f.fns.has(member) && /^[A-Z]/.test(a) && f.exports.includes(a)
        ) {
          target = `${f.path}#${member}`;
        }
        if (target) {
          fn.calls.add(target);
          const tf = target.split("#")[0];
          if (tf !== f.path) addEdge(map, f.path, tf, "calls");
        }
      }
      unresolved += (body.match(/\]\s*\(/g) ?? []).length;
    }
    f.unresolvedCalls = unresolved;
  }

  // QA checks: go("name", (d, f) => checkFn(...)) in qa.ts.
  const qaMain = map.files.get("gecko/hune/qa.ts");
  if (qaMain) {
    const b = bindings.get(qaMain.path) ?? new Map<string, Binding>();
    for (
      const m of qaMain.text.matchAll(
        /go\(\s*"([\w-]+)"\s*,\s*(?:async\s*)?\([^)]*\)\s*=>\s*([\w$]+)\(/g,
      )
    ) {
      const [, name, fnName] = m;
      let file: string | null = null;
      let fnObj: Fn | undefined;
      if (qaMain.fns.has(fnName)) {
        file = qaMain.path;
        fnObj = qaMain.fns.get(fnName);
      } else if (b.has(fnName)) {
        const bd = b.get(fnName)!;
        file = bd.file;
        fnObj = map.files.get(bd.file)?.fns.get(bd.name ?? fnName);
      }
      const check: QaCheck = {
        name,
        fn: fnName,
        file,
        exercises: new Set(),
        prefs: new Set(),
      };
      if (fnObj && file) {
        const host = map.files.get(file)!;
        let text = fnObj.body;
        for (const c of fnObj.calls) {
          const [cf, cn] = c.split("#");
          if (cf === file) text += "\n" + (host.fns.get(cn)?.body ?? "");
        }
        // The file a finding blames: `${THEME}/topbar.ts` (#372).
        const consts = new Map(
          [...host.text.matchAll(/^const ([A-Z_]+) = "([^"]+)";/gm)].map((
            m,
          ) => [
            m[1],
            m[2],
          ]),
        );
        text = text.replace(
          /\$\{([A-Z_]+)\}(?=\/)/g,
          (m, name) => consts.get(name) ?? m,
        );
        exercisedBy(map, ctx, text, check, idMakers, attrSetters, isPref);
        const named = new Set(
          [...text.matchAll(/(?<![\w/.-])(hune-[a-z][\w-]*)/gi)].map((m) =>
            m[1]
          ),
        );
        for (const n of named) {
          const s = tokenFiles(n, (p) => {
            const k = map.files.get(p)?.kind;
            return k !== "qa" && k !== "test";
          });
          if (s && s.size <= 6) { for (const p of s) check.exercises.add(p); }
        }
      }
      map.qa.set(name, check);
    }
  }
  const presets = map.files.get("gecko/hune/qa-presets.ts");
  if (presets) {
    const all = presets.text.match(/ALL_CHECKS\s*=\s*\[([\s\S]*?)\]/)?.[1] ??
      "";
    for (const m of all.matchAll(/"([\w-]+)"/g)) {
      if (!map.qa.has(m[1])) {
        map.qa.set(m[1], {
          name: m[1],
          fn: "",
          file: null,
          exercises: new Set(),
          prefs: new Set(),
        });
      }
    }
  }
  // Workflow --only edges point at qa notes; keep only known checks.
  for (const [from, tos] of map.edges) {
    for (const to of [...tos.keys()]) {
      if (to.startsWith("qa:") && !map.qa.has(to.slice(3))) tos.delete(to);
    }
    if (!tos.size) map.edges.delete(from);
  }

  // check.ts steps of each test file.
  const check = map.files.get("gecko/hune/check.ts");
  if (check) {
    const starts = [...check.text.matchAll(/\[\s*"([^"]+)",\s*\[/g)].map((
      m,
    ) => [m.index!, m[1]] as const);
    for (const m of check.text.matchAll(/"(hune\/[\w.-]+\.ts)"/g)) {
      const before = starts.filter(([i]) => i < m.index!).pop();
      if (before) map.testSteps.set(`gecko/${m[1]}`, before[1]);
    }
  }

  // Issues.
  map.issueList = opts.issues ?? [];
  for (const is of map.issueList) {
    const text = `${is.title}\n${is.body ?? ""}`;
    for (const f of map.files.values()) {
      const base = posixPath.basename(f.path);
      const hit = text.includes(f.path) || text.includes(short(f.path)) ||
        (base.length >= 10 && /[A-Z_.-]/.test(base) &&
          new RegExp(`(^|[^\\w./-])${escapeRe(base)}($|[^\\w-])`).test(text));
      if (hit) {
        let s = map.issues.get(f.path);
        if (!s) map.issues.set(f.path, s = new Set());
        s.add(is.number);
      }
    }
    for (const m of text.matchAll(/\b(hune-[a-z-]+)\b/g)) {
      const idx = `gecko/browser-features/chrome/common/${m[1]}/index.ts`;
      if (map.files.has(idx)) {
        let s = map.issues.get(idx);
        if (!s) map.issues.set(idx, s = new Set());
        s.add(is.number);
      }
    }
    for (const m of text.matchAll(/\b(hune\.[\w.-]+[\w])/g)) {
      if (map.prefs.has(m[1])) {
        let s = map.issues.get(`pref:${m[1]}`);
        if (!s) map.issues.set(`pref:${m[1]}`, s = new Set());
        s.add(is.number);
      }
    }
  }
  map.areas = [...new Set([...map.files.values()].map((f) => f.area))].sort();
  return map;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function exercisedBy(
  map: CodeMap,
  ctx: Ctx,
  text: string,
  check: QaCheck,
  ids: Map<string, Set<string>>,
  attrs: Map<string, Set<string>>,
  isPref: (s: string) => boolean,
) {
  const add = (p: string | null) => p && check.exercises.add(p);
  for (const m of text.matchAll(/\b(?:about|hune):([a-z][\w-]*)/g)) {
    add(aboutPage(ctx, m[1]));
  }
  for (const m of text.matchAll(/(?:chrome|resource):\/\/[\w./-]+/g)) {
    add(resolveSpec(ctx, check.file ?? "", m[0]));
  }
  for (
    const m of text.matchAll(
      /getElementById\(\s*\\?["'`]([\w-]+)|#([A-Za-z][\w-]*)/g,
    )
  ) {
    for (const p of ids.get(m[1] ?? m[2]) ?? []) add(p);
  }
  for (const m of text.matchAll(/\[([\w:-]+)[\]=~^$*|]/g)) {
    // Array indexes look like [name]: only dashed or hune* attribute names.
    if (/-|^hune/i.test(m[1]) && !m[1].startsWith("aria-")) {
      for (const p of attrs.get(m[1]) ?? []) add(p);
    }
  }
  for (const m of text.matchAll(/["'`]([\w-]+(?:\.[\w-]+)+)["'`]/g)) {
    if (isPref(m[1])) check.prefs.add(m[1]);
  }
  for (
    const m of text.matchAll(
      /["'`]((?:\.{1,2}\/)?[\w@.-]+(?:\/[\w@.-]+)+\.[a-z]{1,8})["'`]/g,
    )
  ) {
    add(resolveMention(ctx, check.file ?? "", m[1]));
  }
  for (const p of [...check.exercises]) {
    if (!map.files.has(p) || p === check.file) check.exercises.delete(p);
  }
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function usedBy(map: CodeMap): Map<string, Map<string, Set<string>>> {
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

const sorted = <T>(it: Iterable<T>) => [...it].sort();

function frontmatter(f: FileNode): string {
  return [
    "---",
    `path: ${f.path}`,
    `kind: ${f.kind}`,
    `area: ${f.area}`,
    `size: ${f.size}`,
    `lines: ${f.lines}`,
    `tags: [area/${f.area}, kind/${f.kind}]`,
    "---",
  ].join("\n");
}

function prefLinks(names: Iterable<string>): string {
  return sorted(names).map((n) => `[[${prefNote(n)}|${n}]]`).join(", ");
}

/** Tests and QA checks that reach a file. */
export function testsOf(
  map: CodeMap,
  back: ReturnType<typeof usedBy>,
  p: string,
) {
  const tests = sorted(
    [...(back.get(p)?.keys() ?? [])].filter((s) =>
      map.files.get(s)?.kind === "test"
    ),
  );
  const qa = sorted(
    [...map.qa.values()].filter((c) => c.exercises.has(p)).map((c) => c.name),
  );
  const qaFiles = sorted(
    [...(back.get(p)?.keys() ?? [])].filter((s) =>
      map.files.get(s)?.kind === "qa"
    ),
  );
  return { tests, qa, qaFiles };
}

function fileNote(
  map: CodeMap,
  back: ReturnType<typeof usedBy>,
  f: FileNode,
): string {
  const out: string[] = [frontmatter(f), "", `# ${short(f.path)}`, ""];
  out.push(
    `Area: [[${areaNote(f.area)}|${
      AREA_TITLES[f.area] ?? f.area
    }]] - kind: ${f.kind} - ${f.lines} lines`,
    "",
  );
  out.push("## Purpose", "", f.purpose || "_No header comment._", "");
  const deps = map.edges.get(f.path) ?? new Map<string, Set<string>>();
  out.push("## Depends on", "");
  const depFiles = sorted([...deps.keys()].filter((d) => !d.startsWith("qa:")));
  if (!depFiles.length) out.push("_Nothing resolved in the map._");
  for (const d of depFiles) {
    out.push(`- ${link(map, d)} (${sorted(deps.get(d)!).join(", ")})`);
  }
  const runs = sorted([...deps.keys()].filter((d) => d.startsWith("qa:")));
  if (runs.length) {
    out.push(
      `- runs QA checks: ${
        runs.map((r) => `[[${qaNote(r.slice(3))}|${r.slice(3)}]]`).join(", ")
      }`,
    );
  }
  if (f.external.size) {
    out.push(
      `- outside the map: ${
        sorted(f.external).map((e) => `\`${e}\``).join(", ")
      }`,
    );
  }
  out.push("");
  if (f.kind === "css") {
    const s = f.styled;
    out.push("## Styles", "");
    if (s.attrs.length) {
      out.push(`- attributes: ${s.attrs.map((a) => `\`[${a}]\``).join(" ")}`);
    }
    if (s.ids.length) {
      out.push(`- ids: ${s.ids.map((a) => `\`#${a}\``).join(" ")}`);
    }
    if (s.classes.length) {
      out.push(`- classes: ${s.classes.map((a) => `\`.${a}\``).join(" ")}`);
    }
    const setBy = depFiles.filter((d) => deps.get(d)!.has("styles"));
    out.push(
      `- set by: ${
        setBy.length
          ? setBy.map((d) => link(map, d)).join(", ")
          : "nothing in Hune's code (Firefox or Floorp elements)"
      }`,
    );
    if (f.unknownSelectors.size) {
      const u = sorted(f.unknownSelectors);
      out.push(
        `- not set by Hune's code (Firefox/Floorp, or set dynamically): ${
          u.slice(0, 25).map((x) => `\`${x}\``).join(" ")
        }${u.length > 25 ? ` and ${u.length - 25} more` : ""}`,
      );
    }
    out.push("");
  }
  const users = back.get(f.path) ?? new Map<string, Set<string>>();
  const userList = sorted(users.keys()).filter((u) =>
    map.files.get(u)?.kind !== "doc"
  );
  out.push("## Used by", "");
  if (!userList.length) out.push("_No other note points here._");
  for (const u of userList) {
    out.push(`- ${link(map, u)} (${sorted(users.get(u)!).join(", ")})`);
  }
  const docs = sorted(users.keys()).filter((u) =>
    map.files.get(u)?.kind === "doc"
  );
  if (docs.length) {
    out.push(`- documented in: ${docs.map((d) => link(map, d)).join(", ")}`);
  }
  out.push("");
  if (f.fns.size || f.exports.length) {
    out.push("## Exports and functions", "");
    if (f.exports.length) {
      out.push(`Exports: ${f.exports.map((e) => `\`${e}\``).join(", ")}`, "");
    }
    for (const fn of [...f.fns.values()].sort((a, b) => a.line - b.line)) {
      out.push(`### ${fn.name}`, "");
      out.push(`line ${fn.line}${fn.doc ? ` - ${fn.doc}` : ""}`);
      if (fn.calls.size) {
        out.push(
          `calls: ${
            sorted(fn.calls).map((c) => {
              const [p, n] = c.split("#");
              return p === f.path ? `[[#${n}|${n}]]` : link(map, p, n);
            }).join(", ")
          }`,
        );
      }
      out.push("");
    }
    out.push(
      `_${f.unresolvedCalls} call site(s) to imported bindings or computed names stayed unresolved; platform calls (Services, DOM) are not followed._`,
      "",
    );
  }
  const prefs = f.kind === "pref"
    ? sorted(
      [...map.prefs.values()].filter((p) =>
        p.setIn.some((s) => s.path === f.path)
      ).map((p) => p.name),
    )
    : [];
  if (
    prefs.length || f.prefsRead.size || f.prefsWritten.size ||
    f.prefsMentioned.size
  ) {
    out.push("## Prefs", "");
    if (prefs.length) out.push(`- sets: ${prefLinks(prefs)}`);
    if (f.prefsRead.size) out.push(`- reads: ${prefLinks(f.prefsRead)}`);
    if (f.prefsWritten.size) {
      out.push(`- writes: ${prefLinks(f.prefsWritten)}`);
    }
    const other = sorted(f.prefsMentioned).filter((p) =>
      !f.prefsRead.has(p) && !f.prefsWritten.has(p)
    );
    if (other.length) out.push(`- mentions: ${prefLinks(other)}`);
    out.push("");
  }
  const t = testsOf(map, back, f.path);
  out.push("## Tested by", "");
  if (!t.tests.length && !t.qa.length && !t.qaFiles.length) {
    out.push("_No test or QA check found that reaches this file._");
  }
  for (const s of t.tests) {
    const step = map.testSteps.get(s);
    out.push(`- ${link(map, s)}${step ? ` (check.ts step "${step}")` : ""}`);
  }
  if (t.qa.length) {
    out.push(
      `- QA checks: ${t.qa.map((c) => `[[${qaNote(c)}|${c}]]`).join(", ")}`,
    );
  }
  if (t.qaFiles.length) {
    out.push(`- QA scripts: ${t.qaFiles.map((q) => link(map, q)).join(", ")}`);
  }
  if (f.kind === "test" && map.testSteps.has(f.path)) {
    out.push(`- runs in check.ts step "${map.testSteps.get(f.path)}"`);
  }
  out.push("");
  const iss = map.issues.get(f.path);
  if (iss?.size) {
    out.push("## Issues that mention it", "");
    for (const n of sorted(iss).sort((a, b) => a - b)) {
      const is = map.issueList.find((i) => i.number === n);
      out.push(`- #${n} ${is?.title ?? ""}`.trimEnd());
    }
    out.push("");
  }
  return out.join("\n");
}

function prefPage(map: CodeMap, back: ReturnType<typeof usedBy>, name: string) {
  const p = map.prefs.get(name);
  const readers = sorted(
    [...map.files.values()].filter((f) => f.prefsRead.has(name)).map((f) =>
      f.path
    ),
  );
  const writers = sorted(
    [...map.files.values()].filter((f) => f.prefsWritten.has(name)).map((f) =>
      f.path
    ),
  );
  const mention = sorted(
    [...map.files.values()].filter((f) =>
      f.prefsMentioned.has(name) && !f.prefsRead.has(name) &&
      !f.prefsWritten.has(name)
    ).map((f) => f.path),
  );
  const qa = sorted(
    [...map.qa.values()].filter((c) => c.prefs.has(name)).map((c) => c.name),
  );
  const area = p?.setIn[0] ? map.files.get(p.setIn[0].path)?.area : undefined;
  const out = [
    "---",
    `pref: ${name}`,
    "kind: pref-value",
    `tags: [kind/pref-value${area ? `, area/${area}` : ""}]`,
    "---",
    "",
    `# ${name}`,
    "",
  ];
  if (p?.setIn.length) {
    for (const s of p.setIn) {
      out.push(`- default \`${s.value}\` in ${link(map, s.path)}`);
      if (s.reason) out.push(`  - ${s.reason}`);
    }
  } else out.push("- _Not set in prefs/*.js or policies.json._");
  out.push("");
  if (readers.length) {
    out.push(`Read by: ${readers.map((r) => link(map, r)).join(", ")}`, "");
  }
  if (writers.length) {
    out.push(`Written by: ${writers.map((r) => link(map, r)).join(", ")}`, "");
  }
  if (mention.length) {
    out.push(
      `Mentioned in: ${mention.map((r) => link(map, r)).join(", ")}`,
      "",
    );
  }
  if (qa.length) {
    out.push(
      `QA checks: ${qa.map((c) => `[[${qaNote(c)}|${c}]]`).join(", ")}`,
      "",
    );
  }
  const iss = map.issues.get(`pref:${name}`);
  if (iss?.size) {
    out.push(
      `Issues: ${
        sorted(iss).sort((a, b) => a - b).map((n) => `#${n}`).join(", ")
      }`,
      "",
    );
  }
  void back;
  return out.join("\n");
}

function qaPage(map: CodeMap, c: QaCheck): string {
  const runBy = sorted(
    [...map.edges].filter(([, tos]) => tos.has(`qa:${c.name}`)).map(([f]) => f),
  );
  const out = [
    "---",
    `check: ${c.name}`,
    "kind: qa-check",
    "tags: [kind/qa-check, area/qa]",
    "---",
    "",
    `# QA check ${c.name}`,
    "",
    c.file
      ? `Run by \`deno run -A hune/qa.ts --only ${c.name}\`: ${
        link(map, c.file, c.fn)
      } (\`${c.fn}\`).`
      : "Listed in hune/qa-presets.ts ALL_CHECKS; its dispatch in qa.ts was not found by the map.",
    "",
    "## Exercises",
    "",
  ];
  const ex = sorted(c.exercises);
  if (!ex.length) {
    out.push("_Nothing resolved (selectors of Firefox elements, or dynamic)._");
  }
  for (const p of ex) out.push(`- ${link(map, p)}`);
  out.push("");
  if (c.prefs.size) out.push("## Prefs", "", prefLinks(c.prefs), "");
  if (runBy.length) {
    out.push(
      "## Named in",
      "",
      ...runBy.map((r) => `- ${link(map, r)} (--only)`),
      "",
    );
  }
  return out.join("\n");
}

function areaPage(map: CodeMap, back: ReturnType<typeof usedBy>, a: string) {
  const files = [...map.files.values()].filter((f) => f.area === a);
  const out = [
    "---",
    `area: ${a}`,
    "kind: area",
    `tags: [area/${a}, kind/area]`,
    "---",
    "",
    `# ${AREA_TITLES[a] ?? a}`,
    "",
    `${files.length} file(s). Back to [[00-index]].`,
    "",
  ];
  const kinds = sorted(new Set(files.map((f) => f.kind)));
  for (const k of kinds) {
    out.push(`## ${k}`, "");
    for (
      const f of files.filter((x) => x.kind === k).sort((x, y) =>
        x.path < y.path ? -1 : 1
      )
    ) {
      out.push(
        `- ${link(map, f.path)}${
          f.purpose ? ` - ${clip(f.purpose, 110)}` : ""
        }`,
      );
    }
    out.push("");
  }
  const paths = new Set(files.map((f) => f.path));
  const qa = sorted(
    [...map.qa.values()].filter((c) =>
      [...c.exercises].some((p) => paths.has(p))
    )
      .map((c) => c.name),
  );
  if (qa.length) {
    out.push(
      "## QA checks",
      "",
      qa.map((c) => `[[${qaNote(c)}|${c}]]`).join(", "),
      "",
    );
  }
  const prefs = sorted(
    new Set(
      files.flatMap((f) => [...f.prefsRead, ...f.prefsWritten]),
    ),
  );
  if (prefs.length) {
    out.push("## Prefs read or written", "", prefLinks(prefs), "");
  }
  const iss = new Set<number>();
  for (const p of paths) for (const n of map.issues.get(p) ?? []) iss.add(n);
  if (iss.size) {
    out.push("## Issues", "");
    for (const n of [...iss].sort((x, y) => x - y)) {
      out.push(
        `- #${n} ${map.issueList.find((i) => i.number === n)?.title ?? ""}`
          .trimEnd(),
      );
    }
    out.push("");
  }
  void back;
  return out.join("\n");
}

function indexPage(map: CodeMap, stats: { notes: number; links: number }) {
  const count = (k: Kind) =>
    [...map.files.values()].filter((f) => f.kind === k).length;
  const out = [
    "# Hune code map",
    "",
    "Generated by `deno task map` (gecko/hune/codemap.ts). Do not edit: rerun.",
    "Open this folder as a vault in Obsidian (Open folder as vault), then the",
    "graph view (Ctrl+G); colours are areas. Each note is one file of the",
    "repository, named by its path with `/` turned into `-`.",
    "",
    `${map.files.size} files, ${map.prefs.size} prefs, ${map.qa.size} QA checks, ${stats.notes} notes, ${stats.links} links.`,
    "",
    "## Legend",
    "",
    "- **Depends on**: imports, loads (chrome://, resource://, <script>, <link>),",
    "  calls (a function of another note), styles (a CSS rule matches an id,",
    "  attribute or class a script sets), uses vars (CSS custom properties),",
    "  opens (about: or hune:// page), mentions (a path written in a string).",
    "- **Used by**: the same links, seen from the other side.",
    "- **calls: [[file#fn]]**: a function calls a function of another note.",
    "- **Prefs**: sets (prefs/*.js), reads, writes, mentions. One `pref-*` note each.",
    "- **Tested by**: tests that import or read the file, with their check.ts",
    "  step; QA checks (`qa-*` notes) whose code reaches its ids, attributes,",
    "  pages, prefs or path.",
    `- Kinds: module (${count("module")}), feature (${
      count("feature")
    }), page (${count("page")}), css (${count("css")}), pref (${
      count("pref")
    }), qa (${count("qa")}), test (${count("test")}), workflow (${
      count("workflow")
    }), script (${count("script")}), data (${count("data")}), doc (${
      count("doc")
    }), floorp stub (${count("floorp")}).`,
    "",
    "## Areas",
    "",
    ...map.areas.map((a) =>
      `- [[${areaNote(a)}|${AREA_TITLES[a] ?? a}]] (${
        [...map.files.values()].filter((f) => f.area === a).length
      })`
    ),
    "",
    "## Limits",
    "",
    "Regular expressions, not a parser. Computed calls, callbacks passed as",
    "values, platform calls, code inside template strings (Marionette",
    "scripts), paths built with path.join and selectors of Firefox's own",
    "elements are not resolved; each note counts what stayed unresolved.",
    "",
  ];
  return out.join("\n");
}

/** Every note of the vault, by relative path. */
export function renderVault(map: CodeMap): Map<string, string> {
  const back = usedBy(map);
  const notes = new Map<string, string>();
  for (const f of map.files.values()) {
    notes.set(`files/${f.note}.md`, fileNote(map, back, f));
  }
  const prefNames = new Set(map.prefs.keys());
  for (const f of map.files.values()) {
    for (const p of [...f.prefsRead, ...f.prefsWritten, ...f.prefsMentioned]) {
      prefNames.add(p);
    }
  }
  for (const c of map.qa.values()) for (const p of c.prefs) prefNames.add(p);
  for (const n of sorted(prefNames)) {
    notes.set(`prefs/${prefNote(n)}.md`, prefPage(map, back, n));
  }
  for (const c of map.qa.values()) {
    notes.set(`qa/${qaNote(c.name)}.md`, qaPage(map, c));
  }
  for (const a of map.areas) {
    notes.set(`areas/${areaNote(a)}.md`, areaPage(map, back, a));
  }
  let links = 0;
  for (const t of notes.values()) links += (t.match(/\[\[/g) ?? []).length;
  notes.set("00-index.md", indexPage(map, { notes: notes.size + 1, links }));
  return notes;
}

/** A JSON summary of the graph, for scripts (issues, reports). */
export function graphJson(map: CodeMap): string {
  const back = usedBy(map);
  const files: Record<string, unknown> = {};
  for (const f of map.files.values()) {
    const t = testsOf(map, back, f.path);
    files[f.path] = {
      note: f.note,
      kind: f.kind,
      area: f.area,
      purpose: f.purpose,
      dependsOn: Object.fromEntries(
        sorted(map.edges.get(f.path)?.keys() ?? []).map((
          k,
        ) => [k, sorted(map.edges.get(f.path)!.get(k)!)]),
      ),
      usedBy: Object.fromEntries(
        sorted(back.get(f.path)?.keys() ?? []).map((
          k,
        ) => [k, sorted(back.get(f.path)!.get(k)!)]),
      ),
      prefsRead: sorted(f.prefsRead),
      prefsWritten: sorted(f.prefsWritten),
      prefsSet: sorted(
        [...map.prefs.values()].filter((p) =>
          p.setIn.some((s) => s.path === f.path)
        ).map((p) => p.name),
      ),
      tests: t.tests,
      qa: t.qa,
      issues: sorted(map.issues.get(f.path) ?? []).sort((a, b) => a - b),
    };
  }
  const qa: Record<string, unknown> = {};
  for (const c of map.qa.values()) {
    qa[c.name] = {
      file: c.file,
      fn: c.fn,
      exercises: sorted(c.exercises),
      prefs: sorted(c.prefs),
    };
  }
  const prefs: Record<string, unknown> = {};
  for (const p of map.prefs.values()) prefs[p.name] = p.setIn;
  return JSON.stringify(
    { files, qa, prefs, testSteps: Object.fromEntries(map.testSteps) },
    null,
    1,
  ) + "\n";
}

function obsidianGraph(areas: string[]): string {
  return JSON.stringify(
    {
      colorGroups: areas.filter((a) => a in AREA_COLOURS).map((a) => ({
        query: `tag:#area/${a}`,
        color: { a: 1, rgb: AREA_COLOURS[a] },
      })),
      showTags: false,
      showAttachments: false,
      hideUnresolved: true,
    },
    null,
    2,
  ) + "\n";
}

/** Writes the vault: generated folders are replaced, .obsidian is kept. */
export async function writeVault(
  out: string,
  map: CodeMap,
): Promise<{ notes: number; links: number }> {
  const notes = renderVault(map);
  for (const d of ["files", "prefs", "qa", "areas"]) {
    await Deno.remove(path.join(out, d), { recursive: true }).catch(() => {});
    await Deno.mkdir(path.join(out, d), { recursive: true });
  }
  for (const [p, t] of notes) await Deno.writeTextFile(path.join(out, p), t);
  await Deno.writeTextFile(path.join(out, "graph.json"), graphJson(map));
  const obs = path.join(out, ".obsidian");
  await Deno.mkdir(obs, { recursive: true });
  if (!exists(path.join(obs, "graph.json"))) {
    await Deno.writeTextFile(
      path.join(obs, "graph.json"),
      obsidianGraph(map.areas),
    );
  }
  let links = 0;
  for (const t of notes.values()) links += (t.match(/\[\[/g) ?? []).length;
  return { notes: notes.size, links };
}

if (import.meta.main) {
  const started = performance.now();
  const root = path.resolve(
    path.fromFileUrl(new URL("../..", import.meta.url)),
  );
  const arg = (name: string) => {
    const i = Deno.args.indexOf(name);
    return i >= 0 ? Deno.args[i + 1] : undefined;
  };
  const out = path.resolve(arg("--out") ?? path.join(root, ".mission/map"));
  let issues: Issue[] = [];
  if (arg("--issues")) {
    issues = JSON.parse(
      (await Deno.readTextFile(arg("--issues")!)).replace(/^﻿/, ""),
    );
  } else if (!Deno.args.includes("--no-issues")) issues = await ghIssues();
  const map = await buildMap(root, { issues });
  const s = await writeVault(out, map);
  console.log(
    `code map: ${map.files.size} files, ${s.notes} notes, ${s.links} links, ${issues.length} open issues -> ${out} (${
      ((performance.now() - started) / 1000).toFixed(1)
    } s)`,
  );
}
