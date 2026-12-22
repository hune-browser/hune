// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `fullscreen-notice` (#136).
//
// A local page asks for full screen for real (a fullscreen request, trusted
// requests only switched off for the test), and the notice Firefox shows
// ("<site> is now full screen", #fullscreen-warning) is read every frame
// from the chrome: it must fade in and out through values between 0 and 1,
// slide (translate takes several values), end hidden (Firefox hides it on
// `transitionend`, which a forced transition on other properties would
// never fire), sit at the top centre of the window as a 16 px card in the
// panel colour, and with reduced motion fade only. Day and night, a screenshot
// of each; the Exit button leaves full screen. See fullscreen_test.ts for the
// CSS side.

/// <reference path="../libs/@types/gecko/index.d.ts" />

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";
import { serve } from "./qa-onboarding.ts";

const WHERE = "hune/chrome/theme/fullscreen.css";

const PAGE = `<!doctype html><title>Full screen</title>
<body style="margin:0;background:#120f14;color:#cfc7d6;font:20px sans-serif">
<p style="padding:24px">A page that goes full screen.</p>`;

/** Frames recorded for `ms` after this runs, one per animation frame. */
const RECORD = `
  const el = document.getElementById("fullscreen-warning");
  const t0 = performance.now();
  const ms = arguments[0];
  window.__fs = [];
  const tick = () => {
    const cs = getComputedStyle(el);
    window.__fs.push({
      t: Math.round(performance.now() - t0),
      opacity: Number(cs.opacity),
      translate: cs.translate,
      hidden: el.hidden,
      onscreen: el.hasAttribute("onscreen") || el.hasAttribute("ontop"),
    });
    if (performance.now() - t0 < ms) requestAnimationFrame(tick);
  };
  tick();
  return true;
`;

const MEASURE = `
  const el = document.getElementById("fullscreen-warning");
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const probe = document.createElement("div");
  probe.style.background = "var(--hune-panel)";
  document.documentElement.append(probe);
  const panel = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const before = getComputedStyle(el, "::before");
  const button = document.getElementById("fullscreen-exit-button");
  return {
    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    view: { w: innerWidth, h: innerHeight },
    radius: cs.borderTopLeftRadius,
    background: cs.backgroundColor,
    panel,
    color: cs.color,
    plate: before.width + " x " + before.height,
    button: button ? getComputedStyle(button).backgroundColor : "",
    text: el.textContent.replace(/\\s+/g, " ").trim(),
  };
`;

interface Frame {
  t: number;
  opacity: number;
  translate: string;
  hidden: boolean;
  onscreen: boolean;
}

interface Measure {
  rect: { x: number; y: number; w: number; h: number };
  view: { w: number; h: number };
  radius: string;
  background: string;
  panel: string;
  color: string;
  plate: string;
  button: string;
  text: string;
}

export function noticeFaults(
  frames: Frame[],
  reduced: boolean,
): string[] {
  const faults: string[] = [];
  if (frames.length < 10) return [`only ${frames.length} frames were sampled`];
  const peak = frames.findIndex((f) => f.opacity >= 0.99);
  if (peak < 0) return ["the notice never became fully opaque"];
  const mid = (list: Frame[]) =>
    list.filter((f) => f.opacity > 0.02 && f.opacity < 0.98).length;
  if (mid(frames.slice(0, peak + 1)) < 2) {
    faults.push("it does not fade in (no frame between 0 and 1)");
  }
  const leave = frames.slice(frames.findLastIndex((f) => f.opacity >= 0.99));
  if (mid(leave) < 2) faults.push("it does not fade out");
  if (!frames.at(-1)!.hidden) {
    faults.push("the element is not hidden at the end (no transitionend)");
  }
  const moves = new Set(frames.map((f) => f.translate));
  if (reduced && moves.size > 1) {
    faults.push(`reduced motion still slides (${[...moves].join(" | ")})`);
  }
  if (!reduced && moves.size < 4) {
    faults.push(`it does not slide (${[...moves].join(" | ")})`);
  }
  return faults;
}

export function noticeLookFaults(m: Measure): string[] {
  const faults: string[] = [];
  const centre = m.rect.x + m.rect.w / 2;
  if (Math.abs(centre - m.view.w / 2) > 8) {
    faults.push(`not centred (${Math.round(centre)} of ${m.view.w})`);
  }
  if (m.rect.y < 0 || m.rect.y + m.rect.h > m.view.h * 0.2) {
    faults.push(`not at the top (y ${m.rect.y}, ${m.rect.h} high)`);
  }
  if (m.radius !== "16px") faults.push(`radius ${m.radius}, not 16px`);
  if (m.background !== m.panel) {
    faults.push(`background ${m.background}, the panel is ${m.panel}`);
  }
  if (m.plate !== "32px x 32px") faults.push(`icon plate ${m.plate}`);
  if (m.button !== "rgba(0, 0, 0, 0)") {
    faults.push(`the Exit button has a fill at rest (${m.button})`);
  }
  return faults;
}

export async function checkFullscreenNotice(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown) =>
    f.push(
      finding(
        "fullscreen-notice",
        what,
        JSON.stringify(got).slice(0, 3000),
        "visible bug",
        WHERE,
      ),
    );
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  const site = serve(() =>
    new Response(PAGE, { headers: { "content-type": "text/html" } })
  );
  const s = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "full-screen-api.allow-trusted-requests-only": false,
      "hune.theme.mode": "day",
    },
  });
  const { m } = s;
  const chrome = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  try {
    await sleep(3000);
    await m.setContext("chrome");
    await chrome(
      `const t = gBrowser.addTrustedTab(arguments[0]); gBrowser.selectedTab = t; return true;`,
      [`${site.origin}/`],
    );
    await sleep(2500);
    const enter = async () => {
      await m.setContext("content");
      await m.executeScript(
        `document.documentElement.requestFullscreen(); return true;`,
      );
      await m.setContext("chrome");
    };
    const leave = async () => {
      await m.setContext("content");
      await m.executeScript(
        `if (document.fullscreenElement) document.exitFullscreen(); return true;`,
      );
      await m.setContext("chrome");
      await poll(
        () => chrome<boolean>(`return !window.fullScreen;`),
        Boolean,
        10,
      );
    };
    for (
      const [theme, reduced] of [["day", false], ["night", false], [
        "day",
        true,
      ]] as const
    ) {
      const tag = `${theme}${reduced ? "-reduced" : ""}`;
      await chrome(
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]);
         Services.prefs.setIntPref("ui.prefersReducedMotion", arguments[1] ? 1 : 0); return true;`,
        [theme, reduced],
      );
      await sleep(600);
      await chrome(RECORD, [5600]);
      await enter();
      await sleep(900);
      const look = await chrome<Measure>(MEASURE);
      try {
        await Deno.writeFile(
          path.join(OUT, "shots", `fullscreen-notice-${tag}.png`),
          await m.takeScreenshot({ full: false }),
        );
      } catch { /* a shot is evidence, not the check */ }
      await sleep(4800);
      const frames = await chrome<Frame[]>(`return window.__fs;`);
      const faults = [
        ...noticeFaults(frames, reduced),
        ...(reduced ? [] : noticeLookFaults(look)),
      ];
      d[tag] = { look, frames: frames.length, faults };
      if (faults.length) {
        bad(`the full-screen notice (${tag}): ${faults.join("; ")}`, d[tag]);
      }
      await leave();
    }
    // The Exit button leaves full screen.
    await enter();
    await sleep(900);
    await chrome(
      `document.getElementById("fullscreen-exit-button").click(); return true;`,
    );
    const left = await poll(
      () => chrome<boolean>(`return !window.fullScreen;`),
      Boolean,
      10,
    );
    d.exitButton = { left: !!left };
    if (!left) {
      bad(
        "the Exit full screen button does not leave full screen",
        d.exitButton,
      );
    }
  } finally {
    await site.close();
    await quit(s);
  }
}
