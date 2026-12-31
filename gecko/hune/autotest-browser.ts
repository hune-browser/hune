// SPDX-License-Identifier: MPL-2.0
//
// Browser helpers shared by the phases of hune/autotest.ts (qa-explore.ts,
// qa-monkey.ts, autotest-import.ts, autotest-bench.ts): options, a session
// with a real window unless --quiet, keys as the keyboard sends them,
// console errors by layer, layout invariants, memory, screenshots and the
// phase result file. Sessions go through qa-core's `start` (launchHune: a
// temporary home, never the user's folders).

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  arg,
  CONSOLE_ERRORS,
  type ConsoleError,
  HUNE_SOURCE,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";
import { MEMORY } from "./qa-system.ts";
import {
  asyncBody,
  type AutoFinding,
  makeFinding,
  parseJournal,
  type PhaseResult,
  type Severity,
} from "./autotest-core.ts";

export interface PhaseOptions {
  bin: string;
  out: string;
  quiet: boolean;
  quick: boolean;
  resume: boolean;
  instance: number;
}

export function phaseOptions(): PhaseOptions {
  if (!Deno.args.includes("--bin")) throw new Error("--bin <Hune folder>");
  const instance = Number(arg("--instance", "0"));
  return {
    bin: path.resolve(arg("--bin", "")),
    out: path.resolve(arg("--out", "_dist/hune-autotest")),
    quiet: Deno.args.includes("--quiet"),
    quick: Deno.args.includes("--quick"),
    resume: Deno.args.includes("--resume"),
    instance,
  };
}

/** Prefs every exploring session starts with: no tour, Hune's own layout. */
export const BASE_PREFS = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "browser.shell.checkDefaultBrowser": false,
  "browser.tabs.warnOnClose": false,
  "browser.warnOnQuit": false,
  "browser.sessionstore.resume_from_crash": false,
  "app.update.auto": false,
  "media.volume_scale": "0.0",
};

/** Prefs a caller adds to every session (`--prefs <json>`, hune/sweep.ts). */
export function extraPrefs(): Record<string, string | number | boolean> {
  return JSON.parse(arg("--prefs", "{}"));
}

/** A session: a real window, or headless with --quiet (no window at all). */
export async function open(
  o: PhaseOptions,
  prefs: Record<string, string | number | boolean> = {},
  exe?: string,
): Promise<Session> {
  return await start(o.bin, {
    prefs: { ...BASE_PREFS, ...extraPrefs(), ...prefs },
    headed: !o.quiet,
    ...(exe ? { exe } : {}),
  });
}

export async function close(s: Session): Promise<void> {
  try {
    await withTimeout(quit(s), 45_000, "quit");
  } catch {
    try {
      s.child.kill();
    } catch { /* gone */ }
  }
}

export function withTimeout<T>(
  p: Promise<T>,
  ms: number,
  what: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.finally(() => clearTimeout(timer)),
    new Promise<T>((_, no) => {
      timer = setTimeout(
        () => no(new Error(`${what}: no answer in ${ms} ms`)),
        ms,
      );
    }),
  ]);
}

/** Whether the browser still answers (a hang otherwise). */
export async function ping(m: MarionetteClient, ms = 10_000): Promise<boolean> {
  try {
    await m.sendWithTimeout("Marionette:SetContext", { value: "chrome" }, ms);
    const v = await m.sendWithTimeout(
      "WebDriver:ExecuteScript",
      { script: "return 1;", args: [] },
      ms,
    );
    return v?.value === 1;
  } catch {
    return false;
  }
}

/** Runs a script in the current context (chrome or content). */
// deno-lint-ignore no-explicit-any
export async function exec<T = any>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  return await m.executeScript(asyncBody(script), args) as T;
}

export async function chrome<T>(
  m: MarionetteClient,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await m.setContext("chrome");
  return await exec<T>(m, script, args);
}

/**
 * `mouse(type, x, y, button)` in a chrome script: a real mouse event at a
 * point of the window. Firefox 161 dropped windowUtils.sendMouseEvent for
 * window.synthesizeMouseEvent.
 */
export const MOUSE = `
  const mouse = (type, x, y, button = 0) => {
    const down = type === "mousedown" || type === "contextmenu";
    const buttons = down ? (button === 2 ? 2 : button === 1 ? 4 : 1) : 0;
    if (typeof window.synthesizeMouseEvent === "function") {
      return window.synthesizeMouseEvent(type, x, y, { button, buttons, clickCount: 1 },
        { toWindow: true, isAsyncEnabled: false });
    }
    return window.windowUtils.sendMouseEvent(type, x, y, button, 1, 0);
  };
`;

/**
 * A key combination through the window's own key handling, as the keyboard
 * sends it. `combo` is like "ctrl+shift+t", "ctrl+1", "escape", "f3".
 */
export const KEY = `
  const [key, code, vk, mods] = arguments;
  window.focus();
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  if (!tip.beginInputTransactionForTests(window)) return false;
  const mk = (k, c, v) => new KeyboardEvent("", { key: k, code: c, keyCode: v });
  const held = [];
  if (mods.includes("ctrl")) held.push(mk("Control", "ControlLeft", KeyboardEvent.DOM_VK_CONTROL));
  if (mods.includes("shift")) held.push(mk("Shift", "ShiftLeft", KeyboardEvent.DOM_VK_SHIFT));
  if (mods.includes("alt")) held.push(mk("Alt", "AltLeft", KeyboardEvent.DOM_VK_ALT));
  const k = mk(key, code, KeyboardEvent["DOM_VK_" + vk]);
  for (const h of held) tip.keydown(h);
  tip.keydown(k); tip.keyup(k);
  for (const h of held.reverse()) tip.keyup(h);
  return true;
`;

export function keyArgs(combo: string): [string, string, string, string[]] {
  // "ctrl++" is Ctrl and the "+" key.
  const plus = combo.endsWith("++");
  const parts = (plus ? combo.slice(0, -2) : combo).toLowerCase().split("+");
  const k = plus ? "+" : parts.pop()!;
  const mods = parts;
  if (/^[a-z]$/.test(k)) {
    return [k, `Key${k.toUpperCase()}`, k.toUpperCase(), mods];
  }
  if (/^[0-9]$/.test(k)) return [k, `Digit${k}`, k, mods];
  if (/^f\d+$/.test(k)) {
    return [k.toUpperCase(), k.toUpperCase(), k.toUpperCase(), mods];
  }
  const named: Record<string, [string, string, string]> = {
    escape: ["Escape", "Escape", "ESCAPE"],
    enter: ["Enter", "Enter", "RETURN"],
    tab: ["Tab", "Tab", "TAB"],
    "=": ["=", "Equal", "EQUALS"],
    "-": ["-", "Minus", "HYPHEN_MINUS"],
    "0": ["0", "Digit0", "0"],
    "+": ["+", "Equal", "EQUALS"],
    "]": ["]", "BracketRight", "CLOSE_BRACKET"],
    left: ["ArrowLeft", "ArrowLeft", "LEFT"],
    right: ["ArrowRight", "ArrowRight", "RIGHT"],
    home: ["Home", "Home", "HOME"],
    delete: ["Delete", "Delete", "DELETE"],
    space: [" ", "Space", "SPACE"],
  };
  const n = named[k];
  if (!n) throw new Error(`unknown key ${combo}`);
  return [n[0], n[1], n[2], mods];
}

export async function press(m: MarionetteClient, combo: string): Promise<void> {
  await chrome(m, KEY, keyArgs(combo));
}

export interface LayerErrors {
  hune: ConsoleError[];
  floorp: ConsoleError[];
  other: ConsoleError[];
}

/** Floorp's layer, Hune's code too since the fork. */
const FLOORP_SOURCE =
  /chrome:\/\/noraneko|resource:\/\/noraneko|chrome:\/\/floorp|resource:\/\/floorp|noraneko/i;

export async function errorsSince(
  m: MarionetteClient,
  since: number,
): Promise<LayerErrors> {
  const all: ConsoleError[] = await chrome(m, CONSOLE_ERRORS, [since]);
  const out: LayerErrors = { hune: [], floorp: [], other: [] };
  for (const e of all ?? []) {
    if (HUNE_SOURCE.test(e.source) || HUNE_SOURCE.test(e.message)) {
      out.hune.push(e);
    } else if (FLOORP_SOURCE.test(e.source) || FLOORP_SOURCE.test(e.message)) {
      out.floorp.push(e);
    } else out.other.push(e);
  }
  return out;
}

export async function now(m: MarionetteClient): Promise<number> {
  return await chrome<number>(m, "return Date.now();");
}

export async function memory(
  m: MarionetteClient,
): Promise<{ processes: number; mb: number; types: string }> {
  return await chrome(m, MEMORY);
}

/**
 * about:memory's "Minimize memory usage" in every process: three
 * heap-minimize notifications (GC, CC, caches dropped, allocator pages
 * given back).
 */
const MINIMIZE = `return new Promise((done) => {
  Services.obs.notifyObservers(null, "child-mmu-request");
  Cc["@mozilla.org/memory-reporter-manager;1"]
    .getService(Ci.nsIMemoryReporterManager)
    .minimizeMemoryUsage(() => done(true));
});`;

/** Memory after a minimize: what is left is held, not just not freed yet. */
export async function minimizedMemory(
  m: MarionetteClient,
): Promise<{ processes: number; mb: number; types: string }> {
  await chrome(m, MINIMIZE);
  // Content processes minimize on their own, after the parent answers.
  await sleep(5_000);
  return await memory(m);
}

/**
 * Layout invariants of the browser window, whatever the mode: each line a
 * broken rule. Elements drawn past the window, the page smaller than it
 * should be, the sidebar over the page when compact mode is off, the address
 * field under the window buttons, toolbar buttons out of their bar, the
 * selected tab out of its list, open popups off the screen.
 */
export const LAYOUT = `
  const W = window.innerWidth, H = window.innerHeight;
  const issues = [];
  const vis = (el) => !!el && el.getBoundingClientRect().width > 0 &&
    el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== "hidden" &&
    (el.checkVisibility ? el.checkVisibility() : true);
  const R = (el) => el.getBoundingClientRect();
  const name = (el) => "#" + (el.id || el.localName);
  const compact = Services.prefs.getBoolPref("hune.compact.enabled", false) ||
    document.documentElement.hasAttribute("hune-compact");
  for (const sel of ["#navigator-toolbox", "#nav-bar", "#urlbar", "#sidebar-main", "#sidebar-container",
      "#tabbrowser-tabbox", "#tabbrowser-tabs", "#hune-spaces", "#vertical-tabs-newtab-button", "#PersonalToolbar"]) {
    const el = document.querySelector(sel);
    if (!vis(el)) continue;
    const r = R(el);
    // Compact mode slides the sidebar and the top bar wholly out of the
    // window until the pointer calls them: only a part sticking out is wrong.
    const outside = r.right <= 2 || r.bottom <= 2 || r.left >= W - 2 || r.top >= H - 2;
    if (compact && outside) continue;
    if (r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2) {
      issues.push(sel + " drawn past the window: " + [r.left, r.top, r.right, r.bottom].map(Math.round).join(",") + " in " + W + "x" + H);
    }
  }
  const box = document.getElementById("tabbrowser-tabbox");
  const page = gBrowser.selectedBrowser;
  const pr = page ? R(page) : null;
  if (!pr || pr.width < Math.min(200, W / 3) || pr.height < Math.min(150, H / 3)) {
    issues.push("the page is too small or missing: " + (pr ? Math.round(pr.width) + "x" + Math.round(pr.height) : "none"));
  }
  const side = document.getElementById("sidebar-main") ?? document.getElementById("sidebar-container");
  if (!compact && vis(side) && pr) {
    const s = R(side);
    const overlap = Math.min(s.right, pr.right) - Math.max(s.left, pr.left);
    const vOverlap = Math.min(s.bottom, pr.bottom) - Math.max(s.top, pr.top);
    if (overlap > 4 && vOverlap > 4) issues.push("the sidebar covers the page by " + Math.round(overlap) + " px with compact mode off");
  }
  const url = document.getElementById("urlbar");
  const caption = document.querySelector(".titlebar-buttonbox");
  if (vis(url) && vis(caption)) {
    const a = R(url), b = R(caption);
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) {
      issues.push("the address field runs under the window buttons");
    }
  }
  const bar = document.getElementById("nav-bar");
  if (vis(bar)) {
    const b = R(bar);
    for (const el of bar.querySelectorAll("toolbarbutton, toolbaritem")) {
      if (!vis(el) || el.closest("[overflowedItem]")) continue;
      const r = R(el);
      if (r.left < b.left - 2 || r.right > b.right + 2 || r.top < b.top - 2 || r.bottom > b.bottom + 2) {
        issues.push(name(el) + " sticks out of the top bar");
      }
    }
  }
  const tab = gBrowser.selectedTab;
  const strip = document.getElementById("tabbrowser-arrowscrollbox") ?? document.getElementById("tabbrowser-tabs");
  if (vis(tab) && vis(strip) && !tab.pinned) {
    const t = R(tab), s = R(strip);
    if (t.right < s.left - 2 || t.left > s.right + 2) issues.push("the selected tab is out of its list sideways");
  }
  for (const p of document.querySelectorAll("menupopup, panel")) {
    if (p.state !== "open" || !p.getOuterScreenRect) continue;
    const r = p.getOuterScreenRect();
    const sx = screen.availLeft ?? 0, sy = screen.availTop ?? 0;
    if (r.width && (r.left < sx - 4 || r.top < sy - 4 || r.right > sx + screen.availWidth + 4 || r.bottom > sy + screen.availHeight + 4)) {
      issues.push("popup " + name(p) + " opens off the screen");
    }
  }
  return issues;
`;

export async function layoutIssues(m: MarionetteClient): Promise<string[]> {
  try {
    return await chrome<string[]>(m, LAYOUT);
  } catch (e) {
    return [`layout unreadable: ${e instanceof Error ? e.message : e}`];
  }
}

/** Positions of the visible tabs and the page, to compare after a round trip. */
export const GEOMETRY = `
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  return { tabs: [...gBrowser.visibleTabs].slice(0, 6).map(r),
    page: r(gBrowser.selectedBrowser), url: r(document.getElementById("urlbar")),
    side: r(document.getElementById("sidebar-main") ?? document.getElementById("sidebar-container")),
    mode: document.documentElement.getAttribute("hune-sidebar-mode") ?? document.documentElement.getAttribute("hune-compact") ?? "" };
`;

export type Geometry = {
  tabs: (number[] | null)[];
  page: number[] | null;
  url: number[] | null;
  side: number[] | null;
  mode: string;
};

/** Where two geometries differ by more than `tol` pixels. */
export function geometryDiff(a: Geometry, b: Geometry, tol = 2): string[] {
  const out: string[] = [];
  const cmp = (k: string, x: number[] | null, y: number[] | null) => {
    if (!x && !y) return;
    if (!x || !y) return void out.push(`${k}: ${x ? "gone" : "appeared"}`);
    if (x.some((v, i) => Math.abs(v - y[i]) > tol)) {
      out.push(`${k}: ${x.join(",")} -> ${y.join(",")}`);
    }
  };
  cmp("page", a.page, b.page);
  cmp("url", a.url, b.url);
  cmp("sidebar", a.side, b.side);
  a.tabs.forEach((t, i) => cmp(`tab ${i}`, t, b.tabs[i] ?? null));
  if (a.mode !== b.mode) out.push(`mode: ${a.mode} -> ${b.mode}`);
  return out;
}

export async function geometry(m: MarionetteClient): Promise<Geometry> {
  return await chrome<Geometry>(m, GEOMETRY);
}

/** A PNG of the window into dir; the path, or "" when it could not be taken. */
export async function shot(
  m: MarionetteClient,
  dir: string,
  name: string,
): Promise<string> {
  try {
    Deno.mkdirSync(dir, { recursive: true });
    await m.setContext("chrome");
    const file = path.join(dir, `${name.replace(/[^a-z0-9._-]+/gi, "-")}.png`);
    await Deno.writeFile(file, await m.takeScreenshot({ full: false }));
    return file;
  } catch {
    return "";
  }
}

/** The step name the orchestrator gave (`explore-1` with --multi). */
export function stepName(phase: string): string {
  return arg("--step", phase);
}

/**
 * The phase result, written at once (and again as the phase goes on), as
 * <out>/phase-<step>.json.
 */
export function writePhase(out: string, result: PhaseResult): void {
  Deno.mkdirSync(out, { recursive: true });
  const file = path.join(out, `phase-${stepName(result.phase)}.json`);
  Deno.writeTextFileSync(file + ".tmp", JSON.stringify(result, null, 2));
  Deno.renameSync(file + ".tmp", file);
}

/** Actions already done by an earlier, interrupted run of the phase. */
export class Progress {
  done = new Set<string>();
  constructor(private file: string, resume: boolean) {
    if (!resume) {
      try {
        Deno.removeSync(file);
      } catch { /* none */ }
      return;
    }
    try {
      for (const l of parseJournal(Deno.readTextFileSync(file))) {
        if (l.status !== "start") this.done.add(l.step);
      }
    } catch { /* first run */ }
  }
  mark(step: string, status: "start" | "done" | "failed", note?: string): void {
    Deno.mkdirSync(path.dirname(this.file), { recursive: true });
    Deno.writeTextFileSync(
      this.file,
      JSON.stringify({
        step,
        status,
        t: Date.now(),
        ...(note ? { note } : {}),
      }) +
        "\n",
      { append: true },
    );
    if (status !== "start") this.done.add(step);
  }
}

/**
 * Collects findings for one phase: errors of Hune's and Floorp's layers and
 * layout rules as findings, other console errors counted as notes.
 */
export class Recorder {
  findings: AutoFinding[] = [];
  otherErrors = new Map<string, number>();
  constructor(public phase: string, public extra: Partial<AutoFinding> = {}) {}

  add(
    check: string,
    what: string,
    severity: Severity,
    more: Partial<AutoFinding> = {},
  ): void {
    const f = makeFinding(this.phase, check, what, severity, {
      ...this.extra,
      ...more,
    });
    // One finding per id: a cause seen again only counts.
    const seen = this.findings.find((x) => x.id === f.id);
    if (seen) seen.count = (seen.count ?? 1) + 1;
    else this.findings.push(f);
  }

  /** Whether a product finding above cosmetic was recorded. */
  failed(): boolean {
    return this.findings.some((f) =>
      f.severity !== "cosmetic" && f.category !== "harness"
    );
  }

  /** Console errors and layout after an action. */
  async after(
    m: MarionetteClient,
    action: string,
    since: number,
    opts: { screenshot?: string; layout?: boolean } = {},
  ): Promise<void> {
    const errs = await errorsSince(m, since).catch(() => null);
    if (errs) {
      for (const e of [...errs.hune, ...errs.floorp]) {
        this.add(
          "console",
          `console error during "${action}": ${e.message.slice(0, 200)}`,
          "visible bug",
          {
            action,
            error: `${e.source}\n${e.message}`,
            screenshot: opts.screenshot,
          },
        );
      }
      for (const e of errs.other) {
        const k = e.message.slice(0, 160);
        this.otherErrors.set(k, (this.otherErrors.get(k) ?? 0) + 1);
      }
    }
    if (opts.layout !== false) {
      for (const issue of await layoutIssues(m)) {
        this.add("layout", `after "${action}": ${issue}`, "visible bug", {
          action,
          screenshot: opts.screenshot,
        });
      }
    }
  }

  /** Plain lines for the report's notes (counts, never page data). */
  info: string[] = [];

  note(line: string): void {
    this.info.push(`${this.phase}: ${line}`);
  }

  notes(): string[] {
    return [
      ...this.info,
      ...[...this.otherErrors].sort((a, b) => b[1] - a[1]).slice(0, 20).map(
        ([msg, n]) => `${this.phase}: engine console error x${n}: ${msg}`,
      ),
    ];
  }
}

/**
 * Hand-made local pages, no network: an article, a long page to scroll, a
 * page with many elements, a tiny PDF, and /p<n> pages with their own title.
 */
export function fixtureServer(pdf?: string): {
  base: string;
  close: () => Promise<void>;
} {
  const para = "<p>Wind over the dunes, light and calm at dusk. ".repeat(12) +
    "</p>";
  const svg = (hue: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${hue} 60% 70%)"/><path d="M0 140 Q80 90 160 130 T320 120 V180 H0Z" fill="hsl(${hue} 40% 50%)"/></svg>`;
  const pages: Record<string, () => string> = {
    "/article": () =>
      `<!doctype html><title>Article</title><style>body{font:16px/1.6 system-ui;max-width:720px;margin:2em auto}</style><h1>Dunes</h1>${
        Array.from({ length: 6 }, (_, i) =>
          `${para}<img alt="" src="data:image/svg+xml,${
            encodeURIComponent(svg(i * 50))
          }">`).join("")
      }`,
    "/long": () =>
      `<!doctype html><title>Long page</title><style>.c{height:120px;margin:8px;border-radius:12px;background:linear-gradient(90deg,#e9d8c0,#c9a27e)}</style>${
        Array.from({ length: 400 }, (_, i) => `<div class=c>${i}</div>`).join(
          "",
        )
      }`,
    "/grid": () =>
      `<!doctype html><title>Grid</title><table>${
        Array.from({ length: 300 }, (_, r) =>
          `<tr>${
            Array.from({ length: 12 }, (_, c) =>
              `<td>${r * c}</td>`).join("")
          }</tr>`).join("")
      }</table>`,
  };
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => {
      const p = new URL(req.url).pathname;
      if (p === "/doc.pdf" && pdf) {
        return new Response(pdf, {
          headers: { "content-type": "application/pdf" },
        });
      }
      if (p === "/favicon.ico") return new Response("", { status: 404 });
      const html = pages[p]?.() ??
        `<!doctype html><title>Page ${p.slice(1) || "home"}</title><p>${para}`;
      return new Response(html, { headers: { "content-type": "text/html" } });
    },
  );
  return {
    base: `http://127.0.0.1:${server.addr.port}`,
    close: () => server.shutdown(),
  };
}

/**
 * Runs a phase script's body; if it stops (Hune does not start, the
 * connection drops for good), the phase file gets a finding saying so,
 * added to what the phase had written.
 */
export async function runPhase(
  phase: string,
  body: (o: PhaseOptions) => Promise<void>,
): Promise<never> {
  const o = phaseOptions();
  try {
    await body(o);
    Deno.exit(0);
  } catch (e) {
    const file = path.join(o.out, `phase-${stepName(phase)}.json`);
    let result: PhaseResult = {
      phase,
      ok: false,
      seconds: 0,
      findings: [],
      metrics: {},
    };
    try {
      result = JSON.parse(Deno.readTextFileSync(file));
    } catch { /* nothing written yet */ }
    result.ok = false;
    result.findings.push(
      makeFinding(
        phase,
        "phase",
        `the ${phase} phase stopped`,
        "blocks daily use",
        {
          error: e instanceof Error
            ? `${e.message}
${e.stack ?? ""}`
            : String(e),
        },
      ),
    );
    writePhase(o.out, result);
    console.error(e);
    Deno.exit(1);
  }
}

export { sleep };
