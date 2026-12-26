// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; checked by hune/qa-blocker.ts, its rules by hune/blocker_test.ts
//
// Hides what the blocked ads leave on a page (#407): the frames and pictures
// Gecko's classifier stopped, and the boxes the filter lists name. The rules
// are read from memory shared by all processes, a small part per page
// (HuneBlockerCore.mjs); no message is sent, nothing leaves the page. A site
// turned off from the shield is left alone. An inline script the lists name as
// a wall against ad blockers is emptied before it runs, or stops at the name
// it needs, on that site only.

import { Hider, sheetOf } from "resource://hune-modules/HuneBlockerCore.mjs";

/** YouTube's part is read on YouTube only: another page pays nothing for it. */
const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  takeVideoAds: "resource://hune-actors/HuneVideoAds.sys.mjs",
});
const YOUTUBE = /(^|\.)youtube(-nocookie)?\.com$/;

/** New elements are looked at together, at most this often. */
const EVERY_MS = 100;

const sheets = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
  Ci.nsIStyleSheetService,
);
let hider = null;
let hiderBuild = "";
/** The sheet of the rules every page needs, parsed once per process. */
let always = null;

const shared = (name) => Services.cpmm.sharedData.get("hune-blocker/" + name);

const sheetURI = (selectors) =>
  Services.io.newURI(
    "data:text/css;charset=utf-8," + encodeURIComponent(sheetOf(selectors)),
  );

/** This process's rules, or null while Hune has none. */
function rules() {
  const build = shared("build") ?? "";
  if (build !== hiderBuild) {
    hiderBuild = build;
    hider = build ? new Hider(shared) : null;
    always = null;
  }
  return hider;
}

/** "com" or "co.uk"; "" for an address without one (localhost, an IP). */
function suffixOf(host) {
  try {
    return Services.eTLD.getPublicSuffixFromHost(host);
  } catch {
    return "";
  }
}

const hide = (element) =>
  element?.style?.setProperty("display", "none", "important");

export class HuneBlockerChild extends JSWindowActorChild {
  handleEvent(event) {
    if (event.type === "DOMDocElementInserted") this.start();
    else if (event.type === "DOMContentLoaded") this.look();
    else this.schedule(); // load, error: a blocked frame or picture
  }

  receiveMessage({ name, data }) {
    if (name === "hide" && this.watcher) hide(data?.embedderElement);
  }

  start() {
    const doc = this.document;
    const rulesNow = rules();
    if (
      !rulesNow || this.watcher || !doc?.documentElement ||
      // Another blocker has the ordinary windows.
      shared("windows") === "private" &&
        !this.browsingContext.usePrivateBrowsing ||
      doc.contentType === "image/svg+xml" ||
      doc.cookieJarSettings.isOnContentBlockingAllowList
    ) return;
    const host = doc.location?.hostname;
    if (!host) return;
    this.seen = new Set();
    this.site = rulesNow.forHost(host, suffixOf(host));
    if (YOUTUBE.test(host)) {
      lazy.takeVideoAds(this.contentWindow, host, shared("video"));
    }
    for (const [name, test] of this.site.stops?.names ?? []) {
      this.guard(name, test);
    }
    this.add(this.site.selectors);
    if (this.site.generic) {
      const all = rulesNow.always();
      if (all.some((s) => this.site.except.has(s))) {
        this.add(all.filter((s) => !this.site.except.has(s)));
      } else {
        always ??= sheets.preloadSheet(sheetURI(all), sheets.AGENT_SHEET);
        this.contentWindow.windowUtils.addSheet(always, sheets.AGENT_SHEET);
      }
    }
    this.fresh = [doc.documentElement];
    this.watcher = new this.contentWindow.MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") this.fresh.push(record.target);
        for (const node of record.addedNodes) {
          // The parser lets this run between a script's text and its start.
          if (this.site.stops) this.stop(node);
          if (node.nodeType === 1) this.fresh.push(node);
        }
      }
      this.schedule();
    });
    this.watcher.observe(doc, {
      childList: true,
      subtree: true,
      attributes: this.site.generic,
      ...(this.site.generic ? { attributeFilter: ["class", "id"] } : {}),
    });
  }

  add(selectors) {
    if (!selectors.length) return;
    this.contentWindow.windowUtils.loadSheet(
      sheetURI(selectors),
      this.contentWindow.windowUtils.AGENT_SHEET,
    );
  }

  /** Empties an inline script the lists name, or its text just added. */
  stop(node) {
    const script = node.nodeType === 3 ? node.parentNode : node;
    if (script?.localName !== "script" || script.src) return;
    const text = script.textContent;
    if (text && this.site.stops.empties(text)) script.textContent = "";
  }

  /** An inline script that touches window[name] and passes the test ends. */
  guard(name, test) {
    const win = this.contentWindow;
    const doc = this.document;
    const page = Cu.waiveXrays(win);
    // Never one of the browser's own names, nor one already guarded.
    if (name in page) return;
    let value;
    const check = () => {
      const script = doc.currentScript;
      if (script && !script.src && test(script.textContent)) {
        throw new win.ReferenceError(name + " is not defined");
      }
    };
    Object.defineProperty(page, name, {
      configurable: true,
      enumerable: true,
      get: Cu.exportFunction(() => {
        check();
        return value;
      }, win),
      set: Cu.exportFunction((v) => {
        check();
        value = v;
      }, win),
    });
  }

  schedule() {
    if (!this.watcher || this.timer) return;
    this.timer = this.contentWindow.setTimeout(() => this.look(), EVERY_MS);
  }

  look() {
    if (!this.watcher) return;
    this.contentWindow.clearTimeout(this.timer);
    this.timer = 0;
    this.collapse();
    const fresh = this.fresh;
    this.fresh = [];
    if (!this.site.generic) return;
    const found = new Set();
    const see = (token) => {
      if (this.seen.has(token)) return;
      this.seen.add(token);
      for (const s of hider?.forToken(token) ?? []) {
        if (!this.site.except.has(s)) found.add(s);
      }
    };
    const read = (element) => {
      if (element.id) see("#" + element.id);
      for (const name of element.classList) see("." + name);
    };
    for (const root of fresh) {
      if (!root.isConnected) continue;
      read(root);
      if (root.firstElementChild) {
        for (const e of root.querySelectorAll("[id],[class]")) read(e);
      }
    }
    this.add([...found]);
  }

  /** Pictures the classifier stopped take no room (frames: "hide"). */
  collapse() {
    const doc = this.document;
    const count = doc.blockedNodeByClassifierCount;
    if (!count || count === this.collapsed) return;
    this.collapsed = count;
    for (const node of doc.blockedNodesByClassifier) {
      if (/^(img|object|embed)$/.test(node.localName)) hide(node);
    }
  }

  didDestroy() {
    this.watcher?.disconnect();
    this.watcher = null;
  }
}
