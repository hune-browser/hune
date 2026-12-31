// SPDX-License-Identifier: MPL-2.0
//
// Prefs that bring a fix of a later Firefox to the locked runtime
// (hune/prefs/hune.js, "Mozilla's fixes that Hune's Firefox does not have
// yet"): there while the runtime is older, removed once it has the fix. The
// live side is QA `stream-upload`.
//
//   deno test -A hune/upstream_prefs_test.ts

import { assertEquals } from "@std/assert";
import * as path from "@std/path";
import { huneprefs } from "./apply.ts";
import { compareVersions } from "./upstream.ts";

Deno.test("dom.fetch.streaming_upload is off until the runtime is Firefox 162.0.2", () => {
  const lock = JSON.parse(
    Deno.readTextFileSync(
      path.fromFileUrl(
        new URL("../floorp-runtime.lock.json", import.meta.url),
      ),
    ),
  );
  const { version } = lock.artifacts.find((a: { platform: string }) =>
    a.platform === "windows"
  );
  const found = [
    ...huneprefs().matchAll(/^pref\("dom\.fetch\.streaming_upload", (.+)\);/gm),
  ].map((m) => m[1]);
  assertEquals(
    found,
    compareVersions(version, "162.0.2") < 0 ? ["false"] : [],
    `runtime Firefox ${version}: Mozilla's own default is off from 162.0.2, ` +
      "remove the pref and this test",
  );
});
