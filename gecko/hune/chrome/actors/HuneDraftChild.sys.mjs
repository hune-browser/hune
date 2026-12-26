// SPDX-License-Identifier: MPL-2.0
//
// Drafts, in the page: the rich text fields the user typed in. A tab back
// from sleep has the text of its form fields again (session restore), not
// that of a contenteditable: the sleep timer asks here first (#461). Only
// yes or no leaves the page.

export class HuneDraftChild extends JSWindowActorChild {
  #fields = [];

  // The field itself: the event is sent to the root of what is editable.
  handleEvent({ composedTarget: field }) {
    if (!field?.isContentEditable || this.#fields.some((f) => f.get() === field)) return;
    this.#fields = [...this.#fields.filter((f) => f.get()), Cu.getWeakReference(field)];
    // The window then knows whom to ask.
    this.sendAsyncMessage("HuneDraft:Typed");
  }

  receiveMessage() {
    return this.#fields.some((f) => f.get()?.isConnected && f.get().textContent.trim() !== "");
  }
}
