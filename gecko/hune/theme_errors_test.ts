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
  for (const icon of ["offline", "security", "crashed"]) {
    assert(
      css.includes(`url("chrome://hune/content/errors/${icon}.svg")`),
      icon,
    );
    const svg = read(`errors/${icon}.svg`);
    assert(
      svg.includes('stroke="context-fill"') &&
        svg.includes('stroke="context-stroke"'),
      icon,
    );
  }
});

Deno.test("built-in pages (#412): every page a user can meet has Hune's colours", () => {
  const css = read("pages.css");
  for (
    const page of [
      "about:pdf",
      "about:translations",
      "about:firefoxview",
      "about:keyboard",
      "about:loginsimportreport",
      "about:studies",
      "about:welcomeback",
      "about:restricted",
    ]
  ) {
    assert(css.split(`url-prefix("${page}")`).length - 1 >= 2, page);
  }
});

Deno.test("about:pdf (#420): the PDF editor card is dismissed from the start", () => {
  const prefs = Deno.readTextFileSync(
    new URL("./prefs/hune.js", import.meta.url),
  );
  assert(prefs.includes('pref("browser.aboutpdf.promo.dismissed", true);'));
});

// Firefox's look as Hune 1.0.3 shows it, written by hand: the block in the
// middle of the page, Hune's mark not drawn (a data: mask the page's policy
// refuses), the retry button on the right.
const firefox: ErrorMeasure = {
  top: 0.4,
  gust: 'url("data:image/svg+xml,%3Csvg")',
  gustWidth: "44px",
  buttonOffset: 385,
  font: "Red Hat Display, system-ui, sans-serif",
};

const hune: ErrorMeasure = {
  top: 0.22,
  gust: 'url("chrome://hune/content/errors/offline.svg") none',
  gustWidth: "64px",
  buttonOffset: 0,
  font: "Red Hat Display, system-ui, sans-serif",
};

Deno.test("errors: Firefox's page is a fault, Hune's is not", () => {
  const icon = "errors/offline.svg";
  assertEquals(errorFaults(firefox, icon).length, 4);
  assertEquals(errorFaults(hune, icon), []);
  assertEquals(errorFaults({ ...hune, buttonOffset: null }, icon), []);
  // The network error's icon where the crashed tab's is expected: only the
  // icon is wrong.
  const wrong = errorFaults(hune, "errors/crashed.svg");
  assertEquals(wrong.length, 1);
  assert(wrong[0].startsWith("not Hune's errors/crashed.svg"), wrong[0]);
  // The shield on a refused port, as theme-errors reads it.
  assertEquals(
    errorFaults(
      {
        ...hune,
        gust: 'url("chrome://hune/content/errors/security.svg") none',
        buttonOffset: null,
      },
      "errors/security.svg",
    ),
    [],
  );
});

// What each kind of page gets is checked in the browser by theme-errors
// (a refused connection, a refused port, a certificate error, the crashed
// tab); these only pin where the rules are written.
Deno.test("errors: the shield follows Firefox's security-error image, the torn page only the crashed tab", () => {
  const css = read("pages.css").replaceAll("\r\n", "\n");
  assert(
    css.includes(
      '.felt-privacy-container:has(> .img-container img[src*="security-error"])::before {\n      background-image: url("chrome://hune/content/errors/security.svg") !important;',
    ),
  );
  const crashed = 'url("chrome://hune/content/errors/crashed.svg")';
  assertEquals(css.split(crashed).length - 1, 1, "one crashed rule");
  const block = css.lastIndexOf("@-moz-document", css.indexOf(crashed));
  assert(
    css.startsWith('@-moz-document url-prefix("about:tabcrashed") {', block),
    "the crashed icon is in the crashed tab's own block",
  );
});
