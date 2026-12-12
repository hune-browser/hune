// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: Thomas's hand test of RC15 (RC16). Each check
// measures what the eye saw, with real mouse events, the button held.
//   sidebar-drag-live  the full sidebar's edge dragged with the button still
//                      down: under 140 px the sidebar is icons only at once,
//                      before any release (read and shot mid-drag), no row's
//                      words cut by the column; it stays icons only further
//                      in and around the boundary (one switch, no flicker);
//                      back out past the pull distance the full sidebar
//                      opens at the pointer's width, still held; the release
//                      changes nothing but ends the drag; Firefox's own drag
//                      never starts; the width kept is truthful.
//   zoom-pan-select    on a page enlarged by Hune's zoom, a held press that
//                      moves pans and never selects text, drags a link or an
//                      image or clicks on release, also as the second and
//                      third press of a quick series; at 100 % a drag still
//                      selects; a link still follows on a plain click, at
//                      100 % and enlarged; the wheel still scrolls.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";
import { SIDEBAR_READ, type SidebarRead } from "./qa-rc15.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

type M = Session["m"];

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await Deno.writeFile(
      path.join(OUT, "shots", `rc16-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

// ------------------------------------------------------------ sidebar

/** Pointer actions on the window; the button stays as the last left it. */
async function pointer(m: M, actions: Record<string, unknown>[]) {
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions,
    }],
  });
}

const moveTo = (x: number, y: number, duration = 40) => ({
  type: "pointerMove",
  x: Math.round(x),
  y: Math.round(y),
  origin: "viewport",
  duration,
});

/** Counts the icons-only switches: each change of the tab list's state. */
const FLIPS = `
  const t = document.getElementById("tabbrowser-tabs");
  window.__huneFlipObs?.disconnect();
  window.__huneFlips = [];
  window.__huneFlipObs = new MutationObserver(() => window.__huneFlips.push(!t.hasAttribute("expanded")));
  window.__huneFlipObs.observe(t, { attributes: true, attributeFilter: ["expanded"] });
  return true;`;

const LIVE_READ = `
  const x = (() => { ${SIDEBAR_READ} })();
  x.edgeDrag = document.documentElement.hasAttribute("hune-sidebar-edge-drag");
  x.flips = [...(window.__huneFlips ?? [])];
  return x;`;

export interface LiveRead extends SidebarRead {
  edgeDrag: boolean;
  flips: boolean[];
}

/** One held step: where the pointer asked the edge to be and what it is. */
export interface LiveStep {
  to: number;
  icons: boolean;
  read: LiveRead;
}

/** Widest the icons-only column may be. */
const ICONS_MAX = 72;

/** What is wrong with the sidebar at one step of a held drag. */
export function liveStepFaults(s: LiveStep): string[] {
  const out: string[] = [];
  const x = s.read;
  const at = `held at ${s.to} px`;
  if (x.splitterState === "dragging" || x.dragActive) {
    out.push(`${at}: Firefox's own drag of the edge started`);
  }
  if (!x.edgeDrag) out.push(`${at}: the drag already ended, button down`);
  if (x.iconsOnly !== s.icons) {
    out.push(
      `${at}: the sidebar is ${x.iconsOnly ? "icons only" : "full"} at ${
        Math.round(x.width)
      } px, want ${s.icons ? "icons only" : "full"}`,
    );
    return out;
  }
  if (s.icons) {
    if (x.width > ICONS_MAX) {
      out.push(`${at}: icons only, the column is ${Math.round(x.width)} px`);
    }
  } else if (Math.abs(x.width - Math.max(140, s.to)) > 4) {
    out.push(`${at}: the full sidebar is ${Math.round(x.width)} px wide`);
  }
  for (const w of x.words) {
    if (!w.words || w.words.r - w.words.l < 1) continue;
    if (w.words.l >= x.box.r - 1) continue;
    if (w.words.r > x.box.r + 0.5) {
      out.push(`${at}: ${w.what}: its words are cut by the sidebar's edge`);
    }
  }
  return out;
}

/** What is wrong with the switches seen over a whole held drag. */
export function flipFaults(flips: boolean[], want: boolean[]): string[] {
  if (flips.length === want.length && flips.every((f, i) => f === want[i])) {
    return [];
  }
  return [
    `the sidebar switched ${flips.length} time(s) (${
      flips.map((f) => f ? "icons" : "full").join(", ")
    }), want ${want.map((f) => f ? "icons" : "full").join(", ")}`,
  ];
}

/** The live fold of the sidebar's edge, button held. */
export async function checkSidebarDragLive(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "sidebar-drag-live",
        what,
        JSON.stringify(got).slice(0, 4000),
        "visible bug",
        "browser-features/chrome/common/hune-theme/sidebar-drag.ts",
      ),
    );
  const s = await start(bin, { prefs: QUIET });
  const { m } = s;
  try {
    await m.setContext("chrome");
    await sleep(3000);
    await m.send("WebDriver:SetWindowRect", { width: 1280, height: 800 });
    await run(
      m,
      `return (async () => {
         const wait = (t) => new Promise((r) => setTimeout(r, t));
         gBrowser.addTrustedTab("data:text/html,<title>Nouvel onglet de test</title>x");
         const a = gBrowser.addTrustedTab("data:text/html,<title>A rather long page title</title>x");
         await wait(800);
         const g = gBrowser.addTabGroup([a], { label: "EXEMPLE" });
         g.collapsed = true;
         await wait(800);
         return true;
       })();`,
    );
    const read = () => run<LiveRead>(m, LIVE_READ);
    const rounds: Record<string, unknown>[] = [];
    d.rounds = rounds;

    /** One drag, button held through `plan`, then released. */
    const held = async (
      name: string,
      plan: { to: number; icons: boolean; shot?: string }[],
      flipsWant: boolean[],
      endIcons: boolean,
      endWidth: number | null,
    ) => {
      const x0 = await read();
      if (x0.iconsOnly) {
        await run(
          m,
          `document.getElementById("sidebar-button").doCommand(); return true;`,
        );
        await sleep(900);
      }
      const startRead = await read();
      const sp = startRead.splitter!;
      const sx = (sp.l + sp.r) / 2, sy = (sp.t + sp.b) / 2;
      const w0 = startRead.width;
      const right = startRead.box.l + (startRead.box.r - startRead.box.l) / 2 >
        640;
      const xAt = (w: number) => right ? sx - (w - w0) : sx + (w - w0);
      await run(m, FLIPS);
      await pointer(m, [moveTo(sx, sy, 0), { type: "pointerDown", button: 0 }]);
      let now = w0;
      const steps: LiveStep[] = [];
      for (const p of plan) {
        // A few moves on the way, as a hand makes them.
        const moves = [0.34, 0.67, 1].map((k) =>
          moveTo(xAt(now + (p.to - now) * k), sy)
        );
        await pointer(m, moves);
        now = p.to;
        await sleep(600);
        const r = await read();
        const step = { to: p.to, icons: p.icons, read: r };
        steps.push(step);
        if (p.shot) await shot(m, p.shot);
        const faults = liveStepFaults(step);
        if (faults.length) {
          if (!p.shot) await shot(m, `${name}-${p.to}`);
          bad(`${name}: ${faults.join("; ")}`, step);
        }
      }
      const heldRead = await read();
      await pointer(m, [{ type: "pointerUp", button: 0 }]);
      await m.send("WebDriver:ReleaseActions", {});
      await sleep(1000);
      const end = await read();
      rounds.push({ name, start: startRead, steps, end });
      const ef: string[] = [
        ...flipFaults(heldRead.flips, flipsWant),
        ...flipFaults(end.flips, flipsWant).map((x) => `after release: ${x}`),
      ];
      if (end.iconsOnly !== endIcons) {
        ef.push(
          `after release the sidebar is ${
            end.iconsOnly ? "icons only" : "full"
          }`,
        );
      }
      if (end.edgeDrag || end.splitterState === "dragging" || end.dragActive) {
        ef.push("the release did not end the drag");
      }
      if (
        endWidth !== null && !endIcons && Math.abs(end.width - endWidth) > 4
      ) {
        ef.push(
          `after release the sidebar is ${end.width} px, want ${endWidth}`,
        );
      }
      const keep = endIcons ? w0 : endWidth;
      if (
        keep !== null && end.expandedWidth !== null &&
        Math.abs(end.expandedWidth - keep) > 4
      ) {
        ef.push(
          `Firefox keeps ${end.expandedWidth} px for the full sidebar, want ${keep}`,
        );
      }
      if (ef.length) {
        await shot(m, `${name}-end`);
        bad(`${name}: ${ef.join("; ")}`, { end, flips: heldRead.flips });
      }
      return end;
    };

    await held(
      "fold-and-back",
      [
        { to: 260, icons: false },
        { to: 200, icons: false },
        { to: 150, icons: false, shot: "drag-held-150" },
        { to: 120, icons: true, shot: "drag-held-icons" },
        { to: 60, icons: true },
        { to: 150, icons: true },
        { to: 230, icons: false, shot: "drag-held-back" },
        { to: 165, icons: false },
        { to: 130, icons: true },
      ],
      [true, false, true],
      true,
      null,
    );
    // Around the boundary, folded: one switch only.
    await held(
      "boundary",
      [
        { to: 136, icons: true },
        { to: 145, icons: true },
        { to: 138, icons: true },
        { to: 160, icons: true },
        { to: 139, icons: true },
      ],
      [true],
      true,
      null,
    );
    // Folded and opened again before the release: the full sidebar stays,
    // at the width it was let go at.
    await held(
      "fold-then-release-full",
      [{ to: 100, icons: true }, { to: 260, icons: false }],
      [true, false],
      false,
      260,
    );
    // Never stuck: the sidebar button switches both ways.
    const toggles: boolean[] = [];
    for (let i = 0; i < 2; i++) {
      await run(
        m,
        `document.getElementById("sidebar-button").doCommand(); return true;`,
      );
      await sleep(900);
      toggles.push((await read()).iconsOnly);
    }
    d.toggles = toggles;
    if (toggles[0] === toggles[1]) {
      bad(`the sidebar button no longer switches the sidebar (${toggles})`, {
        toggles,
      });
    }
  } finally {
    await quit(s);
  }
}

// ------------------------------------------------------------ zoom

export interface PanSelectRead {
  plainSelects: number;
  plainLinkFollows: boolean;
  scale: number;
  pans: {
    what: string;
    moved: number;
    selection: number;
    held?: number;
    released?: number;
    clicks: number;
    linkClicks: number;
    dragLive: number;
    dragstart: number;
    hash: string;
  }[];
  enlargedLinkFollows: boolean;
  wheelMoved: number;
}

/** What is wrong with the reads of zoom-pan-select. */
export function panSelectFaults(r: PanSelectRead): string[] {
  const out: string[] = [];
  if (!(r.plainSelects > 0)) {
    out.push("at 100 % a drag over the text no longer selects it");
  }
  if (!r.plainLinkFollows) {
    out.push("at 100 % a click on a link does not follow it");
  }
  if (!(r.scale > 1.2)) {
    out.push(`the page is not enlarged (${r.scale})`);
    return out;
  }
  for (const p of r.pans) {
    if (p.moved < 20) out.push(`${p.what}: the press did not pan the page`);
    if (p.selection > 0) {
      out.push(`${p.what}: the pan selected ${p.selection} characters`);
    }
    if (p.clicks > 0) out.push(`${p.what}: the pan clicked on release`);
    if (p.linkClicks > 0 || p.hash) {
      out.push(`${p.what}: the pan followed the link`);
    }
    if (p.dragLive > 0) out.push(`${p.what}: the pan dragged what it pressed`);
    if (p.dragstart > 0) out.push(`${p.what}: a drag started (dragstart)`);
  }
  if (!r.enlargedLinkFollows) {
    out.push("enlarged, a click without movement on a link does not follow it");
  }
  if (!(r.wheelMoved > 5)) out.push("enlarged, the wheel no longer scrolls");
  return out;
}

const PAN_PAGE = `<!doctype html><meta charset="utf-8"><title>Pan</title>
<body style="margin:0;width:2600px;font:20px/1.6 sans-serif">
<p id="text" style="margin:0;padding:8px">${
  "Words to read and pan over, never to highlight by accident. ".repeat(420)
}</p>
<a id="lnk" href="#done" style="position:absolute;left:180px;top:220px;font-size:26px;background:#eee">follow this link</a>
<img id="img" alt="" width="240" height="140" style="position:absolute;left:180px;top:300px"
 src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='140'%3E%3Crect width='240' height='140' fill='%23c96'/%3E%3C/svg%3E">
<script>
  window.__log = { clicks: 0, linkClicks: 0, dragstart: 0, dragLive: 0 };
  addEventListener("click", (e) => { __log.clicks++; if (e.target.closest?.("#lnk")) __log.linkClicks++; });
  addEventListener("dragstart", (e) => { __log.dragstart++; if (!e.defaultPrevented) __log.dragLive++; });
</script>`;

/** Visual point (browser px) of an element, or of the text under (x, y). */
const SPOT = `
  const [what] = arguments;
  const vv = visualViewport;
  const toVisual = (lx, ly) => [(lx - vv.offsetLeft) * vv.scale, (ly - vv.offsetTop) * vv.scale];
  if (what === "text") return [vv.width * vv.scale * 0.6, vv.height * vv.scale * 0.6];
  const b = document.getElementById(what).getBoundingClientRect();
  return toVisual(b.left + Math.min(60, b.width / 2), b.top + b.height / 2);`;

const STATE = `
  const v = visualViewport;
  return { left: v.pageLeft, top: v.pageTop, scale: v.scale, sel: String(getSelection()).length,
    hash: location.hash, ...window.__log };`;

interface PageState {
  left: number;
  top: number;
  scale: number;
  sel: number;
  hash: string;
  clicks: number;
  linkClicks: number;
  dragstart: number;
  dragLive: number;
}

/** Held presses on an enlarged page pan it; they never select or drag. */
export async function checkZoomPanSelect(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const site = serve(() =>
    new Response(PAN_PAGE, { headers: { "content-type": "text/html" } })
  );
  const s = await start(bin, { prefs: QUIET });
  const { m } = s;
  try {
    await sleep(3000);
    await openTab(m, `${site.origin}/`);
    await m.setContext("chrome");
    await sleep(2500);
    const content = async <T>(script: string, args: unknown[] = []) => {
      await m.setContext("content");
      try {
        return await run<T>(m, script, args);
      } finally {
        await m.setContext("chrome");
      }
    };
    const state = () => content<PageState>(STATE);
    const spot = (what: string) => content<[number, number]>(SPOT, [what]);
    const reset = () =>
      content(
        `getSelection().removeAllRanges(); history.replaceState(null, "", location.pathname);
         Object.assign(window.__log, { clicks: 0, linkClicks: 0, dragstart: 0, dragLive: 0 }); return true;`,
      );
    // Mouse events through the window (the real path), in browser px.
    type Ev = [string, number, number, number, number];
    const mouse = (events: Ev[]) =>
      run(
        m,
        `const evs = arguments[0];
         const b = gBrowser.selectedBrowser.getBoundingClientRect();
         return (async () => {
           for (const [type, x, y, buttons, count] of evs) {
             window.synthesizeMouseEvent(type, b.left + x, b.top + y,
               { button: 0, buttons, clickCount: count },
               { toWindow: true, isAsyncEnabled: false });
             await new Promise((r) => setTimeout(r, 30));
           }
           return true;
         })();`,
        [events],
      );
    const press = (x: number, y: number, count = 1): Ev[] => [
      ["mousemove", x, y, 0, 0],
      ["mousedown", x, y, 1, count],
    ];
    const moves = (x: number, y: number, dx: number, dy: number): Ev[] =>
      [1, 2, 3, 4, 5, 6].map((
        i,
      ) => ["mousemove", x + dx * i / 6, y + dy * i / 6, 1, 0]);
    const up = (x: number, y: number, count = 1): Ev[] => [
      ["mouseup", x, y, 0, count],
    ];

    // At 100 %: a drag selects, a click on the link follows it.
    const [tx, ty] = await spot("text");
    await mouse([
      ...press(tx, ty),
      ...moves(tx, ty, 220, 0),
      ...up(tx + 220, ty),
    ]);
    await sleep(300);
    const plainSelects = (await state()).sel;
    await reset();
    const [lx, ly] = await spot("lnk");
    await mouse([...press(lx, ly), ...up(lx, ly)]);
    await sleep(500);
    const plainLinkFollows = (await state()).hash === "#done";
    await reset();

    // Two notches in: the visual zoom.
    await run(
      m,
      `const b = gBrowser.selectedBrowser.getBoundingClientRect();
       for (let i = 0; i < 2; i++) {
         window.windowUtils.sendWheelEvent(b.left + 400, b.top + 300, 0, -3, 0,
           WheelEvent.DOM_DELTA_LINE, Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, -1, 0);
       }
       return true;`,
    );
    await sleep(1500);
    const scale = (await state()).scale;

    const pans: PanSelectRead["pans"] = [];
    const pan = async (
      what: string,
      target: string,
      lead: (x: number, y: number) => Ev[],
      count: number,
      dx: number,
      dy: number,
      shotName?: string,
    ) => {
      await reset();
      const [x, y] = await spot(target);
      const before = await state();
      await mouse([
        ...lead(x, y),
        ...press(x, y, count),
        ...moves(x, y, dx, dy),
      ]);
      await sleep(200);
      const mid = await state();
      if (shotName) await shot(m, shotName);
      await mouse(up(x + dx, y + dy, count));
      await sleep(500);
      const after = await state();
      pans.push({
        what,
        moved: Math.hypot(after.left - before.left, after.top - before.top) *
          after.scale,
        selection: Math.max(mid.sel, after.sel),
        held: mid.sel,
        released: after.sel,
        clicks: after.clicks - mid.clicks,
        linkClicks: after.linkClicks - mid.linkClicks,
        dragLive: after.dragLive,
        dragstart: after.dragstart,
        hash: after.hash,
      });
    };
    const none = () => [] as Ev[];
    // A quick click first: the next press counts as the second (detail 2).
    const clickFirst = (x: number, y: number): Ev[] => [
      ...press(x, y),
      ...up(x, y),
    ];
    const twoClicks = (x: number, y: number): Ev[] => [
      ...press(x, y),
      ...up(x, y),
      ...press(x, y, 2),
      ...up(x, y, 2),
    ];
    await pan("on text", "text", none, 1, -120, -80, "pan-held-text");
    await pan("on text, second press", "text", clickFirst, 2, 120, 80);
    await pan("on text, third press", "text", twoClicks, 3, -100, -40);
    await pan("on the link", "lnk", none, 1, 100, 40, "pan-held-link");
    await pan("on the image", "img", none, 1, -80, -60);
    await shot(m, "pan-after");

    // Enlarged, a plain click on the link still follows it.
    await reset();
    const [ex, ey] = await spot("lnk");
    await mouse([...press(ex, ey), ...up(ex, ey)]);
    await sleep(500);
    const enlargedLinkFollows = (await state()).hash === "#done";
    await reset();

    // The wheel, no modifier, still scrolls the enlarged page.
    const w0 = await state();
    await run(
      m,
      `const b = gBrowser.selectedBrowser.getBoundingClientRect();
       window.windowUtils.sendWheelEvent(b.left + 400, b.top + 300, 0, 3, 0,
         WheelEvent.DOM_DELTA_LINE, 0, 0, 3, 0);
       return true;`,
    );
    await sleep(1200);
    const w1 = await state();
    const reads: PanSelectRead = {
      plainSelects,
      plainLinkFollows,
      scale,
      pans,
      enlargedLinkFollows,
      wheelMoved: (w1.top - w0.top) * w1.scale,
    };
    d.reads = reads;
    for (const what of panSelectFaults(reads)) {
      f.push(
        finding(
          "zoom-pan-select",
          what,
          JSON.stringify(reads).slice(0, 4000),
          "visible bug",
          "hune/chrome/actors/HuneZoomChild.sys.mjs",
        ),
      );
    }
  } finally {
    await site.close();
    await quit(s);
  }
}
