// SPDX-License-Identifier: MPL-2.0
//
// Tests of the reports queue planning (hune/report-queue.ts): the next
// number, the duplicate guard and a number written without "#".

import { assert, assertEquals } from "@std/assert";
import { alreadyOpen, lastNumber, plan } from "./report-queue.ts";

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";
const item = (id: string, title = "Map stays empty") => ({
  id,
  title,
  body: "### Reported from Hune\n\n<!-- hune-report: " + id + " -->\n",
  labels: ["bug", "hune-report"],
});

Deno.test("report queue: the next number follows the highest title, old or new format", () => {
  assertEquals(lastNumber([]), 0);
  assertEquals(
    lastNumber([
      { title: "[Hune report #3] old format" },
      { title: "[Hune report 12] new format" },
      { title: "Hune report 99 is not a report" },
      { title: "Local crash reports" },
      { title: "[Hune report 7] later" },
    ]),
    12,
  );
});

Deno.test("report queue: an empty queue plans nothing, a first report is number 1", () => {
  assertEquals(plan([], [{ title: "Local crash reports" }]), []);
  const [first] = plan([item(ID_A)], []);
  assertEquals(first.number, 1);
  assertEquals(first.title, "[Hune report 1] Map stays empty");
  assert(first.body.startsWith("> **Hune report no. 1**\n\n"));
  assertEquals(first.labels, ["bug", "hune-report"]);
});

Deno.test("report queue: numbers never hold a # followed by digits", () => {
  const [p] = plan([item(ID_A)], [{ title: "[Hune report 41] x" }]);
  assertEquals(p.number, 42);
  assert(!/#\d/.test(p.title + p.body.split("\n")[0]));
});

Deno.test("report queue: a report that already has an issue is skipped, the others are numbered in order", () => {
  const issues = [
    { title: "[Hune report 5] a", body: "<!-- hune-report: " + ID_A + " -->" },
    { title: "Unrelated", body: "no marker here" },
  ];
  assert(alreadyOpen(issues, ID_A));
  assert(!alreadyOpen(issues, ID_B));
  const planned = plan([item(ID_A), item(ID_B), item("c".repeat(36))], issues);
  assertEquals(planned.map((p) => [p.skip, p.number]), [
    [true, 0],
    [false, 6],
    [false, 7],
  ]);
});
