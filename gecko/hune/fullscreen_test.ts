// SPDX-License-Identifier: MPL-2.0
//
// The full-screen notice (#136, chrome/theme/fullscreen.css). Firefox's
// script hides the element on `transitionend`, and animates `translate`:
// the old rule in frame.css forced `transition-property: opacity, transform`,
// so nothing moved and, with reduced motion, nothing ended. The browser
// side is the QA check `fullscreen-notice` (hune/qa-fullscreen.ts).
//
//   deno test -A hune/fullscreen_test.ts

import { assert, assertEquals, assertFalse } from "@std/assert";

const read = (f: string) =>
  Deno.readTextFileSync(new URL(f, import.meta.url)).replace(/\r\n/g, "\n");
const CSS = read("./chrome/theme/fullscreen.css");

Deno.test("#136 the notice animates translate and opacity, never overridden to transform", () => {
  assertFalse(/transition-property/.test(CSS), "one transition shorthand");
  assert(
    /transition:\s*translate 140ms var\(--hune-ease-fade\), opacity 140ms var\(--hune-ease-fade\);/
      .test(CSS),
    "translate and opacity, 140 ms",
  );
  assertFalse(
    /transition[^;]*\btransform\b/.test(CSS),
    "Firefox animates translate, not transform",
  );
  assert(/&:is\(\[onscreen\], \[ontop\]\) \{\s*opacity: 1;/.test(CSS));
});

Deno.test("#136 reduced motion fades only and keeps a transition for transitionend", () => {
  const reduced = CSS.slice(CSS.indexOf("@media (prefers-reduced-motion"));
  assert(/transition:\s*opacity 140ms[^;]*!important;/.test(reduced));
  assert(/translate:\s*0 64px;/.test(reduced), "no slide");
  assertFalse(/transition:\s*none/.test(reduced));
});

Deno.test("#136 the old pill rule is gone and the card uses tokens only", () => {
  assertFalse(/pointerlockfswarning/.test(read("./chrome/theme/frame.css")));
  assertFalse(/pointerlockfswarning/.test(read("./chrome/theme/perf.css")));
  assert(
    read("./chrome/theme/hune.css").includes('@import url("fullscreen.css");'),
  );
  const code = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  assertEquals(code.match(/#[0-9a-fA-F]{3,8}\b/g), null, "no raw colour");
  assertFalse(/rgba?\(/.test(code), "no raw colour");
  for (
    const token of [
      "--hune-panel",
      "--hune-text",
      "--hune-card-shadow",
      "--hune-card-ring",
      "--hune-tint-sand",
      "--hune-r-tile",
    ]
  ) assert(CSS.includes(`var(${token})`), token);
});

Deno.test("#136 the notice stays 2.5 s", () => {
  const prefs = read("./prefs/hune.js");
  assert(prefs.includes('pref("full-screen-api.warning.timeout", 2500);'));
  assert(
    prefs.includes(
      'pref("full-screen-api.keyboardlock-warning.timeout", 2500);',
    ),
  );
});

Deno.test("#136 the QA thresholds: a fade and a slide pass, a pill that never moves fails", async () => {
  const { noticeFaults } = await import("./qa-fullscreen.ts");
  const run = (
    frame: (
      i: number,
    ) => { opacity: number; translate: string; hidden: boolean },
  ) =>
    Array.from({ length: 60 }, (_, i) => ({
      t: i * 16,
      onscreen: false,
      ...frame(i),
    }));
  // 0 -> 1 over 10 frames, held, 1 -> 0 over 10 frames, hidden at the end.
  const fade = run((i) => {
    const o = i < 10 ? i / 10 : i < 40 ? 1 : Math.max(0, 1 - (i - 40) / 10);
    return {
      opacity: o,
      translate: `0px ${Math.round(-8 + 20 * o)}px`,
      hidden: i >= 52,
    };
  });
  assertEquals(noticeFaults(fade, false), []);
  const still = run(() => ({
    opacity: 1,
    translate: "0px 50px",
    hidden: false,
  }));
  const faults = noticeFaults(still, false);
  assert(faults.some((f) => f.includes("fade in")));
  assert(faults.some((f) => f.includes("transitionend")));
  assert(faults.some((f) => f.includes("slide")));
  const reduced = run((i) => ({
    opacity: i < 10 ? i / 10 : i < 40 ? 1 : Math.max(0, 1 - (i - 40) / 10),
    translate: "0px 12px",
    hidden: i >= 52,
  }));
  assertEquals(noticeFaults(reduced, true), []);
  assert(noticeFaults(fade, true).some((f) => f.includes("slides")));
});
