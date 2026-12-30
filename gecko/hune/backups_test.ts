// SPDX-License-Identifier: MPL-2.0
//
// #411: which copies of tabs and spaces thin out, what counts as unchanged,
// and how the settings group the list.
/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assert, assertEquals } from "@std/assert";
import {
  backupSignature,
  isEmptySession,
  selectExpiredBackups,
} from "../browser-features/chrome/common/workspaces/utils/workspaces-backup-helpers.ts";
import { backupDays, dayOffset } from "./chrome/modules/HuneSettingsCore.mjs";
import { backupThinTimes } from "./qa-backup-thin.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = new Date(2026, 11, 24, 18, 0).getTime();

const copy = (
  fileName: string,
  kind: "auto" | "manual" | "pre-restore",
  capturedAt: number,
  tabCount = 1,
) => ({
  id: fileName,
  fileName,
  kind,
  mode: "tabs" as const,
  capturedAt,
  windowCount: 1,
  tabCount,
  workspaceCount: 0,
  fileSize: 1,
});

/** 120 automatic copies: ten a day over twelve days, one of them fuller. */
function list() {
  const copies = [];
  for (let day = 0; day < 12; day++) {
    for (let i = 0; i < 10; i++) {
      copies.push(
        copy(
          `d${day}-${i}`,
          "auto",
          NOW - day * DAY - i * 30 * MINUTE,
          i === 6 ? 40 : 3,
        ),
      );
    }
  }
  return copies;
}

Deno.test("#411: the first thinning of 120 copies", () => {
  const copies = [...list(), copy("hand", "manual", NOW - 60 * DAY)];
  const gone = new Set(
    selectExpiredBackups(copies, 14, NOW).map((c) => c.fileName),
  );
  const kept = copies.filter((c) => !gone.has(c.fileName));
  assert(!gone.has("hand"), "a copy made by hand stays");
  for (let day = 0; day < 12; day++) {
    assert(!gone.has(`d${day}-6`), `the fullest copy of day ${day} stays`);
  }
  for (const recent of ["d0-0", "d0-1", "d0-2"]) assert(!gone.has(recent));
  // Today: 3 newest, the newest of the 4 last hours, the fullest.
  assert(kept.length <= 12 + 7 + 1, `short enough: ${kept.length}`);
});

// The list the backup-thin check writes, then the copy made at the next start:
// what stays must not depend on when or where the check runs.
Deno.test("#411: backup-thin keeps the same copies at any hour", () => {
  const zone = Deno.env.get("TZ");
  const fullest = Array.from({ length: 12 }, (_, d) => `${d * 10 + 6}`);
  const expected = ["0", "1", ...fullest, "hand", "new"].sort();
  // An ordinary day, then the two nights the clocks change in Paris.
  const days = [[2026, 11, 25], [2027, 2, 28], [2026, 9, 25]] as const;
  try {
    for (const tz of ["UTC", "Europe/Paris", "Pacific/Auckland"]) {
      Deno.env.set("TZ", tz);
      for (const [year, month, day] of days) {
        for (let hour = 0; hour < 24; hour++) {
          for (const minute of [0, 59]) {
            const now = new Date(year, month, day, hour, minute).getTime();
            const copies = backupThinTimes(now).map((at, i) =>
              copy(
                i === 3 ? "hand" : `${i}`,
                i === 3 ? "manual" : "auto",
                at,
                i % 10 === 6 ? 9 : 2,
              )
            );
            copies.push(copy("new", "auto", now));
            const gone = new Set(
              selectExpiredBackups(copies, 14, now).map((c) => c.fileName),
            );
            assertEquals(
              copies.map((c) => c.fileName).filter((n) => !gone.has(n)).sort(),
              expected,
              `${tz} ${new Date(now)}`,
            );
          }
        }
      }
    }
    // Deno on Windows ignores TZ: there the loop runs in the machine's zone.
    if (Deno.build.os !== "windows") {
      Deno.env.set("TZ", "Pacific/Auckland");
      assertEquals(new Date(2026, 11, 25).getTimezoneOffset(), -780, "TZ");
    }
  } finally {
    if (zone === undefined) Deno.env.delete("TZ");
    else Deno.env.set("TZ", zone);
  }
});

Deno.test("#411: two weeks at most, never the only copies", () => {
  const old = [1, 2, 3, 4, 5].map((n) =>
    copy(`o${n}`, "auto", NOW - (30 + n) * DAY, n)
  );
  assertEquals(
    selectExpiredBackups(old, 365, NOW).map((c) => c.fileName),
    ["o4", "o5"],
  );
  assertEquals(selectExpiredBackups(old.slice(0, 1), 1, NOW), []);
});

Deno.test("#411: what changes by itself does not make a new copy", () => {
  const file = (url: string, title: string, isSelected: boolean) => ({
    version: 2 as const,
    kind: "auto" as const,
    mode: "tabs" as const,
    capturedAt: title.length,
    windows: [{
      isFocused: isSelected,
      tabs: [{
        url,
        title,
        isSelected,
        pinned: false,
        userContextId: 0,
        lastShownWorkspaceId: null,
        state: null,
      }],
    }],
  });
  const first = backupSignature(file("https://a.test/", "A", true));
  assertEquals(backupSignature(file("https://a.test/", "(1) A", false)), first);
  assert(backupSignature(file("https://b.test/", "A", true)) !== first);
});

Deno.test("#378: no automatic copy of an empty session", () => {
  const file = (urls: string[], spaces = 1) => ({
    version: 2 as const,
    kind: "auto" as const,
    mode: "workspaces" as const,
    capturedAt: NOW,
    windows: [{
      isFocused: true,
      tabs: urls.map((url) => ({
        url,
        title: "",
        isSelected: false,
        pinned: false,
        userContextId: 0,
        lastShownWorkspaceId: null,
        state: null,
      })),
    }],
    workspaceState: {
      order: Array.from({ length: spaces }, (_, i) => `s${i}`),
    } as never,
  });
  assert(isEmptySession(file(["about:newtab", "about:blank"])));
  assert(!isEmptySession(file(["about:newtab", "https://a.test/"])));
  assert(!isEmptySession(file(["about:newtab"], 2)), "spaces are kept");
});

Deno.test("#411: the list in days", () => {
  const sorted = [0, 1, 2, 24, 25, 48].map((h) => ({
    capturedAt: NOW - h * 60 * MINUTE,
  }));
  assertEquals(backupDays(sorted).map((d) => d.items.length), [3, 2, 1]);
  assertEquals(backupDays(sorted, 5).map((d) => d.items.length), [3, 2]);
  assertEquals(sorted.map((b) => dayOffset(b.capturedAt, NOW)), [
    0,
    0,
    0,
    -1,
    -1,
    -2,
  ]);
});
