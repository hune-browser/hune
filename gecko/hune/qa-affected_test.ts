// SPDX-License-Identifier: MPL-2.0
//
// The affected QA checks (hune/qa-affected.ts): on a hand-made git
// repository (a feature, its helper, a module reading a pref, two QA
// checks), on today's code map (never fewer checks than the area's preset),
// and replayed over main's history (the historic QA fixes keep their
// guard). The replay needs the history: it is skipped in a shallow clone
// (the checks job) and run locally and by `deno task qa:affected replay`.

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";
import { buildMap } from "./codemap.ts";
import {
  affected,
  AREA_PRESETS,
  changeSet,
  historicGuards,
  prefsOfDiff,
  replayCommits,
} from "./qa-affected.ts";
import { MARKER, MAX_LINES, render } from "./pr-map.ts";
import { ALL_CHECKS, presetChecks } from "./qa-presets.ts";

// Built paths, so the code map of the real tree does not read them as
// mentions of its own files.
const G = ["gecko", ""].join("/");
const F = `${G}browser-features/chrome/common/hune-foo/`;
const TREE: Record<string, string> = {
  [`${G}deno.json`]: "{}\n",
  [`${G}hune/chrome/hune.manifest`]: "resource hune-modules modules/\n",
  [`${G}hune/chrome/modules/HuneBar.sys.mjs`]: [
    "// The bar module: reads hune.bar.on.",
    'export const on = () => Services.prefs.getBoolPref("hune.bar.on", true);',
    "",
  ].join("\n"),
  [`${G}hune/prefs/hune.js`]: [
    "// Bar on by default (the fixture's reason).",
    'pref("hune.bar.on", true);',
    "// Firefox's own switch, read by nothing of Hune.",
    'pref("browser.something.enabled", false);',
    "",
  ].join("\n"),
  [`${F}util.ts`]: "export const twice = (n: number) => n * 2;\n",
  [`${F}index.ts`]: [
    "// The foo feature.",
    'import { twice } from "./util.ts";',
    "export const init = () => twice(1);",
    "",
  ].join("\n"),
  [`${G}hune/qa-foo.ts`]: [
    `import { init } from "../browser-features/chrome/common/hune-foo/index.ts";`,
    "export async function checkFoo(): Promise<void> {",
    "  await init();",
    "}",
    "",
  ].join("\n"),
  [`${G}hune/qa-bar.ts`]: [
    'import { on } from "./chrome/modules/HuneBar.sys.mjs";',
    "export async function checkBar(): Promise<void> {",
    "  await on();",
    "}",
    "",
  ].join("\n"),
  [`${G}hune/qa.ts`]: [
    'import { checkFoo } from "./qa-foo.ts";',
    'import { checkBar } from "./qa-bar.ts";',
    'await go("foo", (d, f) => checkFoo(d, f));',
    'await go("bar", (d, f) => checkBar(d, f));',
    "",
  ].join("\n"),
  [`${G}hune/check.ts`]: "const STEPS = [];\n",
  [`${G}docs/notes.md`]: "# Hune notes\n",
  ["README.md"]: "# Hune\n",
};
const ALL = ["pages", "foo", "bar", "other"];

function run(root: string, args: string[]) {
  const r = new Deno.Command("git", {
    args: ["-C", root, "-c", "user.name=t", "-c", "user.email=t@t", ...args],
    stdout: "piped",
    stderr: "piped",
  }).outputSync();
  if (!r.success) throw new Error(new TextDecoder().decode(r.stderr));
}

async function repo(): Promise<string> {
  const root = await Deno.makeTempDir({ prefix: "hune-affected-" });
  for (const [p, t] of Object.entries(TREE)) {
    await Deno.mkdir(path.dirname(path.join(root, p)), { recursive: true });
    await Deno.writeTextFile(path.join(root, p), t);
  }
  run(root, ["init", "-q", "-b", "main"]);
  run(root, ["add", "-A"]);
  run(root, ["commit", "-q", "-m", "base"]);
  run(root, ["checkout", "-q", "-b", "work"]);
  return root;
}

async function change(root: string, files: Record<string, string>) {
  for (const [p, t] of Object.entries(files)) {
    await Deno.mkdir(path.dirname(path.join(root, p)), { recursive: true });
    await Deno.writeTextFile(path.join(root, p), t);
  }
  run(root, ["add", "-A"]);
  run(root, ["commit", "-q", "-m", "change"]);
}

async function checksFor(files: Record<string, string>) {
  const root = await repo();
  try {
    await change(root, files);
    const map = await buildMap(root, { issues: [] });
    const cs = changeSet(root, "main", "HEAD");
    return affected(map, cs.paths, cs.prefNames, ALL);
  } finally {
    await Deno.remove(root, { recursive: true });
  }
}

Deno.test("affected: a helper reaches the check of the file that imports it", async () => {
  const a = await checksFor({ [`${F}util.ts`]: "export const twice = 2;\n" });
  assertEquals(a.full, false);
  // pages: the smoke set, always; foo: one level up through index.ts.
  assertEquals(a.checks, ["pages", "foo"]);
  assertEquals(a.files[0].fanIn, 1);
});

Deno.test("affected: a pref change runs the checks of its readers", async () => {
  const a = await checksFor({
    [`${G}hune/prefs/hune.js`]: TREE[`${G}hune/prefs/hune.js`].replace(
      '"hune.bar.on", true',
      '"hune.bar.on", false',
    ),
  });
  assertEquals(a.full, false);
  assertEquals(a.prefs, ["hune.bar.on"]);
  assertEquals(a.checks, ["pages", "bar"]);
});

Deno.test("affected: a pref only Firefox reads gives the full list", async () => {
  const a = await checksFor({
    [`${G}hune/prefs/hune.js`]: TREE[`${G}hune/prefs/hune.js`].replace(
      '"browser.something.enabled", false',
      '"browser.something.enabled", true',
    ),
  });
  assert(a.full);
  assertEquals(a.checks, ALL);
});

Deno.test("affected: a QA file that only names a file is not its dependent", async () => {
  const a = await checksFor({
    [`${G}hune/qa-bar.ts`]: TREE[`${G}hune/qa-bar.ts`] +
      'const see = "../browser-features/chrome/common/hune-foo/util.ts";\n',
    [`${G}hune/session-smoke.ts`]: "// the session smoke\n",
  });
  assertEquals(a.full, false);
  // bar: its own file changed; foo is not pulled in by the mention, and the
  // session smoke runs as its own step of every pass.
  assertEquals(a.checks, ["pages", "bar"]);
});

Deno.test("affected: docs only run the smoke set", async () => {
  const a = await checksFor({
    "README.md": "# Hune!\n",
    [`${G}docs/notes.md`]: "# Hune notes, more\n",
  });
  assertEquals(a.full, false);
  assertEquals(a.checks, ["pages"]);
});

Deno.test("affected: workflows, the QA runner, Floorp files and unmapped files run everything", async () => {
  for (
    const files of [
      { ".github/workflows/x.yml": "name: x\n" },
      { [`${G}hune/qa.ts`]: TREE[`${G}hune/qa.ts`] + "// more\n" },
      { [`${G}hune/check.ts`]: "const STEPS = [1];\n" },
      { [`${G}hune/package.ts`]: "// pack\n" },
      { [`${G}floorp-runtime.lock.json`]: "{}\n" },
      { [`${G}libs/shared/thing.ts`]: "export {};\n" },
      { [`${G}hune/chrome/modules/blob.bin`]: "x" },
    ]
  ) {
    const a = await checksFor(files);
    assert(a.full, Object.keys(files)[0]);
    assertEquals(a.checks, ALL);
  }
});

Deno.test("affected: more than MAX_FILES code files run everything", () => {
  const map = {
    files: new Map(),
    edges: new Map(),
    prefs: new Map(),
    qa: new Map(),
    testSteps: new Map(),
    issues: new Map(),
    issueList: [],
    areas: [],
  };
  const many = Array.from({ length: 5 }, (_, i) => `${G}hune/x${i}_test.ts`);
  // deno-lint-ignore no-explicit-any
  assert(affected(map as any, many, () => [], ALL, 4).full);
  const docs = Array.from({ length: 50 }, (_, i) => `site/p${i}.md`);
  // deno-lint-ignore no-explicit-any
  assert(!affected(map as any, docs, () => [], ALL, 4).full);
});

Deno.test("affected: pref names on the changed lines of a diff", () => {
  assertEquals(
    prefsOfDiff([
      "--- a/gecko/hune/prefs/hune.js",
      "+++ b/gecko/hune/prefs/hune.js",
      "@@ -3 +3 @@",
      '-pref("hune.a", 1);',
      '+pref("hune.a", 2);',
      "+// a comment",
      '+  lockPref( "hune.b", true);',
    ].join("\n")),
    ["hune.a", "hune.b"],
  );
});

const ROOT = path.resolve(path.fromFileUrl(new URL("../..", import.meta.url)));
const realMap = await buildMap(ROOT, { issues: [] });

Deno.test("affected (today's map): never fewer checks than the smoke set and the area's preset", () => {
  const smoke = presetChecks("smoke");
  let n = 0;
  for (const f of realMap.files.values()) {
    if (!["module", "feature", "page", "css"].includes(f.kind)) continue;
    const a = affected(realMap, [f.path]);
    for (const c of smoke) assert(a.checks.includes(c), `${f.path}: ${c}`);
    if (a.full) continue;
    for (const pr of AREA_PRESETS[f.area] ?? ["ui"]) {
      for (const c of presetChecks(pr)) {
        assert(a.checks.includes(c), `${f.path} (${f.area}): ${c}`);
      }
    }
    assert(a.checks.length < ALL_CHECKS.length || a.full, f.path);
    n++;
  }
  assert(n > 100, `${n} runtime files`);
});

Deno.test("affected (today's map): the first frames are checked when a file they depend on changes", () => {
  const theme = `${G}browser-features/chrome/common/hune-theme/`;
  for (
    const p of [
      `${theme}topbar.ts`,
      `${theme}layout.ts`,
      `${theme}early.ts`,
      `${G}hune/chrome/pages/newtab.js`,
    ]
  ) {
    const reached = affected(realMap, [p]).files[0].checks;
    assert(reached.includes("startup-frames"), p);
  }
});

const shallow = (() => {
  try {
    const r = new Deno.Command("git", {
      args: ["-C", ROOT, "rev-parse", "--is-shallow-repository"],
      stdout: "piped",
      stderr: "null",
    }).outputSync();
    const v = new Deno.Command("git", {
      args: ["-C", ROOT, "rev-parse", "--verify", "-q", "origin/main"],
      stdout: "null",
      stderr: "null",
    }).outputSync();
    return new TextDecoder().decode(r.stdout).trim() !== "false" ||
      !v.success;
  } catch {
    return true;
  }
})();

Deno.test({
  name:
    "affected (history): the last 30 merges replayed; every historic QA fix keeps its guard",
  ignore: shallow,
  fn() {
    const rows = replayCommits(ROOT, realMap, "origin/main", 30);
    assertEquals(rows.length, 30);
    const ran = rows.reduce((s, r) => s + r.checks.length, 0);
    console.log(
      `  replay: ${ran} checks vs ${30 * ALL_CHECKS.length} full, ${
        rows.filter((r) => r.full).length
      } full fallbacks`,
    );
    assert(ran <= 30 * ALL_CHECKS.length);
    const g = historicGuards(ROOT, realMap, "origin/main");
    assert(g.guards.length > 20, `${g.guards.length} historic fixes`);
    const missing = g.guards.filter((x) => x.missing.length).map((x) =>
      `${x.sha} ${x.subject}: ${x.missing.join(", ")}`
    );
    assertEquals(missing, []);
  },
});

Deno.test("pr-map: one sticky comment of at most 40 lines, details folded", () => {
  const many = [...realMap.files.values()].filter((f) => f.kind === "feature")
    .slice(0, 30).map((f) => f.path);
  const changed = [
    ...many,
    `${G}hune/prefs/sidebar.js`,
    `${G}src/not-listed.ts`,
  ];
  const a = affected(realMap, changed, () => ["hune.compact.mode"]);
  const text = render({ map: realMap, changed, a });
  const lines = text.trimEnd().split("\n");
  assertEquals(lines[0], MARKER);
  assert(lines.length <= MAX_LINES, `${lines.length} lines`);
  assert(text.includes("<details><summary>Files (32)"));
  assert(text.includes("`hune.compact.mode`"));
  assert(
    text.includes(
      "**Floorp files outside TOUCHED.md:** `src/not-listed.ts`",
    ),
  );
  assert(text.includes("the full run"));
  const small = affected(realMap, [many[0]]);
  const one = render({ map: realMap, changed: [many[0]], a: small });
  assert(one.includes(`of ${ALL_CHECKS.length} checks`), one);
});
