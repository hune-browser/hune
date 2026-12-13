// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: video of the real window for the README (docs-video).
//   docs-video  runs only with --only docs-video, on the Windows CI runner. The
//               screen is set to 1920x1080 when the runner allows it, the
//               window to 1280x800, and ffmpeg's gdigrab records its client
//               area within DWM's visible frame, 1 px in (each side moved in
//               again while it is a border line), at 30 fps with the cursor
//               (v-window-around.png keeps the frame and 4 px around), while the
//               real Windows cursor and keyboard drive it (user32 through one
//               PowerShell helper: eased glides of 10 ms steps, real clicks,
//               drags and keys). One clip per feature, written lossless to
//               shots/docs-media/v-<scene>.mkv with the grab times kept
//               (no duplicated frames), so the real frame rate is measured,
//               and v-<scene>-cursor.txt, the cursor's path (Unix ms, x, y,
//               m|d|u) to draw it on the clip when the runner hides it:
//                 tour     a new tab, its address typed (with http://: the
//                          pages are http), a tab dragged onto another into
//                          a folder named in its editor, fold, unfold, a
//                          space switch and back
//                 spaces   the space menu, Edit, the five colours, Save
//                 compact  the sidebar's edge dragged to icons only and back,
//                          Ctrl+B hides the sidebar, a peek from the left
//                          edge, Ctrl+B again
//                 panel    the shield's site panel, protection off and on
//                 theme    Settings, Appearance: night, then day
//               Then the site's loops, loop-<theme>-<step>.mkv, day and
//               night, in a fresh window per theme sized as the docs-matrix
//               stills (a 1440x900 client area, the same spaces, tabs and
//               address): tabs (Reading list, Trail map, New tab closed,
//               back to Field notes), compact (the sidebar button to icons
//               and back, Ctrl+B three times: sidebar hidden, both bars
//               hidden, all shown), colour (the space card's five
//               colours, back to orange, the name selected again; then
//               m-<theme>-edit-<colour>-grab.png, the five states grabbed
//               from the screen: the card's backdrop blur is only there),
//               spaces
//               (Work, Studies, Personal). Each starts and ends on its first
//               still's state with the cursor resting on the page; from/to
//               (Unix ms) mark the loop in the clip, box the client area to
//               pad the crop back to, loop-<theme>-<step>-ref.png the window
//               at the start (hune/ci/loops.ts makes the web files).
//               Pages are served on localhost (demoServer, port 80 when it
//               can be had). It fails only when a clip's
//               first or last row or column is a border line (the desktop
//               or the window's frame), read on frames of the clip.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import { type Finding, finding, quit, sleep, start } from "./qa-core.ts";
import { activate } from "./qa-rc14.ts";
import {
  chrome,
  DEMO_SPACES,
  DEMO_TABS,
  demoServer,
  DIR,
  OPEN_CARD,
  QUIET,
  TABS_SETUP,
} from "./qa-media.ts";

// 60 was tried: a 1280x800 grab takes about 20 ms on the runner, so it
// kept 40 fps with uneven gaps of 17 and 33 ms; 30 keeps an even pace.
const FPS = 30;

async function where(exe: string): Promise<string> {
  const out = await new Deno.Command("where", {
    args: [exe],
    stdout: "piped",
    stderr: "null",
  }).output();
  return out.success
    ? new TextDecoder().decode(out.stdout).split(/\r?\n/)[0].trim()
    : "";
}

async function ffmpegExes(): Promise<[string, string]> {
  let exe = await where("ffmpeg");
  if (!exe) {
    await new Deno.Command("choco", {
      args: ["install", "ffmpeg", "-y", "--no-progress"],
      stdout: "null",
      stderr: "null",
    }).output();
    exe = await where("ffmpeg");
  }
  if (!exe) throw new Error("no ffmpeg on this runner");
  return [exe, (await where("ffprobe")) || "ffprobe"];
}

async function ps(script: string): Promise<string> {
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "piped",
    stderr: "piped",
  }).output();
  return (new TextDecoder().decode(out.stdout) +
    new TextDecoder().decode(out.stderr)).trim();
}

/** Sets the screen to the first mode of `modes` the display accepts. */
async function screenMode(modes: [number, number][]): Promise<string> {
  const cs = `
using System; using System.Runtime.InteropServices;
public static class HuneScreen {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public struct DM {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string a;
    public short b, c, size, e; public int fields, px, py, o, fo;
    public short g, h, i, j, k;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string l;
    public short logp; public int bits, w, hh, flags, freq, m1, m2, m3, m4, m5, m6, m7, m8;
  }
  [DllImport("user32.dll")] static extern int EnumDisplaySettings(string d, int n, ref DM m);
  [DllImport("user32.dll")] static extern int ChangeDisplaySettings(ref DM m, int f);
  public static int Set(int w, int h) {
    var m = new DM(); m.size = (short)Marshal.SizeOf(m);
    if (EnumDisplaySettings(null, -1, ref m) == 0) return -100;
    m.w = w; m.hh = h; m.fields = 0x80000 | 0x100000;
    return ChangeDisplaySettings(ref m, 0);
  }
}`;
  const tries = modes.map(([w, h]) =>
    `if (-not $done) { $r = [HuneScreen]::Set(${w}, ${h}); $log += "${w}x${h}=$r "; if ($r -eq 0) { $done = $true } }`
  ).join("; ");
  return await ps(
    `Add-Type -TypeDefinition @'\n${cs}\n'@\n$done = $false; $log = ''; ${tries}; $log`,
  );
}

/** The window's visible frame (DWM) and outer rect, screen device px. */
async function frameBounds(): Promise<
  { frame: number[]; outer: number[] } | null
> {
  const out = await ps(
    `Add-Type -Namespace HuneQaV -Name W -MemberDefinition '[StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; } [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(System.IntPtr h, int a, out R r, int s); [DllImport("user32.dll")] public static extern bool GetWindowRect(System.IntPtr h, out R r);'
     $w = Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
     if ($w) { $f = New-Object HuneQaV.W+R; $o = New-Object HuneQaV.W+R
       [void][HuneQaV.W]::DwmGetWindowAttribute($w.MainWindowHandle, 9, [ref]$f, 16)
       [void][HuneQaV.W]::GetWindowRect($w.MainWindowHandle, [ref]$o)
       "$($f.l) $($f.t) $($f.r) $($f.b) $($o.l) $($o.t) $($o.r) $($o.b)" }`,
  );
  const n = out.split(/\s+/).map(Number);
  if (n.length !== 8 || n.some((v) => !Number.isFinite(v))) return null;
  return { frame: n.slice(0, 4), outer: n.slice(4) };
}

/** The real cursor and keyboard: one PowerShell reading commands. */
const INPUT_PS = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
public static class HuneIn {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X; public int Y; }
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, int d, UIntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern short VkKeyScan(char c);
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint p);
  [DllImport("kernel32.dll")] static extern void GetSystemTimePreciseAsFileTime(out long t);
  [StructLayout(LayoutKind.Sequential)] public struct CI { public int size; public int flags; public IntPtr h; public P pt; }
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CI c);
  [StructLayout(LayoutKind.Sequential)] public struct MK { public uint size, flags, max, time, ctrl, r1, r2; }
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, ref MK m, uint f);
  static HuneIn() { timeBeginPeriod(1); }
  // Each cursor position with its time (Unix ms, the clock of gdigrab's
  // frame times): the runner may hide the cursor, so it is drawn after.
  static System.Text.StringBuilder log = new System.Text.StringBuilder();
  static double Now() { long t; GetSystemTimePreciseAsFileTime(out t); return (t - 116444736000000000L) / 10000.0; }
  static void Note(int x, int y, string what) {
    log.Append(Now().ToString("F1", System.Globalization.CultureInfo.InvariantCulture)).Append(' ').Append(x).Append(' ').Append(y).Append(' ').Append(what).Append(';');
  }
  static void SetCursor(int x, int y) { SetCursorPos(x, y); Note(x, y, "m"); }
  public static void Mark() { log.Clear(); P a; GetCursorPos(out a); Note(a.X, a.Y, "m"); }
  public static string Dump() { var s = log.ToString(); log.Clear(); return s; }
  public static string Shown() { var c = new CI(); c.size = Marshal.SizeOf(c); GetCursorInfo(ref c); return c.flags.ToString(); }
  public static string MouseKeys() {
    var m = new MK(); m.size = (uint)Marshal.SizeOf(m); m.flags = 3; m.max = 100; m.time = 1000; m.ctrl = 1;
    return SystemParametersInfo(0x37, m.size, ref m, 2).ToString();
  }
  static void Until(Stopwatch sw, double ms) {
    while (sw.Elapsed.TotalMilliseconds < ms) {
      if (ms - sw.Elapsed.TotalMilliseconds > 2) Thread.Sleep(1); else Thread.SpinWait(100);
    }
  }
  public static void Glide(int x, int y, int ms) {
    P a; GetCursorPos(out a);
    int steps = Math.Max(1, ms / 10);
    var sw = Stopwatch.StartNew();
    for (int i = 1; i <= steps; i++) {
      double t = (double)i / steps;
      double e = t < 0.5 ? 4 * t * t * t : 1 - Math.Pow(-2 * t + 2, 3) / 2;
      SetCursor((int)Math.Round(a.X + (x - a.X) * e), (int)Math.Round(a.Y + (y - a.Y) * e));
      Until(sw, ms * t);
    }
  }
  public static void Button(uint f) {
    mouse_event(f, 0, 0, 0, UIntPtr.Zero);
    P a; GetCursorPos(out a); Note(a.X, a.Y, (f & 0x0A) != 0 ? "d" : "u");
  }
  public static void Key(byte vk, bool up) { keybd_event(vk, 0, up ? 2u : 0u, UIntPtr.Zero); }
  public static void Type(string s, int ms) {
    foreach (char c in s) {
      short v = VkKeyScan(c); byte vk = (byte)(v & 0xff); bool shift = (v & 0x100) != 0;
      if (shift) Key(0x10, false);
      Key(vk, false); Thread.Sleep(14); Key(vk, true);
      if (shift) Key(0x10, true);
      Thread.Sleep(ms);
    }
  }
}
'@
[Console]::Out.WriteLine('ready'); [Console]::Out.Flush()
while ($true) {
  $l = [Console]::In.ReadLine()
  if ($null -eq $l) { break }
  $a = $l.Split(' ', 2)
  try {
    switch ($a[0]) {
      'glide' { $n = $a[1].Split(' '); [HuneIn]::Glide([int]$n[0], [int]$n[1], [int]$n[2]) }
      'down' { [HuneIn]::Button(2) }
      'up' { [HuneIn]::Button(4) }
      'rdown' { [HuneIn]::Button(8) }
      'rup' { [HuneIn]::Button(16) }
      'key' { $n = $a[1].Split(' '); [HuneIn]::Key([byte][int]$n[0], $n[1] -eq 'up') }
      'type' { [HuneIn]::Type($a[1], 60) }
      'mark' { [HuneIn]::Mark() }
      'dump' { $r = [HuneIn]::Dump() }
      'shown' { $r = [HuneIn]::Shown() }
      'mousekeys' { $r = [HuneIn]::MouseKeys() + ' ' + [HuneIn]::Shown() }
    }
    if ($r) { [Console]::Out.WriteLine('ok ' + $r); $r = $null } else { [Console]::Out.WriteLine('ok') }
  } catch { [Console]::Out.WriteLine('err ' + $_.Exception.Message) }
  [Console]::Out.Flush()
}
`;

class Input {
  #child: Deno.ChildProcess;
  #w: WritableStreamDefaultWriter<Uint8Array>;
  #r: ReadableStreamDefaultReader<string>;
  #buf = "";

  private constructor(child: Deno.ChildProcess) {
    this.#child = child;
    this.#w = child.stdin.getWriter();
    this.#r = child.stdout.pipeThrough(new TextDecoderStream()).getReader();
  }

  static async open(dir: string): Promise<Input> {
    const file = path.join(dir, "docs-video-input.ps1");
    await Deno.writeTextFile(file, INPUT_PS);
    const child = new Deno.Command("powershell", {
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        file,
      ],
      stdin: "piped",
      stdout: "piped",
      stderr: "null",
    }).spawn();
    const input = new Input(child);
    const first = await input.#line();
    if (first !== "ready") throw new Error(`input helper: ${first}`);
    return input;
  }

  async #line(): Promise<string> {
    while (!this.#buf.includes("\n")) {
      const { value, done } = await this.#r.read();
      if (done) throw new Error("input helper ended");
      this.#buf += value;
    }
    const i = this.#buf.indexOf("\n");
    const line = this.#buf.slice(0, i).trim();
    this.#buf = this.#buf.slice(i + 1);
    return line;
  }

  async send(cmd: string): Promise<string> {
    await this.#w.write(new TextEncoder().encode(cmd + "\n"));
    const r = await this.#line();
    if (r !== "ok" && !r.startsWith("ok ")) {
      throw new Error(`input "${cmd}": ${r}`);
    }
    return r.slice(3);
  }

  glide(p: number[], ms: number) {
    return this.send(`glide ${Math.round(p[0])} ${Math.round(p[1])} ${ms}`);
  }

  async click(right = false) {
    await this.send(right ? "rdown" : "down");
    await sleep(70);
    await this.send(right ? "rup" : "up");
  }

  async key(vk: number, mods: number[] = []) {
    for (const m of mods) await this.send(`key ${m} down`);
    await this.send(`key ${vk} down`);
    await sleep(30);
    await this.send(`key ${vk} up`);
    for (const m of [...mods].reverse()) await this.send(`key ${m} up`);
  }

  async close() {
    try {
      await this.#w.close();
    } catch { /* gone */ }
    try {
      await this.#child.status;
    } catch { /* gone */ }
  }
}

const VK = { enter: 0x0d, escape: 0x1b, ctrl: 0x11, a: 0x41 };

/** Screen device px of a point of an element, popups included. */
const PT = `
const pt = (el, fx = 0.5, fy = 0.5) => {
  if (!el) return null;
  const b = el.getBoundingClientRect();
  if (!b.width && !b.height) return null;
  const k = devicePixelRatio;
  let x = mozInnerScreenX + b.left + b.width * fx, y = mozInnerScreenY + b.top + b.height * fy;
  const pop = el.closest("menupopup, panel");
  if (pop && pop.getOuterScreenRect) {
    const r = pop.getOuterScreenRect();
    if (r.width && (x < r.left || x > r.right || y < r.top || y > r.bottom)) {
      const pb = pop.getBoundingClientRect();
      x = r.left + (r.width - pb.width) / 2 + (b.left - pb.left) + b.width * fx;
      y = r.top + (r.height - pb.height) / 2 + (b.top - pb.top) + b.height * fy;
    }
  }
  return [Math.round(x * k), Math.round(y * k)];
};
const tabOf = (end) => gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.spec.endsWith(end));
`;

/**
 * How much of each edge line of a frame (rgb24) stands out from the line
 * 3 px inside: lighter by more than 12 (the white line of the frame's top)
 * or apart by more than 40 (the desktop, a dark frame edge). A border line
 * runs the whole length: over 85 % of it. The window's own parts never do
 * (the peeking sidebar's shadow at the left edge is darker, by about 20).
 */
export function edgeLines(
  px: Uint8Array,
  w: number,
  h: number,
): Record<string, number> {
  const at = (x: number, y: number) => (y * w + x) * 3;
  const apart = (i: number, j: number) => {
    let lighter = 0;
    let far = 0;
    for (let c = 0; c < 3; c++) {
      lighter = Math.max(lighter, px[i + c] - px[j + c]);
      far = Math.max(far, Math.abs(px[i + c] - px[j + c]));
    }
    return lighter > 12 || far > 40 ? 13 : 0;
  };
  const row = (y: number, ref: number) => {
    let n = 0;
    for (let x = 4; x < w - 4; x++) if (apart(at(x, y), at(x, ref)) > 12) n++;
    return n / (w - 8);
  };
  const col = (x: number, ref: number) => {
    let n = 0;
    for (let y = 4; y < h - 4; y++) if (apart(at(x, y), at(ref, y)) > 12) n++;
    return n / (h - 8);
  };
  return {
    top: row(0, 3),
    bottom: row(h - 1, h - 4),
    left: col(0, 3),
    right: col(w - 1, w - 4),
  };
}

const lined = (e: Record<string, number>) =>
  Object.entries(e).filter(([, v]) => v > 0.85).map(([k]) => k);

export async function checkDocsVideo(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const [ffmpeg, ffprobe] = await ffmpegExes();
  Deno.mkdirSync(DIR, { recursive: true });
  d.screenMode = await screenMode([[1920, 1080], [1680, 1050], [1600, 900], [
    1440,
    900,
  ], [1366, 768]]);
  const { server, base } = await demoServer(d);
  let s = await start(bin, {
    headed: true,
    prefs: {
      ...QUIET,
      "hune.theme.mode": "day",
      "intl.locale.requested": "en-US",
    },
  });
  const g = <T = unknown>(code: string, args: unknown[] = []) =>
    chrome<T>(s.m, code, args);
  const at = (expr: string) => g<number[] | null>(`${PT} return ${expr};`);
  let input: Input | null = null;

  /** One grab of a rectangle, as rgb24. */
  const grab = async (r: number[]) => {
    const out = await new Deno.Command(ffmpeg, {
      args: [
        "-v",
        "error",
        "-f",
        "gdigrab",
        "-draw_mouse",
        "0",
        "-offset_x",
        String(r[0]),
        "-offset_y",
        String(r[1]),
        "-video_size",
        `${r[2]}x${r[3]}`,
        "-i",
        "desktop",
        "-frames:v",
        "1",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
      ],
      stdout: "piped",
      stderr: "null",
    }).output();
    return out.stdout;
  };
  /** A frame of a clip at `t` seconds, as rgb24. */
  const frameOf = async (file: string, t: number) =>
    (await new Deno.Command(ffmpeg, {
      args: [
        "-v",
        "error",
        "-ss",
        t.toFixed(2),
        "-i",
        file,
        "-frames:v",
        "1",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
      ],
      stdout: "piped",
      stderr: "null",
    }).output()).stdout;
  /** The grab times of a clip: frames, real rate, longest gap. */
  const timing = async (file: string) => {
    const out = await new Deno.Command(ffprobe, {
      args: [
        "-v",
        "error",
        "-select_streams",
        "v",
        "-show_entries",
        "packet=pts_time",
        "-of",
        "csv=p=0",
        file,
      ],
      stdout: "piped",
      stderr: "null",
    }).output();
    const ts = new TextDecoder().decode(out.stdout).split(/\r?\n/)
      .map(Number).filter((v) => Number.isFinite(v) && v >= 0)
      .sort((a, b) => a - b);
    if (ts.length < 2) return { frames: ts.length };
    let gap = 0;
    let late = 0;
    for (let i = 1; i < ts.length; i++) {
      const dt = ts[i] - ts[i - 1];
      gap = Math.max(gap, dt);
      if (dt > 1.5 / FPS) late++;
    }
    const seconds = ts[ts.length - 1] - ts[0];
    return {
      frames: ts.length,
      seconds: +seconds.toFixed(2),
      fps: +((ts.length - 1) / seconds).toFixed(1),
      maxGapMs: Math.round(gap * 1000),
      gapsOverOneAndHalfFrames: late,
    };
  };

  let screen = { w: 1920, h: 1080 };
  /** The window's client area at exactly `iw` x `ih`, centred, 20 px down. */
  const place = async (iw: number, ih: number) => {
    let ow = Math.min(iw + 16, screen.w - 40);
    let oh = Math.min(ih + 8, screen.h - 60);
    let got: number[] = [];
    for (let i = 0; i < 4; i++) {
      await g(
        `window.moveTo(${
          Math.round((screen.w - ow) / 2)
        }, 20); window.resizeTo(${ow}, ${oh}); return true;`,
      );
      await sleep(900);
      got = await g<number[]>(`return [innerWidth, innerHeight];`);
      if (got[0] === iw && got[1] === ih) break;
      ow += iw - got[0];
      oh += ih - got[1];
    }
    return got;
  };

  /**
   * The crop: the client area inside the visible frame, 1 px in, each side
   * moved in again while it is a border line (at most 4 px). `box` is the
   * client area itself, to pad the clip back to it.
   */
  const measure = async (around: string) => {
    await activate();
    const bounds = await frameBounds();
    const inner = await g<number[]>(
      `const k = devicePixelRatio; return [mozInnerScreenX * k, mozInnerScreenY * k, innerWidth * k, innerHeight * k];`,
    );
    if (!bounds) throw new Error("no window bounds");
    const [fl, ft, fr, fb] = bounds.frame;
    // The window and 4 px around it, kept to look at its edges.
    const ar = [fl - 4, ft - 4, (fr - fl + 8) & ~1, (fb - ft + 8) & ~1];
    const aroundPx = await grab(ar);
    const png = new Deno.Command(ffmpeg, {
      args: [
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-video_size",
        `${ar[2]}x${ar[3]}`,
        "-i",
        "-",
        "-frames:v",
        "1",
        path.join(DIR, around),
      ],
      stdin: "piped",
      stdout: "null",
      stderr: "null",
    }).spawn();
    const pw = png.stdin.getWriter();
    await pw.write(aroundPx);
    await pw.close();
    await png.status;
    const [ix, iy, iw, ih] = inner;
    const box = [
      Math.max(fl, ix),
      Math.max(ft, iy),
      Math.min(fr, ix + iw),
      Math.min(fb, iy + ih),
    ];
    const ins: Record<string, number> = {
      left: 1,
      top: 1,
      right: 1,
      bottom: 1,
    };
    let crop: number[] = [];
    const probes: unknown[] = [];
    for (let round = 0; round < 5; round++) {
      const x = box[0] + ins.left;
      const y = box[1] + ins.top;
      crop = [
        x,
        y,
        (box[2] - ins.right - x) & ~1,
        (box[3] - ins.bottom - y) & ~1,
      ];
      const px = await grab(crop);
      if (px.length !== crop[2] * crop[3] * 3) {
        probes.push({ crop, bytes: px.length });
        break;
      }
      const e = edgeLines(px, crop[2], crop[3]);
      probes.push({ crop, edges: e });
      const bad = lined(e);
      if (!bad.length) break;
      for (const side of bad) ins[side]++;
    }
    return { bounds, inner, box, crop, probes };
  };

  /** Records `play` on the crop, lossless, with the cursor's path. */
  const record = async (
    name: string,
    play: () => Promise<void>,
    crop: number[],
    extra: Record<string, unknown> = {},
  ) => {
    const inp = input!;
    const file = path.join(DIR, `v-${name}.mkv`);
    await inp.send("mark");
    const spawned = Date.now();
    const child = new Deno.Command(ffmpeg, {
      args: [
        "-y",
        "-nostats",
        "-loglevel",
        "info",
        "-f",
        "gdigrab",
        "-framerate",
        String(FPS),
        "-draw_mouse",
        "1",
        "-offset_x",
        String(crop[0]),
        "-offset_y",
        String(crop[1]),
        "-video_size",
        `${crop[2]}x${crop[3]}`,
        "-i",
        "desktop",
        "-fps_mode",
        "passthrough",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "0",
        "-pix_fmt",
        "yuv444p",
        file,
      ],
      stdin: "piped",
      stdout: "null",
      stderr: "piped",
    }).spawn();
    await sleep(900);
    const t0 = Date.now();
    try {
      await play();
    } catch (e) {
      d[`${name}-error`] = String(e);
    }
    const t1 = Date.now();
    d[`${name}-ms`] = t1 - t0;
    await sleep(300);
    const w = child.stdin.getWriter();
    await w.write(new TextEncoder().encode("q"));
    await w.close();
    const done = await child.output();
    const log = new TextDecoder().decode(done.stderr).trim();
    // The cursor's path, Unix ms: drawn on the clip from gdigrab's first
    // frame time (its input's "start", Unix seconds).
    await Deno.writeTextFile(
      path.join(DIR, `v-${name}-cursor.txt`),
      (await inp.send("dump")).replaceAll(";", "\n"),
    );
    const result: Record<string, unknown> = {
      start: Number(/start: ([\d.]+)/.exec(log)?.[1] ?? NaN),
      spawned,
      // The scene itself, Unix ms: a loop is cut from `from` to `to`.
      from: t0,
      to: t1,
      crop,
      ...extra,
      log: log.slice(-1500),
    };
    d[name] = result;
    try {
      result.bytes = Deno.statSync(file).size;
    } catch {
      return;
    }
    result.timing = await timing(file);
    // The edges, on frames through the clip.
    const seconds = (result.timing as { seconds?: number }).seconds ?? 0;
    const bad: unknown[] = [];
    for (let i = 0; i < 8; i++) {
      const t = 0.2 + (seconds - 0.4) * i / 7;
      const px = await frameOf(file, Math.max(0, t));
      if (px.length !== crop[2] * crop[3] * 3) continue;
      const e = edgeLines(px, crop[2], crop[3]);
      if (lined(e).length) bad.push({ t: +t.toFixed(2), edges: e });
    }
    result.edgesLined = bad;
    if (bad.length) {
      f.push(
        finding(
          "docs-video",
          `${name}: an edge of the clip is a border line`,
          JSON.stringify(bad).slice(0, 2000),
          "cosmetic",
          "gecko/hune/qa-video.ts",
        ),
      );
    }
  };

  const go = async (expr: string, ms = 650) => {
    const p = await at(expr);
    if (!p) throw new Error(`not on screen: ${expr}`);
    await input!.glide(p, ms);
  };
  const waitFor = async (expr: string, seconds = 3) => {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      if (await at(expr)) return true;
      await sleep(80);
    }
    return false;
  };
  const rest = () =>
    at(`pt(document.getElementById("tabbrowser-tabbox"), 0.62, 0.55)`);

  try {
    await sleep(3500);
    await activate();
    screen = await g<{ w: number; h: number }>(
      `const k = devicePixelRatio; return { w: screen.width * k, h: screen.height * k };`,
    );
    d.screen = screen;
    // A 1280x800 client area for the README clips.
    await place(1280, 800);
    await g(
      `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(["Personal", "Work"]) })); return true;`,
    );
    await sleep(3000);
    const readme = await measure("v-window-around.png");
    d.bounds = readme.bounds;
    d.inner = readme.inner;
    d.crop = readme.crop;
    d.cropProbes = readme.probes;
    const crop = readme.crop;

    input = await Input.open(DIR);
    const inp = input;
    // Without a mouse, Windows hides the cursor; MouseKeys shows it.
    d.cursorShown = await inp.send("shown");
    d.mouseKeys = await inp.send("mousekeys");
    const addTab = (p: string, select = true) =>
      g(
        `const t = gBrowser.addTrustedTab(${JSON.stringify(base + p)}); ${
          select ? "gBrowser.selectedTab = t;" : ""
        } return true;`,
      );

    const scenes: Record<string, {
      setup: () => Promise<void>;
      play: () => Promise<void>;
    }> = {
      tour: {
        setup: async () => {
          await addTab("/field-notes");
          await sleep(500);
          await addTab("/reading-list");
          await sleep(500);
          await g(
            `gBrowser.selectedTab = gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.spec.endsWith("/field-notes")); return true;`,
          );
        },
        play: async () => {
          await sleep(700);
          await go(
            `pt(document.getElementById("vertical-tabs-newtab-button"))`,
          );
          await sleep(250);
          await inp.click();
          await sleep(650);
          await inp.send(`type ${base}/trail-map`);
          await sleep(250);
          await inp.key(VK.enter);
          await sleep(1300);
          // A real drag: Reading list onto Field notes makes a folder.
          // Firefox groups while the dragged row overlaps the other one by
          // less than its move-over threshold (80 %): about half a row.
          const from = await at(`pt(tabOf("/reading-list"), 0.3)`);
          const onto = await at(`pt(tabOf("/field-notes"), 0.3)`);
          if (!from || !onto) throw new Error("no tabs to drag");
          await inp.glide(from, 700);
          await sleep(250);
          await inp.send("down");
          await inp.glide([from[0] + 4, from[1] - 6], 140);
          await inp.glide(
            [from[0] + 10, Math.round((from[1] + onto[1]) / 2)],
            600,
          );
          await sleep(900);
          await inp.send("up");
          const editor = await waitFor(
            `pt(document.querySelector("#hune-folder-editor .hfe-name"))`,
          );
          d.tourEditor = editor;
          if (!editor) {
            // No native drag on this runner: the folder is made for it.
            await g(
              `${PT} const a = tabOf("/field-notes"), b = tabOf("/reading-list"); gBrowser.addTabGroup([a, b], { label: "Weekend", insertBefore: a }); return true;`,
            );
            await sleep(900);
          } else {
            await sleep(500);
            await go(
              `pt(document.querySelector("#hune-folder-editor .hfe-name"), 0.5)`,
              500,
            );
            await inp.click();
            await sleep(150);
            await inp.key(VK.a, [VK.ctrl]);
            await inp.send("type Weekend");
            await sleep(350);
            await go(
              `pt(document.querySelectorAll("#hune-folder-editor .hfe-color")[2])`,
              550,
            );
            await sleep(150);
            await inp.click();
            await sleep(650);
            await go(
              `pt(document.querySelector("#hune-folder-editor .hfe-ok"))`,
            );
            await sleep(150);
            await inp.click();
            await sleep(900);
          }
          const label =
            `pt(tabOf("/field-notes")?.group?.labelElement ?? tabOf("/field-notes")?.group?.querySelector(".tab-group-label"))`;
          await go(label, 600);
          await sleep(200);
          await inp.click();
          await sleep(1100);
          await inp.click();
          await sleep(1100);
          await go(
            `pt(document.querySelectorAll("#hune-spaces .hune-spaces-dot")[1])`,
            700,
          );
          await sleep(150);
          await inp.click();
          await sleep(1700);
          await go(
            `pt(document.querySelectorAll("#hune-spaces .hune-spaces-dot")[0])`,
            450,
          );
          await sleep(150);
          await inp.click();
          await sleep(1500);
        },
      },
      spaces: {
        setup: async () => {},
        play: async () => {
          await sleep(600);
          await go(
            `pt(document.querySelector("#hune-spaces .hune-spaces-name"))`,
          );
          await sleep(200);
          await inp.click();
          if (
            !await waitFor(`pt(document.getElementById("hune-spaces-edit"))`)
          ) {
            throw new Error("no space menu");
          }
          await sleep(450);
          await go(`pt(document.getElementById("hune-spaces-edit"))`, 450);
          await sleep(250);
          await inp.click();
          const color = (c: string) =>
            `pt(document.querySelector('#hune-space-card .hsc-colors .hsc-color[data-key="${c}"]'))`;
          if (!await waitFor(color("dusk"))) throw new Error("no space card");
          await sleep(600);
          for (const c of ["sage", "sky", "violet", "dusk", "rose"]) {
            await go(color(c), 420);
            await sleep(120);
            await inp.click();
            await sleep(750);
          }
          await go(`pt(document.querySelector("#hune-space-card .hsc-ok"))`);
          await sleep(150);
          await inp.click();
          await sleep(500);
          const r = await rest();
          if (r) await inp.glide(r, 800);
          await sleep(1300);
        },
      },
      compact: {
        setup: async () => {},
        play: async () => {
          const splitter =
            `pt(document.getElementById("sidebar-launcher-splitter"), 0.5, 0.45)`;
          await sleep(600);
          await go(splitter, 700);
          await sleep(300);
          await inp.send("down");
          const p0 = await at(splitter);
          const sb = await at(
            `pt(document.getElementById("sidebar-container"), 0, 0.45)`,
          );
          if (p0 && sb) await inp.glide([sb[0] + 40, p0[1]], 750);
          await sleep(200);
          await inp.send("up");
          await sleep(1100);
          await go(splitter, 300);
          await sleep(200);
          await inp.send("down");
          const p1 = await at(splitter);
          if (p1) await inp.glide([p1[0] + 220, p1[1]], 650);
          await sleep(150);
          await inp.send("up");
          await sleep(1000);
          // Compact mode with its keys (Ctrl+B), the cursor resting on the
          // page: picked from the layout menu, with the pointer then over
          // the sidebar's place, the sidebar came back over the page and
          // stayed after the pointer left (docs-video runs of 2026-12-13).
          const shown = () =>
            g(
              `const e = document.elementFromPoint(40, innerHeight / 2);
               return { sidebar: !!e?.closest("#sidebar-container"), peek: document.documentElement.hasAttribute("hune-sidebar-peek") };`,
            );
          const r = await rest();
          if (r) await inp.glide(r, 650);
          await sleep(500);
          await inp.key(0x42, [VK.ctrl]);
          await sleep(1400);
          d.compactAfterKey = await shown();
          // The peek: the cursor rests at the window's left edge.
          const edge = await at(
            `pt(document.getElementById("tabbrowser-tabbox"), 0, 0.5)`,
          );
          const left = await g<number>(
            `return Math.round((mozInnerScreenX + 4) * devicePixelRatio);`,
          );
          if (edge) await inp.glide([left, edge[1]], 700);
          await sleep(1400);
          d.compactAtEdge = await shown();
          if (r) await inp.glide(r, 700);
          await sleep(1200);
          d.compactAfterLeave = await shown();
          await inp.key(0x42, [VK.ctrl]);
          await sleep(1500);
        },
      },
      panel: {
        setup: async () => {},
        play: async () => {
          const shield = `pt(document.getElementById("trust-icon-container"))`;
          const toggle =
            `pt(document.querySelector("#trustpanel-popup moz-toggle"))`;
          await sleep(600);
          await go(shield, 700);
          await sleep(250);
          await inp.click();
          if (!await waitFor(toggle)) throw new Error("no site panel");
          await sleep(900);
          await go(toggle, 550);
          await sleep(200);
          await inp.click();
          await sleep(1500);
          if (!await at(toggle)) {
            await go(shield, 400);
            await inp.click();
            await waitFor(toggle);
            await sleep(500);
          }
          await go(toggle, 200);
          await inp.click();
          await sleep(1500);
          await inp.key(VK.escape);
          await sleep(400);
          const r = await rest();
          if (r) await inp.glide(r, 700);
          await sleep(700);
        },
      },
      theme: {
        setup: async () => {
          await g(
            `gBrowser.selectedTab = gBrowser.addTrustedTab("about:settings#appearance"); return true;`,
          );
          await sleep(2500);
        },
        play: async () => {
          // The page's "Day or night" buttons, from the chrome or the content.
          const seg = async (value: string) => {
            const js =
              `const b = [...document.querySelectorAll('[role="radiogroup"] button[data-value="${value}"]')].find((x) => x.parentElement.querySelector('[data-value="system"]'));
               if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];`;
            let p = await g<number[] | null>(
              `const doc = gBrowser.selectedBrowser.contentDocument; if (!doc) return null; return ((document) => { ${js} })(doc);`,
            ).catch(() => null);
            if (!p) {
              await s.m.setContext("content");
              p = await s.m.executeScript(js, []) as number[] | null;
            }
            if (!p) return null;
            return await g<number[]>(
              `const b = gBrowser.selectedBrowser.getBoundingClientRect(), k = devicePixelRatio;
               return [Math.round((mozInnerScreenX + b.left + ${
                p[0]
              }) * k), Math.round((mozInnerScreenY + b.top + ${p[1]}) * k)];`,
            );
          };
          await sleep(700);
          const night = await seg("night");
          if (!night) throw new Error("no theme choice");
          await inp.glide(night, 750);
          await sleep(200);
          await inp.click();
          await sleep(2200);
          const day = await seg("day");
          if (day) await inp.glide(day, 500);
          await sleep(200);
          await inp.click();
          await sleep(1800);
        },
      },
    };

    for (const [name, scene] of Object.entries(scenes)) {
      if (name !== "tour") {
        await g(
          `for (const p of document.querySelectorAll("menupopup, panel")) { try { if (p.state === "open") p.hidePopup(); } catch {} }
           Services.prefs.clearUserPref("hune.spaces.looks"); Services.prefs.setBoolPref("hune.compact.enabled", false); Services.prefs.setStringPref("hune.theme.mode", "day");
           return (async () => { const st = SidebarController.getUIState(); await SidebarController.updateUIState({ ...st, launcherExpanded: true }); return true; })();`,
        );
        await sleep(1000);
        await g(
          `const u = ${
            JSON.stringify(base + "/field-notes")
          }; const t = gBrowser.tabs.find((x) => x.linkedBrowser.currentURI.spec === u); gBrowser.selectedTab = t ?? gBrowser.addTrustedTab(u); return true;`,
        );
        await sleep(1500);
      }
      try {
        await scene.setup();
      } catch (e) {
        d[`${name}-setup-error`] = String(e);
      }
      await activate();
      const r0 = await rest();
      if (r0) await inp.glide(r0, 1);
      await sleep(500);
      await record(name, scene.play, crop);
    }
    await quit(s);

    // The site's loops: the window of the docs-matrix stills (a 1440x900
    // client area, the same pages, spaces, tabs and address), day and night.
    // Each loop starts and ends on the state of its first still, the cursor
    // resting on the page, so its last frame is its first.
    for (const theme of ["day", "night"]) {
      s = await start(bin, {
        headed: true,
        prefs: {
          ...QUIET,
          "hune.theme.mode": theme,
          "intl.locale.requested": "en-US",
          "dom.security.https_only_mode": false,
        },
      });
      await sleep(3500);
      await activate();
      d[`loop-${theme}-inner`] = await place(1440, 900);
      await g(
        `window.dispatchEvent(new CustomEvent("hune-spaces-setup", { detail: JSON.stringify(arguments[0]) })); return true;`,
        [DEMO_SPACES],
      );
      await sleep(3500);
      const dot = (i: number) =>
        `pt(document.querySelectorAll("#hune-spaces .hune-spaces-dot")[${i}])`;
      const toDot = async (i: number) => {
        await g(
          `document.querySelectorAll("#hune-spaces .hune-spaces-dot")[arguments[0]].click(); return true;`,
          [i],
        );
      };
      for (let i = 0; i < 3; i++) {
        await toDot(i);
        await sleep(4500);
        await g(TABS_SETUP, [DEMO_TABS[i], base]);
        await sleep(1500);
      }
      const reset = async () => {
        await g(
          `for (const p of document.querySelectorAll("menupopup, panel")) { try { if (p.state === "open") p.hidePopup(); } catch {} }
           document.querySelector("#hune-space-card .hsc-cancel")?.click();
           Services.prefs.setBoolPref("hune.compact.enabled", false);
           return (async () => { const st = SidebarController.getUIState(); await SidebarController.updateUIState({ ...st, launcherExpanded: true }); return true; })();`,
        );
        await sleep(900);
        await toDot(0);
        await sleep(2200);
        await g(
          `gBrowser.selectedTab = gBrowser.visibleTabs.find((t) => t.linkedBrowser.currentURI.spec.endsWith("/field-notes")); return true;`,
        );
        await sleep(1200);
      };
      await reset();
      const m = await measure(`v-loop-${theme}-around.png`);
      d[`loop-${theme}`] = m;
      const vtab = (end: string) =>
        `gBrowser.visibleTabs.find((t) => t.linkedBrowser.currentURI.spec.endsWith("${end}"))`;
      let r0: number[] = [];
      // A point of the page clear of the space card, where the cursor rests.
      const home = async () => {
        const p = await at(
          `pt(document.getElementById("tabbrowser-tabbox"), 0.8, 0.72)`,
        );
        if (!p) throw new Error("no resting point");
        r0 = p;
        await inp.glide(r0, 1);
      };
      const back = async () => {
        await inp.glide(r0, 800);
        await sleep(1200);
      };
      const color = (c: string) =>
        `pt(document.querySelector('#hune-space-card:not(.closing) .hsc-colors .hsc-color[data-key="${c}"]'))`;
      // A still grabbed from the screen as the loops are (the space card's
      // backdrop blur is drawn by the compositor, not in a screenshot),
      // padded back to the client area: m-<theme>-<state>-grab.png.
      const grabStill = async (state: string) => {
        const [cx, cy, cw, ch] = m.crop;
        const [bl, bt, br, bb] = m.box;
        const px = await grab(m.crop);
        const p = new Deno.Command(ffmpeg, {
          args: [
            "-v",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-video_size",
            `${cw}x${ch}`,
            "-i",
            "-",
            "-vf",
            `pad=${br - bl}:${bb - bt}:${cx - bl}:${cy - bt},fillborders=left=${
              cx - bl
            }:top=${cy - bt}:right=${br - cx - cw}:bottom=${
              bb - cy - ch
            }:mode=smear`,
            "-frames:v",
            "1",
            path.join(DIR, `m-${theme}-${state}-grab.png`),
          ],
          stdin: "piped",
          stdout: "null",
          stderr: "null",
        }).spawn();
        const w = p.stdin.getWriter();
        await w.write(px);
        await w.close();
        await p.status;
      };
      const loops: Record<string, {
        setup?: () => Promise<void>;
        play: () => Promise<void>;
        after?: () => Promise<void>;
      }> = {
        tabs: {
          play: async () => {
            await sleep(700);
            await go(`pt(${vtab("/reading-list")}, 0.4)`, 700);
            await sleep(120);
            await inp.click();
            await sleep(1100);
            await go(`pt(${vtab("/trail-map")}, 0.4)`, 450);
            await sleep(120);
            await inp.click();
            await sleep(1100);
            await go(
              `pt(document.getElementById("vertical-tabs-newtab-button"), 0.3)`,
              500,
            );
            await sleep(120);
            await inp.click();
            await sleep(1400);
            const x = await at(
              `pt(gBrowser.selectedTab.querySelector(".tab-close-button"))`,
            );
            if (x) {
              await inp.glide(x, 600);
              await sleep(150);
              await inp.click();
            } else {
              await inp.key(0x57, [VK.ctrl]);
            }
            await sleep(800);
            await go(`pt(${vtab("/field-notes")}, 0.4)`, 600);
            await sleep(120);
            await inp.click();
            await sleep(500);
            await back();
          },
        },
        compact: {
          play: async () => {
            const button = `pt(document.getElementById("sidebar-button"))`;
            await sleep(700);
            await go(button, 700);
            await sleep(150);
            await inp.click();
            await sleep(1400);
            await go(button, 120);
            await inp.click();
            await sleep(1200);
            await inp.glide(r0, 700);
            await sleep(400);
            // Ctrl+B walks: the sidebar hidden, both bars hidden, all shown.
            const steps: unknown[] = [];
            for (const ms of [1500, 1500, 1700]) {
              await inp.key(0x42, [VK.ctrl]);
              await sleep(ms);
              steps.push(
                await g(
                  `return [Services.prefs.getBoolPref("hune.compact.enabled", false), Services.prefs.getStringPref("hune.compact.mode", "")];`,
                ),
              );
            }
            d[`loop-${theme}-compact-steps`] = steps;
          },
        },
        colour: {
          setup: async () => {
            await g(OPEN_CARD);
            await sleep(800);
            await g(
              `document.querySelector('#hune-space-card .hsc-colors .hsc-color[data-key="dusk"]').click(); return true;`,
            );
            await sleep(1600);
          },
          play: async () => {
            await sleep(700);
            for (const c of ["rose", "sage", "sky", "violet", "dusk"]) {
              await go(color(c), 450);
              await sleep(100);
              await inp.click();
              await sleep(950);
            }
            // The name field as the card opened it: focused, all selected.
            await go(
              `pt(document.querySelector("#hune-space-card:not(.closing) .hsc-name"), 0.7)`,
              550,
            );
            await sleep(100);
            await inp.click();
            await sleep(120);
            await inp.key(VK.a, [VK.ctrl]);
            await sleep(300);
            await back();
          },
          after: async () => {
            for (const c of ["dusk", "rose", "sage", "sky", "violet"]) {
              await g(
                `const b = document.querySelector('#hune-space-card:not(.closing) .hsc-colors .hsc-color[data-key="' + arguments[0] + '"]'); b?.click(); document.querySelector("#hune-space-card:not(.closing) .hsc-name")?.select(); return !!b;`,
                [c],
              );
              await sleep(1600);
              await grabStill(`edit-${c}`);
            }
          },
        },
        spaces: {
          play: async () => {
            await sleep(700);
            await go(dot(1), 700);
            await sleep(120);
            await inp.click();
            await sleep(1600);
            await go(dot(2), 450);
            await sleep(120);
            await inp.click();
            await sleep(1600);
            await go(dot(0), 450);
            await sleep(120);
            await inp.click();
            await sleep(1300);
            await back();
          },
        },
      };
      for (const [step, scene] of Object.entries(loops)) {
        const name = `loop-${theme}-${step}`;
        try {
          await reset();
          await scene.setup?.();
          await activate();
          await home();
          await sleep(600);
          // The window as the still of the same state is taken (headed).
          await Deno.writeFile(
            path.join(DIR, `${name}-ref.png`),
            await s.m.takeScreenshot({ full: false }),
          );
        } catch (e) {
          d[`${name}-setup-error`] = String(e);
        }
        await record(name, scene.play, m.crop, { box: m.box });
        try {
          await scene.after?.();
        } catch (e) {
          d[`${name}-after-error`] = String(e);
        }
      }
      await quit(s);
    }
  } finally {
    await input?.close();
    await quit(s);
    await server.shutdown();
  }
}
