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

// An entry with no <key> behind it is run by Hune's own code or by Firefox's:
// only these are. Ctrl+Shift+Y was listed for Downloads and did nothing on
// Windows, where it redoes.
Deno.test("a listed shortcut with no key id has a handler", () => {
  assertEquals(
    SHORTCUT_LIST.filter((e) => e.ids.length === 0).map((e) => e.keys),
    ["Ctrl+Tab", "F2", "Ctrl+Alt+wheel", "F12", "Alt+click"],
  );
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
