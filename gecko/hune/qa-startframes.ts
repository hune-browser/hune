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
//                   its fonts and the address field's own text, in a launch
//                   as in a new window, and the tabs' icons too with the
//                   bookmarks bar on: only that window waits for them (#357).
//                   Nothing that is off
//                   shows and leaves (a button of Firefox's or Floorp's
//                   bar), and nothing eases from another colour: the round
//                   buttons of the new tab page started white by night, as
//                   if pressed (#372). The panel on the right, turned on
//                   then off, is not painted (#372). The frame and the page area are
//                   filled with Hune's colours alone, from the first frame:
//                   day, night, another choice than Windows', a private
//                   window, a coloured space, a choice changed since (#372).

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
  frameColour?: string;
  pageColour?: string | null;
  boxes: Record<string, Box>;
  attrs: string;
}

/** A colour or a size that eased while the window recorded. */
export interface Eased {
  t: number;
  type: string;
  page: string;
  what: string;
  /** One per element: two of one name are told apart. */
  el: string;
  property: string;
}

/** What a new tab page painted, each time it changed. */
export interface Look {
  doc: number;
  t: number;
  theme: string | null;
  colour: string;
}

async function run<T>(m: M, script: string, args: unknown[] = []): Promise<T> {
  return await m.executeScript(script, args) as T;
}

const FRAMES =
  `return Services.wm.getMostRecentWindow("navigator:browser").huneStartupFrames ?? null;`;
const EASED =
  `return Services.wm.getMostRecentWindow("navigator:browser").huneStartupTransitions ?? [];`;
/** Opens a second window, closes it, and returns the frames it recorded. */
const NEW_WINDOW = `return (async () => {
  const w = OpenBrowserWindow({ private: !!arguments[0] });
  await new Promise((r) => setTimeout(r, 3000));
  const frames = JSON.parse(JSON.stringify(w.huneStartupFrames ?? []));
  w.close();
  await new Promise((r) => setTimeout(r, 1000));
  return frames;
})();`;
/** Gives the current space a gradient, and leaves the session on a page. */
const SPACE_GRADIENT = `
  const looks = JSON.parse(Services.prefs.getStringPref("hune.spaces.looks", "{}"));
  const id = window.workspacesFuncs.getSelectedWorkspaceID();
  looks[id] = { icon: "briefcase", color: "sky", purpose: "work", theme: { fill: "gradient", c1: "sky", c2: "sand", angle: 135, blur: 24, transparency: 16, glow: true, follow: true } };
  Services.prefs.setStringPref("hune.spaces.looks", JSON.stringify(looks));
  gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<title>qa</title>page"), {
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  return id;`;
const LOOKS =
  `return Services.wm.getMostRecentWindow("navigator:browser").huneStartupPages ?? [];`;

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

/**
 * The first visible frame when it lacks a text the settled window has, or an
 * icon when the window waits for them (`icons`) (#357).
 */
export function unfinished(frames: Frame[], icons: boolean): Frame | null {
  const first = shown(frames)[0];
  const read = (fr?: Frame) =>
    icons ? fr?.content : fr?.content?.replace(/icons \w+/, "");
  return first && read(first) !== read(frames.at(-1)) ? first : null;
}

/** The frame's colour a window starts in, and its page area's once the theme is on. */
const GROUND = {
  day: ["rgb(241, 228, 209)", "rgb(251, 246, 238)"],
  night: ["rgb(18, 16, 22)", "rgb(14, 12, 17)"],
  private: ["rgb(18, 16, 22)", "rgb(11, 10, 9)"],
};

/**
 * The colours the window or its page area is filled with that are not Hune's
 * for the theme it settles in: the frame's before the theme is on, the page's
 * own after, and nothing left of the first in the second (#372).
 */
export function strayGrounds(frames: Frame[], want: string): string[] {
  const [first, page] = GROUND[want as keyof typeof GROUND];
  const seen = new Map<string, [number, number]>();
  const note = (what: string, t: number) =>
    seen.set(what, [seen.get(what)?.[0] ?? t, t]);
  for (const fr of frames) {
    const themed = /\bhune-theme=/.test(fr.attrs);
    if (!themed && fr.frameColour !== first) {
      note(`frame ${fr.frameColour} before the theme`, fr.t);
    }
    // A private window has its theme a moment before Firefox marks it private.
    const settling = want === "private" && fr.pageColour === GROUND.night[1];
    if (fr.pageColour !== (themed ? page : first) && !(themed && settling)) {
      note(
        `page area ${fr.pageColour} ${themed ? "with" : "before"} the theme`,
        fr.t,
      );
    }
  }
  return [...seen].map(([what, [from, to]]) => `${what}, ${from}-${to} ms`);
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

/** The parts of the panel on the right seen in any visible frame (#372). */
export function panelParts(frames: Frame[]): string[] {
  const names = shown(frames).flatMap((fr) => fr.parts ?? []);
  return [...new Set(names.filter((n) => n.startsWith("panel-sidebar")))];
}

/** New tab pages that were painted in another theme or colour, then turned (#372). */
export function recoloured(looks: Look[]): string[] {
  const pages = new Map<number, string[]>();
  for (const l of looks) {
    const seen = pages.get(l.doc) ?? [];
    pages.set(l.doc, [...seen, `${l.theme} ${l.colour} at ${l.t} ms`]);
  }
  return [...pages.values()].filter((p) => p.length > 1)
    .map((p) => p.join(", then "));
}

const NEW_TAB = /^about:(home|newtab|privatebrowsing)|\/newtab\.html/;

/**
 * What starts in another colour or size than its own and eases to it before
 * anyone touched it (#372): anything on the new tab page as it opens, and in
 * the window what was still easing at the first visible frame. The field's
 * loading line alone is meant to fade.
 */
export function easing(frames: Frame[], eased: Eased[]): string[] {
  const first = shown(frames)[0]?.t ?? Infinity;
  const running = new Map<string, string>();
  const out = new Set<string>();
  for (const e of eased) {
    const name = `${e.what} ${e.property}`;
    const key = `${e.el} ${name}`;
    if (NEW_TAB.test(e.page)) {
      if (e.type === "transitionrun") out.add(`new tab page: ${name}`);
    } else if (e.what !== "urlbar-container::after") {
      if (e.type === "transitionrun" && e.t <= first) running.set(key, name);
      else if (e.t < first) running.delete(key);
    }
  }
  for (const name of running.values()) out.add(`window: ${name}`);
  return [...out];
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

interface Recorded {
  frames: Frame[];
  eased: Eased[];
  looks: Look[];
  s: Session;
}

async function relaunch(
  bin: string,
  prefs: Record<string, string | number | boolean>,
  save: (m: M) => Promise<void>,
): Promise<Recorded> {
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
  env?: Record<string, string>,
): Promise<Recorded> {
  const s = await start(bin, { profile, prefs: { ...QUIET, ...prefs }, env });
  await s.m.setContext("chrome");
  // The window records 9 s from its DOMContentLoaded.
  await sleep(10000);
  const frames = (await run<Frame[] | null>(s.m, FRAMES)) ?? [];
  const eased = await run<Eased[]>(s.m, EASED);
  const looks = await run<Look[]>(s.m, LOOKS);
  return { frames, eased, looks, s };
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
  const report = (
    name: string,
    { frames, eased, looks }: Omit<Recorded, "s">,
    theme = /hune-theme=night/.test(frames.at(-1)?.attrs ?? "")
      ? "night"
      : "day",
  ) => {
    const stray = strayGrounds(frames, theme);
    if (stray.length) {
      bad(
        `${name}: the window or its page area is first filled with a colour that is not Hune's ${theme}`,
        stray,
        `${THEME}/early.ts`,
      );
    }
    const before = frames.filter((fr) => !/\bhune-theme=/.test(fr.attrs));
    d[`${name} grounds`] = `${theme}, ${before.length} frames before the theme`;
    if (!frames.length) {
      bad(
        `${name}: the window recorded no frame`,
        {},
        `${THEME}/startup-frames.ts`,
      );
    }
    d[`${name} new tab looks`] = looks.slice(0, 20);
    const turned = recoloured(looks);
    if (turned.length) {
      bad(
        `${name}: the new tab page is first painted in another theme or colour, then turns`,
        turned,
        "hune/chrome/pages/newtab-theme.js",
      );
    }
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
    const bare = unfinished(frames, name.startsWith("bmon"));
    if (bare) {
      bad(
        `${name}: the first visible frame lacks a text or an icon of the settled window`,
        [bare.content, frames.at(-1)?.content],
        `${THEME}/early.ts`,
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
    const got = await record(bin, { "hune.theme.mode": "night" });
    await quit(got.s);
    report("first launch", got);
    if (!got.looks.length) {
      bad(
        "first launch: the new tab page recorded no frame",
        {},
        `${THEME}/startup-frames.ts`,
      );
    }
  }

  // #372: a slow start, the window stuck for 4.5 s before the theme is on:
  // Firefox's own bars never show, however long it takes.
  {
    const got = await record(bin, {}, undefined, {
      HUNE_QA_STARTUP_STALL: "4500",
    });
    await quit(got.s);
    report("stalled launch", got);
    if (
      !got.frames.some((fr, i) => fr.t - (got.frames[i - 1]?.t ?? 0) > 4000)
    ) {
      bad("stalled launch: the window was not stuck", {}, `${THEME}/early.ts`);
    }
  }

  // #357: a second window, three times.
  {
    const s = await start(bin, { prefs: QUIET });
    try {
      await s.m.setContext("chrome");
      await sleep(4000);
      for (let i = 1; i <= 3; i++) {
        const frames = await run<Frame[]>(s.m, NEW_WINDOW);
        report(`new window ${i}`, { frames, eased: [], looks: [] });
      }
    } finally {
      await quit(s);
    }
  }

  // #372: a day or night of its own, not Windows', then another window of
  // each kind: a private one, and one opened after the choice changed.
  for (const [theme, other] of [["day", "night"], ["night", "day"]]) {
    const got = await record(bin, {
      "hune.theme.mode": theme,
      "ui.systemUsesDarkTheme": theme === "day" ? 1 : 0,
    });
    const { m } = got.s;
    try {
      report(`${theme}, not Windows'`, got, theme);
      const open = async (name: string, want: string, hidden = false) => {
        const frames = await run<Frame[]>(m, NEW_WINDOW, [hidden]);
        report(
          `${name}, ${theme} at start`,
          { frames, eased: [], looks: [] },
          want,
        );
      };
      await open("private window", "private", true);
      await run(
        m,
        `Services.prefs.setStringPref("hune.theme.mode", arguments[0]); return true;`,
        [other],
      );
      await sleep(1500);
      await open(`window after the choice of ${other}`, other);
    } finally {
      await quit(got.s);
    }
  }

  // #372: a private window, by day, as the first one: more frames come
  // before its theme there.
  {
    const got = await record(bin, {
      "hune.theme.mode": "day",
      "browser.privatebrowsing.autostart": true,
    });
    await quit(got.s);
    report("private launch", got, "private");
    if (!got.frames.some((fr) => /hune-early-private/.test(fr.attrs))) {
      bad("private launch: the window is not private", {}, `${THEME}/early.ts`);
    }
  }

  // #372: a space with its own gradient, on a page.
  for (const theme of ["day", "night"]) {
    const got = await relaunch(bin, { "hune.theme.mode": theme }, async (m) => {
      await run(m, SPACE_GRADIENT);
    });
    const themed = await run<string>(
      got.s.m,
      `return document.documentElement.getAttribute("hune-space-theme");`,
    );
    await quit(got.s);
    if (themed !== "on") {
      bad(`space-${theme}: the space's gradient is not back`, themed, THEME);
    }
    report(`space-${theme}`, got, theme);
  }

  // #260: the bookmarks bar shown then hidden, the sidebar in icons only.
  {
    const got = await relaunch(bin, {}, async (m) => {
      await run(
        m,
        `const bar = document.getElementById("PersonalToolbar");
         setToolbarVisibility(bar, "always", false);
         setToolbarVisibility(bar, "never", false);
         const st = SidebarController.getUIState();
         return SidebarController.updateUIState({ ...st, launcherExpanded: false }).then(() => true);`,
      );
    });
    const { frames, s } = got;
    await quit(s);
    report("icons", got);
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
    const got = await relaunch(bin, {}, async (m) => {
      await run(
        m,
        `setToolbarVisibility(document.getElementById("PersonalToolbar"), "newtab", false);
         gBrowser.selectedBrowser.loadURI(Services.io.newURI("data:text/html,<title>qa</title>page"), {
           triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
         return true;`,
      );
    });
    const { frames, s } = got;
    await quit(s);
    report("newtab", got);
    const shifts = layoutShifts(frames);
    if (shifts.length) {
      bad(
        "the bookmarks bar shown on the new tab only flashes over a restored page",
        shifts.slice(0, 8).map(line),
        `${THEME}/early.ts`,
      );
    }
  }

  // #372: the panel on the right turned on, set to lie over the page, then
  // turned off: relaunched, none of it is painted.
  {
    let was = false;
    const got = await relaunch(bin, {}, async (m) => {
      await run(
        m,
        `Services.prefs.setBoolPref("hune.panelSidebar.enabled", true); return true;`,
      );
      await sleep(1500);
      was = await run<boolean>(
        m,
        `Services.prefs.setStringPref("hune.panelSidebar.config", JSON.stringify({
           globalWidth: 400, autoUnload: false, position_start: false, displayed: true,
           webExtensionRunningEnabled: false, overlay: true }));
         return !!document.getElementById("panel-sidebar-select-box");`,
      );
      await sleep(1000);
      await run(
        m,
        `Services.prefs.setBoolPref("hune.panelSidebar.enabled", false); return true;`,
      );
    });
    await quit(got.s);
    report("panel off", got);
    if (!was) {
      bad(
        "panel off: the panel was not there before it was turned off",
        was,
        "browser-features/chrome/common/panel-sidebar",
      );
    }
    const painted = panelParts(got.frames);
    if (painted.length) {
      bad(
        "panel off: the panel on the right is painted although it is off",
        painted,
        "browser-features/chrome/common/panel-sidebar",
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
      const got = await relaunch(
        bin,
        { "hune.theme.mode": theme, ...extra },
        async (m) => {
          await run(m, script);
        },
      );
      const { frames, s } = got;
      await quit(s);
      report(name, got);
      const last = frames.at(-1);
      if (id === "bmon" && last && !(last.bookmarks && last.bookmarks > 0)) {
        bad(
          `${name}: the bookmarks bar saved on is not restored`,
          line(last),
          `${THEME}/early.ts`,
        );
      }
      // Whenever it ends: shown a little sooner, the window would have it.
      const grows = got.eased.filter((e) =>
        e.type === "transitionrun" && e.what === "PersonalToolbar"
      );
      if (id === "bmon" && grows.length) {
        bad(
          `${name}: the bookmarks bar eases to its height as the window starts`,
          grows.map((e) => `${e.property} ${e.t} ms`),
          "hune/chrome/theme/topbar.css",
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
    const got = await relaunch(bin, prefs, async () => {});
    const { s } = got;
    try {
      report("full", got);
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
