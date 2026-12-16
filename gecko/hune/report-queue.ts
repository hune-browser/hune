// SPDX-License-Identifier: MPL-2.0
//
// The planning half of .github/workflows/hune-reports.yml: from the Worker's
// queue and the issues already labelled hune-report, which queued reports
// get a new issue (and which number) and which already have one (they are
// only acknowledged). Tested by hune/report_queue_test.ts.
//
// A report's number is written without a "#" ("[Hune report 7] ...", "Hune
// report no. 7"): GitHub would turn "#7" into a link to issue or PR 7 and
// add an unrelated entry to its timeline.
//
// deno run hune/report-queue.ts <queue.json> <issues.json>
//   prints one JSON object per line: { id, skip, number, title, body, labels }

export interface QueueItem {
  id: string;
  title: string;
  body: string;
  labels?: string[];
}

export interface IssueRef {
  title?: string;
  body?: string;
}

export interface Planned {
  id: string;
  skip: boolean;
  number: number;
  title: string;
  body: string;
  labels: string[];
}

/** The highest report number in the issues' titles (0 when there is none). */
export function lastNumber(issues: IssueRef[]): number {
  let last = 0;
  for (const issue of issues) {
    const m = /^\[Hune report #?(\d+)\]/.exec(issue.title ?? "");
    if (m) last = Math.max(last, Number(m[1]));
  }
  return last;
}

/** Whether an issue already carries the report's marker. */
export function alreadyOpen(issues: IssueRef[], id: string): boolean {
  const marker = "hune-report: " + id;
  return issues.some((issue) => (issue.body ?? "").includes(marker));
}

export function plan(queue: QueueItem[], issues: IssueRef[]): Planned[] {
  let next = lastNumber(issues) + 1;
  return queue.map((item) => {
    if (alreadyOpen(issues, item.id)) {
      return {
        id: item.id,
        skip: true,
        number: 0,
        title: "",
        body: "",
        labels: [],
      };
    }
    const number = next++;
    return {
      id: item.id,
      skip: false,
      number,
      title: `[Hune report ${number}] ${item.title}`,
      body: `> **Hune report no. ${number}**\n\n${item.body}`,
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
