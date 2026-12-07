// SPDX-License-Identifier: MPL-2.0
//
// CA-62: every row of the settings page before the redesign has a home in
// hune/chrome/pages/settings.js, or a recorded removal with its reason
// (hune/settings-coverage.json). A moved or dropped setting fails here.
//
//   deno test -A hune/settings_coverage_test.ts

import { assert } from "@std/assert";

interface Spot {
  section: string;
  label: string;
  pref?: string;
}
interface Entry {
  old: Spot;
  status: "control" | "removed";
  new?: Spot;
  alsoFrom?: Spot;
  reason?: string;
}

const dir = new URL("./", import.meta.url);
const coverage: { settings: Entry[] } = JSON.parse(
  Deno.readTextFileSync(new URL("settings-coverage.json", dir)),
);
const source = Deno.readTextFileSync(
  new URL("chrome/pages/settings.js", dir),
);

/** The text of each section of the page, by id. */
function sections(): Map<string, string> {
  const starts = [
    ...source.matchAll(/\r?\n {4}\{\r?\n {6}id: "([a-z-]+)",/g),
  ];
  const out = new Map<string, string>();
  starts.forEach((m, i) => {
    out.set(
      m[1],
      source.slice(m.index, starts[i + 1]?.index ?? source.length),
    );
  });
  return out;
}

const has = (text: string, label: string) =>
  text.includes(`label: ${JSON.stringify(label)}`) ||
  text.includes(`title: ${JSON.stringify(label)}`);

Deno.test("the coverage list holds every old row, and each has a home", () => {
  const page = sections();
  assert(coverage.settings.length >= 53, "the list lost rows");
  const missing: string[] = [];
  for (const e of coverage.settings) {
    const name = `${e.old.section} / ${e.old.label}`;
    if (e.status === "removed") {
      if (!e.reason || e.reason.length < 20) {
        missing.push(`${name}: a removal needs its reason`);
      }
      continue;
    }
    const spots = [e.new, e.alsoFrom].filter((s): s is Spot => !!s);
    if (!e.new) missing.push(`${name}: no new place`);
    for (const s of spots) {
      const text = page.get(s.section);
      if (!text) {
        missing.push(`${name}: no section "${s.section}"`);
        continue;
      }
      if (!has(text, s.label)) {
        missing.push(`${name}: no "${s.label}" in ${s.section}`);
      }
      if (s.pref && !text.includes(JSON.stringify(s.pref))) {
        missing.push(`${name}: ${s.pref} is not written in ${s.section}`);
      }
    }
  }
  assert(missing.length === 0, missing.join("\n"));
});

Deno.test("the wallpaper setting is reachable from General and from the new tab's link", () => {
  const page = sections();
  assert(has(page.get("general")!, "New tab background"));
  assert(has(page.get("appearance")!, "Background"));
  const newtab = Deno.readTextFileSync(new URL("chrome/pages/newtab.js", dir));
  assert(newtab.includes("about:settings#wallpaper"));
  assert(source.includes('"#wallpaper"'), "the page ignores #wallpaper");
});

Deno.test("the picture-in-picture button on videos has its off-by-default setting", () => {
  const text = sections().get("tabs")!;
  assert(
    text.includes(
      "media.videocontrols.picture-in-picture.video-toggle.enabled",
    ),
  );
  const prefs = Deno.readTextFileSync(new URL("prefs/hune.js", dir));
  assert(
    /video-toggle\.enabled",\s*false/.test(prefs),
    "hune.js must set the toggle off",
  );
});
