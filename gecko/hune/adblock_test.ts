// SPDX-License-Identifier: MPL-2.0
//
// Tests of uBlock Origin on demand (hune/chrome/modules/HuneAdblock.sys.mjs,
// the very file Hune loads), with a fake AddonManager.
//
//   deno test -A hune/adblock_test.ts

import { assertEquals, assertRejects } from "@std/assert";
import {
  adblockState,
  applyChoice,
  CHOICE_PREF,
  FAILED_PREF,
  keepExtensionsUnpinned,
  turnOff,
  turnOn,
  UBLOCK_ID,
  UBLOCK_URL,
  UBLOCK_WIDGET,
  UNPIN_ONCE_PREF,
  widgetIdOf,
} from "./chrome/modules/HuneAdblock.sys.mjs";

interface FakeAddon {
  id: string;
  userDisabled: boolean;
  isActive: boolean;
  calls: string[];
  enable(): Promise<void>;
  disable(): Promise<void>;
  reload(): Promise<void>;
  uninstall(): Promise<void>;
}

function addon(id = UBLOCK_ID, userDisabled = false): FakeAddon {
  const a: FakeAddon = {
    id,
    userDisabled,
    isActive: !userDisabled,
    calls: [],
    enable() {
      a.calls.push("enable");
      a.userDisabled = false;
      a.isActive = true;
      return Promise.resolve();
    },
    disable() {
      a.calls.push("disable");
      a.userDisabled = true;
      a.isActive = false;
      return Promise.resolve();
    },
    reload() {
      a.calls.push("reload");
      return Promise.resolve();
    },
    uninstall() {
      a.calls.push("uninstall");
      return Promise.resolve();
    },
  };
  return a;
}

function fakePrefs() {
  const values = new Map<string, string | boolean>();
  return {
    values,
    setStringPref: (k: string, v: string) => void values.set(k, v),
    setBoolPref: (k: string, v: boolean) => void values.set(k, v),
    clearUserPref: (k: string) => void values.delete(k),
  };
}

function fake(opts: {
  installed?: FakeAddon | null;
  downloads?: FakeAddon;
  fail?: Error;
  /** Where uBlock's button already is: before the install, or only after it. */
  widget?: "before" | "after";
  /** ExtensionPermissions.add rejects. */
  permissionFails?: boolean;
  /** The install never ends (stalled network). */
  stall?: boolean;
  installTimeoutMs?: number;
} = {}) {
  const listeners: { onWidgetAfterCreation(id: string): void }[] = [];
  let installed = opts.installed ?? null;
  const log: unknown[][] = [];
  let installedNow = false;
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const deps = {
    AddonManager: {
      getAddonByID: (id: string) =>
        Promise.resolve(id === UBLOCK_ID ? installed : null),
      getInstallForURL: (url: string, o?: object) => {
        log.push(["getInstallForURL", url, o]);
        const listeners: { onDownloadEnded(i: unknown): void }[] = [];
        let cancelled = false;
        const inst = {
          addon: undefined as FakeAddon | undefined,
          addListener: (l: { onDownloadEnded(i: unknown): void }) =>
            listeners.push(l),
          cancel: () => {
            cancelled = true;
            log.push(["cancel"]);
          },
          install: async () => {
            if (opts.stall) return await new Promise(() => {});
            await gate;
            if (opts.fail) throw opts.fail;
            const a = opts.downloads ?? addon();
            inst.addon = a;
            for (const l of listeners) l.onDownloadEnded(inst);
            if (cancelled) throw new Error("cancelled");
            if (a.id === UBLOCK_ID) installed = a;
            installedNow = true;
            return a;
          },
        };
        return Promise.resolve(inst);
      },
    },
    ExtensionPermissions: {
      add: (id: string, perms: unknown, ext: unknown) => {
        log.push(["permissions", id, perms, ext]);
        return opts.permissionFails
          ? Promise.reject(new Error("permissions"))
          : Promise.resolve();
      },
    },
    runningExtension: (id: string) => `extension:${id}`,
    CustomizableUI: {
      AREA_ADDONS: "unified-extensions-area",
      getPlacementOfWidget: () =>
        opts.widget === "before" || (opts.widget === "after" && installedNow)
          ? { area: "nav-bar" }
          : null,
      addWidgetToArea: (id: string, area: string) => {
        log.push(["addWidgetToArea", id, area]);
      },
      addListener: (l: { onWidgetAfterCreation(id: string): void }) => {
        listeners.push(l);
      },
      removeListener: (l: unknown) => {
        listeners.splice(listeners.indexOf(l as never), 1);
      },
    },
    defer: (fn: () => void) => fn(),
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    installTimeoutMs: opts.installTimeoutMs,
    prefs: fakePrefs(),
  };
  return { deps, log, release, listeners };
}

Deno.test("missing: installs from the policy's AMO address, no id option", async () => {
  const { deps, log, release } = fake();
  assertEquals(await adblockState(deps), "missing");
  const done = turnOn(deps);
  // Asked right after the call, before any download step: installing.
  assertEquals(await adblockState(deps), "installing");
  release();
  assertEquals(await done, "on");
  assertEquals(log[0], ["getInstallForURL", UBLOCK_URL, undefined]);
  assertEquals(
    UBLOCK_URL,
    "https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi",
  );
  assertEquals(await adblockState(deps), "on");
});

Deno.test("installed: allowed in private windows, then reloaded", async () => {
  const a = addon();
  const { deps, log, release } = fake({ downloads: a });
  release();
  await turnOn(deps);
  assertEquals(log[1], [
    "permissions",
    UBLOCK_ID,
    { permissions: ["internal:privateBrowsingAllowed"], origins: [] },
    `extension:${UBLOCK_ID}`,
  ]);
  assertEquals(a.calls, ["reload"]);
});

Deno.test("two clicks during a download start one install", async () => {
  const { deps, log, release } = fake();
  const one = turnOn(deps);
  const two = turnOn(deps);
  release();
  await Promise.all([one, two]);
  assertEquals(log.filter((l) => l[0] === "getInstallForURL").length, 1);
});

Deno.test("already installed and on: nothing downloaded", async () => {
  const a = addon();
  const { deps, log } = fake({ installed: a });
  assertEquals(await turnOn(deps), "on");
  assertEquals(log, []);
  assertEquals(a.calls, []);
});

Deno.test("installed but off: enabled, not downloaded again", async () => {
  const a = addon(UBLOCK_ID, true);
  const { deps, log } = fake({ installed: a });
  assertEquals(await adblockState(deps), "off");
  await turnOn(deps);
  assertEquals(log.filter((l) => l[0] === "getInstallForURL"), []);
  assertEquals(a.calls, ["enable", "reload"]);
  assertEquals(await adblockState(deps), "on");
});

Deno.test("off disables and keeps the add-on; missing stays missing", async () => {
  const a = addon();
  const { deps } = fake({ installed: a });
  assertEquals(await turnOff(deps), "off");
  assertEquals(a.calls, ["disable"]);
  const none = fake();
  assertEquals(await turnOff(none.deps), "missing");
  assertEquals(none.log, []);
});

Deno.test("a failed download rejects and can be tried again", async () => {
  const { deps, release } = fake({ fail: new Error("network") });
  release();
  await assertRejects(() => turnOn(deps), Error, "network");
  assertEquals(await adblockState(deps), "missing");
});

Deno.test("another add-on at that address is cancelled before it is installed", async () => {
  const other = addon("someone-else@example.org");
  const { deps, log, release } = fake({ downloads: other });
  release();
  await assertRejects(() => turnOn(deps), Error, "unexpected add-on");
  // Stopped after the download, before it was installed or enabled.
  assertEquals(log.filter((l) => l[0] === "cancel").length, 1);
  assertEquals(other.calls, []);
  assertEquals(await adblockState(deps), "missing");
  assertEquals(log.filter((l) => l[0] === "permissions"), []);
});

Deno.test("fresh install: the button moves off the toolbar into the extensions panel", async () => {
  const { deps, log, release, listeners } = fake();
  release();
  await turnOn(deps);
  assertEquals(log.filter((l) => l[0] === "addWidgetToArea"), []);
  assertEquals(listeners.length, 1);
  listeners[0].onWidgetAfterCreation("other-browser-action");
  assertEquals(listeners.length, 1);
  listeners[0].onWidgetAfterCreation(UBLOCK_WIDGET);
  assertEquals(listeners.length, 0);
  assertEquals(log.filter((l) => l[0] === "addWidgetToArea"), [
    ["addWidgetToArea", UBLOCK_WIDGET, "unified-extensions-area"],
  ]);
});

Deno.test("button there right after the install: moved at once", async () => {
  const { deps, log, release, listeners } = fake({ widget: "after" });
  release();
  await turnOn(deps);
  assertEquals(listeners.length, 0);
  assertEquals(log.filter((l) => l[0] === "addWidgetToArea").length, 1);
});

Deno.test("a button the user placed before survives a reinstall", async () => {
  const { deps, log, release, listeners } = fake({ widget: "before" });
  release();
  await turnOn(deps);
  assertEquals(listeners.length, 0);
  assertEquals(log.filter((l) => l[0] === "addWidgetToArea"), []);
});

Deno.test("already installed: the toolbar is left as the user has it", async () => {
  const { deps, log, listeners } = fake({ installed: addon(UBLOCK_ID, true) });
  await turnOn(deps);
  assertEquals(listeners.length, 0);
  assertEquals(log.filter((l) => l[0] !== "permissions"), []);
});

Deno.test("a stalled download times out, can be retried, and is a failure", async () => {
  const { deps, log } = fake({ stall: true, installTimeoutMs: 20 });
  await assertRejects(() => turnOn(deps), Error, "timed out");
  assertEquals(log.filter((l) => l[0] === "cancel").length, 1);
  assertEquals(await adblockState(deps), "missing");
  await assertRejects(() => turnOn(deps), Error, "timed out");
});

Deno.test("private permission refused: the add-on is taken back, state is missing", async () => {
  const a = addon();
  const { deps, release } = fake({ downloads: a, permissionFails: true });
  release();
  await assertRejects(() => turnOn(deps), Error, "permissions");
  assertEquals(a.calls, ["uninstall"]);
});

Deno.test("re-enabled: allowed in private windows again", async () => {
  const a = addon(UBLOCK_ID, true);
  const { deps, log } = fake({ installed: a });
  await turnOn(deps);
  assertEquals(a.calls, ["enable", "reload"]);
  assertEquals(log, [[
    "permissions",
    UBLOCK_ID,
    { permissions: ["internal:privateBrowsingAllowed"], origins: [] },
    `extension:${UBLOCK_ID}`,
  ]]);
});

Deno.test("re-enable whose permission fails: switched off again, rejected", async () => {
  const a = addon(UBLOCK_ID, true);
  const { deps } = fake({ installed: a, permissionFails: true });
  await assertRejects(() => turnOn(deps), Error, "permissions");
  assertEquals(a.calls, ["enable", "disable"]);
  assertEquals(await adblockState(deps), "off");
});

Deno.test("failure is kept in a pref, shown until a success, then cleared", async () => {
  const bad = fake({ fail: new Error("network") });
  bad.release();
  await assertRejects(() => applyChoice(bad.deps, true), Error, "network");
  assertEquals(bad.deps.prefs.values.get(CHOICE_PREF), "on");
  assertEquals(bad.deps.prefs.values.get(FAILED_PREF), true);
  // A retry that works clears it (same prefs, a network that came back).
  const good = fake();
  good.release();
  good.deps.prefs.values.set(FAILED_PREF, true);
  assertEquals(await applyChoice(good.deps, true), "on");
  assertEquals(good.deps.prefs.values.has(FAILED_PREF), false);
});

Deno.test("turning off clears a failure and never sets one", async () => {
  const { deps } = fake();
  deps.prefs.values.set(FAILED_PREF, true);
  assertEquals(await applyChoice(deps, false), "missing");
  assertEquals(deps.prefs.values.has(FAILED_PREF), false);
  assertEquals(deps.prefs.values.get(CHOICE_PREF), "off");
});

/** E1 (RC10): a CustomizableUI and an AddonManager for keepExtensionsUnpinned. */
function fakeUnpin(navBar: string[], unpinnedOnce = false) {
  const log: string[][] = [];
  const placements = new Map<string, string>(
    navBar.map((id) => [id, "nav-bar"]),
  );
  const widgetListeners: { onWidgetAfterCreation(id: string): void }[] = [];
  const addonListeners: {
    onInstalling(a: { id: string; type: string }): void;
    onInstalled(a: { id: string; type: string }): void;
  }[] = [];
  const prefs = new Map<string, boolean>();
  if (unpinnedOnce) prefs.set(UNPIN_ONCE_PREF, true);
  const deps = {
    prefs: {
      getBoolPref: (k: string, d: boolean) => prefs.get(k) ?? d,
      setBoolPref: (k: string, v: boolean) => void prefs.set(k, v),
    },
    CustomizableUI: {
      AREA_NAVBAR: "nav-bar",
      AREA_ADDONS: "unified-extensions-area",
      getWidgetIdsInArea: (area: string) =>
        [...placements].filter(([, a]) => a === area).map(([id]) => id),
      getPlacementOfWidget: (id: string) =>
        placements.has(id) ? { area: placements.get(id) } : null,
      addWidgetToArea: (id: string, area: string) => {
        placements.set(id, area);
        log.push([id, area]);
      },
      addListener: (l: { onWidgetAfterCreation(id: string): void }) =>
        widgetListeners.push(l),
      removeListener: (l: unknown) =>
        widgetListeners.splice(widgetListeners.indexOf(l as never), 1),
    },
    AddonManager: {
      addAddonListener: (l: (typeof addonListeners)[number]) =>
        addonListeners.push(l),
      removeAddonListener: (l: unknown) =>
        addonListeners.splice(addonListeners.indexOf(l as never), 1),
    },
    defer: (fn: () => void) => fn(),
  };
  /** Gecko creating the button where the manifest asks (default_area navbar). */
  const create = (id: string) => {
    if (!placements.has(id)) placements.set(id, "nav-bar");
    for (const l of [...widgetListeners]) l.onWidgetAfterCreation(id);
  };
  return { deps, log, placements, prefs, addonListeners, create };
}

Deno.test("E1: the widget id is Gecko's for any add-on id", () => {
  assertEquals(widgetIdOf(UBLOCK_ID), UBLOCK_WIDGET);
  assertEquals(
    widgetIdOf("{446900e4-71c2-419f-a6a7-df9c091e268b}"),
    "_446900e4-71c2-419f-a6a7-df9c091e268b_-browser-action",
  );
});

Deno.test("E1: once per profile, every extension button leaves the toolbar", () => {
  const { deps, placements, prefs } = fakeUnpin([
    "back-button",
    UBLOCK_WIDGET,
    "bitwarden_browser-browser-action",
  ]);
  keepExtensionsUnpinned(deps);
  assertEquals(placements.get("back-button"), "nav-bar");
  assertEquals(placements.get(UBLOCK_WIDGET), "unified-extensions-area");
  assertEquals(
    placements.get("bitwarden_browser-browser-action"),
    "unified-extensions-area",
  );
  assertEquals(prefs.get(UNPIN_ONCE_PREF), true);
});

Deno.test("E1: after that once, a button pinned by hand stays", () => {
  const { deps, placements } = fakeUnpin([UBLOCK_WIDGET], true);
  keepExtensionsUnpinned(deps);
  assertEquals(placements.get(UBLOCK_WIDGET), "nav-bar");
});

Deno.test("E1: a new extension goes to the panel, an update stays put", () => {
  const { deps, placements, addonListeners, create } = fakeUnpin([], true);
  const stop = keepExtensionsUnpinned(deps);
  const fresh = { id: "fresh@example.com", type: "extension" };
  addonListeners[0].onInstalling(fresh);
  addonListeners[0].onInstalled(fresh);
  create(widgetIdOf(fresh.id));
  assertEquals(
    placements.get(widgetIdOf(fresh.id)),
    "unified-extensions-area",
  );
  // Pinned by hand, then updated: left on the toolbar.
  placements.set(widgetIdOf(fresh.id), "nav-bar");
  addonListeners[0].onInstalling(fresh);
  addonListeners[0].onInstalled(fresh);
  assertEquals(placements.get(widgetIdOf(fresh.id)), "nav-bar");
  // A theme has no button to move.
  const theme = { id: "theme@example.com", type: "theme" };
  addonListeners[0].onInstalled(theme);
  assertEquals(placements.has(widgetIdOf(theme.id)), false);
  stop();
  assertEquals(addonListeners.length, 0);
});
