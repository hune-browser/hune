// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-blocker.ts, its rules by hune/blocker_test.ts
//
// Hune's own ad and tracker blocker (#407, docs/blocker.md), on by default,
// without an extension:
//   - requests: Gecko's native classifier (adblock-rust, off in Firefox's
//     release channel) reads the filter lists kept in the profile;
//   - what they leave on the page: HuneBlockerChild.sys.mjs hides it;
//   - the lists: downloaded from their authors, compiled in a worker, put in
//     place only once Gecko has them and they let ordinary requests through.
// Off for one site: Gecko's allow list, the shield's switch.
//
// With uBlock Origin on, Hune only guards the start: it blocks until uBlock
// Origin is ready, which then no longer has to hold back the first page,
// and steps aside. Two blockers at work would undo what the user chooses in
// uBlock Origin.
//
// Everything is set on the default branch, for this session: no pref of
// Gecko's is left behind, and a value the user set in hune://config wins.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AddonManager: "resource://gre/modules/AddonManager.sys.mjs",
  LISTS: "resource://hune-modules/HuneBlockerCore.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ENABLED = "hune.blocker.enabled";
/** The number of the compiled lists in use; 0: none yet. */
const BUILD = "hune.blocker.build";
/** Starts in a row that ended before the lists were in place. */
const TRIES = "hune.blocker.tries";
/** uBlock Origin was on when last seen: known before add-ons start. */
const UBLOCK = "hune.blocker.ublock";
/** The user asked uBlock Origin itself to hold pages back: left alone. */
const UBLOCK_HOLDS = "hune.blocker.ublockHolds";
/** "|" separated addresses instead of the built-in lists (tests, a mirror). */
const SOURCES = "hune.blocker.sources";

const UBLOCK_ID = "uBlock0@raymondhill.net";
const NATIVE = "privacy.trackingprotection.content.protection.";
const TAG = "[HuneBlocker]";
/** Requests to other sites wait for the rules this long at most, at launch. */
const HOLD_MS = 3000;
/** uBlock Origin reads its lists in 1 to 3 s; Hune stays a little longer. */
const HANDOVER_MS = 15000;
const CHECK_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;

/** Ordinary requests: lists that stop one of them are not used. */
const ORDINARY = [
  ["https://code.jquery.com/jquery-3.7.1.min.js", "script"],
  ["https://fonts.gstatic.com/s/roboto/v30/a.woff2", "font"],
  ["https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg", "image"],
  ["https://cdn.example.net/assets/app.css", "stylesheet"],
  ["https://api.example.net/v1/items?page=2", "xmlhttprequest"],
  ["https://player.vimeo.com/video/76979871", "subdocument"],
];

const defaults = Services.prefs.getDefaultBranch("");
const dir = () => PathUtils.join(PathUtils.profileDir, "hune-blocker");
const enabled = () => Services.prefs.getBoolPref(ENABLED, true);
const withUblock = () => Services.prefs.getBoolPref(UBLOCK, false);

let ready = false;
let actorOn = false;
let holding = null;
let timer = 0;
let updating = null;
let failed = false;
let handedOver = false;

function setNative(build) {
  if (!build) {
    defaults.setBoolPref(NATIVE + "enabled", false);
    defaults.setCharPref(NATIVE + "test_list_urls", "");
    return;
  }
  defaults.setCharPref(NATIVE + "engines", "test_block");
  defaults.setCharPref(NATIVE + "engines.pbmode", "test_block");
  defaults.setBoolPref(NATIVE + "enabled", true);
  // The thread requests are looked up on: not started yet at launch.
  Cc["@mozilla.org/url-classifier/dbservice;1"].getService(
    Ci.nsIUrlClassifierDBService,
  );
  // Wakes the service, which reads the lists when their address changes.
  Cc["@mozilla.org/content-classifier-service;1"].getService(
    Ci.nsIContentClassifierService,
  );
  defaults.setCharPref(
    NATIVE + "test_list_urls",
    PathUtils.toFileURI(PathUtils.join(dir(), `network-${build}.txt`)),
  );
}

/** true when Gecko's classifier would stop this request of example.org. */
async function stops(url, requestType) {
  const source = "https://www.example.org/";
  const report = await Cc["@mozilla.org/content-classifier-service;1"]
    .getService(Ci.nsIContentClassifierService)
    .probeBlocking({
      QueryInterface: ChromeUtils.generateQI([
        "nsIContentClassifierProbeRequest",
      ]),
      url,
      sourceUrl: source,
      topWindowUrl: source,
      requestType,
      privateBrowsing: false,
      forceThirdPartyToTop: false,
      isNonRecommendedAddon: false,
    });
  const S = Ci.nsIContentClassifierService;
  return report.status === S.Hit || report.status === S.ImportantHit;
}

/** Waits until Gecko uses this build; false if it does not, or stops too much. */
async function inPlace(build) {
  const until = Date.now() + 20000;
  while (!(await stops(`https://hune-blocker-${build}.invalid/a.js`, "script"))) {
    if (Date.now() > until) return false;
    await new Promise((r) => lazy.setTimeout(r, 25));
  }
  for (const [url, type] of ORDINARY) {
    if (await stops(url, type)) {
      console.error(TAG, "the lists would block", url);
      return false;
    }
  }
  return true;
}

/** Gives pages the tables of a build, or none. */
async function share(build) {
  const data = Services.ppmm.sharedData;
  if (!build) {
    data.set("hune-blocker/build", "");
    data.flush();
    return;
  }
  const text = await IOUtils.readUTF8(
    PathUtils.join(dir(), `hiding-${build}.txt`),
  );
  for (const line of text.split("\n")) {
    const at = line.indexOf(" ");
    const name = line.slice(0, at);
    const value = line.slice(at + 1);
    data.set(
      "hune-blocker/" + name,
      name === "always" ? JSON.parse(value) : value,
    );
  }
  data.set("hune-blocker/build", String(build));
  data.flush();
}

/** A frame the classifier stopped: the page that holds it hides it. */
function onStopped(subject) {
  if (subject.status !== Cr.NS_ERROR_TRACKING_URI) return;
  try {
    const frame = subject.QueryInterface(Ci.nsIChannel).loadInfo
      .frameBrowsingContext;
    frame?.embedderWindowGlobal?.getActor("HuneBlocker")
      .sendAsyncMessage("hide", frame);
  } catch {
    // The page is gone, or not one Hune hides things on.
  }
}

function setActor(on) {
  if (on === actorOn) return;
  actorOn = on;
  Services.obs[on ? "addObserver" : "removeObserver"](
    onStopped,
    "http-on-stop-request",
  );
  if (!on) {
    ChromeUtils.unregisterWindowActor("HuneBlocker");
    return;
  }
  ChromeUtils.registerWindowActor("HuneBlocker", {
    child: {
      esModuleURI: "resource://hune-actors/HuneBlockerChild.sys.mjs",
      events: {
        DOMDocElementInserted: {},
        DOMContentLoaded: {},
        load: { capture: true },
        error: { capture: true },
      },
    },
    matches: ["http://*/*", "https://*/*"],
    allFrames: true,
    // Web pages need this since Firefox 154. The child sends nothing.
    safeForUntrustedWebProcess: true,
  });
}

/**
 * At launch, a page's requests to other sites wait until the rules are in
 * place: none slips out, and the page itself is not held back.
 */
function hold() {
  if (holding) return;
  const channels = [];
  const observer = (subject) => {
    try {
      const channel = subject.QueryInterface(Ci.nsIHttpChannel);
      const info = channel.loadInfo;
      const type = info.externalContentPolicyType;
      if (
        type === Ci.nsIContentPolicy.TYPE_DOCUMENT ||
        !info.loadingPrincipal?.isContentPrincipal ||
        !info.isThirdPartyContextToTopWindow &&
          !info.loadingPrincipal.isThirdPartyURI(channel.URI)
      ) return;
      channel.suspend();
      channels.push(channel);
    } catch (e) {
      console.error(TAG, "hold", e);
    }
  };
  Services.obs.addObserver(observer, "http-on-modify-request");
  const release = () => {
    if (!holding) return;
    holding = null;
    lazy.clearTimeout(limit);
    Services.obs.removeObserver(observer, "http-on-modify-request");
    for (const channel of channels) {
      try {
        channel.resume();
      } catch {
        // Cancelled meanwhile.
      }
    }
  };
  const limit = lazy.setTimeout(release, HOLD_MS);
  holding = release;
}

/** Puts a build in place; false leaves nothing of it. */
async function use(build) {
  ready = false;
  setNative(build);
  try {
    if (await inPlace(build)) {
      if (!withUblock()) await share(build);
      ready = true;
      return true;
    }
  } catch (e) {
    console.error(TAG, e);
  }
  setNative(0);
  await share(0);
  return false;
}

async function start({ launch = false } = {}) {
  failed = false;
  const build = Services.prefs.getIntPref(BUILD, 0);
  if (!build) return;
  // Two starts that died here: these lists are not read a third time.
  const tries = Services.prefs.getIntPref(TRIES, 0);
  if (tries >= 2) {
    await forget(build);
    return;
  }
  Services.prefs.setIntPref(TRIES, tries + 1);
  if (tries) Services.prefs.savePrefFile(null);
  if (launch) hold();
  setActor(!withUblock());
  const good = await use(build);
  holding?.();
  Services.prefs.clearUserPref(TRIES);
  if (!good) await forget(build);
}

/** Drops a build that does not work: the next check makes a new one. */
async function forget(build) {
  failed = true;
  Services.prefs.clearUserPref(TRIES);
  Services.prefs.clearUserPref(BUILD);
  await clean(0).catch((e) => console.error(TAG, "clean", build, e));
}

function stop() {
  ready = false;
  holding?.();
  setNative(0);
  setActor(false);
  share(0);
}

/** Removes the files of the builds not in use. */
async function clean(build) {
  for (const path of await IOUtils.getChildren(dir(), { ignoreAbsent: true })) {
    const n = /(?:network|hiding)-(\d+)\.txt$/.exec(path)?.[1];
    if (n && Number(n) !== build) await IOUtils.remove(path);
  }
}

function runWorker(message) {
  const worker = new ChromeWorker(
    "resource://hune-modules/HuneBlocker.worker.mjs",
    { type: "module" },
  );
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) =>
      data.error ? reject(new Error(data.error)) : resolve(data.result);
    worker.onerror = (e) => reject(new Error(e.message));
    worker.postMessage(message);
  }).finally(() => worker.terminate());
}

function lists() {
  const sources = Services.prefs.getStringPref(SOURCES, "");
  if (!sources) return lazy.LISTS;
  return sources.split("|").map((url, i) => ({
    id: "source-" + i,
    url,
    every: 24 * 60 * 60 * 1000,
  }));
}

async function update(force) {
  const last = Services.prefs.getIntPref(BUILD, 0);
  const { build, counts, errors } = await runWorker({
    dir: dir(),
    lists: lists(),
    force: !!force,
    last,
  });
  for (const e of errors) console.warn(TAG, "list kept as it was:", e);
  if (!build || !enabled()) return errors.length === 0;
  if (handedOver) {
    // Not in use now: tried at the next start, where a failure drops it.
    Services.prefs.setIntPref(BUILD, build);
  } else if (await use(build)) {
    Services.prefs.setIntPref(BUILD, build);
    setActor(!withUblock());
    console.log(TAG, "lists", build, JSON.stringify(counts));
  } else if (last) await use(last);
  await clean(Services.prefs.getIntPref(BUILD, 0));
  return errors.length === 0;
}

/** Checks the lists now, then every few hours; sooner after a failure. */
function check(force) {
  updating ??= update(force).catch((e) => {
    console.error(TAG, "update", e);
    return false;
  }).then((ok) => {
    updating = null;
    failed = !Services.prefs.getIntPref(BUILD, 0);
    lazy.clearTimeout(timer);
    timer = lazy.setTimeout(() => enabled() && check(), ok ? CHECK_MS : RETRY_MS);
    Services.obs.notifyObservers(null, "hune-blocker-changed");
  });
  return updating;
}

// ------------------------------------------------------------ uBlock Origin
/**
 * uBlock Origin's own setting "Suspend network activity until all filter
 * lists are loaded", off through its managed storage while Hune guards the
 * start. Nothing is written in the add-on.
 */
function setUblockHold(off) {
  const { EnterprisePoliciesManager } = ChromeUtils.importESModule(
    "resource://gre/modules/EnterprisePoliciesParent.sys.mjs",
  );
  const active = Services.policies?.getActivePolicies()?.["3rdparty"]
    ?.Extensions ?? {};
  // An administrator's settings for uBlock Origin come first.
  if (active[UBLOCK_ID]) return;
  EnterprisePoliciesManager.prototype.setExtensionPolicies(
    off
      ? {
        ...active,
        [UBLOCK_ID]: {
          userSettings: [["suspendUntilListsAreLoaded", "false"]],
        },
      }
      : active,
  );
}

/** The box ticked again by hand in uBlock Origin is stored as true there. */
async function readUblockChoice() {
  const extension = WebExtensionPolicy.getByID(UBLOCK_ID)?.extension;
  if (!extension) return;
  const { ExtensionStorageIDB } = ChromeUtils.importESModule(
    "resource://gre/modules/ExtensionStorageIDB.sys.mjs",
  );
  const db = await ExtensionStorageIDB.open(
    ExtensionStorageIDB.getStoragePrincipal(extension),
    extension.hasPermission("unlimitedStorage"),
  );
  const { suspendUntilListsAreLoaded } = await db.get([
    "suspendUntilListsAreLoaded",
  ]);
  Services.prefs.setBoolPref(
    UBLOCK_HOLDS,
    suspendUntilListsAreLoaded === true,
  );
}

function handOver() {
  if (!enabled() || !withUblock() || handedOver) return;
  handedOver = true;
  stop();
  Services.obs.notifyObservers(null, "hune-blocker-changed");
}

async function watchUblock() {
  const seen = async (first) => {
    const addon = await lazy.AddonManager.getAddonByID(UBLOCK_ID);
    const on = !!addon?.isActive;
    if (on === withUblock() && !first) return;
    Services.prefs.setBoolPref(UBLOCK, on);
    if (on) {
      lazy.setTimeout(handOver, HANDOVER_MS);
      readUblockChoice().catch((e) => console.error(TAG, "uBlock Origin", e));
    } else if (enabled() && (handedOver || !actorOn)) {
      handedOver = false;
      await start();
    }
    Services.obs.notifyObservers(null, "hune-blocker-changed");
  };
  await seen(true);
  const again = (addon) => {
    if (addon.id === UBLOCK_ID) seen().catch((e) => console.error(TAG, e));
  };
  lazy.AddonManager.addAddonListener({
    onEnabled: again,
    onDisabled: again,
    onInstalled: again,
    onUninstalled: again,
  });
}

export const HuneBlocker = {
  /** Before the first window (category browser-before-ui-startup). */
  beforeUI() {
    if (!enabled()) return;
    if (
      withUblock() && Services.prefs.getIntPref(BUILD, 0) &&
      !Services.prefs.getBoolPref(UBLOCK_HOLDS, false)
    ) {
      try {
        setUblockHold(true);
      } catch (e) {
        console.error(TAG, "uBlock Origin", e);
      }
    }
    start({ launch: true }).catch((e) => console.error(TAG, "start", e));
  },

  /** Once the browser is idle (category browser-idle-startup). */
  startup() {
    watchUblock().catch((e) => console.error(TAG, "add-ons", e));
    Services.prefs.addObserver(ENABLED, async () => {
      handedOver = false;
      if (!enabled()) {
        stop();
        Services.obs.notifyObservers(null, "hune-blocker-changed");
        return;
      }
      await start();
      check();
      if (withUblock()) lazy.setTimeout(handOver, HANDOVER_MS);
    });
    if (enabled()) check();
  },

  /** Downloads and compiles the lists again, now. */
  update: () => check(true),

  /**
   * What the settings say: "off", "ublock" (uBlock Origin does the work),
   * "on", "loading" (no lists yet) or "failed".
   */
  state() {
    if (!enabled()) return "off";
    if (withUblock()) return "ublock";
    if (ready) return "on";
    return failed && !updating ? "failed" : "loading";
  },
};
