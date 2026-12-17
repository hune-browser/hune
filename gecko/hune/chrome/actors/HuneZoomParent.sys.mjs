// SPDX-License-Identifier: MPL-2.0
//
// The window's side of the zoom on a spot: passes the page's zoom level to
// the window (which shows it) and the window's requests to the page. When
// the page cannot hold a visual zoom (no compositor zoom), Ctrl+wheel falls
// back to the window's stepped zoom, done here. Below 100 % the page asks
// for the window's zoom by tenths (SetFull): applied as it glides, kept
// for the site when the wheel rests, as Firefox keeps its own zoom.

export class HuneZoomParent extends JSWindowActorParent {
  receiveMessage(message) {
    const win = this.browsingContext.topChromeWindow;
    const browser = this.browsingContext.top?.embedderElement;
    if (message.name === "HuneZoom:SetFull") {
      // Any tab of this window: a tab left mid-glide by a switch still
      // lands on its level and keeps it.
      if (!win || !browser || !win.gBrowser?.getTabForBrowser(browser)) return;
      const zm = win.ZoomManager;
      const zoom = Number(message.data?.zoom);
      if (!zm || !Number.isFinite(zoom)) return;
      const level = Math.min(zm.MAX, Math.max(zm.MIN, zoom));
      // The browser drops a change it rounds to the same two decimals: a
      // glide's last frame never landed (the page stayed at 0.9988 for
      // 100 %, 0.904 for 90 %, and the site kept that). The level is set
      // exactly first (the context holds it as a 32-bit float).
      try {
        const bc = browser.browsingContext;
        if (
          (zm.useFullZoomForBrowser?.(browser) ?? zm.useFullZoom) &&
          !bc.inRDMPane &&
          bc.fullZoom !== Math.fround(level)
        ) bc.fullZoom = level;
      } catch (_) {
        // The browser is going away.
      }
      if (message.data?.keep) win.FullZoom?.setZoom(level, browser);
      else zm.setZoomForBrowser(browser, level);
      // No default here: the page keeps the one it was last told.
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
      if (win && browser === win.gBrowser?.selectedBrowser) {
        win.FullZoom?.reset();
      }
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

  /**
   * The window's zoom of this page changed (FullZoomChange), with the
   * default zoom of Settings, which is where Escape and Ctrl+0 go back to.
   */
  full(zoom, base) {
    this.sendAsyncMessage("HuneZoom:Full", { zoom, base });
  }
}
