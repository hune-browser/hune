// SPDX-License-Identifier: MPL-2.0
// @colocated-env browser

import {
  huneToAbout,
  isHunePage,
  panelPage,
  trustedHuneTarget,
} from "../url.ts";
import {
  assertEquals,
  runTests,
  type TestCase,
} from "../../../test/utils/test_harness.ts";

function testHuneToAbout(): void {
  assertEquals(huneToAbout("hune://settings"), "about:settings", "settings");
  assertEquals(huneToAbout("hune://config"), "about:config", "config");
  assertEquals(huneToAbout(" HUNE://Config/ "), "about:config", "case, slash");
  assertEquals(huneToAbout("hune://memory"), "about:usage", "memory");
  assertEquals(huneToAbout("hune:settings"), "about:settings", "no slashes");
  assertEquals(
    huneToAbout("hune://settings#privacy"),
    "about:settings#privacy",
    "keeps the anchor",
  );
  assertEquals(
    huneToAbout("hune://welcome?step=import"),
    "about:welcome?step=import",
    "keeps the query",
  );
  assertEquals(huneToAbout("hune://nope"), null, "unknown page");
  assertEquals(huneToAbout("hune://constructor"), null, "not a prototype key");
  assertEquals(huneToAbout("hune://history"), "about:history", "history");
  assertEquals(
    huneToAbout("hune://passwords"),
    "about:hune-passwords",
    "passwords",
  );
  assertEquals(huneToAbout("https://hune.example"), null, "not hune://");
  assertEquals(huneToAbout("hune settings"), null, "a search");
}

// A web page's link, location change or window.open carries the page's own
// principal: the interception must never swap its hune:// load for an
// about: page.
function testWebPrincipalNotRedirected(): void {
  const web = { isSystemPrincipal: false };
  for (const url of ["hune://config", "hune://settings", "hune:memory"]) {
    assertEquals(trustedHuneTarget(url, web), null, `web principal, ${url}`);
    assertEquals(trustedHuneTarget(url, null), null, `no principal, ${url}`);
    assertEquals(trustedHuneTarget(url, {}), null, `unknown principal, ${url}`);
  }
  assertEquals(
    trustedHuneTarget("hune://config", { isSystemPrincipal: "yes" as never }),
    null,
    "only a real true",
  );
  assertEquals(
    trustedHuneTarget("hune://config", { isSystemPrincipal: true }),
    "about:config",
    "the browser's own load",
  );
  assertEquals(
    trustedHuneTarget({ spec: "hune://config" }, { isSystemPrincipal: true }),
    null,
    "not a string",
  );
}

// Only the History and Bookmarks panels have a Hune page (#281); an
// extension's panel or the synced tabs go through.
function testPanelPage(): void {
  assertEquals(panelPage("viewHistorySidebar"), "about:history", "history");
  assertEquals(
    panelPage("viewBookmarksSidebar"),
    "about:bookmarks",
    "bookmarks",
  );
  assertEquals(panelPage("viewTabsSidebar"), null, "synced tabs");
  assertEquals(panelPage("constructor"), null, "not a prototype key");
  assertEquals(panelPage(undefined), null, "no id");
}

/** The pages that never look asleep: every hune:// page, the new tab. */
function testIsHunePage(): void {
  for (
    const url of [
      "about:newtab",
      "about:home",
      "about:welcome",
      "about:settings#privacy",
      "about:history?q=a",
      "about:addons",
      "about:HUNE-passwords",
    ]
  ) assertEquals(isHunePage(url), true, url);
  for (
    const url of [
      "",
      "about:blank",
      "about:support",
      "https://about.example/about:newtab",
      "moz-extension://a/newtab.html",
    ]
  ) assertEquals(isHunePage(url), false, url || "no address");
}

export async function runAllTests(): Promise<void> {
  const tests: TestCase[] = [
    { name: "isHunePage", fn: testIsHunePage },
    { name: "huneToAbout", fn: testHuneToAbout },
    { name: "panelPage", fn: testPanelPage },
    { name: "web principal not redirected", fn: testWebPrincipalNotRedirected },
  ];
  await runTests("hunePages.test.ts", tests);
}
