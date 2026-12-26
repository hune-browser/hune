// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-blocker-video.ts
//
// Puts HuneVideoRules.page.js in YouTube's pages, before their own scripts,
// with the rules of the lists as data (#407). Called by HuneBlockerChild:
// a site turned off from the shield never gets here.

import { VIDEO_HOSTS } from "resource://hune-modules/HuneVideoRules.mjs";

const SCRIPT = "resource://hune-modules/HuneVideoRules.page.js";

/** Read once per process, by the first of these pages. */
let script = null;
let loading = null;

const failed = (e) => console.error("[HuneBlocker] video", e);

/** Never throws: the rest of the blocker goes on in this page. */
function run(win, rules) {
  try {
    const install = script.executeInGlobal(win);
    // The page's own copy of the rules: nothing of Hune's is shared with it.
    install(Cu.cloneInto(rules, win));
  } catch (e) {
    failed(e);
  }
}

/** `table`: the "video" table of the lists' build, as text. */
export function takeVideoAds(win, host, table) {
  if (!VIDEO_HOSTS.includes(host)) return;
  const rules = JSON.parse(table || "{}")[host];
  if (!rules) return;
  if (script) {
    run(win, rules);
    return;
  }
  loading ??= ChromeUtils.compileScript(SCRIPT, { hasReturnValue: true })
    .then((s) => script = s);
  // The page's scripts wait the few milliseconds of this first reading.
  win.document.blockParsing(
    loading.then(() => {
      if (!Cu.isDeadWrapper(win)) run(win, rules);
    }).catch(failed),
    { blockScriptCreated: false },
  );
}
