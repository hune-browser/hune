/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// "Closed - Undo" (RC6, Thomas's request; off by default, pref
// hune.tabs.undoClose, Settings > Tabs and spaces): a tab or a folder that
// closes leaves a small toast at the bottom right of the page for a few
// seconds; its button brings it back. A tab comes back from the session's
// closed tabs (its history, scroll and form state); a folder with its name,
// colour, icon, place and every tab (index.ts gives the way back). The
// toast waits while the pointer or the focus is on it, is announced
// politely, and goes on its own. One toast for both: a later close
// replaces it, closes in a row add up.

import { tr, trCount } from "../hune-theme/locale.ts";

export const UNDO_PREF = "hune.tabs.undoClose";
export const TOAST_ID = "hune-undo-toast";
/** How long the toast stays, in ms. */
export const TOAST_MS = 3000;

/** What the toast says: one tab, several tabs, or a folder by name. */
export function undoLabel(
  closed: { tabs: number; folder?: string | null },
  lang?: string,
): string {
  if (closed.folder) {
    return tr("Folder {name} closed", lang).replace("{name}", closed.folder);
  }
  return closed.tabs > 1
    ? trCount(closed.tabs, "{n} tab closed", "{n} tabs closed", lang)
    : tr("Tab closed", lang);
}

/**
 * The page a saved tab state (SessionStore.getTabState) is on: its address,
 * its title and its icon, from the active history entry. Null when the
 * state is missing or has no entry.
 */
export function savedPage(
  state: string | null,
): { url: string; title: string; image: string | null } | null {
  if (!state) return null;
  try {
    const s = JSON.parse(state) as {
      entries?: Array<{ url?: string; title?: string }>;
      index?: number;
      image?: string | null;
    };
    const entries = s.entries ?? [];
    const i = Math.min(
      Math.max((s.index ?? entries.length) - 1, 0),
      entries.length - 1,
    );
    const entry = entries[i];
    if (!entry?.url) return null;
    return {
      url: entry.url,
      title: entry.title || entry.url,
      image: s.image || null,
    };
  } catch {
    return null;
  }
}

export interface UndoToast {
  /**
   * A folder is closing: `restore` brings it back; its tabs add no toast
   * until the function returned is called (the folder is gone).
   */
  folderClosed(name: string, restore: () => void): () => void;
  stop(): void;
}

interface SessionStoreLike {
  getClosedTabCountForWindow(w: Window): number;
  undoCloseTab(w: Window, index: number): unknown;
}

export function undoCloseToast(doc: Document): UndoToast {
  const win = doc.defaultView as Window & {
    gBrowser?: { tabContainer: EventTarget };
    SessionStore?: SessionStoreLike;
    closing?: boolean;
  };
  const strip = win.gBrowser?.tabContainer;
  const on = () => Services.prefs.getBoolPref(UNDO_PREF, false);

  let toast: HTMLElement | null = null;
  let timer = 0;
  /** What the open toast would bring back. */
  let pending:
    | { tabs: number; folder: string | null; restore: () => void }
    | null = null;
  /** Set while a folder closes: its tabs' own closes are part of it. */
  let folderBusy = false;

  const hide = () => {
    win.clearTimeout(timer);
    timer = 0;
    pending = null;
    if (!toast) return;
    const el = toast;
    toast = null;
    el.classList.add("closing");
    win.setTimeout(() => el.remove(), 180);
  };

  const arm = () => {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      // Kept while the user is on it.
      if (toast?.matches(":hover, :focus-within")) arm();
      else hide();
    }, TOAST_MS);
  };

  const show = () => {
    if (!pending) return;
    if (!toast) {
      const el = doc.createElementNS(
        "http://www.w3.org/1999/xhtml",
        "div",
      ) as HTMLElement;
      el.id = TOAST_ID;
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      const text = doc.createElementNS(
        "http://www.w3.org/1999/xhtml",
        "span",
      ) as HTMLElement;
      text.className = "hune-undo-text";
      const button = doc.createElementNS(
        "http://www.w3.org/1999/xhtml",
        "button",
      ) as HTMLButtonElement;
      button.type = "button";
      button.className = "hune-undo-button";
      button.addEventListener("click", () => {
        const what = pending;
        hide();
        what?.restore();
      });
      el.addEventListener("keydown", (e) => {
        if ((e as KeyboardEvent).key === "Escape") hide();
      });
      el.append(text, button);
      (doc.getElementById("browser") ?? doc.documentElement)?.append(el);
      toast = el;
    }
    toast.querySelector(".hune-undo-text")!.textContent = undoLabel(pending);
    toast.querySelector(".hune-undo-button")!.textContent = tr("Undo");
    arm();
  };

  const store = () => win.SessionStore;
  const closedCount = () => {
    try {
      return store()?.getClosedTabCountForWindow(win) ?? 0;
    } catch {
      return 0;
    }
  };

  const onClose = () => {
    if (!on() || win.closing || folderBusy) return;
    const before = closedCount();
    // The session files the tab after the event; one it does not keep
    // (an empty new tab) has nothing to bring back.
    win.setTimeout(() => {
      if (closedCount() <= before) return;
      const tabs = pending && !pending.folder ? pending.tabs + 1 : 1;
      pending = {
        tabs,
        folder: null,
        restore: () => {
          for (let i = 0; i < tabs; i++) {
            try {
              store()?.undoCloseTab(win, 0);
            } catch (err) {
              console.error("[HuneTabs] undo close", err);
            }
          }
        },
      };
      show();
    }, 60);
  };
  strip?.addEventListener("TabClose", onClose);

  return {
    folderClosed(name, restore) {
      if (!on()) return () => {};
      folderBusy = true;
      const done = () => {
        win.setTimeout(() => (folderBusy = false), 100);
      };
      win.setTimeout(done, 3000);
      pending = { tabs: 0, folder: name || tr("New folder"), restore };
      show();
      return done;
    },
    stop() {
      strip?.removeEventListener("TabClose", onClose);
      hide();
      doc.getElementById(TOAST_ID)?.remove();
    },
  };
}
