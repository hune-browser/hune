// SPDX-License-Identifier: MPL-2.0
//
// The planning half of .github/workflows/hune-reports.yml: from the Worker's
// queue and the issues already labelled hune-report, which queued reports
// get a new issue (and which number) and which already have one (they are
// only acknowledged). Tested by hune/report_queue_test.ts.
//
// A report's number is written "n°7" ("[Hune report n°7] ...", "Hune report
// no. 7"), never "#7": GitHub would turn "#7" into a link to issue or PR 7
// and add an unrelated entry to its timeline. The older "[Hune report 7]"
// titles are still counted.
//
// deno run hune/report-queue.ts <queue.json> <issues.json>
//   prints one JSON object per line: { id, skip, number, title, body, labels }

/** Hard caps: reports opened per run and per rolling 24 hours. Past them a
 * report stays queued (not acknowledged) and is taken at a later run. */
export const MAX_PER_RUN = 5;
export const MAX_PER_DAY = 30;

export interface QueueItem {
  id: string;
  receivedAt?: string;
  title: string;
  body: string;
  labels?: string[];
}

export interface IssueRef {
  createdAt?: string;
  title?: string;
  body?: string;
}

export interface Planned {
  id: string;
  skip: boolean;
  /** Not opened this run because of a cap: left in the queue. */
  deferred: boolean;
  number: number;
  title: string;
  body: string;
  labels: string[];
}

/** The highest report number in the issues' titles (0 when there is none). */
export function lastNumber(issues: IssueRef[]): number {
  let last = 0;
  for (const issue of issues) {
    const m = /^\[Hune report (?:#|n°|no\. ?)?(\d+)\]/.exec(issue.title ?? "");
    if (m) last = Math.max(last, Number(m[1]));
  }
  return last;
}

/** Whether an issue already carries the report's marker. */
export function alreadyOpen(issues: IssueRef[], id: string): boolean {
  const marker = "hune-report: " + id;
  return issues.some((issue) => (issue.body ?? "").includes(marker));
}

/** Issues created in the 24 hours before `now`. */
export function openedLastDay(issues: IssueRef[], now: Date): number {
  const since = now.getTime() - 24 * 3600 * 1000;
  return issues.filter((i) => {
    const t = Date.parse(i.createdAt ?? "");
    return Number.isFinite(t) && t >= since;
  }).length;
}

export function plan(
  queue: QueueItem[],
  issues: IssueRef[],
  now: Date = new Date(),
  limits = { perRun: MAX_PER_RUN, perDay: MAX_PER_DAY },
): Planned[] {
  let next = lastNumber(issues) + 1;
  let room = Math.min(
    limits.perRun,
    Math.max(0, limits.perDay - openedLastDay(issues, now)),
  );
  const ordered = queue.map((item, i) => ({ item, i })).sort((a, b) =>
    String(a.item.receivedAt ?? "").localeCompare(
      String(b.item.receivedAt ?? ""),
    ) || a.i - b.i
  ).map((x) => x.item);
  return ordered.map((item) => {
    const none = {
      id: item.id,
      skip: false,
      deferred: false,
      number: 0,
      title: "",
      body: "",
      labels: [] as string[],
    };
    if (alreadyOpen(issues, item.id)) return { ...none, skip: true };
    if (room <= 0) return { ...none, deferred: true };
    room--;
    const number = next++;
    return {
      ...none,
      number,
      title: `[Hune report n°${number}] ${item.title}`,
      body: `> **Hune report no. ${number}**

${item.body}`,
      labels: item.labels ?? [],
    };
  });
}

if (import.meta.main) {
  const [queueFile, issuesFile] = Deno.args;
  const queue = JSON.parse(await Deno.readTextFile(queueFile));
  const issues = JSON.parse(await Deno.readTextFile(issuesFile));
  for (const item of plan(queue, issues)) console.log(JSON.stringify(item));
}
