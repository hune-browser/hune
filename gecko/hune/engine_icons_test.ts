// SPDX-License-Identifier: MPL-2.0
//
// The packaged search engine marks (hune/chrome/pages/engines): every mark
// the picker script names exists, none is a letter tile, and the address
// bar's icons of the engines Hune adds (policies.json) are the same files.

import { assert, assertEquals } from "@std/assert";
import * as path from "@std/path";

const HERE = path.dirname(path.fromFileUrl(import.meta.url));
const ENGINES = path.join(HERE, "chrome", "pages", "engines");

Deno.test("every mark named by engine-icons.js is a packaged SVG with no letter", () => {
  const script = Deno.readTextFileSync(
    path.join(HERE, "chrome", "pages", "engine-icons.js"),
  );
  const ids = new Set([...script.matchAll(/, "([a-z]+)"\]/g)].map((m) => m[1]));
  assert(ids.size >= 8, "the table names the common engines");
  for (const id of ids) {
    const svg = Deno.readTextFileSync(path.join(ENGINES, `${id}.svg`));
    assert(svg.startsWith("<svg"), id);
    assert(!svg.includes("<text"), `${id} is a letter tile`);
  }
});

Deno.test("the policy engines' icons are the packaged marks", () => {
  const policies = JSON.parse(
    Deno.readTextFileSync(path.join(HERE, "policies", "policies.json")),
  );
  const added: Array<{ Name: string; IconURL: string }> =
    policies.policies.SearchEngines.Add;
  const ids: Record<string, string> = {
    "Brave Search": "brave",
    "Qwant": "qwant",
    "Ecosia": "ecosia",
  };
  for (const [name, id] of Object.entries(ids)) {
    const engine = added.find((e) => e.Name === name);
    assert(engine, name);
    const prefix = "data:image/svg+xml,";
    assert(engine.IconURL.startsWith(prefix), name);
    assertEquals(
      decodeURIComponent(engine.IconURL.slice(prefix.length)),
      Deno.readTextFileSync(path.join(ENGINES, `${id}.svg`)).trim(),
      name,
    );
  }
});
