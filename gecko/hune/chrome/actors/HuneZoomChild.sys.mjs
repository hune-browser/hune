// SPDX-License-Identifier: MPL-2.0
//
// Zoom like a touchpad pinch, in the page (RC6, E1): Ctrl+wheel (Alt or
// not) enlarges the page into the point under the pointer, like a phone:
// the page is not laid out again, the text stays sharp, the wheel then
// moves around the enlarged page. A mouse notch glides to its level over a
// few frames; a touchpad's small steps follow the fingers. Escape or
// Ctrl+0 goes back to 100 %. The window shows the level in the address
// field (hune-zoom feature).

import {
  anchoredOffset,
  clampScale,
  MIN_SCALE,
  wheelScale,
} from "resource://hune-actors/HuneZoomMath.sys.mjs";

/** Frames a mouse notch glides over (about 130 ms at 60 Hz). */
const GLIDE_FRAMES = 8;
/** A pixel step this big is a mouse notch, not a touchpad. */
const NOTCH_PX = 50;
/** How long a zoom has to hold before the page is trusted to keep it. */
const HOLD_MS = 300;

export class HuneZoomChild extends JSWindowActorChild {
  handleEvent(e) {
    switch (e.type) {
      case "wheel":
        return this.onWheel(e);
      case "keydown":
        return this.onKey(e);
      case "contextmenu":
        this.menuAt = { x: e.clientX, y: e.clientY };
        return undefined;
      case "pageshow":
        return this.watch();
      default:
        return undefined;
    }
  }

  receiveMessage(message) {
    if (message.name === "HuneZoom:Reset") {
      this.stopGlide();
      this.zoomTo(MIN_SCALE);
    }
    if (message.name === "HuneZoom:Here") {
      const win = this.contentWindow;
      const at = this.menuAt ?? {
        x: (win?.innerWidth ?? 0) / 2,
        y: (win?.innerHeight ?? 0) / 2,
      };
      this.zoomTo(clampScale((win?.visualViewport?.scale ?? 1) * 2), at);
    }
    return null;
  }

  /** A pinch changes the scale without us: the window is told. */
  watch() {
    const vv = this.contentWindow?.visualViewport;
    if (!vv || this.watched === vv) return;
    this.watched = vv;
    vv.addEventListener("resize", () => this.report());
    this.report();
  }

  report() {
    const scale = this.contentWindow?.visualViewport?.scale ?? 1;
    // A new page has a new actor: its first scale is always sent, or the
    // window would keep the old page's (a "200 %" pill over a page at 100 %).
    if (
      this.lastScale !== undefined && Math.abs(scale - this.lastScale) < 0.005
    ) return;
    this.lastScale = scale;
    try {
      this.sendAsyncMessage("HuneZoom:Scale", { scale });
    } catch (_) {
      // The page is going away.
    }
  }

  /**
   * The page point under `at` (client px, now) and where it sits on screen
   * within the page's box. Taken once per gesture: once the scale moves,
   * the same client point no longer lies under the pointer.
   */
  anchorAt(at) {
    const win = this.contentWindow;
    const vv = win?.visualViewport;
    if (!vv) return null;
    const pageX = win.scrollX + (at?.x ?? vv.width / 2);
    const pageY = win.scrollY + (at?.y ?? vv.height / 2);
    return {
      pageX,
      pageY,
      screenX: (pageX - vv.pageLeft) * vv.scale,
      screenY: (pageY - vv.pageTop) * vv.scale,
    };
  }

  /** Zooms to `scale`, keeping the page point under `at` (client px). */
  zoomTo(scale, at, anchor = this.anchorAt(at)) {
    const win = this.contentWindow;
    const vv = win?.visualViewport;
    const utils = win?.windowUtils;
    if (!vv || !utils || !anchor) return;
    const { pageX, pageY, screenX, screenY } = anchor;
    try {
      utils.setResolutionAndScaleTo(scale);
      const to = anchoredOffset(pageX, pageY, screenX, screenY, scale);
      utils.scrollToVisual(
        to.x,
        to.y,
        utils.UPDATE_TYPE_MAIN_THREAD ?? 1,
        utils.SCROLL_MODE_INSTANT ?? 0,
      );
    } catch (_) {
      // No layout yet, or not a top document: watchHold sees the scale did
      // not move and the stepped zoom takes over.
    }
    this.report();
  }

  /**
   * Whether this page can be enlarged through its visual viewport. The
   * compositor's async zoom (APZ) keeps the scale; without it nothing
   * holds a resolution, and Ctrl+wheel falls back to the stepped zoom.
   */
  canPinch() {
    if (this.stepped) return false;
    try {
      return this.contentWindow?.windowUtils?.asyncPanZoomEnabled !== false;
    } catch (_) {
      return true;
    }
  }

  /**
   * After a zoom settles on `target`, checks that the page kept it. If the
   * scale went back (no compositor zoom in this window), the page switches
   * to the stepped zoom for good and replays the gesture as one step in.
   */
  watchHold(target, at) {
    const win = this.contentWindow;
    if (!win) return;
    if (this.holdTimer) win.clearTimeout(this.holdTimer);
    this.holdTimer = 0;
    if (target <= MIN_SCALE + 0.01) return;
    this.holdTimer = win.setTimeout(() => {
      this.holdTimer = 0;
      const scale = this.contentWindow?.visualViewport?.scale ?? 1;
      if (scale >= target - 0.05) return;
      this.stepped = true;
      this.stopGlide();
      this.zoomTo(MIN_SCALE);
      this.step(-1, at);
    }, HOLD_MS);
  }

  /**
   * The fallback: one step of the window's zoom (Ctrl +/-), with the page
   * point under the pointer kept under it once the page is laid out again.
   * deltaY < 0 enlarges.
   */
  step(deltaY, at) {
    const win = this.contentWindow;
    if (!win) return;
    const ratio = win.devicePixelRatio;
    const pageX = win.scrollX + at.x;
    const pageY = win.scrollY + at.y;
    const onResize = () => {
      win.removeEventListener("resize", onResize);
      const k = ratio / win.devicePixelRatio;
      win.scrollTo(pageX - at.x * k, pageY - at.y * k);
    };
    win.addEventListener("resize", onResize);
    win.setTimeout(() => win.removeEventListener("resize", onResize), 2000);
    try {
      this.sendAsyncMessage("HuneZoom:Step", { enlarge: deltaY < 0 });
    } catch (_) {
      // The page is going away.
    }
  }

  onWheel(e) {
    if (!e.ctrlKey || e.shiftKey || e.metaKey) return;
    if (!e.deltaY) return;
    e.preventDefault();
    e.stopPropagation();
    const vv = this.contentWindow?.visualViewport;
    const at = { x: e.clientX, y: e.clientY };
    // Below 100 % a visual zoom cannot go (it starts at 1): the window's
    // own zoom takes over there, in both directions, and holds without a
    // reload (RC13, C6). Back up to 100 % it hands over to the pinch again.
    const full = this.fullZoom();
    const inPinch = vv && vv.scale > 1.001;
    if (!inPinch && (e.deltaY > 0 || full < 0.999)) {
      this.stepWheel(e, at);
      return;
    }
    if (!vv || !this.canPinch()) {
      this.stepWheel(e, at);
      return;
    }
    // Notches add up while a glide runs: each one starts from where the
    // last one is going.
    const from = this.glide?.to ?? vv.scale;
    const to = wheelScale(from, e.deltaY, e.deltaMode);
    // A touchpad's small pixel steps follow the fingers; a notch (lines,
    // or a big pixel step from a smooth wheel) glides.
    if (e.deltaMode === 0 && Math.abs(e.deltaY) < NOTCH_PX) {
      this.stopGlide();
      this.zoomTo(to, at);
      this.watchHold(to, at);
      return;
    }
    this.glideTo(to, at);
  }

  /** The window's zoom of this page (1 = 100 %). */
  fullZoom() {
    try {
      return this.browsingContext?.top?.fullZoom ?? 1;
    } catch (_) {
      return 1;
    }
  }

  /**
   * A wheel event as one step of the window's zoom. A touchpad sends many
   * small steps: one window step per notch-sized amount, not one per event.
   */
  stepWheel(e, at) {
    if (e.deltaMode === 0 && Math.abs(e.deltaY) < NOTCH_PX) {
      this.stepSum = (this.stepSum ?? 0) + e.deltaY;
      if (Math.abs(this.stepSum) < NOTCH_PX) return;
      this.stepSum = 0;
    }
    this.step(e.deltaY, at);
  }

  /** A mouse notch: from the scale now to `to` over GLIDE_FRAMES frames. */
  glideTo(to, at) {
    const win = this.contentWindow;
    const vv = win?.visualViewport;
    if (!win || !vv) return;
    this.stopGlide();
    const glide = { to, from: vv.scale, frame: 0, id: 0, anchor: this.anchorAt(at) };
    this.glide = glide;
    const step = () => {
      if (this.glide !== glide) return;
      glide.frame++;
      const t = Math.min(1, glide.frame / GLIDE_FRAMES);
      // Ease out: quick at first, settling on the level.
      const k = 1 - Math.pow(1 - t, 3);
      const scale = Math.exp(
        Math.log(glide.from) + (Math.log(glide.to) - Math.log(glide.from)) * k,
      );
      this.zoomTo(t >= 1 ? glide.to : scale, at, glide.anchor);
      if (t < 1) glide.id = win.requestAnimationFrame(step);
      else {
        this.glide = null;
        this.watchHold(glide.to, at);
      }
    };
    glide.id = win.requestAnimationFrame(step);
  }

  stopGlide() {
    if (!this.glide) return;
    try {
      this.contentWindow?.cancelAnimationFrame(this.glide.id);
    } catch (_) {
      // The page is going away.
    }
    this.glide = null;
  }

  onKey(e) {
    const vv = this.contentWindow?.visualViewport;
    const pinched = !!vv && vv.scale > 1.001;
    if (!pinched && Math.abs(this.fullZoom() - 1) < 0.005) return;
    const reset = (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.metaKey) ||
      ((e.ctrlKey || e.metaKey) && e.key === "0");
    if (!reset) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
    }
    this.stopGlide();
    if (pinched) this.zoomTo(MIN_SCALE);
    // Escape also leaves a zoom out; Ctrl+0 is the window's own.
    else if (e.key === "Escape") this.sendAsyncMessage("HuneZoom:ResetFull");
  }
}
