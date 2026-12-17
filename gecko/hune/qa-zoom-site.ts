// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for #172.
//   zoom-site-owns  a site that takes Ctrl+wheel keeps it: on a page whose
//                   wheel handler calls preventDefault the page's own handler
//                   runs, Hune does not zoom and shows no pill; on a page
//                   with no such handler Ctrl+wheel zooms; and "Zoom here"
//                   zooms at the last right click even when the page stopped
//                   that click's event from reaching Hune's bubble listener.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import {
  type Finding,
  finding,
  openTab,
  quit,
  sleep,
  start,
} from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
};

const PAGES: Record<string, string> = {
  "/own":
    `<script>window.__own = 0; addEventListener("wheel", (e) => { if (e.ctrlKey) { e.preventDefault(); window.__own++; } }, { passive: false });</script>`,
  "/plain": "",
  "/menu":
    `<script>window.__stop = false; addEventListener("contextmenu", (e) => { if (window.__stop) e.stopPropagation(); });</script>`,
};

const WHEEL = `
  const [dy] = arguments;
  const b = gBrowser.selectedBrowser.getBoundingClientRect();
  return (async () => {
    for (let i = 0; i < 3; i++) {
      window.windowUtils.sendWheelEvent(b.left + 300, b.top + 200, 0, dy, 0, 1,
        Ci.nsIDOMWindowUtils.MODIFIER_CONTROL, 0, Math.sign(dy), 0);
      await new Promise((r) => setTimeout(r, 120));
    }
    await new Promise((r) => setTimeout(r, 900));
    const pill = document.getElementById("hune-zoom-indicator");
    return { scale: await gBrowser.selectedBrowser.browsingContext.currentWindowGlobal
        .getActor("HuneZoom").sendQuery("HuneZoom:State").then((s) => s.scale),
      pill: !!pill && !pill.hidden };
  })();`;

const CONTENT_READ = `
  return { own: window.__own ?? null, scale: visualViewport.scale,
    left: Math.round(visualViewport.pageLeft), top: Math.round(visualViewport.pageTop) };`;

// Firefox 161 dropped windowUtils.sendMouseEvent: the window's own synthesizer.
const RIGHT_CLICK = `
  const [x, y] = arguments;
  const b = gBrowser.selectedBrowser.getBoundingClientRect();
  return (async () => {
    window.synthesizeMouseEvent("contextmenu", b.left + x, b.top + y,
      { button: 2, clickCount: 1 }, { toWindow: true, isAsyncEnabled: false });
    await new Promise((r) => setTimeout(r, 500));
    document.getElementById("contentAreaContextMenu")?.hidePopup();
    await new Promise((r) => setTimeout(r, 300));
    return true;
  })();`;

export async function checkZoomSiteOwns(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "zoom-site-owns",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        "hune/chrome/actors/HuneZoomChild.sys.mjs",
      ),
    );
  const site = serve((req) =>
    new Response(
      `<!doctype html><title>Zoom site</title><body style='margin:0;width:3000px;height:3000px;font:20px sans-serif'><p>zoom</p>${
        PAGES[new URL(req.url).pathname] ?? ""
      }`,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { prefs: QUIET });
  const m = s.m;
  const chrome = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  const content = async <T>(script: string) => {
    await m.setContext("content");
    const r = await m.executeScript(script) as T;
    await m.setContext("chrome");
    return r;
  };
  try {
    await sleep(3000);
    // (a) The page takes Ctrl+wheel.
    await openTab(m, `${site.origin}/own`);
    await m.setContext("chrome");
    await sleep(2500);
    const own = await chrome<{ scale: number; pill: boolean }>(WHEEL, [-3]);
    const ownRead = await content<{ own: number }>(CONTENT_READ);
    d.own = { own, ownRead };
    if (!(ownRead.own > 0)) {
      bad("the page's own wheel handler did not run", d.own);
    }
    if (own.scale > 1.01 || own.pill) {
      bad("Hune zoomed a page that took Ctrl+wheel", d.own);
    }
    // (b) A page that does nothing is zoomed.
    await openTab(m, `${site.origin}/plain`);
    await m.setContext("chrome");
    await sleep(2500);
    const plain = await chrome<{ scale: number; pill: boolean }>(WHEEL, [-3]);
    d.plain = plain;
    if (plain.scale < 1.3 || !plain.pill) {
      bad("Ctrl+wheel did not zoom a page with no handler", plain);
    }
    // (c) "Zoom here" after a click whose event the page stopped.
    await openTab(m, `${site.origin}/menu`);
    await m.setContext("chrome");
    await sleep(2500);
    await chrome(RIGHT_CLICK, [400, 150]);
    await content(`window.__stop = true; return true;`);
    await chrome(RIGHT_CLICK, [100, 300]);
    await chrome(
      `gBrowser.selectedBrowser.browsingContext.currentWindowGlobal.getActor("HuneZoom").here(); return true;`,
    );
    await sleep(1500);
    const here = await content<{ left: number; top: number; scale: number }>(
      CONTENT_READ,
    );
    d.here = here;
    // At 2x around the point (100, 300) the viewport starts at (50, 150);
    // around the stale point (400, 150) it would start at (200, 75).
    if (
      here.scale < 1.5 || Math.abs(here.left - 50) > 25 ||
      Math.abs(here.top - 150) > 25
    ) {
      bad("Zoom here did not zoom at the last right click", here);
    }
  } finally {
    await quit(s);
    await site.close();
  }
}
