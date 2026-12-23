// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: the layout of a window from its first frame
// (v1.0.3, docs/plans/v1.0.3-lot-startup.md).
//   startup-frames  a profile saved with a layout (bookmarks bar shown then
//                   hidden and the sidebar in icons only; compact "full") is
//                   relaunched; the window records every animation frame
//                   from its DOMContentLoaded (hune-theme/startup-frames.ts,
//                   pref hune.qa.startupFrames). Once the top bar or the
//                   sidebar is visible, no frame may differ from the saved
//                   state (bookmarks bar height, sidebar width, icons only)
//                   (#260), and the address field never overlaps the
//                   buttons before it (#258). The first visible frame has
//                   its texts and icons (#357). Nothing that is off shows
//                   and leaves (a button of Firefox's or Floorp's bar), and
//                   nothing eases from another colour: the round buttons of
//                   the new tab page started white by night, as if pressed
//                   (#372).

/// <reference path="../libs/@types/gecko/index.d.ts" />

import {
  type Finding,
  finding,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

const QUIET = {
  "browser.aboutwelcome.enabled": false,
  "hune.onboarding.done": true,
  "hune.onboarding.shown": true,
  "hune.qa.startupFrames": true,
};

const THEME = "browser-features/chrome/common/hune-theme";

type M = Session["m"];
type Box = [number, number, number] | null;

export interface Frame {
  t: number;
  opacity: number | null;
  sidebarOpacity: number | null;
  bookmarks: number | null;
  sidebar: number | null;
  sbw: string;
  urlLeft: string;
  expanded: boolean | null;
  orient: string | null;
  content?: string;
  parts?: string[];
  boxes: Record<string, Box>;
  attrs: string;
}

/** A colour or a size that eased while the window recorded. */
export interface Eased {
  t: number;
  type: string;
  page: string;
  what: string;
  property: string;
}

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

const FRAMES =
  `return Services.wm.getMostRecentWindow("navigator:browser").huneStartupFrames ?? null;`;
const EASED =
  `return Services.wm.getMostRecentWindow("navigator:browser").huneStartupTransitions ?? [];`;

/** Frames where the top bar or the sidebar can be seen. */
export function shown(frames: Frame[]): Frame[] {
  return frames.filter((fr) =>
    (fr.opacity ?? 0) > 0 || (fr.sidebarOpacity ?? 0) > 0
  );
}

/** The visible frames whose bookmarks bar, sidebar or icons-only state differ from the last frame's. */
export function layoutShifts(frames: Frame[]): Frame[] {
  const last = frames.at(-1);
  if (!last) return [];
  return shown(frames).filter((fr) =>
    fr.bookmarks !== last.bookmarks ||
    fr.expanded !== last.expanded ||
    Math.abs((fr.sidebar ?? 0) - (last.sidebar ?? 0)) > 1
  );
}

/** Visible frames drawn before the address field has its first placement. */
export function unplaced(frames: Frame[]): Frame[] {
  return shown(frames).filter((fr) => !/\bhune-urlbar-placed\b/.test(fr.attrs));
}

/** The first visible frame when it lacks a text or an icon the settled window has. */
export function unfinished(frames: Frame[]): Frame | null {
  const first = shown(frames)[0];
  return first && first.content !== frames.at(-1)?.content ? first : null;
}

/** The parts of the window seen in a visible frame and gone from the settled one, with when (#372). */
export function leavers(frames: Frame[]): string[] {
  const kept = new Set(frames.at(-1)?.parts);
  const seen = new Map<string, [number, number]>();
  for (const fr of shown(frames)) {
    for (const part of fr.parts ?? []) {
      if (kept.has(part)) continue;
      seen.set(part, [seen.get(part)?.[0] ?? fr.t, fr.t]);
    }
  }
  return [...seen].map(([part, [from, to]]) => `${part} ${from}-${to} ms`);
}

const NEW_TAB = /^about:(home|newtab|privatebrowsing)|\/newtab\.html/;

/**
 * What starts in another colour or size than its own and eases to it before
 * anyone touched it (#372): anything on the new tab page as it opens, and in
 * the window what was still easing at the first visible frame. The loading
 * line is a pseudo-element of the field and is meant to fade.
 */
export function easing(frames: Frame[], eased: Eased[]): string[] {
  const first = shown(frames)[0]?.t ?? Infinity;
  const running = new Map<string, number>();
  const out = new Set<string>();
  for (const e of eased) {
    const key = `${e.what} ${e.property}`;
    if (NEW_TAB.test(e.page)) {
      if (e.type === "transitionrun") out.add(`new tab page: ${key}`);
    } else if (!e.what.includes("::")) {
      if (e.type === "transitionrun" && e.t <= first) running.set(key, e.t);
      else if (e.t < first) running.delete(key);
    }
  }
  return [...out, ...[...running.keys()].map((key) => `window: ${key}`)];
}

const BEFORE = ["back-button", "forward-button", "stop-reload-button"];

/** Frames, once the field is placed, where it starts before a visible button that comes before it ends. */
export function overlaps(frames: Frame[]): Frame[] {
  return frames.filter((fr) => {
    if (!/\bhune-urlbar-placed\b/.test(fr.attrs)) return false;
    const field = fr.boxes["urlbar-container"];
    if (!field) return false;
    return BEFORE.some((id) => {
      const b = fr.boxes[id];
      return b && b[1] - b[0] > 0 && field[0] < b[1] - 1;
    });
  });
}

/** Records a frame as a short line for the report. */
function line(fr: Frame): string {
  const b = (id: string) => JSON.stringify(fr.boxes[id]);
  return `t=${fr.t} op=${fr.opacity}/${fr.sidebarOpacity} bm=${fr.bookmarks} sb=${fr.sidebar} exp=${fr.expanded} sbw=${fr.sbw} back=${
    b("back-button")
  } fwd=${b("forward-button")} reload=${b("stop-reload-button")} url=${
    b("urlbar-container")
  } spring=${b("customizableui-special-spring1")} spacer=${
    b("vertical-spacer")
  } {${fr.content}} [${fr.attrs}]`;
}

async function relaunch(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  save: (m: M) => Promise<void>,
): Promise<{ frames: Frame[]; eased: Eased[]; s: Session }> {
  const profile = Deno.makeTempDirSync({ prefix: "hune-qa-startup-" });
  const first = await start(bin, { profile, prefs: { ...QUIET, ...prefs } });
  try {
    await first.m.setContext("chrome");
    await sleep(3000);
    await save(first.m);
    await sleep(1500);
  } finally {
    await quit(first);
  }
  return await record(bin, prefs, profile);
}

/** Starts Hune and reads what its first window recorded. */
async function record(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  profile?: string,
): Promise<{ frames: Frame[]; eased: Eased[]; s: Session }> {
  const s = await start(bin, { profile, prefs: { ...QUIET, ...prefs } });
  await s.m.setContext("chrome");
  // The window records 9 s from its DOMContentLoaded.
  await sleep(10000);
  const frames = (await run<Frame[] | null>(s.m, FRAMES)) ?? [];
  const eased = await run<Eased[]>(s.m, EASED);
  return { frames, eased, s };
}

export async function checkStartupFrames(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const bad = (what: string, got: unknown, file: string) =>
    f.push(
      finding("startup-frames", what, JSON.stringify(got), "visible bug", file),
    );
  const report = (name: string, frames: Frame[], eased: Eased[]) => {
    const vis = shown(frames);
    d[`${name} frames`] = frames.length;
    d[`${name} first visible`] = vis[0] ? line(vis[0]) : null;
    d[`${name} eased`] = eased.filter((e) => e.type === "transitionrun")
      .map((e) => `t=${e.t} ${e.page} ${e.what} ${e.property}`).slice(0, 60);
    d[`${name} last`] = frames.at(-1) ? line(frames.at(-1)!) : null;
    // Every frame where something changed, for the record.
    const changes: string[] = [];
    let prev = "";
    for (const fr of frames) {
      const key = line({ ...fr, t: 0 });
      if (key !== prev) changes.push(line(fr));
      prev = key;
    }
    d[`${name} changes`] = changes.slice(0, 60);
    // #258: the field never over the buttons before it, in a frame the eye
    // sees, nor once settled (compact "full" hides the bar until it peeks).
    const over = overlaps(shown(frames));
    if (over.length) {
      bad(
        `${name}: the address field overlaps the buttons before it in a visible frame`,
        over.slice(0, 8).map(line),
        `${THEME}/topbar.ts`,
      );
    }
    const bare = unfinished(frames);
    if (bare) {
      bad(
        `${name}: the first visible frame lacks a text or an icon of the settled window`,
        [bare.content, frames.at(-1)?.content],
        `${THEME}/topbar.ts`,
      );
    }
    const off = leavers(frames);
    if (off.length) {
      bad(
        `${name}: something the settled window does not have shows, then leaves`,
        off,
        "browser-features/chrome/common/hune-theme/layout.ts",
      );
    }
    const fades = easing(frames, eased);
    if (fades.length) {
      bad(
        `${name}: a button or a field starts in another colour, as if pressed, then fades to its own`,
        fades,
        "hune/chrome/pages/newtab.js",
      );
    }
    const last = frames.at(-1);
    if (last && overlaps([last]).length) {
      bad(
        `${name}: once settled, the address field overlaps the buttons before it`,
        line(last),
        `${THEME}/topbar.ts`,
      );
    }
  };

  // #372: a new profile's first window, with the bar Firefox and Floorp give it.
  {
    const { frames, eased, s } = await record(bin, {
      "hune.theme.mode": "night",
    });
    await quit(s);
    report("first launch", frames, eased);
  }

  // #260: the bookmarks bar shown then hidden, the sidebar in icons only.
  {
    const { frames, eased, s } = await relaunch(bin, {}, async (m) => {
      await run(
        m,
        `const bar = document.getElementById("PersonalToolbar");
         setToolbarVisibility(bar, "always", false);
         setToolbarVisibility(bar, "never", false);
         const st = SidebarController.getUIState();
         return SidebarController.updateUIState({ ...st, launcherExpanded: false }).then(() => true);`,
      );
    });
    await quit(s);
    report("icons", frames, eased);
    if (!frames.length) {
      bad("the window recorded no frame", {}, `${THEME}/startup-frames.ts`);
    }
    const last = frames.at(-1);
    if (last && last.expanded !== false) {
      bad(
        "the saved icons-only sidebar is not restored",
        line(last),
        `${THEME}/layout.ts`,
      );
    }
    const shifts = layoutShifts(frames);
    if (shifts.length) {
      bad(
        "the bookmarks bar or the sidebar is visible in another state than the saved one before it settles",
        shifts.slice(0, 8).map(line),
        `${THEME}/early.ts`,
      );
    }
  }

  // #260: the bookmarks bar on the new tab only (Firefox's choice from the
  // bar's menu), the session on a page.
  {
    const { frames, eased, s } = await relaunch(bin, {}, async (m) => {
      await run(
        m,
        `setToolbarVisibility(document.getElementById("PersonalToolbar"), "newtab", false);
         gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<title>qa</title>page"), {
           triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         return true;`,
      );
    });
    await quit(s);
    report("newtab", frames, eased);
    const shifts = layoutShifts(frames);
    if (shifts.length) {
      bad(
        "the bookmarks bar shown on the new tab only flashes over a restored page",
        shifts.slice(0, 8).map(line),
        `${THEME}/early.ts`,
      );
    }
  }

  // #260: every setting as it was at close, in both themes: no visible
  // frame differs from the saved state, and the field is placed before the
  // first visible frame.
  const ICONS = `const st = SidebarController.getUIState();
    return SidebarController.updateUIState({ ...st, launcherExpanded: false }).then(() => true);`;
  const cases: [string, Record<string, string | number | boolean>, string][] = [
    [
      "bmon",
      {},
      `return PlacesUtils.bookmarks.insert({ parentGuid: PlacesUtils.bookmarks.toolbarGuid, url: "https://example.org/", title: "qa bookmark" }).then(() => { setToolbarVisibility(document.getElementById("PersonalToolbar"), "always", true); const st = SidebarController.getUIState(); return SidebarController.updateUIState({ ...st, launcherExpanded: false }); }).then(() => true);`,
    ],
    ["compact", { "hune.compact.enabled": true }, `return true;`],
    ["icons", {}, ICONS],
  ];
  for (const theme of ["day", "night"]) {
    for (const [id, extra, script] of cases) {
      const name = `${id}-${theme}`;
      const { frames, eased, s } = await relaunch(
        bin,
        { "hune.theme.mode": theme, ...extra },
        async (m) => {
          await run(m, script);
        },
      );
      await quit(s);
      report(name, frames, eased);
      const last = frames.at(-1);
      if (id === "bmon" && last && !(last.bookmarks && last.bookmarks > 0)) {
        bad(
          `${name}: the bookmarks bar saved on is not restored`,
          line(last),
          `${THEME}/early.ts`,
        );
      }
      if (id !== "compact" && last && last.expanded !== false) {
        bad(
          `${name}: the saved icons-only sidebar is not restored`,
          line(last),
          `${THEME}/layout.ts`,
        );
      }
      const shifts = layoutShifts(frames);
      if (shifts.length) {
        bad(
          `${name}: a visible frame differs from the saved state before it settles`,
          shifts.slice(0, 8).map(line),
          `${THEME}/early.ts`,
        );
      }
      const early = unplaced(frames);
      if (early.length) {
        bad(
          `${name}: the window is visible before the address field has its first placement`,
          early.slice(0, 4).map(line),
          `${THEME}/topbar.ts`,
        );
      }
    }
  }

  // #258: compact "full" saved, relaunched.
  {
    const prefs = { "hune.compact.enabled": true, "hune.compact.mode": "full" };
    const { frames, eased, s } = await relaunch(bin, prefs, async () => {});
    try {
      report("full", frames, eased);
      // The same bar after a live toggle, for comparison.
      const BAR =
        `const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(b.height)]; };
        return { back: r("back-button"), fwd: r("forward-button"), reload: r("stop-reload-button"), url: r("urlbar-container") };`;
      d["full restart bar"] = await run(s.m, BAR);
      await run(
        s.m,
        `Services.prefs.setBoolPref("hune.compact.enabled", false); return true;`,
      );
      await sleep(1200);
      await run(
        s.m,
        `Services.prefs.setBoolPref("hune.compact.enabled", true); return true;`,
      );
      await sleep(1500);
      d["full toggled bar"] = await run(s.m, BAR);
      const url = (v: unknown) => (v as { url: Box }).url?.[0];
      if (url(d["full restart bar"]) !== url(d["full toggled bar"])) {
        bad(
          "compact full: the address field after a restart is not where a live toggle puts it",
          [d["full restart bar"], d["full toggled bar"]],
          `${THEME}/topbar.ts`,
        );
      }
    } finally {
      await quit(s);
    }
  }
}
