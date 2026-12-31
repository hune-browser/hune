// SPDX-License-Identifier: MPL-2.0
//
// When the saved passwords lock again (HunePasswordLock.sys.mjs), with
// Gecko's idle service, prefs and key store replaced by stand-ins. The real
// ones: hune/qa-password-lock.ts.
//
//   deno test -A hune/password_lock_test.ts

import { assertEquals } from "@std/assert";
import { HunePasswordLock } from "./chrome/modules/HunePasswordLock.sys.mjs";

function browser(minutes: number, token: { set: boolean; open: boolean }) {
  const state = { minutes, idle: [] as number[], told: 0, token };
  const g = globalThis as Record<string, unknown>;
  g.Ci = { nsIUserIdleService: {}, nsIPKCS11Token: {} };
  g.Cc = {
    "@mozilla.org/widget/useridleservice;1": {
      getService: () => ({
        addIdleObserver: (_o: unknown, s: number) => state.idle.push(s),
        removeIdleObserver: (_o: unknown, s: number) =>
          state.idle.splice(state.idle.indexOf(s), 1),
      }),
    },
    "@mozilla.org/security/internalkeytoken;1": {
      createInstance: () => ({
        get hasPassword() {
          return token.set;
        },
        get isLoggedIn() {
          return token.open;
        },
        logout: () => (token.open = false),
      }),
    },
  };
  g.Services = {
    prefs: { addObserver() {}, getIntPref: () => state.minutes },
    obs: { addObserver() {}, notifyObservers: () => state.told++ },
  };
  HunePasswordLock.seconds = 0;
  HunePasswordLock.startup();
  return state;
}

Deno.test("locks after the idle time, and says it once", () => {
  const b = browser(15, { set: true, open: true });
  assertEquals(b.idle, [900]);
  HunePasswordLock.observe(null, "idle");
  assertEquals([b.token.open, b.told], [false, 1]);
  HunePasswordLock.observe(null, "idle");
  assertEquals(b.told, 1, "already locked");
});

Deno.test("no primary password: nothing to lock", () => {
  const b = browser(15, { set: false, open: true });
  HunePasswordLock.observe(null, "idle");
  assertEquals([b.token.open, b.told], [true, 0]);
});

Deno.test("the delay follows the setting; 0 never locks, not even for sleep", () => {
  const b = browser(15, { set: true, open: true });
  b.minutes = 60;
  HunePasswordLock.observe(null, "nsPref:changed");
  assertEquals(b.idle, [3600]);
  b.minutes = 0;
  HunePasswordLock.observe(null, "nsPref:changed");
  assertEquals(b.idle, []);
  HunePasswordLock.observe(null, "sleep_notification");
  assertEquals(b.token.open, true);
});

Deno.test("the computer goes to sleep: locked at once", () => {
  const b = browser(60, { set: true, open: true });
  HunePasswordLock.observe(null, "sleep_notification");
  assertEquals(b.token.open, false);
});
