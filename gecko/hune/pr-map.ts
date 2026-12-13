// SPDX-License-Identifier: MPL-2.0
//
// The code map's comment on a pull request (.github/workflows/pr-map.yml):
// areas touched, changed files with their dependents, the QA checks that
// cover them (hune/qa-affected.ts, what the label qa:smoke runs), prefs
// touched, Floorp files changed outside TOUCHED.md, open issues that name
// the files, and the code health against main's baseline
// (hune/health-gate.ts). At most MAX_LINES lines; details fold.
//
//   deno run -A hune/pr-map.ts --base <ref> [--issues issues.json]
//                              [--baseline main-baseline.json]

import * as path from "@std/path";
import { buildMap, type CodeMap, type Issue } from "./codemap.ts";
import { touchedPatterns } from "./codemap-health.ts";
import {
  type Baseline,
  CATEGORIES,
  compare,
  currentItems,
  type GateResult,
} from "./health-gate.ts";
import { type Affected, affected, changeSet } from "./qa-affected.ts";

export const MARKER = "<!-- hune-pr-map -->";
export const MAX_LINES = 40;

export interface PrMapInput {
  map: CodeMap;
  changed: string[];
  a: Affected;
  health?: GateResult;
}

/** Floorp files of the change that no TOUCHED.md row covers. */
export function untouchedFloorp(map: CodeMap, changed: string[]): string[] {
  const text = map.files.get("gecko/hune/TOUCHED.md")?.text ?? "";
  const pats = touchedPatterns(text);
  return changed.filter((p) =>
    /^gecko\//.test(p) &&
    !/^gecko\/(hune\/|docs\/|browser-features\/chrome\/common\/hune-)/.test(
      p,
    ) &&
    !/\.md$|^gecko\/[^/]+$/.test(p) &&
    !pats.some((x) => x.re.test(p))
  );
}

const code = (s: string) => `\`${s.replaceAll("`", "'")}\``;
const short = (p: string) => p.replace(/^gecko\//, "");

export function render(input: PrMapInput): string {
  const { map, changed, a, health } = input;
  const areas = [
    ...new Set(
      a.files.map((f) => f.area).filter((x) => x !== "-" && x !== "docs"),
    ),
  ].sort();
  const issues = new Set<number>();
  for (const p of changed) {
    for (const n of map.issues.get(p) ?? []) issues.add(n);
  }
  const outside = untouchedFloorp(map, changed);
  const head: string[] = [
    MARKER,
    "### Code map of this pull request",
    "",
    `**Areas:** ${areas.length ? areas.join(", ") : "none of the map"}`,
    a.full
      ? `**QA:** the full run, ${a.total} checks (${
        a.reasons.slice(0, 2).join("; ")
      }${a.reasons.length > 2 ? `; ${a.reasons.length - 2} more` : ""})`
      : `**QA:** ${a.checks.length} of ${a.total} checks (\`qa_preset=affected\`, label \`qa:smoke\`)`,
    `**Prefs touched:** ${
      a.prefs.length ? a.prefs.map(code).join(", ") : "none"
    }`,
  ];
  if (health) {
    const added = [...health.added].flatMap(([k, v]) =>
      v.map((i) => `${k}: ${i.where} ${i.key}`)
    );
    const fixed = [...health.fixed].reduce((s, [, v]) => s + v.length, 0);
    head.push(
      `**Health vs main:** ${
        added.length
          ? `${added.length} new finding(s), the checks job fails (\`deno task health:gate\`)`
          : "no new finding"
      }${fixed ? `, ${fixed} fixed (lower the baseline: \`--update\`)` : ""}`,
    );
    for (const l of added.slice(0, 5)) head.push(`- ${code(l)}`);
    if (added.length > 5) head.push(`- and ${added.length - 5} more`);
  }
  if (outside.length) {
    head.push(
      `**Floorp files outside TOUCHED.md:** ${
        outside.slice(0, 6).map((p) => code(short(p))).join(", ")
      }${outside.length > 6 ? ` and ${outside.length - 6} more` : ""}`,
    );
  }
  if (issues.size) {
    head.push(
      `**Open issues naming these files:** ${
        [...issues].sort((x, y) => x - y).slice(0, 12).map((n) => `#${n}`)
          .join(", ")
      }`,
    );
  }
  const checks = [
    "",
    `<details><summary>Checks (${a.checks.length})</summary>`,
    "",
    a.full
      ? "Every check of `hune/qa-presets.ts` (`ALL_CHECKS`)."
      : a.checks.join(", "),
    "",
    "</details>",
  ];
  const filesHead = [
    "",
    `<details><summary>Files (${a.files.length}), their dependents and checks</summary>`,
    "",
    "| File | Area | Used by | Checks |",
    "| --- | --- | --- | --- |",
  ];
  const filesTail = ["", "</details>"];
  const room = MAX_LINES - head.length - checks.length - filesHead.length -
    filesTail.length - 1;
  const sorted = [...a.files].sort((x, y) =>
    y.fanIn - x.fanIn || x.path.localeCompare(y.path)
  );
  const rows = sorted.slice(0, Math.max(0, room)).map((f) =>
    `| ${code(short(f.path))} | ${f.area} | ${f.fanIn} | ${
      f.why.startsWith("full:")
        ? f.why
        : f.checks.length > 6
        ? `${f.checks.slice(0, 6).join(", ")} +${f.checks.length - 6}`
        : f.checks.join(", ") || "-"
    } |`
  );
  if (sorted.length > rows.length) {
    rows[rows.length - 1] = `| and ${
      sorted.length - rows.length + 1
    } more | | | |`;
  }
  return [...head, ...filesHead, ...rows, ...filesTail, ...checks].join("\n") +
    "\n";
}

function flag(name: string): string | undefined {
  const i = Deno.args.indexOf(name);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}

if (import.meta.main) {
  const root = path.resolve(
    path.fromFileUrl(new URL("../..", import.meta.url)),
  );
  const base = flag("--base") ?? "origin/main";
  const issues: Issue[] = flag("--issues")
    ? JSON.parse(await Deno.readTextFile(flag("--issues")!))
    : [];
  const map = await buildMap(root, { issues });
  const cs = changeSet(root, base, "HEAD");
  const a = affected(map, cs.paths, cs.prefNames);
  let health: GateResult | undefined;
  if (flag("--baseline")) {
    const b: Baseline = JSON.parse(
      await Deno.readTextFile(flag("--baseline")!),
    );
    b.allow ??= [];
    for (const c of CATEGORIES) b.categories[c.key] ??= { count: 0, items: [] };
    health = compare(await currentItems(root, map), b);
  }
  console.log(render({ map, changed: cs.paths, a, health }).trimEnd());
}
