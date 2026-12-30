// SPDX-License-Identifier: MPL-2.0
//
// Every workflow of .github/workflows read with a YAML parser, and the
// mistakes that turned runs red for nothing (gecko/docs/ci-rules.md):
//
// - a file GitHub cannot read: a run with no job, red in 0 s, on any push
//   (release-semiauto, run 49032712485: ": " in a plain `run:` line);
// - a job reading a file of an artifact it never downloads (the first real
//   release stopped at "Sign the manifest": _dist/notes/tag-message.txt,
//   run 49024248536);
// - `needs` naming a job that does not exist, or a cycle;
// - an output read from a job or a step that does not set it;
// - a cache saved by a failed job (the `@chakra-ui/react` first runs on
//   main): Deno's cache is restored, then saved by green jobs only;
// - the triggers of ci-rules.md: no heavy Windows workflow on pushes to
//   other branches than main and release/*, checks on every push,
//   superseded runs cancelled.
//
//   deno test -A hune/workflows_test.ts

import { assert, assertEquals } from "@std/assert";
import { parse } from "@std/yaml";
import { orphanHostTests } from "./health-gate.ts";

const DIR = new URL("../../.github/workflows/", import.meta.url);

// deno-lint-ignore no-explicit-any
type Y = any;

export interface Workflow {
  file: string;
  text: string;
  doc: Y;
}

function load(): Workflow[] {
  return [...Deno.readDirSync(DIR)]
    .filter((e) => e.isFile && /\.ya?ml$/.test(e.name))
    .map((e) => e.name)
    .sort()
    .map((file) => {
      const text = Deno.readTextFileSync(new URL(file, DIR))
        .replaceAll("\r\n", "\n");
      return { file, text, doc: parse(text) };
    });
}

/** Plain (unquoted, not block) `run:` lines that YAML reads wrongly. */
export function plainRunPitfalls(text: string): string[] {
  const out: string[] = [];
  text.split("\n").forEach((line, i) => {
    const m = /^\s*(?:- )?run:[ \t]+(.+)$/.exec(line);
    if (!m) return;
    const v = m[1];
    if (/^[|>]/.test(v) || /^["']/.test(v)) return;
    if (/: /.test(v) || v.endsWith(":")) {
      out.push(`line ${i + 1}: ": " in a plain run: line (use a | block)`);
    }
    if (/\s#/.test(v)) {
      out.push(
        `line ${i + 1}: " #" starts a YAML comment in a plain run: line`,
      );
    }
  });
  return out;
}

const DIST = /(?:gecko\/)?_dist\/[A-Za-z0-9_.-]+/g;

/** `_dist/<dir>` named in a text, without the gecko/ prefix. */
function distDirs(text: string): string[] {
  return [
    ...new Set(
      [...text.matchAll(DIST)].map((m) => m[0].replace(/^gecko\//, "")),
    ),
  ];
}

function isAction(step: Y, name: string): boolean {
  return typeof step.uses === "string" && step.uses.startsWith(name);
}

/**
 * Jobs that read a `_dist/<dir>` which another job of the workflow fills
 * from an artifact, without downloading it, uploading it or writing into it
 * themselves.
 */
export function missingDownloads(doc: Y): string[] {
  const jobs: Record<string, Y> = doc.jobs ?? {};
  const fromArtifact = new Set<string>();
  for (const job of Object.values(jobs)) {
    for (const step of job.steps ?? []) {
      if (isAction(step, "actions/download-artifact")) {
        for (const d of distDirs(String(step.with?.path ?? ""))) {
          fromArtifact.add(d);
        }
      }
    }
  }
  const out: string[] = [];
  for (const [id, job] of Object.entries(jobs)) {
    const steps: Y[] = job.steps ?? [];
    const has = new Set<string>();
    for (const step of steps) {
      if (
        isAction(step, "actions/download-artifact") ||
        isAction(step, "actions/upload-artifact") ||
        isAction(step, "actions/cache")
      ) {
        for (const d of distDirs(String(step.with?.path ?? ""))) has.add(d);
      }
      const run = String(step.run ?? "");
      // Written by the job itself: mkdir, a redirection, mv, cp, --out.
      for (
        const m of run.matchAll(
          /(?:mkdir -p|>|mv \S+|cp(?: -r)? \S+|--out|-o|-Out|-D)\s+"?((?:gecko\/)?_dist\/[A-Za-z0-9_.-]+)/g,
        )
      ) {
        has.add(m[1].replace(/^gecko\//, ""));
      }
    }
    for (const step of steps) {
      if (!step.run) continue;
      for (const d of distDirs(String(step.run))) {
        if (fromArtifact.has(d) && !has.has(d)) {
          out.push(
            `${id}: reads ${d} (an artifact's folder in this workflow) but neither downloads nor writes it`,
          );
        }
      }
    }
  }
  return [...new Set(out)];
}

/** `needs` naming unknown jobs, and cycles. */
export function needsFaults(doc: Y): string[] {
  const jobs: Record<string, Y> = doc.jobs ?? {};
  const needs = (j: Y): string[] =>
    j.needs === undefined ? [] : [j.needs].flat().map(String);
  const out: string[] = [];
  for (const [id, job] of Object.entries(jobs)) {
    for (const n of needs(job)) {
      if (!(n in jobs)) out.push(`${id}: needs unknown job ${n}`);
    }
  }
  const state = new Map<string, number>();
  const visit = (id: string, trail: string[]): void => {
    if (state.get(id) === 2 || !(id in jobs)) return;
    if (state.get(id) === 1) {
      out.push(`needs cycle: ${[...trail, id].join(" -> ")}`);
      return;
    }
    state.set(id, 1);
    for (const n of needs(jobs[id])) visit(n, [...trail, id]);
    state.set(id, 2);
  };
  for (const id of Object.keys(jobs)) visit(id, []);
  return out;
}

/** Outputs read from jobs or steps that do not set them. */
export function outputFaults(doc: Y): string[] {
  const jobs: Record<string, Y> = doc.jobs ?? {};
  const out: string[] = [];
  for (const [id, job] of Object.entries(jobs)) {
    const direct = job.needs === undefined
      ? []
      : [job.needs].flat().map(String);
    const text = JSON.stringify(job);
    for (
      const m of text.matchAll(
        /needs\.([A-Za-z0-9_-]+)\.outputs\.([A-Za-z0-9_-]+)/g,
      )
    ) {
      const [, from, name] = m;
      if (!direct.includes(from)) {
        out.push(`${id}: reads needs.${from} without needing ${from}`);
      } else if (!jobs[from]?.uses && !(name in (jobs[from]?.outputs ?? {}))) {
        out.push(`${id}: ${from} has no output ${name}`);
      }
    }
    const steps: Y[] = job.steps ?? [];
    for (
      const m of text.matchAll(
        /steps\.([A-Za-z0-9_-]+)\.(outputs|outcome|conclusion)(?:\.([A-Za-z0-9_-]+))?/g,
      )
    ) {
      const [, sid, kind, name] = m;
      const step = steps.find((s) => s.id === sid);
      if (!step) {
        out.push(`${id}: reads steps.${sid} but no step has that id`);
        continue;
      }
      // Checked when the step writes GITHUB_OUTPUT itself (a script it
      // runs may write it too: not read here).
      const run = String(step.run ?? "");
      if (
        kind === "outputs" && name && !step.uses && /GITHUB_OUTPUT/.test(run)
      ) {
        if (!new RegExp(`\\b${name}(=|<<)`).test(run)) {
          out.push(`${id}: step ${sid} never writes ${name}= to GITHUB_OUTPUT`);
        }
      }
    }
  }
  return out;
}

const workflows = load();
const byFile = (f: string) => workflows.find((w) => w.file === f)!;

Deno.test("workflows: each one parses, has triggers and jobs", () => {
  const faults: string[] = [];
  for (const w of workflows) {
    if (!w.doc?.on) faults.push(`${w.file}: no on:`);
    const jobs = w.doc?.jobs ?? {};
    if (!Object.keys(jobs).length) faults.push(`${w.file}: no job`);
    for (const [id, job] of Object.entries(jobs) as [string, Y][]) {
      if (!job["runs-on"] && !job.uses) {
        faults.push(`${w.file}: ${id} has neither runs-on nor uses`);
      }
      if (job["runs-on"] && !(job.steps ?? []).length) {
        faults.push(`${w.file}: ${id} has no step`);
      }
    }
  }
  assertEquals(faults, []);
});

Deno.test("workflows: no plain run: line that YAML reads wrongly", () => {
  const faults = workflows.flatMap((w) =>
    plainRunPitfalls(w.text).map((f) => `${w.file} ${f}`)
  );
  assertEquals(faults, []);
});

Deno.test("workflows: needs, outputs and artifacts hold together", () => {
  const faults = workflows.flatMap((w) =>
    [...needsFaults(w.doc), ...outputFaults(w.doc), ...missingDownloads(w.doc)]
      .map((f) => `${w.file}: ${f}`)
  );
  assertEquals(faults, []);
});

Deno.test("workflows: the checks catch the faults that turned runs red", () => {
  // release-semiauto, run 49032712485.
  const bad = `jobs:
  a:
    steps:
      - name: Approved
        run: echo "### Hune approved (patch release): the release job can run." >> "$GITHUB_STEP_SUMMARY"
`;
  assertEquals(plainRunPitfalls(bad).length, 1);
  let threw = false;
  try {
    parse(bad);
  } catch {
    threw = true;
  }
  assert(threw, "the YAML parser refuses it too");
  assertEquals(plainRunPitfalls(`      - run: |\n          echo "a: b"\n`), []);
  // The first real release, run 49024248536.
  const release = parse(`
on: push
jobs:
  build:
    runs-on: windows-latest
    steps:
      - uses: actions/download-artifact@v4
        with: { name: release-notes, path: gecko/_dist/notes }
      - run: cat _dist/notes/notes.md
  release:
    needs: build
    runs-on: windows-latest
    steps:
      - run: deno run -A hune/release.ts sign body.json --notes _dist/notes/tag-message.txt
`);
  assertEquals(missingDownloads(release), [
    "release: reads _dist/notes (an artifact's folder in this workflow) but neither downloads nor writes it",
  ]);
  const cycle = parse(`
jobs:
  a: { needs: b, runs-on: x, steps: [{ run: "true" }] }
  b: { needs: [a, c], runs-on: x, steps: [{ run: "true" }] }
`);
  assertEquals(needsFaults(cycle).length, 2);
  const outputs = parse(`
jobs:
  a:
    runs-on: x
    outputs: { exe: "\${{ steps.setup.outputs.exe }}" }
    steps:
      - id: setup
        run: echo "zip=1" >> "$GITHUB_OUTPUT"
  b:
    runs-on: x
    steps:
      - run: echo "\${{ needs.a.outputs.exe }} \${{ steps.none.outcome }}"
`);
  assertEquals(outputFaults(outputs), [
    "a: step setup never writes exe= to GITHUB_OUTPUT",
    "b: reads needs.a without needing a",
    "b: reads steps.none but no step has that id",
  ]);
});

Deno.test("workflows: Deno's cache is saved by green jobs only", () => {
  const faults: string[] = [];
  for (const w of workflows) {
    for (const [id, job] of Object.entries(w.doc.jobs ?? {}) as [string, Y][]) {
      for (const step of job.steps ?? []) {
        if (isAction(step, "denoland/setup-deno") && step.with?.cache) {
          faults.push(
            `${w.file}: ${id}: setup-deno's cache is saved even by a failed job`,
          );
        }
        if (isAction(step, "actions/cache/save")) {
          if (!/success\(\)/.test(String(step.if ?? ""))) {
            faults.push(`${w.file}: ${id}: cache saved without success()`);
          }
        }
      }
    }
  }
  assertEquals(faults, []);
});

/**
 * Cache paths actions/cache refuses ("Relative pathing '.' and '..' is not
 * allowed"): it then warns, restores nothing and saves nothing, and the run
 * stays green. `${{ env.X }}` is read from the workflow's and the job's env.
 */
export function cachePathFaults(doc: Y): string[] {
  const out: string[] = [];
  for (const [id, job] of Object.entries(doc.jobs ?? {}) as [string, Y][]) {
    const env = { ...(doc.env ?? {}), ...(job.env ?? {}) };
    for (const step of job.steps ?? []) {
      if (!isAction(step, "actions/cache")) continue;
      const raw = String(step.with?.path ?? "").replace(
        /\$\{\{\s*env\.(\w+)\s*\}\}/g,
        (_, k) => String(env[k] ?? ""),
      );
      for (const p of raw.split("\n").map((l) => l.trim()).filter(Boolean)) {
        if (p.split(/[\\/]/).some((s) => s === "." || s === "..")) {
          out.push(`${id}: cache path ${p} has a "." or ".." segment`);
        }
      }
    }
  }
  return out;
}

Deno.test("cachePathFaults: finds the path actions/cache refuses", () => {
  const doc = parse(`
env:
  DENO_DIR: \${{ github.workspace }}/../deno-dir
jobs:
  a:
    runs-on: x
    steps:
      - uses: actions/cache/restore@v6
        with:
          path: \${{ env.DENO_DIR }}
      - uses: actions/cache@v6
        with:
          path: |
            gecko/_dist/hune-cache
            ./gecko/_tools
  b:
    runs-on: x
    env:
      DENO_DIR: \${{ github.workspace }}-deno
    steps:
      - uses: actions/cache/save@v6
        with:
          path: \${{ env.DENO_DIR }}
`);
  assertEquals(cachePathFaults(doc), [
    'a: cache path ${{ github.workspace }}/../deno-dir has a "." or ".." segment',
    'a: cache path ./gecko/_tools has a "." or ".." segment',
  ]);
});

Deno.test("workflows: every cache path is one actions/cache accepts", () => {
  const faults = workflows
    .flatMap((w) => cachePathFaults(w.doc).map((f) => `${w.file}: ${f}`));
  assertEquals(faults, []);
});

const HEAVY = [
  "hune-gecko-windows.yml",
  "hune-gecko-linux.yml",
  "hune-gecko-test.yml",
  "hune-gecko-nightly.yml",
  "hune-gecko-pr-qa.yml",
  "hune-bench.yml",
  "release.yml",
];

Deno.test("workflows: a push to another branch starts no heavy run", () => {
  for (const file of HEAVY) {
    const push = byFile(file).doc.on?.push;
    if (!push) continue;
    const branches: string[] = push.branches ?? [];
    const tags: string[] = push.tags ?? [];
    assert(
      branches.length || tags.length,
      `${file}: push on every branch`,
    );
    for (const b of branches) {
      assert(
        b === "main" || b.startsWith("release/"),
        `${file}: push on ${b}`,
      );
    }
  }
  // ...but every merge into main builds, installs and smoke-tests the
  // package (a release needs it).
  const portable = byFile("hune-gecko-windows.yml").doc.on.push;
  assert(portable.branches.includes("main"), "portable on main");
  assert(portable.paths.includes("gecko/**"), "portable on any gecko change");
  const pr = byFile("hune-gecko-pr-qa.yml").doc;
  for (const job of Object.values(pr.jobs) as Y[]) {
    assert(String(job.if).includes("draft"), "PR passes skip drafts");
  }
});

Deno.test("workflows: checks run on every push, heavy runs cancel superseded ones", () => {
  const checks = byFile("hune-gecko-checks.yml").doc;
  assertEquals(checks.on.push.branches, ["**"]);
  assert(checks.concurrency?.["cancel-in-progress"]);
  for (
    const file of [
      "hune-gecko-checks.yml",
      "hune-gecko-windows.yml",
      "hune-gecko-linux.yml",
      "hune-gecko-test.yml",
    ]
  ) {
    const c = byFile(file).doc.concurrency;
    assert(c?.group && c["cancel-in-progress"] === true, file);
  }
});

Deno.test("check.ts runs every unit test file of hune/", () => {
  const check = Deno.readTextFileSync(new URL("./check.ts", import.meta.url));
  const orphans = orphanHostTests(new URL("./", import.meta.url), check);
  assertEquals(orphans, [], "add them to the steps of hune/check.ts");
});

Deno.test("workflows: the code map shortens only what a pull request asks for", () => {
  // qa:smoke runs the checks of the change, qa:full everything.
  const pr = byFile("hune-gecko-pr-qa.yml").doc.jobs;
  assertEquals(pr.smoke.with.qa_preset, "affected");
  assertEquals(pr.full.with.qa_preset, undefined);
  // Nothing a push or a schedule starts asks for `affected`.
  for (const w of workflows) {
    if (w.file === "hune-gecko-pr-qa.yml" || w.file === "hune-gecko-test.yml") {
      continue;
    }
    assert(!/qa_preset:\s*affected/.test(w.text), w.file);
  }
  // The comment: same-repository pull requests, a read-only checkout, no
  // secret, pinned actions, one write permission.
  const map = byFile("pr-map.yml");
  assertEquals(map.doc.permissions, {
    contents: "read",
    "pull-requests": "write",
  });
  assert(
    String(map.doc.jobs.map.if).includes(
      "head.repo.full_name == github.repository",
    ),
  );
  assert(!map.text.includes("secrets."), "no secret");
  for (const step of map.doc.jobs.map.steps as Y[]) {
    if (step.uses) assert(/@[0-9a-f]{40}$/.test(step.uses), step.uses);
  }
  // The cheap gate runs the health ratchet.
  const checks = byFile("hune-gecko-checks.yml").doc.jobs.checks.steps as Y[];
  assert(checks.some((s) => String(s.run).includes("health:gate")));
});

Deno.test("workflows: every workflow file is in the audit of ci-rules.md", () => {
  const rules = Deno.readTextFileSync(
    new URL("../docs/ci-rules.md", import.meta.url),
  );
  const audit = rules.slice(rules.indexOf("## Workflow audit"));
  const missing = workflows.map((w) => w.file).filter((f) =>
    !audit.includes("`" + f + "`")
  );
  assertEquals(missing, [], "add a row to the workflow audit in ci-rules.md");
  // The ruleset's required checks are jobs of the checks workflow: keep them.
  const jobs = byFile("hune-gecko-checks.yml").doc.jobs;
  assertEquals(jobs.checks.name, "checks (${{ matrix.name }})");
});

Deno.test("workflows: a pull request that only changes docs still gets the required checks", () => {
  const checks = byFile("hune-gecko-checks.yml").doc;
  const twin = byFile("hune-gecko-checks-docs.yml").doc;
  assertEquals(
    twin.on.pull_request["paths-ignore"],
    checks.on.pull_request.paths,
  );
  assertEquals(twin.on.pull_request.branches, checks.on.pull_request.branches);
  assert(!twin.on.push, "the twin only answers pull requests");
  // The ruleset requires exactly these two names.
  assertEquals(
    Object.values(twin.jobs).map((j: Y) => j.name).sort(),
    ["checks (linux)", "checks (windows)"],
  );
  for (const j of Object.values(twin.jobs) as Y[]) {
    assert(!JSON.stringify(j).includes("checkout"), "it builds nothing");
    assert(
      JSON.stringify(j).includes("hune-gecko-checks.yml"),
      "it copies the real result",
    );
  }
});

Deno.test("workflows: check.ts runs once per commit on Windows", () => {
  const w = byFile("hune-gecko-windows.yml").doc;
  const runsCheck = (job: Y) =>
    (job.steps ?? []).some((s: Y) => /hune\/check\.ts/.test(s.run ?? ""));
  assert(
    !runsCheck(w.jobs["windows-portable"]),
    "the package job does not run check.ts",
  );
  // The fallback runs only when no checks run finished on the commit.
  assertEquals(w.jobs.check.needs, "checks-gate");
  assert(String(w.jobs.check.if).includes("covered"));
  assert(runsCheck(w.jobs.check));
  // The gate fails with the checks run: no continue-on-error anywhere.
  assert(!JSON.stringify(w.jobs["checks-gate"]).includes("continue-on-error"));
  assertEquals(w.jobs["checks-gate"].permissions.actions, "read");
});

Deno.test("workflows: the test pass runs check.ts only when the checks run did not (#263)", () => {
  const test = byFile("hune-gecko-test.yml").doc.jobs;
  const windows = byFile("hune-gecko-windows.yml").doc.jobs;
  assertEquals(test.check.needs, "checks-gate");
  assert(String(test.check.if).includes("covered"));
  // One gate, the same steps in both workflows.
  assertEquals(test["checks-gate"].steps, windows["checks-gate"].steps);
  assert(test["qa-merge"].needs.includes("checks-gate"));
  // A called workflow cannot read more than its caller grants.
  for (const w of workflows) {
    for (const job of Object.values(w.doc.jobs) as Y[]) {
      if (job.uses !== "./.github/workflows/hune-gecko-test.yml") continue;
      assertEquals(job.permissions?.actions, "read", w.file);
    }
  }
});
