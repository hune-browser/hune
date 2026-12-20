// SPDX-License-Identifier: MPL-2.0

import { assertEquals } from "@std/assert";
import {
  LEVELS,
  medianOf,
  pagesOf,
  parseExes,
  tableOf,
} from "./perf-aged-profile.ts";

Deno.test("aged profiles: levels grow and the page count follows the visits", () => {
  for (let i = 1; i < LEVELS.length; i++) {
    const a = LEVELS[i - 1], b = LEVELS[i];
    if (b.visits < a.visits || b.bookmarks < a.bookmarks || b.tabs < a.tabs) {
      throw new Error(`${b.id} is smaller than ${a.id}`);
    }
  }
  assertEquals(pagesOf(0), 0);
  assertEquals(pagesOf(200_000), 40_000);
});

Deno.test("aged profiles: medians skip missing values", () => {
  assertEquals(medianOf([3, null, 1, undefined, 2]), 2);
  assertEquals(medianOf([null]), null);
});

Deno.test("aged profiles: the table has one row per profile", () => {
  const t = tableOf(
    [{
      browser: "Hune",
      level: "10k",
      runs: [{ readyMs: 100 }, { readyMs: 200 }],
    }],
    [["readyMs", "Ready"]],
  );
  assertEquals(t.split("\n")[2], "| Hune | 10k | 150 |");
});

Deno.test("aged profiles: other browsers are named on the command line", () => {
  assertEquals(parseExes("firefox=C:\f\firefox.exe,zen=z.exe"), [
    { name: "firefox", exe: "C:\f\firefox.exe", hune: false },
    { name: "zen", exe: "z.exe", hune: false },
  ]);
});
