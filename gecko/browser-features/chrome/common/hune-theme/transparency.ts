/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// "Reduce transparency effects" (Settings > Appearance, hune.ui
// .reduceTransparency): blur, the see-through frame over Windows 11's Mica
// and the widest shadows cost the graphics card at every frame the window
// is moved or repainted. While reduced, the root carries
// hune-reduce-transparency (the theme's CSS drops those effects) and Mica
// is turned off. "auto" follows Windows' "Transparency effects" switch
// (docs/light.md, "RC5 speed pass 2").

import {
  REDUCE_TRANSPARENCY_ATTR,
  REDUCE_TRANSPARENCY_PREF,
  reducesTransparency,
} from "./controller.ts";

const MICA_PREF = "widget.windows.mica";
/** Hune turned Mica off itself: only then does it turn it back on. */
const MICA_OFF_PREF = "hune.ui.reduceTransparency.micaOff";
const PERSONALIZE =
  "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";

/** Windows' "Transparency effects" switch is off (Settings > Personalization > Colors). */
function windowsTransparencyOff(): boolean {
  if (Services.appinfo.OS !== "WINNT") return false;
  const reg = Cc["@mozilla.org/windows-registry-key;1"].createInstance(
    Ci.nsIWindowsRegKey,
  );
  try {
    reg.open(
      Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER!,
      PERSONALIZE,
      Ci.nsIWindowsRegKey.ACCESS_READ!,
    );
  } catch {
    return false;
  }
  try {
    return reg.hasValue("EnableTransparency") &&
      reg.readIntValue("EnableTransparency") === 0;
  } catch {
    return false;
  } finally {
    reg.close();
  }
}

function syncMica(reduce: boolean): void {
  const prefs = Services.prefs;
  if (reduce) {
    if (prefs.getBoolPref(MICA_PREF, false)) {
      prefs.setBoolPref(MICA_PREF, false);
      prefs.setBoolPref(MICA_OFF_PREF, true);
    }
  } else if (prefs.getBoolPref(MICA_OFF_PREF, false)) {
    prefs.clearUserPref(MICA_PREF);
    prefs.clearUserPref(MICA_OFF_PREF);
  }
}

/** Applies the setting to this window and follows it; returns the cleanup. */
export function reduceTransparency(win: Window): () => void {
  const root = win.document.documentElement;
  const media = win.matchMedia("(prefers-reduced-transparency: reduce)");
  const apply = () => {
    const setting = Services.prefs.getStringPref(
      REDUCE_TRANSPARENCY_PREF,
      "auto",
    );
    const reduce = reducesTransparency(
      setting,
      !!media?.matches || windowsTransparencyOff(),
    );
    root.toggleAttribute(REDUCE_TRANSPARENCY_ATTR, reduce);
    try {
      syncMica(reduce);
    } catch (e) {
      console.error("[HuneTheme] Mica", e);
    }
  };
  apply();
  const observer = { observe: apply };
  Services.prefs.addObserver(REDUCE_TRANSPARENCY_PREF, observer);
  media?.addEventListener("change", apply);
  return () => {
    Services.prefs.removeObserver(REDUCE_TRANSPARENCY_PREF, observer);
    media?.removeEventListener("change", apply);
    root.removeAttribute(REDUCE_TRANSPARENCY_ATTR);
  };
}
