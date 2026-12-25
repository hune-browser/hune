// SPDX-License-Identifier: MPL-2.0
//
// #408: a site's icon is read under its www and bare forms, http and https.
//
//   deno test -A hune/top_site_icons_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assertEquals } from "@std/assert";
import { allowedLinks } from "../browser-features/chrome/common/hune-launcher/links.ts";
import { init, siteForms } from "./chrome/modules/HuneTopSiteIcons.sys.mjs";
import {
  darkIcon,
  lightIcon,
} from "../browser-features/chrome/common/hune-tabs/icons.ts";

Deno.test("#408: the other addresses of a site", () => {
  assertEquals(siteForms("https://youtube.com/"), [
    "https://www.youtube.com/",
    "http://youtube.com/",
    "http://www.youtube.com/",
  ]);
  assertEquals(siteForms("http://www.a.example/x?y=1"), [
    "https://a.example/x?y=1",
    "https://www.a.example/x?y=1",
    "http://a.example/x?y=1",
  ]);
  assertEquals(siteForms("about:config"), []);
});

Deno.test("#408: a page with no icon of its own takes its site's", async () => {
  const asked: string[] = [];
  const provider = {
    _loadIcons(uri: { spec: string }) {
      asked.push(uri.spec);
      return Promise.resolve(
        uri.spec === "https://www.a.example/" ? { favicon: 1 } : null,
      );
    },
  };
  Object.assign(globalThis, {
    Services: { io: { newURI: (spec: string) => ({ spec }) } },
  });
  init(provider);
  init(provider);
  assertEquals(await provider._loadIcons({ spec: "https://a.example/" }), {
    favicon: 1,
  });
  assertEquals(asked, ["https://a.example/", "https://www.a.example/"]);
});

Deno.test("#427: the address bar's settings keep links out of the empty field", () => {
  const links = [{ url: "a", bookmarkGuid: "x" }, { url: "b" }];
  const on = { topSites: true, history: true, bookmarks: true };
  assertEquals(allowedLinks(links, on).length, 2);
  assertEquals(allowedLinks(links, { ...on, topSites: false }), []);
  assertEquals(allowedLinks(links, { ...on, history: false }), [links[0]]);
  assertEquals(
    allowedLinks(links, { ...on, history: false, bookmarks: false }),
    [],
  );
});

Deno.test("#408: only a white icon is too light for the day list", () => {
  const px = (v: number) => Array(64).fill([v, v, v, 255]).flat();
  assertEquals(lightIcon(px(255)), true);
  assertEquals(lightIcon(px(0)), false);
  assertEquals(lightIcon([...px(255), ...px(0)]), false);
  assertEquals(darkIcon(px(255)), false);
});
