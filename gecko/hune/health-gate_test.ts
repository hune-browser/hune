// SPDX-License-Identifier: MPL-2.0
//
// The code health ratchet (hune/health-gate.ts): every gated category on a
// hand-made tree, the comparison with a baseline (a new item fails, an
// allowed one passes, a fixed one is reported), --update that only lowers,
// and the committed baseline against today's tree.

import { assert, assertEquals, assertThrows } from "@std/assert";
import * as path from "@std/path";
import {
  BASELINE,
  type Baseline,
  CATEGORIES,
  compare,
  currentItems,
  type Item,
  lowered,
  orphanHostTests,
} from "./health-gate.ts";
import { huneprefs } from "./apply.ts";

const G = ["gecko", ""].join("/");
const TREE: Record<string, string> = {
  [`${G}deno.json`]: "{}\n",
  [`${G}hune/chrome/hune.manifest`]: "resource hune-modules modules/\n",
  [`${G}hune/prefs/hune.js`]: [
    "// Shared by the fixture (its reason).",
    'pref("hune.two", 1);',
    'pref("hune.ok", true);',
    "",
    'pref("hune.bare", 1);',
    "",
    "// Twice in this file.",
    'pref("hune.twice", 1);',
    "// Again.",
    'pref("hune.twice", 1);',
    "",
  ].join("\n"),
  [`${G}hune/prefs/sidebar.js`]: [
    "// The later file wins.",
    'pref("hune.two", 2);',
    "",
  ].join("\n"),
  [`${G}hune/chrome/modules/HuneA.sys.mjs`]: [
    'import { b } from "./HuneB.sys.mjs";',
    'export const a = () => b() + Services.prefs.getIntPref("hune.no.default", 0);',
    'export const ok = () => Services.prefs.getBoolPref("hune.ok", true);',
    "",
  ].join("\n"),
  [`${G}hune/chrome/modules/HuneB.sys.mjs`]: [
    'import { a } from "./HuneA.sys.mjs";',
    "export const b = () => 1 + (a ? 0 : 1);",
    "",
  ].join("\n"),
  [`${G}hune/check.ts`]:
    'const STEPS = [["x", ["test", "hune/run_test.ts"]]];\n',
  [`${G}hune/run_test.ts`]: "Deno.test('x', () => {});\n",
  [`${G}hune/forgotten_test.ts`]: "Deno.test('y', () => {});\n",
  [`${G}hune/TOUCHED.md`]: [
    "| File | Why | Milestone |",
    "| --- | --- | --- |",
    "| `browser-features/chrome/gone/thing.ts` | Hune's change | G1 |",
    "",
  ].join("\n"),
  [`${G}libs/shared/edited.ts`]: [
    "// Changed by Hune to load hune-modules.",
    'export const x = "resource://hune-modules/HuneA.sys.mjs";',
    "",
  ].join("\n"),
  [`${G}docs/guide.md`]: [
    "# Hune guide",
    "",
    "See `hune/chrome/modules/HuneGone.sys.mjs` and `hune/check.ts`.",
    "",
  ].join("\n"),
};

async function fixture(): Promise<string> {
  const root = await Deno.makeTempDir({ prefix: "hune-gate-" });
  for (const [p, t] of Object.entries(TREE)) {
    await Deno.mkdir(path.dirname(path.join(root, p)), { recursive: true });
    await Deno.writeTextFile(path.join(root, p), t);
  }
  return root;
}

const keys = (m: Map<string, Item[]>, k: string) =>
  (m.get(k) ?? []).map((i) => i.key);

Deno.test("health gate: each gated category on a hand-made tree", async () => {
  const root = await fixture();
  try {
    const items = await currentItems(root);
    assertEquals(keys(items, "cycles"), [
      "hune/chrome/modules/HuneA.sys.mjs + hune/chrome/modules/HuneB.sys.mjs",
    ]);
    assertEquals(keys(items, "pref-undefined"), ["hune.no.default"]);
    assertEquals(keys(items, "pref-no-reason"), [
      "hune/prefs/hune.js: hune.bare",
    ]);
    assertEquals(keys(items, "pref-conflict"), [
      "hune.twice @ hune/prefs/hune.js",
      "hune.two",
    ]);
    assertEquals(keys(items, "doc-path"), [
      "docs/guide.md: hune/chrome/modules/HuneGone.sys.mjs",
    ]);
    assertEquals(keys(items, "floorp-untracked"), ["libs/shared/edited.ts"]);
    assertEquals(keys(items, "touched-stale"), [
      "browser-features/chrome/gone/thing.ts",
    ]);
    assertEquals(keys(items, "host-test-orphan"), ["hune/forgotten_test.ts"]);
    // Every item says where it is.
    for (const [, list] of items) {
      for (const i of list) assert(i.where.length > 0, i.key);
    }
  } finally {
    await Deno.remove(root, { recursive: true });
  }
});

const base = (over: Partial<Baseline> = {}): Baseline => ({
  note: "",
  categories: { cycles: { count: 1, items: ["a + b"] } },
  allow: [],
  ...over,
});
const items = (cycles: string[]) =>
  new Map<string, Item[]>([
    ["cycles", cycles.map((key) => ({ key, where: "x:1" }))],
    ["listeners", [{ key: "l", where: "y:2" }]],
  ]);

Deno.test("health gate: a new item fails, an allowed one passes, a fixed one is reported", () => {
  const r = compare(items(["a + b", "c + d"]), base());
  assertEquals([...r.added.keys()], ["cycles"]);
  assertEquals(r.added.get("cycles")!.map((i) => i.key), ["c + d"]);
  // Warnings never fail.
  assertEquals(r.warnings.get("listeners")!.length, 1);
  const allowed = compare(
    items(["a + b", "c + d"]),
    base({
      allow: [{ category: "cycles", item: "c + d", reason: "r", issue: 1 }],
    }),
  );
  assertEquals(allowed.added.size, 0);
  const fixed = compare(items([]), base());
  assertEquals(fixed.added.size, 0);
  assertEquals(fixed.fixed.get("cycles"), ["a + b"]);
});

Deno.test("health gate: --update lowers the baseline and never raises it", () => {
  const next = lowered(items([]), base());
  assertEquals(next.categories.cycles, { count: 0, items: [] });
  assertThrows(
    () => lowered(items(["a + b", "e + f"]), base()),
    Error,
    "never raised",
  );
  // An allow entry stays while its item exists, and goes with it.
  const b = base({
    allow: [{ category: "cycles", item: "c + d", reason: "r", issue: 1 }],
  });
  assertEquals(lowered(items(["a + b", "c + d"]), b).allow.length, 1);
  assertEquals(lowered(items(["a + b"]), b).allow.length, 0);
  assertEquals(
    lowered(items(["a + b", "c + d"]), b).categories.cycles.count,
    1,
  );
});

Deno.test("health gate: the committed baseline holds today's tree", async () => {
  const root = path.resolve(
    path.fromFileUrl(new URL("../..", import.meta.url)),
  );
  const b: Baseline = JSON.parse(await Deno.readTextFile(BASELINE));
  for (const c of CATEGORIES.filter((c) => c.gated)) {
    assert(c.key in b.categories, c.key);
    assertEquals(b.categories[c.key].count, b.categories[c.key].items.length);
  }
  for (const a of b.allow) {
    assert(a.reason && a.issue > 0, `allow ${a.item}: reason and issue`);
  }
  const r = compare(await currentItems(root), b);
  assertEquals(Object.fromEntries(r.added), {});
  assertEquals(
    orphanHostTests(
      new URL("./", import.meta.url),
      await Deno.readTextFile(new URL("./check.ts", import.meta.url)),
    ),
    [],
  );
});

Deno.test("prefs: each pref is defined once across prefs/*.js, with the value that won before", () => {
  const seen = new Map<string, string>();
  const twice: string[] = [];
  for (const l of huneprefs().split("\n")) {
    const m = /^\s*(?:pref|lockPref)\(\s*"([^"]+)",\s*(.+)\);/.exec(l);
    if (!m) continue;
    if (seen.has(m[1])) twice.push(m[1]);
    seen.set(m[1], m[2].trim());
  }
  assertEquals(twice, []);
  // The four the health report found twice (2026-12-13): the later file had
  // won; its value is the one left.
  assertEquals(seen.get("hune.compact.mode"), '"left"');
  assertEquals(seen.get("browser.toolbars.bookmarks.visibility"), '"never"');
  assertEquals(seen.get("hune.tabs.foldEarlier"), "false");
  assertEquals(seen.get("browser.tabs.groups.smart.enabled"), "false");
});
