// SPDX-License-Identifier: MPL-2.0
import { assert, assertEquals, assertThrows } from "@std/assert";
import * as path from "@std/path";
import { ColdStartError, isColdStart, retryColdStart } from "./qa-core.ts";
import {
  colourLuminance,
  explainHost,
  huneErrors,
  mergeReport,
  mergeShardArtifacts,
  privateSurfaceFault,
  tinyPdf,
} from "./qa.ts";

Deno.test("qa: hosts of docs/connections.md are explained, others not", () => {
  assert(explainHost("firefox.settings.services.mozilla.com"));
  assert(explainHost("push.services.mozilla.com"));
  assertEquals(explainHost("www.google-analytics.com"), null);
  assertEquals(explainHost("updates.floorp.app"), null);
});

Deno.test("qa: uBlock Origin's download is not an idle host any more, Hune's lists are", () => {
  assert(explainHost("versioncheck.addons.mozilla.org"));
  assert(explainHost("ublockorigin.github.io"));
  assert(explainHost("easylist.to"));
  for (
    const host of [
      "addons.cdn.mozilla.net",
      "cdn.jsdelivr.net",
    ]
  ) {
    assertEquals(explainHost(host), null, host);
  }
});

Deno.test("qa: Hune's console errors are told apart", () => {
  const e = huneErrors([
    {
      source: "chrome://hune-pages/content/newtab.js:3",
      message: "x",
      time: 0,
    },
    { source: "resource://gre/modules/Log.sys.mjs", message: "GMP", time: 0 },
    { source: "", message: "[hune-default-reminder] could not", time: 0 },
  ]);
  assertEquals(e.length, 2);
});

Deno.test("qa: the hand-made PDF has a valid cross-reference table", () => {
  const pdf = tinyPdf("Hune QA");
  assert(pdf.startsWith("%PDF-1.4"));
  const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  assertEquals(pdf.slice(xref, xref + 4), "xref");
  const first = Number(/0000000000 65535 f \n(\d{10})/.exec(pdf)![1]);
  assertEquals(pdf.slice(first, first + 7), "1 0 obj");
});

Deno.test("qa: report merges check files and keeps unreadable ones", () => {
  const dir = Deno.makeTempDirSync({ prefix: "qa-test-" });
  try {
    Deno.writeTextFileSync(
      path.join(dir, "qa-a.json"),
      JSON.stringify({
        check: "a",
        ok: true,
        seconds: 1,
        details: {},
        findings: [],
      }),
    );
    Deno.writeTextFileSync(path.join(dir, "step-b.json"), "{oops");
    Deno.writeTextFileSync(path.join(dir, "other.json"), "{}");
    const r = mergeReport(dir);
    assertEquals(r.checks.length, 2);
    assertEquals(r.ok, false);
    assertEquals(r.findings[0].check, "step-b.json");
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test("budget: only a figure over its limit is a finding", async () => {
  const { BUDGET, overBudget } = await import("./qa-budget.ts");
  assertEquals(overBudget(BUDGET), []);
  assertEquals(overBudget({ ...BUDGET, idleMB: BUDGET.idleMB + 1 }), [
    `idleMB ${BUDGET.idleMB + 1} > ${BUDGET.idleMB}`,
  ]);
});

Deno.test("qa: a private window's surface is faulted for what Thomas saw (fix-v2)", () => {
  const ok = {
    name: "x",
    bg: "rgb(17, 15, 14)",
    text: "rgb(243, 234, 223)",
    scheme: "dark",
  };
  assertEquals(privateSurfaceFault(ok), null);
  // The day address field and find field: white on the dark frame.
  assert(privateSurfaceFault({ ...ok, bg: "rgb(255, 252, 247)" }));
  // The day ink on the dark frame.
  assert(privateSurfaceFault({ ...ok, text: "rgb(43, 33, 24)" }));
  assert(privateSurfaceFault({ ...ok, scheme: "light" }));
  assertEquals(
    privateSurfaceFault({ ...ok, bg: "", text: "", scheme: "" }),
    null,
  );
});

Deno.test("qa: colour luminance skips faint colours", () => {
  assertEquals(colourLuminance("rgba(243, 234, 223, 0.08)"), null);
  assert((colourLuminance("rgb(243, 234, 223)") ?? 0) > 0.7);
  assert((colourLuminance("rgb(169, 155, 230)") ?? 1) < 0.7);
  assertEquals(colourLuminance("color(srgb 1 1 1)"), null);
});

Deno.test("qa: a cold start (#49) is started again once, any other failure is not", async () => {
  assert(isColdStart(new ColdStartError("no content process")));
  assert(
    isColdStart(
      new Error(
        "Failed to connect to Marionette after 3 attempts: NewSession timed out",
      ),
    ),
  );
  assert(isColdStart(new Error("Marionette did not open port 2901")));
  assert(!isColdStart(new Error("a check failed")));

  const tries: number[] = [];
  const got = await retryColdStart((n) => {
    tries.push(n);
    return n === 0
      ? Promise.reject(new ColdStartError("cold"))
      : Promise.resolve("up");
  });
  assertEquals(got, "up");
  assertEquals(tries, [0, 1]);

  // A second failure is the caller's, not hidden.
  let calls = 0;
  let thrown = "";
  try {
    await retryColdStart(() => {
      calls++;
      return Promise.reject(new ColdStartError("cold"));
    });
  } catch (e) {
    thrown = (e as Error).message;
  }
  assertEquals([calls, thrown], [2, "cold"]);

  // Another error is not retried.
  calls = 0;
  try {
    await retryColdStart(() => {
      calls++;
      return Promise.reject(new Error("boom"));
    });
  } catch { /* expected */ }
  assertEquals(calls, 1);
});

Deno.test("qa: merging shard artifacts fails when two jobs wrote the same result file (#209)", () => {
  const root = Deno.makeTempDirSync();
  try {
    const out = path.join(root, "out");
    const shards = path.join(root, "shards");
    for (const s of ["hune-qa-shard-0", "hune-qa-shard-1"]) {
      Deno.mkdirSync(path.join(shards, s, "shots"), { recursive: true });
      Deno.writeTextFileSync(path.join(shards, s, `qa-${s}.json`), "{}");
      Deno.writeTextFileSync(path.join(shards, s, "shots", `${s}.png`), "x");
    }
    Deno.mkdirSync(out);
    assertEquals(mergeShardArtifacts(shards, out), 4);
    assert(
      Deno.statSync(path.join(out, "shots", "hune-qa-shard-1.png")).isFile,
    );
    assertEquals(mergeShardArtifacts(path.join(root, "none"), out), 0);

    // Two shards with the same result file, into an empty folder: the
    // message names the file and both shards.
    Deno.writeTextFileSync(
      path.join(shards, "hune-qa-shard-1", "qa-hune-qa-shard-0.json"),
      "{}",
    );
    const fresh = path.join(root, "fresh");
    Deno.mkdirSync(fresh);
    const err = assertThrows(() => mergeShardArtifacts(shards, fresh), Error);
    assert(
      err.message.includes(
        "qa-hune-qa-shard-0.json (hune-qa-shard-0 and hune-qa-shard-1)",
      ),
      err.message,
    );
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

Deno.test("qa: one shard alone, unpacked straight into the folder, is merged too", () => {
  // download-artifact puts a single match of its pattern in the folder
  // itself, not in a folder of its own: its results must not be lost.
  const root = Deno.makeTempDirSync();
  try {
    const out = path.join(root, "out");
    const shards = path.join(root, "shards");
    Deno.mkdirSync(path.join(shards, "shots"), { recursive: true });
    Deno.writeTextFileSync(path.join(shards, "qa-sleep-icon.json"), "{}");
    Deno.writeTextFileSync(path.join(shards, "shots", "glow-day.png"), "x");
    Deno.mkdirSync(out);
    assertEquals(mergeShardArtifacts(shards, out), 2);
    assert(Deno.statSync(path.join(out, "qa-sleep-icon.json")).isFile);
    assert(Deno.statSync(path.join(out, "shots", "glow-day.png")).isFile);
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});
