/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Copy the page's address: the "Link" tile of the site tools panel
// (hune-tools, #108) asks for it with a COPY_EVENT on the window. When the
// address carries tracking parameters (utm_, fbclid…), the note that
// confirms the copy offers "Without tracking", which copies it again
// cleaned by Firefox's own list (the same as its "Copy Clean Link"); what
// is behind the address is kept unless asked.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { cleanerVersion, isCopyable } from "./link.ts";
import { TOAST_ID, TOAST_MS } from "./types.ts";
import { COPY_EVENT } from "../hune-tools/types.ts";
import { tr } from "../hune-theme/locale.ts";

const XHTML = "http://www.w3.org/1999/xhtml";

interface BrowserWindow {
  gBrowser?: { currentURI?: nsIURI };
}

function copy(text: string): void {
  const helper = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(
    Ci.nsIClipboardHelper,
  );
  helper.copyString(text);
}

function stripped(uri: nsIURI): string | null {
  try {
    const stripper = Cc["@mozilla.org/url-query-string-stripper;1"]
      .getService(Ci.nsIURLQueryStringStripper);
    return stripper.stripForCopyOrShare(uri)?.displaySpec ?? null;
  } catch (_) {
    return null;
  }
}

@noraComponent(import.meta.hot)
export default class HuneCopy extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as BrowserWindow & Window;
    const doc = document;

    const toast = doc.createElementNS(XHTML, "div") as HTMLDivElement;
    toast.id = TOAST_ID;
    toast.hidden = true;
    toast.setAttribute("role", "status");
    const text = doc.createElementNS(XHTML, "span");
    const clean = doc.createElementNS(XHTML, "button") as HTMLButtonElement;
    clean.type = "button";
    clean.textContent = tr("Without tracking");
    toast.append(text, clean);
    doc.body?.append(toast);

    let timer = 0;
    let cleaned: string | null = null;
    const say = (message: string, offer: string | null) => {
      text.textContent = message;
      cleaned = offer;
      clean.hidden = !offer;
      const field = doc.getElementById("urlbar")?.getBoundingClientRect();
      if (field) {
        toast.style.left = `${field.right - 8}px`;
        toast.style.top = `${field.bottom + 8}px`;
      }
      toast.hidden = false;
      win.clearTimeout(timer);
      timer = win.setTimeout(() => (toast.hidden = true), TOAST_MS);
    };

    const onCopy = () => {
      const current = win.gBrowser?.currentURI;
      if (!current || !isCopyable(current.spec)) return;
      // Without a user name and password written in the address
      // (https://user:secret@host), which the address bar hides too.
      const uri = Services.io.createExposableURI(current);
      copy(uri.displaySpec);
      say(tr("Address copied"), cleanerVersion(uri.displaySpec, stripped(uri)));
    };
    win.addEventListener(COPY_EVENT, onCopy);
    clean.addEventListener("click", () => {
      if (!cleaned) return;
      copy(cleaned);
      say(tr("Copied without tracking"), null);
    });

    // RC18: while a panel opened from the address field is open (the site
    // tools panel, the bookmark editor, the site panel, an extension's), the
    // field keeps its icons shown (topbar.css, hune-anchored): the pointer
    // on its way to the panel no longer folds the icon the panel hangs from,
    // which closed the panel.
    const anchored = new Set<EventTarget>();
    const onPopup = (e: Event) => {
      const popup = e.target as Element & { anchorNode?: Node | null };
      if (e.type === "popupshowing") {
        const urlbar = doc.getElementById("urlbar");
        const anchor = popup.anchorNode;
        if (!urlbar || !anchor || !urlbar.contains(anchor)) return;
        anchored.add(popup);
      } else if (!anchored.delete(popup)) return;
      doc.getElementById("urlbar")?.toggleAttribute(
        "hune-anchored",
        anchored.size > 0,
      );
    };
    doc.addEventListener("popupshowing", onPopup, true);
    doc.addEventListener("popuphidden", onPopup, true);

    onCleanup(() => {
      doc.removeEventListener("popupshowing", onPopup, true);
      doc.removeEventListener("popuphidden", onPopup, true);
      doc.getElementById("urlbar")?.removeAttribute("hune-anchored");
      win.removeEventListener(COPY_EVENT, onCopy);
      toast.remove();
    });
  }
}
