// SPDX-License-Identifier: MPL-2.0
//
// The window's side of the zoom on a spot: passes the page's zoom level to
// the window (which shows it) and the window's requests to the page. When
// the page cannot hold a visual zoom (no compositor zoom), Ctrl+wheel falls
// back to the window's stepped zoom, done here. Below 100 % the page asks
// for the window's zoom at any level (SetFull): applied as it glides, kept
// for the site when the wheel rests, as Firefox keeps its own zoom.

export class HuneZoomParent extends JSWindowActorParent {
  receiveMessage(message) {
    const win = this.browsingContext.topChromeWindow;
    const browser = this.browsingContext.top?.embedderElement;
    if (message.name === "HuneZoom:SetFull") {
      if (!win || browser !== win.gBrowser?.selectedBrowser) return;
      const zm = win.ZoomManager;
      const zoom = Number(message.data?.zoom);
      if (!zm || !Number.isFinite(zoom)) return;
      const level = Math.min(zm.MAX, Math.max(zm.MIN, zoom));
      if (message.data?.keep) win.FullZoom?.setZoom(level, browser);
      else zm.setZoomForBrowser(browser, level);
      this.full(zm.getZoomForBrowser(browser));
      return;
    }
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

  /** The window's zoom of this page changed (FullZoomChange). */
  full(zoom) {
    this.sendAsyncMessage("HuneZoom:Full", { zoom });
  }
}
