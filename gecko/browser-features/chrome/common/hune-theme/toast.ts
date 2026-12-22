/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The one place Hune confirms something in the browser window (UX page 09):
// a message, at most one button, at the bottom of the page card, centred.
// Never a pile: a new message replaces the old one. It stays 3 s, 5 s when
// it has a button, and waits while the pointer or the focus is on it. It is
// announced politely. Copy, closing tabs, a finished download and the zoom
// level all say their word here (hune-copy, hune-tabs/undo.ts,
// hune-downloads, hune-zoom).

export const TOAST_ID = "hune-toast";
/** How long a message stays, in ms; with a button it needs longer. */
export const TOAST_MS = 3000;
export const TOAST_ACTION_MS = 5000;
/** The zoom message is a glance, not a choice. */
export const TOAST_BRIEF_MS = 2000;
/** The gap between the card's bottom edge and the message, in px. */
export const TOAST_GAP = 24;

export interface ToastOptions {
  message: string;
  /** The one button, if the message offers a choice. */
  action?: { label: string; run: () => void };
  /** Overrides the default time on screen. */
  ms?: number;
  /** Called when the message goes away, whether or not the button was used. */
  onGone?: () => void;
}

/** How long a message stays on screen. */
export function toastDuration(o: Pick<ToastOptions, "action" | "ms">): number {
  return o.ms ?? (o.action ? TOAST_ACTION_MS : TOAST_MS);
}

/**
 * Where the message sits: its horizontal centre and the distance from the
 * window's bottom, from the page card's box and the window's height. With
 * no card box (not laid out yet) it falls back on the window's middle.
 */
export function toastPlacement(
  card: { left: number; width: number; bottom: number } | null,
  window: { width: number; height: number },
): { centre: number; fromBottom: number } {
  if (!card || card.width <= 0) {
    return { centre: window.width / 2, fromBottom: TOAST_GAP };
  }
  return {
    centre: card.left + card.width / 2,
    fromBottom: Math.max(window.height - card.bottom, 0) + TOAST_GAP,
  };
}

const XHTML = "http://www.w3.org/1999/xhtml";
const state = new WeakMap<Document, { hide: () => void }>();

/** Shows a message, replacing the one on screen. */
export function showToast(doc: Document, o: ToastOptions): void {
  const win = doc.defaultView;
  if (!win) return;
  hideToast(doc);

  const el = doc.createElementNS(XHTML, "div") as HTMLElement;
  el.id = TOAST_ID;
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const text = doc.createElementNS(XHTML, "span");
  text.className = "hune-toast-text";
  text.textContent = o.message;
  el.append(text);

  let gone = false;
  let timer = 0;
  const finish = () => {
    if (gone) return;
    gone = true;
    doc.removeEventListener("keydown", onKey);
    win.clearTimeout(timer);
    state.delete(doc);
    el.classList.add("closing");
    win.setTimeout(() => el.remove(), 180);
    o.onGone?.();
  };

  if (o.action) {
    const act = o.action;
    const button = doc.createElementNS(XHTML, "button") as HTMLButtonElement;
    button.type = "button";
    button.className = "hune-toast-button";
    button.textContent = act.label;
    button.addEventListener("click", () => {
      finish();
      act.run();
    });
    el.append(button);
  }
  // Escape closes it from anywhere in the window (the toast itself is not
  // focused unless the user tabs to its button).
  function onKey(e: Event) {
    if ((e as KeyboardEvent).key === "Escape") finish();
  }
  doc.addEventListener("keydown", onKey);

  const arm = () => {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      // Kept while the user is on it.
      if (el.matches(":hover, :focus-within")) arm();
      else finish();
    }, toastDuration(o));
  };

  const host = doc.getElementById("browser") ?? doc.documentElement;
  host?.append(el);
  const card = doc.getElementById("tabbrowser-tabbox")?.getBoundingClientRect();
  const at = toastPlacement(card ?? null, {
    width: win.innerWidth,
    height: win.innerHeight,
  });
  el.style.setProperty("--hune-toast-x", `${at.centre}px`);
  el.style.setProperty("--hune-toast-y", `${at.fromBottom}px`);
  state.set(doc, { hide: finish });
  arm();
}

/** Takes the message away now (a window closing, a message no longer true). */
export function hideToast(doc: Document): void {
  state.get(doc)?.hide();
  doc.getElementById(TOAST_ID)?.remove();
}
