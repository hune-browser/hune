/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Copy the page's address: the "Link" tile of the site tools panel
// (hune-tools, #108) asks for it with a COPY_EVENT on the window, and the
// tile itself says "Copied". When the address carries tracking parameters
// (utm_, fbclid…), a message at the bottom of the page offers "Without
// tracking", which copies it again cleaned by Firefox's own list (the same
// as its "Copy Clean Link"); what is behind the address is kept unless
// asked. No message when there is nothing to choose (UX 09-2).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { cleanerVersion, isCopyable } from "./link.ts";
import { COPY_EVENT } from "../hune-tools/types.ts";
import { tr } from "../hune-theme/locale.ts";
import { showToast } from "../hune-theme/toast.ts";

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

    const onCopy = () => {
      const current = win.gBrowser?.currentURI;
      if (!current || !isCopyable(current.spec)) return;
      // Without a user name and password written in the address
      // (https://user:secret@host), which the address bar hides too.
      const uri = Services.io.createExposableURI(current);
      copy(uri.displaySpec);
      const cleaned = cleanerVersion(uri.displaySpec, stripped(uri));
      if (cleaned) {
        showToast(doc, {
          message: tr("Address copied"),
          action: {
            label: tr("Without tracking"),
            run: () => {
              copy(cleaned);
              showToast(doc, { message: tr("Copied without tracking") });
            },
          },
        });
      }
    };
    win.addEventListener(COPY_EVENT, onCopy);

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
    });
  }
}
