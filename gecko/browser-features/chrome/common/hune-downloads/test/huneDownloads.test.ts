// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import { announces, fileName, firstFinish } from "../done.ts";
import {
  assert,
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

const done = {
  succeeded: true,
  path: "C:\\Users\\a\\report.pdf",
  isPrivate: false,
};
const here = {
  panelOpen: false,
  active: true,
  privateWindow: false,
};

function testAnnounces(): void {
  assert(announces(done, here), "a finished download is announced");
  assert(!announces({ ...done, succeeded: false }, here), "still running");
  assert(!announces({ ...done, path: "" }, here), "no file");
  assert(!announces(done, { ...here, panelOpen: true }), "panel open");
  assert(!announces(done, { ...here, active: false }), "another window");
  assert(
    !announces({ ...done, isPrivate: true }, here),
    "private download, normal window",
  );
  assert(
    announces({ ...done, isPrivate: true }, { ...here, privateWindow: true }),
    "private download, private window",
  );
}

function testFirstFinish(): void {
  const known = new WeakSet<object>();
  const d = {};
  assert(!firstFinish(known, d, false), "running: not an end");
  assert(firstFinish(known, d, true), "the first time it is seen finished");
  assert(!firstFinish(known, d, true), "a later change is not another end");
  const old = {};
  known.add(old);
  assert(!firstFinish(known, old, true), "one finished before: never");
}

function testFileName(): void {
  assertEquals(fileName("C:\\Users\\a\\report.pdf"), "report.pdf", "windows");
  assertEquals(fileName("/home/a/report.pdf"), "report.pdf", "posix");
  assertEquals(fileName("report.pdf"), "report.pdf", "bare");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    {
      name: "a finished download is announced once, where the user is",
      fn: testAnnounces,
    },
    { name: "an end is seen once", fn: testFirstFinish },
    { name: "file name from a path", fn: testFileName },
  ];
  await runTests("huneDownloads.test.ts", tests);
}
