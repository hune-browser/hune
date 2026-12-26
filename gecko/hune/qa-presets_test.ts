// SPDX-License-Identifier: MPL-2.0
import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  ALL_CHECKS,
  NAMED_ONLY,
  plan,
  presetChecks,
  PRESETS,
  selectChecks,
  shardCount,
} from "./qa-presets.ts";
import { shardChecks } from "./qa-shard.ts";
import {
  afterRetry,
  type CheckResult,
  measuredWeights,
  mergeReport,
  summaryMarkdown,
} from "./qa-core.ts";

Deno.test("presets: ALL_CHECKS is exactly what qa.ts runs", () => {
  const text = Deno.readTextFileSync(new URL("./qa.ts", import.meta.url));
  const ran = [...text.matchAll(/await go\(\s*"([a-z0-9-]+)"/g)]
    .map((m) => m[1])
    .filter((n) => !NAMED_ONLY.includes(n));
  assertEquals([...ran].sort(), [...ALL_CHECKS].sort());
  assertEquals(new Set(ALL_CHECKS).size, ALL_CHECKS.length, "no duplicate");
});

Deno.test("presets: each one picks some checks, all of them known", () => {
  for (const name of Object.keys(PRESETS)) {
    const checks = presetChecks(name);
    assert(checks.length > 0, `${name} is empty`);
    assert(checks.every((c) => ALL_CHECKS.includes(c)), name);
  }
  assert(presetChecks("zoom").includes("rc18-zoom-free"));
  assert(presetChecks("import").includes("rc14-import-icons"));
  assert(presetChecks("pages").includes("newtab-page"));
  assert(presetChecks("ui").includes("urlbar-typed"));
  assert(!presetChecks("ui").includes("network"));
  assertEquals(presetChecks("flaky").length, 7);
});

Deno.test("presets: --only and --preset make a union in run order; typos fail", () => {
  assertEquals(selectChecks(), ALL_CHECKS);
  assertEquals(selectChecks("network,pages"), ["pages", "network"]);
  const both = selectChecks("network", "zoom");
  assertEquals(both[0], "network");
  assert(both.includes("zoom-pan"));
  assertThrows(() => selectChecks("pagse"), Error, "unknown QA check");
  assertThrows(() => selectChecks("", "zom"), Error, "unknown QA preset");
  assertEquals(
    selectChecks("packs", "", ALL_CHECKS, ["packs"]),
    ["packs"],
  );
});

Deno.test("presets: a check in both the list and the named-only list runs once", () => {
  // Twice in a shard plan means two shards, and two writers of one result file.
  const all = ["a", "b", "c"];
  assertEquals(selectChecks("a,c", "", all, ["c", "x"]), ["a", "c"]);
  assertEquals(selectChecks("a,c,x", "", all, ["c", "x"]), ["a", "c", "x"]);
});

Deno.test("shard plan: a few checks take one runner, a full run at most max", () => {
  const w = { a: 30, b: 40, c: 900 };
  assertEquals(shardCount(["a", "b"], w, 8), 1);
  // One long check sets the target: never more runners than useful.
  assertEquals(shardCount(["a", "b", "c"], w, 8), 2);
  const many = Array.from({ length: 200 }, (_, i) => `x${i}`);
  assertEquals(
    shardCount(many, Object.fromEntries(many.map((m) => [m, 60])), 8),
    8,
  );
  // Every check still lands in exactly one shard.
  const n = shardCount(ALL_CHECKS, {}, 8);
  const all = Array.from(
    { length: n },
    (_, k) => shardChecks(ALL_CHECKS, {}, k, n),
  )
    .flat();
  assertEquals(all.sort(), [...ALL_CHECKS].sort());
});

const failed: CheckResult = {
  check: "urlbar-typed",
  ok: false,
  seconds: 30,
  details: {},
  findings: [{
    check: "urlbar-typed",
    what: "the field holds about:robots",
    error: "got x",
    severity: "visible bug",
  }],
};
const passed: CheckResult = {
  check: "urlbar-typed",
  ok: true,
  seconds: 20,
  details: {},
  findings: [],
};

Deno.test("retry: a pass on the second run is flaky and green, the first failure kept", () => {
  const r = afterRetry(failed, passed);
  assert(r.ok);
  assert(r.flaky);
  assertEquals(r.retried, undefined);
  assertEquals(r.seconds, 50);
  assertEquals(
    (r.details.firstRun as { findings: unknown[] }).findings.length,
    1,
  );
});

Deno.test("retry: failing twice stays red, marked retried", () => {
  const r = afterRetry(failed, { ...failed, seconds: 25 });
  assert(!r.ok);
  assert(r.retried);
  assertEquals(r.flaky, undefined);
});

Deno.test("report: flaky checks listed, the run green; summary names them", () => {
  const dir = Deno.makeTempDirSync();
  const write = (r: CheckResult) =>
    Deno.writeTextFileSync(`${dir}/qa-${r.check}.json`, JSON.stringify(r));
  write(afterRetry(failed, passed));
  write({ ...passed, check: "pages", seconds: 160 });
  let report = mergeReport(dir);
  assert(report.ok);
  assertEquals(report.flaky, ["urlbar-typed"]);
  let md = summaryMarkdown(report);
  assert(md.includes("all green"), md);
  assert(
    md.includes("| `urlbar-typed` | the field holds about:robots: got x |"),
    md,
  );
  write({ ...afterRetry(failed, failed), check: "zoom-pan" });
  report = mergeReport(dir);
  assert(!report.ok);
  md = summaryMarkdown(report);
  assert(md.includes("1 failed"), md);
  assert(md.includes("| `zoom-pan` | failed twice |"), md);
  Deno.removeSync(dir, { recursive: true });
});

Deno.test("weights: measured seconds replace the old ones, the first run's when retried", () => {
  const next = measuredWeights({ pages: 200, old: 5 }, [
    { ...passed, check: "pages", seconds: 161.4 },
    afterRetry(failed, passed),
    { ...passed, check: "check", seconds: 1 },
    { ...passed, check: "real-folders-0", seconds: 1 },
  ], ALL_CHECKS);
  assertEquals(next, { old: 5, pages: 161, "urlbar-typed": 30 });
});

Deno.test("plan: repeat makes that many copies of the chosen checks, within max", () => {
  const w = { a: 10, b: 20 };
  assertEquals(plan(["a", "b"], 8, 1, w), {
    only: "a,b",
    shards: [0],
    repeat: 1,
  });
  assertEquals(plan(["a"], 8, 5, w).shards, [0, 1, 2, 3, 4]);
  assertThrows(() => plan(["a"], 8, 9, w));
  assertThrows(() => plan(["a"], 8, 0, w));
  assertEquals(selectChecks("session-smoke", "", ALL_CHECKS, NAMED_ONLY), [
    "session-smoke",
  ]);
  assert(
    !selectChecks("", "", ALL_CHECKS, NAMED_ONLY).includes("session-smoke"),
  );
});
