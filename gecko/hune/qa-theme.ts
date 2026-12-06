// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the space theme (v0.9 plan, phase 4).
//   space-colour   a colour picked in the panel, by dragging in its area and
//                  by typing a hex: no system dialog, the dot moves and the
//                  window's --g1 follows within a frame (CA-40).
//   mica           a real window over the desktop: with the Windows 11
//                  backdrop on, the frame lets the desktop through; off, it
//                  is the plain frame colour (CA-41). Headed, read from the
//                  screen; skipped, with the reason, where Windows has no
//                  backdrop.
//   loading-clean  while a page loads, the card under it shows no space
//                  layer and no motion (CA-42, #56).
//   global-tint    hune.theme.tint and its angle reach the window, under
//                  the space's colour (CA-43).

import * as path from "@std/path";
import { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  IS_WINDOWS,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";

export type RGB = [number, number, number];

/** Windows 11 22H2: the first build with DWMWA_SYSTEMBACKDROP_TYPE. */
export const MICA_MIN_BUILD = 22621;

/** The Windows build number, or 0 elsewhere. */
export function windowsBuild(release: string = Deno.osRelease()): number {
  if (!IS_WINDOWS) return 0;
  const m = /^10\.0\.(\d+)/.exec(release);
  return m ? Number(m[1]) : 0;
}

export function distance(a: RGB, b: RGB): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * The CI desktop, a plain colour the frame can be told apart from. Only on
 * a GitHub runner: never on a user's own desktop.
 */
export const CI_DESKTOP: RGB = [0, 150, 70];

async function powershell(script: string): Promise<string> {
  const out = await new Deno.Command("powershell", {
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    stdout: "piped",
    stderr: "piped",
  }).output();
  const text = new TextDecoder().decode(out.stdout).trim();
  if (!out.success) {
    throw new Error(
      `powershell failed: ${new TextDecoder().decode(out.stderr).trim()}`,
    );
  }
  return text;
}

/** Win32 calls the PowerShell scripts below share. */
const WIN32 = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class HuneWin {
  [StructLayout(LayoutKind.Sequential)] public struct MARGINS { public int l, r, t, b; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern bool SystemParametersInfo(int a, int b, string c, int d);
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")]
  public static extern bool SystemParametersInfoPtr(int a, int b, IntPtr c, int d);
  [DllImport("user32.dll")] public static extern bool SetSysColors(int n, int[] e, int[] v);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, string l, int f, int t, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, int f, IntPtr e);
  [DllImport("dwmapi.dll")] public static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref MARGINS m);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
}
'@
function Mean($bmp, $x0, $y0) {
  $s = @(0, 0, 0); $n = 0
  for ($x = $x0; $x -lt $x0 + 8; $x++) { for ($y = $y0; $y -lt $y0 + 8; $y++) {
    $c = $bmp.GetPixel($x, $y); $s[0] += $c.R; $s[1] += $c.G; $s[2] += $c.B; $n++ } }
  return @([int]($s[0] / $n), [int]($s[1] / $n), [int]($s[2] / $n))
}
function Screen() {
  $v = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bmp = New-Object System.Drawing.Bitmap $v.Width, $v.Height
  [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($v.Left, $v.Top, 0, 0, $bmp.Size)
  return $bmp
}
`;

/**
 * The runner's desktop in a plain colour, transparency effects on, and no
 * foreground lock (a window started by a script may come to the front).
 */
async function prepareCiDesktop(): Promise<void> {
  const [r, g, b] = CI_DESKTOP;
  await powershell(`${WIN32}
    Set-ItemProperty 'HKCU:\\Control Panel\\Colors' Background '${r} ${g} ${b}'
    $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
    if (-not (Test-Path $p)) { New-Item $p -Force | Out-Null }
    Set-ItemProperty $p EnableTransparency 1 -Type DWord
    [HuneWin]::SystemParametersInfo(20, 0, "", 3) | Out-Null
    [HuneWin]::SetSysColors(1, @(1), @(${(b << 16) | (g << 8) | r})) | Out-Null
    [HuneWin]::SystemParametersInfoPtr(0x2001, 0, [IntPtr]::Zero, 3) | Out-Null
    $out = [IntPtr]::Zero
    [HuneWin]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [IntPtr]::Zero, "ImmersiveColorSet", 2, 3000, [ref]$out) | Out-Null
  `);
}

/**
 * A plain Win32 window with the acrylic backdrop and a black (glass)
 * client area: whether the machine draws a backdrop at all, whatever Hune
 * does. Returns its centre colour and the desktop's.
 */
async function controlBackdrop(): Promise<{ frame: RGB; desktop: RGB }> {
  const json = await powershell(`${WIN32}
    $f = New-Object System.Windows.Forms.Form
    $f.StartPosition = 'Manual'
    $f.Location = New-Object System.Drawing.Point(40, 40)
    $f.Size = New-Object System.Drawing.Size(360, 280)
    $f.BackColor = [System.Drawing.Color]::Black
    $f.Add_Shown({
      $m = New-Object HuneWin+MARGINS; $m.l = -1; $m.r = -1; $m.t = -1; $m.b = -1
      [HuneWin]::DwmExtendFrameIntoClientArea($f.Handle, [ref]$m) | Out-Null
      $v = 3; [HuneWin]::DwmSetWindowAttribute($f.Handle, 38, [ref]$v, 4) | Out-Null
      $f.Activate()
    })
    $script:res = $null
    $t = New-Object System.Windows.Forms.Timer
    $t.Interval = 2500
    $t.Add_Tick({
      $t.Stop()
      $bmp = Screen
      $script:res = @{ frame = (Mean $bmp 216 176); desktop = (Mean $bmp 600 176) } | ConvertTo-Json -Compress
      $f.Close()
    })
    $t.Start()
    [System.Windows.Forms.Application]::Run($f)
    $script:res`);
  return JSON.parse(json);
}

/** Brings the Hune window to the front (CI only, no foreground lock there). */
async function activateHune(): Promise<boolean> {
  const out = await powershell(`${WIN32}
    $w = Get-Process hune -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if (-not $w) { 'no window'; exit }
    [HuneWin]::keybd_event(0x12, 0, 0, [IntPtr]::Zero)
    [HuneWin]::SetForegroundWindow($w.MainWindowHandle) | Out-Null
    [HuneWin]::keybd_event(0x12, 0, 2, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 300
    [string]([HuneWin]::GetForegroundWindow() -eq $w.MainWindowHandle)`);
  return out.trim() === "True";
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ScreenRead {
  frame: RGB;
  desktop: RGB;
  screen: { width: number; height: number };
}

/**
 * Captures the window's rectangle and a margin of desktop around it into
 * `file`; returns the mean colour of a box of the frame (`at`, window
 * coordinates) and of the desktop left of the window.
 */
async function readScreen(
  file: string,
  win: Rect,
  at: { x: number; y: number },
): Promise<ScreenRead> {
  const x = Math.round(win.x);
  const y = Math.round(win.y);
  const json = await powershell(`${WIN32}
    $full = Screen
    $w = New-Object System.Drawing.Rectangle 0, 0, ${
    x + Math.round(win.width) + 16
  }, ${y + Math.round(win.height) + 16}
    $c = [System.Drawing.Rectangle]::Intersect($w, (New-Object System.Drawing.Rectangle 0, 0, $full.Width, $full.Height))
    $full.Clone($c, $full.PixelFormat).Save('${
    file.replaceAll("'", "''")
  }', [System.Drawing.Imaging.ImageFormat]::Png)
    @{ frame = (Mean $full ${x + Math.round(at.x)} ${
    y + Math.round(at.y)
  }); desktop = (Mean $full 2 ${
    y + Math.round(win.height / 2)
  }); screen = @{ width = $full.Width; height = $full.Height } } | ConvertTo-Json -Compress`);
  return JSON.parse(json) as ScreenRead;
}

/** What the window says about its backdrop. */
const WINDOW_STATE = `
  const root = document.documentElement;
  const cs = (el) => el ? getComputedStyle(el).backgroundColor : null;
  let compositor = "";
  try { compositor = window.windowUtils.layerManagerType; } catch {}
  let gfx = {};
  try {
    const i = Cc["@mozilla.org/gfx/info;1"].getService(Ci.nsIGfxInfo);
    gfx = { adapter: i.adapterDescription, gpuProcess: i.usingGPUProcess };
  } catch {}
  return {
    micaMedia: matchMedia("(-moz-windows-mica)").matches,
    windowsmica: root.getAttribute("windowsmica"),
    micaPref: Services.prefs.getBoolPref("widget.windows.mica", false),
    backdropPref: Services.prefs.getIntPref("widget.windows.mica.toplevel-backdrop", -1),
    spaceTheme: root.getAttribute("hune-space-theme"),
    root: cs(root),
    body: cs(document.body),
    toolbox: cs(document.getElementById("navigator-toolbox")),
    sidebar: cs(document.querySelector("sidebar-main")),
    frameVar: getComputedStyle(root).getPropertyValue("--hune-frame"),
    compositor,
    gfx,
    os: Services.sysinfo.getProperty("version") + " build " + Services.sysinfo.getProperty("build"),
  };
`;

/** Opens the space theme panel, sets transparency to its maximum, closes it. */
const MAX_TRANSPARENCY = `
  window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
  const panel = document.getElementById("hune-space-theme");
  if (!panel) return "no panel";
  const ranges = panel.querySelectorAll("input.hst-range");
  const t = ranges[ranges.length - 1];
  t.value = t.max;
  t.dispatchEvent(new Event("input", { bubbles: true }));
  panel.querySelector(".hst-foot .btn.primary")?.click();
  return document.documentElement.getAttribute("hune-space-theme");
`;

interface MicaRun {
  name: string;
  prefs: Record<string, boolean | number>;
  state?: Record<string, unknown>;
  read?: ScreenRead;
  shot?: string;
  error?: string;
  /** The window was the foreground one: Windows draws no backdrop otherwise. */
  active?: boolean;
  /** Distance of the frame from the plain frame. */
  moved?: number;
  /** The frame is nearer the desktop than the plain frame is. */
  towards?: boolean;
}

async function micaRun(bin: string, run: MicaRun): Promise<void> {
  const s = await start(bin, {
    headed: true,
    prefs: {
      "hune.theme.mode": "day",
      "hune.onboarding.shown": true,
      "browser.aboutwelcome.enabled": false,
      "browser.shell.checkDefaultBrowser": false,
      ...run.prefs,
    },
  });
  try {
    const m: MarionetteClient = s.m;
    await m.setContext("chrome");
    await m.send("WebDriver:SetWindowRect", {
      x: 16,
      y: 16,
      width: 900,
      height: 640,
    });
    const themed = await poll(
      () => m.executeScript(MAX_TRANSPARENCY),
      (v: string) => v === "on",
      10,
    );
    if (themed !== "on") throw new Error(`no space theme (${themed})`);
    run.active = await activateHune();
    await sleep(2500);
    run.state = await m.executeScript(WINDOW_STATE);
    const rect = await m.send("WebDriver:GetWindowRect") as Rect;
    const sidebar = await m.executeScript(
      "const r = document.querySelector('sidebar-main')?.getBoundingClientRect(); return r ? { x: r.x, w: r.width } : null;",
    ) as { x: number; w: number } | null;
    // Under the tab list, above the glow of the bottom-left corner.
    const at = {
      x: sidebar ? sidebar.x + sidebar.w / 2 : 80,
      y: rect.height * 0.36,
    };
    run.shot = path.join("shots", `mica-${run.name}.png`);
    run.read = await readScreen(path.join(OUT, run.shot), rect, at);
  } catch (e) {
    run.error = e instanceof Error ? e.message : String(e);
  } finally {
    await quit(s);
  }
}

export async function checkMica(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<string | void> {
  const build = windowsBuild();
  d.build = build;
  if (!IS_WINDOWS) return "not Windows: no backdrop";
  if (build < MICA_MIN_BUILD) {
    return `Windows build ${build}: the backdrop needs ${MICA_MIN_BUILD} or later`;
  }
  const ci = Boolean(Deno.env.get("GITHUB_ACTIONS"));
  // On a person's PC only when asked: the window takes the foreground for
  // half a minute (Windows draws no backdrop behind an inactive window).
  const here = Deno.env.get("HUNE_QA_MICA_HERE") === "1";
  if (!ci && !here) {
    return "a real window over the desktop: CI runner, or HUNE_QA_MICA_HERE=1 on a Windows 11 PC";
  }
  if (ci) await prepareCiDesktop();
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  let noBackdrop = "";
  if (ci) {
    try {
      const control = await controlBackdrop();
      d.control = control;
      // Over the green desktop, a see-through backdrop has a hue; the
      // solid fallback Windows draws without a GPU is grey.
      const [r, g, b] = control.frame;
      if (Math.max(r, g, b) - Math.min(r, g, b) < 12) {
        noBackdrop =
          `this machine draws no see-through backdrop (no GPU: a plain Win32 window with acrylic is a solid grey ${
            JSON.stringify(control.frame)
          }); prove it on a Windows 11 PC with HUNE_QA_MICA_HERE=1`;
      }
    } catch (e) {
      d.control = String(e);
      noBackdrop =
        `the control window could not be read (${e}): pixels not compared`;
    }
  }
  const runs: MicaRun[] = [
    { name: "off", prefs: { "widget.windows.mica": false } },
    {
      name: "acrylic",
      prefs: {
        "widget.windows.mica": true,
        "widget.windows.mica.toplevel-backdrop": 2,
      },
    },
    {
      name: "mica",
      prefs: {
        "widget.windows.mica": true,
        "widget.windows.mica.toplevel-backdrop": 1,
      },
    },
  ];
  for (const r of runs) await micaRun(bin, r);
  d.runs = runs;
  const off = runs[0];
  const clear = (c: unknown) =>
    c === "transparent" || /^rgba?\(.*,\s*0\)$/.test(String(c));
  const layers = ["root", "body", "toolbox", "sidebar"] as const;
  // What Hune controls, whatever the machine draws: with the backdrop on,
  // the window's Gecko media feature matches and every layer of the frame
  // is transparent, so the OS backdrop shows; off, the frame is painted.
  for (const r of runs) {
    const st = r.state;
    if (!st) {
      f.push(finding(
        "mica",
        `${r.name}: the window's state could not be read`,
        r.error ?? "",
        "visible bug",
        "hune/chrome/theme/space-theme.css",
      ));
      continue;
    }
    if (r === off) {
      if (st.micaMedia || layers.every((l) => clear(st[l]))) {
        f.push(finding(
          "mica",
          "off: the frame is see-through without the backdrop",
          JSON.stringify(st),
          "visible bug",
          "hune/chrome/theme/space-theme.css",
        ));
      }
    } else if (!st.micaMedia || !layers.every((l) => clear(st[l]))) {
      f.push(finding(
        "mica",
        `${r.name}: the frame is not transparent where the backdrop is on`,
        JSON.stringify(st),
        "visible bug",
        "hune/chrome/theme/space-theme.css",
      ));
    }
  }
  if (noBackdrop) return noBackdrop;
  if (!off.read) {
    f.push(finding(
      "mica",
      "the plain frame could not be read",
      off.error ?? "",
      "visible bug",
    ));
    return;
  }
  for (const r of runs.slice(1)) {
    if (!r.read) {
      f.push(finding(
        "mica",
        `${r.name}: the frame could not be read`,
        r.error ?? "",
        "visible bug",
        "hune/chrome/theme/space-theme.css",
      ));
      continue;
    }
    r.moved = distance(r.read.frame, off.read.frame);
    r.towards = distance(r.read.frame, r.read.desktop) <
      distance(off.read.frame, off.read.desktop);
    if (r.moved < 12 || !r.towards) {
      f.push(finding(
        "mica",
        `${r.name}: the frame does not let the desktop through`,
        JSON.stringify({
          plain: off.read.frame,
          frame: r.read.frame,
          desktop: r.read.desktop,
          active: r.active,
          state: r.state,
        }),
        "visible bug",
        "hune/chrome/theme/space-theme.css",
      ));
    }
  }
}

const QUIET_PREFS = {
  "hune.theme.mode": "day",
  "hune.onboarding.shown": true,
  "browser.aboutwelcome.enabled": false,
  "browser.shell.checkDefaultBrowser": false,
};

const PANEL_SOURCE = "browser-features/chrome/common/hune-space-theme/panel.ts";

/**
 * The picker, read from the window: the panel (the last one that is not
 * closing), its area and dot, the hex field and the window's --g1.
 */
const PICK_PRELUDE = `
  const frames = (n) => new Promise((r) => {
    const step = () => (n-- > 0 ? requestAnimationFrame(step) : r());
    step();
  });
  const root = document.documentElement;
  const panels = document.querySelectorAll("#hune-space-theme:not(.closing)");
  const panel = panels[panels.length - 1];
  const sv = panel && panel.querySelector(".hst-sv");
  const read = () => {
    const a = sv.getBoundingClientRect();
    const b = panel.querySelector(".hst-sv-dot").getBoundingClientRect();
    return {
      x: (b.left + b.width / 2 - a.left) / a.width,
      y: (b.top + b.height / 2 - a.top) / a.height,
      hex: panel.querySelector(".hst-hex input").value,
      g1: getComputedStyle(root).getPropertyValue("--g1").trim(),
    };
  };
`;

/** Opens the custom colour picker; its area's rectangle and the first read. */
const PICK_OPEN = `${PICK_PRELUDE}
  return (async () => {
    if (!panel) return { error: "no panel" };
    const out = { nativeColorInputs: panel.querySelectorAll("input[type=color]").length };
    panel.querySelector(".hst-add").click();
    await frames(2);
    const area = panel.querySelector(".hst-sv");
    out.pickerShown = !!area && area.getBoundingClientRect().height > 0;
    if (!out.pickerShown) return out;
    const r = area.getBoundingClientRect();
    out.rect = { left: r.left, top: r.top, width: r.width, height: r.height };
    out.before = read();
    return out;
  })();
`;

/** Two frames later: the picker's read. */
const PICK_READ = `${PICK_PRELUDE}
  return (async () => { await frames(2); return read(); })();
`;

/** Types a hex, reads, applies the colour. */
const PICK_TYPE = `${PICK_PRELUDE}
  return (async () => {
    const hex = panel.querySelector(".hst-hex input");
    hex.focus();
    hex.value = "#2E86C1";
    hex.dispatchEvent(new Event("input", { bubbles: true }));
    await frames(2);
    const typed = read();
    const looks = Services.prefs.getStringPref("hune.spaces.looks", "{}");
    panel.querySelector(".hst-foot .btn.primary")?.click();
    return { typed, looks };
  })();
`;

/**
 * One mouse event on the window: the widget-level one of windowUtils where
 * it has it, else the pointer actions of Marionette (both give the page
 * the real pointer events, so setPointerCapture finds its pointer).
 */
async function mouse(
  m: MarionetteClient,
  type: "mousedown" | "mousemove" | "mouseup",
  x: number,
  y: number,
): Promise<void> {
  const viaUtils = await m.executeScript(
    `const u = window.windowUtils;
     if (typeof u.sendMouseEvent !== "function") return false;
     u.sendMouseEvent(${JSON.stringify(type)}, ${x}, ${y}, 0,
       ${
      type === "mousemove" ? 0 : 1
    }, 0, false, 0, MouseEvent.MOZ_SOURCE_MOUSE,
       false, false, ${type === "mouseup" ? 0 : 1}, 0);
     return true;`,
  );
  if (viaUtils) return;
  const step = type === "mousedown"
    ? [
      { type: "pointerMove", duration: 0, x: Math.round(x), y: Math.round(y) },
      {
        type: "pointerDown",
        button: 0,
      },
    ]
    : type === "mousemove"
    ? [{ type: "pointerMove", duration: 0, x: Math.round(x), y: Math.round(y) }]
    : [{ type: "pointerUp", button: 0 }];
  await m.send("WebDriver:PerformActions", {
    actions: [{
      type: "pointer",
      id: "mouse",
      parameters: { pointerType: "mouse" },
      actions: step,
    }],
  });
}

interface PickRead {
  x: number;
  y: number;
  hex: string;
  g1: string;
}

export async function checkSpaceColour(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_PREFS });
  try {
    await s.m.setContext("chrome");
    await poll(
      () =>
        s.m.executeScript(
          `window.dispatchEvent(new CustomEvent("hune-space-theme-open"));
           return !!document.getElementById("hune-space-theme");`,
        ),
      Boolean,
      20,
    );
    const open = await s.m.executeScript(PICK_OPEN) as {
      error?: string;
      nativeColorInputs: number;
      pickerShown: boolean;
      rect: { left: number; top: number; width: number; height: number };
      before: PickRead;
    };
    const r: {
      error?: string;
      nativeColorInputs: number;
      pickerShown: boolean;
      before: PickRead;
      down: PickRead;
      moved: PickRead;
      typed: PickRead;
      looks: string;
    } = { ...open } as never;
    if (open.pickerShown && !open.error) {
      const { left, top, width, height } = open.rect;
      const at = (fx: number, fy: number): [number, number] => [
        left + width * fx,
        top + height * fy,
      ];
      try {
        await mouse(s.m, "mousedown", ...at(0.8, 0.2));
        r.down = await s.m.executeScript(PICK_READ);
        await mouse(s.m, "mousemove", ...at(0.3, 0.6));
        r.moved = await s.m.executeScript(PICK_READ);
        await mouse(s.m, "mouseup", ...at(0.3, 0.6));
      } catch (e) {
        r.error = "mouse events: " + (e instanceof Error ? e.message : e);
      }
      if (!r.error) Object.assign(r, await s.m.executeScript(PICK_TYPE));
    }
    d.result = r;
    const bad = (what: string) =>
      f.push(
        finding(
          "space-colour",
          what,
          JSON.stringify(r),
          "blocks daily use",
          PANEL_SOURCE,
        ),
      );
    if (r.error) return void bad(r.error);
    if (r.nativeColorInputs) bad("the panel still has a system colour input");
    if (!r.pickerShown) return void bad("the custom colour shows no picker");
    const near = (a: number, b: number) => Math.abs(a - b) < 0.04;
    if (!near(r.down.x, 0.8) || !near(r.down.y, 0.2)) {
      bad("the dot did not move to where the area was pressed");
    }
    if (!near(r.moved.x, 0.3) || !near(r.moved.y, 0.6)) {
      bad("the dot did not follow the drag");
    }
    if (r.down.g1 === r.before.g1 || r.moved.g1 === r.down.g1) {
      bad("the window's colour did not follow within two frames");
    }
    if (r.typed.hex.toUpperCase() !== "#2E86C1") {
      bad("the hex field did not keep the typed colour");
    }
    // #2E86C1: saturation 0.76, value 0.76.
    if (!near(r.typed.x, 0.76) || !near(r.typed.y, 0.24)) {
      bad("a typed hex did not move the dot");
    }
    if (!/#2E86C1/i.test(r.looks)) {
      bad("the typed colour is not kept in the space's look");
    }
  } finally {
    await quit(s);
  }
}

/** A page that answers after 40 s: the selected tab stays busy. */
function slowServer(): { url: string; close: () => Promise<void> } {
  const ac = new AbortController();
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, signal: ac.signal, onListen: () => {} },
    () =>
      new Promise<Response>((resolve) =>
        setTimeout(
          () =>
            resolve(
              new Response("<p>late</p>", {
                headers: { "content-type": "text/html" },
              }),
            ),
          40_000,
        )
      ),
  );
  return {
    url: `http://127.0.0.1:${server.addr.port}/`,
    close: async () => {
      ac.abort();
      await server.finished.catch(() => {});
    },
  };
}

const LOADING_STATE = `
  const tab = gBrowser.selectedTab;
  const stack = gBrowser.selectedBrowser.closest(".browserStack");
  const cs = stack ? getComputedStyle(stack) : null;
  return {
    busy: tab.hasAttribute("busy"),
    image: cs?.backgroundImage ?? null,
    color: cs?.backgroundColor ?? null,
    animation: cs?.animationName ?? null,
    page: getComputedStyle(document.documentElement).getPropertyValue("--hune-bg").trim(),
  };
`;

export async function checkLoadingClean(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const slow = slowServer();
  const s = await start(bin, { prefs: QUIET_PREFS });
  try {
    await s.m.setContext("chrome");
    // A theme with its glow, so a layer that showed through would be seen.
    await poll(
      () => s.m.executeScript(MAX_TRANSPARENCY),
      (v: string) => v === "on",
      10,
    );
    await s.m.executeScript(
      "const t = gBrowser.addTrustedTab(arguments[0]); gBrowser.selectedTab = t;",
      [slow.url],
    );
    const state = await poll(
      () => s.m.executeScript(LOADING_STATE),
      (v: { busy: boolean }) => v?.busy,
      10,
    ) as {
      busy: boolean;
      image: string | null;
      color: string | null;
      animation: string | null;
    };
    await sleep(800);
    const later = await s.m.executeScript(LOADING_STATE);
    d.state = { atStart: state, after800ms: later };
    if (!state?.busy) {
      f.push(finding(
        "loading-clean",
        "the slow page never left the tab busy",
        JSON.stringify(state),
        "cosmetic",
      ));
      return;
    }
    for (const v of [state, later] as Array<typeof state>) {
      if (v.image !== "none" || (v.animation && v.animation !== "none")) {
        f.push(finding(
          "loading-clean",
          "a space layer or motion shows behind the loading page",
          JSON.stringify(v),
          "visible bug",
          "hune/chrome/theme/space-theme.css",
        ));
        break;
      }
    }
  } finally {
    await quit(s);
    await slow.close();
  }
}

const TINT_STATE = `
  return (async () => {
  // Past the cross-fade of the look (--hune-anim, at most 320 ms).
  await new Promise((r) => setTimeout(r, 900));
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  return {
    attr: root.hasAttribute("hune-tint"),
    tint: cs.getPropertyValue("--tint").trim(),
    angle: cs.getPropertyValue("--tint-angle").trim(),
    opacity: cs.getPropertyValue("--frost-opacity").trim(),
    space: root.getAttribute("hune-space-theme"),
    body: getComputedStyle(document.body).backgroundImage,
  };
  })();
`;

export async function checkGlobalTint(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const s = await start(bin, { prefs: QUIET_PREFS });
  try {
    await s.m.setContext("chrome");
    const set = async (color: string, angle: number) => {
      await s.m.executeScript(
        "Services.prefs.setStringPref('hune.theme.tint', arguments[0]); Services.prefs.setIntPref('hune.theme.tint.angle', arguments[1]);",
        [color, angle],
      );
      return await s.m.executeScript(TINT_STATE) as {
        attr: boolean;
        tint: string;
        angle: string;
        opacity: string;
        space: string;
        body: string;
      };
    };
    const off = await set("", 180);
    const on = await set("#3B6E8F", 90);
    const turned = await set("#3B6E8F", 270);
    const cleared = await set("", 180);
    await poll(
      () => s.m.executeScript(MAX_TRANSPARENCY),
      (v: string) => v === "on",
      10,
    );
    const themedPlain = await set("", 180);
    const themed = await set("#3B6E8F", 270);
    d.states = { off, on, turned, cleared, themedPlain, themed };
    const bad = (what: string, v: unknown) =>
      f.push(
        finding(
          "global-tint",
          what,
          JSON.stringify(v),
          "visible bug",
          "browser-features/chrome/common/hune-space-theme/index.ts",
        ),
      );
    if (off.attr) bad("a tint shows with none set", off);
    if (!on.attr || !on.angle.startsWith("90") || on.body === off.body) {
      bad("the tint does not reach the window", on);
    }
    if (on.space === "none" && on.opacity !== "0%") {
      bad("a space without a theme hides the tint", on);
    }
    if (!turned.angle.startsWith("270") || turned.body === on.body) {
      bad("the tint's angle does not turn it", turned);
    }
    if (cleared.attr || cleared.body !== off.body) {
      bad("clearing the tint does not give the plain frame back", cleared);
    }
    if (themed.space !== "on" || themed.opacity === "0%") {
      bad("a space's own theme is not laid over the tint", themed);
    }
    if (themed.body === themedPlain.body) {
      bad("the tint is not under the space theme", themed);
    }
  } finally {
    await quit(s);
  }
}
