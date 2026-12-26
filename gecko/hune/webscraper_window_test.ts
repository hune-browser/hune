// SPDX-License-Identifier: MPL-2.0
//
// Firefox 162 elements name their window `documentGlobal` only (no
// `ownerGlobal`): Floorp OS's actor must find it there.
//
//   deno test -A --no-check hune/webscraper_window_test.ts

import { assertEquals } from "@std/assert";

Deno.test("web scraper actor: the context menu is blocked in the page's window", async () => {
  Object.assign(globalThis, { JSWindowActorParent: class {} });
  const { NRWebScraperParent } = await import(
    "../browser-features/modules/actors/NRWebScraperParent.sys.mts"
  );
  const listeners = new Set<string>();
  const menu = {
    addEventListener: (type: string) => listeners.add(type),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  // The <browser> element as this engine has it.
  const browser = {
    documentGlobal: { document: { getElementById: () => menu } },
  };
  const actor = Object.assign(new NRWebScraperParent(), {
    browsingContext: { top: { embedderElement: browser } },
  });

  actor.receiveMessage({ name: "WebScraper:BlockContextMenu" });
  assertEquals([...listeners], ["popupshowing"]);
  actor.receiveMessage({ name: "WebScraper:UnblockContextMenu" });
  assertEquals([...listeners], []);

  // The tab closes while the menu is blocked: the window gets its menu back.
  actor.receiveMessage({ name: "WebScraper:BlockContextMenu" });
  assertEquals([...listeners], ["popupshowing"]);
  Object.assign(actor, { browsingContext: { top: { embedderElement: null } } });
  actor.didDestroy();
  assertEquals([...listeners], []);
});
