// SPDX-License-Identifier: MPL-2.0
//
// "Never sleep" (#223): the decision that keeps a tab or a folder awake, the
// folder list kept in a pref and the menu entry's state.
//   deno test -A --unstable-sloppy-imports hune/never_sleep_test.ts

/// <reference path="../libs/@types/gecko/index.d.ts" />

import { assert, assertEquals } from "@std/assert";
import {
  isNeverSleep,
  NEVER_SLEEP_ATTR,
} from "../browser-features/chrome/common/tab-auto-unload/types.ts";
import { hasDraft } from "../browser-features/chrome/common/tab-auto-unload/drafts.ts";
import {
  awakeEntry,
  parseAwake,
  withAwake,
} from "../browser-features/chrome/common/hune-tabs/awake.ts";
import { tabsToSleep } from "../browser-features/chrome/common/hune-tabs/sleep.ts";
import { sleepable } from "../browser-features/chrome/common/hune-tabs/menus.ts";

Deno.test("drafts (#461): a tab stays awake for text left in any frame, or a page that does not answer", async () => {
  type Answer = () => Promise<unknown>;
  const browser = (...frames: Array<Answer | null>) => ({
    browsingContext: {
      getAllBrowsingContextsInSubtree: () =>
        frames.map((answer) => ({
          currentWindowGlobal: {
            getExistingActor: () => answer ? { sendQuery: answer } : null,
          },
        })),
    },
  });
  const yes = () => Promise.resolve(true);
  const no = () => Promise.resolve(false);
  assertEquals(await hasDraft(undefined), false);
  assertEquals(await hasDraft(browser(null)), false, "nobody typed");
  assertEquals(await hasDraft(browser(no)), false, "sent, or erased");
  assertEquals(await hasDraft(browser(null, no, yes)), true, "in a frame");
  const gone = () => Promise.reject(new Error("AbortError"));
  assertEquals(await hasDraft(browser(gone)), false, "the frame is gone");
  const hung = () => new Promise(() => {});
  assertEquals(await hasDraft(browser(no, hung), 20), true, "hung");
});

const attrs = (list: string[] = []) => ({
  getAttribute: (n: string) => (list.includes(n) ? "true" : null),
  hasAttribute: (n: string) => list.includes(n),
});
const tab = (own: string[] = [], folder?: string[]) => ({
  ...attrs(own),
  group: folder ? attrs(folder) : null,
});

Deno.test("never sleep: a tab is kept awake by its own mark or its folder's", () => {
  assertEquals(isNeverSleep(tab()), false, "unmarked");
  assertEquals(isNeverSleep(tab([NEVER_SLEEP_ATTR])), true, "own mark");
  assertEquals(isNeverSleep(tab([], [NEVER_SLEEP_ATTR])), true, "its folder");
  assertEquals(isNeverSleep(tab([], [])), false, "a folder not marked");
});

Deno.test("never sleep: folded folders and the menu leave marked tabs alone", () => {
  const plain = tab();
  const own = tab([NEVER_SLEEP_ATTR]);
  const inFolder = tab([], [NEVER_SLEEP_ATTR]);
  assertEquals(tabsToSleep([plain, own, inFolder]), [plain]);
  assertEquals(sleepable([plain, own, inFolder]), [plain]);
});

Deno.test("never sleep: the folder list reads safely and stays bounded", () => {
  assertEquals(parseAwake("not json"), []);
  assertEquals(parseAwake('{"a":1}'), []);
  assertEquals(parseAwake('["a",3,"a","b"]'), ["a", "b"]);
  assertEquals(withAwake(["a"], "b", true), ["a", "b"]);
  assertEquals(withAwake(["a", "b"], "a", false), ["b"]);
  assertEquals(
    withAwake(["a", "b"], "a", true),
    ["b", "a"],
    "moved to the end",
  );
  assertEquals(withAwake(["a", "b", "c"], "d", true, 2), ["c", "d"]);
});

Deno.test("never sleep: the menu entry is checked when every markable tab is", () => {
  assertEquals(awakeEntry([]), null);
  assertEquals(awakeEntry([{ pinned: true, marked: false }]), null, "pinned");
  assertEquals(awakeEntry([{ marked: true }, { marked: true }]), {
    checked: true,
  });
  assertEquals(awakeEntry([{ marked: true }, { marked: false }]), {
    checked: false,
  }, "mixed: a click marks them all");
  assert(
    awakeEntry([{ marked: true }, { pinned: true, marked: false }])?.checked,
    "pinned tabs do not count",
  );
});

Deno.test('#253: the Never sleep entries are unticked by the absence of the attribute, never the string "false"', () => {
  const src = Deno.readTextFileSync(
    new URL(
      "../browser-features/chrome/common/hune-tabs/menus.ts",
      import.meta.url,
    ),
  );
  assert(
    !/setAttribute\(\s*"checked"\s*,\s*String\(/.test(src),
    'checked is written as String(boolean), so unticked reads checked="false"',
  );
  assert(src.includes('entry.removeAttribute("checked")'));
});
