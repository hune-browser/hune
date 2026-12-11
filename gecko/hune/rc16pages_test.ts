// SPDX-License-Identifier: MPL-2.0
//
// The pure parts of Thomas's RC15 hand test fixes, first-run tour (RC16):
// the QA helpers of hune/qa-rc16pages.ts and the page wiring they rely on.

import { assert, assertEquals } from "@std/assert";
import {
  type AfterClose,
  closeFaults,
  importBackFaults,
  type ImportSnap,
  rerunFaults,
} from "./qa-rc16pages.ts";

const read = (name: string) =>
  Deno.readTextFileSync(new URL(name, import.meta.url));

const after = (over: Partial<AfterClose> = {}): AfterClose => ({
  closed: true,
  done: true,
  theme: "night",
  adblock: "on",
  spaces: ["Personal", "Work"],
  importDone: false,
  folders: [],
  ...over,
});

Deno.test("RC16 close: set up as Open Hune, nothing imported", () => {
  assertEquals(closeFaults("theme", after()), []);
  assertEquals(closeFaults("import", after({ theme: "system" })), []);
  assertEquals(
    closeFaults("spaces", after({ spaces: ["Personal", "Work", "Studies"] })),
    [],
  );
  assertEquals(closeFaults("theme", null).length, 1);
  const bad = closeFaults(
    "import",
    after({
      done: false,
      adblock: "",
      spaces: [],
      importDone: true,
      folders: ["From Zen"],
    }),
  );
  assertEquals(bad.length, 4);
  assert(bad.some((x) => x.includes("imported without its button")));
  assert(closeFaults("theme", after({ theme: "system" }))[0].includes("theme"));
  assert(closeFaults("spaces", after())[0].includes("Studies"));
  assert(
    closeFaults("theme", after({ closed: false }))[0].includes("stayed open"),
  );
});

Deno.test("RC16 close: run again, the spaces stay", () => {
  assertEquals(rerunFaults(["Personal", "Work"], ["Personal", "Work"]), []);
  assertEquals(rerunFaults(["Mine"], ["Personal", "Work"]).length, 1);
  assertEquals(rerunFaults(["Mine"], null).length, 1);
});

const snap = (over: Partial<ImportSnap>): ImportSnap => ({
  step: "import",
  checked: [],
  rows: 0,
  states: [],
  summary: "",
  next: "Continue",
  change: false,
  ...over,
});

const GOOD: Record<string, ImportSnap> = {
  first: snap({
    checked: ["Firefox"],
    rows: 4,
    next: "Import and continue",
    change: true,
  }),
  cleared: snap({
    summary:
      "Choose the browser to import from, or continue without importing.",
  }),
  skipped: snap({ step: "search", folders: [], importDone: false }),
  backEmpty: snap({}),
  wrong: snap({
    checked: ["Firefox"],
    rows: 2,
    next: "Import and continue",
    change: true,
  }),
  kept: snap({
    checked: ["Firefox"],
    rows: 2,
    next: "Import and continue",
    change: true,
  }),
  imported: snap({ step: "search", folders: ["From Firefox"] }),
  backDone: snap({
    checked: ["Firefox"],
    rows: 2,
    states: ["done", "done", "", ""],
    change: true,
  }),
  changed: snap({
    summary: "Choose… Already imported from Firefox.",
    folders: ["From Firefox"],
  }),
  right: snap({
    checked: ["Zen"],
    rows: 2,
    next: "Import and continue",
    change: true,
  }),
  second: snap({ step: "search", folders: ["From Firefox", "From Zen"] }),
  end: snap({ step: "search", folders: ["From Firefox", "From Zen"] }),
};

Deno.test("RC16 import back: the good flow has no fault", () => {
  assertEquals(importBackFaults(GOOD), []);
});

Deno.test("RC16 import back: each fault Thomas met is named", () => {
  // Before the fix: after an import, another browser could not be imported.
  assertEquals(
    importBackFaults({
      ...GOOD,
      right: snap({ checked: ["Zen"], rows: 2, next: "Continue" }),
    }).length,
    1,
  );
  // No way to drop the choice.
  assertEquals(
    importBackFaults({
      ...GOOD,
      first: snap({ checked: ["Firefox"], next: "Import and continue" }),
    }).length,
    1,
  );
  // The same browser imported twice.
  assertEquals(
    importBackFaults({
      ...GOOD,
      second: snap({
        step: "search",
        folders: ["From Firefox", "From Firefox", "From Zen"],
      }),
    }).length,
    1,
  );
  // Back after an import asks for it again (RC10 A5).
  assertEquals(
    importBackFaults({
      ...GOOD,
      backDone: { ...GOOD.backDone, next: "Import and continue" },
    }).length,
    1,
  );
  assertEquals(importBackFaults({ ...GOOD, cleared: null }), [
    "cleared: not read",
  ]);
});

Deno.test("RC16 wiring: Change browser in the tour's bar, translated, and the close plan", () => {
  const html = read("./chrome/pages/welcome.html");
  assert(/id="change-source"[^>]*>Change browser</.test(html));
  const js = read("./chrome/pages/welcome.js");
  assert(
    js.includes("firstRun: firstLaunch"),
    "a close makes the spaces on a first launch",
  );
  assert(js.includes("c?.clear()"), "Change browser drops the choice");
  const fr = read("./chrome/pages/locales/fr.js");
  for (
    const key of [
      "Change browser",
      "Choose the browser to import from, or continue without importing.",
      "Already imported from {names}.",
    ]
  ) {
    assert(fr.includes(JSON.stringify(key)), key);
  }
});
