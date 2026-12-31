// SPDX-License-Identifier: MPL-2.0
//
// Detection rules of the deep sweep (hune/sweep.ts, docs/autotest.md): the
// script that reads what a window or a page draws (COLLECT), and the pure
// judgements made from it: text cut off or left untranslated, elements
// covering each other or leaving the window, contrast too low, elements
// that move on their own. hune/sweep_test.ts feeds them a planted defect
// and a healthy screen.

import { contrast } from "./qa-uxside.ts";
import type { Severity } from "./autotest-core.ts";

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** One element as drawn. */
export interface Item {
  /** Stable name: tag, id or classes, under the nearest ancestor with an id. */
  key: string;
  /** Its own text (text nodes, XUL label value), "" when it shows none. */
  text: string;
  box: Box;
  /** Where its text is drawn. */
  textBox: Box | null;
  /** The part of the box its ancestors let through, null when none. */
  seen: Box | null;
  control: boolean;
  disabled: boolean;
  /** "" in the page or window itself, else the overlay that holds it. */
  layer: string;
  /** In a menu or a panel: a window of its own, placed on the screen. */
  popup: boolean;
  /** An open menu or panel is drawn over its text: the screenshot shows that. */
  veiled: boolean;
  /** An ancestor scrolls it: being out of sight is not a defect. */
  scrolls: boolean;
  /** Its own box cuts its text: "ellipsis", "clip" or "" (not cut). */
  cut: "ellipsis" | "clip" | "";
  color: string;
  /** Opaque background found behind it, "" when it cannot be told. */
  background: string;
  fontPx: number;
  /** What a click on its centre would hit instead of it, "" for itself. */
  covered: string;
  /** Has a data-l10n-id and shows nothing at all. */
  emptyL10n: boolean;
  /** Holds what the user or a site wrote: titles, addresses, names. */
  user: boolean;
}

export interface Screenful {
  width: number;
  height: number;
  /** Width of the page's own scroll area, when wider than the window. */
  scrollWidth: number;
  /** "chrome": the window's interface; "content": a page. */
  scope: "chrome" | "content";
  rtl: boolean;
  items: Item[];
}

/** Marks what the sweep itself wrote as user data (titles, names). */
export const SEEDED = "Seeded";

/**
 * Where text is the user's or a site's, so cutting it with an ellipsis or
 * leaving it in another language is not a defect.
 */
export const USER_CONTENT = [
  ".tabbrowser-tab",
  ".urlbarView-row",
  "#urlbar-input",
  "#PlacesToolbarItems",
  ".bookmark-item",
  "#ctrlTab-panel",
  ".hune-ctrltab-title",
  "[data-user]",
].join(", ");

/**
 * `collect(win, userSelector)`: what `win` draws. Runs as a chrome script on
 * any browser window, and as a content script on a page.
 */
export const COLLECT = `(win, userSelector) => {
  const doc = win.document;
  const W = win.innerWidth, H = win.innerHeight;
  const styles = new Map();
  const css = (el) => {
    let s = styles.get(el);
    if (!s) { s = win.getComputedStyle(el); styles.set(el, s); }
    return s;
  };
  const shadowOf = (el) => el.openOrClosedShadowRoot || el.shadowRoot;
  // The tree as drawn: a slotted element is clipped and faded by the shadow
  // tree that shows it (a scrolling tab list).
  const up = (n) => n.assignedSlot || n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
  const within = (n, root) => { for (; n; n = up(n)) if (n === root) return true; return false; };
  const closestUp = (el, sel) => {
    for (let n = el; n; n = up(n)) if (n.matches && n.matches(sel)) return n;
    return null;
  };
  const all = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      all.push(el);
      const s = shadowOf(el);
      if (s) walk(s);
    }
  };
  walk(doc);

  const opacities = new Map();
  const opacity = (el) => {
    if (!el) return 1;
    let o = opacities.get(el);
    if (o === undefined) {
      o = parseFloat(css(el).opacity || "1") * opacity(up(el));
      opacities.set(el, o);
    }
    return o;
  };
  const box = (r) => ({ l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) });
  const simple = (el) => {
    if (el.id && !/\\d{3,}|[0-9a-f]{8}-/.test(el.id)) return "#" + el.id;
    const classes = [...el.classList].filter((c) => !/\\d/.test(c)).slice(0, 2).join(".");
    const l10n = el.getAttribute("data-l10n-id") || el.getAttribute("data-i18n");
    return el.localName + (classes ? "." + classes : "") + (l10n ? "[" + l10n + "]" : "");
  };
  const keyOf = (el) => {
    const own = simple(el);
    if (own.startsWith("#")) return own;
    for (let n = up(el); n; n = up(n)) {
      const s = simple(n);
      if (s.startsWith("#")) return s + " " + own;
    }
    const p = up(el);
    return (p ? simple(p) + " " : "") + own;
  };
  const OVERLAY = "panel, menupopup, tooltip, dialog, [role=dialog], [role=alertdialog], #hune-toast, " +
    "[id^=hune-][id$=-card], .urlbarView, [id^=hune-][id$=-backdrop], [id^=hune-][id$=-layer], #hune-folder-editor, form.hsc-card, .hune-overlay, .hui-list";
  const layers = new Map();
  const layerOf = (el) => {
    if (!el) return "";
    let l = layers.get(el);
    if (l !== undefined) return l;
    const s = css(el);
    if (el.matches(OVERLAY) || s.position === "fixed" || s.position === "sticky") l = keyOf(el);
    else l = layerOf(up(el));
    layers.set(el, l);
    return l;
  };
  const clipping = (s) => s.overflowX !== "visible" || s.overflowY !== "visible";
  const scrollish = (el, s) => /auto|scroll/.test(s.overflowX + s.overflowY) ||
    el.localName === "scrollbox" || el.localName === "arrowscrollbox";
  const CONTROL = "button, toolbarbutton, menuitem, menu, input, select, textarea, a[href], summary, " +
    "[role=button], [role=switch], [role=checkbox], [role=tab], [role=menuitem], [role=option], [role=link], .tabbrowser-tab";

  const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas").getContext("2d");
  const veils = all.filter((e) => (e.localName === "menupopup" || e.localName === "panel") && e.state === "open")
    .map((e) => e.getBoundingClientRect());
  const items = [];
  for (const el of all) {
    if (!el.getBoundingClientRect) continue;
    const r = el.getBoundingClientRect();
    const xul = el.namespaceURI && el.namespaceURI.includes("there.is.only.xul");
    let text = "";
    for (const n of el.childNodes) if (n.nodeType === 3) text += n.textContent;
    text = text.replace(/\\s+/g, " ").trim();
    const xulValue = xul && el.localName === "label" && el.getAttribute("value");
    if (!text && xulValue) text = el.getAttribute("value").trim();
    if (el.localName === "style" || el.localName === "script" || el.localName === "title" || el.localName === "option") continue;
    if (el.closest("svg") && el.localName !== "svg") continue;
    const control = el.matches(CONTROL);
    const l10n = !!el.getAttribute("data-l10n-id");
    const leaf = !el.firstElementChild && !shadowOf(el);
    const input = el.localName === "input" || el.localName === "textarea";
    if (!text && !control && !(l10n && leaf && !xul && el.localName !== "img" && el.localName !== "link" && el.localName !== "meta")) continue;
    if (r.width < 2 || r.height < 2) continue;
    const s = css(el);
    if (s.visibility !== "visible" || opacity(el) < 0.15) continue;
    if (el.checkVisibility && !el.checkVisibility()) continue;
    if (closestUp(el, "[aria-hidden=true], [inert]")) continue;
    const layer = layerOf(el);
    const popup = closestUp(el, "panel, menupopup, tooltip");
    if (popup && popup.state && popup.state !== "open") continue;
    // Wholly off the window: put away on purpose (compact sidebar, skip link).
    if (!popup && (r.right <= 1 || r.bottom <= 1 || r.left >= W - 1 || r.top >= H - 1)) continue;

    let seen = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    let scrolls = false;
    for (let n = up(el); n && seen; n = up(n)) {
      if (n === doc.documentElement || n === doc.body) continue;
      const ns = css(n);
      if (scrollish(n, ns)) scrolls = true;
      if (!clipping(ns)) continue;
      const q = n.getBoundingClientRect();
      if (!q.width && !q.height) continue;
      seen = {
        left: ns.overflowX === "visible" ? seen.left : Math.max(seen.left, q.left),
        top: ns.overflowY === "visible" ? seen.top : Math.max(seen.top, q.top),
        right: ns.overflowX === "visible" ? seen.right : Math.min(seen.right, q.right),
        bottom: ns.overflowY === "visible" ? seen.bottom : Math.min(seen.bottom, q.bottom),
      };
      if (seen.right - seen.left < 1 || seen.bottom - seen.top < 1) seen = null;
    }
    // Nothing of it shows: a collapsed bar, a list scrolled elsewhere.
    if (!seen) continue;

    let textBox = null;
    let cut = "";
    if (text) {
      const range = doc.createRange();
      range.selectNodeContents(el);
      const q = range.getBoundingClientRect();
      textBox = q.width && q.height ? box(q) : box(r);
      const hides = /hidden|clip/.test(s.overflowX) || s.textOverflow === "ellipsis";
      const ellipsis = s.textOverflow === "ellipsis" || el.getAttribute("crop");
      if (xulValue) {
        canvas.font = s.font || (s.fontSize + " " + s.fontFamily);
        if (canvas.measureText(text).width > r.width + 2) cut = el.getAttribute("crop") || s.textOverflow === "ellipsis" ? "ellipsis" : "clip";
      } else if (hides && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 4) {
        cut = ellipsis ? "ellipsis" : "clip";
      } else if (/hidden|clip/.test(s.overflowY) && el.clientHeight > 4 && el.scrollHeight > el.clientHeight + Math.max(3, parseFloat(s.fontSize) / 2)) {
        cut = s.webkitLineClamp && s.webkitLineClamp !== "none" ? "ellipsis" : "clip";
      }
    }
    let covered = "";
    if (control && !el.disabled && s.pointerEvents !== "none") {
      const x = (Math.max(r.left, seen ? seen.left : r.left) + Math.min(r.right, seen ? seen.right : r.right)) / 2;
      const y = (Math.max(r.top, seen ? seen.top : r.top) + Math.min(r.bottom, seen ? seen.bottom : r.bottom)) / 2;
      if (x >= 0 && y >= 0 && x < W && y < H && !popup) {
        const hit = doc.elementFromPoint(x, y);
        if (hit && !within(hit, el) && !within(el, hit)) {
          const label = closestUp(hit, "label");
          const overlay = closestUp(hit, OVERLAY);
          const stuck = layerOf(hit) !== "" && layerOf(hit) !== layer && scrolls;
          if (!(label && (label.control === el || within(el, label))) && !overlay && !stuck) covered = keyOf(hit);
        }
      }
    }
    // Slotted text is painted with the style of the shadow tree that shows
    // it (moz-button's own label), not its host's.
    const first = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    const painter = (first && first.assignedSlot) || el;
    let background = "";
    for (let n = painter; n; n = up(n)) {
      const ns = css(n);
      if (ns.backgroundImage !== "none") break;
      const m = /rgba?\\(([^)]+)\\)/.exec(ns.backgroundColor);
      const a = m ? (m[1].split(",")[3] === undefined ? 1 : parseFloat(m[1].split(",")[3])) : 0;
      if (a >= 0.99) { background = ns.backgroundColor; break; }
      if (a > 0.02) break;
    }
    const visibleText = text || el.getAttribute("label") || el.getAttribute("aria-label") || el.getAttribute("title") ||
      el.getAttribute("placeholder") || el.textContent.trim() || el.getAttribute("value") || "";
    items.push({
      key: keyOf(el),
      text: text.slice(0, 200),
      box: box(r),
      textBox,
      seen: seen ? { l: Math.round(seen.left), t: Math.round(seen.top), r: Math.round(seen.right), b: Math.round(seen.bottom) } : null,
      control,
      disabled: !!(el.disabled || closestUp(el, "[disabled]:not([disabled=false]), [aria-disabled=true]")),
      layer,
      popup: !!popup,
      veiled: !popup && veils.some((v) => {
        const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
        return x >= v.left && x <= v.right && y >= v.top && y <= v.bottom;
      }),
      scrolls,
      cut,
      color: css(painter).color,
      background,
      fontPx: parseFloat(s.fontSize),
      covered,
      emptyL10n: l10n && leaf && !input && !xul && !visibleText && el.localName !== "img",
      user: !!(userSelector && closestUp(el, userSelector)),
    });
  }
  const root = doc.scrollingElement || doc.documentElement;
  return {
    width: W,
    height: H,
    scrollWidth: root.scrollWidth > root.clientWidth + 2 ? root.scrollWidth : 0,
    scope: doc.documentElement.localName === "html" && doc.getElementById("main-window") === null && !doc.getElementById("tabbrowser-tabs") ? "content" : "chrome",
    rtl: css(doc.documentElement).direction === "rtl",
    items,
  };
}`;

// ---------------------------------------------------------------------------
// Judgements

export interface Defect {
  rule: string;
  /** The element (or pair) at fault: what findings are deduplicated by. */
  key: string;
  what: string;
  detail: string;
  severity: Severity;
  /** Where to draw on the screenshot. */
  box: Box | null;
}

const area = (b: Box) => Math.max(0, b.r - b.l) * Math.max(0, b.b - b.t);
const cross = (a: Box, b: Box): Box => ({
  l: Math.max(a.l, b.l),
  t: Math.max(a.t, b.t),
  r: Math.min(a.r, b.r),
  b: Math.min(a.b, b.b),
});
const isUser = (i: Item) =>
  i.user || i.text.includes(SEEDED) ||
  /:\/\/|^about:|127\.0\.0\.1|localhost|[\w-]+\.(example|com|org|net|app)\b/i
    .test(
      i.text,
    );

const defect = (
  rule: string,
  i: Item,
  what: string,
  detail: string,
  severity: Severity,
): Defect => ({ rule, key: i.key, what, detail, severity, box: i.box });

export function cutText(s: Screenful): Defect[] {
  const out: Defect[] = [];
  for (const i of s.items) {
    if (!i.text || isUser(i)) continue;
    if (i.cut) {
      out.push(defect(
        "cut-text",
        i,
        `text cut off in ${i.key}`,
        `"${i.text}" (${
          i.cut === "ellipsis" ? "ends in an ellipsis" : "cut with no mark"
        })`,
        i.cut === "clip" ? "visible bug" : "cosmetic",
      ));
    } else if (i.control && i.textBox && i.textBox.r - i.textBox.l > 0) {
      const over = Math.max(i.textBox.r - i.box.r, i.box.l - i.textBox.l);
      if (over > 3) {
        out.push(defect(
          "text-spills",
          i,
          `text runs out of ${i.key}`,
          `"${i.text}" goes ${over} px past its control`,
          "visible bug",
        ));
      }
    }
  }
  return out;
}

/** Latin words that stay as they are in every language. */
const KEPT =
  /\b(public license|hune|ublock|origin|firefox|gecko|mozilla|floorp|github|windows|linux|macos|google|chrome|chromium|edge|brave|zen|opera|vivaldi|arc|duckduckgo|bing|qwant|ecosia|startpage|kagi|wikipedia|youtube|ctrl|shift|alt|esc|tab|enter|mica|webgl|webgpu|widevine|csv|json|pdf|url|https?|dns|mib?|gib?|kib?|[mgk]b|mpl|cpu|gpu|ram)\b/gi;

/** What shows when a string is missing or a value was not filled in. */
const RAW =
  /\{\s*\$|\[object \w+\]|\bundefined\b|\bNaN\b|__MSG_|^null$|^(hune|floorp|workspaces)(-[a-z0-9]+){2,}$/;

/** English words no German, Russian or Arabic sentence holds. */
const ENGLISH =
  /\b(the|your|with|and|this|that|from|when|open|close|are|not|you)\b/i;

export function untranslated(s: Screenful, lang: string): Defect[] {
  const out: Defect[] = [];
  const base = lang.split("-")[0];
  for (const i of s.items) {
    if (i.emptyL10n) {
      out.push(
        defect(
          "no-text",
          i,
          `${i.key} shows nothing where a string is expected`,
          "",
          "visible bug",
        ),
      );
      continue;
    }
    if (!i.text) continue;
    if (RAW.test(i.text) && !i.user && !i.text.includes(SEEDED)) {
      out.push(
        defect(
          "raw-text",
          i,
          `a raw key or empty value shows in ${i.key}`,
          `"${i.text}"`,
          "visible bug",
        ),
      );
      continue;
    }
    if (base === "en" || isUser(i)) continue;
    const rest = i.text.replace(KEPT, " ");
    const words = rest.match(/[A-Za-z]{3,}/g) ?? [];
    const native = base === "ru"
      ? /\p{Script=Cyrillic}/u.test(i.text)
      : base === "ar"
      ? /\p{Script=Arabic}/u.test(i.text)
      : null;
    const english = native === null
      ? words.length >= 3 &&
        (rest.match(new RegExp(ENGLISH, "gi"))?.length ?? 0) >=
          2
      : !native && words.length >= 2;
    if (english) {
      out.push(
        defect(
          "untranslated",
          i,
          `English text left in ${i.key} (${base})`,
          `"${i.text}"`,
          "visible bug",
        ),
      );
    }
  }
  return out;
}

/** Controls and texts past the window, or cut by a box that does not scroll. */
export function outside(s: Screenful): Defect[] {
  const out: Defect[] = [];
  if (s.scope === "content" && s.scrollWidth) {
    out.push({
      rule: "scrolls-sideways",
      key: "page",
      what: "the page scrolls sideways",
      detail: `${s.scrollWidth} px wide in a ${s.width} px window`,
      severity: "visible bug",
      box: null,
    });
  }
  for (const i of s.items) {
    if ((!i.control && !i.text) || i.popup) continue;
    const sideways = i.box.l < -2 || i.box.r > s.width + 2;
    // A page scrolls down: only the window's own interface must fit it.
    const vertically = s.scope === "chrome" &&
      (i.box.t < -2 || i.box.b > s.height + 2);
    if (!i.scrolls && (sideways || vertically)) {
      out.push(defect(
        "off-window",
        i,
        `${i.key} goes past the window`,
        `${i.box.l},${i.box.t} to ${i.box.r},${i.box.b} in ${s.width}x${s.height}`,
        "visible bug",
      ));
    } else if (i.control && !i.scrolls) {
      const inView = cross(i.box, { l: 0, t: 0, r: s.width, b: s.height });
      const share = i.seen ? area(cross(i.seen, inView)) / area(inView) : 0;
      if (area(inView) > 0 && share < 0.7) {
        out.push(defect(
          "cut-control",
          i,
          `${i.key} is cut by the box that holds it`,
          `${Math.round(share * 100)} % of it can be seen`,
          "visible bug",
        ));
      }
    }
  }
  return out;
}

/** A control under something else, or two texts drawn over each other. */
export function overlaps(s: Screenful): Defect[] {
  const out: Defect[] = [];
  for (const i of s.items) {
    if (i.covered && !i.disabled) {
      out.push(defect(
        "covered",
        i,
        `${i.key} is covered by ${i.covered}`,
        i.text ? `"${i.text}"` : "",
        "visible bug",
      ));
    }
  }
  const texts = s.items.filter((i) => i.textBox && i.text && i.seen);
  for (let a = 0; a < texts.length; a++) {
    for (let b = a + 1; b < texts.length; b++) {
      const x = texts[a], y = texts[b];
      if (x.layer !== y.layer || x.key === y.key) continue;
      const p = cross(x.textBox!, x.seen!), q = cross(y.textBox!, y.seen!);
      const both = cross(p, q);
      if (both.r - both.l < 4 || both.b - both.t < 4) continue;
      const small = Math.min(area(p), area(q));
      if (small <= 0 || area(both) / small < 0.3) continue;
      // One text box holding the other whole is a parent around its child.
      if (contains(x.box, y.box) || contains(y.box, x.box)) continue;
      out.push({
        rule: "text-over-text",
        key: `${x.key} + ${y.key}`,
        what: `two texts over each other: ${x.key} and ${y.key}`,
        detail: `"${x.text}" and "${y.text}"`,
        severity: "visible bug",
        box: both,
      });
    }
  }
  return out;
}

const contains = (a: Box, b: Box) =>
  a.l <= b.l + 1 && a.t <= b.t + 1 && a.r >= b.r - 1 && a.b >= b.b - 1;

/** "rgb(a)(r, g, b[, a])" as [r, g, b, a]. */
export function parseRgb(v: string): number[] | null {
  const m = /^rgba?\(([^)]+)\)$/.exec(v.trim());
  if (!m) return null;
  const n = m[1].split(/[,/ ]+/).filter(Boolean).map(Number);
  if (n.length < 3 || n.some(Number.isNaN)) return null;
  return [n[0], n[1], n[2], n[3] ?? 1];
}

/** A screenshot, or what of it the rule needs. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

/**
 * The colour most of `b` is painted in (the background behind a text), null
 * when no colour holds 45 % of it: a picture, a gradient.
 */
export function dominant(img: Pixels, b: Box): number[] | null {
  const l = Math.max(0, Math.floor(b.l)), t = Math.max(0, Math.floor(b.t));
  const r = Math.min(img.width, Math.ceil(b.r)),
    bottom = Math.min(img.height, Math.ceil(b.b));
  if (r - l < 3 || bottom - t < 3) return null;
  const step = Math.max(
    1,
    Math.floor(Math.sqrt((r - l) * (bottom - t) / 3000)),
  );
  const buckets = new Map<number, number[]>();
  let total = 0;
  for (let y = t; y < bottom; y += step) {
    for (let x = l; x < r; x += step) {
      const o = (y * img.width + x) * 4;
      const [cr, cg, cb] = [img.data[o], img.data[o + 1], img.data[o + 2]];
      const k = ((cr >> 3) << 10) | ((cg >> 3) << 5) | (cb >> 3);
      const sum = buckets.get(k) ?? [0, 0, 0, 0];
      sum[0] += cr;
      sum[1] += cg;
      sum[2] += cb;
      sum[3]++;
      buckets.set(k, sum);
      total++;
    }
  }
  const top = [...buckets.values()].sort((a, c) => c[3] - a[3])[0];
  if (!top || top[3] / total < 0.45) return null;
  return [top[0] / top[3], top[1] / top[3], top[2] / top[3]].map(Math.round);
}

/** Below this a text is hard to read at any size (WCAG's floor for large). */
export const MIN_CONTRAST = 3;

export function lowContrast(
  s: Screenful,
  pixels?: { img: Pixels; scale: number; dx: number; dy: number },
): Defect[] {
  const out: Defect[] = [];
  for (const i of s.items) {
    if (!i.text || i.disabled || i.veiled || !i.textBox || !i.seen) continue;
    // Only letters and digits: an icon glyph or a separator is not read.
    if (!/[\p{L}\p{N}]{2}/u.test(i.text)) continue;
    const fg = parseRgb(i.color);
    if (!fg || fg[3] < 0.05) continue;
    let bg: number[] | null = null;
    if (pixels && !i.popup) {
      const b = cross(i.textBox, i.seen);
      bg = dominant(pixels.img, {
        l: (b.l + pixels.dx) * pixels.scale,
        t: (b.t + pixels.dy) * pixels.scale,
        r: (b.r + pixels.dx) * pixels.scale,
        b: (b.b + pixels.dy) * pixels.scale,
      });
    } else {
      bg = parseRgb(i.background)?.slice(0, 3) ?? null;
    }
    if (!bg) continue;
    const drawn = [0, 1, 2].map((c) => fg[c] * fg[3] + bg![c] * (1 - fg[3]));
    const ratio = contrast(drawn, bg);
    if (ratio >= MIN_CONTRAST) continue;
    out.push(defect(
      "contrast",
      i,
      `text hard to read in ${i.key}`,
      `"${i.text}": contrast ${ratio.toFixed(2)}:1 (${i.color} on rgb(${
        bg.join(", ")
      }))`,
      ratio < 2 ? "visible bug" : "cosmetic",
    ));
  }
  return out;
}

/** What animates on purpose. */
const ANIMATED =
  /spinner|throbber|progress|loading|gust|star|video|canvas|marquee|caret|connecting|shimmer|pulse/i;

/**
 * Elements that moved or blinked between samples of a screen nobody
 * touched.
 */
export function moving(samples: Screenful[]): Defect[] {
  if (samples.length < 2) return [];
  const index = (s: Screenful) => {
    const seen = new Map<string, number>();
    const map = new Map<string, Item>();
    for (const i of s.items) {
      const n = seen.get(i.key) ?? 0;
      seen.set(i.key, n + 1);
      map.set(`${i.key}#${n}`, i);
    }
    return map;
  };
  const maps = samples.map(index);
  const out = new Map<string, Defect>();
  for (const [id, first] of maps[0]) {
    if (ANIMATED.test(first.key)) continue;
    const there = maps.map((m) => m.get(id));
    const gone = there.findIndex((x) => !x);
    if (gone > 0 && there.slice(gone + 1).some(Boolean)) {
      out.set(
        first.key,
        defect(
          "flickers",
          first,
          `${first.key} disappears and comes back`,
          first.text,
          "visible bug",
        ),
      );
      continue;
    }
    for (let k = 1; k < there.length; k++) {
      const a = there[k - 1], b = there[k];
      if (!a || !b) continue;
      const shift = Math.max(
        Math.abs(a.box.l - b.box.l),
        Math.abs(a.box.t - b.box.t),
        Math.abs(a.box.r - b.box.r),
        Math.abs(a.box.b - b.box.b),
      );
      if (shift > 1) {
        out.set(
          first.key,
          defect(
            "moves",
            first,
            `${first.key} moves on its own`,
            `${shift} px between two looks: ${JSON.stringify(a.box)} then ${
              JSON.stringify(b.box)
            }`,
            "visible bug",
          ),
        );
        break;
      }
    }
  }
  return [...out.values()];
}

/** Every rule of one screen, one defect per rule and element. */
export function judge(
  samples: Screenful[],
  opts: {
    lang: string;
    pixels?: { img: Pixels; scale: number; dx: number; dy: number };
  },
): Defect[] {
  if (!samples.length) return [];
  const s = samples[samples.length - 1];
  const all = [
    ...cutText(s),
    ...untranslated(s, opts.lang),
    ...outside(s),
    ...overlaps(s),
    ...lowContrast(s, opts.pixels),
    ...moving(samples),
  ];
  const seen = new Set<string>();
  return all.filter((d) => {
    const k = `${d.rule}/${d.key}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/** Where two state signatures differ: empty when an action changed nothing. */
export function changes(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  return Object.keys({ ...before, ...after }).filter((k) =>
    JSON.stringify(before[k]) !== JSON.stringify(after[k])
  );
}
