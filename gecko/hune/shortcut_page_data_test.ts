// SPDX-License-Identifier: MPL-2.0
//
// The shortcut list of Settings is the one list of the window (CA-56).
//
//   deno test -A hune/shortcut_page_data_test.ts

import { assert, assertEquals } from "@std/assert";
import { DATA_FILE, renderData } from "./shortcut-page-data.ts";
import { SHORTCUT_LIST } from "../browser-features/chrome/common/hune-theme/shortcut-list.ts";

Deno.test("Settings' shortcut data equals the list of the window", () => {
  const now = Deno.readTextFileSync(DATA_FILE).replaceAll("\r\n", "\n");
  assertEquals(
    now,
    renderData(),
    "run: deno run -A hune/shortcut-page-data.ts",
  );
});

Deno.test("every shortcut of the list reaches the page", () => {
  const data = Deno.readTextFileSync(DATA_FILE);
  for (const e of SHORTCUT_LIST) {
    assert(data.includes(JSON.stringify(e.action)), `missing: ${e.action}`);
  }
});

Deno.test("the settings page reads the list, not a copy", () => {
  const page = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.js", import.meta.url),
  );
  assert(page.includes("HuneShortcutList"));
  assert(!page.includes('["Ctrl+Shift+Y", "Downloads"]'));
  const html = Deno.readTextFileSync(
    new URL("./chrome/pages/settings.html", import.meta.url),
  );
  assert(html.includes("shortcut-data.js"));
});
