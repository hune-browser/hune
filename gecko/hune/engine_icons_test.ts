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
  assert(ids.has("you"), "You.com has a packaged mark");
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

Deno.test("every browser mark named by import.js is a packaged SVG, and the fallback is a letter, not a globe", () => {
  const script = Deno.readTextFileSync(
    path.join(HERE, "chrome", "pages", "import.js"),
  );
  const table = script.match(/const LOGO = \{([^}]*)\}/)![1];
  const ids = new Set(
    [...table.matchAll(/:\s*"([a-z0-9]+)"/g)].map((m) => m[1]),
  );
  for (
    const id of [
      "chrome",
      "edge",
      "fox",
      "zen",
      "brave",
      "opera",
      "vivaldi",
      "arc",
      "safari",
      "librewolf",
      "chromium",
      "waterfox",
      "360",
    ]
  ) assert(ids.has(id), `${id} is in the table`);
  for (const id of ids) {
    const svg = Deno.readTextFileSync(
      path.join(HERE, "chrome", "pages", "browsers", `${id}.svg`),
    );
    assert(svg.startsWith("<svg") && svg.includes(' d="'), id);
    assert(!svg.includes("<text"), `${id} is a letter tile`);
  }
  assert(
    !script.includes("<circle") &&
      !/createElementNS\(ns, "circle"/.test(script),
    "no globe left",
  );
  // A table entry also needs a source key the importer can produce.
  for (const key of ["chrome", "chromium-edge", "firefox", "zen", "brave"]) {
    assert(new RegExp(`["']?${key}["']?:`).test(table), key);
  }
});

Deno.test("A5 : the Google mark is Google's four-colour G, not the one-colour placeholder", () => {
  const svg = Deno.readTextFileSync(path.join(ENGINES, "google.svg"));
  for (const colour of ["#EA4335", "#4285F4", "#FBBC05", "#34A853"]) {
    assert(svg.includes(colour), `${colour} in the G`);
  }
  // The placeholder's single path, by its start.
  assert(!svg.includes("M12.48 10.92v3.28h7.84"), "placeholder left");
});

Deno.test("O7 : 360 Secure Browser shows its program's icon, else an honest generic mark", () => {
  const svg = Deno.readTextFileSync(
    path.join(HERE, "chrome", "pages", "browsers", "360.svg"),
  );
  assert(!svg.includes("#19B34A"), "the drawn green ring is gone");
  const script = Deno.readTextFileSync(
    path.join(HERE, "chrome", "pages", "import.js"),
  );
  assert(
    /"chromium-360se": \["%AD%\\\\360se6/.test(script),
    "360se.exe is looked up",
  );
  // The program's own icon comes before any packaged mark.
  assert(
    /return \(await programIcon\(key\)\) \?\? packagedLogo\(key\);/.test(
      script,
    ),
  );
  const notices = Deno.readTextFileSync(
    path.join(HERE, "..", "..", "THIRD-PARTY-NOTICES.md"),
  );
  assert(/360 Secure Browser \(`360\.svg`\): a generic/.test(notices));
  assert(/Google \(`google\.svg`\)/.test(notices));
});

Deno.test("every engine and browser mark sits on the same plate", () => {
  const marks = [
    ...[...Deno.readDirSync(ENGINES)].map((e) => path.join(ENGINES, e.name)),
    ...[...Deno.readDirSync(path.join(HERE, "chrome", "pages", "browsers"))]
      .map((e) => path.join(HERE, "chrome", "pages", "browsers", e.name)),
  ].filter((f) => f.endsWith(".svg"));
  for (const f of marks) {
    const svg = Deno.readTextFileSync(f);
    assert(
      svg.includes('viewBox="0 0 32 32"') &&
        svg.includes('<rect width="32" height="32" rx="8" fill="#fff"/>'),
      `${path.basename(f)} has the 32 px white plate, rounded 8`,
    );
  }
  const tokens = Deno.readTextFileSync(
    path.join(HERE, "chrome", "theme", "tokens.css"),
  );
  for (
    const t of [
      "--brand-plate:",
      "--brand-plate-size:",
      "--brand-plate-radius:",
    ]
  ) assert(tokens.includes(t), t);
  // Every page that shows a logo draws it on the plate.
  const pages = path.join(HERE, "chrome", "pages");
  for (
    const [file, selector] of [
      ["welcome.css", "\n.logo {"],
      ["import.css", ".imp-avatar {"],
      ["import.css", ".ext-icon {"],
      ["settings.css", ".engine .engine-icon {"],
    ]
  ) {
    const css = Deno.readTextFileSync(path.join(pages, file));
    const at = css.indexOf(selector);
    assert(at >= 0, `${file} ${selector}`);
    const rule = css.slice(at, css.indexOf("}", at));
    assert(rule.includes("var(--brand-plate)"), `${file} ${selector} plate`);
    assert(
      rule.includes("var(--brand-plate-radius)"),
      `${file} ${selector} radius`,
    );
  }
});
