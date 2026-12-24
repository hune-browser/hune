// SPDX-License-Identifier: MPL-2.0
//
// The page's side of "a tab left for a while gives memory back"
// (hune-modules/HuneTabTrim.sys.mjs). It remembers which fields the user
// typed in, never what: the window only learns that the page is busy.

export class HuneTabTrimChild extends JSWindowActorChild {
  /** Fields the user changed (a script's own events do not count). */
  known = new WeakSet();
  fields = [];

  handleEvent(event) {
    const field = event.composedTarget;
    if (!event.isTrusted || this.known.has(field)) return;
    this.known.add(field);
    this.fields.push(Cu.getWeakReference(field));
  }

  receiveMessage(message) {
    if (message.name === "Busy") return this.filling() || this.sending();
    if (message.name === "Trim") return this.trim();
    return undefined;
  }

  /** A field the user changed still holds something. */
  filling() {
    for (const ref of this.fields) {
      const field = ref.get();
      if (!field?.isConnected) continue;
      if ((field.value ?? field.textContent).trim()) return true;
    }
    return false;
  }

  /** A request of this document is sending a body (a file, a form). */
  sending() {
    const group = this.document?.documentLoadGroup;
    for (const request of group?.requests ?? []) {
      if (
        request instanceof Ci.nsIUploadChannel && request.uploadStream
      ) return true;
    }
    return false;
  }

  /** about:memory's "Minimize memory usage", for this process only. */
  trim() {
    const from = Date.now();
    return new Promise((done) => {
      Cc["@mozilla.org/memory-reporter-manager;1"]
        .getService(Ci.nsIMemoryReporterManager)
        .minimizeMemoryUsage(() => done(Date.now() - from));
    });
  }
}
