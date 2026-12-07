// SPDX-License-Identifier: MPL-2.0
//
// Installs, from addons.mozilla.org, the extensions the user ticked in the
// importer. Runs here, not in the page: the pages' policy allows no network.
// Nothing is installed without the user's click on the importer's button,
// and each extension then goes through the browser's own "Add extension?"
// panel, which shows its permissions: nothing is silent.
//
// What is checked on the way, so a bad answer installs nothing:
//  - the API answer and the package must end on addons.mozilla.org or its
//    CDN, after every redirect;
//  - the downloaded add-on must carry the id that was asked for, checked
//    before anything is installed.

import {
  installOne,
  installQuietly,
} from "resource://hune-modules/HuneImportCore.mjs";

// The welcome tour's queue (RC6, A10): installed one by one here, so it goes
// on once the tour's window has closed. id -> result.
const queued = new Map();
let draining = null;

function geckoDeps(browser) {
  const { AddonManager } = ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs",
  );
  return {
    AddonManager,
    fetch: (...a) => fetch(...a),
    browser,
    principal: Services.scriptSecurityManager.getSystemPrincipal(),
  };
}

export const HuneImportExtensions = {
  /** Ids already installed in Hune, so the offer can skip them. */
  async installedIds(ids) {
    const { AddonManager } = geckoDeps(null);
    const out = [];
    for (const id of ids) if (await AddonManager.getAddonByID(id)) out.push(id);
    return out;
  },
  /**
   * Installs the extensions ticked in the welcome tour's Extensions step,
   * one after the other, without a panel (installQuietly). Resolves when
   * the queue is empty.
   */
  queue(ids) {
    for (const id of ids) if (!queued.has(id)) queued.set(id, "waiting");
    draining ??= (async () => {
      const deps = geckoDeps(null);
      for (;;) {
        const next = [...queued].find(([, r]) => r === "waiting")?.[0];
        if (!next) break;
        queued.set(next, "installing");
        try {
          queued.set(next, await installQuietly(next, deps));
        } catch (e) {
          console.error("[HuneImport] extension", e?.name ?? "error");
          queued.set(next, "failed");
        }
      }
    })().finally(() => {
      draining = null;
    });
    return draining;
  },
  /** { id: result } of the queue so far. */
  queued() {
    return Object.fromEntries(queued);
  },
  /** `browser`: the tab of the importer, where the permissions panel opens. */
  async install(id, browser) {
    try {
      return await installOne(id, geckoDeps(browser));
    } catch (e) {
      console.error("[HuneImport] extension", e?.name ?? "error");
      return "failed";
    }
  },
};
