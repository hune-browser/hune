// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/password_lock_test.ts
//
// With a primary password set, the saved passwords lock again once the
// computer has been left alone for hune.passwords.lockAfterMinutes (0: only
// when Hune closes), and when it goes to sleep. Locking is Gecko's own
// logout of its key store: the key leaves memory, and Gecko asks for the
// primary password at the next login it needs. Without a primary password
// there is nothing to lock.

const PREF = "hune.passwords.lockAfterMinutes";

export const HunePasswordLock = {
  seconds: 0,

  startup() {
    Services.prefs.addObserver(PREF, this);
    Services.obs.addObserver(this, "sleep_notification");
    this.watch();
  },

  watch() {
    const idle = Cc["@mozilla.org/widget/useridleservice;1"]
      .getService(Ci.nsIUserIdleService);
    if (this.seconds) idle.removeIdleObserver(this, this.seconds);
    this.seconds = Math.max(0, Services.prefs.getIntPref(PREF, 15)) * 60;
    if (this.seconds) idle.addIdleObserver(this, this.seconds);
  },

  observe(_subject, topic) {
    if (topic === "nsPref:changed") this.watch();
    else if (topic === "idle") this.lock();
    else if (topic === "sleep_notification" && this.seconds) this.lock();
  },

  /** Returns whether there was something to lock. */
  lock() {
    const token = Cc["@mozilla.org/security/internalkeytoken;1"]
      .createInstance(Ci.nsIPKCS11Token);
    if (!token.hasPassword || !token.isLoggedIn) return false;
    token.logout();
    Services.obs.notifyObservers(null, "hune-passwords-locked");
    return true;
  },
};
