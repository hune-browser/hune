// SPDX-License-Identifier: MPL-2.0
//
// Zoom like a touchpad pinch, in the page (RC6, E1): Ctrl+wheel (Alt or
// not) enlarges the page into the point under the pointer, like a phone:
// the page is not laid out again, the text stays sharp, the wheel then
// moves around the enlarged page. A mouse notch glides to its level over a
// few frames; a touchpad's small steps follow the fingers. Below 100 % a
// visual zoom cannot go: there the same wheel sets the window's zoom by
// tenths (90, 80 ... 30 %), into the pointer, gliding from one to the next;
// a touchpad's small steps add up to whole tenths (RC15). 100 % is a stop
// both ways. Escape or Ctrl+0 goes back to 100 %. While the
// page is enlarged, holding the left button and moving pans it, like a map.
// The window shows the level in the address field (hune-zoom feature).

import {
  addNotches,
  anchoredOffset,
  clampScale,
  fullStep,
  learnNotch,
  learnPixelNotch,
  MIN_SCALE,
  normalFull,
  NOTCH_PX,
  pageOwnsGesture,
  panOffset,
  pastPanThreshold,
  wheelNotches,
  wheelScale,
} from "resource://hune-actors/HuneZoomMath.sys.mjs";

/** Frames a mouse notch glides over (about 130 ms at 60 Hz). */
const GLIDE_FRAMES = 8;
/** How long a zoom has to hold before the page is trusted to keep it. */
const HOLD_MS = 300;
/**
 * What a press keeps for itself: it never starts a pan. Links, labels and
 * images pan (RC16): held and moved they dragged themselves or selected
 * their words; a click without movement still reaches them.
 */
const PRESS_TARGETS = "input, textarea, select, button, option, video, " +
  "audio, iframe, embed, object, [draggable='true']";
/** What the window is listened to for while a press is held. */
const PRESS_EVENTS = [
  "mousemove",
  "mouseup",
  "blur",
  "pagehide",
  "selectstart",
  "dragstart",
];
/**
 * Nothing selectable while a second or third press is held: the page's own
 * word or paragraph selection on a double or triple press ran despite the
 * press being taken (CI run 48749628604).
 */
const NO_SELECT_SHEET = "data:text/css," +
  encodeURIComponent("*, *::before, *::after { user-select: none !important; }");
/** The hand while the page is dragged, above any cursor the page sets. */
const GRABBING_SHEET = "data:text/css," +
  encodeURIComponent("*, *::before, *::after { cursor: grabbing !important; }");

export class HuneZoomChild extends JSWindowActorChild {
  handleEvent(e) {
    switch (e.type) {
      case "wheel":
        return this.onWheel(e);
      case "keydown":
        return this.onKey(e);
      case "mousedown":
        return this.onPress(e);
      case "mousemove":
        return this.onDrag(e);
      case "mouseup":
        return this.onRelease(e);
      case "selectstart":
      case "dragstart":
        // A held press is the hand's: no selection, no drag of its own.
        if (this.press) e.preventDefault();
        return undefined;
      case "blur":
        // The window's own blur, not a field's.
        if (e.target?.nodeType) return undefined;
        return this.endPress();
      case "pagehide":
        return this.endPress();
      case "contextmenu":
        // Seen in the capture phase, before the page: a site that stops the
        // event or takes the menu cannot leave an older point behind for
        // "Zoom here", which the browser menu offers only when the page left
        // the menu to it.
        this.menuAt = { x: e.clientX, y: e.clientY };
        return undefined;
      case "pageshow":
        return this.watch();
      default:
        return undefined;
    }
  }

  receiveMessage(message) {
    // The window's level, sent by the window whenever it changes: the page
    // reads it here rather than from its own copy of the browsing context.
    if (message.name === "HuneZoom:Full") {
      const zoom = Number(message.data?.zoom);
      if (Number.isFinite(zoom) && zoom > 0) this.windowFull = zoom;
      const base = Number(message.data?.base);
      if (Number.isFinite(base) && base > 0) this.base = base;
    }
    // What the zoom holds now, for the QA (hune/qa-rc13pages.ts).
    if (message.name === "HuneZoom:State") {
      let ownCopy = null;
      try {
        ownCopy = this.browsingContext?.top?.fullZoom ?? null;
      } catch (_) {
        // Not readable here.
      }
      return {
        full: this.fullZoom(),
        ownCopy,
        windowFull: this.windowFull ?? null,
        fullTarget: this.fullTarget ?? null,
        scale: this.contentWindow?.visualViewport?.scale ?? null,
        stepped: !!this.stepped,
        canPinch: this.canPinch(),
        stop: this.stopDir ?? 0,
      };
    }
    if (message.name === "HuneZoom:Reset") {
      // The window resets its own zoom too: a resting wheel keeps nothing.
      const wheeling = this.fullTarget != null;
      this.endFull(false);
      this.stopGlide();
      this.stopHold();
      this.zoomTo(MIN_SCALE);
      this.wheeledOut = false;
      // A glide's frame may still be on its way to the window, after its
      // reset: the window resets once more, behind it.
      if (wheeling) {
        try {
          this.sendAsyncMessage("HuneZoom:ResetFull");
        } catch (_) {
          // The page is going away.
        }
      }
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
    // RC18: a touchpad's last small step (under half a percent) was never
    // sent, and the pill stayed a percent behind the page ("134 %" at
    // 135 %): any change that moves the pill's whole percent is sent.
    if (
      this.lastScale !== undefined &&
      Math.round(scale * 100) === Math.round(this.lastScale * 100) &&
      Math.abs(scale - this.lastScale) < 0.005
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
    this.stopHold();
    if (target <= MIN_SCALE + 0.05) return;
    this.holdTimer = win.setTimeout(() => {
      this.holdTimer = 0;
      // RC18: only a scale that fell back to 100 % on its own says the page
      // cannot hold a visual zoom. A notch out soon after a notch in (the
      // check of the first one ran mid-glide of the second) switched the
      // page to Firefox's stepped zoom for good: no free zoom any more.
      if (this.glide) return;
      const scale = this.contentWindow?.visualViewport?.scale ?? 1;
      if (scale > MIN_SCALE + 0.01) return;
      this.stepped = true;
      this.stopGlide();
      this.zoomTo(MIN_SCALE);
      this.step(-1, at);
    }, HOLD_MS);
  }

  /** A newer gesture or a reset: the pending hold check is moot. */
  stopHold() {
    if (!this.holdTimer) return;
    try {
      this.contentWindow?.clearTimeout(this.holdTimer);
    } catch (_) {
      // The page is going away.
    }
    this.holdTimer = 0;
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
    // A site with its own zoom (a design tool, a map, a canvas) took the
    // gesture: its handler ran first and called preventDefault (#172).
    if (pageOwnsGesture(e)) return;
    if (!e.ctrlKey || e.shiftKey || e.metaKey) return;
    if (!e.deltaY) return;
    e.preventDefault();
    e.stopPropagation();
    this.stopHold();
    const vv = this.contentWindow?.visualViewport;
    const at = { x: e.clientX, y: e.clientY };
    const dir = Math.sign(e.deltaY);
    const idle = e.timeStamp - (this.lastWheel ?? -Infinity);
    this.lastWheel = e.timeStamp;
    // 100 % is a stop both ways: the wheel that brought the page there goes
    // on only once it has rested, so one gesture never runs from one zoom
    // into the other (the two never move together).
    if (this.stopDir === dir && idle < HOLD_MS) {
      this.fullSum = 0;
      return;
    }
    this.stopDir = 0;
    // Below 100 % a visual zoom cannot go (it starts at 1): the window's
    // own zoom takes over there, in both directions, by tenths, and holds
    // without a reload (RC13, C6). Back up to 100 % it hands over to the
    // pinch again.
    const full = this.fullTarget ?? this.fullZoom();
    const inPinch = !!vv && (vv.scale > 1.001 || !!this.glide);
    if (!inPinch && (e.deltaY > 0 || full < 0.999)) {
      this.fullWheel(e, at, idle);
      return;
    }
    // A window zoom still settling is kept before the visual zoom moves.
    if (this.fullTarget != null) this.endFull(true);
    if (!vv || !this.canPinch()) {
      this.stepWheel(e, at);
      return;
    }
    // Notches add up while a glide runs: each one starts from where the
    // last one is going.
    const from = this.glide?.to ?? vv.scale;
    const to = wheelScale(
      from,
      e.deltaY,
      e.deltaMode,
      notchLines(e),
      notchPixels(e),
    );
    if (to <= MIN_SCALE && from > MIN_SCALE) this.stopDir = dir;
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

  /** The default zoom of Settings: where the window's zoom rests (1 = 100 %). */
  defaultFull() {
    return this.base ?? 1;
  }

  /**
   * The window's zoom of this page (1 = 100 %), on its tenth: a page that
   * read 0.9988 for 100 % took every notch in for a zoom below 100 % and
   * never started the visual zoom.
   */
  fullZoom() {
    if (this.windowFull !== undefined) return normalFull(this.windowFull);
    try {
      return normalFull(this.browsingContext?.top?.fullZoom ?? 1);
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

  /**
   * The zoom below 100 % (and out of a window zoom above it): the window's
   * zoom by tenths, one per notch, a touchpad's small deltas adding up to
   * whole tenths; the page point under the pointer kept under it, each
   * tenth gliding like the visual zoom. Kept for the site once the wheel
   * rests, as Firefox keeps its own zoom.
   */
  fullWheel(e, at, idle) {
    const win = this.contentWindow;
    if (!win) return;
    // A pause starts the count afresh: half a notch from a minute ago is
    // not half of the next one.
    const { steps, sum } = addNotches(
      idle < HOLD_MS ? this.fullSum ?? 0 : 0,
      wheelNotches(e.deltaY, e.deltaMode, notchLines(e), notchPixels(e)),
    );
    this.fullSum = sum;
    const from = this.fullTarget ?? this.fullZoom();
    const to = fullStep(from, steps);
    if (to !== from) {
      if (e.deltaY > 0) this.wheeledOut = true;
      if (to >= this.defaultFull() - 0.005) this.wheeledOut = false;
      if (to === 1) this.stopDir = Math.sign(e.deltaY);
      this.fullTarget = to;
      this.holdAnchor(at);
      this.glideFull(to);
    }
    // The wheel still turns: the level is kept once it rests.
    if (this.fullTarget == null) return;
    if (this.restTimer) win.clearTimeout(this.restTimer);
    this.restTimer = win.setTimeout(() => this.endFull(true), HOLD_MS);
  }

  setFull(zoom, keep = false) {
    this.fullApplied = zoom;
    try {
      this.sendAsyncMessage("HuneZoom:SetFull", { zoom, keep });
    } catch (_) {
      // The page is going away.
    }
  }

  glideFull(to) {
    const win = this.contentWindow;
    this.stopFullGlide();
    const from = this.fullApplied ?? this.fullZoom();
    const glide = { id: 0, frame: 0 };
    this.fullGlide = glide;
    const step = () => {
      if (this.fullGlide !== glide) return;
      glide.frame++;
      const t = Math.min(1, glide.frame / GLIDE_FRAMES);
      const k = 1 - Math.pow(1 - t, 3);
      this.setFull(
        t >= 1
          ? to
          : Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * k),
      );
      if (t < 1) glide.id = win.requestAnimationFrame(step);
      else this.fullGlide = null;
    };
    glide.id = win.requestAnimationFrame(step);
  }

  stopFullGlide() {
    if (!this.fullGlide) return;
    try {
      this.contentWindow?.cancelAnimationFrame(this.fullGlide.id);
    } catch (_) {
      // The page is going away.
    }
    this.fullGlide = null;
  }

  /**
   * While the window's zoom moves, the page point under the pointer when
   * the gesture began is put back under it after each new layout.
   */
  holdAnchor(at) {
    const win = this.contentWindow;
    if (!win || this.anchorListener) return;
    if (this.lingering) {
      win.removeEventListener("resize", this.lingering);
      this.lingering = null;
    }
    const ratio = win.devicePixelRatio;
    const pageX = win.scrollX + at.x;
    const pageY = win.scrollY + at.y;
    this.anchorListener = () => {
      const k = ratio / win.devicePixelRatio;
      win.scrollTo(pageX - at.x * k, pageY - at.y * k);
    };
    win.addEventListener("resize", this.anchorListener);
  }

  /** The wheel rests: the level is kept for the site (`keep`) or dropped. */
  endFull(keep) {
    const win = this.contentWindow;
    if (this.restTimer) win?.clearTimeout(this.restTimer);
    this.restTimer = 0;
    this.stopFullGlide();
    if (keep && this.fullTarget != null) this.setFull(this.fullTarget, true);
    // The last layout lands after the message: the anchor stays a moment.
    const listener = this.anchorListener;
    this.anchorListener = null;
    if (listener && win) {
      this.lingering = listener;
      win.setTimeout(() => {
        win.removeEventListener("resize", listener);
        if (this.lingering === listener) this.lingering = null;
      }, 500);
    }
    this.fullTarget = null;
    this.fullApplied = null;
  }

  /** A mouse notch: from the scale now to `to` over GLIDE_FRAMES frames. */
  glideTo(to, at) {
    const win = this.contentWindow;
    const vv = win?.visualViewport;
    if (!win || !vv) return;
    this.stopGlide();
    const glide = {
      to,
      from: vv.scale,
      frame: 0,
      id: 0,
      anchor: this.anchorAt(at),
    };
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
    if (pageOwnsGesture(e)) return;
    const reset =
      (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.metaKey) ||
      ((e.ctrlKey || e.metaKey) && e.key === "0");
    if (!reset) return;
    // Ctrl+0 is the window's own reset: a wheel still resting must not
    // keep its level over it.
    if (e.key === "0") this.endFull(false);
    const vv = this.contentWindow?.visualViewport;
    const pinched = !!vv && vv.scale > 1.001;
    // Escape leaves a zoom out only when the wheel on this page set it: a
    // level from Settings or remembered for the site keeps Escape for the
    // page and is never wiped by it.
    const wheeledOut = !!this.wheeledOut &&
      (this.fullTarget ?? this.fullZoom()) < this.defaultFull() - 0.005;
    if (!pinched && !wheeledOut) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
    }
    this.stopGlide();
    this.stopHold();
    if (pinched) this.zoomTo(MIN_SCALE);
    // Escape also leaves a zoom out; Ctrl+0 is the window's own.
    else if (e.key === "Escape") {
      this.endFull(false);
      this.wheeledOut = false;
      this.sendAsyncMessage("HuneZoom:ResetFull");
    }
  }

  // ---- holding the left button pans an enlarged page, like a map

  /**
   * A press on an enlarged page may become a pan. It comes after the page's
   * own handlers (system group): a page that takes the press for itself
   * (preventDefault: a map, a canvas) keeps it. Shift+press selects text as
   * usual; fields, buttons, media and scroll bars keep their press.
   * The press takes no text selection or drag (preventDefault), but a click
   * without movement still reaches the page.
   *
   * RC16 (Thomas: panning highlighted text at times): a second press soon
   * after the first (a double press, detail 2) was left to the page, which
   * selected the word under it and stretched the selection with the hand;
   * a press on a link or a label dragged it or selected its words. Every
   * press pans now, and while it is held no selection starts and nothing is
   * dragged; a selection the press made anyway is dropped as the hand
   * moves and on release.
   */
  onPress(e) {
    if (!e.isTrusted || pageOwnsGesture(e) || e.button !== 0) return;
    if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const win = this.contentWindow;
    const vv = win?.visualViewport;
    if (!vv || vv.scale <= 1.001) return;
    if (!pannable(e)) return;
    // A press whose release no event told us about.
    if (this.press) this.endPress();
    e.preventDefault();
    this.press = {
      x: e.screenX,
      y: e.screenY,
      left: vv.pageLeft,
      top: vv.pageTop,
      panning: false,
      // A double or triple press has already selected its word by the time
      // it reaches us (CI run 48761129593): no selection is the press's own.
      selection: e.detail > 1 ? "" : selectionKey(win),
      noSelect: e.detail > 1,
    };
    if (this.press.noSelect) {
      this.sheet(NO_SELECT_SHEET, true);
      // The page's own handling of the press comes next: styled by then.
      win.document.documentElement?.getBoundingClientRect();
    }
    this.keepSelection(this.press);
    for (const type of PRESS_EVENTS) win.addEventListener(type, this, true);
  }

  onDrag(e) {
    const p = this.press;
    if (!p || !e.isTrusted) return;
    // The button came up where no event told us (outside every window).
    if (!(e.buttons & 1)) {
      this.endPress();
      return;
    }
    this.keepSelection(p);
    const dx = e.screenX - p.x;
    const dy = e.screenY - p.y;
    if (!p.panning) {
      if (!pastPanThreshold(dx, dy)) return;
      p.panning = true;
      this.sheet(GRABBING_SHEET, true);
    }
    e.preventDefault();
    const win = this.contentWindow;
    const vv = win?.visualViewport;
    const utils = win?.windowUtils;
    if (!vv || !utils) return;
    // The page's whole scroll range, the layout viewport's and the visual
    // viewport's within it (scrollMinX is below 0 on a right-to-left page).
    const root = win.document.documentElement;
    const minX = win.scrollMinX ?? 0;
    const minY = win.scrollMinY ?? 0;
    const maxX = win.scrollMaxX + (root?.clientWidth ?? vv.width) - vv.width;
    const maxY = win.scrollMaxY + (root?.clientHeight ?? vv.height) -
      vv.height;
    try {
      utils.scrollToVisual(
        panOffset(p.left, dx, vv.scale, minX, maxX),
        panOffset(p.top, dy, vv.scale, minY, maxY),
        utils.UPDATE_TYPE_MAIN_THREAD ?? 1,
        utils.SCROLL_MODE_INSTANT ?? 0,
      );
    } catch (_) {
      // No layout yet.
    }
  }

  onRelease(e) {
    const p = this.press;
    if (!p || !e.isTrusted || e.button !== 0) return;
    // A pan is not a click on what lay under the press.
    if (p.panning) {
      const win = this.contentWindow;
      const swallow = (click) => {
        click.preventDefault();
        click.stopPropagation();
      };
      win?.addEventListener("click", swallow, { capture: true, once: true });
      win?.setTimeout(() => win.removeEventListener("click", swallow, true), 0);
    }
    // A plain click drops a selection, as the page's own press would have;
    // a pan keeps the one it found and drops any it made.
    const win = this.contentWindow;
    if (!p.panning || selectionKey(win) !== p.selection) dropSelection(win);
    // The page's own handling of a double or triple release puts the word
    // back (CI run 48756647245): dropped again once it is done.
    if (p.noSelect) {
      try {
        win?.requestAnimationFrame(() => {
          if (!this.press && selectionKey(win) !== p.selection) {
            dropSelection(win);
          }
        });
      } catch (_) {
        // The page is going away.
      }
    }
    this.endPress();
  }

  /**
   * Drops a selection the held press made, now and once the page has
   * handled the event (before the next paint): a double or triple press
   * still selected its word as the hand moved (CI run 48753286508).
   */
  keepSelection(p) {
    const win = this.contentWindow;
    const drop = () => {
      if (this.press === p && selectionKey(win) !== p.selection) {
        dropSelection(win);
      }
    };
    drop();
    if (p.frame) return;
    try {
      p.frame = win.requestAnimationFrame(() => {
        p.frame = 0;
        drop();
      });
    } catch (_) {
      // The page is going away.
    }
  }

  endPress() {
    const win = this.contentWindow;
    if (this.press?.panning) this.sheet(GRABBING_SHEET, false);
    if (this.press?.noSelect) this.sheet(NO_SELECT_SHEET, false);
    this.press = null;
    for (const type of PRESS_EVENTS) {
      try {
        win?.removeEventListener(type, this, true);
      } catch (_) {
        // The page is going away.
      }
    }
  }

  sheet(uri, on) {
    try {
      const utils = this.contentWindow?.windowUtils;
      if (on) utils?.loadSheetUsingURIString(uri, utils.AGENT_SHEET);
      else utils?.removeSheetUsingURIString(uri, utils.AGENT_SHEET);
    } catch (_) {
      // The page is going away.
    }
  }

  didDestroy() {
    this.endPress();
    // A closed tab's glide asks nothing more of the window.
    this.stopGlide();
    this.stopHold();
    this.stopFullGlide();
  }
}

/**
 * The lines of one wheel notch: the smallest whole line step seen in this
 * process (Windows' "lines to scroll" setting; merged notches are larger).
 */
let smallestLines = Infinity;
function notchLines(e) {
  smallestLines = learnNotch(smallestLines, e.deltaY, e.deltaMode);
  return Number.isFinite(smallestLines) ? smallestLines : 3;
}

/** The pixels of one wheel notch: the smallest notch-sized pixel step seen. */
let smallestPixels = Infinity;
function notchPixels(e) {
  smallestPixels = learnPixelNotch(smallestPixels, e.deltaY, e.deltaMode);
  return Number.isFinite(smallestPixels) ? smallestPixels : NOTCH_PX;
}

/** The page's selection, as a string that changes when it does. */
function selectionKey(win) {
  try {
    const sel = win?.getSelection();
    if (!sel || sel.isCollapsed) return "";
    const r = sel.getRangeAt(0);
    return `${sel.rangeCount}:${r.startOffset}:${r.endOffset}:${sel}`;
  } catch (_) {
    return "";
  }
}

/** Drops the page's selection, if it has one. */
function dropSelection(win) {
  try {
    const sel = win?.getSelection();
    if (sel && !sel.isCollapsed) sel.removeAllRanges();
  } catch (_) {
    // The page is going away.
  }
}

/** Whether a press may pan the page: not on what keeps its own press. */
function pannable(e) {
  const element = (node) => node?.nodeType === 1 ? node : node?.parentElement;
  // Scroll bars are anonymous content: the retargeted target is the page.
  if (
    element(e.originalTarget)?.closest?.("scrollbar, scrollcorner, resizer")
  ) {
    return false;
  }
  const target = element(e.target);
  if (!target) return true;
  if (target.isContentEditable) return false;
  return !target.closest(PRESS_TARGETS);
}
