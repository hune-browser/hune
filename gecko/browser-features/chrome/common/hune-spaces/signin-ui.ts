/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// UX page 14 in the browser window (the rules are in signin.ts):
//   - a form with a password sent from the tab in front: a note "this
//     site, this space" (the password manager tells the origin only; the
//     tab in front of the most recent window is the one that sent it, from
//     its page or from a frame in it: the note is for the page's site)
//   - the list under a sign-in field (the saved passwords' list), in a
//     space whose cookies do not hold the sign-in: a first row "Signed in
//     in Work · Open there", with "Don't offer for this site" under it,
//     both reached with the arrow keys before the list's own rows;
//     never in a sign-in window (no toolbar) nor in a private window
//   - history or site data cleared, a space deleted, the switch turned
//     off: the notes go with them
// signedInElsewhere() and openInSpace() also serve the site panel
// (hune-site).

import Workspaces from "../workspaces/index.ts";
import { workspacesDataStore } from "../workspaces/data/data.ts";
import { enabled } from "../workspaces/data/config.ts";
import { WORKSPACE_TAB_ATTRIBUTION_ID } from "../workspaces/utils/workspaces-static-names.ts";
import { tr } from "../hune-theme/locale.ts";
import { colorValue, LOOKS_PREF, parseLooks } from "./looks.ts";
import {
  addNote,
  dropSince,
  dropSite,
  keepSpaces,
  offerFor,
  parseIgnored,
  parseNotes,
  setIgnored,
  type SigninNote,
  spaceForContainer,
} from "./signin.ts";

/** On (default): Hune notes sign-ins and offers the space that has one. */
export const SIGNIN_OFFER_PREF = "hune.spaces.signinOffer";
export const SIGNIN_NOTES_PREF = "hune.spaces.signinNotes";
export const SIGNIN_IGNORED_PREF = "hune.spaces.signinIgnored";
export const OFFER_ROW_ID = "hune-signin-offer";
export const SIGNIN_TOAST_ID = "hune-signin-toast";

const XHTML = "http://www.w3.org/1999/xhtml";

type Tab = XULElement & {
  userContextId?: number;
  linkedBrowser: XULElement & {
    currentURI: nsIURI;
    contentPrincipal?: { originNoSuffix?: string };
    browsingContext?: {
      getAllBrowsingContextsInSubtree(): FrameContext[];
    } | null;
  };
};

interface SigninWindow {
  gBrowser: {
    selectedTab: Tab;
    addTab(url: string, opts: object): Tab;
  };
  toolbar: { visible: boolean };
  A11yUtils?: { announce(what: { raw: string }): void };
}

/** The saved passwords' list (toolkit's autocomplete-popup.js). */
type ListPopup = XULElement & {
  hidePopup(): void;
  selectedIndex: number;
  matchCount: number;
};

interface FrameContext {
  currentWindowGlobal?: {
    documentPrincipal?: { originNoSuffix?: string };
  } | null;
}

function isOn(): boolean {
  return Services.prefs.getBoolPref(SIGNIN_OFFER_PREF, true);
}

export function readNotes(): SigninNote[] {
  return parseNotes(Services.prefs.getStringPref(SIGNIN_NOTES_PREF, "[]"));
}

function writeNotes(notes: SigninNote[]): void {
  const text = JSON.stringify(notes);
  if (text !== Services.prefs.getStringPref(SIGNIN_NOTES_PREF, "[]")) {
    Services.prefs.setStringPref(SIGNIN_NOTES_PREF, text);
  }
}

function readIgnored(): string[] {
  return parseIgnored(
    Services.prefs.getStringPref(SIGNIN_IGNORED_PREF, "[]"),
  );
}

/** A space's cookie jar, null for a space that does not exist. */
export function containerOf(id: string): number | null {
  const data = workspacesDataStore.data as unknown as Map<
    string,
    { userContextId?: number }
  >;
  const ws = data.get(id);
  return ws ? ws.userContextId ?? 0 : null;
}

function spaceName(id: string): string {
  const data = workspacesDataStore.data as unknown as Map<
    string,
    { name: string }
  >;
  return data.get(id)?.name ?? "";
}

/** The site of an http(s) address: its base domain, or its host. */
export function siteOf(uri: nsIURI | null | undefined): string {
  if (!uri || !/^https?$/.test(uri.scheme)) return "";
  try {
    return Services.eTLD.getBaseDomainFromHost(uri.host);
  } catch {
    return uri.host;
  }
}

/** Whether the tab shows a document of this origin: its page or a frame. */
function showsOrigin(tab: Tab, origin: string): boolean {
  const all = tab.linkedBrowser.browsingContext
    ?.getAllBrowsingContextsInSubtree() ?? [];
  return all.some((c) =>
    c.currentWindowGlobal?.documentPrincipal?.originNoSuffix === origin
  );
}

function hasCookies(site: string, container: number): boolean {
  try {
    return Services.cookies.getCookiesFromHost(site, {
      userContextId: container,
    }).length > 0;
  } catch {
    return false;
  }
}

function isPrivate(win: Window): boolean {
  try {
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
    ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };
    return PrivateBrowsingUtils.isWindowPrivate(win);
  } catch {
    return true;
  }
}

/**
 * The space where the site of this tab is signed in while the tab's own
 * cookies are not, or null.
 */
export function signedInElsewhere(
  win: Window,
  tab: Tab,
): { space: string; name: string; color: string } | null {
  if (!isOn() || !enabled() || isPrivate(win)) return null;
  const site = siteOf(tab.linkedBrowser.currentURI);
  if (!site) return null;
  const space = offerFor({
    site,
    here: tab.userContextId ?? 0,
    notes: readNotes(),
    containerOf,
    hasCookies: (c) => hasCookies(site, c),
    ignored: readIgnored(),
  });
  if (!space) return null;
  const look =
    parseLooks(Services.prefs.getStringPref(LOOKS_PREF, "{}"))[space];
  return {
    space,
    name: spaceName(space),
    color: look ? colorValue(look.color) : "currentColor",
  };
}

/**
 * Opens `url` in a new tab of the space, inside its cookie jar, and goes
 * there; the tab the user came from stays.
 */
export function openInSpace(win: Window, space: string, url: string): void {
  const service = Workspaces.getCtx(win);
  const uc = containerOf(space);
  if (!service || uc === null) return;
  const gb = (win as unknown as SigninWindow).gBrowser;
  const tab = service.withExplicitTabUserContext(uc, () =>
    gb.addTab(url, {
      userContextId: uc,
      inBackground: true,
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    }));
  service.tabManagerCtx.setWorkspaceIdToAttribute(
    tab,
    space as Parameters<typeof service.changeWorkspace>[0],
  );
  service.changeWorkspace(
    space as Parameters<typeof service.changeWorkspace>[0],
  );
  gb.selectedTab = tab;
}

function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** "Not offered for this site anymore · Undo", at the bottom of the page. */
function ignoredToast(doc: Document, site: string): void {
  const win = doc.defaultView as Window;
  doc.getElementById(SIGNIN_TOAST_ID)?.remove();
  const el = h(doc, "div");
  el.id = SIGNIN_TOAST_ID;
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const undo = h(doc, "button", "hune-undo-button", tr("Undo"));
  undo.type = "button";
  undo.addEventListener("click", () => {
    Services.prefs.setStringPref(
      SIGNIN_IGNORED_PREF,
      JSON.stringify(setIgnored(readIgnored(), site, false)),
    );
    el.remove();
  });
  el.append(
    h(doc, "span", "hune-undo-text", tr("No longer offered for this site")),
    undo,
  );
  (doc.getElementById("browser") ?? doc.documentElement).append(el);
  const close = () => {
    if (el.matches(":hover, :focus-within")) {
      win.setTimeout(close, 4000);
      return;
    }
    el.classList.add("closing");
    win.setTimeout(() => el.remove(), 180);
  };
  win.setTimeout(close, 4000);
}

/** The notes, kept in step with the spaces and the user's clears. */
export function pruneNotes(): void {
  const order = workspacesDataStore.order as readonly string[];
  if (!order.length) return; // not loaded yet
  const notes = readNotes();
  const kept = keepSpaces(notes, order);
  if (kept.length !== notes.length) writeNotes(kept);
}

/**
 * Starts the notes and the offer in this (non-private) window; returns the
 * function that stops them.
 */
export function watchSignins(win: Window): () => void {
  const doc = win.document;
  const sw = win as unknown as SigninWindow;

  // A sign-in form was sent. The password manager names the origin only:
  // it is the tab in front of the most recent browser window when that
  // tab shows the origin, in its page or in a frame; otherwise nothing is
  // noted.
  const onSubmit = {
    observe(_s: unknown, _t: string, origin: string) {
      try {
        if (!isOn() || !enabled()) return;
        if (Services.wm.getMostRecentBrowserWindow() !== win) return;
        if (isPrivate(win)) return;
        const tab = sw.gBrowser.selectedTab;
        const uri = tab.linkedBrowser.currentURI;
        if (!origin || !showsOrigin(tab, origin)) return;
        const site = siteOf(uri);
        const uc = tab.userContextId ?? 0;
        const space = spaceForContainer(
          uc,
          tab.getAttribute(WORKSPACE_TAB_ATTRIBUTION_ID),
          workspacesDataStore.order as readonly string[],
          containerOf,
        );
        if (!site || !space) return;
        writeNotes(addNote(readNotes(), site, space, Date.now()));
      } catch (e) {
        console.error("[HuneSpaces] sign-in note", e);
      }
    },
  };
  Services.obs.addObserver(onSubmit, "passwordmgr-form-submission-detected");

  // What the user clears goes with the notes: all history, history since a
  // time (in microseconds), one site's history, site data and cookies.
  const onClear = {
    observe(_s: unknown, topic: string, data: string | null) {
      try {
        const notes = readNotes();
        if (!notes.length) return;
        if (topic === "browser:purge-session-history") {
          const from = Number(data);
          writeNotes(data && from > 0 ? dropSince(notes, from / 1000) : []);
          return;
        }
        if (!data) {
          writeNotes([]);
          return;
        }
        let site = data;
        try {
          site = Services.eTLD.getBaseDomainFromHost(data);
        } catch { /* an address without a base domain: the host itself */ }
        writeNotes(dropSite(notes, site));
      } catch (e) {
        console.error("[HuneSpaces] clear sign-in notes", e);
      }
    },
  };
  const CLEAR_TOPICS = [
    "browser:purge-session-history",
    "browser:purge-session-history-for-domain",
    "extension:purge-localStorage",
  ];
  for (const t of CLEAR_TOPICS) Services.obs.addObserver(onClear, t);

  const onPref = {
    observe() {
      if (!isOn()) writeNotes([]);
    },
  };
  Services.prefs.addObserver(SIGNIN_OFFER_PREF, onPref);

  // The list under a sign-in field.
  const popup = doc.getElementById("PopupAutoComplete") as
    | ListPopup
    | null;
  const removeRow = () => doc.getElementById(OFFER_ROW_ID)?.remove();

  // The arrow keys go to the page, which moves the selection in the list's
  // own rows. While the offer shows, its two lines come before them: these
  // keys are taken here, before the page gets them, and the page gets all
  // the others.
  const lines = () => [
    ...doc.querySelectorAll<HTMLButtonElement>(`#${OFFER_ROW_ID} button`),
  ];
  const selectLine = (line: HTMLButtonElement | null) => {
    for (const b of lines()) b.toggleAttribute("selected", b === line);
    if (!line) return;
    if (popup) popup.selectedIndex = -1;
    sw.A11yUtils?.announce({
      raw: [...line.children].map((c) => c.textContent).join(" ").trim() ||
        (line.textContent ?? ""),
    });
  };
  const onKey = (e: KeyboardEvent) => {
    const all = lines();
    if (!popup || !all.length || e.isComposing) return;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
    const at = all.findIndex((b) => b.hasAttribute("selected"));
    const row = popup.selectedIndex;
    if (!plain) {
      selectLine(null);
      return;
    } else if (e.key === "ArrowDown" && at < 0 && row < 0) {
      selectLine(all[0]);
    } else if (e.key === "ArrowDown" && at >= 0) {
      selectLine(all[at + 1] ?? null);
      if (at + 1 === all.length && popup.matchCount) popup.selectedIndex = 0;
    } else if (e.key === "ArrowUp" && at < 0 && row === 0) {
      selectLine(all[all.length - 1]);
    } else if (e.key === "ArrowUp" && at >= 0) {
      selectLine(all[at - 1] ?? null);
    } else if (e.key === "Enter" && at >= 0) {
      if (!e.repeat) all[at].click();
    } else {
      selectLine(null);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };
  // The pointer moved to a row of the list: one selection at a time.
  const onSelect = () => {
    if (popup && popup.selectedIndex >= 0) selectLine(null);
  };
  const onShown = (e: Event) => {
    if (!popup || e.target !== popup) return;
    removeRow();
    try {
      const styles = popup.getAttribute("resultstyles") ?? "";
      if (!/login|generatedPassword/i.test(styles)) return;
      if (!sw.toolbar.visible) return; // a sign-in window
      const tab = sw.gBrowser.selectedTab;
      const found = signedInElsewhere(win, tab);
      if (!found) return;
      const site = siteOf(tab.linkedBrowser.currentURI);
      const url = tab.linkedBrowser.currentURI.spec;
      const row = h(doc, "div");
      row.id = OFFER_ROW_ID;
      const go = h(doc, "button", "hune-signin-go");
      go.type = "button";
      const dot = h(doc, "span", "hune-signin-dot");
      dot.style.setProperty("--dot", found.color);
      go.append(
        dot,
        h(
          doc,
          "span",
          "hune-signin-where",
          tr("Signed in from {space}").replace("{space}", found.name),
        ),
        h(doc, "span", "hune-signin-open", tr("Open there")),
      );
      go.addEventListener("click", () => {
        popup.hidePopup();
        openInSpace(win, found.space, url);
      });
      const never = h(
        doc,
        "button",
        "hune-signin-never",
        tr("Don't offer for this site"),
      );
      never.type = "button";
      never.addEventListener("click", () => {
        popup.hidePopup();
        Services.prefs.setStringPref(
          SIGNIN_IGNORED_PREF,
          JSON.stringify(setIgnored(readIgnored(), site, true)),
        );
        ignoredToast(doc, site);
      });
      row.append(go, never);
      popup.prepend(row);
    } catch (err) {
      console.error("[HuneSpaces] sign-in offer", err);
    }
  };
  const onHidden = (e: Event) => {
    if (e.target === popup) removeRow();
  };
  popup?.addEventListener("popupshown", onShown);
  popup?.addEventListener("popuphidden", onHidden);
  popup?.addEventListener("select", onSelect);
  win.addEventListener("keydown", onKey, true);

  return () => {
    Services.obs.removeObserver(
      onSubmit,
      "passwordmgr-form-submission-detected",
    );
    for (const t of CLEAR_TOPICS) Services.obs.removeObserver(onClear, t);
    Services.prefs.removeObserver(SIGNIN_OFFER_PREF, onPref);
    popup?.removeEventListener("popupshown", onShown);
    popup?.removeEventListener("popuphidden", onHidden);
    popup?.removeEventListener("select", onSelect);
    win.removeEventListener("keydown", onKey, true);
    removeRow();
    doc.getElementById(SIGNIN_TOAST_ID)?.remove();
  };
}
