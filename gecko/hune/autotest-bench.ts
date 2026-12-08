// SPDX-License-Identifier: MPL-2.0
//
// Phase "compare" of hune/autotest.ts (docs/autotest.md): the same bench on
// Hune and on Zen (or Firefox) when one is installed, each in a throwaway
// profile: start time, idle processes and memory, memory with 10 tabs of
// the same local page, page load time and scrolling frames on hand-made
// local pages (no network). Runs alternate between browsers so both see the
// same machine load. The result is a table, Hune against the other.
//
//   deno run -A hune/autotest-bench.ts --bin <Hune folder> --out <dir>
//       [--other <zen.exe|firefox.exe>] [--rounds 3] [--quick] [--quiet]
//       [--variant <prefs.json>]
//
// --variant: Hune against the same Hune with these prefs as user values
// (a JSON object of pref names and values, inline or in a file), instead of
// another browser: a pref change measured before it ships (docs/light.md).

import * as path from "@std/path";
import { arg, exeOf, type Session } from "./qa-core.ts";
import {
  chrome,
  close,
  exec,
  fixtureServer,
  memory,
  open,
  type PhaseOptions,
  Recorder,
  runPhase,
  sleep,
  writePhase,
} from "./autotest-browser.ts";
import { median } from "./perfmon_core.ts";

export const ZEN_CANDIDATES = (env: (k: string) => string | undefined) => [
  "C:\\Program Files\\Zen Browser\\zen.exe",
  ...(env("LOCALAPPDATA")
    ? [path.join(env("LOCALAPPDATA")!, "Programs", "Zen Browser", "zen.exe")]
    : []),
  "C:\\Program Files\\Mozilla Firefox\\firefox.exe",
  "C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe",
];

export function findOther(
  env: (k: string) => string | undefined = (k) => Deno.env.get(k),
): string | null {
  for (const c of ZEN_CANDIDATES(env)) {
    try {
      if (Deno.statSync(c).isFile) return c;
    } catch { /* next */ }
  }
  return null;
}

/** Prefs that keep the other browser quiet and comparable. */
const OTHER_PREFS = {
  "browser.shell.checkDefaultBrowser": false,
  "browser.startup.page": 0,
  "browser.startup.homepage_override.mstone": "ignore",
  "datareporting.policy.dataSubmissionEnabled": false,
  "toolkit.telemetry.enabled": false,
  "app.update.auto": false,
  "zen.welcome-screen.seen": true,
};

type Prefs = Record<string, string | number | boolean>;

/** `--variant`'s prefs, from JSON text or a JSON file; null when not given. */
export function parseVariant(
  value: string,
  read: (file: string) => string = Deno.readTextFileSync,
): Prefs | null {
  if (!value) return null;
  const text = value.trim().startsWith("{") ? value : read(value);
  const prefs: unknown = JSON.parse(text);
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) {
    throw new Error("--variant: a JSON object of pref names and values");
  }
  const entries = Object.entries(prefs);
  if (
    !entries.length ||
    entries.some(([, v]) => !["string", "number", "boolean"].includes(typeof v))
  ) {
    throw new Error("--variant: each value is a string, a number or a boolean");
  }
  return prefs as Prefs;
}

interface Round {
  startMs: number;
  idleProcesses: number;
  idleMB: number;
  loadMs: number | null;
  tenTabsMB: number;
  tenTabsProcesses: number;
  scrollFps: number | null;
  longFrames: number | null;
}

/** Scrolls the page for 3 s, one step a frame; frames per second and frames over 33 ms. */
const SCROLL = `
  return await new Promise((done) => {
    const times = [];
    const t0 = performance.now();
    const step = (t) => {
      times.push(t);
      window.scrollBy(0, 40);
      if (t - t0 < 3000) requestAnimationFrame(step);
      else {
        const gaps = times.slice(1).map((x, i) => x - times[i]);
        done({ fps: Math.round(1000 * gaps.length / (times[times.length - 1] - times[0])), long: gaps.filter((g) => g > 33).length });
      }
    };
    requestAnimationFrame(step);
  });
`;

async function round(
  o: PhaseOptions,
  exe: string | undefined,
  base: string,
  prefs: Prefs = {},
): Promise<Round> {
  const t = Date.now();
  const s: Session = await open(o, exe ? OTHER_PREFS : prefs, exe);
  const startMs = Date.now() - t;
  try {
    const { m } = s;
    await sleep(10_000);
    const idle = await memory(m);
    const t1 = Date.now();
    await chrome(
      m,
      "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;",
      [`${base}/article`],
    );
    let loadMs: number | null = null;
    for (let i = 0; i < 120; i++) {
      await sleep(100);
      const ready = await chrome<boolean>(
        m,
        "return gBrowser.selectedBrowser.contentTitle === 'Article' && !gBrowser.selectedTab.hasAttribute('busy');",
      );
      if (ready) {
        loadMs = Date.now() - t1;
        break;
      }
    }
    await chrome(
      m,
      "gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]); return true;",
      [`${base}/long`],
    );
    await sleep(2500);
    const handles: string[] = await m.send("WebDriver:GetWindowHandles");
    const id = await chrome<string>(
      m,
      "return String(gBrowser.selectedBrowser.browsingContext.id);",
    );
    await m.send("WebDriver:SwitchToWindow", {
      handle: handles.includes(id) ? id : handles[handles.length - 1],
    });
    await m.setContext("content");
    let scroll: { fps: number; long: number } | null = null;
    try {
      scroll = await exec(m, SCROLL);
    } catch { /* not measured */ }
    await chrome(
      m,
      "for (let i = 0; i < 10; i++) gBrowser.addTrustedTab(arguments[0] + '/grid?' + i, { inBackground: true }); return true;",
      [base],
    );
    await sleep(15_000);
    const ten = await memory(m);
    return {
      startMs,
      idleProcesses: idle.processes,
      idleMB: idle.mb,
      loadMs,
      tenTabsMB: ten.mb,
      tenTabsProcesses: ten.processes,
      scrollFps: scroll?.fps ?? null,
      longFrames: scroll?.long ?? null,
    };
  } finally {
    await close(s);
  }
}

export function summarize(rounds: Round[]): Record<string, number | null> {
  const keys: (keyof Round)[] = [
    "startMs",
    "idleProcesses",
    "idleMB",
    "loadMs",
    "tenTabsMB",
    "tenTabsProcesses",
    "scrollFps",
    "longFrames",
  ];
  const out: Record<string, number | null> = {};
  for (const k of keys) {
    const xs = rounds.map((r) => r[k]).filter((x): x is number =>
      typeof x === "number"
    );
    out[k] = xs.length ? Math.round(median(xs)) : null;
  }
  return out;
}

/** Rows "metric | Hune | other | Hune/other", lower is better except fps. */
export function benchTable(
  hune: Record<string, number | null>,
  other: Record<string, number | null> | null,
  otherName: string,
): Record<string, unknown>[] {
  return Object.keys(hune).map((k) => {
    const h = hune[k];
    const x = other?.[k] ?? null;
    return {
      metric: k,
      Hune: h,
      [otherName]: x,
      ratio: h !== null && x ? Math.round((h / x) * 100) / 100 : "",
    };
  });
}

export async function bench(o: PhaseOptions): Promise<void> {
  const t0 = Date.now();
  const rec = new Recorder("compare");
  const site = fixtureServer();
  const rounds = Number(arg("--rounds", o.quick ? "1" : "3"));
  const variant = parseVariant(arg("--variant", ""));
  const other = variant ? null : arg("--other", "") || findOther();
  const otherName = variant
    ? "Variant"
    : other
    ? path.basename(other, ".exe").replace(/^./, (c) => c.toUpperCase())
    : "other";
  const hune: Round[] = [];
  const them: Round[] = [];
  const save = () => {
    const h = summarize(hune);
    const x = them.length ? summarize(them) : null;
    writePhase(o.out, {
      phase: "compare",
      ok: !rec.failed(),
      seconds: (Date.now() - t0) / 1000,
      findings: rec.findings,
      metrics: {
        hune: exeOf(o.bin),
        other: variant ? { variant } : other,
        rounds: { hune, other: them },
        table: benchTable(h, x, otherName),
      },
      notes: other || variant
        ? rec.notes()
        : ["no Zen or Firefox found: Hune measured alone", ...rec.notes()],
    });
  };
  try {
    for (let i = 0; i < rounds; i++) {
      for (
        const which of other || variant
          ? (i % 2 ? ["other", "hune"] : ["hune", "other"])
          : ["hune"]
      ) {
        try {
          const r = await round(
            o,
            which === "other" && other ? other : undefined,
            site.base,
            which === "other" && variant ? variant : {},
          );
          (which === "hune" ? hune : them).push(r);
        } catch (e) {
          rec.add(
            "bench",
            `a ${which === "hune" ? "Hune" : otherName} bench round failed`,
            which === "hune" ? "visible bug" : "cosmetic",
            {
              error: e instanceof Error ? e.message : String(e),
            },
          );
        }
        save();
      }
    }
    const h = summarize(hune);
    const x = them.length ? summarize(them) : null;
    if (x) {
      for (const k of ["idleMB", "tenTabsMB", "startMs", "loadMs"]) {
        if (h[k] !== null && x[k] && h[k]! > x[k]! * 1.25) {
          rec.add(
            "bench",
            `Hune's ${k} is more than 25 % above ${otherName}'s`,
            "cosmetic",
            {
              error: `${h[k]} against ${x[k]}`,
            },
          );
        }
      }
    }
  } finally {
    await site.close();
    save();
  }
}

if (import.meta.main) await runPhase("compare", bench);
