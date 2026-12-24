// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-tab-trim.ts
//
// A tab left for five minutes gives back, once, the memory it can do without,
// and stays loaded (docs/light.md, "Tabs left awake"). One process at a time,
// only while the user's hands are off the keyboard and the mouse. Sleeping
// (tab-auto-unload) comes later and is another thing: it unloads the page.
//
// Which processes: HuneTabTrimCore.mjs. The page's side, which knows about
// forms and uploads and does the work: hune-actors/HuneTabTrimChild.sys.mjs.

import { clearTimeout, setTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { processesToTrim } from "resource://hune-modules/HuneTabTrimCore.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  webrtcUI: "resource:///modules/webrtcUI.sys.mjs",
});

const ACTOR = "HuneTabTrim";
/** Seconds without use before a tab gives memory back; 0 turns it off. */
const AFTER_PREF = "hune.memory.tabTrimAfterSec";
/** Sent after each process, with { pid, ms } as data. */
const DONE_TOPIC = "hune-tab-trim";

const CHECK_MS = 30_000;
/** Work is waiting for the user's hands to stop. */
const RETRY_MS = 5_000;
const QUIET_MS = 3_000;
const BETWEEN_MS = 2_000;
/** A page with a form being filled or an upload is asked again after this. */
const BUSY_MS = 5 * 60_000;
const ANSWER_MS = 5_000;
const TRIM_MS = 30_000;

/** Processes of web pages (each site has its own). */
const WEB = ["web", "webIsolated", "webCOOP+COEP"];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function quiet() {
  return Cc["@mozilla.org/widget/useridleservice;1"]
    .getService(Ci.nsIUserIdleService).idleTime >= QUIET_MS;
}

const frames = (browser) =>
  (browser.browsingContext?.getAllBrowsingContextsInSubtree() ?? [])
    .map((bc) => bc.currentWindowGlobal)
    .filter((wg) =>
      wg?.domProcess && WEB.includes(wg.remoteType?.split("=")[0])
    );

const processIds = (browser) =>
  new Set(frames(browser).map((wg) => wg.domProcess.childID));

/** Every <browser> of a document, those inside its chrome pages too. */
function* browsersIn(doc) {
  for (const browser of doc.querySelectorAll("browser")) {
    yield browser;
    if (!browser.isRemoteBrowser && browser.contentDocument) {
      yield* browsersIn(browser.contentDocument);
    }
  }
}

export const HuneTabTrim = {
  timer: null,
  /** childID of a process → last use of its tabs when it gave memory back. */
  done: new Map(),
  /** childID → when a busy page is asked again. */
  askAgain: new Map(),
  /** Tab → when a check last saw it on screen (a split pane is not selected). */
  seen: new WeakMap(),

  startup() {
    ChromeUtils.registerWindowActor(ACTOR, {
      parent: {
        esModuleURI: "resource://hune-actors/HuneTabTrimParent.sys.mjs",
      },
      child: {
        esModuleURI: "resource://hune-actors/HuneTabTrimChild.sys.mjs",
        events: { input: { capture: true, passive: true } },
      },
      allFrames: true,
      remoteTypes: WEB,
      safeForUntrustedWebProcess: true,
    });
    this.schedule(CHECK_MS);
  },

  schedule(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      let waiting = false;
      try {
        waiting = await this.check();
      } catch (e) {
        console.error("[HuneTabTrim]", e);
      }
      if (!Services.startup.shuttingDown) {
        this.schedule(waiting ? RETRY_MS : CHECK_MS);
      }
    }, ms);
  },

  /** The tabs of every window as the core reads them, and the other pages. */
  read(now) {
    const tabs = [];
    const others = new Set();
    for (const win of Services.wm.getEnumerator(null)) {
      const own = new Set();
      for (const tab of win.gBrowser?.tabs ?? []) {
        const browser = tab.linkedBrowser;
        if (!browser?.isConnected) continue;
        own.add(browser);
        const processes = processIds(browser);
        if (!processes.size) continue;
        const visible = tab.selected || browser.docShellIsActive ||
          !!tab.splitview?.tabs.some((t) => t.selected);
        if (visible) this.seen.set(tab, now);
        tabs.push({
          browser,
          processes,
          visible,
          // Pinned, "Never sleep", or a site on the never-sleep list.
          awake: !!tab.undiscardable || tab.pinned,
          loading: tab.hasAttribute("busy"),
          sound: tab.soundPlaying ||
            !!browser.browsingContext.mediaController?.isPlaying,
          pictureInPicture: tab.pictureinpicture,
          call: lazy.webrtcUI.browserHasStreams(browser) ||
            !!browser.browsingContext.currentWindowGlobal
              ?.hasActivePeerConnections(),
          lastUsed: Math.max(tab.lastAccessed, this.seen.get(tab) ?? 0),
        });
      }
      for (const browser of browsersIn(win.document)) {
        if (own.has(browser)) continue;
        for (const id of processIds(browser)) others.add(id);
      }
    }
    return { tabs, others };
  },

  next(afterMs) {
    const now = Date.now();
    const { tabs, others } = this.read(now);
    return processesToTrim(tabs, others, this.done, now, afterMs)
      .find((p) => !(this.askAgain.get(p.id) > now));
  },

  /** True when a frame of the tab holds typed text or sends a file. */
  async busy(browser) {
    const answers = frames(browser).map((wg) =>
      Promise.race([
        wg.getActor(ACTOR).sendQuery("Busy"),
        wait(ANSWER_MS).then(() => true),
      ])
    );
    return (await Promise.all(answers)).includes(true);
  },

  /** One pass. True when work is left for when the user's hands stop. */
  async check() {
    const afterMs = Services.prefs.getIntPref(AFTER_PREF, 0) * 1000;
    if (afterMs <= 0) return false;
    const alive = new Set(
      ChromeUtils.getAllDOMProcesses().map((p) => p.childID),
    );
    for (const map of [this.done, this.askAgain]) {
      for (const id of map.keys()) if (!alive.has(id)) map.delete(id);
    }
    let p;
    while ((p = this.next(afterMs))) {
      if (!quiet()) return true;
      const downloads = await lazy.Downloads.getSummary(lazy.Downloads.ALL);
      if (!downloads.allHaveStopped) return false;
      let busy;
      try {
        busy = (await Promise.all(p.tabs.map((t) => this.busy(t.browser))))
          .includes(true);
      } catch {
        busy = true; // a frame closed or went elsewhere while it was asked
      }
      if (busy) {
        this.askAgain.set(p.id, Date.now() + BUSY_MS);
        continue;
      }
      // The answers took a moment: the tab may be on screen by now.
      const still = this.next(afterMs);
      if (still?.id !== p.id || !quiet()) return true;
      this.done.set(p.id, p.lastUsed);
      await this.trim(still);
      await wait(BETWEEN_MS);
      if (Services.startup.shuttingDown) return false;
    }
    return false;
  },

  async trim(p) {
    const wg = p.tabs.flatMap((t) => frames(t.browser))
      .find((g) => g.domProcess.childID === p.id);
    const pid = wg.osPid;
    try {
      const ms = await Promise.race([
        wg.getActor(ACTOR).sendQuery("Trim"),
        wait(TRIM_MS), // a page that hangs never answers
      ]);
      Services.obs.notifyObservers(
        null,
        DONE_TOPIC,
        JSON.stringify({ pid, ms }),
      );
    } catch {
      // The page closed or went elsewhere meanwhile: nothing to report.
    }
  },
};
