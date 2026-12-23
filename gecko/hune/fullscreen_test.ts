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

Deno.test("#136 the card slides 16 px, from 48 px down to 64 px", () => {
  const main = CSS.slice(0, CSS.indexOf("@media (prefers-reduced-motion"));
  assert(/opacity: 0;\s*translate: 0 48px;/.test(main), "hidden at 48 px");
  assert(
    /@starting-style \{\s*opacity: 0;\s*translate: 0 48px;/.test(main),
    "starts at 48 px",
  );
  assert(
    /&:is\(\[onscreen\], \[ontop\]\) \{\s*opacity: 1;\s*translate: 0 64px;/
      .test(main),
    "shown at 64 px",
  );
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
      // The card's own path: 48 px hidden, 64 px shown.
      translate: `0px ${Math.round(48 + 16 * o)}px`,
      hidden: i >= 52,
    };
  });
  assertEquals(noticeFaults(fade, false), []);
  const still = run(() => ({
    opacity: 1,
    translate: "0px 64px",
    hidden: false,
  }));
  const faults = noticeFaults(still, false);
  assert(faults.some((f) => f.includes("fade in")));
  assert(faults.some((f) => f.includes("transitionend")));
  assert(faults.some((f) => f.includes("slide")));
  const reduced = run((i) => ({
    opacity: i < 10 ? i / 10 : i < 40 ? 1 : Math.max(0, 1 - (i - 40) / 10),
    translate: "0px 64px",
    hidden: i >= 52,
  }));
  assertEquals(noticeFaults(reduced, true), []);
  assert(noticeFaults(fade, true).some((f) => f.includes("slides")));
});

Deno.test("#136 the card's place: inside the page, in its top fifth, centred", async () => {
  const { noticeLookFaults } = await import("./qa-fullscreen.ts");
  // As measured headless on the Windows build, day.
  const card = {
    rect: { x: 513.78, y: 64, w: 412.42, h: 48 },
    view: { w: 1440, h: 900 },
    radius: "16px",
    background: "rgb(255, 250, 243)",
    panel: "rgb(255, 250, 243)",
    color: "rgb(43, 33, 24)",
    plate: "32px x 32px",
    button: "rgba(0, 0, 0, 0)",
    text: "127.0.0.1 is now full screen",
  };
  assertEquals(noticeLookFaults(card), []);
  const at = (y: number) =>
    noticeLookFaults({ ...card, rect: { ...card.rect, y } }).length;
  assertEquals(at(0), 1, "against the top edge");
  assertEquals(at(47), 1, "just above 48 px");
  assertEquals(at(132), 0, "its foot at 180 px, a fifth of 900");
  assertEquals(at(133), 1, "its foot past a fifth");
  assertEquals(
    noticeLookFaults({ ...card, rect: { ...card.rect, x: 600 } }).length,
    1,
    "off centre",
  );
});
