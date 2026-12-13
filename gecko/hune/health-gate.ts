// SPDX-License-Identifier: MPL-2.0
//
// The code health ratchet of the checks job (ci-rules.md, "Code map in
// CI"): the findings of hune/codemap-health.ts whose false positives were
// measured low are counted per category and compared with
// hune/health-baseline.json. A change that adds one fails, with the file,
// the line and how to fix it; a change that removes some lowers the
// baseline with --update. The noisy analyses (listeners without removal,
// heavy :has() selectors, long functions) are only reported.
//
//   deno task health:gate                 compare with the baseline
//   deno task health:gate --update        lower the baseline (never raises)
//   deno task health:gate --allow "<category>|<item>" --reason "..." --issue 123
//                                         accept one new item, with its why
//   deno task health:gate --json [--baseline <file>]
//                                         new and fixed items as JSON
//                                         (pr-map.yml: against main's file)

import * as path from "@std/path";
import { buildMap, type CodeMap } from "./codemap.ts";
import {
  analyse,
  type Evidence,
  type Finding,
  healthInputs,
} from "./codemap-health.ts";

export interface Item {
  key: string;
  where: string;
}

export interface Category {
  key: string;
  title: string;
  fix: string;
  gated: boolean;
}

export const CATEGORIES: Category[] = [
  {
    key: "cycles",
    title: "Import cycles",
    fix:
      "Break the cycle: move what both files need into a third module, or pass it as an argument.",
    gated: true,
  },
  {
    key: "pref-undefined",
    title: "hune.* prefs read by code and defined nowhere",
    fix:
      "Add a default with its reason to gecko/hune/prefs/<area>.js (the reader's fallback is not a default).",
    gated: true,
  },
  {
    key: "pref-no-reason",
    title: "Prefs defined without a reason comment",
    fix:
      "Write why above the pref, in its block (AGENTS.md: each pref with its reason).",
    gated: true,
  },
  {
    key: "pref-conflict",
    title:
      "Prefs defined twice (two files with different values, or twice in one file)",
    fix:
      "Keep one definition, with the value that wins today (apply.ts PREF_FILES order: the later file wins) and its reason.",
    gated: true,
  },
  {
    key: "doc-path",
    title: "Stale paths in gecko/docs and README",
    fix:
      "Point the doc at the file's new path, or drop the mention if the file is gone.",
    gated: true,
  },
  {
    key: "floorp-untracked",
    title: "Floorp files changed (naming Hune) without a TOUCHED.md line",
    fix:
      "Add a row to gecko/hune/TOUCHED.md: the file, what Hune changed and why.",
    gated: true,
  },
  {
    key: "touched-stale",
    title: "TOUCHED.md rows naming files that do not exist",
    fix:
      "Fix the row's path (renamed file), or say in the row that the file was removed.",
    gated: true,
  },
  {
    key: "host-test-orphan",
    title: "Host tests hune/*_test.ts that check.ts never runs",
    fix: "Add the test file to a step of gecko/hune/check.ts.",
    gated: true,
  },
  {
    key: "listeners",
    title: "Listeners and observers without a removal (warning)",
    fix: "Remove them on unload, or say why they live as long as the window.",
    gated: false,
  },
  {
    key: "css-has",
    title: ":has() selectors in the window's style sheets (warning)",
    fix:
      "Prefer an attribute set by the feature on :root; measure before and after.",
    gated: false,
  },
  {
    key: "long-functions",
    title: "Longest and most branched functions (warning)",
    fix: "Split when you work in that function; no dedicated refactor.",
    gated: false,
  },
];

const short = (p: string) => p.replace(/^gecko\//, "");
const at = (e: Evidence) => `${e.path}${e.line ? `:${e.line}` : ""}`;

/** hune/*_test.ts files whose name check.ts does not hold. */
export function orphanHostTests(
  dir: string | URL,
  checkText: string,
): string[] {
  return [...Deno.readDirSync(dir)]
    .map((e) => e.name)
    .filter((n) => n.endsWith("_test.ts"))
    .filter((n) => !checkText.includes(`"hune/${n}"`))
    .sort();
}

/** The gate's items, by category, from the health findings. */
export function gateItems(
  findings: Finding[],
  orphans: string[],
): Map<string, Item[]> {
  const out = new Map<string, Item[]>(CATEGORIES.map((c) => [c.key, []]));
  const push = (cat: string, key: string, where: string) =>
    out.get(cat)!.push({ key, where });
  for (const f of findings) {
    const e0 = f.evidence[0];
    if (f.analysis === "cycles") {
      push(
        "cycles",
        f.evidence.map((e) => short(e.path)).sort().join(" + "),
        f.detail,
      );
    } else if (f.analysis === "prefs") {
      const undef = /^(\S+) is (?:written and )?read but has no default$/
        .exec(f.title);
      const twice = /^(\S+) is set twice in (.+)$/.exec(f.title);
      const files = /^(\S+) is set in \d+ files with different values$/.exec(
        f.title,
      );
      if (undef) push("pref-undefined", undef[1], at(e0));
      else if (twice) {
        push("pref-conflict", `${twice[1]} @ ${twice[2]}`, at(f.evidence[1]));
      } else if (files) {
        push("pref-conflict", files[1], f.evidence.map(at).join(", "));
      } else if (/without a reason comment$/.test(f.title)) {
        for (const e of f.evidence) {
          push("pref-no-reason", `${short(e.path)}: ${e.text}`, at(e));
        }
      }
    } else if (f.analysis === "docs-drift" && f.severity === "B") {
      const doc = e0.path;
      if (!/^gecko\/docs\/|(^|\/)README\.md$/.test(doc)) continue;
      for (const e of f.evidence) {
        push("doc-path", `${short(doc)}: ${e.text}`, at(e));
      }
    } else if (f.analysis === "drift") {
      const lists = /^TOUCHED\.md lists (.+), which does not exist$/.exec(
        f.title,
      );
      if (lists) push("touched-stale", lists[1], at(e0));
      else if (/names Hune but is not in TOUCHED\.md$/.test(f.title)) {
        push("floorp-untracked", short(e0.path), at(e0));
      } else if (/outside TOUCHED\.md's rename rows$/.test(f.title)) {
        for (const e of f.evidence) {
          push("floorp-untracked", short(e.path), at(e));
        }
      }
    } else if (f.analysis === "listeners") {
      push("listeners", f.title, at(e0));
    } else if (f.analysis === "css-perf") {
      const n = /: (\d+) :has\(\) selectors?$/.exec(f.title);
      if (n) {
        for (const e of f.evidence) {
          push("css-has", `${short(e.path)}: ${e.text}`, at(e));
        }
      }
    } else if (f.analysis === "size" && /#/.test(f.title)) {
      push("long-functions", f.title, at(e0));
    }
  }
  for (const o of orphans) {
    push("host-test-orphan", `hune/${o}`, `gecko/hune/${o}`);
  }
  for (const [k, items] of out) {
    const seen = new Set<string>();
    out.set(
      k,
      items.filter((i) => !seen.has(i.key) && seen.add(i.key))
        .sort((a, b) => a.key.localeCompare(b.key)),
    );
  }
  return out;
}

export interface Allow {
  category: string;
  item: string;
  reason: string;
  issue: number;
}

export interface Baseline {
  note: string;
  categories: Record<string, { count: number; items: string[] }>;
  allow: Allow[];
}

export interface GateResult {
  added: Map<string, Item[]>;
  fixed: Map<string, string[]>;
  warnings: Map<string, Item[]>;
  counts: Record<string, number>;
}

/** New and fixed items of the gated categories against a baseline. */
export function compare(
  items: Map<string, Item[]>,
  base: Baseline,
): GateResult {
  const added = new Map<string, Item[]>();
  const fixed = new Map<string, string[]>();
  const warnings = new Map<string, Item[]>();
  const counts: Record<string, number> = {};
  for (const cat of CATEGORIES) {
    const now = items.get(cat.key) ?? [];
    counts[cat.key] = now.length;
    if (!cat.gated) {
      warnings.set(cat.key, now);
      continue;
    }
    const was = new Set(base.categories[cat.key]?.items ?? []);
    const allowed = new Set(
      base.allow.filter((a) => a.category === cat.key).map((a) => a.item),
    );
    const extra = now.filter((i) => !was.has(i.key) && !allowed.has(i.key));
    if (extra.length) added.set(cat.key, extra);
    const keys = new Set(now.map((i) => i.key));
    const gone = [...was].filter((k) => !keys.has(k));
    if (gone.length) fixed.set(cat.key, gone);
  }
  return { added, fixed, warnings, counts };
}

/** The baseline for the current items: only ever lower than `base`. */
export function lowered(
  items: Map<string, Item[]>,
  base: Baseline,
): Baseline {
  const r = compare(items, base);
  if (r.added.size) {
    throw new Error(
      "new items: the baseline is never raised (fix them, or --allow each with a reason and an issue)",
    );
  }
  const categories: Baseline["categories"] = {};
  for (const cat of CATEGORIES.filter((c) => c.gated)) {
    const allowed = new Set(
      base.allow.filter((a) => a.category === cat.key).map((a) => a.item),
    );
    const keep = (items.get(cat.key) ?? []).map((i) => i.key).filter((k) =>
      !allowed.has(k)
    );
    categories[cat.key] = { count: keep.length, items: keep };
  }
  const present = (a: Allow) =>
    (items.get(a.category) ?? []).some((i) => i.key === a.item);
  return { note: base.note, categories, allow: base.allow.filter(present) };
}

export function report(r: GateResult): string[] {
  const out: string[] = [];
  for (const cat of CATEGORIES) {
    const a = r.added.get(cat.key);
    if (!a) continue;
    out.push(`NEW ${cat.title}: ${a.length}`);
    for (const i of a) out.push(`  ${i.where}  ${i.key}`);
    out.push(`  fix: ${cat.fix}`);
  }
  return out;
}

export const BASELINE = new URL("./health-baseline.json", import.meta.url);

export async function currentItems(
  root: string,
  map?: CodeMap,
): Promise<Map<string, Item[]>> {
  map ??= await buildMap(root, { issues: [] });
  const input = await healthInputs(root, map, false);
  // A sparse checkout (the checks job has gecko/ and .github/ only) still
  // knows every path of the commit through git.
  let tracked: Set<string> | null = null;
  const onDisk = input.exists;
  input.exists = (p) => {
    if (onDisk(p)) return true;
    if (!tracked) {
      try {
        const r = new Deno.Command("git", {
          args: ["-C", root, "ls-tree", "-r", "--name-only", "HEAD"],
          stdout: "piped",
          stderr: "null",
        }).outputSync();
        const names = new TextDecoder().decode(r.stdout).split("\n");
        tracked = new Set(names);
        for (const n of names) {
          const parts = n.split("/");
          for (let i = 1; i < parts.length; i++) {
            tracked.add(parts.slice(0, i).join("/"));
          }
        }
      } catch {
        tracked = new Set();
      }
    }
    return tracked.has(p.replace(/\/$/, ""));
  };
  const h = analyse(
    input,
    new Set([
      "prefs",
      "cycles",
      "drift",
      "docs-drift",
      "listeners",
      "css-perf",
      "size",
    ]),
  );
  const hune = path.join(root, "gecko/hune");
  const orphans = orphanHostTests(
    hune,
    await Deno.readTextFile(path.join(hune, "check.ts")),
  );
  return gateItems(h.findings, orphans);
}

function flag(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

if (import.meta.main) {
  const started = performance.now();
  const root = path.resolve(
    path.fromFileUrl(new URL("../..", import.meta.url)),
  );
  const items = await currentItems(root);
  const file = flag("--baseline") ?? path.fromFileUrl(BASELINE);
  if (Deno.args.includes("--init")) {
    // Once, on main: what main holds today becomes the ceiling.
    const categories: Baseline["categories"] = {};
    for (const cat of CATEGORIES.filter((c) => c.gated)) {
      const keys = (items.get(cat.key) ?? []).map((i) => i.key);
      categories[cat.key] = { count: keys.length, items: keys };
    }
    const note =
      "Code health ratchet (hune/health-gate.ts, docs/ci-rules.md): the items main holds. Lowered by --update, never raised; a new item needs an `allow` entry with a reason and an issue.";
    await Deno.writeTextFile(
      file,
      JSON.stringify({ note, categories, allow: [] }, null, 2) + "\n",
    );
    console.log(`baseline written: ${file}`);
    Deno.exit(0);
  }
  const base: Baseline = JSON.parse(await Deno.readTextFile(file));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);

  if (Deno.args.includes("--allow")) {
    const [category, item] = (flag("--allow") ?? "").split("|");
    const reason = flag("--reason") ?? "";
    const issue = Number(flag("--issue"));
    if (!category || !item || !reason || !Number.isInteger(issue) || !issue) {
      console.error(
        'usage: --allow "<category>|<item>" --reason "<why>" --issue <number>',
      );
      Deno.exit(2);
    }
    if (!(items.get(category) ?? []).some((i) => i.key === item)) {
      console.error(`no current item "${item}" in ${category}`);
      Deno.exit(2);
    }
    base.allow.push({ category, item, reason, issue });
    await Deno.writeTextFile(file, JSON.stringify(base, null, 2) + "\n");
    console.log(`allowed in ${category}: ${item} (#${issue})`);
    Deno.exit(0);
  }

  if (Deno.args.includes("--update")) {
    const r = compare(items, base);
    if (r.added.size) {
      console.log(report(r).join("\n"));
      console.log(
        "\nthe baseline is never raised: fix these, or accept one with --allow and an issue",
      );
      Deno.exit(1);
    }
    const next = lowered(items, base);
    await Deno.writeTextFile(file, JSON.stringify(next, null, 2) + "\n");
    for (const [k, v] of Object.entries(next.categories)) {
      const was = base.categories[k]?.count ?? 0;
      if (was !== v.count) console.log(`${k}: ${was} -> ${v.count}`);
    }
    console.log(`baseline written (${seconds} s)`);
    Deno.exit(0);
  }

  const r = compare(items, base);
  if (Deno.args.includes("--json")) {
    console.log(JSON.stringify({
      counts: r.counts,
      added: Object.fromEntries(r.added),
      fixed: Object.fromEntries(r.fixed),
      warnings: Object.fromEntries(
        [...r.warnings].map(([k, v]) => [k, v.length]),
      ),
    }));
    Deno.exit(0);
  }
  const lines = [`code health gate (${seconds} s)`];
  for (const cat of CATEGORIES) {
    const was = cat.gated ? base.categories[cat.key]?.count ?? 0 : null;
    lines.push(
      `  ${cat.gated ? "gate" : "warn"} ${cat.key}: ${r.counts[cat.key]}${
        was === null ? "" : ` (baseline ${was})`
      }`,
    );
  }
  if (r.fixed.size) {
    lines.push(
      `fixed since the baseline: ${
        [...r.fixed].map(([k, v]) => `${k} ${v.length}`).join(", ")
      } (lower it: deno task health:gate --update)`,
    );
  }
  console.log(lines.join("\n"));
  const summaryFile = Deno.env.get("GITHUB_STEP_SUMMARY");
  if (summaryFile) {
    const md = [
      "### Code health",
      "",
      "| Category | Now | Baseline |",
      "| --- | --- | --- |",
    ];
    for (const cat of CATEGORIES) {
      md.push(
        `| ${cat.title} | ${r.counts[cat.key]} | ${
          cat.gated ? base.categories[cat.key]?.count ?? 0 : "warning only"
        } |`,
      );
    }
    md.push("");
    for (const [k, v] of r.warnings) {
      if (!v.length) continue;
      md.push(`<details><summary>${k}: ${v.length}</summary>`, "");
      for (const i of v.slice(0, 40)) md.push(`- \`${i.where}\` ${i.key}`);
      md.push("", "</details>");
    }
    await Deno.writeTextFile(summaryFile, md.join("\n") + "\n", {
      append: true,
    });
  }
  if (r.added.size) {
    console.log("\n" + report(r).join("\n"));
    console.log(
      '\nAn item that must stay: deno task health:gate --allow "<category>|<item>" --reason "..." --issue <n>',
    );
    Deno.exit(1);
  }
  console.log("no new finding");
}
