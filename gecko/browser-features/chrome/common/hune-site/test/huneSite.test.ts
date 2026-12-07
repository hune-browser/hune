// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  connectionLabelId,
  connectionState,
  permissionRows,
} from "../types.ts";
import {
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

const POLICY = 4;
const labels: Record<string, string> = {
  camera: "Use the camera",
  geo: "Access your location",
};

function testPermissionRows(): void {
  const rows = permissionRows(
    [
      { id: "camera", state: 1, scope: 1 },
      { id: "unknown", state: 1, scope: 1 },
      { id: "geo", state: 2, scope: POLICY },
      { id: "camera", state: 1, scope: 2 },
    ],
    (id) => labels[id] ?? null,
    POLICY,
  );
  assertEquals(rows.length, 2, "unnamed and repeated permissions left out");
  assertEquals(rows[0].id, "geo", "sorted by name");
  assertEquals(rows[0].removable, false, "policy permissions stay");
  assertEquals(rows[1].removable, true, "others can be removed");
}

const SECURE = "trustpanel-connection-label-secure";
const INSECURE = "trustpanel-connection-label-insecure";

/** Only https may read "secure": http says "not secure", local or not. */
function testConnectionOverHttp(): void {
  assertEquals(
    connectionLabelId("http", SECURE),
    INSECURE,
    "http://127.0.0.1 is not encrypted",
  );
  assertEquals(connectionLabelId("https", SECURE), SECURE, "https is secure");
  assertEquals(
    connectionLabelId("http", INSECURE),
    INSECURE,
    "an insecure label stays",
  );
  assertEquals(
    connectionLabelId("file", SECURE),
    SECURE,
    "other schemes keep Firefox's label",
  );
  assertEquals(connectionState("http", "file"), "not-secure", "no lock");
  assertEquals(connectionState("https", "secure"), "secure", "https keeps it");
  assertEquals(connectionState("file", "file"), "file", "file pages stay");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "permission rows", fn: testPermissionRows },
    { name: "connection over http", fn: testConnectionOverHttp },
  ];
  await runTests("huneSite.test.ts", tests);
}
