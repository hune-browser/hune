// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko (Services, ChromeUtils); the logic is tested by hune/adblock_test.ts
//
// uBlock Origin, offered instead of always installed (Thomas, 2026-12-04):
// a box in the welcome tour, ticked by default, and a switch in Hune's
// settings. Turning it on installs the add-on from addons.mozilla.org (the
// address the enterprise policy used before) through the AddonManager,
// which checks Mozilla's signature as for any add-on, and allows it in
// private windows as the policy did. Turning it off disables it (its
// settings stay; a disabled add-on uses no memory). Profiles that got it
// from the policy keep it as it is.
//
// Every function takes the Gecko services it needs (`deps`) so Deno's unit
// tests run the same code with fakes; `HuneAdblock` passes the real ones.

export const UBLOCK_ID = "uBlock0@raymondhill.net";
export const UBLOCK_URL =
  "https://addons.mozilla.org/firefox/downloads/latest/ublock-origin/latest.xpi";
/** "": never chosen; "on" or "off": the welcome tour's or settings' choice. */
export const CHOICE_PREF = "hune.adblock.choice";
/**
 * true after an install or enable that failed (no network, AMO down, bad
 * signature, permission refused); cleared by the next success or by turning
 * it off. Lives in a pref, so Settings sees a failure from the welcome tour
 * and after a restart.
 */
export const FAILED_PREF = "hune.adblock.failed";
/** A download that makes no progress for this long counts as failed. */
export const INSTALL_TIMEOUT_MS = 120000;
const PRIVATE_ALLOWED = "internal:privateBrowsingAllowed";
const TAG = "[hune-adblock]";
/** The toolbar button Gecko makes for the add-on (makeWidgetId + suffix). */
export const UBLOCK_WIDGET = "ublock0_raymondhill_net-browser-action";

let pending = null;

/** "on", "off", "missing" or "installing". */
export async function adblockState(deps) {
  const addon = await deps.AddonManager.getAddonByID(UBLOCK_ID);
  if (!addon) return pending ? "installing" : "missing";
  return addon.userDisabled ? "off" : "on";
}

/**
 * Moves an add-on's button (uBlock's by default) from the toolbar to the
 * extensions panel, once, right after a fresh install. The button does not
 * exist yet when install returns, so a listener waits for it. Pinning it
 * back by hand stays.
 */
export function unpinFromToolbar(deps, widget = UBLOCK_WIDGET) {
  const cui = deps.CustomizableUI;
  const move = () => cui.addWidgetToArea(widget, cui.AREA_ADDONS);
  if (cui.getPlacementOfWidget(widget)) {
    move();
    return;
  }
  const listener = {
    onWidgetAfterCreation(widgetId) {
      if (widgetId !== widget) return;
      cui.removeListener(listener);
      deps.defer(move);
    },
  };
  cui.addListener(listener);
}

/** The toolbar button Gecko makes for an add-on (ExtensionCommon.makeWidgetId). */
export function widgetIdOf(addonId) {
  return addonId.toLowerCase().replace(/[^a-z0-9_-]/g, "_") + "-browser-action";
}

/** Set once the buttons left on the toolbar before RC10 went to the panel. */
export const UNPIN_ONCE_PREF = "hune.extensions.unpinnedOnce";

/**
 * No extension is pinned by default (RC10, E1): every add-on installed from
 * now on (welcome tour import, addons.mozilla.org, a file) puts its button in
 * the extensions panel, even when its manifest asks for the toolbar. An
 * update, or a button already placed, is left where it is. Once per profile,
 * the buttons earlier versions left on the toolbar move too. Returns the
 * function that stops watching.
 */
export function keepExtensionsUnpinned(deps) {
  const cui = deps.CustomizableUI;
  if (!deps.prefs.getBoolPref(UNPIN_ONCE_PREF, false)) {
    for (const id of cui.getWidgetIdsInArea(cui.AREA_NAVBAR)) {
      if (!id.endsWith("-browser-action")) continue;
      try {
        cui.addWidgetToArea(id, cui.AREA_ADDONS);
      } catch (e) {
        console.error(TAG, "unpin", id, e);
      }
    }
    deps.prefs.setBoolPref(UNPIN_ONCE_PREF, true);
  }
  const placed = new Map();
  const listener = {
    onInstalling(addon) {
      placed.set(addon.id, !!cui.getPlacementOfWidget(widgetIdOf(addon.id)));
    },
    onInstalled(addon) {
      const had = placed.get(addon.id);
      placed.delete(addon.id);
      if (had || addon.type !== "extension") return;
      try {
        unpinFromToolbar(deps, widgetIdOf(addon.id));
      } catch (e) {
        console.error(TAG, "unpin", addon.id, e);
      }
    },
  };
  deps.AddonManager.addAddonListener(listener);
  return () => deps.AddonManager.removeAddonListener(listener);
}

let unpinning = false;

/** As the policy's "private_browsing": true did. */
async function allowPrivate(deps, addon) {
  await deps.ExtensionPermissions.add(
    UBLOCK_ID,
    { permissions: [PRIVATE_ALLOWED], origins: [] },
    deps.runningExtension?.(UBLOCK_ID),
  );
  if (addon.isActive) await addon.reload();
}

/** Rejects after `ms`, unless the race is already won. */
function withTimeout(deps, promise, ms, onTimeout) {
  let cancel;
  const timer = new Promise((_, reject) => {
    cancel = deps.setTimeout(() => {
      onTimeout?.();
      reject(new Error("install timed out after " + ms + " ms"));
    }, ms);
  });
  return Promise.race([promise, timer]).finally(() => deps.clearTimeout(cancel));
}

async function install(deps) {
  const am = deps.AddonManager;
  // A button the user placed before survives a reinstall: only a fresh one
  // moves to the extensions panel.
  let hadPlacement = true;
  try {
    hadPlacement = !!deps.CustomizableUI.getPlacementOfWidget(UBLOCK_WIDGET);
  } catch (e) {
    console.error(TAG, "placement", e);
  }
  // No `id` option: Gecko may ignore it. The id is read from the downloaded
  // package instead and checked before anything is installed or enabled.
  const installer = await am.getInstallForURL(UBLOCK_URL);
  if (!installer) throw new Error("no install for " + UBLOCK_URL);
  let wrongId = null;
  installer.addListener?.({
    onDownloadEnded(i) {
      if (i.addon && i.addon.id !== UBLOCK_ID) {
        wrongId = i.addon.id;
        i.cancel();
      }
    },
  });
  let addon;
  try {
    addon = await withTimeout(
      deps,
      installer.install(),
      deps.installTimeoutMs ?? INSTALL_TIMEOUT_MS,
      () => installer.cancel?.(),
    );
  } catch (e) {
    if (wrongId) throw new Error("unexpected add-on " + wrongId);
    throw e;
  }
  if (addon?.id !== UBLOCK_ID) {
    await addon?.uninstall?.();
    throw new Error("unexpected add-on " + addon?.id);
  }
  try {
    await allowPrivate(deps, addon);
  } catch (e) {
    // Active without private browsing is not what was asked: take it back,
    // so the state the page reports (missing, failed) is the real one.
    await addon.uninstall?.().catch((u) => console.error(TAG, "rollback", u));
    throw e;
  }
  try {
    if (!hadPlacement) unpinFromToolbar(deps);
  } catch (e) {
    console.error(TAG, "unpin", e);
  }
  return addon;
}

/**
 * Installs uBlock Origin if missing, enables it if disabled. `pending` is
 * set at once, so a page that asks for the state right after the call
 * sees "installing", and a second call joins the first.
 */
export function turnOn(deps) {
  pending ??= (async () => {
    const addon = await deps.AddonManager.getAddonByID(UBLOCK_ID);
    if (addon) {
      if (addon.userDisabled) {
        await addon.enable();
        // The permission may have been lost (reset add-on, new profile data).
        try {
          await allowPrivate(deps, addon);
        } catch (e) {
          await addon.disable().catch((d) => console.error(TAG, "rollback", d));
          throw e;
        }
      }
    } else {
      await install(deps);
    }
    return "on";
  })().finally(() => {
    pending = null;
  });
  return pending;
}

/** Disables uBlock Origin when installed; nothing otherwise. */
export async function turnOff(deps) {
  const addon = await deps.AddonManager.getAddonByID(UBLOCK_ID);
  if (addon && !addon.userDisabled) await addon.disable();
  return addon ? "off" : "missing";
}

/**
 * Applies a choice: the choice pref first, then on or off. A failed turn on
 * sets FAILED_PREF and rejects; a success or an off clears it.
 */
export async function applyChoice(deps, on) {
  deps.prefs.setStringPref(CHOICE_PREF, on ? "on" : "off");
  try {
    const state = await (on ? turnOn : turnOff)(deps);
    deps.prefs.clearUserPref(FAILED_PREF);
    return state;
  } catch (e) {
    if (on) deps.prefs.setBoolPref(FAILED_PREF, true);
    throw e;
  }
}

function geckoDeps() {
  const { AddonManager } = ChromeUtils.importESModule(
    "resource://gre/modules/AddonManager.sys.mjs",
  );
  const { ExtensionPermissions } = ChromeUtils.importESModule(
    "resource://gre/modules/ExtensionPermissions.sys.mjs",
  );
  const { CustomizableUI } = ChromeUtils.importESModule(
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
  );
  const { setTimeout, clearTimeout } = ChromeUtils.importESModule(
    "resource://gre/modules/Timer.sys.mjs",
  );
  return {
    AddonManager,
    ExtensionPermissions,
    CustomizableUI,
    prefs: Services.prefs,
    setTimeout,
    clearTimeout,
    defer: (fn) => Services.tm.dispatchToMainThread(fn),
    runningExtension: (id) => WebExtensionPolicy.getByID(id)?.extension,
  };
}

export const HuneAdblock = {
  state: () => adblockState(geckoDeps()),
  /** Starts keepExtensionsUnpinned once per session (every window asks). */
  keepExtensionsUnpinned() {
    if (unpinning) return;
    unpinning = true;
    keepExtensionsUnpinned(geckoDeps());
  },
  /** The last turn on failed and nothing has succeeded since. */
  failed: () => Services.prefs.getBoolPref(FAILED_PREF, false),
  /**
   * Applies a choice and remembers it. Runs here, not in the page, so an
   * install goes on when the welcome tab moves to the new tab page.
   * Rejects when the install fails (no network, AMO down, bad signature);
   * the failure stays in `failed()` for any page to show.
   */
  async set(on) {
    try {
      return await applyChoice(geckoDeps(), on);
    } catch (e) {
      console.error(TAG, on ? "install" : "disable", e);
      throw e;
    }
  },
};
