// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  connectionLabelId,
  connectionState,
  INSECURE_HEADER_ID,
  insecureHeaderId,
  permissionRows,
  plainHttp,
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

/** Plain http gets a calm card; a certificate error keeps Firefox's alert. */
function testCalmInsecureCard(): void {
  assertEquals(plainHttp("http", "not-secure"), true, "http is calm");
  assertEquals(plainHttp("https", "cert-error-page"), false, "cert error");
  assertEquals(
    plainHttp("https", "not-secure"),
    false,
    "https keeps the alert",
  );
  assertEquals(plainHttp("file", "file"), false, "file pages are untouched");
  assertEquals(insecureHeaderId(true), INSECURE, "neutral header");
  assertEquals(insecureHeaderId(false), INSECURE_HEADER_ID, "alert header");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "permission rows", fn: testPermissionRows },
    { name: "connection over http", fn: testConnectionOverHttp },
    { name: "calm card over http", fn: testCalmInsecureCard },
  ];
  await runTests("huneSite.test.ts", tests);
}
