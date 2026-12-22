/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// A copy button in the address field, next to the star: one click copies
// the page's address as it is. When the address carries tracking
// parameters (utm_, fbclid…), a message at the bottom of the page offers
// "Without tracking", which copies it again cleaned by Firefox's own list
// (the same as its "Copy Clean Link"); what is behind the address is kept
// unless asked. A plain copy is confirmed by the button itself, which turns
// into a check for a moment: no message when there is nothing to choose
// (UX 09-2).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { cleanerVersion, isCopyable } from "./link.ts";
import { COPIED_MS, COPY_BUTTON_ID } from "./types.ts";
import { tr } from "../hune-theme/locale.ts";
import { showToast } from "../hune-theme/toast.ts";

interface BrowserWindow {
  gBrowser?: {
    currentURI?: nsIURI;
    tabContainer: EventTarget;
    addProgressListener(l: unknown): void;
    removeProgressListener(l: unknown): void;
  };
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

    const button = doc.createXULElement("hbox");
    button.id = COPY_BUTTON_ID;
    button.className = "urlbar-page-action";
    button.setAttribute("role", "button");
    button.setAttribute("tooltiptext", tr("Copy the address"));
    const image = doc.createXULElement("image");
    image.className = "urlbar-icon";
    button.append(image);
    const star = doc.getElementById("star-button-box");
    if (star) star.before(button);
    else doc.getElementById("page-action-buttons")?.append(button);

    let timer = 0;
    const check = () => {
      button.setAttribute("copied", "");
      win.clearTimeout(timer);
      timer = win.setTimeout(() => button.removeAttribute("copied"), COPIED_MS);
    };

    const onCopy = (e: Event) => {
      if (e.type === "mousedown" && (e as MouseEvent).button !== 0) return;
      if (e.type === "keypress") {
        const k = (e as KeyboardEvent).key;
        if (k !== "Enter" && k !== " ") return;
      }
      const current = win.gBrowser?.currentURI;
      if (!current || !isCopyable(current.spec)) return;
      // Without a user name and password written in the address
      // (https://user:secret@host), which the address bar hides too.
      const uri = Services.io.createExposableURI(current);
      e.preventDefault();
      e.stopPropagation();
      copy(uri.displaySpec);
      check();
      const cleaned = cleanerVersion(uri.displaySpec, stripped(uri));
      if (cleaned) {
        showToast(doc, {
          message: tr("Address copied"),
          action: {
            label: tr("Without tracking"),
            run: () => {
              copy(cleaned);
              check();
              showToast(doc, { message: tr("Copied without tracking") });
            },
          },
        });
      }
    };
    button.addEventListener("mousedown", onCopy);
    button.addEventListener("keypress", onCopy);

    // Nothing to copy on an empty tab: the button hides.
    const update = () => {
      button.hidden = !isCopyable(win.gBrowser?.currentURI?.spec ?? "");
    };
    const progress = {
      onLocationChange: update,
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener"]),
    };
    win.gBrowser?.addProgressListener(progress);
    win.gBrowser?.tabContainer.addEventListener("TabSelect", update);
    update();

    // RC18: while a panel opened from the address field is open (the
    // star's bookmark editor, the site panel, an extension's), the field
    // keeps its icons shown (topbar.css, hune-anchored): the pointer on its
    // way to the panel no longer folds the star the panel hangs from, which
    // closed the panel.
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
      win.gBrowser?.removeProgressListener(progress);
      win.gBrowser?.tabContainer.removeEventListener("TabSelect", update);
      win.clearTimeout(timer);
      button.remove();
    });
  }
}
