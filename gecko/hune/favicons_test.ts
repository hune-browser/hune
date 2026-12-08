// SPDX-License-Identifier: MPL-2.0
//
// The logic of "Fetch icons" (hune/chrome/modules/HuneFaviconsCore.mjs).
// Fixtures are hand-made addresses.
//
//   deno test -A hune/favicons_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  fetchIcons,
  MAX_ORIGINS,
  sitesOf,
} from "./chrome/modules/HuneFaviconsCore.mjs";

Deno.test("sitesOf keeps one web site per origin, in order", () => {
  const sites = sitesOf([
    "https://a.example/page1",
    "https://a.example/page2",
    "http://a.example/",
    "about:blank",
    "file:///C:/x.html",
    "not a url",
    "https://b.example:8443/x",
  ]);
  assertEquals(sites.map((s: { origin: string }) => s.origin), [
    "https://a.example",
    "http://a.example",
    "https://b.example:8443",
  ]);
  assertEquals(sites[0].url, "https://a.example/page1");
});

Deno.test("sitesOf stops at the cap", () => {
  const urls = Array.from({ length: 50 }, (_, i) => `https://s${i}.example/`);
  assertEquals(sitesOf(urls, 10).length, 10);
  assert(MAX_ORIGINS >= 1000);
});

Deno.test("fetchIcons asks every site, a few at a time, and counts what it saved", async () => {
  const sites = sitesOf(
    Array.from({ length: 12 }, (_, i) => `https://s${i}.example/`),
  );
  let live = 0;
  let peak = 0;
  const saved: string[] = [];
  const progress: number[] = [];
  const result = await fetchIcons(sites, {
    load: async (site: { origin: string }) => {
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 2));
      live--;
      if (site.origin.includes("s3.") || site.origin.includes("s4.")) {
        throw new Error("no answer");
      }
      return site.origin.includes("s5.") ? null : { dataUrl: "data:x" };
    },
    save: (site: { origin: string }) => {
      saved.push(site.origin);
      return Promise.resolve();
    },
    onProgress: ({ done }: { done: number }) => progress.push(done),
  });
  assertEquals(result, {
    done: 12,
    saved: 9,
    errors: 0,
    errorNames: [],
    cancelled: false,
  });
  assertEquals(saved.length, 9);
  assertEquals(progress.at(-1), 12);
  assert(peak <= 3, `at most 3 at once, saw ${peak}`);
});

Deno.test("fetchIcons stops when cancelled", async () => {
  const sites = sitesOf(
    Array.from({ length: 30 }, (_, i) => `https://s${i}.example/`),
  );
  const stop = new AbortController();
  let asked = 0;
  const result = await fetchIcons(sites, {
    load: () => {
      asked++;
      if (asked === 5) stop.abort();
      return Promise.resolve({ dataUrl: "data:x" });
    },
    save: () => Promise.resolve(),
    signal: stop.signal,
  });
  assert(result.cancelled);
  assert(asked < 30 && asked >= 5, `asked ${asked}`);
});
