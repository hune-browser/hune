// SPDX-License-Identifier: MPL-2.0
//
// Tests of the reports queue planning (hune/report-queue.ts): the next
// number, the duplicate guard and a number written without "#".

import { assert, assertEquals } from "@std/assert";
import {
  alreadyOpen,
  lastNumber,
  MAX_PER_DAY,
  MAX_PER_RUN,
  openedLastDay,
  plan,
} from "./report-queue.ts";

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
      { title: "[Hune report n°12] new format" },
      { title: "[Hune report 11] previous format" },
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
  assertEquals(first.title, "[Hune report n°1] Map stays empty");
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

const NOW = new Date("2026-12-17T12:00:00Z");
const queueOf = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => item(String(i).padStart(2, "0").repeat(18).slice(0, 36)),
  );

Deno.test("report queue: at most MAX_PER_RUN reports open per run, the rest wait", () => {
  const planned = plan(queueOf(12), [], NOW);
  assertEquals(MAX_PER_RUN, 5);
  assertEquals(planned.filter((p) => !p.skip && !p.deferred).length, 5);
  assertEquals(planned.filter((p) => p.deferred).length, 7);
  assertEquals(
    planned.filter((p) => !p.deferred).map((p) => p.number),
    [1, 2, 3, 4, 5],
  );
});

Deno.test("report queue: the daily cap counts issues of the last 24 hours only", () => {
  const recent = (n: number, hoursAgo: number) =>
    Array.from({ length: n }, (_, i) => ({
      title: `[Hune report ${i + 1}] x`,
      body: "",
      createdAt: new Date(NOW.getTime() - hoursAgo * 3600 * 1000)
        .toISOString(),
    }));
  assertEquals(MAX_PER_DAY, 30);
  assertEquals(openedLastDay(recent(30, 2), NOW), 30);
  assertEquals(openedLastDay(recent(30, 25), NOW), 0);
  const full = plan(queueOf(3), recent(30, 2), NOW);
  assertEquals(full.filter((p) => !p.skip && !p.deferred).length, 0);
  assertEquals(full.every((p) => p.deferred), true);
  const left = plan(queueOf(8), recent(27, 2), NOW);
  assertEquals(left.filter((p) => !p.skip && !p.deferred).length, 3);
  const old = plan(queueOf(8), recent(30, 30), NOW);
  assertEquals(old.filter((p) => !p.skip && !p.deferred).length, 5);
});

Deno.test("report queue: duplicates use no room and the queue is numbered by receivedAt", () => {
  const dupes = queueOf(6);
  const issues = dupes.slice(0, 4).map((q, i) => ({
    title: `[Hune report ${i + 1}] x`,
    body: q.body,
    createdAt: NOW.toISOString(),
  }));
  const planned = plan(dupes, issues, NOW);
  assertEquals(planned.filter((p) => p.skip).length, 4);
  assertEquals(planned.filter((p) => !p.skip && !p.deferred).length, 2);
  const late = { ...item(ID_A, "Late"), receivedAt: "2026-12-17T11:00:00Z" };
  const early = { ...item(ID_B, "Early"), receivedAt: "2026-12-17T09:00:00Z" };
  const [first, second] = plan([late, early], [], NOW);
  assertEquals([first.id, first.number], [ID_B, 1]);
  assertEquals([second.id, second.number], [ID_A, 2]);
});
