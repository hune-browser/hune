// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import { announces, fileName } from "../done.ts";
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
  announced: new Set<unknown>(),
  panelOpen: false,
  active: true,
  privateWindow: false,
};

function testAnnounces(): void {
  const d = {};
  assert(announces(done, d, here), "a finished download is announced");
  assert(!announces({ ...done, succeeded: false }, d, here), "still running");
  assert(!announces({ ...done, path: "" }, d, here), "no file");
  assert(
    !announces(done, d, { ...here, announced: new Set([d]) }),
    "only once",
  );
  assert(!announces(done, d, { ...here, panelOpen: true }), "panel open");
  assert(!announces(done, d, { ...here, active: false }), "another window");
  assert(
    !announces({ ...done, isPrivate: true }, d, here),
    "private download, normal window",
  );
  assert(
    announces({ ...done, isPrivate: true }, d, {
      ...here,
      privateWindow: true,
    }),
    "private download, private window",
  );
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
    { name: "file name from a path", fn: testFileName },
  ];
  await runTests("huneDownloads.test.ts", tests);
}
