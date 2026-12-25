// SPDX-License-Identifier: MPL-2.0
//
// Firefox's "secure connection failed" page says nothing about a way on when
// there is none, and offers no retry (#432): on those errors Hune adds one
// plain sentence and "Try again" above and beside its buttons.

import {
  NO_WAY_ON,
  sentenceFor,
} from "resource://hune-modules/HuneErrorPagesCore.mjs";

/** The prefs Firefox's NetErrorParent counts as the user's TLS changes. */
function changedTlsPrefs() {
  return ["security.tls.version.", "security.ssl3.", "security.tls13."].some(
    (root) =>
      Services.prefs.getChildList(root).some((name) =>
        Services.prefs.prefHasUserValue(name)
      ),
  );
}

export class HuneErrorPageChild extends JSWindowActorChild {
  async handleEvent() {
    const doc = this.document;
    const card = doc.querySelector("net-error-card")?.wrappedJSObject;
    const root = card?.shadowRoot;
    let code = "";
    try {
      code = doc.getNetErrorInfo().errorCodeString;
    } catch {
      return; // a certificate error: its own page, untouched
    }
    const group = root?.querySelector("moz-button-group");
    if (!NO_WAY_ON.has(code) || !group) return;
    const view = Cu.waiveXrays(doc);
    // TLS settings of the user's own can be why nothing matches: "only the
    // site can fix it" would not be true then.
    if (!changedTlsPrefs()) {
      const note = view.createElement("p");
      note.id = "hune-no-way-on";
      note.textContent = sentenceFor(Services.locale.appLocaleAsBCP47);
      group.before(note);
    }
    const retry = view.createElement("moz-button");
    // Not "tryAgainButton": the page would open with the focus on it.
    retry.id = "hune-retry";
    retry.setAttribute("data-l10n-id", "neterror-try-again-button-2");
    retry.addEventListener(
      "click",
      Cu.exportFunction(() => this.contentWindow.location.reload(), view),
    );
    group.prepend(retry);
    // Enter goes back, the recommended way; the ring waits for the keyboard.
    const back = root.querySelector("#returnButton");
    await back?.updateComplete;
    back?.focus(Cu.cloneInto({ focusVisible: false }, view));
  }
}
