// SPDX-License-Identifier: MPL-2.0
//
// RC17 (Thomas's hand test of RC16, the address field): the QA's fault
// readers and the source promises; the behaviour is proved on CI by
// hune/qa-rc17urlbar.ts.
//
//   deno test -A --unstable-sloppy-imports hune/rc17urlbar_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  fadeFaults,
  type Ink,
  type PillRead,
  typedFaults,
  type TypedRead,
  zoomPillFaults,
} from "./qa-rc17urlbar.ts";

const SHARP: Ink = { bg: [30, 30, 30], max: 600, count: 40 };

const field = (over: Partial<TypedRead> = {}): TypedRead => ({
  value: "yy",
  focused: true,
  open: true,
  launcher: false,
  root: "",
  win: [1440, 900],
  input: { l: 400, t: 10, r: 900, b: 40 },
  field: { l: 390, t: 8, r: 910, b: 42 },
  view: { l: 390, t: 8, r: 910, b: 400 },
  first: { l: 395, t: 46, r: 905, b: 76 },
  rows: 8,
  hit: "urlbar-input",
  hitIn: true,
  opacity: 1,
  looks: [],
  ...over,
});

Deno.test("urlbar-typed: a field on show with its words reads clean", () => {
  assertEquals(typedFaults(field(), "yy", SHARP), []);
});

Deno.test("urlbar-typed: the faults of shots 76 and 77", () => {
  // Shot 77: the results drawn over the field, its words under a row.
  const over = typedFaults(
    field({
      first: { l: 395, t: 12, r: 905, b: 40 },
      hitIn: false,
      hit: "row",
    }),
    "yy",
    SHARP,
  );
  assert(over.some((f) => f.includes("covers the field")));
  assert(over.some((f) => f.includes("under row")));
  // Shot 76: the field above the window.
  const out = typedFaults(
    field({ input: { l: 400, t: -40, r: 900, b: -10 } }),
    "yy",
    SHARP,
  );
  assert(out.some((f) => f.includes("out of the window")));
  // Blurred or faded with the launcher's veil.
  const blur = typedFaults(
    field({ looks: ["browser filter blur(7px)"], opacity: 0.45 }),
    "yy",
    { bg: [30, 30, 30], max: 90, count: 2 },
  );
  assert(blur.some((f) => f.includes("faded")));
  assert(blur.some((f) => f.includes("filter blur")));
  assert(blur.some((f) => f.includes("not painted sharp")));
  assert(
    typedFaults(field({ value: "" }), "yy", SHARP)[0].includes("not the typed"),
  );
});

const pill = (over: Partial<PillRead> = {}): PillRead => ({
  present: true,
  hidden: false,
  text: "90 %",
  zoom: 0.9,
  box: { l: 850, t: 14, r: 900, b: 36 },
  urlbar: { l: 400, t: 8, r: 910, b: 42 },
  win: [1440, 900],
  opacity: 1,
  looks: [],
  hit: "hune-zoom-indicator",
  hitIn: true,
  ...over,
});

Deno.test("zoom-pill-shown: a drawn pill passes, a hidden or blank one fails", () => {
  assertEquals(zoomPillFaults(pill(), "90 %", SHARP), []);
  assert(zoomPillFaults(pill({ hidden: true }), "90 %", SHARP).length > 0);
  assert(
    zoomPillFaults(
      pill({ looks: ["page-action-buttons display none"] }),
      "90 %",
      SHARP,
    )
      .some((f) => f.includes("display none")),
  );
  assert(
    zoomPillFaults(pill(), "90 %", { bg: [], max: 20, count: 0 })
      .some((f) => f.includes("not painted")),
  );
  assert(
    zoomPillFaults(
      pill({ box: { l: 950, t: 14, r: 1000, b: 36 } }),
      "90 %",
      SHARP,
    )
      .some((f) => f.includes("not inside")),
  );
  assertEquals(zoomPillFaults({ present: false }, "90 %", SHARP), [
    "no zoom pill in the window",
  ]);
});

const ramp = (vals: number[]) => vals.map((v, i) => [i * 16, v]);

Deno.test("icon-fade: a steady fade passes, a pop or a stall fails", () => {
  assertEquals(
    fadeFaults(ramp([0, 0.15, 0.4, 0.62, 0.8, 0.92, 0.98, 1, 1, 1]), 1, 1),
    [],
  );
  assertEquals(
    fadeFaults(ramp([1, 0.85, 0.6, 0.38, 0.2, 0.08, 0.01, 0, 0, 0]), -1, 0),
    [],
  );
  assert(fadeFaults(ramp([0, 1, 1, 1, 1]), 1, 1)[0].includes("pops in"));
  assert(fadeFaults(ramp([1, 0, 0, 0, 0]), -1, 0)[0].includes("vanishes"));
  assert(
    fadeFaults(ramp([0, 0.3, 0.6, 0.2, 0.8, 1, 1]), 1, 1)
      .some((f) => f.includes("goes back")),
  );
  const slow = Array.from(
    { length: 40 },
    (_, i) => [i * 16, Math.min(1, i / 30)],
  );
  assert(fadeFaults(slow, 1, 1).some((f) => f.includes("to settle")));
  assertEquals(fadeFaults(ramp([0, 0, 0, 0]), 1, 1), ["never appears"]);
});

const read = (p: string) =>
  Deno.readTextFileSync(new URL(`../${p}`, import.meta.url));

Deno.test("urlbar-typed: the compact top bar comes down by its offset, never a transform", () => {
  const css = read("hune/chrome/theme/compact.css");
  const toolbox = css.split("}").filter((r) =>
    r.includes("#navigator-toolbox") && !r.includes("::after")
  ).join("}");
  assert(!/translateY/.test(toolbox), "no transform moves the top bar");
  assert(/top: var\(--hune-toolbox-h/.test(toolbox));
  assert(/transition: top var\(--hune-anim\)/.test(toolbox));
});

Deno.test("urlbar-typed: the sidebar's bars stay in full screen", () => {
  const ts = read("browser-features/chrome/common/hune-theme/layout.ts");
  assert(/bar\.setAttribute\("fullscreentoolbar", "true"\)/.test(ts));
});

Deno.test("zoom-pill-shown: one line, and it fades out before it goes", () => {
  const css = read("hune/chrome/theme/misc.css");
  assert(
    /#hune-zoom-indicator \{[^}]*white-space: nowrap;[^}]*flex-shrink: 0;/.test(
      css,
    ),
  );
  assert(/#hune-zoom-indicator\[hune-leaving\] \{\s*opacity: 0;/.test(css));
  const ts = read("browser-features/chrome/common/hune-zoom/index.ts");
  assert(/setAttribute\("hune-leaving", ""\)/.test(ts));
  assert(/prefers-reduced-motion: reduce/.test(ts));
});

Deno.test("icon-fade: fades in after the window's start only, cut by reduced motion", () => {
  const css = read("hune/chrome/theme/misc.css");
  const start = css.slice(css.indexOf("@starting-style"));
  assert(/:root\[hune-theme\]\[hune-fades\] #urlbar/.test(start));
  assert(/#back-button, #forward-button/.test(start));
  assert(
    /\.tabbrowser-tab:not\(\[selected\], :hover\) \.tab-close-button \{\s*opacity: 0;/
      .test(css),
  );
  const theme = read("browser-features/chrome/common/hune-theme/index.ts");
  // RC18: set after the delayed startup, or on load without its promise.
  assert(/"hune-fades"[\s\S]{0,400}delayedStartupPromise/.test(theme));
  assert(
    /prefers-reduced-motion: reduce\) \{\s*:root\[hune-theme\] \* \{\s*transition: none !important;/
      .test(read("hune/chrome/theme/compact.css")),
  );
});
