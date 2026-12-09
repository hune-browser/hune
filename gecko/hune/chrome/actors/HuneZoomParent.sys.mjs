// SPDX-License-Identifier: MPL-2.0
//
// The window's side of the zoom on a spot: passes the page's zoom level to
// the window (which shows it) and the window's requests to the page. When
// the page cannot hold a visual zoom (no compositor zoom), Ctrl+wheel falls
// back to the window's stepped zoom, done here.

export class HuneZoomParent extends JSWindowActorParent {
  receiveMessage(message) {
    const win = this.browsingContext.topChromeWindow;
    const browser = this.browsingContext.top?.embedderElement;
    if (message.name === "HuneZoom:Step") {
      // Only the tab in front: FullZoom acts on the selected browser.
      if (!win || browser !== win.gBrowser?.selectedBrowser) return;
      if (message.data?.enlarge) win.FullZoom?.enlarge();
      else win.FullZoom?.reduce();
      return;
    }
    if (message.name === "HuneZoom:ResetFull") {
      if (win && browser === win.gBrowser?.selectedBrowser) win.FullZoom?.reset();
      return;
    }
    if (message.name !== "HuneZoom:Scale") return;
    win?.dispatchEvent(
      new win.CustomEvent("HuneZoomScale", {
        detail: { scale: message.data?.scale ?? 1, browser },
      }),
    );
  }

  reset() {
    this.sendAsyncMessage("HuneZoom:Reset");
  }

  here() {
    this.sendAsyncMessage("HuneZoom:Here");
  }
}
