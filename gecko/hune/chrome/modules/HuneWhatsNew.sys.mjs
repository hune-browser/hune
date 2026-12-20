// SPDX-License-Identifier: MPL-2.0
//
// Shows a local What's new page once after Hune has updated to a newer
// version (#182). The notes are the signed ones HuneUpdate saved from the
// release manifest; a manual install without saved notes still gets the
// page with its new version number.
//
// PREF_SEEN is written at startup (fresh profile: current version recorded
// silently). The page lives at about:whatsnew (pages/whatsnew.html).

import { VERSION } from "resource://hune-modules/HuneBuild.mjs";
import {
  ENABLED_PREF,
  NOTES_PREF,
  SEEN_PREF,
  whatsNewPlan,
} from "resource://hune-modules/HuneWhatsNewCore.mjs";

const TAG = "[hune-whats-new]";
const PAGE_URL = "about:whatsnew";
let started = false;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Created before today: not a fresh install (QA and first runs are new). */
async function profileIsOld() {
  try {
    const { ProfileAge } = ChromeUtils.importESModule(
      "resource://gre/modules/ProfileAge.sys.mjs",
    );
    return Date.now() - (await new ProfileAge().created) > DAY_MS;
  } catch (_) {
    return false;
  }
}

/** This build carries the notes of its own version (HuneReleaseNotes.mjs). */
async function hasBuildNotes() {
  try {
    const { RELEASE_NOTES } = ChromeUtils.importESModule(
      "resource://hune-modules/HuneReleaseNotes.mjs",
    );
    return RELEASE_NOTES?.version === VERSION;
  } catch (_) {
    return false;
  }
}

export const HuneWhatsNew = {
  /** "browser-idle-startup" (hune.manifest): once per launch. */
  async startup() {
    if (started) return;
    started = true;
    try {
      const seen = Services.prefs.getStringPref(SEEN_PREF, "");
      const stored = Services.prefs.getStringPref(NOTES_PREF, "");
      const pending = Services.prefs.getStringPref("hune.update.pendingWhatsNew", "");
      const enabled = Services.prefs.getBoolPref(ENABLED_PREF, true);
      const existingProfile = seen ? false : await profileIsOld();
      const buildNotes = seen ? false : await hasBuildNotes();
      const plan = whatsNewPlan({
        enabled,
        version: VERSION,
        seenVersion: seen,
        storedText: stored,
        locale: Services.locale.appLocaleAsBCP47,
        existingProfile,
        buildNotes,
        pendingVersion: pending,
      });
      if (pending) Services.prefs.clearUserPref("hune.update.pendingWhatsNew");
      console.info(
        `${TAG} decision: ${
          JSON.stringify({
            seen,
            version: VERSION,
            pending,
            enabled,
            existingProfile,
            buildNotes,
            show: plan.show,
          })
        }`,
      );
      if (plan.updateSeen) {
        Services.prefs.setStringPref(SEEN_PREF, plan.seenVersion);
      }
      if (!plan.show) {
        // A downgrade's or a stale stored notes object has no page to read it.
        if (plan.clearNotes && Services.prefs.prefHasUserValue(NOTES_PREF)) {
          Services.prefs.clearUserPref(NOTES_PREF);
        }
        return;
      }
      const win = Services.wm.getMostRecentWindow("navigator:browser");
      if (!win?.openTrustedLinkIn) {
        console.warn(`${TAG} no browser window for ${PAGE_URL}`);
        return;
      }
      win.openTrustedLinkIn(PAGE_URL, "tab", { inBackground: false });
      console.info(
        `${TAG} What's new for Hune ${plan.version}`,
      );
    } catch (error) {
      console.error(`${TAG} startup failed: ${error}`);
    }
  },
};
