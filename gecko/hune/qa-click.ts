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
//                and one click of detail 1, never a dblclick nor a full
//                screen change; in the sidebar layout and in compact mode;
//                in full screen (entered by a real double click) a single
//                click keeps it. A YouTube embed gets the same clicks; what
//                it does is recorded, not judged (the network and YouTube's
//                player are not Hune's).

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

/** Every mouse event of the page, in capture, with its click count. */
const LOGGER = `
window.__log = [];
const what = (e) => e.target && (e.target.id || e.target.localName) || "?";
for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick"]) {
  window.addEventListener(t, (e) => __log.push({ t, on: what(e), detail: e.detail,
    button: e.button, trusted: e.isTrusted, ms: Math.round(e.timeStamp) }), true);
}
document.addEventListener("fullscreenchange", () => __log.push({ t: "fullscreenchange",
  on: document.fullscreenElement ? what({ target: document.fullscreenElement }) : null,
  ms: Math.round(performance.now()) }));
// As YouTube's player does: a double click toggles full screen.
const toggle = (el) => () => document.fullscreenElement
  ? document.exitFullscreen() : el.requestFullscreen();
`;

const PAGE = `<!doctype html><title>clicks</title>
<style>
  html, body { margin: 0; height: 100%; background: #1d2633; }
  #pad { position: absolute; left: 60px; top: 60px; width: 560px; height: 315px; background: #3a5a7a; }
  #v { position: absolute; left: 680px; top: 60px; width: 400px; height: 225px; background: #000; }
  #pad:fullscreen { left: 0; top: 0; }
</style>
<div id="pad"></div>
<canvas id="c" width="64" height="36" hidden></canvas>
<video id="v" muted></video>
<script>
${LOGGER}
pad.addEventListener("dblclick", toggle(pad));
v.addEventListener("dblclick", toggle(v));
const c = document.getElementById("c"), x = c.getContext("2d");
let n = 0;
setInterval(() => { x.fillStyle = "hsl(" + (n++ * 30 % 360) + ",60%,50%)"; x.fillRect(0, 0, 64, 36); }, 100);
v.srcObject = c.captureStream(10);
v.play();
</script>`;

/** Big Buck Bunny (Blender Foundation), embeddable. */
const YOUTUBE_PAGE = `<!doctype html><title>youtube</title>
<style>html, body { margin: 0; background: #111; }
  #yt { position: absolute; left: 60px; top: 60px; width: 800px; height: 450px; border: 0; }</style>
<iframe id="yt" src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ"
  allow="autoplay; fullscreen" allowfullscreen></iframe>
<script>${LOGGER}</script>`;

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

/** Runs user32 calls in one PowerShell (the CI runner only). */
async function user32(lines: string[]): Promise<void> {
  const head =
    `Add-Type -Namespace HuneQaClick -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, int d, System.UIntPtr e);'`;
  const out = await new Deno.Command("powershell", {
    args: [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      [head, ...lines].join("; "),
    ],
    stdout: "null",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
}

async function doubleClickTime(): Promise<number | null> {
  try {
    const out = await new Deno.Command("powershell", {
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Add-Type -Namespace HuneQaClickT -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetDoubleClickTime();'; [HuneQaClickT.U]::GetDoubleClickTime()`,
      ],
      stdout: "piped",
      stderr: "null",
    }).output();
    const n = Number(new TextDecoder().decode(out.stdout).trim());
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

const cursorTo = (x: number, y: number) =>
  `[void][HuneQaClick.U]::SetCursorPos(${Math.round(x)}, ${Math.round(y)})`;
const pause = (ms: number) => `Start-Sleep -Milliseconds ${ms}`;
const leftClick = [
  `[HuneQaClick.U]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero)`,
  pause(40),
  `[HuneQaClick.U]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)`,
];

/**
 * The screen point (device px) of the centre of a page element, and the
 * element the page finds there (a hit test, so nothing of the window lies
 * over it).
 */
async function target(
  m: M,
  id: string,
): Promise<
  { screen: [number, number]; hit: string; client: [number, number] } | null
> {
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
  const [sx, sy, dpr, bl, bt, zoom] = await chrome<number[]>(
    m,
    `const b = gBrowser.selectedBrowser.getBoundingClientRect();
     return [mozInnerScreenX, mozInnerScreenY, devicePixelRatio, b.left, b.top, gBrowser.selectedBrowser.fullZoom ?? 1];`,
  );
  const x = (sx + bl + box[0] * zoom) * dpr;
  const y = (sy + bt + box[1] * zoom) * dpr;
  return { screen: [x, y], hit, client: box };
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

/** What a series of single clicks should have given, and what it did. */
function judgeSingles(log: Logged[], clicks: number) {
  const count = (t: string) => log.filter((e) => e.t === t).length;
  const clickEvents = log.filter((e) => e.t === "click");
  return {
    mousedown: count("mousedown"),
    mouseup: count("mouseup"),
    click: count("click"),
    dblclick: count("dblclick"),
    fullscreenchange: count("fullscreenchange"),
    details: [...new Set(clickEvents.map((e) => e.detail))],
    untrusted: log.filter((e) => e.trusted === false).length,
    ok: count("mousedown") === clicks && count("mouseup") === clicks &&
      count("click") === clicks && count("dblclick") === 0 &&
      count("fullscreenchange") === 0 &&
      clickEvents.every((e) => e.detail === 1) &&
      log.every((e) => e.trusted !== false),
  };
}

/** Single real clicks, GAP_MS apart, on the centre of an element. */
async function singles(
  m: M,
  id: string,
  label: string,
  d: Record<string, unknown>,
  fail: (what: string, got: unknown) => void,
): Promise<void> {
  const t = await target(m, id);
  if (!t || t.hit !== id) {
    fail(`${label}: the ${id} is not under its own centre`, t);
    return;
  }
  await activate();
  await clearLog(m);
  const lines = [cursorTo(...t.screen), pause(400)];
  for (let i = 0; i < CLICKS; i++) lines.push(...leftClick, pause(GAP_MS));
  await user32(lines);
  await sleep(500);
  const log = await readLog(m);
  const judged = judgeSingles(log, CLICKS);
  d[label] = { at: t, ...judged, log: log.slice(0, 80) };
  if (!judged.ok) {
    fail(
      `${label}: ${CLICKS} single clicks ${GAP_MS} ms apart were not ${CLICKS} clicks of detail 1 (dblclick ${judged.dblclick}, full screen changes ${judged.fullscreenchange})`,
      { ...judged, log: log.slice(0, 40) },
    );
  }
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
  const site = serve((req) =>
    new Response(
      new URL(req.url).pathname === "/yt" ? YOUTUBE_PAGE : PAGE,
      { headers: { "content-type": "text/html" } },
    )
  );
  const s = await start(bin, { headed: true, prefs: QUIET });
  const { m } = s;
  try {
    d.doubleClickTimeMs = await doubleClickTime();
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

    for (const layout of ["sidebar", "compact"]) {
      if (layout === "compact") {
        await chrome(
          m,
          `Services.prefs.setStringPref("hune.compact.mode", "left");
           Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
        );
        await sleep(1500);
      }
      await singles(m, "pad", `${layout}, div`, d, fail);
      await singles(m, "v", `${layout}, playing video`, d, fail);
      await shot(m, layout);
    }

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
          {
            entered,
            log: enterLog,
          },
        );
      } else {
        await sleep(2000);
        const inFull = await target(m, "pad");
        if (!inFull || inFull.hit !== "pad") {
          fail("full screen: the div is not under the screen's centre", inFull);
        } else {
          await clearLog(m);
          const lines = [cursorTo(...inFull.screen), pause(400)];
          for (let i = 0; i < 5; i++) lines.push(...leftClick, pause(GAP_MS));
          await user32(lines);
          await sleep(500);
          const log = await readLog(m);
          const still = await fullscreenOf(m);
          const judged = judgeSingles(log, 5);
          d["full screen, single clicks"] = {
            at: inFull,
            still,
            ...judged,
            log,
          };
          await shot(m, "fullscreen");
          if (still !== "pad" || !judged.ok) {
            fail(
              "full screen: single clicks left full screen or were read as a double click",
              { still, ...judged, log: log.slice(0, 40) },
            );
          }
        }
        await content(
          m,
          "if (document.fullscreenElement) document.exitFullscreen(); return true;",
        );
        await poll(() => fullscreenOf(m), (v) => v === null, 10);
      }
    }

    // YouTube itself (an embed): recorded only.
    try {
      await chrome(
        m,
        `Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
      );
      await openTab(m, `${site.origin}/yt`);
      await sleep(8000);
      const yt = await target(m, "yt");
      if (yt) {
        await activate();
        await clearLog(m);
        const lines = [cursorTo(...yt.screen), pause(400)];
        for (let i = 0; i < 6; i++) lines.push(...leftClick, pause(GAP_MS));
        await user32(lines);
        await sleep(1000);
        d["youtube embed, single clicks"] = {
          at: yt,
          fullscreen: await fullscreenOf(m),
          log: await readLog(m),
        };
        await shot(m, "youtube");
        await content(
          m,
          "if (document.fullscreenElement) document.exitFullscreen(); return true;",
        );
      } else {
        d["youtube embed, single clicks"] = "the embed was not laid out";
      }
    } catch (e) {
      d["youtube embed, single clicks"] = `not run: ${
        e instanceof Error ? e.message : e
      }`;
    }
  } finally {
    await quit(s);
    await site.close();
  }
}
