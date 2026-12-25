// SPDX-License-Identifier: MPL-2.0
//
// Firefox's "secure connection failed" page says nothing about a way on when
// there is none, and offers no retry (#432): on those errors Hune adds one
// plain sentence and "Try again" above and beside its buttons.

import {
  NO_WAY_ON,
  sentenceFor,
} from "resource://hune-modules/HuneErrorPagesCore.mjs";

export class HuneErrorPageChild extends JSWindowActorChild {
  handleEvent() {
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
    const note = view.createElement("p");
    note.id = "hune-no-way-on";
    note.textContent = sentenceFor(Services.locale.appLocaleAsBCP47);
    group.before(note);
    const retry = view.createElement("moz-button");
    retry.id = "tryAgainButton";
    retry.setAttribute("data-l10n-id", "neterror-try-again-button-2");
    retry.addEventListener(
      "click",
      Cu.exportFunction(() => this.contentWindow.location.reload(), view),
    );
    group.prepend(retry);
  }
}
