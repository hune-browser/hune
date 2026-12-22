// SPDX-License-Identifier: MPL-2.0
//
// The error pages wear Hune's design: pages.css covers them and the last
// about: pages, the gust line is a chrome: file (the pages' policy refuses
// data:), and the QA check `theme-errors` tells Firefox's page from Hune's
// (hune/qa-theme-errors.ts).

import { assert, assertEquals } from "@std/assert";
import { errorFaults, type ErrorMeasure } from "./qa-theme-errors.ts";

const THEME = new URL("./chrome/theme/", import.meta.url);
const read = (f: string) => Deno.readTextFileSync(new URL(f, THEME));

Deno.test("errors: pages.css covers the crashed tab and the last about: pages", () => {
  const css = read("pages.css");
  for (const page of ["about:about", "about:processes", "about:policies"]) {
    assertEquals(css.split(`url-prefix("${page}")`).length - 1, 2, page);
  }
  assert(
    css.includes(
      'url-prefix("about:httpsonlyerror"), url-prefix("about:tabcrashed") {',
    ),
  );
  assert(css.includes('mask: url("chrome://hune/content/gust.svg")'));
  assert(read("gust.svg").startsWith("<svg"));
});

// Measured on main (1.0.3): the block in the middle of the page, Hune's
// mark not drawn (a data: mask the page's policy refuses), the retry
// button on the right.
const firefox: ErrorMeasure = {
  top: 0.4,
  gust: 'url("data:image/svg+xml,%3Csvg")',
  gustWidth: "44px",
  buttonOffset: 385,
  font: "Red Hat Display, system-ui, sans-serif",
};

const hune: ErrorMeasure = {
  top: 0.22,
  gust: 'url("chrome://hune/content/gust.svg")',
  gustWidth: "120px",
  buttonOffset: 0,
  font: "Red Hat Display, system-ui, sans-serif",
};

Deno.test("errors: Firefox's page is a fault, Hune's is not", () => {
  assertEquals(errorFaults(firefox).length, 4);
  assertEquals(errorFaults(hune), []);
  assertEquals(errorFaults({ ...hune, buttonOffset: null }), []);
});
