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

export const HuneWhatsNew = {
  /** "browser-idle-startup" (hune.manifest): once per launch. */
  startup() {
    if (started) return;
    started = true;
    try {
      const seen = Services.prefs.getStringPref(SEEN_PREF, "");
      const stored = Services.prefs.getStringPref(NOTES_PREF, "");
      const plan = whatsNewPlan({
        version: VERSION,
        seenVersion: seen,
        storedText: stored,
        locale: Services.locale.appLocaleAsBCP47,
      });
      if (plan.updateSeen) {
        Services.prefs.setStringPref(SEEN_PREF, plan.seenVersion);
      }
      if (!Services.prefs.getBoolPref(ENABLED_PREF, true)) {
        if (Services.prefs.prefHasUserValue(NOTES_PREF)) {
          Services.prefs.clearUserPref(NOTES_PREF);
        }
        return;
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
        `${TAG} What's new for Hune ${plan.version}: ${plan.notes.length} note(s)`,
      );
    } catch (error) {
      console.error(`${TAG} startup failed: ${error}`);
    }
  },
};
