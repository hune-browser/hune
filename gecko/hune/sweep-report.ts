// SPDX-License-Identifier: MPL-2.0
//
// The pure parts of the deep sweep (hune/sweep.ts): which shards there are,
// and the one report made of what they found. hune/sweep_test.ts.

import {
  type AutoFinding,
  fnv1a,
  normalizeWhat,
  type PhaseResult,
  redact,
  type Severity,
} from "./autotest-core.ts";

export interface Config {
  theme: "day" | "night";
  lang: string;
  scale: number;
  urlbar: "top" | "sidebar";
  sidebar: "full" | "icons" | "compact" | "reduced" | "right";
  profile: "fresh" | "loaded";
  size: [number, number];
}

const base: Config = {
  theme: "day",
  lang: "en-US",
  scale: 1,
  urlbar: "top",
  sidebar: "full",
  profile: "fresh",
  size: [1440, 900],
};
const cfg = (c: Partial<Config>): Config => ({ ...base, ...c });

export interface Shard {
  name: string;
  /** tour: every screen; menus, shortcuts: every entry; the last two are the autotest's phases. */
  kind: "tour" | "menus" | "shortcuts" | "explore" | "monkey";
  config: Config;
}

export const SHARDS: Shard[] = [
  { name: "tour-day-en", kind: "tour", config: cfg({}) },
  {
    name: "tour-night-en-side",
    kind: "tour",
    config: cfg({ theme: "night", urlbar: "sidebar", profile: "loaded" }),
  },
  {
    name: "tour-day-de-icons",
    kind: "tour",
    config: cfg({
      lang: "de",
      scale: 1.25,
      sidebar: "icons",
      profile: "loaded",
    }),
  },
  {
    name: "tour-night-ru-compact",
    kind: "tour",
    config: cfg({
      theme: "night",
      lang: "ru",
      scale: 1.5,
      urlbar: "sidebar",
      sidebar: "compact",
    }),
  },
  {
    name: "tour-day-ar",
    kind: "tour",
    config: cfg({ lang: "ar", profile: "loaded" }),
  },
  {
    name: "tour-night-ar-200",
    kind: "tour",
    config: cfg({ theme: "night", lang: "ar", scale: 2, urlbar: "sidebar" }),
  },
  {
    name: "tour-day-en-200-reduced",
    kind: "tour",
    config: cfg({ scale: 2, sidebar: "reduced", profile: "loaded" }),
  },
  {
    name: "tour-night-de-small",
    kind: "tour",
    config: cfg({
      theme: "night",
      lang: "de",
      size: [800, 600],
      profile: "loaded",
    }),
  },
  {
    name: "tour-day-fr-right",
    kind: "tour",
    config: cfg({ lang: "fr", sidebar: "right", size: [1920, 1080] }),
  },
  { name: "menus", kind: "menus", config: cfg({}) },
  { name: "shortcuts", kind: "shortcuts", config: cfg({}) },
  { name: "explore-day", kind: "explore", config: cfg({}) },
  {
    name: "explore-night-side",
    kind: "explore",
    config: cfg({ theme: "night", urlbar: "sidebar" }),
  },
  { name: "monkey-1", kind: "monkey", config: cfg({}) },
  {
    name: "monkey-2",
    kind: "monkey",
    config: cfg({ theme: "night", urlbar: "sidebar" }),
  },
  { name: "monkey-3", kind: "monkey", config: cfg({ lang: "ar" }) },
];

export function shard(name: string): Shard {
  const s = SHARDS.find((x) => x.name === name);
  if (!s) {
    throw new Error(
      `unknown shard ${name}; known: ${SHARDS.map((x) => x.name).join(", ")}`,
    );
  }
  return s;
}

export function configLabel(c: Config): string {
  return [
    c.theme,
    c.lang,
    `${Math.round(c.scale * 100)} %`,
    `address ${c.urlbar}`,
    `sidebar ${c.sidebar}`,
    `${c.size[0]}x${c.size[1]}`,
    `${c.profile} profile`,
  ].join(", ");
}

/** The prefs a configuration starts the browser with. */
export function configPrefs(
  c: Config,
): Record<string, string | number | boolean> {
  return {
    "hune.theme.mode": c.theme,
    "intl.locale.requested": c.lang,
    ...(c.scale === 1 ? {} : { "layout.css.devPixelsPerPx": String(c.scale) }),
    "hune.urlbar.position": c.urlbar,
    ...(c.sidebar === "compact"
      ? { "hune.compact.enabled": true, "hune.compact.mode": "left" }
      : {}),
    ...(c.sidebar === "reduced" ? { "hune.topbar.mode": "reduced" } : {}),
    ...(c.sidebar === "right" ? { "sidebar.position_start": false } : {}),
  };
}

/** The shards of a run: all, or the named ones (prefixes end in "*"). */
export function planShards(only: string): Shard[] {
  const wanted = only.split(",").map((x) => x.trim()).filter(Boolean);
  if (!wanted.length) return SHARDS;
  for (const w of wanted) {
    if (!w.endsWith("*")) shard(w);
  }
  return SHARDS.filter((s) =>
    wanted.some((w) =>
      w.endsWith("*") ? s.name.startsWith(w.slice(0, -1)) : s.name === w
    )
  );
}

/** A monkey shard's seed: new at every run, the same for the same inputs. */
export function monkeySeed(run: number, name: string): number {
  const n = Number(name.match(/-(\d+)$/)?.[1] ?? "1");
  return run * 10 + n;
}

// ---------------------------------------------------------------------------
// Known noise, each with its reason (hune/sweep-exceptions.json)

export interface Exception {
  /** The finding's check, or "*". */
  check: string;
  /** A regular expression over "what" and the detail. */
  match: string;
  reason: string;
}

export function excepted(
  f: { check: string; what: string; error?: string },
  list: Exception[],
): Exception | null {
  for (const e of list) {
    if (e.check !== "*" && e.check !== f.check) continue;
    if (new RegExp(e.match, "i").test(`${f.what}\n${f.error ?? ""}`)) return e;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The one report

export interface ShardResult {
  shard: string;
  results: PhaseResult[];
}

export interface Merged {
  id: string;
  check: string;
  what: string;
  severity: Severity;
  category: "product" | "harness";
  count: number;
  shards: string[];
  screens: string[];
  seeds: number[];
  detail: string;
  /** Path of one screenshot, relative to the report. */
  screenshot: string;
  /** Where the screenshot comes from (shard folder, path inside it). */
  source: { shard: string; file: string } | null;
  replay: string;
}

/** The wording without the action it happened after: one defect, one line. */
export function sameDefect(check: string, what: string): string {
  return normalizeWhat(
    what
      .replace(/\b(during|after) "[^"]*"/g, "")
      .replace(/^(layout menu "[^"]*"|at # px wide|[a-z0-9 -]+):\s+/i, "")
      .replace(/\bburst \d+.*$/, ""),
  ).replace(/^[\s:]+/, "") || check;
}

const RANK: Severity[] = ["blocks daily use", "visible bug", "cosmetic"];

export function replayLine(
  name: string,
  screen: string,
  seed?: number,
): string {
  const s = SHARDS.find((x) => x.name === name);
  const only = s && ["tour", "menus", "shortcuts"].includes(s.kind) && screen
    ? ` --only "${screen.replace(/"/g, "")}"`
    : "";
  return `deno run -A hune/sweep.ts run --shard ${name} --bin <Hune folder> --out <dir> --quiet${only}${
    seed === undefined ? "" : ` --seed ${seed}`
  }`;
}

export function merge(
  shards: ShardResult[],
  exceptions: Exception[],
): { findings: Merged[]; excepted: (Merged & { reason: string })[] } {
  const by = new Map<string, Merged>();
  const out = new Map<string, Merged & { reason: string }>();
  for (const { shard: name, results } of shards) {
    for (const r of results) {
      for (const f of r.findings as AutoFinding[]) {
        const key = `${f.check}/${sameDefect(f.check, f.what)}`;
        const ex = excepted(f, exceptions);
        const map = ex ? out : by;
        let m = map.get(key);
        if (!m) {
          m = {
            id: `${f.check}/${fnv1a(key)}`,
            check: f.check,
            what: redact(f.what),
            severity: f.severity,
            category: f.category ?? "product",
            count: 0,
            shards: [],
            screens: [],
            seeds: [],
            detail: redact((f.error ?? "").slice(0, 600)),
            screenshot: "",
            source: null,
            replay: replayLine(name, f.action ?? "", f.seed),
            ...(ex ? { reason: ex.reason } : {}),
          };
          map.set(key, m as Merged & { reason: string });
        }
        m.count += f.count ?? 1;
        if (RANK.indexOf(f.severity) < RANK.indexOf(m.severity)) {
          m.severity = f.severity;
        }
        if (!m.shards.includes(name)) m.shards.push(name);
        if (f.action && !m.screens.includes(f.action)) m.screens.push(f.action);
        if (f.seed !== undefined && !m.seeds.includes(f.seed)) {
          m.seeds.push(f.seed);
        }
        if (!m.source && f.screenshot) {
          m.source = { shard: name, file: f.screenshot };
        }
      }
    }
  }
  const order = (a: Merged, b: Merged) =>
    Number(a.category === "harness") - Number(b.category === "harness") ||
    RANK.indexOf(a.severity) - RANK.indexOf(b.severity) ||
    b.shards.length - a.shards.length || b.count - a.count ||
    a.id.localeCompare(b.id);
  return {
    findings: [...by.values()].sort(order),
    excepted: [...out.values()].sort(order),
  };
}

export interface ShardSummary {
  shard: string;
  seconds: number;
  findings: number;
  /** "" when the shard wrote its result to the end. */
  problem: string;
}

export function summarize(
  planned: string[],
  got: ShardResult[],
): ShardSummary[] {
  return planned.map((name) => {
    const g = got.find((x) => x.shard === name);
    if (!g || !g.results.length) {
      return {
        shard: name,
        seconds: 0,
        findings: 0,
        problem: "no result: not run",
      };
    }
    const unfinished = g.results.some((r) => r.skipped);
    return {
      shard: name,
      seconds: Math.round(g.results.reduce((s, r) => s + r.seconds, 0)),
      findings: g.results.reduce((s, r) => s + r.findings.length, 0),
      problem: unfinished ? g.results.find((r) => r.skipped)!.skipped! : "",
    };
  });
}

const cell = (s: unknown) =>
  String(s ?? "").replace(/\r?\n/g, " ").replace(/\|/g, "\\|");

export function renderSweep(
  merged: ReturnType<typeof merge>,
  shards: ShardSummary[],
  head: Record<string, string>,
): string {
  const product = merged.findings.filter((f) => f.category !== "harness");
  const tool = merged.findings.filter((f) => f.category === "harness");
  const count = (s: Severity) => product.filter((f) => f.severity === s).length;
  const out = [
    "# Deep sweep",
    "",
    ...Object.entries(head).map(([k, v]) => `- ${k}: ${v}`),
    `- findings: ${product.length} (${
      RANK.map((s) => `${count(s)} ${s}`).join(", ")
    }), ${merged.excepted.length} excepted with a reason, ${tool.length} of the tool itself`,
    "",
    "Report only: nothing here blocks a release. Each line is one defect,",
    "wherever it was seen; check it by eye before believing it.",
    "",
    "## Shards",
    "",
    "| Shard | Configuration | Time | Findings | Problem |",
    "| --- | --- | --- | --- | --- |",
    ...shards.map((s) => {
      const c = SHARDS.find((x) => x.name === s.shard)?.config;
      return `| ${s.shard} | ${c ? configLabel(c) : ""} | ${
        (s.seconds / 60).toFixed(1)
      } min | ${s.findings} | ${cell(s.problem)} |`;
    }),
    "",
  ];
  const list = (title: string, items: Merged[]) => {
    if (!items.length) return;
    out.push(`## ${title} (${items.length})`, "");
    for (const f of items) {
      out.push(
        `### ${cell(f.what)}`,
        "",
        `- check: \`${f.check}\`, id: \`${f.id}\`, seen ${f.count} time(s)`,
        `- shards: ${f.shards.join(", ")}`,
        ...(f.screens.length
          ? [`- steps: ${f.screens.slice(0, 4).map(cell).join("; ")}`]
          : []),
        ...(f.seeds.length ? [`- seed: ${f.seeds.join(", ")}`] : []),
        ...(f.detail ? [`- detail: ${cell(f.detail).slice(0, 400)}`] : []),
        `- replay: \`${f.replay}\``,
        ...(f.screenshot ? ["", `![${f.check}](${f.screenshot})`] : []),
        "",
      );
    }
  };
  for (const s of RANK) {
    list(
      s[0].toUpperCase() + s.slice(1),
      product.filter((f) => f.severity === s),
    );
  }
  list("Failures of the tool itself", tool);
  if (merged.excepted.length) {
    out.push(
      `## Excepted (${merged.excepted.length})`,
      "",
      "| What | Why it is not a defect |",
      "| --- | --- |",
      ...merged.excepted.map((f) => `| ${cell(f.what)} | ${cell(f.reason)} |`),
      "",
    );
  }
  return out.join("\n");
}
