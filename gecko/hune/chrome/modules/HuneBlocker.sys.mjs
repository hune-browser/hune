// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-blocker.ts, its rules by hune/blocker_test.ts
//
// Hune's own ad and tracker blocker (#407, docs/blocker.md), on by default,
// without an extension:
//   - requests: Gecko's native classifier (adblock-rust, off in Firefox's
//     release channel) reads the filter lists kept in the profile;
//   - what they leave on the page: HuneBlockerChild.sys.mjs hides it;
//   - the lists: downloaded from their authors, compiled in a worker, tried
//     beside the ones in use, and put in place only if ordinary requests and
//     an ordinary page go through.
// Off for one site: Gecko's allow list, the shield's switch.
//
// With another ad blocker on, Hune's steps aside: two at work would undo
// what the user chooses there. It goes on in private windows when the other
// one may not run in them.
//
// Everything is set on the default branch, for this session: no pref of
// Gecko's is left behind, and a value the user set in hune://config wins.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AddonManager: "resource://gre/modules/AddonManager.sys.mjs",
  ExtensionPermissions: "resource://gre/modules/ExtensionPermissions.sys.mjs",
  LISTS: "resource://hune-modules/HuneBlockerCore.mjs",
  ORDINARY_PAGE: "resource://hune-modules/HuneBlockerCore.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ENABLED = "hune.blocker.enabled";
/** The number of the compiled lists in use; 0: none yet. */
const BUILD = "hune.blocker.build";
/** The id of another ad blocker, on when last seen; "": none. */
const OTHER = "hune.blocker.other";
/**
 * Where Hune's blocker works beside it, known before add-ons start: "all"
 * windows, "private" ones only, or "none".
 */
const WINDOWS = "hune.blocker.windows";
/**
 * "|" separated addresses instead of the built-in lists (tests, a mirror);
 * "address fr": only for who reads French.
 */
const SOURCES = "hune.blocker.sources";

/** The other ad blockers, by their id on addons.mozilla.org. */
const OTHERS = {
  "uBlock0@raymondhill.net": "uBlock Origin",
  "uBOLiteRedux@raymondhill.net": "uBlock Origin Lite",
  "jid1-NIfFY2CA8fy1tg@jetpack": "AdBlock",
  "{d10d0bf8-f5b5-c8b4-a8b2-2b9879e08c5d}": "Adblock Plus",
  "adguardadblocker@adguard.com": "AdGuard",
};

const NATIVE = "privacy.trackingprotection.content.protection.";
/** Gecko's engine that marks requests and stops none: new lists' trial. */
const TRIAL = "privacy.trackingprotection.content.annotation.";
const TAG = "[HuneBlocker]";
/** Requests to other sites wait for the rules this long at most, at launch. */
const HOLD_MS = 3000;
/** Just installed, another blocker needs a moment: Hune goes on that long. */
const HANDOVER_MS = 15000;
const CHECK_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
/** One step of the worker: a download takes 60 s at most. */
const WORKER_MS = 3 * 60 * 1000;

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
const windows = () => Services.prefs.getStringPref(WINDOWS, "all");
const active = () => enabled() && windows() !== "none";
const changed = () =>
  Services.obs.notifyObservers(null, "hune-blocker-changed");

/** Counts what starts and stops the blocker: a step overtaken gives up. */
let turn = 0;
let ready = false;
let actorOn = false;
let holding = null;
let timer = 0;
let updating = null;
/** The next wait when only some of the first lists came: longer each time. */
let soon = RETRY_MS;
let failed = false;
let starting = Promise.resolve();
/** The welcome tour is not past its blocker step: nothing is downloaded. */
let touring = false;
/** The browser is up and idle. */
let idle = false;

const fileOf = (name, build) => PathUtils.join(dir(), `${name}-${build}.txt`);

function setNative(build) {
  if (!build) {
    defaults.setBoolPref(NATIVE + "enabled", false);
    defaults.setCharPref(NATIVE + "test_list_urls", "");
    return;
  }
  const everywhere = windows() === "all";
  defaults.setCharPref(NATIVE + "engines", everywhere ? "test_block" : "");
  defaults.setCharPref(NATIVE + "engines.pbmode", "test_block");
  wake();
  defaults.setCharPref(
    NATIVE + "test_list_urls",
    PathUtils.toFileURI(fileOf("network", build)),
  );
}

/** Starts Gecko's service: it reads lists when their address changes. */
function wake() {
  defaults.setBoolPref(NATIVE + "enabled", true);
  // The thread requests are looked up on: not started yet at launch.
  Cc["@mozilla.org/url-classifier/dbservice;1"].getService(
    Ci.nsIUrlClassifierDBService,
  );
  Cc["@mozilla.org/content-classifier-service;1"].getService(
    Ci.nsIContentClassifierService,
  );
}

/** Has Gecko read a build beside the one in use, or forget it. */
function setTrial(build) {
  defaults.setCharPref(TRIAL + "engines", "");
  defaults.setCharPref(
    TRIAL + "test_list_urls",
    build ? PathUtils.toFileURI(fileOf("network", build)) : "",
  );
  if (build) wake();
  defaults.setCharPref(TRIAL + "engines.pbmode", build ? "test_annotate" : "");
}

/** true when the lists in use, or on trial, stop this request of a page. */
async function stops(url, requestType, onTrial) {
  const source = "https://www.example.org/";
  const service = Cc["@mozilla.org/content-classifier-service;1"]
    .getService(Ci.nsIContentClassifierService);
  const report = await service[onTrial ? "probeAnnotate" : "probeBlocking"]({
    QueryInterface: ChromeUtils.generateQI(["nsIContentClassifierProbeRequest"]),
    url,
    sourceUrl: source,
    topWindowUrl: source,
    requestType,
    // Hune's lists are always there in private windows.
    privateBrowsing: true,
    forceThirdPartyToTop: false,
    isNonRecommendedAddon: false,
  });
  const S = Ci.nsIContentClassifierService;
  return report.status === S.Hit || report.status === S.ImportantHit;
}

/** The first line of a build: the host only it blocks, the mark of its rules. */
async function headOf(build) {
  const bytes = await IOUtils.read(fileOf("network", build), { maxBytes: 200 });
  const [, host, mark] = new TextDecoder().decode(bytes).split("\n")[0]
    .split(" ");
  return { host, mark };
}

/** Waits until Gecko has this build; false if not, or if it stops too much. */
async function letsThrough(build, onTrial) {
  const mine = turn;
  const { host } = await headOf(build);
  const until = Date.now() + 20000;
  while (!(await stops(`https://${host}/a.js`, "script", onTrial))) {
    if (Date.now() > until || mine !== turn) return false;
    await new Promise((r) => lazy.setTimeout(r, 25));
  }
  for (const [url, type] of ORDINARY) {
    if (await stops(url, type, onTrial)) {
      console.error(TAG, "the lists would block", url);
      return false;
    }
  }
  return true;
}

/**
 * The first rule for every site that hides a part of an ordinary page, or
 * that Gecko cannot even look for.
 */
async function hidesOrdinary(selectors) {
  const doc = new DOMParser().parseFromString(lazy.ORDINARY_PAGE, "text/html");
  // Inside ":is()", a selector Gecko does not know drops alone.
  const hides = (some) => {
    try {
      return !!doc.querySelector(`:is(${some.join()})`);
    } catch {
      return true;
    }
  };
  for (let i = 0; i < selectors.length; i += 200) {
    const some = selectors.slice(i, i + 200);
    if (hides(some)) return some.find((s) => hides([s])) ?? some[0];
    await new Promise((r) => Services.tm.idleDispatchToMainThread(r, 500));
  }
  return "";
}

/** Gives pages the tables of a build, or none. */
async function share(build) {
  const data = Services.ppmm.sharedData;
  data.set("hune-blocker/windows", windows());
  if (!build) {
    data.set("hune-blocker/build", "");
    data.flush();
    return;
  }
  const text = await IOUtils.readUTF8(fileOf("hiding", build));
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
        windows() === "private" &&
          !info.originAttributes.privateBrowsingId ||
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

/**
 * How many times Hune ended while Gecko read these rules, by their mark: of a
 * new list, or of a build made before. A count stays until those very rules
 * work.
 */
let ends = null;
const endsPath = () => PathUtils.join(dir(), "reading.json");
const loadEnds = async () =>
  ends ??= await IOUtils.readJSON(endsPath()).catch(() => null) ?? {};

/** `counts`: [mark, times] pairs. */
function saveEnds(counts) {
  for (const [mark, times] of counts) {
    if (times) ends[mark] = times;
    else delete ends[mark];
  }
  return Object.keys(ends).length
    ? IOUtils.writeJSON(endsPath(), ends)
    : IOUtils.remove(endsPath(), { ignoreAbsent: true });
}

/**
 * Runs `read`, during which Gecko reads a build. Should Hune end there, that
 * counts against `marks`, the new lists in it, or against the build when it
 * has none: after two, false. Hune being closed does not count. Working
 * forgets the count, but not in a trial (`onTrial`): the lists are still to
 * be put to use.
 */
async function reading(build, marks, onTrial, read) {
  if (!marks.length) marks = [(await headOf(build)).mark];
  await loadEnds();
  const before = marks.map((mark) => [mark, ends[mark] ?? 0]);
  if (before.some(([, times]) => times >= 2)) {
    console.error(TAG, "these lists ended Hune twice: left out");
    return false;
  }
  const back = () => saveEnds(before).catch(() => {});
  Services.obs.addObserver(back, "quit-application");
  let good = false;
  try {
    await saveEnds(before.map(([mark, times]) => [mark, times + 1]));
    return good = await read();
  } finally {
    Services.obs.removeObserver(back, "quit-application");
    if (good && !onTrial) {
      await saveEnds(marks.map((mark) => [mark, 0])).catch(() => {});
    } else await back();
  }
}

/**
 * Tries a new build beside the one in use, which goes on meanwhile. `marks`:
 * the lists not tried yet in it. Turned off meanwhile, it gives up and leaves
 * the engine as it finds it.
 */
async function passes(build, everywhere, marks) {
  const mine = turn;
  const hidden = await hidesOrdinary(everywhere);
  if (hidden) {
    console.error(TAG, "the lists would hide part of any page:", hidden);
    return false;
  }
  return await reading(build, marks, true, async () => {
    if (mine !== turn) return false;
    try {
      setTrial(build);
      return await letsThrough(build, true);
    } finally {
      setTrial(0);
      if (mine === turn && !ready) setNative(0);
    }
  });
}

/**
 * Puts a build in place, `marks`: the new lists in it. false: it does not
 * work, nothing of it is left; null: overtaken meanwhile (turned off, another
 * build).
 */
async function use(build, marks = []) {
  const mine = ++turn;
  ready = false;
  let good = false;
  try {
    good = await reading(build, marks, false, async () => {
      if (mine !== turn) return false;
      setNative(build);
      return (await Promise.all([letsThrough(build), share(build)]))[0];
    });
  } catch (e) {
    if (mine === turn) console.error(TAG, e);
  }
  if (mine !== turn) return null;
  if (good) {
    setActor(true);
    ready = true;
  } else {
    setNative(0);
    await share(0);
  }
  return good;
}

async function start({ launch = false } = {}) {
  if (!active()) return;
  const build = Services.prefs.getIntPref(BUILD, 0);
  if (!build) return;
  if (launch) hold();
  setActor(true);
  const good = await use(build);
  holding?.();
  // Closed while Gecko read them, the rules are not at fault.
  if (good !== false || Services.startup.shuttingDown) return;
  // The next check makes a new build.
  failed = true;
  Services.prefs.clearUserPref(BUILD);
}

function stop() {
  turn++;
  ready = false;
  holding?.();
  setNative(0);
  setActor(false);
  share(0);
}

/** Does what the switch and the other blockers ask for now. */
async function follow() {
  if (!active()) stop();
  else if (ready) {
    setNative(Services.prefs.getIntPref(BUILD, 0));
    Services.ppmm.sharedData.set("hune-blocker/windows", windows());
    Services.ppmm.sharedData.flush();
  } else {
    starting = start();
    await starting;
    check();
  }
  changed();
}

/** Removes the files of the builds not in use. */
async function clean(build) {
  for (const path of await IOUtils.getChildren(dir(), { ignoreAbsent: true })) {
    const n = /(?:network|hiding)-(\d+)\.txt$/.exec(path)?.[1];
    if (n && Number(n) !== build) await IOUtils.remove(path);
  }
}

function openWorker() {
  const worker = new ChromeWorker(
    "resource://hune-modules/HuneBlocker.worker.mjs",
    { type: "module" },
  );
  return {
    ask: (step, message) =>
      new Promise((resolve, reject) => {
        const limit = lazy.setTimeout(
          () => reject(new Error(step + ": too long")),
          WORKER_MS,
        );
        const end = (settle, value) => {
          lazy.clearTimeout(limit);
          settle(value);
        };
        worker.onmessage = ({ data }) =>
          data.error
            ? end(reject, new Error(data.error))
            : end(resolve, data.result);
        worker.onerror = (e) => end(reject, new Error(e.message));
        worker.postMessage({ step, ...message });
      }),
    close: () => worker.terminate(),
  };
}

/**
 * The lists for every language, and those of the languages the user reads:
 * the interface's and the ones websites are asked for (Accept-Language).
 */
function lists() {
  const sources = Services.prefs.getStringPref(SOURCES, "");
  const all = !sources ? lazy.LISTS : sources.split("|").map((source, i) => {
    const [url, lang] = source.split(" ");
    return { id: "source-" + i, url, lang, every: 24 * 60 * 60 * 1000 };
  });
  const { appLocaleAsBCP47, acceptLanguages } = Services.locale;
  const read = [appLocaleAsBCP47, ...acceptLanguages.split(",")]
    .map((tag) => tag.trim().split("-")[0]);
  return all.filter(({ lang }) => !lang || read.includes(lang));
}

/** true when a list that never came yet failed again. */
async function update(force) {
  await starting;
  const last = Services.prefs.getIntPref(BUILD, 0);
  const worker = openWorker();
  try {
    const { ids: fresh, marks, stale, build, errors, partial } = await worker
      .ask("download", { dir: dir(), lists: lists(), force: !!force, last });
    for (const e of errors) console.warn(TAG, "list kept as it was:", e);
    await loadEnds();
    const ended = (id) => ends[marks[id]] ?? 0;
    const marksOf = (some) => some.map((id) => marks[id]);
    const ids = fresh.filter((id) => ended(id) < 2);
    if (ids.length < fresh.length) {
      console.error(TAG, "a new list ended Hune twice: left out");
    }
    let number = Math.max(last, build);
    let counts;
    /**
     * The number of a build with these new lists, or 0 if it is refused.
     * `untried`: those of them that no trial has let through yet.
     */
    const attempt = async (some, untried = some) => {
      const made = await worker.ask("build", { build: ++number, ids: some });
      if (
        !made || !active() ||
        !(await passes(number, made.everywhere, marksOf(untried)))
      ) return 0;
      counts = made.counts;
      return number;
    };
    let kept = ids;
    // Hune ended with one of these: one by one at once, to know which.
    const oneByOne = ids.length > 1 && ids.some(ended);
    let good = !oneByOne && (ids.length || stale) ? await attempt(ids) : 0;
    if (!good && ids.length && active()) {
      // One bad list must not hold back the others.
      kept = [];
      if (stale) good = await attempt([]);
      for (const id of ids.length > 1 ? ids : []) {
        const more = await attempt([...kept, id], [id]);
        if (!more) continue;
        good = more;
        kept.push(id);
      }
    }
    if (!active()) return partial;
    if (good) {
      const used = await use(good, marksOf(kept));
      if (used === false && last) await use(last);
      if (!used) return partial;
      Services.prefs.setIntPref(BUILD, good);
      console.log(TAG, "lists", good, JSON.stringify(counts));
    }
    await worker.ask("keep", { build: good, ids: kept });
    return partial;
  } finally {
    worker.close();
    await clean(Services.prefs.getIntPref(BUILD, 0));
  }
}

/** Checks the lists now, then every few hours; sooner after a failure. */
function check(force) {
  if (!active() || touring && !force) return updating;
  updating ??= update(force).catch((e) => {
    console.error(TAG, "update", e);
  }).then((partial) => {
    updating = null;
    failed = !Services.prefs.getIntPref(BUILD, 0);
    lazy.clearTimeout(timer);
    timer = lazy.setTimeout(
      check,
      failed ? RETRY_MS : partial ? soon : CHECK_MS,
    );
    soon = partial ? Math.min(soon * 2, CHECK_MS) : RETRY_MS;
    changed();
  });
  return updating;
}

// ------------------------------------------------------- other ad blockers
/** Sees which ones are on, and whether one may run in private windows. */
async function look() {
  const found = await lazy.AddonManager.getAddonsByIDs(Object.keys(OTHERS));
  const on = found.filter((addon) => addon?.isActive);
  let other = on[0]?.id ?? "";
  let now = on.length ? "private" : "all";
  for (const { id } of on) {
    const { permissions } = await lazy.ExtensionPermissions.get(id);
    if (!permissions.includes("internal:privateBrowsingAllowed")) continue;
    other = id;
    now = "none";
    break;
  }
  const before = windows();
  Services.prefs.setStringPref(OTHER, other);
  if (now === before) return;
  Services.prefs.setStringPref(WINDOWS, now);
  const steps = ["all", "private", "none"];
  if (steps.indexOf(now) > steps.indexOf(before)) {
    lazy.setTimeout(follow, HANDOVER_MS);
    changed();
  } else await follow();
}

async function watchOthers() {
  // One look at a time: installing one is several events.
  let looking = look();
  const again = (addon) => {
    if (!(addon.id in OTHERS)) return;
    looking = looking.catch(() => {}).then(look);
    looking.catch((e) => console.error(TAG, "add-ons", e));
  };
  lazy.AddonManager.addAddonListener({
    onEnabled: again,
    onDisabled: again,
    onInstalled: again,
    onUninstalled: again,
  });
  await looking;
}

export const HuneBlocker = {
  /** Before the first window (category browser-before-ui-startup). */
  beforeUI() {
    // The tour opens once: the lists wait for its answer at that start only.
    touring = !Services.prefs.getBoolPref("hune.onboarding.done", false) &&
      !Services.prefs.getBoolPref("hune.onboarding.shown", false);
    starting = start({ launch: true }).catch((e) =>
      console.error(TAG, "start", e)
    );
  },

  /** Once the browser is idle (category browser-idle-startup). */
  startup() {
    idle = true;
    watchOthers().catch((e) => console.error(TAG, "add-ons", e))
      .finally(() => check());
    Services.prefs.addObserver(ENABLED, () => {
      touring = false;
      follow();
    });
    // A language's list comes and goes with it, after a check under way.
    const speak = () => Promise.resolve(updating).then(() => check());
    Services.obs.addObserver(speak, "intl:app-locales-changed");
    Services.prefs.addObserver("intl.accept_languages", speak);
  },

  /** The welcome tour's blocker step was seen, or the tour closed. */
  toured() {
    if (!touring) return;
    touring = false;
    if (idle) check();
  },

  /** Downloads and compiles the lists again, now. */
  update: () => check(true),

  /**
   * What this kind of window gets: "off", "aside" (another blocker does the
   * work, see `other`), "on", "loading" (no lists yet) or "failed".
   */
  state(isPrivate = false) {
    if (!enabled()) return "off";
    if (windows() === "none" || windows() === "private" && !isPrivate) {
      return "aside";
    }
    if (ready) return "on";
    return failed && !updating ? "failed" : "loading";
  },

  /** The ids of the other ad blockers Hune's steps aside for. */
  others: Object.keys(OTHERS),

  /** The one at work, and whether Hune's goes on in private windows. */
  other: () => ({
    name: OTHERS[Services.prefs.getStringPref(OTHER, "")] ?? "",
    privateToo: windows() === "none",
  }),
};
