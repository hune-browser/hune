// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: one click is one click (issue #196, YouTube: a
// single click on the video read as a double click, which toggles full
// screen). Real Windows input on the CI runner: the cursor set and clicked
// with user32, as a hand does, so the click goes through Windows' click
// count, the widget, the chrome window and every Hune listener on its way
// to the page.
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
  `Add-Type -Namespace HuneQaClick -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, int d, System.UIntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, System.IntPtr e); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h); [DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern uint GetDoubleClickTime();'`;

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
/** The title of the check's own window, the one clicked away from. */
const OTHER = "hune-qa-other-window";
/** A small window of the check's own, at the bottom left, over the sidebar. */
const OTHER_WINDOW =
  `Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.Form; $f.Text = '${OTHER}'; $f.StartPosition = 'Manual'; $f.Left = 0; $f.Top = 560; $f.Width = 220; $f.Height = 160; [void]$f.ShowDialog()`;
/**
 * That window to the front (Alt lets it take focus); prints "front" when
 * Windows reports it as the foreground window.
 */
const otherFront = [
  `$h = [HuneQaClick.U]::FindWindow($null, '${OTHER}')`,
  `if ($h -ne [System.IntPtr]::Zero) { ${
    key(0x12, true)
  }; [void][HuneQaClick.U]::SetForegroundWindow($h); ${
    key(0x12, false)
  }; Start-Sleep -Milliseconds 300; if ([HuneQaClick.U]::GetForegroundWindow() -eq $h) { 'front' } else { 'behind' } } else { 'none' }`,
];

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
 * Single real clicks, GAP_MS apart, at a screen point over `on`; `before`
 * runs before each click (with its own pause).
 */
async function singles(
  m: M,
  screen: [number, number],
  on: string,
  label: string,
  d: Record<string, unknown>,
  fail: (what: string, got: unknown) => void,
  { clicks = CLICKS, before = [] as string[], front = true } = {},
): Promise<void> {
  if (front) await activate();
  await clearLog(m);
  const lines = [cursorTo(...screen), pause(400)];
  for (let i = 0; i < clicks; i++) {
    lines.push(...before, cursorTo(...screen), ...leftClick, pause(GAP_MS));
  }
  const said = await user32(lines);
  await sleep(500);
  const log = await readLog(m);
  const judged = judgeSingles(log, clicks, on);
  d[label] = { at: screen, said, ...judged, log: log.slice(0, 80) };
  if (before.length) {
    // The window really was behind before each click, and came back.
    const fronts = said.split(/\s+/).filter((w) => w === "front").length;
    const blurs = log.filter((e) => e.t === "blur").length;
    if (fronts !== clicks || blurs < clicks) {
      fail(
        `${label}: the window was not behind another one before each click`,
        {
          said,
          blurs,
        },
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
  opts: { clicks?: number; before?: string[]; front?: boolean } = {},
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
    const other = new Deno.Command("powershell", {
      args: ["-NoProfile", "-NonInteractive", "-Command", OTHER_WINDOW],
      stdin: "null",
      stdout: "null",
      stderr: "null",
    }).spawn();
    try {
      const shown = await poll(
        () => user32([`[HuneQaClick.U]::FindWindow($null, '${OTHER}')`]),
        (h) => h !== "" && h !== "0",
        20,
      );
      d.otherWindow = shown;
      if (!shown || shown === "0") {
        fail("the other window to click away from did not open", shown);
      } else {
        await singlesOn(m, "pad", "from another window, div", d, fail, {
          clicks: 4,
          front: false,
          before: [...otherFront, pause(600)],
        });
      }
    } finally {
      try {
        other.kill();
      } catch { /* gone */ }
      await other.status;
    }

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
