// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the space theme (v0.9 plan, phase 4).
//   mica   a real window over the desktop: with the Windows 11 backdrop on,
//          the frame lets the desktop through; off, it is the plain frame
//          colour (CA-41). Headed, read from the screen; skipped, with the
//          reason, where Windows has no backdrop.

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

async function prepareCiDesktop(): Promise<void> {
  const [r, g, b] = CI_DESKTOP;
  await powershell(`
    Set-ItemProperty 'HKCU:\\Control Panel\\Colors' Background '${r} ${g} ${b}'
    $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
    if (-not (Test-Path $p)) { New-Item $p -Force | Out-Null }
    Set-ItemProperty $p EnableTransparency 1 -Type DWord
    Add-Type @'
using System.Runtime.InteropServices;
public static class HuneDesk {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern bool SystemParametersInfo(int a, int b, string c, int d);
  [DllImport("user32.dll")]
  public static extern bool SetSysColors(int n, int[] e, int[] v);
}
'@
    [HuneDesk]::SystemParametersInfo(20, 0, "", 3) | Out-Null
    [HuneDesk]::SetSysColors(1, @(1), @(${(b << 16) | (g << 8) | r})) | Out-Null
  `);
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
 * Captures the window's rectangle from the screen into `file` and returns
 * the mean colour of a box of the frame (`at`, window coordinates) and of
 * the desktop right of the window.
 */
async function readScreen(
  file: string,
  win: Rect,
  at: { x: number; y: number },
): Promise<ScreenRead> {
  const json = await powershell(`
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $v = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $full = New-Object System.Drawing.Bitmap $v.Width, $v.Height
    $g = [System.Drawing.Graphics]::FromImage($full)
    $g.CopyFromScreen($v.Left, $v.Top, 0, 0, $full.Size)
    function Mean($x0, $y0) {
      $s = @(0, 0, 0); $n = 0
      for ($x = $x0; $x -lt $x0 + 8; $x++) { for ($y = $y0; $y -lt $y0 + 8; $y++) {
        $c = $full.GetPixel($x, $y); $s[0] += $c.R; $s[1] += $c.G; $s[2] += $c.B; $n++ } }
      return @([int]($s[0] / $n), [int]($s[1] / $n), [int]($s[2] / $n))
    }
    $w = New-Object System.Drawing.Rectangle ${Math.round(win.x)}, ${
    Math.round(win.y)
  }, ${Math.round(win.width)}, ${Math.round(win.height)}
    $c = [System.Drawing.Rectangle]::Intersect($w, (New-Object System.Drawing.Rectangle 0, 0, $v.Width, $v.Height))
    $full.Clone($c, $full.PixelFormat).Save('${
    file.replaceAll("'", "''")
  }', [System.Drawing.Imaging.ImageFormat]::Png)
    $frame = Mean (${Math.round(win.x + at.x)}) (${Math.round(win.y + at.y)})
    $desk = Mean ([Math]::Min($v.Width - 20, ${
    Math.round(win.x + win.width + 24)
  })) ([int]($v.Height / 3))
    @{ frame = $frame; desktop = $desk; screen = @{ width = $v.Width; height = $v.Height } } | ConvertTo-Json -Compress`);
  return JSON.parse(json) as ScreenRead;
}

/** What the window says about its backdrop. */
const WINDOW_STATE = `
  const root = document.documentElement;
  const cs = (el) => el ? getComputedStyle(el).backgroundColor : null;
  let compositor = "";
  try { compositor = window.windowUtils.layerManagerType; } catch {}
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
    await m.executeScript(
      "gBrowser.selectedBrowser.fixupAndLoadURIString('about:blank', { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() }); window.focus();",
    );
    const themed = await poll(
      () => m.executeScript(MAX_TRANSPARENCY),
      (v: string) => v === "on",
      10,
    );
    if (themed !== "on") throw new Error(`no space theme (${themed})`);
    await sleep(2500);
    run.state = await m.executeScript(WINDOW_STATE);
    const rect = await m.send("WebDriver:GetWindowRect") as Rect;
    const sidebar = await m.executeScript(
      "const r = document.querySelector('sidebar-main')?.getBoundingClientRect(); return r ? { x: r.x, w: r.width } : null;",
    ) as { x: number; w: number } | null;
    const at = {
      x: (sidebar ? sidebar.x + sidebar.w / 2 : 80),
      y: rect.height * 0.62,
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
  d.ci = ci;
  if (ci) await prepareCiDesktop();
  else {
    return "a real window over the desktop: run on the CI runner, never on a user's screen";
  }
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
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
  const off = runs[0].read;
  if (!off) {
    f.push(finding(
      "mica",
      "the plain frame could not be read",
      runs[0].error ?? "",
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
    r.moved = distance(r.read.frame, off.frame);
    r.towards = distance(r.read.frame, r.read.desktop) <
      distance(off.frame, off.desktop);
    if (r.moved < 12 || !r.towards) {
      f.push(finding(
        "mica",
        `${r.name}: the frame does not let the desktop through`,
        JSON.stringify({
          plain: off.frame,
          frame: r.read.frame,
          desktop: r.read.desktop,
          state: r.state,
        }),
        "visible bug",
        "hune/chrome/theme/space-theme.css",
      ));
    }
  }
}
