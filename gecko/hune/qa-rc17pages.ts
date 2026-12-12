// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of RC16 (RC17, pages). Each
// check measures what he saw.
//   rc17-space-picker     the space card's colour: for Plain and Background a
//                         visual picker (the gradient's colour wheel and a
//                         brightness slider) where the hex field shows, kept
//                         in step with the hex field, the swatches and the
//                         preview; dragged with the mouse, moved with the
//                         keys, day and night, right to left; the card fits
//                         a 1440 x 900 window with no scroll
//   rc17-history-panel    the main menu's History submenu with many pages:
//                         the list reaches the footer, no row cut at rest,
//                         the last row whole at the scroll's end; the
//                         History page and Settings reach their bottom
//   rc17-default-bookmarks  a new profile started three times holds no
//                         bookmark; a Firefox profile imported brings the
//                         user's bookmarks but not Firefox's untouched
//                         default set, and restarts add nothing
//   rc17-site-panel       the shield's site panel (https, http with trackers
//                         blocked and a long name, the trackers' list, an
//                         about: page), day and night, right to left: shots
//                         of the screen and no clipped text

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { FIREFOX, openWelcome, plant, unplant } from "./qa-onboarding.ts";
import { activate, screenPng } from "./qa-rc14.ts";
import { realPointer } from "./qa-sidebar.ts";

type M = Session["m"];

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "intl.locale.requested": "en-US",
};

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc17-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

/** The screen under a chrome rectangle (CSS px of the screen), as a named shot. */
async function screenShot(
  rect: { x: number; y: number; w: number; h: number; dpr: number },
  name: string,
): Promise<string> {
  try {
    const k = rect.dpr;
    const file = await screenPng(
      Math.round(rect.x * k),
      Math.round(rect.y * k),
      Math.max(1, Math.round(rect.w * k)),
      Math.max(1, Math.round(rect.h * k)),
    );
    const to = path.join(OUT, "shots", `rc17-${name}.png`);
    await Deno.rename(file, to);
    return path.basename(to);
  } catch (e) {
    return `no shot: ${e instanceof Error ? e.message : e}`;
  }
}

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

/** Real mouse: down at (x, y), through the points, up at the last one. */
async function mouseDrag(
  m: M,
  points: { x: number; y: number }[],
): Promise<void> {
  const [first, ...rest] = points;
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: [
        {
          type: "pointerMove",
          x: Math.round(first.x),
          y: Math.round(first.y),
          origin: "viewport",
        },
        { type: "pointerDown", button: 0 },
        ...rest.map((p) => ({
          type: "pointerMove",
          x: Math.round(p.x),
          y: Math.round(p.y),
          origin: "viewport",
          duration: 40,
        })),
        { type: "pointerUp", button: 0 },
      ],
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
  await sleep(250);
}

/** Real keys, pressed one after the other. */
async function keys(m: M, list: string[]): Promise<void> {
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "key",
      id: "kb",
      actions: list.flatMap((k) => [
        { type: "keyDown", value: k },
        { type: "keyUp", value: k },
      ]),
    }],
  });
  await m.send("WebDriver:ReleaseActions", {});
  await sleep(250);
}

const ARROW_LEFT = "";
const ARROW_RIGHT = "";

function hsvValue(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  if (!/^#[0-9a-f]{6}$/i.test(hex) || Number.isNaN(n)) return -1;
  return Math.max(n >> 16 & 255, n >> 8 & 255, n & 255) / 255;
}

// ------------------------------------------------------------ 1 picker

/** Opens the space card of the selected space (as rc14-space-wheel does). */
const OPEN_CARD = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
    await wait(500);
    let c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
    if (!c) {
      const menu = document.getElementById("hune-spaces-menu");
      const shown = new Promise((ok) => menu.addEventListener("popupshown", ok, { once: true }));
      document.querySelector("#hune-spaces .hune-spaces-name")?.click();
      await Promise.race([shown, wait(3000)]);
      document.getElementById("hune-spaces-edit")?.doCommand();
      menu.hidePopup();
      await wait(500);
      c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
    }
    return !!c;
  })();`;

/** What the colour section shows, read in the chrome window. */
const PICKER_READ = `
  const c = document.querySelector("#hune-space-card:not(.closing) .hsc-card");
  if (!c) return null;
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } : null; };
  const wheel = c.querySelector(".hsc-wheel");
  const hex = c.querySelector(".hsc-hex");
  const value = c.querySelector(".hsc-value");
  const dots = [...c.querySelectorAll(".hsc-stop")].filter((b) => !b.hidden && b.getClientRects().length);
  const pressed = dots.find((b) => b.getAttribute("aria-pressed") === "true") ?? dots[0];
  const pv = c.querySelector(".hsc-preview");
  const custom = c.querySelector(".hsc-color-custom");
  const card = r(c);
  return {
    kind: c.querySelector(".hsc-seg [aria-checked='true']")?.dataset.key ?? "",
    wheel: r(wheel), hexShown: !!r(hex), hex: hex?.value ?? "",
    value: value && r(value) ? { v: Number(value.value), label: value.getAttribute("aria-label") ?? "", min: value.min, max: value.max, rect: r(value) } : null,
    dot: pressed && r(pressed) ? { x: r(pressed).l + r(pressed).w / 2, y: r(pressed).t + r(pressed).h / 2, swatch: pressed.style.getPropertyValue("--swatch") } : null,
    dots: dots.length,
    color: c.style.getPropertyValue("--hsc-color"),
    ink: pv?.style.getPropertyValue("--pv-ink") ?? "",
    customSwatch: custom?.style.getPropertyValue("--swatch") ?? "",
    customChecked: custom?.getAttribute("aria-checked"),
    card, view: { w: innerWidth, h: innerHeight },
    scroll: { sh: c.scrollHeight, ch: c.clientHeight, sw: c.scrollWidth, cw: c.clientWidth },
    focused: document.activeElement?.className ?? "",
  };`;

interface PickerRead {
  kind: string;
  wheel:
    | { l: number; t: number; r: number; b: number; w: number; h: number }
    | null;
  hexShown: boolean;
  hex: string;
  value: { v: number; label: string; min: string; max: string } | null;
  dot: { x: number; y: number; swatch: string } | null;
  dots: number;
  color: string;
  ink: string;
  customSwatch: string;
  customChecked: string | null;
  card:
    | { l: number; t: number; r: number; b: number; w: number; h: number }
    | null;
  view: { w: number; h: number };
  scroll: { sh: number; ch: number; sw: number; cw: number };
  focused: string;
}

/** What is wrong with the picker read after a step (pure, unit-tested). */
export function pickerFaults(tag: string, p: PickerRead | null): string[] {
  if (!p) return [`${tag}: the card is not open`];
  const out: string[] = [];
  if (!p.wheel || p.wheel.w < 120 || Math.abs(p.wheel.w - p.wheel.h) > 1) {
    out.push(`${tag}: no colour wheel beside the hex field`);
  }
  if (!p.hexShown) out.push(`${tag}: the hex field is not shown`);
  if (!p.value) out.push(`${tag}: no brightness slider`);
  else if (!p.value.label) {
    out.push(`${tag}: the brightness slider has no name`);
  }
  if (p.card) {
    if (p.card.t < -0.5 || p.card.b > p.view.h + 0.5) {
      out.push(
        `${tag}: the card goes past the window (${Math.round(p.card.t)}..${
          Math.round(p.card.b)
        } of ${p.view.h})`,
      );
    }
    if (p.scroll.sh > p.scroll.ch + 1) {
      out.push(`${tag}: the card scrolls (${p.scroll.sh} > ${p.scroll.ch})`);
    }
    if (p.scroll.sw > p.scroll.cw + 1) {
      out.push(`${tag}: the card is wider than its box`);
    }
  }
  return out;
}

/** The picker in step: hex field, dot, swatch, card colour and slider agree. */
export function syncFaults(tag: string, p: PickerRead | null): string[] {
  if (!p) return [];
  const out: string[] = [];
  const hex = p.hex.toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(hex)) {
    return [`${tag}: the hex field holds ${p.hex}`];
  }
  if (p.color.toUpperCase() !== hex) {
    out.push(`${tag}: the card's colour ${p.color} is not the hex ${hex}`);
  }
  if (p.dot && p.dot.swatch.toUpperCase() !== hex) {
    out.push(`${tag}: the wheel's dot is ${p.dot.swatch}, the hex ${hex}`);
  }
  if (p.customSwatch && p.customSwatch.toUpperCase() !== hex) {
    out.push(`${tag}: the custom swatch is ${p.customSwatch}, the hex ${hex}`);
  }
  if (p.value && Math.abs(p.value.v - Math.round(hsvValue(hex) * 100)) > 1) {
    out.push(
      `${tag}: the brightness slider says ${p.value.v}, the hex ${
        Math.round(hsvValue(hex) * 100)
      }`,
    );
  }
  return out;
}

export async function checkRc17SpacePicker(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc17-space-picker",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "browser-features/chrome/common/hune-spaces/dialog.ts",
      ),
    );
  for (const mode of ["night", "day"]) {
    const s = await start(bin, {
      prefs: { ...QUIET, "hune.theme.mode": mode },
    });
    const { m } = s;
    const run: Record<string, unknown> = {};
    d[mode] = run;
    try {
      await sleep(3500);
      if (!await chrome<boolean>(m, OPEN_CARD)) {
        fail(`${mode}: the space card did not open`, run);
        continue;
      }
      const read = () => chrome<PickerRead | null>(m, PICKER_READ);
      // Plain, a free colour: the swatch that opens the hex field.
      await chrome(
        m,
        `const c = document.querySelector("#hune-space-card .hsc-card");
         c.querySelector('.hsc-seg [data-key="plain"]').click(); return true;`,
      );
      await sleep(250);
      await chrome(
        m,
        `document.querySelector("#hune-space-card .hsc-color-custom").click(); return true;`,
      );
      await sleep(300);
      const open = await read();
      run.open = open;
      await shot(m, `picker-plain-${mode}`);
      for (const x of pickerFaults(`${mode} plain`, open)) fail(x, open);
      if (!open?.wheel) continue;

      // A drag on the wheel, with the mouse: right and up of the centre.
      const w = open.wheel;
      const cx = w.l + w.w / 2, cy = w.t + w.h / 2, R = w.w / 2;
      const to = { x: cx + 0.62 * R, y: cy - 0.3 * R };
      await mouseDrag(m, [
        { x: cx - 0.5 * R, y: cy + 0.2 * R },
        { x: cx, y: cy - 0.1 * R },
        to,
      ]);
      const dragged = await read();
      run.dragged = { to, read: dragged };
      if (
        !dragged?.dot ||
        Math.hypot(dragged.dot.x - to.x, dragged.dot.y - to.y) > 6
      ) {
        fail(
          `${mode}: the dot does not follow a drag on the wheel`,
          run.dragged,
        );
      }
      if (dragged?.hex === open.hex) {
        fail(
          `${mode}: a drag on the wheel does not change the hex`,
          run.dragged,
        );
      }
      for (const x of syncFaults(`${mode} after a drag`, dragged)) {
        fail(x, dragged);
      }

      // The keyboard: the slider focused, ten presses to the left darken.
      await chrome(
        m,
        `document.querySelector("#hune-space-card .hsc-value")?.focus(); return true;`,
      );
      await keys(m, Array(10).fill(ARROW_LEFT));
      const darker = await read();
      run.darker = darker;
      if (
        !darker?.value || !dragged?.value ||
        darker.value.v >= dragged.value.v ||
        hsvValue(darker.hex) >= hsvValue(dragged.hex)
      ) {
        fail(`${mode}: the arrow keys on the brightness slider do not darken`, {
          before: dragged?.hex,
          after: darker?.hex,
          slider: [dragged?.value?.v, darker?.value?.v],
          focused: darker?.focused,
        });
      }
      for (const x of syncFaults(`${mode} after the keys`, darker)) {
        fail(x, darker);
      }
      // The keys on the wheel's dot keep the brightness.
      await chrome(
        m,
        `document.querySelector("#hune-space-card .hsc-stop:not([hidden])")?.focus(); return true;`,
      );
      await keys(m, [ARROW_RIGHT, ARROW_RIGHT]);
      const turned = await read();
      run.turned = turned;
      if (
        turned && darker &&
        Math.abs(hsvValue(turned.hex) - hsvValue(darker.hex)) > 0.02
      ) {
        fail(`${mode}: moving the dot with the keys loses the brightness`, {
          darker: darker.hex,
          turned: turned.hex,
        });
      }

      // A hex typed: the dot and the slider follow.
      await chrome(
        m,
        `const i = document.querySelector("#hune-space-card .hsc-hex");
         i.focus(); i.value = "#2A5DB0"; i.dispatchEvent(new Event("input", { bubbles: true })); return true;`,
      );
      await sleep(250);
      const typed = await read();
      run.typed = typed;
      for (const x of syncFaults(`${mode} after a typed hex`, typed)) {
        fail(x, typed);
      }
      await shot(m, `picker-typed-${mode}`);

      // Background (no theme): the same picker.
      await chrome(
        m,
        `document.querySelector('#hune-space-card .hsc-seg [data-key="none"]').click(); return true;`,
      );
      await sleep(300);
      const none = await read();
      run.none = none;
      for (const x of pickerFaults(`${mode} background`, none)) fail(x, none);

      // Gradient: the wheel was there; the slider joins it.
      await chrome(
        m,
        `document.querySelector('#hune-space-card .hsc-seg [data-key="gradient"]').click(); return true;`,
      );
      await sleep(300);
      const gradient = await read();
      run.gradient = gradient;
      for (const x of pickerFaults(`${mode} gradient`, gradient)) {
        fail(x, gradient);
      }
      if (gradient && gradient.dots < 2) {
        fail(`${mode}: the gradient lost its dots`, gradient);
      }
      await shot(m, `picker-gradient-${mode}`);

      // Right to left: the picker stays inside the card.
      await chrome(
        m,
        `const c = document.querySelector("#hune-space-card .hsc-card");
         c.querySelector('.hsc-seg [data-key="plain"]').click();
         c.style.direction = "rtl"; return true;`,
      );
      await sleep(300);
      const rtl = await chrome<Record<string, unknown> | null>(
        m,
        `const c = document.querySelector("#hune-space-card .hsc-card");
         const cr = c.getBoundingClientRect();
         const out = [...c.querySelectorAll(".hsc-wheel, .hsc-value, .hsc-hex")].filter((e) => e.getClientRects().length)
           .map((e) => { const b = e.getBoundingClientRect(); return { e: e.className, l: Math.round(b.left), r: Math.round(b.right) }; });
         return { card: { l: Math.round(cr.left), r: Math.round(cr.right) }, out,
           inside: out.length > 0 && out.every((x) => x.l >= cr.left - 0.5 && x.r <= cr.right + 0.5) };`,
      );
      run.rtl = rtl;
      if (!rtl?.inside) {
        fail(`${mode}: right to left, the picker leaves the card`, rtl);
      }
      await shot(m, `picker-rtl-${mode}`);
      await chrome(
        m,
        `const c = document.querySelector("#hune-space-card .hsc-card"); c.style.direction = "";
         c.querySelector(".hsc-cancel").click(); return true;`,
      );
    } finally {
      await quit(s);
    }
  }
}

// ------------------------------------------------------------ 2 history

const HISTORY_FILL = `
  return (async () => {
    const now = Date.now();
    await PlacesUtils.history.insertMany(Array.from({ length: arguments[0] }, (_, i) => ({
      url: "https://example.org/rc17-page-" + i,
      title: "RC17 page " + i + " with a title long enough to be cut by the panel",
      visits: [{ date: new Date(now - i * 60000) }] })));
    const t = gBrowser.addTrustedTab("data:text/html,<title>Closed one</title>x");
    await new Promise((r) => setTimeout(r, 800));
    gBrowser.removeTab(t);
    return true;
  })();`;

/** Opens the History submenu and measures its list against its footer. */
const HISTORY_MEASURE = `
  return (async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    PanelUI.hide();
    await wait(300);
    await PanelUI.show();
    await wait(700);
    const main = document.getElementById("appMenu-mainView").getBoundingClientRect();
    document.getElementById("hune-appmenu-history").doCommand();
    await wait(1200);
    const view = document.getElementById("hune-appmenu-historyView");
    const body = view.querySelector(".panel-subview-body");
    const list = view.querySelector(".hune-appmenu-recent");
    const footer = view.querySelector(".hune-appmenu-footer");
    const panel = document.getElementById("appMenu-popup");
    const R = (e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, h: b.height, l: b.left, w: b.width }; };
    const rows = () => [...list.querySelectorAll(".hune-appmenu-page")].map(R);
    const atRest = rows();
    const lr = R(list);
    const seen = atRest.filter((x) => x.b > lr.t + 0.5 && x.t < lr.b - 0.5);
    const lastSeen = seen.at(-1);
    list.scrollTop = list.scrollHeight;
    await wait(250);
    const end = rows();
    const out = {
      main: { h: main.height }, view: R(view), body: R(body), list: lr, footer: R(footer), panel: R(panel),
      rows: atRest.length, rowH: atRest[0]?.h ?? 0,
      restCut: lastSeen ? Math.round((lastSeen.b - lr.b) * 10) / 10 : null,
      firstCut: seen[0] ? Math.round((lr.t - seen[0].t) * 10) / 10 : null,
      endLast: end.at(-1) ? { t: end.at(-1).t, b: end.at(-1).b } : null,
      scroll: { sh: list.scrollHeight, ch: list.clientHeight, top: list.scrollTop },
      gap: Math.round((R(footer).t - lr.b) * 10) / 10,
      styles: { viewMin: getComputedStyle(view).minHeight, viewInline: view.getAttribute("style") ?? "",
        bodyOverflow: getComputedStyle(body).overflowY, bodyFlex: getComputedStyle(body).flex, bodyDisplay: getComputedStyle(body).display,
        listFlex: getComputedStyle(list).flex, listMax: getComputedStyle(list).maxHeight, bodyScroll: [body.scrollHeight, body.clientHeight] },
      screen: (() => { const s = panel.getOuterScreenRect(); return { x: s.left, y: s.top, w: s.width, h: s.height, dpr: devicePixelRatio }; })(),
      avail: { h: screen.availHeight, w: innerWidth, ih: innerHeight },
    };
    list.scrollTop = 0;
    return out;
  })();`;

interface HistoryRead {
  list: { t: number; b: number; h: number };
  footer: { t: number; b: number; h: number };
  view: { t: number; b: number; h: number };
  rows: number;
  rowH: number;
  restCut: number | null;
  firstCut: number | null;
  endLast: { t: number; b: number } | null;
  scroll: { sh: number; ch: number; top: number };
  gap: number;
  screen: { x: number; y: number; w: number; h: number; dpr: number };
  avail: { h: number };
}

/** What is wrong with the History submenu as measured (pure, unit-tested). */
export function historyFaults(tag: string, h: HistoryRead | null): string[] {
  if (!h) return [`${tag}: the History submenu could not be read`];
  const out: string[] = [];
  if (h.rows < 12) out.push(`${tag}: only ${h.rows} recent pages listed`);
  if (h.scroll.sh <= h.scroll.ch + 4) {
    out.push(`${tag}: the list of ${h.rows} pages does not scroll`);
  }
  if (h.gap > 1.5) {
    out.push(
      `${tag}: the list stops ${h.gap} px above the footer (it does not reach the bottom)`,
    );
  }
  if (h.restCut !== null && h.restCut > 0.5) {
    out.push(`${tag}: the last row shown is cut by ${h.restCut} px at rest`);
  }
  if (h.firstCut !== null && h.firstCut > 0.5) {
    out.push(`${tag}: the first row is cut by ${h.firstCut} px at rest`);
  }
  if (
    !h.endLast || h.endLast.b > h.list.b + 0.5 || h.endLast.b < h.list.b - 1.5
  ) {
    out.push(
      `${tag}: at the scroll's end the last row is not whole at the list's bottom`,
    );
  }
  if (h.footer.b > h.view.b + 1 || h.footer.t < h.list.b - 1) {
    out.push(`${tag}: the footer is not under the list`);
  }
  if (h.screen.h > h.avail.h + 1) {
    out.push(`${tag}: the panel is taller than the screen`);
  }
  return out;
}

/** A Hune page scrolled to its end: its last item whole above the window's bottom. */
const PAGE_END = `
  const [sel] = arguments;
  document.scrollingElement.scrollTop = 1e7;
  return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const items = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
    const last = items.at(-1);
    const b = last?.getBoundingClientRect();
    ok({ items: items.length, last: last ? (last.id || last.className || last.localName) : null,
      bottom: b ? Math.round(b.bottom * 10) / 10 : null, view: innerHeight,
      scrollTop: Math.round(document.scrollingElement.scrollTop), max: document.scrollingElement.scrollHeight - innerHeight });
  })));`;

export async function checkRc17HistoryPanel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (
    what: string,
    got: unknown,
    where = "hune/chrome/theme/menus.css",
  ) =>
    f.push(
      finding(
        "rc17-history-panel",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        where,
      ),
    );
  const real = realPointer() === null;
  for (const mode of ["night", "day"]) {
    const s = await start(bin, {
      headed: real,
      prefs: { ...QUIET, "hune.theme.mode": mode },
    });
    const { m } = s;
    const run: Record<string, unknown> = {};
    d[mode] = run;
    try {
      await sleep(3500);
      await chrome(m, HISTORY_FILL, [60]);
      await sleep(500);
      if (real) await activate();
      const h = await chrome<HistoryRead | null>(m, HISTORY_MEASURE);
      run.menu = h;
      for (const x of historyFaults(mode, h)) fail(x, h);
      if (real && h) {
        await sleep(300);
        run.shot = await screenShot(h.screen, `history-menu-${mode}`);
      }
      await chrome(m, `PanelUI.hide(); return true;`);

      // The History page and Settings, scrolled to their end.
      for (
        const [url, sel, file] of [
          [
            "about:history",
            "#list .drow, #more",
            "hune/chrome/pages/library.css",
          ],
          ["about:settings", "#sections > *", "hune/chrome/pages/settings.css"],
        ] as const
      ) {
        await openTab(m, url);
        await poll(
          () =>
            m.executeScript(
              `return document.readyState === "complete" && document.querySelectorAll(arguments[0]).length > 0;`,
              [sel],
            ),
          Boolean,
          20,
        );
        await sleep(1200);
        const end = await m.executeScript(PAGE_END, [sel]) as {
          bottom: number | null;
          view: number;
          items: number;
        };
        run[url] = end;
        await shot(m, `end-${url.replace("about:", "")}-${mode}`);
        await m.setContext("chrome");
        if (end.bottom === null || end.bottom > end.view + 0.5) {
          fail(
            `${mode}: ${url} scrolled to its end does not show its last item whole`,
            end,
            file,
          );
        }
      }
    } finally {
      await quit(s);
    }
  }
}

// ------------------------------------------------------------ 3 bookmarks

/** Every bookmark and folder that is not a Places root, with its root. */
const MARKS = `
  return (async () => {
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    const db = await PlacesUtils.promiseDBConnection();
    const rows = await db.execute(
      "SELECT b.guid, b.type, b.title, h.url, p.guid AS parent FROM moz_bookmarks b LEFT JOIN moz_places h ON h.id = b.fk LEFT JOIN moz_bookmarks p ON p.id = b.parent " +
      "WHERE b.guid NOT IN ('root________','menu________','toolbar_____','unfiled_____','mobile______','tags________')");
    const items = rows.map((r) => ({ type: r.getResultByName("type"), title: r.getResultByName("title") ?? "",
      url: r.getResultByName("url") ?? "", parent: r.getResultByName("parent") }));
    const bin = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.path;
    const dist = PathUtils.join(bin, "distribution");
    let distFiles = [];
    try { distFiles = (await IOUtils.getChildren(dist)).map((p) => PathUtils.filename(p)); } catch (_) {}
    const pref = (n) => Services.prefs.getPrefType(n) === Services.prefs.PREF_BOOL ? Services.prefs.getBoolPref(n) : (Services.prefs.prefHasUserValue(n) ? "user" : "unset");
    return { items, distFiles,
      allowed: Services.policies.isAllowed("defaultBookmarks"),
      prefs: { restore: pref("browser.bookmarks.restore_default_bookmarks"), html: pref("browser.places.importBookmarksHTML") },
      bookmarksHtml: await IOUtils.exists(PathUtils.join(PathUtils.profileDir, "bookmarks.html")) };
  })();`;

/** The same read, for RC18 (hune/qa-rc18.ts). */
export const MARKS_SCRIPT = MARKS;

interface Marks {
  items: { type: number; title: string; url: string; parent: string }[];
  distFiles: string[];
  allowed: boolean;
  prefs: Record<string, unknown>;
}

/** Firefox's default bookmarks (default-bookmarks.html) a page can hold. */
const MOZILLA = /^https?:\/\/(www\.|support\.)?mozilla\.org\//i;

/** What is wrong with a profile's bookmarks after a start (pure, unit-tested). */
export function marksFaults(
  tag: string,
  r: Marks | null,
  want: string[],
): string[] {
  if (!r) return [`${tag}: the bookmarks could not be read`];
  const out: string[] = [];
  const urls = r.items.filter((i) => i.type === 1).map((i) => i.url);
  const extra = urls.filter((u) => !want.includes(u));
  if (extra.length) {
    out.push(
      `${tag}: ${extra.length} bookmark(s) Hune made (${
        extra.slice(0, 6).join(", ")
      })`,
    );
  }
  const missing = want.filter((u) => !urls.includes(u));
  if (missing.length) {
    out.push(`${tag}: the user's bookmarks are gone (${missing.join(", ")})`);
  }
  const dup = urls.length - new Set(urls).size;
  if (dup) out.push(`${tag}: ${dup} bookmark(s) doubled`);
  const mozilla = r.items.filter((i) =>
    MOZILLA.test(i.url) && !want.includes(i.url)
  );
  if (mozilla.length) out.push(`${tag}: Mozilla's default bookmarks are there`);
  return out;
}

/** The default set of a Firefox profile, as default-bookmarks.html made it. */
export const FIREFOX_DEFAULTS = [
  ["Get Help", "https://support.mozilla.org/products/firefox"],
  [
    "Customize Firefox",
    "https://support.mozilla.org/kb/customize-firefox-controls-buttons-and-toolbars?utm_source=firefox-browser&utm_medium=default-bookmarks&utm_campaign=customize",
  ],
  ["Get Involved", "https://www.mozilla.org/contribute/"],
  ["About Us", "https://www.mozilla.org/about/"],
  ["Obtenir de l’aide", "https://support.mozilla.org/fr/products/firefox"],
  ["À propos de Mozilla", "https://www.mozilla.org/fr/about/"],
];
/** A Mozilla page the user bookmarked or renamed: theirs, it comes in. */
export const USER_MOZILLA = [
  ["My About Us", "https://www.mozilla.org/en-US/about/"],
  ["Firefox notes", "https://support.mozilla.org/kb/firefox-notes-for-me"],
];

/**
 * Adds Firefox's default folder and two Mozilla pages of the user to a
 * planted Firefox profile (its moz_bookmarks with dates as Places keeps
 * them: an untouched default has lastModified = dateAdded).
 */
const ADD_DEFAULTS = `
  const [base, defaults, user] = arguments;
  const path = PathUtils.join(base, "Roaming", "Mozilla", "Firefox", "Profiles", "qa.fixture", "places.sqlite");
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(path);
  const conn = Services.storage.openUnsharedDatabase(file);
  const run = (sql, params = {}) => { const st = conn.createStatement(sql); try { for (const [k, v] of Object.entries(params)) st.params[k] = v; st.execute(); } finally { st.finalize(); } };
  try {
    run("ALTER TABLE moz_bookmarks ADD COLUMN lastModified INTEGER");
    run("UPDATE moz_bookmarks SET lastModified = dateAdded");
    const t = (Date.now() - 86400000 * 30) * 1000;
    run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (500, 2, NULL, 2, 0, 'Mozilla Firefox', :t, 'qadefaultsf', :t)", { t });
    defaults.forEach(([title, url], i) => {
      run("INSERT INTO moz_places VALUES (:id, :url, :title)", { id: 600 + i, url, title });
      run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (:id, 1, :id, 500, :pos, :title, :t, :guid, :t)",
        { id: 600 + i, pos: i, title, t, guid: "qadefault" + i });
    });
    user.forEach(([title, url], i) => {
      run("INSERT INTO moz_places VALUES (:id, :url, :title)", { id: 700 + i, url, title });
      run("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, dateAdded, guid, lastModified) VALUES (:id, 1, :id, 500, :pos, :title, :t, :guid, :m)",
        { id: 700 + i, pos: 10 + i, title, t, m: t + 5000000, guid: "qausermoz" + i });
    });
    return true;
  } finally { conn.close(); }`;

/** Imports the bookmarks of the one planted browser through the tour's import step. */
async function importBookmarks(m: M): Promise<string> {
  await openWelcome(m, "import");
  await poll(
    () =>
      m.executeScript(
        "return document.querySelectorAll('.what .srow').length;",
      ),
    (n: number) => n > 0,
    30,
  );
  await m.executeScript(
    `for (const i of document.querySelectorAll(".what input.check")) {
       const want = i.value === "bookmarks";
       if (i.checked !== want) i.click();
     }
     document.getElementById("next").click();
     return true;`,
  );
  await poll(
    () =>
      m.executeScript(
        `return document.querySelector('.what .srow:has(input[value="bookmarks"])')?.dataset.state ?? "";`,
      ),
    (v: string) => v === "done" || v === "failed",
    60,
  );
  const state = await m.executeScript(
    `return document.querySelector('.what .srow:has(input[value="bookmarks"])')?.dataset.state ?? "";`,
  ) as string;
  await m.setContext("chrome");
  return state;
}

export async function checkRc17DefaultBookmarks(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown, where = "hune/prefs/hune.js") =>
    f.push(
      finding(
        "rc17-default-bookmarks",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        where,
      ),
    );
  // A new profile, started three times: no bookmark at all.
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-rc17-marks-" });
  const fresh: unknown[] = [];
  d.fresh = fresh;
  for (let i = 0; i < 3; i++) {
    const s = await start(bin, { profile, prefs: QUIET });
    try {
      await sleep(i ? 4000 : 6000);
      const r = await chrome<Marks>(s.m, MARKS);
      fresh.push(r);
      for (const x of marksFaults(`new profile, start ${i + 1}`, r, [])) {
        fail(x, r);
      }
    } finally {
      await quit(s);
    }
  }

  // A Firefox profile imported (its default folder untouched, two Mozilla
  // pages of the user's), then Hune started twice more.
  const imp = Deno.makeTempDirSync({ prefix: "hune-qa-rc17-import-" });
  const origins = ["http://127.0.0.1:9"];
  const own = [0, 1, 2].map((i) => `${origins[0]}/page${i}`);
  const want = [...own, ...USER_MOZILLA.map(([, u]) => u)];
  const runs: Record<string, unknown> = {};
  d.imported = runs;
  {
    const s = await start(bin, { profile: imp, prefs: QUIET });
    let base: string | undefined;
    try {
      await sleep(3000);
      base = await plant(s, {
        browsers: [FIREFOX],
        origins,
        bookmarks: 3,
        history: 0,
        cookies: 0,
      });
      runs.added = await chrome(s.m, ADD_DEFAULTS, [
        base,
        FIREFOX_DEFAULTS,
        USER_MOZILLA,
      ]);
      runs.state = await importBookmarks(s.m);
      await sleep(1500);
      const r = await chrome<Marks>(s.m, MARKS);
      runs.after = r;
      if (runs.state !== "done") {
        fail(
          "the import of the fixture did not end",
          runs,
          "hune/chrome/pages/import.js",
        );
      }
      for (const x of marksFaults("after the import", r, want)) {
        fail(x, r, "hune/chrome/modules/HuneImportCore.mjs");
      }
    } finally {
      await unplant(s, base);
      await quit(s);
    }
  }
  for (let i = 0; i < 2; i++) {
    const s = await start(bin, { profile: imp, prefs: QUIET });
    try {
      await sleep(4000);
      const r = await chrome<Marks>(s.m, MARKS);
      runs[`restart${i + 1}`] = r;
      for (const x of marksFaults(`imported, restart ${i + 1}`, r, want)) {
        fail(x, r);
      }
    } finally {
      await quit(s);
    }
  }
  for (const p of [profile, imp]) {
    try {
      Deno.removeSync(p, { recursive: true });
    } catch { /* a temporary folder */ }
  }
}

// ------------------------------------------------------------ 4 site panel

/** The visible parts of the open trust panel: what it says and where. */
const PANEL_READ = `
  const p = document.getElementById("trustpanel-popup");
  if (!p || p.state !== "open") return { state: p?.state ?? "none" };
  const pr = p.getBoundingClientRect();
  const view = [...p.querySelectorAll("panelview")].find((v) => v.getBoundingClientRect().height > 0 && v.getAttribute("visible") === "true") ?? p;
  const parts = [];
  const clipped = [];
  for (const e of view.querySelectorAll("*")) {
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const s = getComputedStyle(e);
    if (s.visibility !== "visible" || s.display === "none") continue;
    // RC18: words kept for screen readers only (1 px, clipped) are not cut text.
    if (b.width <= 1 && b.height <= 1) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
    if (e.id || own || /button|toggle|card/.test(e.localName + " " + e.className)) {
      parts.push({ tag: e.localName, id: e.id, cls: String(e.className).slice(0, 60), l10n: e.getAttribute("data-l10n-id") ?? "",
        text: (own || e.getAttribute("label") || "").slice(0, 80), x: Math.round(b.left - pr.left), y: Math.round(b.top - pr.top),
        w: Math.round(b.width), h: Math.round(b.height), bg: s.backgroundColor, color: s.color, radius: s.borderRadius,
        font: s.fontSize + " " + s.fontWeight });
    }
    if (own && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && s.overflow !== "visible" && s.textOverflow !== "ellipsis") {
      clipped.push({ id: e.id, cls: String(e.className).slice(0, 40), text: own.slice(0, 40), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight });
    }
    if (b.width > pr.width + 1 && getComputedStyle(p).direction !== "rtl") clipped.push({ outside: e.id || e.className, l: Math.round(b.left - pr.left), r: Math.round(b.right - pr.left), w: Math.round(pr.width) });
  }
  const s = p.getOuterScreenRect();
  const anchor = document.getElementById("trustpanel-toggle")?.closest("panel") ? document.getElementById("trust-icon-container") ?? document.getElementById("identity-box") : null;
  const ws = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.left + mozInnerScreenX), w: Math.round(b.width) }; };
  const hidden = [...p.querySelectorAll("#trustpanel-graphic-section [id]")].filter((e) => !e.getClientRects().length).map((e) => e.id);
  const sizes = { popupMin: getComputedStyle(p).minWidth, popupMax: getComputedStyle(p).maxWidth,
    mv: (() => { const v = p.querySelector("panelmultiview, .panel-viewcontainer"); return v ? getComputedStyle(v).maxWidth + "/" + Math.round(v.getBoundingClientRect().width) : null; })(),
    anchor: ws(anchor), win: { x: screenX, w: outerWidth }, dir: getComputedStyle(p).direction };
  const rtlOverflow = getComputedStyle(p).direction === "rtl" ? Math.max(0, ...[...view.querySelectorAll("[id]")].map((e) => Math.round(e.getBoundingClientRect().width - pr.width))) : 0;
  return { rtlOverflow, hidden, sizes, state: p.state, view: view.id, attrs: { connection: p.getAttribute("connection"), tp: p.getAttribute("tracking-protection") },
    w: Math.round(pr.width), h: Math.round(pr.height), parts: parts.slice(0, 80), clipped,
    screen: { x: s.left, y: s.top, w: s.width, h: s.height, dpr: devicePixelRatio } };`;

interface PanelRead {
  state: string;
  view?: string;
  w?: number;
  h?: number;
  clipped?: unknown[];
  screen?: { x: number; y: number; w: number; h: number; dpr: number };
}

const LONG_HOST = "www.a-rather-long-hostname-for-the-site-panel-check.test";
const TRACKER = "tracker.qa-trackers.test";

export async function checkRc17SitePanel(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        "rc17-site-panel",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/theme/topbar.css",
      ),
    );
  let port = 0;
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req: Request): Response => {
      const u = new URL(req.url);
      if (u.hostname === TRACKER) {
        return new Response("/* tracker */", {
          headers: { "content-type": "text/javascript" },
        });
      }
      return new Response(
        `<!doctype html><title>QA site panel</title><p>A page with trackers.</p>` +
          `<script src="http://${TRACKER}:${port}/a.js"></script>` +
          `<img src="http://${TRACKER}:${port}/b.gif"><iframe src="http://${TRACKER}:${port}/c"></iframe>`,
        { headers: { "content-type": "text/html" } },
      );
    },
  );
  port = server.addr.port;
  const real = realPointer() === null;
  const variants: [string, Record<string, string | number | boolean>][] = [
    ["night", { "hune.theme.mode": "night" }],
    ["day", { "hune.theme.mode": "day" }],
    ["rtl", { "hune.theme.mode": "night", "intl.l10n.pseudo": "bidi" }],
  ];
  try {
    for (const [tag, extra] of variants) {
      const s = await start(bin, {
        headed: real,
        prefs: {
          ...QUIET,
          ...extra,
          "network.dns.localDomains": `${LONG_HOST},${TRACKER}`,
          "urlclassifier.trackingTable.testEntries": TRACKER,
          "urlclassifier.trackingAnnotationTable.testEntries": TRACKER,
          "privacy.trackingprotection.enabled": true,
          // The http page is the http variant, not HTTPS-Only's error page.
          "dom.security.https_only_mode": false,
        },
      });
      const { m } = s;
      const run: Record<string, unknown> = {};
      d[tag] = run;
      try {
        await sleep(3500);
        const pages: [string, string][] = tag === "rtl"
          ? [["http", `http://${LONG_HOST}:${port}/`]]
          : [
            ["http", `http://${LONG_HOST}:${port}/`],
            ["https", "https://example.com/"],
            ["about", "about:robots"],
          ];
        for (const [name, url] of pages) {
          await chrome(
            m,
            `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;`,
            [url],
          );
          await poll(
            () =>
              chrome<boolean>(
                m,
                `return !gBrowser.selectedTab.hasAttribute("busy") && gBrowser.currentURI.spec !== "about:blank";`,
              ),
            Boolean,
            25,
          );
          await sleep(1500);
          if (real) await activate();
          await chrome(m, `gTrustPanelHandler.showPopup({}); return true;`);
          const open = await poll(
            () => chrome<PanelRead>(m, PANEL_READ),
            (v) => v?.state === "open",
            15,
          );
          await sleep(1500);
          const r = await chrome<PanelRead>(m, PANEL_READ);
          run[name] = r;
          if (open?.state !== "open") {
            fail(`${tag} ${name}: the site panel did not open`, r);
            continue;
          }
          if (r.clipped?.length) {
            fail(`${tag} ${name}: clipped text in the site panel`, r.clipped);
          }
          if (real && r.screen) {
            run[`${name}-shot`] = await screenShot(
              r.screen,
              `site-${name}-${tag}`,
            );
          }
          if (name === "http") {
            // The trackers' row, shown as two blocked trackers would show
            // it when the page had none to block (a shot to judge, only).
            const forced = await chrome<unknown>(
              m,
              `const sec = document.getElementById("trustpanel-blocker-section");
               if (!sec) return "no blocker section";
               if (sec.getClientRects().length) return "shown";
               const out = [];
               for (const e of [sec, ...sec.querySelectorAll("*")]) {
                 if (e.hidden) { e.hidden = false; out.push(e.id || e.localName); }
                 const id = e.getAttribute("data-l10n-id");
                 if (id) document.l10n.setAttributes(e, id, { count: 2, number: 2 });
               }
               const card = sec.closest(".trustpanel-card-divided") ?? sec.parentElement;
               if (card?.hidden) card.hidden = false;
               return { unhidden: out, html: sec.outerHTML.slice(0, 2500) };`,
            );
            run.blockerForced = forced;
            await sleep(800);
            const fr = await chrome<PanelRead>(m, PANEL_READ);
            run.blocker = fr;
            if (real && fr.screen) {
              run["blocker-shot"] = await screenShot(
                fr.screen,
                `site-blocker-${tag}`,
              );
            }
            // The trackers' list ("Show all").
            const went = await chrome<boolean>(
              m,
              `const b = document.getElementById("trustpanel-blocker-see-all");
               if (!b || !b.getClientRects().length) return false; b.click(); return true;`,
            );
            if (went) {
              await sleep(900);
              const sub = await chrome<PanelRead>(m, PANEL_READ);
              run.trackers = sub;
              if (sub.clipped?.length) {
                fail(`${tag} trackers: clipped text`, sub.clipped);
              }
              if (real && sub.screen) {
                run["trackers-shot"] = await screenShot(
                  sub.screen,
                  `site-trackers-${tag}`,
                );
              }
            } else {
              run.trackers = "no Show all button";
            }
          }
          await chrome(
            m,
            `PanelMultiView.hidePopup(document.getElementById("trustpanel-popup")); return true;`,
          );
          await sleep(400);
        }
      } finally {
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}
