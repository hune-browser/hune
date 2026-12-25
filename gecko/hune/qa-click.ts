// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: one click is one click (issue #196, YouTube: a
// single click on the video read as a double click, which toggles full
// screen). Real Windows input on the CI runner: the cursor set and clicked
// with user32, as a hand does, so the click goes through Windows' click
// count, the widget, the chrome window and every Hune listener on its way
// to the page.
//   newtab-click  New tab clicked four times in a row, at its middle, top and
//                foot: each click opens a tab and the row stays under the
//                cursor, lit; bookmarks bar shown, icons only and compact.
//   video-click  on a local page that logs every mouse event in capture: a
//                div over the page (YouTube's player surface) and a playing
//                <video>, each toggling full screen on dblclick as YouTube
//                does; single clicks 1.5 s apart (three times Windows'
//                double-click time) each give one mousedown, one mouseup
//                and one click of detail 1 on what is under the cursor,
//                never a dblclick nor a full screen change: in the sidebar
//                layout, each click bringing the window back from behind
//                another one, in compact mode, on a page enlarged by Hune's
//                zoom (real Ctrl+wheel), and in full screen (entered by a
//                real double click, kept by a single one).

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
import { serve } from "./qa-onboarding.ts";
import { activate } from "./qa-rc14.ts";
import { realPointer } from "./qa-sidebar.ts";

type M = Session["m"];

const CHECK = "video-click";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  // activate() presses Alt to bring the window to the front: no menu bar.
  "ui.key.menuAccessKeyFocuses": false,
  "media.autoplay.default": 0,
};

/** Single clicks per series, and the gap between two of them. */
const CLICKS = 8;
const GAP_MS = 1500;

const PAGE = `<!doctype html><title>clicks</title>
<style>
  html, body { margin: 0; height: 100%; background: #1d2633; }
  #pad { position: absolute; left: 60px; top: 60px; width: 560px; height: 315px; background: #3a5a7a; }
  #v { position: absolute; left: 680px; top: 60px; width: 400px; height: 225px; background: #000; }
</style>
<div id="pad"></div>
<canvas id="c" width="64" height="36" hidden></canvas>
<video id="v" muted></video>
<script>
window.__log = [];
const what = (el) => el && (el.id || el.localName) || "?";
for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick"]) {
  window.addEventListener(t, (e) => __log.push({ t, on: what(e.target), detail: e.detail,
    button: e.button, trusted: e.isTrusted, ms: Math.round(e.timeStamp) }), true);
}
for (const t of ["focus", "blur"]) {
  window.addEventListener(t, (e) => { if (e.target === window) __log.push({ t, ms: Math.round(e.timeStamp) }); });
}
document.addEventListener("fullscreenchange", () => __log.push({ t: "fullscreenchange",
  on: document.fullscreenElement ? what(document.fullscreenElement) : null,
  ms: Math.round(performance.now()) }));
// As YouTube's player does: a double click toggles full screen.
const toggle = (el) => () => document.fullscreenElement
  ? document.exitFullscreen() : el.requestFullscreen();
pad.addEventListener("dblclick", toggle(pad));
v.addEventListener("dblclick", toggle(v));
const c = document.getElementById("c"), x = c.getContext("2d");
let n = 0;
setInterval(() => { x.fillStyle = "hsl(" + (n++ * 30 % 360) + ",60%,50%)"; x.fillRect(0, 0, 64, 36); }, 100);
v.srcObject = c.captureStream(10);
v.play();
</script>`;

interface Logged {
  t: string;
  on?: string | null;
  detail?: number;
  button?: number;
  trusted?: boolean;
  ms?: number;
}

async function chrome<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("chrome");
  return await m.executeScript(script, args) as T;
}

async function content<T>(m: M, script: string, args: unknown[] = []) {
  await m.setContext("content");
  return await m.executeScript(script, args) as T;
}

async function shot(m: M, name: string): Promise<void> {
  try {
    Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
    await m.setContext("chrome");
    await Deno.writeFile(
      path.join(OUT, "shots", `video-click-${name}.png`),
      await m.takeScreenshot({ full: false }),
    );
  } catch { /* a shot is evidence, not the check */ }
}

const USER32 =
  `Add-Type -Namespace HuneQaClick -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, int d, System.UIntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, System.IntPtr e); [DllImport("user32.dll")] public static extern uint GetDoubleClickTime();'`;

/** Runs user32 calls in one PowerShell (the CI runner only). */
async function user32(lines: string[]): Promise<string> {
  const out = await new Deno.Command("powershell", {
    args: [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      [USER32, ...lines].join("; "),
    ],
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  return new TextDecoder().decode(out.stdout).trim();
}

const cursorTo = (x: number, y: number) =>
  `[void][HuneQaClick.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})`;
const pause = (ms: number) => `Start-Sleep -Milliseconds ${ms}`;
const leftClick = [
  `[HuneQaClick.U]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero)`,
  pause(40),
  `[HuneQaClick.U]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`,
];
const key = (code: number, down: boolean) =>
  `[HuneQaClick.U]::keybd_event(${code}, 0, ${
    down ? 0 : 2
  }, [System.IntPtr]::Zero)`;
/** One WM_MOUSEWHEEL notch in (120). */
const wheelIn =
  `[HuneQaClick.U]::mouse_event(0x0800, 0, 0, 120, [System.UIntPtr]::Zero)`;
/**
 * A second Hune window, moved below the screen's lower part (only its top
 * strip shows, far from the page's div): the window clicked away from.
 */
const OPEN_OTHER = `
  const w = OpenBrowserWindow();
  return new Promise((done) => w.addEventListener("load", () => w.setTimeout(() => {
    w.moveTo(0, screen.availTop + screen.availHeight - 80);
    done({ x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight });
  }, 1000), { once: true }));`;
/** The second window to the front; true when the first lost its focus. */
const RAISE_OTHER = `
  const w = [...Services.wm.getEnumerator("navigator:browser")].find((x) => x !== window);
  if (!w) return "none";
  w.focus();
  return new Promise((done) => {
    const t0 = Date.now();
    const look = () => Services.focus.activeWindow === w ? done("front")
      : Date.now() - t0 > 3000 ? done("behind") : setTimeout(look, 50);
    look();
  });`;

/**
 * The screen point (device px) of the centre of a page element, and the
 * element the page finds there (a hit test, so nothing of the window lies
 * over it). For a page at its own scale (not enlarged by Hune's zoom).
 */
async function target(
  m: M,
  id: string,
): Promise<{ screen: [number, number]; hit: string } | null> {
  const box = await content<[number, number] | null>(
    m,
    `const e = document.getElementById(arguments[0]); if (!e) return null;
     const b = e.getBoundingClientRect(); if (!b.width) return null;
     return [b.left + b.width / 2, b.top + b.height / 2];`,
    [id],
  );
  if (!box) return null;
  const hit = await content<string>(
    m,
    `const e = document.elementFromPoint(arguments[0], arguments[1]); return e ? (e.id || e.localName) : "";`,
    box,
  );
  const [sx, sy, dpr, bl, bt] = await chrome<number[]>(
    m,
    `const b = gBrowser.selectedBrowser.getBoundingClientRect();
     return [mozInnerScreenX, mozInnerScreenY, devicePixelRatio, b.left, b.top];`,
  );
  return {
    screen: [(sx + bl + box[0]) * dpr, (sy + bt + box[1]) * dpr],
    hit,
  };
}

async function clearLog(m: M): Promise<void> {
  await content(m, "window.__log = []; return true;");
}

async function readLog(m: M): Promise<Logged[]> {
  return await content<Logged[]>(m, "return window.__log ?? [];") ?? [];
}

async function fullscreenOf(m: M): Promise<string | null> {
  return await content<string | null>(
    m,
    "const e = document.fullscreenElement; return e ? (e.id || e.localName) : null;",
  );
}

const NOT_MOUSE = ["fullscreenchange", "focus", "blur"];

/** What a series of single clicks on `on` should have given, and what it did. */
function judgeSingles(log: Logged[], clicks: number, on: string) {
  const count = (t: string) => log.filter((e) => e.t === t).length;
  const mouse = log.filter((e) => !NOT_MOUSE.includes(e.t));
  const clickEvents = log.filter((e) => e.t === "click");
  return {
    mousedown: count("mousedown"),
    mouseup: count("mouseup"),
    click: count("click"),
    dblclick: count("dblclick"),
    fullscreenchange: count("fullscreenchange"),
    details: [...new Set(clickEvents.map((e) => e.detail))],
    elsewhere: [...new Set(mouse.filter((e) => e.on !== on).map((e) => e.on))],
    untrusted: log.filter((e) => e.trusted === false).length,
    ok: count("mousedown") === clicks && count("mouseup") === clicks &&
      count("click") === clicks && count("dblclick") === 0 &&
      count("fullscreenchange") === 0 &&
      clickEvents.every((e) => e.detail === 1) &&
      mouse.every((e) => e.on === on && e.trusted !== false),
  };
}

/**
 * Single real clicks, GAP_MS apart, at a screen point over `on`. With
 * `fromOther`, a second window is raised before each click, so that the
 * click is also the one that brings this window back.
 */
async function singles(
  m: M,
  screen: [number, number],
  on: string,
  label: string,
  d: Record<string, unknown>,
  fail: (what: string, got: unknown) => void,
  { clicks = CLICKS, front = true, fromOther = false } = {},
): Promise<void> {
  if (front) await activate();
  await clearLog(m);
  const raised: string[] = [];
  if (fromOther) {
    for (let i = 0; i < clicks; i++) {
      raised.push(await chrome<string>(m, RAISE_OTHER));
      await sleep(700);
      await user32([cursorTo(...screen), pause(200), ...leftClick]);
      await sleep(GAP_MS);
    }
  } else {
    const lines = [cursorTo(...screen), pause(400)];
    for (let i = 0; i < clicks; i++) lines.push(...leftClick, pause(GAP_MS));
    await user32(lines);
  }
  await sleep(500);
  const log = await readLog(m);
  const judged = judgeSingles(log, clicks, on);
  d[label] = { at: screen, raised, ...judged, log: log.slice(0, 80) };
  if (fromOther) {
    // The window really was behind before each click, and each click
    // brought it back: the page gets its focus back once per click (the
    // first blur may come before the log is cleared, run 49939470652).
    const focuses = log.filter((e) => e.t === "focus").length;
    if (raised.some((r) => r !== "front") || focuses < clicks) {
      fail(
        `${label}: the window was not behind another one before each click`,
        { raised, focuses },
      );
    }
  }
  if (!judged.ok) {
    fail(
      `${label}: ${clicks} single clicks ${GAP_MS} ms apart were not ${clicks} clicks of detail 1 on the ${on} (dblclick ${judged.dblclick}, full screen changes ${judged.fullscreenchange})`,
      { ...judged, log: log.slice(0, 40) },
    );
  }
}

/** Single clicks on the centre of a page element (page at its own scale). */
async function singlesOn(
  m: M,
  id: string,
  label: string,
  d: Record<string, unknown>,
  fail: (what: string, got: unknown) => void,
  opts: { clicks?: number; front?: boolean; fromOther?: boolean } = {},
): Promise<void> {
  const t = await target(m, id);
  if (!t || t.hit !== id) {
    fail(`${label}: the ${id} is not under its own centre`, t);
    return;
  }
  await singles(m, t.screen, id, label, d, fail, opts);
}

export async function checkVideoClick(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  const skip = realPointer();
  if (skip) return skip;
  const fail = (what: string, got: unknown) =>
    f.push(
      finding(
        CHECK,
        what,
        JSON.stringify(got).slice(0, 3000),
        "blocks daily use",
      ),
    );
  const site = serve(() =>
    new Response(PAGE, { headers: { "content-type": "text/html" } })
  );
  const s = await start(bin, { headed: true, prefs: QUIET });
  const { m } = s;
  try {
    d.doubleClickTimeMs = Number(
      await user32(["[HuneQaClick.U]::GetDoubleClickTime()"]),
    );
    await sleep(3000);
    await openTab(m, `${site.origin}/page`);
    const ready = await poll(
      () =>
        content<boolean>(
          m,
          "return Array.isArray(window.__log) && !document.getElementById('v').paused;",
        ),
      Boolean,
      20,
    );
    if (!ready) {
      fail("the click page did not load or its video did not play", { ready });
      return;
    }
    await sleep(1000);

    // The sidebar layout.
    await singlesOn(m, "pad", "sidebar, div", d, fail);
    await singlesOn(m, "v", "sidebar, playing video", d, fail);
    await shot(m, "sidebar");

    // Each click brings the window back from behind another one (Windows
    // activates it with that same click).
    d.otherWindow = await chrome(m, OPEN_OTHER);
    try {
      await singlesOn(m, "pad", "from another window, div", d, fail, {
        clicks: 4,
        front: false,
        fromOther: true,
      });
    } finally {
      await chrome(
        m,
        `for (const w of Services.wm.getEnumerator("navigator:browser")) if (w !== window) w.close(); return true;`,
      );
    }
    await sleep(1000);

    // Compact mode.
    await chrome(
      m,
      `Services.prefs.setStringPref("hune.compact.mode", "left");
       Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
    );
    await sleep(1500);
    await singlesOn(m, "pad", "compact, div", d, fail);
    await singlesOn(m, "v", "compact, playing video", d, fail);
    await shot(m, "compact");

    // Full screen, entered by a real double click as on YouTube; then a
    // single click must leave it on.
    const pad = await target(m, "pad");
    if (!pad || pad.hit !== "pad") {
      fail("full screen: the div is not under its own centre", pad);
    } else {
      await activate();
      await clearLog(m);
      await user32([
        cursorTo(...pad.screen),
        pause(400),
        ...leftClick,
        pause(80),
        ...leftClick,
      ]);
      const entered = await poll(() => fullscreenOf(m), (v) => v === "pad", 10);
      const enterLog = await readLog(m);
      d["full screen, entered by a double click"] = { entered, log: enterLog };
      if (entered !== "pad") {
        fail(
          "full screen: a real double click on the div entered no full screen",
          { entered, log: enterLog },
        );
      } else {
        await sleep(2000);
        const inFull = await target(m, "pad");
        if (!inFull || inFull.hit !== "pad") {
          fail("full screen: the div is not under the screen's centre", inFull);
        } else {
          await singles(m, inFull.screen, "pad", "full screen, div", d, fail, {
            clicks: 5,
            front: false,
          });
          const still = await fullscreenOf(m);
          d["full screen, still"] = still;
          await shot(m, "fullscreen");
          if (still !== "pad") {
            fail("full screen: single clicks left full screen", still);
          }
        }
        await content(
          m,
          "if (document.fullscreenElement) document.exitFullscreen(); return true;",
        );
        await poll(() => fullscreenOf(m), (v) => v === null, 10);
      }
    }

    // A page enlarged by Hune's zoom (real Ctrl+wheel, two notches, at the
    // div's centre: the point under the cursor stays under it), where Hune
    // takes the left press to pan (HuneZoomChild.onPress).
    await chrome(
      m,
      `Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
    );
    await sleep(1500);
    const at = await target(m, "pad");
    if (!at || at.hit !== "pad") {
      fail("zoomed: the div is not under its own centre", at);
    } else {
      await activate();
      await user32([
        cursorTo(...at.screen),
        pause(150),
        key(0x11, true),
        pause(60),
        wheelIn,
        pause(140),
        wheelIn,
        key(0x11, false),
      ]);
      const scale = await poll(
        () => content<number>(m, "return visualViewport.scale;"),
        (v) => v > 1.2,
        10,
      );
      d["zoomed, scale"] = scale;
      if (!(scale > 1.2)) {
        fail("zoomed: two real Ctrl+wheel notches did not enlarge the page", {
          scale,
        });
      } else {
        await sleep(800);
        await singles(m, at.screen, "pad", "zoomed, div", d, fail, {
          front: false,
        });
        await shot(m, "zoomed");
      }
    }
  } finally {
    await quit(s);
    await site.close();
  }
}

/** A point of New tab on the screen (device px), at a part of its height, and whether the row is what the pointer finds there. */
const NEW_TAB = `
  const row = document.getElementById("vertical-tabs-newtab-button");
  const b = row.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height * arguments[0];
  const at = document.elementFromPoint(x, y);
  return { screen: [(mozInnerScreenX + x) * devicePixelRatio, (mozInnerScreenY + y) * devicePixelRatio],
    found: !!at && row.contains(at), under: at ? at.id || at.localName : null, lit: row.matches(":hover"),
    peek: document.documentElement.hasAttribute("hune-sidebar-peek"), tabs: gBrowser.tabs.length };`;

/** Logs what sends the compact sidebar away. */
const PEEK_LOG = `
  const log = window.__peekLog = [], t0 = Date.now(), root = document.documentElement;
  const what = (e) => e ? e.id || e.localName || String(e) : null;
  new MutationObserver(() => log.push([Date.now() - t0, "peek", root.hasAttribute("hune-sidebar-peek")]))
    .observe(root, { attributes: true, attributeFilter: ["hune-sidebar-peek"] });
  const side = document.getElementById("sidebar-container");
  for (const t of ["mouseenter", "mouseleave", "focusin", "focusout"]) {
    side.addEventListener(t, (e) => log.push([Date.now() - t0, t, what(e.target), what(e.relatedTarget), side.matches(":hover")]), true);
  }
  return true;`;

interface Row {
  screen: [number, number];
  found: boolean;
  under: string | null;
  lit: boolean;
  peek: boolean;
  tabs: number;
}

interface RowLayout {
  name: string;
  compact?: "left" | "full";
  float?: boolean;
  iconsOnly?: boolean;
}

const ROW_LAYOUTS: RowLayout[] = [
  { name: "sidebar" },
  { name: "icons only", iconsOnly: true },
  { name: "compact", compact: "left" },
  { name: "compact, icons only", compact: "left", iconsOnly: true },
  { name: "compact, floating", compact: "left", float: true },
  { name: "compact full", compact: "full" },
  { name: "compact full, icons only", compact: "full", iconsOnly: true },
];

/** Where the row is clicked, as parts of its height (#423: only its foot answered). */
const HEIGHTS = [0.5, 0.15, 0.85, 0.5];

export async function checkNewTabClick(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  const skip = realPointer();
  if (skip) return skip;
  const s = await start(bin, { headed: true, prefs: QUIET });
  const { m } = s;
  try {
    await sleep(3000);
    await chrome(
      m,
      `setToolbarVisibility(document.getElementById("PersonalToolbar"), "always", true, false);
       const parentGuid = PlacesUtils.bookmarks.toolbarGuid;
       return (async () => { for (let i = 0; i < 4; i++) await PlacesUtils.bookmarks.insert({ parentGuid, url: "https://example.org/" + i, title: "qa bookmark " + i }); return true; })();`,
    );
    await chrome(m, PEEK_LOG);
    for (const l of ROW_LAYOUTS) {
      await chrome(
        m,
        `const [compact, float, iconsOnly] = arguments;
         if (compact) Services.prefs.setStringPref("hune.compact.mode", compact);
         Services.prefs.setStringPref("hune.compact.sidebarMode", float ? "float" : "push");
         Services.prefs.setBoolPref("hune.compact.enabled", !!compact);
         window.__peekLog.length = 0;
         return (async () => {
           const tabs = document.getElementById("tabbrowser-tabs");
           if (!tabs.hasAttribute("expanded") !== iconsOnly) {
             await SidebarController.updateUIState({ ...SidebarController.getUIState(), launcherExpanded: !iconsOnly });
           }
           gBrowser.selectedBrowser.focus(); return true;
         })();`,
        [l.compact ?? null, !!l.float, !!l.iconsOnly],
      );
      await sleep(1200);
      await activate();
      if (l.compact) {
        // The cursor rests on the window's edge, then goes to the row.
        const edge = await chrome<[number, number]>(
          m,
          `return [mozInnerScreenX * devicePixelRatio + 1, (mozInnerScreenY + innerHeight / 2) * devicePixelRatio];`,
        );
        await user32([
          cursorTo(edge[0] + 300, edge[1]),
          pause(200),
          cursorTo(...edge),
          pause(100),
        ]);
        await sleep(500);
      }
      // The layout asked for, or the clicks prove nothing.
      const drawn = await chrome<
        { peek: boolean; iconsOnly: boolean; marks: number }
      >(
        m,
        `return { peek: document.documentElement.hasAttribute("hune-sidebar-peek"),
           iconsOnly: !document.getElementById("tabbrowser-tabs").hasAttribute("expanded"),
           marks: document.getElementById("PersonalToolbar").getBoundingClientRect().height };`,
      );
      const seen: unknown[] = [];
      let bad = drawn.peek !== !!l.compact ||
        drawn.iconsOnly !== !!l.iconsOnly ||
        // Compact full hides the top bar, bookmarks included.
        (l.compact !== "full" && drawn.marks < 20);
      for (const k of HEIGHTS) {
        const to = await chrome<Row>(m, NEW_TAB, [k]);
        await user32([cursorTo(...to.screen), pause(300)]);
        const before = await chrome<Row>(m, NEW_TAB, [k]);
        await user32(leftClick);
        await sleep(900);
        const at = await chrome<Row>(m, NEW_TAB, [k]);
        seen.push({ k, before, opened: at.tabs - before.tabs, after: at });
        bad ||= !before.found || !before.lit || at.tabs !== before.tabs + 1 ||
          !at.found || !at.lit;
      }
      const log = await chrome<unknown[]>(
        m,
        "return window.__peekLog.slice(0, 80);",
      );
      d[l.name] = { drawn, seen, log };
      try {
        Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
        await Deno.writeFile(
          path.join(
            OUT,
            "shots",
            `newtab-click-${l.name.replace(/\W+/g, "-")}.png`,
          ),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* a shot is evidence, not the check */ }
      if (bad) {
        f.push(
          finding(
            "newtab-click",
            `${l.name}: New tab does not answer every click`,
            JSON.stringify({ drawn, seen, log }).slice(0, 3000),
            "blocks daily use",
          ),
        );
      }
      await chrome(
        m,
        `while (gBrowser.tabs.length > 1) gBrowser.removeTab(gBrowser.tabs[gBrowser.tabs.length - 1], { animate: false }); return true;`,
      );
    }
  } finally {
    await quit(s);
  }
}
