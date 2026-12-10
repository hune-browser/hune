// SPDX-License-Identifier: MPL-2.0
//
// The logic of "Fetch icons" (hune/chrome/modules/HuneFaviconsCore.mjs).
// Fixtures are hand-made addresses.
//
//   deno test -A hune/favicons_test.ts

import { assert, assertEquals } from "@std/assert";
import {
  AUTO_BATCH,
  AUTO_INTERVAL_MS,
  fetchIcons,
  MAX_ORIGINS,
  pickAutoBatch,
  recordAutoRun,
  RETRY_BASE_MS,
  RETRY_MAX_MS,
  retryDelay,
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

Deno.test("fetchIcons tells each site's result, not one a cancel cut short", async () => {
  const sites = sitesOf(
    Array.from({ length: 4 }, (_, i) => `https://s${i}.example/`),
  );
  const got: [string, boolean][] = [];
  await fetchIcons(sites, {
    load: (s: { origin: string }) =>
      s.origin.includes("s1.")
        ? Promise.resolve(null)
        : s.origin.includes("s2.")
        ? Promise.reject(new Error("no answer"))
        : Promise.resolve({ dataUrl: "data:x" }),
    save: (s: { origin: string }) =>
      s.origin.includes("s3.")
        ? Promise.reject(new Error("refused"))
        : Promise.resolve(),
    onSite: (s: { origin: string }, saved: boolean) =>
      got.push([s.origin, saved]),
    concurrency: 1,
  });
  assertEquals(got, [
    ["https://s0.example", true],
    ["https://s1.example", false],
    ["https://s2.example", false],
    ["https://s3.example", false],
  ]);
  const stop = new AbortController();
  const cut: string[] = [];
  await fetchIcons(sites, {
    load: () => {
      stop.abort();
      return Promise.resolve({ dataUrl: "data:x" });
    },
    save: () => Promise.resolve(),
    onSite: (s: { origin: string }) => cut.push(s.origin),
    signal: stop.signal,
    concurrency: 1,
  });
  assertEquals(cut, []);
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 8, 12);
const site = (i: number) => ({
  origin: `https://s${i}.example`,
  url: `https://s${i}.example/`,
});

Deno.test("verifier RC6 2 : a missed site waits longer after each miss, at most 90 days", () => {
  assertEquals(RETRY_BASE_MS, 3 * AUTO_INTERVAL_MS);
  assertEquals(retryDelay(1), 3 * DAY);
  assertEquals(retryDelay(2), 6 * DAY);
  assertEquals(retryDelay(3), 12 * DAY);
  assertEquals(retryDelay(5), 48 * DAY);
  assertEquals(retryDelay(6), RETRY_MAX_MS);
  assertEquals(retryDelay(60), 90 * DAY);
});

Deno.test("verifier RC6 2 : the background pass gets past sites that never answer", () => {
  // 600 sites without an icon, most visited first; the first 200 never
  // answer. Before: the same 200 every day, forever.
  const all = Array.from({ length: 600 }, (_, i) => site(i));
  const silent = (o: string) => Number(/s(\d+)\./.exec(o)![1]) < 200;
  let retries = {};
  const asked: Set<string>[] = [];
  let now = NOW;
  for (let day = 0; day < 3; day++) {
    const batch = pickAutoBatch(all, retries, now);
    assertEquals(batch.length, AUTO_BATCH);
    asked.push(new Set(batch.map((s: { origin: string }) => s.origin)));
    const results = batch.map((
      s: { origin: string },
    ) => [s.origin, !silent(s.origin)] as [string, boolean]);
    // The sites that gave their icon leave the list of sites without one.
    const still = all.filter((s) =>
      silent(s.origin) || !results.some(([o, ok]) => o === s.origin && ok)
    );
    retries = recordAutoRun(retries, results, now, still.map((s) => s.origin));
    all.splice(0, all.length, ...still);
    now += DAY;
  }
  // Day 1: s0..s199 (all silent). Day 2 and 3: the next sites, not them.
  assert([...asked[0]].every(silent));
  assert([...asked[1]].every((o) => !silent(o)), "day 2 moves on");
  assert([...asked[2]].every((o) => !silent(o)), "day 3 moves on");
  assertEquals(asked[1].size + asked[2].size, 400);
  // The silent ones are recorded, not forgotten, and come back when due.
  const r = retries as Record<string, { fails: number; retryAfter: number }>;
  assertEquals(r["https://s0.example"], {
    fails: 1,
    retryAfter: NOW + 3 * DAY,
  });
  const due = pickAutoBatch(all, retries, NOW + 3 * DAY);
  assertEquals(due.length, 200);
  assert(due.every((s: { origin: string }) => silent(s.origin)));
});

Deno.test("verifier RC6 2 : never-asked sites first, then the longest overdue; misses count up; a found site is forgotten", () => {
  const sites = [site(1), site(2), site(3), site(4), site(5)];
  const retries = {
    "https://s1.example": { fails: 2, retryAfter: NOW - 5 * DAY },
    "https://s2.example": { fails: 1, retryAfter: NOW + DAY },
    "https://s3.example": { fails: 1, retryAfter: NOW - 9 * DAY },
    // A clock put back: a wait past the longest one is over.
    "https://s5.example": { fails: 1, retryAfter: NOW + 400 * DAY },
  };
  assertEquals(
    pickAutoBatch(sites, retries, NOW).map((s: { origin: string }) => s.origin),
    [
      "https://s4.example", // never missed
      "https://s3.example", // 9 days overdue
      "https://s1.example", // 5 days overdue
      "https://s5.example", // the clock put back
    ],
  );
  assertEquals(pickAutoBatch(sites, retries, NOW, 2).length, 2);
  const next = recordAutoRun(
    retries,
    [["https://s1.example", false], ["https://s3.example", true]],
    NOW,
    // s3 got its icon; s9 left the history; s1, s2, s5 still have none.
    ["https://s1.example", "https://s2.example", "https://s5.example"],
  );
  assertEquals(next, {
    "https://s1.example": { fails: 3, retryAfter: NOW + 12 * DAY },
    "https://s2.example": { fails: 1, retryAfter: NOW + DAY },
    "https://s5.example": { fails: 1, retryAfter: NOW + 400 * DAY },
  });
  // A record that cannot be read asks every site again.
  assertEquals(
    pickAutoBatch(
      sites,
      { "https://s1.example": { fails: "x" } } as never,
      NOW,
    ).length,
    5,
  );
  assertEquals(
    recordAutoRun(
      { "https://s9.example": { fails: 1, retryAfter: NOW } },
      [],
      NOW,
      [],
    ),
    {},
  );
});

Deno.test("verifier RC6 2 : the background pass uses the record, keeps it in the profile and drops it with the history", () => {
  const src = Deno.readTextFileSync(
    new URL("./chrome/modules/HuneFavicons.sys.mjs", import.meta.url),
  );
  const auto = src.slice(src.indexOf("export function autoFetch"));
  assert(
    !/missing\(\)\)\.slice\(/.test(auto),
    "no longer the first sites only",
  );
  assert(/pickAutoBatch\(all, retries, now/.test(auto));
  assert(/recordAutoRun\(retries, results, now/.test(auto));
  assert(/PathUtils\.profileDir/.test(src), "kept in the profile");
  assert(/tmpPath:/.test(src), "written whole or not at all");
  assert(
    /addObserver\(forgetRetries, "browser:purge-session-history"\)/.test(src),
    "cleared with the history",
  );
});

Deno.test("the background pass asks bookmarked sites only, over https only, with no HTTPS-Only exemption", () => {
  const src = Deno.readTextFileSync(
    new URL("./chrome/modules/HuneFavicons.sys.mjs", import.meta.url),
  );
  const auto = src.slice(src.indexOf("export function autoFetch"));
  assert(
    /await missing\(\{ bookmarksOnly: true \}\)/.test(auto),
    "never the history's sites",
  );
  assert(!/await missing\(\)/.test(auto), "no pass over every known site");
  assert(
    /results\.set\(site\.origin, saved\),\s*true,\s*\)/.test(auto),
    "fetchAll asked with httpsOnly",
  );
  const finder = Deno.readTextFileSync(
    new URL("./chrome/modules/HuneIconFinder.sys.mjs", import.meta.url),
  );
  assert(
    /!httpsOnly \|\| o\.startsWith\("https:"\)/.test(finder),
    "only the https forms of the site",
  );
  assert(
    /!httpsOnly \|\| next\.URI\.scheme === "https"/.test(finder),
    "no redirect to http",
  );
  const exempt = [...finder.matchAll(/HTTPS_ONLY_EXEMPT/g)].length;
  const guarded = [
    ...finder.matchAll(
      /if \(!httpsOnly\) \{\s*[\w.]+\.httpsOnlyStatus \|=\s*Ci\.nsILoadInfo\.HTTPS_ONLY_EXEMPT/g,
    ),
  ].length;
  assertEquals(guarded, exempt, "every exemption is for a pass a user started");
});
