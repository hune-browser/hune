// SPDX-License-Identifier: MPL-2.0
//
// Issue 48: the component sheet (hune://test) covers every section, the
// bench captures it and the RC6 screens, and the QA check reads it right.
//
//   deno test -A hune/testpage_test.ts

import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import * as path from "@std/path";
import {
  TEST_PAGE_MEASURE,
  TEST_PAGE_SECTIONS,
  testPageProblems,
  type TestPageReport,
} from "./qa-testpage.ts";
import { HUNE_TEST_SECTIONS, SCREENS } from "./visual.ts";

const pages = path.join(import.meta.dirname!, "chrome", "pages");
const html = Deno.readTextFileSync(path.join(pages, "hune-test.html"));

Deno.test("test page: every section the QA and the bench name is in the page", () => {
  const ids = [...html.matchAll(/<section id="([a-z-]+)"/g)].map((m) => m[1]);
  assertEquals(ids, TEST_PAGE_SECTIONS);
  assertEquals(HUNE_TEST_SECTIONS.map(([id]) => id), TEST_PAGE_SECTIONS);
  for (const need of ["tabs", "plates", "toasts", "empty"]) {
    assert(ids.includes(need), need);
  }
});

Deno.test("test page: the bench lists the RC6 screens", () => {
  const ids = new Set(SCREENS.map((s) => s.id));
  for (
    const id of [
      "menu-layout",
      "folders-icons-only",
      "welcome-import-running",
      "welcome-import-done",
      "welcome-extensions",
      "compact-peek",
      "compact-top-reveal",
      "undo-toast",
      "zoom-indicator",
      ...HUNE_TEST_SECTIONS.map(([s]) => `hune-test-${s}`),
    ]
  ) {
    assert(ids.has(id), `bench screen ${id}`);
  }
  assertEquals(ids.size, SCREENS.length, "screen ids are unique");
  for (const id of ["undo-toast", "zoom-indicator"]) {
    assert(
      SCREENS.find((s) => s.id === id)?.after,
      `${id} puts its state back`,
    );
  }
});

Deno.test("test page: no Firefox or Floorp in what the page shows, and no remote load", () => {
  const css = Deno.readTextFileSync(path.join(pages, "hune-test.css"));
  assert(!/firefox|floorp/i.test(html), "visible name in the html");
  assert(!/firefox|floorp/i.test(css), "name in the css");
  assert(!/https?:\/\//.test(html), "a remote URL in the html");
});

/** The measuring script against a small fake page. */
function measure(
  opts: {
    ids?: string[];
    boxes?: Array<
      {
        right?: number;
        left?: number;
        client?: number;
        scroll?: number;
        overflow?: string;
        bg?: string;
        swatch?: boolean;
        tip?: boolean;
      }
    >;
    theme?: string;
    scroll?: number;
  } = {},
): TestPageReport {
  const rect = (right = 100, left = 0) => ({
    width: right - left,
    height: 20,
    right,
    left,
  });
  const el = (b: NonNullable<typeof opts.boxes>[number], i: number) => ({
    localName: "div",
    id: "",
    className: b.swatch ? "swatch" : b.tip ? "ttw" : "",
    matches: (sel: string) => !!b.tip && sel.includes(".ttw"),
    textContent: `e${i}`,
    clientWidth: b.client ?? 100,
    scrollWidth: b.scroll ?? b.client ?? 100,
    getBoundingClientRect: () => rect(b.right, b.left),
    style: b,
  });
  const boxes = (opts.boxes ?? []).map(el);
  const doc = {
    documentElement: {
      clientWidth: 1000,
      scrollWidth: 1000 + (opts.scroll ?? 0),
      getAttribute: () => opts.theme ?? "day",
    },
    getElementById: (id: string) =>
      (opts.ids ?? TEST_PAGE_SECTIONS).includes(id)
        ? { getBoundingClientRect: () => rect() }
        : null,
    querySelectorAll: (sel: string) =>
      sel === "main *" ? boxes : boxes.filter((b) => b.style.swatch),
  };
  const getComputedStyle = (
    e: { style: { overflow?: string; bg?: string } },
  ) => ({
    overflowX: e.style.overflow ?? "visible",
    backgroundColor: e.style.bg ?? "rgb(1, 2, 3)",
  });
  return new Function(
    "document",
    "getComputedStyle",
    `return (function () {${TEST_PAGE_MEASURE}}).apply(null, [arguments[2]]);`,
  )(doc, getComputedStyle, TEST_PAGE_SECTIONS) as TestPageReport;
}

Deno.test("test page: a sheet that fits reports nothing", () => {
  const r = measure({ boxes: [{ swatch: true }, {}] });
  assertEquals(testPageProblems(r, "day"), []);
});

Deno.test("test page: a missing section, an overflow and an empty token are named", () => {
  const r = measure({
    ids: TEST_PAGE_SECTIONS.filter((s) => s !== "toasts"),
    boxes: [
      { right: 1200 },
      { client: 100, scroll: 160 },
      { client: 100, scroll: 160, overflow: "hidden" },
      { client: 100, scroll: 160, tip: true },
      { swatch: true, bg: "rgba(0, 0, 0, 0)" },
    ],
    scroll: 40,
  });
  const text = testPageProblems(r, "day").join(" | ");
  assertStringIncludes(text, "sections not drawn: toasts");
  assertStringIncludes(text, "scrolls sideways by 40px");
  assertEquals(r.wide.length, 1);
  assertEquals(
    r.spill.length,
    1,
    "a clipped block or a tooltip host is not a spill",
  );
  assertStringIncludes(text, "resolve to nothing");
  assertStringIncludes(
    testPageProblems(measure({ theme: "night" }), "day").join(),
    "theme is night",
  );
});
